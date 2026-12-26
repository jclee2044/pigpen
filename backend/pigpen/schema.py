"""Explicit relational schema; JSON holds avatars, ordered IDs, frozen inherited plans, events and outcomes."""
from sqlalchemy import (MetaData, Table, Column, String, Integer, Boolean, JSON,
                        ForeignKey, CheckConstraint, UniqueConstraint, Index)

metadata = MetaData()


def record_columns():
    return [Column('id', String, primary_key=True),
            Column('household_id', String, ForeignKey('households.id'), nullable=False),
            Column('revision', Integer, nullable=False),
            Column('deleted', Boolean, nullable=False, server_default='0'),
            Column('created_at', String, nullable=False), Column('updated_at', String, nullable=False)]


households = Table('households', metadata,
    Column('id', String, primary_key=True), Column('singleton', Integer, nullable=False, unique=True),
    Column('name', String, nullable=False), Column('currency', String, nullable=False),
    Column('timezone', String, nullable=False), Column('approval_policy', String, nullable=False),
    Column('category_order', JSON, nullable=False, server_default='[]'),
    Column('wishlist_order', JSON, nullable=False, server_default='[]'),
    Column('revision', Integer, nullable=False), Column('deleted', Boolean, nullable=False),
    Column('created_at', String, nullable=False), Column('updated_at', String, nullable=False),
    CheckConstraint('singleton = 1'), CheckConstraint("approval_policy = 'all'"))
operations = Table('operations', metadata,
    Column('id', String, primary_key=True), Column('payload_hash', String, nullable=False),
    Column('outcome', JSON, nullable=False), Column('created_at', String, nullable=False))
audit_events = Table('audit_events', metadata,
    Column('id', Integer, primary_key=True), Column('operation_id', String, nullable=False, unique=True),
    Column('actor_id', String), Column('kind', String, nullable=False), Column('target_id', String, nullable=False),
    Column('client_time', String, nullable=False), Column('server_time', String, nullable=False))
changes = Table('changes', metadata,
    Column('cursor', Integer, primary_key=True, autoincrement=True),
    Column('resource', String, nullable=False), Column('record', JSON, nullable=False),
    sqlite_autoincrement=True)
notifications = Table('notifications', metadata, *record_columns(),
    Column('recipient_id', String, nullable=False), Column('event_key', String, nullable=False),
    Column('kind', String, nullable=False), Column('target_resource', String, nullable=False),
    Column('target_id', String, nullable=False), Column('read_at', String),
    Column('message', String, nullable=False, server_default=''),
    UniqueConstraint('recipient_id', 'event_key'))
outbox = Table('outbox', metadata,
    Column('id', String, primary_key=True), Column('notification_id', String, ForeignKey('notifications.id'), nullable=False, unique=True),
    Column('recipient_id', String, nullable=False), Column('attempts', Integer, nullable=False),
    Column('next_attempt', String, nullable=False), Column('delivered_at', String),
    Column('lease_until', String), Column('lease_token', String), Column('last_error', String))

RESOURCES = {'household': households, 'notifications': notifications}

users = Table('users', metadata, *record_columns(),
    Column('wishlist_order', JSON, nullable=False, server_default='[]'),
    Column('name', String, nullable=False), Column('name_key', String, nullable=False, unique=True),
    Column('avatar', JSON, nullable=False), Column('active', Boolean, nullable=False))
categories = Table('categories', metadata, *record_columns(),
    Column('name', String, nullable=False), Column('kind', String, nullable=False),
    Column('owner_id', String, ForeignKey('users.id')), Column('parent_id', String, ForeignKey('categories.id')),
    Column('active', Boolean, nullable=False),
    CheckConstraint("kind IN ('expense','personal','savings')"),
    Column('allows_subcategories', Boolean, nullable=False, server_default='0'),
    CheckConstraint("(kind = 'personal' AND owner_id IS NOT NULL) OR (kind = 'expense' AND owner_id IS NULL) OR (kind = 'savings' AND owner_id IS NULL AND parent_id IS NULL)"),
    CheckConstraint('parent_id IS NULL OR allows_subcategories = 0'))
Index('one_personal_parent', categories.c.owner_id, unique=True,
      sqlite_where=(categories.c.kind == 'personal') & categories.c.parent_id.is_(None))
RESOURCES.update({'users': users, 'categories': categories})

budget_months = Table('budget_months', metadata, *record_columns(),
    Column('month', String, nullable=False, unique=True), Column('expected_income_minor', Integer, nullable=False),
    CheckConstraint('expected_income_minor >= 0'))
