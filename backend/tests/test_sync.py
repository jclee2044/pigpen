from test_category_months import include
from uuid import uuid4
from conftest import operation, submit


def test_ordered_replay_original_actor_and_partial_failure(client,users):
    a,b,c=[x['id'] for x in users]
    request=operation('request.create',dict(item='Offline item',amount_minor=500),a)
    vote=operation('vote.set',dict(request_id=request['entity_id'],request_revision=1,approved=True),b)
    bad=operation('vote.set',dict(request_id=request['entity_id'],request_revision=1,approved=True),a)
    batch={'operations':[request,vote,bad]}
    response=client.post('/api/v1/sync/push',json=batch).json()['outcomes']
    assert [r['ok'] for r in response]==[True,True,False]
    assert response[0]['result']['requester_id']==a
    assert response[1]['result']['reviewer_id']==b
    assert client.post('/api/v1/sync/push',json=batch).json()['outcomes']==response
    assert len(client.get('/api/v1/approval-requests').json()['items'])==1


def test_incremental_cursor_tombstones_and_snapshot(client,users):
    actor=users[0]['id']
    snapshot=client.get('/api/v1/sync/snapshot').json()
    category=next(x for x in snapshot['records']['categories'] if x['name']=='Food')
    purchase=submit(client,'purchase.create',dict(item='Offline',amount_minor=100,category_id=category['id'],transaction_date='2026-11-06'),actor)
    submit(client,'purchase.delete',dict(expected_revision=1),actor,purchase['id'])
    cursor=snapshot['cursor'];changes=[]
    while True:
        page=client.get(f'/api/v1/sync/pull?cursor={cursor}&limit=1').json()
        changes+=page['changes'];cursor=page['next_cursor']
        if not page['has_more']:break
    records=[x['record'] for x in changes if x['resource']=='purchases']
    assert [x['revision'] for x in records]==[1,2]
    assert records[-1]['deleted'] is True
    assert records[0]['deleted'] is False
    assert client.get('/api/v1/sync/pull?cursor=999999').status_code==409
    assert client.get('/api/v1/purchases?month=2026-11').json()['items']==[]


def test_archived_actor_and_category_conflicts_keep_original_intent(client,users):
    actor=users[0]['id'];category=next(x for x in client.get('/api/v1/categories').json()['items'] if x['name']=='Food')
    queued=operation('purchase.create',dict(item='Queued',amount_minor=123,category_id=category['id'],transaction_date='2026-10-01'),actor)
    include(client,users[1]['id'],category['id'],'2026-10',False)
    result=client.post('/api/v1/sync/push',json={'operations':[queued]}).json()['outcomes'][0]
    assert not result['ok'] and result['error']['code']=='category_unavailable'
    assert client.get('/api/v1/purchases').json()['items']==[]


def test_only_guaranteed_offline_operations_are_replayed(client,users):
    op=operation('category.create',dict(name='Online category'),users[0]['id'])
    result=client.post('/api/v1/sync/push',json={'operations':[op]}).json()['outcomes'][0]
    assert not result['ok'] and result['error']['code']=='online_only'


def test_sync_wire_format_matches_standard_encoder(client, users):
    from fastapi.encoders import jsonable_encoder
    from fastapi.responses import JSONResponse
    from pigpen import sync

    db = client.app.state.database
    category = next(c for c in sync.snapshot(db)['records']['categories'] if c['name'] == 'Food')
    submit(client, 'purchase.create', dict(item='Café 🥐', amount_minor=987,
           category_id=category['id'], transaction_date='2026-02-28'), users[0]['id'])
    for path, value in [('snapshot', sync.snapshot(db)), ('pull?cursor=0', sync.pull(db, 0, 100))]:
        response = client.get('/api/v1/sync/' + path)
        assert response.content == JSONResponse(jsonable_encoder(value)).body
        assert response.headers['content-type'] == 'application/json'


def test_cursor_token_rejects_divergent_restore_and_tracks_pages(client):
    header = 'X-PigPen-Cursor'
    initial = client.get('/api/v1/sync/snapshot', headers={header: 'start'}).json()
    assert initial['cursor'] == 0
    submit(client, 'household.initialize', {'name': 'Calendar'})
    first = client.get('/api/v1/sync/pull?limit=1', headers={header: initial['cursor_token']}).json()
    assert first['has_more'] and len(first['changes']) == 1
    url = '/api/v1/sync/pull?cursor=' + str(first['next_cursor'])
    conflict = client.get(url, headers={header: initial['cursor_token']})
    assert conflict.status_code == 409 and conflict.json()['error']['code'] == 'cursor'
    last = client.get(url, headers={header: first['cursor_token']}).json()
    snap = client.get('/api/v1/sync/snapshot', headers={header: 'start'}).json()
    assert last['cursor_token'] == snap['cursor_token']
    assert last['next_cursor'] == snap['cursor']
    empty = client.get('/api/v1/sync/pull?cursor=' + str(snap['cursor']),
                       headers={header: snap['cursor_token']}).json()
    assert not empty['changes'] and empty['cursor_token'] == snap['cursor_token']


def test_sync_compression_preserves_bytes_and_respects_client_preference(client, users):
    url = '/api/v1/sync/snapshot'
    plain = client.get(url, headers={'Accept-Encoding': 'identity'})
    compressed = client.get(url, headers={'Accept-Encoding': 'gzip, br'})
    assert plain.headers['vary'] == compressed.headers['vary'] == 'Accept-Encoding'
    assert plain.headers['cache-control'] == compressed.headers['cache-control'] == 'no-store'
    assert compressed.headers['content-encoding'] == 'gzip'
    assert compressed.content == plain.content
    assert int(compressed.headers['content-length']) < len(plain.content)
    assert 'content-encoding' not in client.get(url, headers={'Accept-Encoding': 'gzip;q=0'}).headers
