from test_category_months import include
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from uuid import uuid4
import pytest
from conftest import operation, submit


def food(client):
    return next(x for x in client.get('/api/v1/categories').json()['items'] if x['name']=='Food')


@pytest.mark.usefixtures("november_calendar")
def test_money_rollup_month_isolation_and_copy(client, users):
    actor=users[0]['id']
    parent=next(x for x in client.get('/api/v1/categories').json()['items'] if x['owner_id']==actor)
    child=submit(client,'category.create',dict(name='Books',kind='personal',owner_id=actor,parent_id=parent['id']),actor)
    f=food(client)
    submit(client,'budget.set',dict(month='2026-11',expected_income_minor=100000,
        allocations=[dict(category_id=parent['id'],amount_minor=20000),dict(category_id=f['id'],amount_minor=40000)]),actor)
    for category, amount, day in [(parent['id'],3000,'2026-11-01'),(child['id'],2000,'2026-11-30'),(f['id'],99,'2026-12-01')]:
        submit(client,'purchase.create',dict(item='Synthetic purchase',amount_minor=amount,category_id=category,transaction_date=day),actor)
    nov=client.get('/api/v1/budget-months/2026-11').json()
    assert nov['spent_minor']==5000
    personal=next(x for x in nov['categories'] if x['category_id']==parent['id'])
    assert personal['remaining_minor']==15000
    assert nov['planned_unallocated_minor']==40000
    submit(client,'budget.set',dict(month='2026-12',expected_income_minor=100000),actor)
    dec=client.get('/api/v1/budget-months/2026-12').json()
    assert dec['allocated_minor']==60000 and dec['spent_minor']==99
    assert client.get('/api/v1/budget-months/2026-13').status_code==422


@pytest.mark.parametrize('amount',[1.5,True,-10,0,9000000000001])
def test_invalid_purchase_amount(client,users,amount):
    op=operation('purchase.create',dict(item='Item',amount_minor=amount,category_id=food(client)['id'],transaction_date='2026-11-06'),users[0]['id'])
    response=client.post('/api/v1/operations',json=op)
    assert response.status_code==422
    assert 'input' not in str(response.json())
    assert client.get('/api/v1/purchases').json()['items']==[]


def test_purchase_replay_concurrency_and_tombstone(client, users):
    op=operation('purchase.create',dict(item='Item',amount_minor=123,category_id=food(client)['id'],transaction_date='2026-11-06'),users[0]['id'])
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(lambda _:client.post('/api/v1/operations',json=op), range(2)))
    assert [r.status_code for r in results]==[200,200]
    assert results[0].json()==results[1].json()
    submit(client,'purchase.delete',dict(expected_revision=1),users[0]['id'],op['entity_id'])
    assert client.post('/api/v1/operations',json=op).json()==results[0].json()
    assert client.get('/api/v1/purchases').json()['items']==[]


def test_purchase_optimistic_revision(client,users):
    actor=users[0]['id']
    payload=dict(item='Item',amount_minor=10,category_id=food(client)['id'],transaction_date='2026-11-06')
    purchase=submit(client,'purchase.create',payload,actor)
    submit(client,'purchase.update',dict(**payload,expected_revision=1),actor,purchase['id'])
    response=client.post('/api/v1/operations',json=operation('purchase.update',dict(**payload,expected_revision=1),actor,purchase['id']))
    assert response.status_code==409
    assert response.json()['error']['details']['revision']==2


@pytest.mark.usefixtures("november_calendar")
def test_edit_plan_retains_removed_allocation_without_allowing_new_inactive_money(client,users):
    actor=users[0]['id']
    category=food(client)
    budget=submit(client,'budget.set',dict(month='2026-11',expected_income_minor=5000,allocations=[dict(category_id=category['id'],amount_minor=5000)]),actor)
    include(client,actor,category['id'],'2026-11',False)
    data=dict(month='2026-11',expected_revision=budget['revision'],expected_income_minor=100000,
              allocations=[dict(category_id=category['id'],amount_minor=5000)])
    revised=submit(client,'budget.set',data,actor,budget['id'])
    assert client.get('/api/v1/budget-months/2026-11').json()['allocated_minor']==5000
    data['expected_revision']=revised['revision']
    data['allocations'][0]['amount_minor']=6000
    assert client.post('/api/v1/operations',json=operation('budget.set',data,actor,budget['id'])).status_code==422
    assert client.post('/api/v1/operations',json=operation('budget.set',dict(month='2026-12',allocations=data['allocations']),actor)).status_code==422