allocations = Table('allocations', metadata, *record_columns(),
    Column('budget_month_id', String, ForeignKey('budget_months.id'), nullable=False),
    Column('category_id', String, ForeignKey('categories.id'), nullable=False),
    Column('amount_minor', Integer, nullable=False), CheckConstraint('amount_minor >= 0'),
    Column('percentage_basis_points', Integer),
    UniqueConstraint('budget_month_id', 'category_id'))
category_months = Table('category_months', metadata, *record_columns(),
    Column('month', String, nullable=False, unique=True),
    Column('category_ids', JSON, nullable=False),
    Column('budget_locks', JSON, nullable=False, server_default='[]'),
    Column('percentage_locks', JSON, nullable=False, server_default='[]'),
    Column('inherited_allocations', JSON, nullable=False),
    Column('inherited_income_minor', Integer, nullable=False))
RESOURCES['category-months'] = category_months

purchases = Table('purchases', metadata, *record_columns(),
    Column('purchaser_id', String, ForeignKey('users.id'), nullable=False),
    Column('category_id', String, ForeignKey('categories.id'), nullable=False),
    Column('category_explanation', String, nullable=False, server_default=''),
    Column('item', String, nullable=False), Column('amount_minor', Integer, nullable=False),
    Column('transaction_date', String, nullable=False), Column('merchant', String), Column('description', String, nullable=False),
    Column('request_id', String, unique=True), Column('bill_id', String), Column('bill_due', String),
    CheckConstraint('amount_minor > 0'), UniqueConstraint('bill_id', 'bill_due'))
Index('purchases_month_category', purchases.c.transaction_date, purchases.c.category_id)
RESOURCES.update({'budget-months': budget_months, 'allocations': allocations, 'purchases': purchases})

income_entries = Table('income_entries', metadata, *record_columns(),
    Column('user_id', String, ForeignKey('users.id'), nullable=False), Column('description', String, nullable=False),
    Column('amount_minor', Integer, nullable=False), Column('transaction_date', String, nullable=False),
    CheckConstraint('amount_minor > 0'))
savings_entries = Table('savings_entries', metadata, *record_columns(),
    Column('user_id', String, ForeignKey('users.id'), nullable=False), Column('kind', String, nullable=False),
    Column('amount_minor', Integer, nullable=False), Column('transaction_date', String, nullable=False), Column('description', String, nullable=False),
    CheckConstraint("kind IN ('opening','contribution','withdrawal')"), CheckConstraint('amount_minor >= 0'))
Index('one_savings_opening', savings_entries.c.household_id, unique=True,
      sqlite_where=(savings_entries.c.kind=='opening') & (savings_entries.c.deleted==False))
recurring_bills = Table('recurring_bills', metadata, *record_columns(),
    Column('name', String, nullable=False), Column('amount_minor', Integer, nullable=False),
    Column('category_id', String, ForeignKey('categories.id'), nullable=False),
    Column('due_day', Integer, nullable=False), Column('start_date', String, nullable=False),
    Column('description', String, nullable=False), Column('active', Boolean, nullable=False),
    CheckConstraint('amount_minor > 0'), CheckConstraint('due_day BETWEEN 1 AND 31'))
bill_occurrences = Table('bill_occurrences', metadata, *record_columns(),
    Column('bill_id', String, ForeignKey('recurring_bills.id'), nullable=False), Column('due_date', String, nullable=False),
    Column('expected_minor', Integer, nullable=False), Column('purchase_id', String, ForeignKey('purchases.id'), nullable=False, unique=True),
    UniqueConstraint('bill_id','due_date'))
RESOURCES.update({'income':income_entries,'savings':savings_entries,'recurring-bills':recurring_bills,'bill-occurrences':bill_occurrences})

wishlist_items = Table('wishlist_items', metadata, *record_columns(),
    Column('owner_id', String, ForeignKey('users.id'), nullable=False), Column('name', String, nullable=False),
    Column('price_minor', Integer, nullable=False), Column('description', String, nullable=False), Column('url', String),
    Column('status', String, nullable=False), CheckConstraint('price_minor >= 0'),
    CheckConstraint("status IN ('active','purchased','archived')"))
