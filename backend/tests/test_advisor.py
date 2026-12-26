import json
from uuid import uuid4
import httpx2
import pytest
from openai import OpenAI
from conftest import submit
from test_budget import food


def respond_to_advisor(monkeypatch, respond):
    def provider(request):
        body = json.loads(request.content)
        return httpx2.Response(200, json={
            'id': 'resp_purchase', 'object': 'response', 'status': 'completed', 'output': [respond(body)],
        })

    monkeypatch.setenv('OPENAI_API_KEY', 'synthetic-key')
    monkeypatch.setattr('pigpen.advisor.OpenAI', lambda **kwargs: OpenAI(**kwargs, http_client=httpx2.Client(
        transport=httpx2.MockTransport(provider))))


def purchase_call(category_id, **changes):
    args = dict(item='gas', amount_minor=3500, amount_evidence='$35', transaction_date=None, category_id=category_id,
                requested_category=None,
                merchant=None, description=None, category_explanation=None)
    return dict(type='function_call', name='record_purchase', id='fc_purchase', status='completed',
                call_id='call_purchase', arguments=json.dumps({**args, **changes}))


def test_advisor_records_and_replays_a_purchase_after_clarification(client, users, monkeypatch):
    actor = users[0]['id']
    category = submit(client, 'category.create', {'name': 'Transportation'}, actor)
    monkeypatch.setattr('pigpen.advisor_data.today', lambda: '2026-12-22')
    questions = []

    def respond(body):
        context = json.loads(body['input'][-1]['content'])
        assert context['household_today'] == '2026-12-22'
        assert {'id': category['id'], 'name': 'Transportation'} in context['purchase_categories']
        tools = {tool['name']: tool for tool in body['tools']}
        assert tools['record_purchase']['strict']
        questions.append(context['question'])
        if context['question'] == 'Record a gas purchase':
            return dict(type='message', role='assistant', status='completed', id='msg_clarify',
                        content=[dict(type='output_text', text='What was the total?', annotations=[])])
        assert body['input'][-2] == {'role': 'assistant', 'content': 'What was the total?'}
        return purchase_call(category['id'])

    respond_to_advisor(monkeypatch, respond)
    path = '/api/v1/advisor/ask'
    first = dict(actor_id=actor, month='2026-11', turn_id=str(uuid4()), question='Record a gas purchase')
    clarify = client.post(path, json=first)
    assert clarify.status_code == 200 and 'purchase_id' not in clarify.json()
    assert client.get('/api/v1/sync/snapshot').json()['records']['purchases'] == []

    followup = dict(first, turn_id=str(uuid4()), question='$35', history=[
        {'role': 'user', 'content': first['question']}, {'role': 'assistant', 'content': clarify.json()['answer']},
    ])
    saved = client.post(path, json=followup)
    assert saved.status_code == 200, saved.text
    result = saved.json()
    assert result['answer'] == 'Recorded “gas” for $35 on December 22, 2026 under Transportation.'
    assert result['sources'] == [{'label': 'gas', 'path': '/purchases?detail=' + result['purchase_id']}]
    assert client.post(path, json=followup).json()['purchase_id'] == result['purchase_id']
    assert questions == ['Record a gas purchase', '$35']
    records = client.get('/api/v1/sync/snapshot').json()['records']
    purchase, = records['purchases']
    assert purchase['id'] == result['purchase_id']
    assert (purchase['item'], purchase['amount_minor'], purchase['transaction_date'],
            purchase['category_id'], purchase['purchaser_id']) == ('gas', 3500, '2026-12-22', category['id'], actor)
    assert sorted(n['recipient_id'] for n in records['notifications'] if n['kind'] == 'purchase.created') == sorted(
        user['id'] for user in users[1:])


@pytest.mark.parametrize(('case', 'message'), [
    ('ineligible', 'Which category should I use instead?'),
    ('other', 'What explanation should I save with the Other category?'),
    ('invalid_amount', 'What was the exact purchase total in US dollars?'),
    ('missing_amount', 'What was the exact purchase total in US dollars?'),
    ('missing_explicit_category', 'Which category should I use instead?'),
    ('legacy_client', 'I can help look up purchases.'),
])
def test_advisor_leaves_records_alone_when_it_cannot_save(client, users, monkeypatch, case, message):
    actor = users[0]['id']
    categories = client.get('/api/v1/categories').json()['items']
    grocery = next(row['id'] for row in categories if row['name'] == 'Food')
    savings = next(row['id'] for row in categories if row['name'] == 'Savings')
    other = next(row['id'] for row in categories if row['name'] == 'Other')

    def respond(body):
        tools = {tool['name'] for tool in body['tools']}
        if case == 'legacy_client':
            assert 'record_purchase' not in tools
            return dict(type='message', role='assistant', status='completed', id='msg_read',
                        content=[dict(type='output_text', text=message, annotations=[])])
        assert 'record_purchase' in tools
        if case in {'invalid_amount', 'missing_explicit_category'}:
            return purchase_call(grocery, amount_minor=0 if case == 'invalid_amount' else 3500)
        return purchase_call(savings if case == 'ineligible' else other)

    respond_to_advisor(monkeypatch, respond)
    payload = dict(actor_id=actor, month='2026-11', question='Record a $35 gas purchase')
    if case == 'missing_amount':
        payload['question'] = 'Record a gas purchase'
    if case == 'missing_explicit_category':
        payload['question'] += ' under a category called Unavailable'
    if case != 'legacy_client':
        payload['turn_id'] = str(uuid4())
    reply = client.post('/api/v1/advisor/ask', json=payload)
    assert reply.status_code == 200, reply.text
    assert message in reply.json()['answer'] and 'purchase_id' not in reply.json()
    assert client.get('/api/v1/sync/snapshot').json()['records']['purchases'] == []