def test_unsaved_month_inherits_latest_plan_without_copy_or_writes(client, users):
    actor=users[0]['id']; category=food(client)
    plan=submit(client,'budget.set',dict(month='2046-01',expected_income_minor=100000,
        allocations=[dict(category_id=category['id'],amount_minor=20000)]),actor)
    submit(client,'purchase.create',dict(item='January food',amount_minor=1000,
        category_id=category['id'],transaction_date='2046-01-02'),actor)
    later=client.get('/api/v1/budget-months/2046-04').json()
    assert later['budget'] is None
    assert later['allocated_minor']==20000 and later['spent_minor']==0
    assert later['planned_unallocated_minor']==80000
    assert client.get('/api/v1/budget-months/2045-12').json()['allocated_minor']==0
    override=submit(client,'budget.set',dict(month='2046-04',expected_income_minor=120000,allocations=[]),actor)
    assert client.get('/api/v1/budget-months/2046-05').json()['allocated_minor']==0
    assert client.get('/api/v1/budget-months/2046-05').json()['planned_unallocated_minor']==120000
    assert client.get('/api/v1/budget-months/2046-03').json()['allocated_minor']==20000
    assert client.get('/api/v1/budget-months/2046-01').json()['budget']['id']==plan['id']
    assert client.get('/api/v1/budget-months/2046-04').json()['budget']['id']==override['id']


def test_inherited_allocations_exclude_removed_categories(client, users):
    actor=users[0]['id']; category=food(client)
    submit(client,'budget.set',dict(month='2046-01',expected_income_minor=20000,allocations=[dict(category_id=category['id'],amount_minor=20000)]),actor)
    include(client,actor,category['id'],'2046-02',False)
    assert client.get('/api/v1/budget-months/2046-03').json()['allocated_minor']==0
    assert client.get('/api/v1/budget-months/2046-01').json()['allocated_minor']==20000


def test_allocation_percentages_persist_and_follow_income(client, users):
    actor=users[0]['id']; category=food(client)
    budget=submit(client,'budget.set',dict(month='2026-01',expected_income_minor=30000,
        allocations=[dict(category_id=category['id'],amount_minor=10000)]),actor)
    def allocation(month_id):
        return next(x for x in client.get('/api/v1/sync/snapshot').json()['records']['allocations'] if x['budget_month_id']==month_id)
    assert allocation(budget['id'])['percentage_basis_points']==3333
    updated=submit(client,'budget.set',dict(month='2026-01',expected_revision=budget['revision'],
        expected_income_minor=20000),actor,budget['id'])
    assert allocation(budget['id'])['amount_minor']==10000
    assert allocation(budget['id'])['percentage_basis_points']==5000
    copied=submit(client,'budget.set',dict(month='2026-02',expected_income_minor=40000),actor)
    assert allocation(copied['id'])['percentage_basis_points']==2500
    submit(client,'budget.set',dict(month='2026-01',expected_revision=updated['revision'],
        expected_income_minor=0,allocations=[dict(category_id=category['id'],amount_minor=0)]),actor,budget['id'])
    assert allocation(budget['id'])['amount_minor']==0
    assert allocation(budget['id'])['percentage_basis_points'] is None


def test_percentage_migration_backfills_without_changing_money(settings):
    from sqlalchemy import text
    from pigpen.database import Database, migrate
    migrate(settings, '0007')
    with Database(settings).transaction(write=True) as c:
        c.execute(text("INSERT INTO households (id,singleton,name,currency,timezone,approval_policy,category_order,revision,deleted,created_at,updated_at) VALUES ('h',1,'Synthetic','USD','America/New_York','all','[]',1,0,'before','before')"))
        c.execute(text("INSERT INTO categories (id,household_id,name,kind,active,revision,deleted,created_at,updated_at) VALUES ('c','h','Food','expense',1,1,0,'before','before')"))
        for index,income in enumerate([30000,0,32,9000000000000]):
            amount=[10000,10000,1,9000000000000][index]
            c.execute(text("INSERT INTO budget_months (id,household_id,month,expected_income_minor,revision,deleted,created_at,updated_at) VALUES (:id,'h',:month,:income,4,0,'before','before')"),dict(id=f'b{index}',month=f'2026-0{index+1}',income=income))
            c.execute(text("INSERT INTO allocations (id,household_id,budget_month_id,category_id,amount_minor,revision,deleted,created_at,updated_at) VALUES (:id,'h',:budget,'c',:amount,3,0,'before','before')"),dict(id=f'a{index}',budget=f'b{index}',amount=amount))
    migrate(settings)
    with Database(settings).transaction() as c:
        rows=c.execute(text('SELECT amount_minor,percentage_basis_points,revision FROM allocations ORDER BY id')).all()
        assert rows==[(10000,3333,3),(10000,None,3),(1,313,3),(9000000000000,10000,3)]