approval_requests = Table('approval_requests', metadata, *record_columns(),
    Column('requester_id', String, ForeignKey('users.id'), nullable=False), Column('item', String, nullable=False),
    Column('amount_minor', Integer, nullable=False), Column('description', String, nullable=False), Column('url', String),
    Column('category_id', String, ForeignKey('categories.id')), Column('status', String, nullable=False),
    Column('purchase_id', String, unique=True), Column('approved_revision', Integer), CheckConstraint('amount_minor > 0'),
    CheckConstraint("status IN ('open','canceled','purchased','denied')"))
approval_votes = Table('approval_votes', metadata, *record_columns(),
    Column('request_id', String, ForeignKey('approval_requests.id'), nullable=False),
    Column('reviewer_id', String, ForeignKey('users.id'), nullable=False), Column('approved', Boolean, nullable=False),
    Column('request_revision', Integer, nullable=False), UniqueConstraint('request_id','reviewer_id'))
comments = Table('comments', metadata, *record_columns(),
    Column('actor_id', String, ForeignKey('users.id'), nullable=False), Column('target_resource', String, nullable=False),
    Column('target_id', String, nullable=False), Column('text', String, nullable=False),
    CheckConstraint("target_resource IN ('wishlist-items','approval-requests')"))
RESOURCES.update({'wishlist-items':wishlist_items,'approval-requests':approval_requests,'approval-votes':approval_votes,'comments':comments})

attachments = Table('attachments', metadata, *record_columns(),
    Column('purchase_id', String, ForeignKey('purchases.id'), nullable=False),
    Column('uploader_id', String, ForeignKey('users.id'), nullable=False), Column('storage_key', String, nullable=False),
    Column('filename', String, nullable=False), Column('media_type', String, nullable=False),
    Column('byte_size', Integer, nullable=False), Column('checksum', String, nullable=False))
installations = Table('installations', metadata, *record_columns(),
    Column('user_id', String, ForeignKey('users.id'), nullable=False))
subscriptions = Table('subscriptions', metadata, *record_columns(),
    Column('installation_id', String, ForeignKey('installations.id'), nullable=False, unique=True),
    Column('endpoint', String, nullable=False, unique=True), Column('p256dh', String, nullable=False),
    Column('auth', String, nullable=False), Column('active', Boolean, nullable=False))
push_deliveries = Table('push_deliveries', metadata,
    Column('id', String, primary_key=True), Column('notification_id', String, ForeignKey('notifications.id'), nullable=False),
    Column('subscription_id', String, ForeignKey('subscriptions.id'), nullable=False), Column('binding_revision', Integer, nullable=False),
    Column('delivered_at', String, nullable=False), UniqueConstraint('notification_id','subscription_id','binding_revision'))
RESOURCES.update({'attachments':attachments})

# Internal scan jobs do not enter household sync until purchase confirmation.
receipt_scans = Table('receipt_scans', metadata, *record_columns(),
    Column('actor_id',String,ForeignKey('users.id'),nullable=False),Column('payload_hash',String,nullable=False),
    Column('source_key',String),
    Column('status',String,nullable=False),Column('storage_key',String,nullable=False),Column('checksum',String,nullable=False),
    Column('filename',String,nullable=False),Column('media_type',String,nullable=False),Column('byte_size',Integer,nullable=False),
    Column('suggestions',JSON),Column('error',String),Column('attempts',Integer,nullable=False),
    Column('lease_until',String),Column('lease_token',String),Column('expires_at',String,nullable=False),
    Column('keep_indefinitely',Boolean,nullable=False),Column('expired_at',String),
    Column('purchase_id',String,ForeignKey('purchases.id'),unique=True))
for name in ('receipt_scan_id','expires_at','expired_at'):
    attachments.append_column(Column(name,String))
attachments.append_column(Column('keep_indefinitely',Boolean,nullable=False,server_default='0'))

Index('receipt_queue',receipt_scans.c.status,receipt_scans.c.created_at)

# Keep deployed review tables in the shared schema across branch changes.
monthly_review_schedule = Table('monthly_review_schedule', metadata,
                 Column('household_id', String, ForeignKey('households.id'), primary_key=True), Column('first_month', String, nullable=False))
monthly_reviews = Table('monthly_reviews', metadata,
                Column('id', String, primary_key=True), Column('household_id', String, ForeignKey('households.id'), nullable=False),
                Column('month', String, nullable=False), Column('status', String, nullable=False), Column('created_at', String),
                Column('snapshot', JSON), Column('report', JSON), Column('source_hash', String),
                Column('attempts', Integer, nullable=False), Column('next_attempt', String, nullable=False),
                Column('lease_until', String), Column('lease_token', String), UniqueConstraint('household_id', 'month'))