def test_highlights_cache_invalidation_and_disabled_questions(client, users, monkeypatch):
    monkeypatch.delenv('OPENAI_API_KEY', raising=False)
    url = '/api/v1/advisor/insights?month=2026-11'
    before = client.get(url).json()
    assert before == client.get(url).json()
    actor = users[0]['id']
    purchase = submit(client, 'purchase.create', dict(item='Example', amount_minor=990, category_id=food(client)['id'],
                                                      transaction_date='2026-11-02'), actor)
    after = client.get(url).json()
    assert not after['enabled'] and '$9.90' in str(after['insights'])
    submit(client, 'purchase.delete', {'expected_revision': 1}, actor, purchase['id'])
    assert client.get(url).json()['insights'] == before['insights']
    payload = dict(question='How much?', month='2026-11', actor_id=actor)
    assert client.post('/api/v1/advisor/ask', json=payload).status_code == 503
    assert client.post('/api/v1/advisor/ask', json={**payload, 'month': 'bad'}).status_code == 422


@pytest.mark.parametrize('lookup', ['search_purchases', 'purchase_detail'])
def test_provider_wire_tool_scope_and_grounding(client, users, monkeypatch, lookup):
    actor = users[0]['id']
    category = food(client)['id']
    description = 'Organic tea and honey'
    purchase = submit(client, 'purchase.create', dict(item='Purchase at Example Market', amount_minor=3025,
                      category_id=category, transaction_date='2026-11-12', description=description), actor)
    requests = []

    def provider(req):
        body = json.loads(req.content)
        assert body['store'] is False
        requests.append(body)
        args = (dict(month='2026-11', term='Example') if lookup == 'search_purchases'
                else dict(purchase_id=purchase['id']))
        if len(requests) <= 2:
            assert description not in req.content.decode()
            name = 'delete_purchase' if len(requests) == 1 else lookup
            output = [dict(type='function_call', name=name, id=f'fc_{len(requests)}',
                           call_id=f'call_{len(requests)}', arguments=json.dumps(args))]
        else:
            assert 'Invalid read' in body['input'][-3]['output']
            evidence = json.loads(body['input'][-1]['output'])
            if lookup == 'search_purchases':
                assert evidence['total_minor'] == 3025 and evidence['match_count'] == 1
                result, = evidence['largest_matches']
            else:
                result = evidence['purchase']
                assert result['purchaser'] == users[0]['name']
            assert result['id'] == purchase['id']
            assert result['description'] == description
            output = [dict(type='message', role='assistant', status='completed', id='msg_test',
                           content=[dict(type='output_text', text=description, annotations=[])])]
        return httpx2.Response(200, json=dict(id='resp_test', object='response', status='completed', output=output))

    monkeypatch.setenv('OPENAI_API_KEY', 'synthetic-key')
    monkeypatch.setattr('pigpen.advisor.OpenAI', lambda **kwargs: OpenAI(**kwargs, http_client=httpx2.Client(
        transport=httpx2.MockTransport(provider))))
    response = client.post('/api/v1/advisor/ask', json=dict(
        actor_id=actor, month='2026-11', question='What is in the description for the Example one?',
        history=[dict(role='assistant', content='A $30.25 purchase at Example Market.')]))
    assert response.status_code == 200, response.text
    assert response.json()['sources'][-1]['path'] == '/purchases?detail=' + purchase['id']
    assert response.json()['answer'] == description
    assert response.json()['checks'] == [
        'Loaded the November 2026 budget.',
        ('Found 1 purchase matching “Example” in November 2026.' if lookup == 'search_purchases'
         else 'Opened the purchase record for “Purchase at Example Market”.'),
    ]


def test_purchase_lookups_use_current_description_and_exclude_deleted_records(client, users):
    from pigpen.advisor_data import purchase_detail, purchase_search
    actor = users[0]['id']
    payload = dict(item='Purchase at Example Market', amount_minor=450, category_id=food(client)['id'],
                   transaction_date='2026-01-31')
    item = submit(client, 'purchase.create', payload, actor)
    database = client.app.state.database
    with database.transaction() as conn:
        assert purchase_detail(conn, item['id'])['purchase']['description'] == ''

    description = 'Oolong tea\nWildflower honey'
    updated = submit(client, 'purchase.update', dict(payload, expected_revision=item['revision'],
                     description=description), actor, item['id'])
    with database.transaction() as conn:
        assert purchase_detail(conn, item['id'])['purchase']['description'] == description
        found = purchase_search(conn, '2026-01', 'WILDFLOWER')
        assert found['match_count'] == 1 and found['total_minor'] == 450
        assert found['largest_matches'][0]['description'] == description
        assert purchase_search(conn, '2026-02', 'WILDFLOWER')['match_count'] == 0

    submit(client, 'purchase.delete', {'expected_revision': updated['revision']}, actor, item['id'])
    with database.transaction() as conn:
        assert 'purchase' not in purchase_detail(conn, item['id'])
        assert purchase_search(conn, '2026-01', 'WILDFLOWER')['match_count'] == 0