def test_parent_alerts_include_siblings_once_and_exclude_other_months(client, users):
    actor = users[0]['id']
    parent = next(c for c in client.get('/api/v1/categories').json()['items'] if c['owner_id'] == actor)
    children = [submit(client, 'category.create', dict(name=name, kind='personal', owner_id=actor,
                parent_id=parent['id']), actor) for name in ['Books', 'Movies']]
    submit(client, 'budget.set', dict(month='2048-02', expected_income_minor=500, allocations=[
        dict(category_id=parent['id'], amount_minor=500)]), actor)

    def spend(category, amount, date='2048-02-29'):
        submit(client, 'purchase.create', dict(item='Book', category_id=category['id'],
               amount_minor=amount, transaction_date=date), actor)

    def alerts():
        notes = client.get('/api/v1/sync/snapshot').json()['records']['notifications']
        return sorted((n['kind'], n['recipient_id']) for n in notes
                      if n['event_key'].startswith('budget:2048-02:'))

    spend(parent, 900, '2048-01-01')
    spend(children[0], 300)
    assert alerts() == []
    spend(children[1], 200)
    assert alerts() == [('budget.reached', actor)]
    spend(parent, 1)
    spend(children[0], 10)
    assert alerts() == [('budget.exceeded', actor), ('budget.reached', actor)]


def test_budget_cap_locks_and_atomic_rejections(client, users):
    actor = users[0]['id']
    food_id = food(client)['id']
    data = dict(month='2048-03', expected_income_minor=501,
                allocations=[dict(category_id=food_id, amount_minor=501)],
                budget_locks=[food_id, 'buffer'])
    op = operation('budget.set', data, actor)
    result = client.post('/api/v1/operations', json=op)
    assert result.status_code == 200
    assert client.post('/api/v1/operations', json=op).json() == result.json()
    record = result.json()['result']
    for overrides in [dict(expected_income_minor=500), dict(expected_income_minor=0),
                      dict(budget_locks=[food_id, food_id]), dict(budget_locks=[str(uuid4())])]:
        update = dict(data, expected_revision=1, **overrides)
        rejected = client.post('/api/v1/operations', json=operation('budget.set', update, actor, record['id']))
        assert rejected.status_code == 422
    for month in ('2048-03', '2048-04'):
        update = dict(month=month, expected_revision=int(month=='2048-03'), expected_income_minor=500)
        response = client.post('/api/v1/operations', json=operation(
            'budget.set', update, actor, record['id'] if month=='2048-03' else str(uuid4())))
        assert response.json()['error']['code'] == 'budget_income'
    assert client.get('/api/v1/budget-months/2048-04').json()['budget'] is None
    submit(client, 'budget.set', dict(month='2048-04', expected_income_minor=502), actor)
    def locks():
        months = client.get('/api/v1/sync/snapshot').json()['records']['category-months']
        return {m['month']: m['budget_locks'] for m in months}
    assert locks()['2048-04'] == [food_id, 'buffer']
    submit(client, 'budget.set', dict(data, expected_revision=1, budget_locks=[]), actor, record['id'])
    assert locks()['2048-03'] == [] and locks()['2048-04'] == [food_id, 'buffer']
    include(client, actor, food_id, '2048-03', False)
    update = dict(month='2048-03', expected_revision=2, expected_income_minor=500, allocations=[])
    rejected = client.post('/api/v1/operations', json=operation('budget.set', update, actor, record['id']))
    assert rejected.json()['error']['code'] == 'budget_income'


def test_fixed_percentage_locks_persist_and_validate_amounts(client, users):
    actor = users[0]['id']
    key = food(client)['id']
    targets = [dict(category_id=key, basis_points=1250), dict(category_id='buffer', basis_points=8750)]
    data = dict(month='2049-01', expected_income_minor=10001, budget_locks=[key, 'buffer'],
                percentage_locks=targets, allocations=[dict(category_id=key, amount_minor=1250)])
    op = operation('budget.set', data, actor)
    saved = client.post('/api/v1/operations', json=op)
    assert saved.status_code == 200
    assert client.post('/api/v1/operations', json=op).json() == saved.json()
    record = saved.json()['result']
    for changes in [dict(percentage_locks=targets*2), dict(budget_locks=['buffer']),
                    dict(percentage_locks=[dict(category_id=key, basis_points=1251), targets[1]]),
                    dict(percentage_locks=[dict(category_id=key, basis_points=10001)]),
                    dict(percentage_locks=[dict(category_id=key, basis_points=True)]),
                    dict(allocations=[dict(category_id=key, amount_minor=1249)])]:
        update = dict(data, expected_revision=1, **changes)
        res = client.post('/api/v1/operations', json=operation('budget.set', update, actor, record['id']))
        assert res.status_code == 422
    submit(client, 'budget.set', dict(month='2049-02', expected_income_minor=10001), actor)

    def rates():
        return {m['month']: m['percentage_locks'] for m in
                client.get('/api/v1/sync/snapshot').json()['records']['category-months']}

    assert rates()['2049-01'] == rates()['2049-02'] == targets
    submit(client, 'budget.set', dict(data, expected_revision=1, percentage_locks=[]), actor, record['id'])
    assert rates()['2049-01'] == []
    assert rates()['2049-02'] == targets
    include(client, actor, key, '2049-02', False)
    assert rates()['2049-02'] == [targets[1]]
