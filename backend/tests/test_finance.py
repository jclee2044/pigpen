from conftest import operation, submit


def test_income_savings_are_not_double_counted(client,users):
    actor=users[0]['id']
    submit(client,'budget.set',dict(month='2026-11',expected_income_minor=100000),actor)
    submit(client,'income.create',dict(description='Salary',amount_minor=50000,transaction_date='2026-11-01'),actor)
    for kind,amount,day in [('opening',100000,'2026-10-01'),('contribution',5000,'2026-11-03'),('withdrawal',1000,'2026-11-04')]:
        submit(client,'savings.create',dict(kind=kind,amount_minor=amount,transaction_date=day),actor)
    summary=client.get('/api/v1/budget-months/2026-11').json()
    assert summary['actual_income_minor']==50000
    assert summary['expected_income_minor']==100000
    assert summary['spent_minor']==0
    assert summary['savings_contribution_minor']==4000
    assert summary['savings_balance_minor']==104000
    duplicate=operation('savings.create',dict(kind='opening',amount_minor=99,transaction_date='2026-11-01'),actor)
    assert client.post('/api/v1/operations',json=duplicate).status_code==409


def test_month_end_bill_paid_once(client,users):
    actor=users[0]['id']
    category=next(c for c in client.get('/api/v1/categories').json()['items'] if c['name']=='Housing')
    bill=submit(client,'bill.create',dict(name='Rent',amount_minor=10000,category_id=category['id'],due_day=31,start_date='2026-01-01'),actor)
    due=client.get('/api/v1/bill-occurrences?month=2026-02').json()['items'][0]
    assert due['due_date']=='2026-02-28' and due['purchase_id'] is None
    assert client.get('/api/v1/budget-months/2026-02').json()['spent_minor']==0
    op=operation('bill.pay',dict(bill_id=bill['id'],due_date='2026-02-28',transaction_date='2026-02-28'),actor)
    paid=client.post('/api/v1/operations',json=op)
    assert paid.status_code==200
    assert client.post('/api/v1/operations',json=op).json()==paid.json()
    op['operation_id']='d268f064-a3dd-4f80-99f2-712530766cc2'
    assert client.post('/api/v1/operations',json=op).status_code==409
    assert len(client.get('/api/v1/purchases').json()['items'])==1
    assert client.get('/api/v1/budget-months/2026-02').json()['spent_minor']==10000


def test_bill_edits_preserve_recorded_occurrence_dates(client,users):
    actor=users[0]['id'];category=next(x for x in client.get('/api/v1/categories').json()['items'] if x['name']=='Housing')
    bill=submit(client,'bill.create',dict(name='Rent',amount_minor=10000,category_id=category['id'],due_day=31,start_date='2026-01-01'),actor)
    payment=submit(client,'bill.pay',dict(bill_id=bill['id'],due_date='2026-02-28',transaction_date='2026-02-28'),actor)
    submit(client,'bill.update',dict(name='Updated rent',amount_minor=12000,category_id=category['id'],due_day=15,
        start_date='2026-03-01',active=False,expected_revision=1),actor,bill['id'])
    occurrence=client.get('/api/v1/bill-occurrences?month=2026-02').json()['items'][0]
    assert occurrence['due_date']=='2026-02-28'
    assert occurrence['expected_minor']==10000 and occurrence['purchase_id']==payment['id']


def test_month_bounds_keep_only_prior_savings_and_live_monthly_entries(client, users):
    actor = users[0]['id']
    category = next(c for c in client.get('/api/v1/categories').json()['items'] if c['name'] == 'Food')
    for day, amount in [('2024-01-31', 100), ('2024-02-01', 20), ('2024-02-29', 3), ('2024-03-01', 4000)]:
        values = dict(amount_minor=amount, transaction_date=day)
        submit(client, 'income.create', dict(description='Pay', **values), actor)
        submit(client, 'purchase.create', dict(item='Test', category_id=category['id'], **values), actor)
        submit(client, 'savings.create', dict(kind='contribution', **values), actor)
    summary = client.get('/api/v1/budget-months/2024-02').json()
    assert summary['actual_income_minor'] == summary['spent_minor'] == 23
    assert summary['savings_balance_minor'] == 123
    assert summary['savings_contribution_minor'] == 23
