from hashlib import sha256
import json
from sqlalchemy import select
from . import schema as s
from .errors import DomainError

OFFLINE_KINDS={'purchase.create','request.create','vote.set'}


def push(service, operations):
    outcomes=[]
    for operation in operations:
        try:
            if operation.kind not in OFFLINE_KINDS:
                raise DomainError('online_only','This operation requires the online endpoint')
            outcomes.append({'ok':True,**service.execute(operation)})
        except DomainError as exc:
            outcomes.append({'ok':False,'operation_id':str(operation.operation_id),'status':exc.status,**exc.body()})
    return {'outcomes':outcomes}


def cursor_token(change):
    return sha256(json.dumps(change, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def pull(db, cursor, limit, token=None):
    with db.transaction() as c:
        # The log is append-only. Include the boundary to check for divergent restores.
        rows = c.execute(select(s.changes).where(s.changes.c.cursor >= cursor)
                         .order_by(s.changes.c.cursor).limit(limit + 2)).mappings().all()
        boundary = dict(rows.pop(0)) if cursor and rows and rows[0]['cursor'] == cursor else None
        if (cursor and not boundary) or (token is not None and token != cursor_token(boundary)):
            raise DomainError('cursor', 'Unknown sync cursor; fetch a snapshot', 409)
        page = [dict(r) for r in rows[:limit]]
        result = {'changes': page, 'next_cursor': page[-1]['cursor'] if page else cursor,
                  'has_more': len(rows) > limit}
        if token is not None:
            result['cursor_token'] = cursor_token(page[-1]) if page else token
        return result


def snapshot(db, with_token=False):
    with db.transaction() as c:
        # BEGIN establishes the same SQLite read snapshot for head and all tables.
        head = c.execute(select(s.changes).order_by(s.changes.c.cursor.desc()).limit(1)).mappings().first()
        records = {resource: [dict(r) for r in c.execute(select(table)).mappings()]
                   for resource, table in s.RESOURCES.items()}
        result = {'cursor': head['cursor'] if head else 0, 'records': records}
        if with_token:
            result['cursor_token'] = cursor_token(dict(head) if head else None)
        return result
