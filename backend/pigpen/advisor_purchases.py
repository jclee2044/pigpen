"""Validate and commit purchases requested through the household advisor."""
from datetime import UTC, date, datetime
from decimal import Decimal
import re
from uuid import NAMESPACE_URL, UUID, uuid5

from pydantic import Field, TypeAdapter
from sqlalchemy import select

from . import schema as s
from .category_months import OTHER_CATEGORY_ID, resolve_month
from .contracts import Description, Model, Operation, PositiveMoney, Text
from .domain import month_bounds
from .errors import DomainError
from .records import get


class PurchaseDate(Model):
    transaction_date: date | None = Field(strict=True, description='Exact YYYY-MM-DD, or null if the user gave no date.')


class RecordPurchase(PurchaseDate):
    item: Text
    amount_minor: PositiveMoney
    amount_evidence: Text = Field(description='Verbatim amount from the user, including the currency when given.')
    category_id: UUID
    requested_category: Text | None = Field(description='Category the user explicitly named, or null if inferred.')
    merchant: Text | None
    description: Description | None
    category_explanation: Description | None


OPERATION = TypeAdapter(Operation)
SMALL_NUMBERS = {word: value for value, word in enumerate(
    'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen '
    'sixteen seventeen eighteen nineteen'.split())}
SMALL_NUMBERS.update({word: value * 10 for value, word in enumerate(
    'twenty thirty forty fifty sixty seventy eighty ninety'.split(), start=2)})
SMALL_NUMBERS['a'] = 1
SCALES = {'thousand': 1_000, 'million': 1_000_000, 'billion': 1_000_000_000}
CATEGORY_PHRASES = (
    re.compile(r'\b(?:under\s+(?:(?:the|a)\s+category\s+(?:(?:called|named)\s+)?)?|'
               r'category\s+(?:is|called|named)\s+|classify\s+it\s+as\s+)([^.!?\n]+)', re.IGNORECASE),
    re.compile(r'\bmake\s+([^.!?\n]+?)\s+the\s+category\b', re.IGNORECASE),
)


def spoken_number(text):
    total, group, ceiling = 0, 0, float('inf')
    for word in text.replace('-', ' ').split():
        if word == 'and':
            continue
        if word in SMALL_NUMBERS:
            group += SMALL_NUMBERS[word]
        elif word == 'hundred' and 0 < group < 10:
            group *= 100
        elif word in SCALES and 0 < group < 1000 and SCALES[word] < ceiling:
            ceiling = SCALES[word]
            total, group = total + group * ceiling, 0
        else:
            return None
    return total + group


def money_number(text):
    if re.fullmatch(r'(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?|\.\d{1,2}', text):
        return Decimal(text.replace(',', ''))
    return spoken_number(text)


def evidence_minor(text):
    text = re.sub(r'\s+', ' ', text.casefold()).lstrip().rstrip(' .!?')
    text = re.sub(r'^(?:us\$|\$|usd\b)\s*', '', text)
    parts = re.split(r' (?:us )?(?:dollars?|bucks?)\b', text, maxsplit=1)
    if len(parts) == 2:
        whole, tail = parts
        if tail:
            tail = re.fullmatch(r' (?:and )?(.+) cents?', tail)
            cents = money_number(tail[1]) if tail else None
            dollars = money_number(whole)
            if dollars is not None and dollars == int(dollars) and cents is not None and cents == int(cents) < 100:
                return dollars * 100 + cents
            return None
        text = whole
    elif text.endswith((' cent', ' cents')):
        cents = money_number(text.rsplit(' ', 1)[0])
        return cents if cents is not None and cents == int(cents) else None
    dollars = money_number(text)
    return dollars * 100 if dollars is not None else None


def user_details(question):
    details = [question.question]
    for turn in reversed(question.history):
        if turn.role == 'assistant' and '?' not in turn.content:
            break
        if turn.role == 'user':
            details.append(turn.content)
    return details


def verify_details(details, args):
    evidence = re.escape(args.amount_evidence)
    amount_pattern = rf'(?<![\w$€£¥.,/−-]){evidence}(?![\w/−-]|[.,]\d)'
    if evidence_minor(args.amount_evidence) != args.amount_minor or not any(
            re.search(amount_pattern, detail, re.IGNORECASE) for detail in details):
        raise DomainError('purchase_amount', 'The total needs clarification.')
    item = re.escape(args.item)
    if args.item.casefold() in {'item', 'purchase', 'a purchase', 'it', 'something'} or not any(
            re.search(rf'(?<!\w){item}(?!\w)', detail, re.IGNORECASE) for detail in details):
        raise DomainError('purchase_item', 'The purchase name needs clarification.')


def explicit_category(details, requested):
    for detail in details:
        for phrase in CATEGORY_PHRASES:
            if match := phrase.search(detail):
                name = re.sub(r',?\s+please\s*$', '', match[1], flags=re.IGNORECASE)
                return name.strip(' ”“"\'').casefold()
        if requested and re.search(rf'(?<!\w){re.escape(requested)}(?!\w)', detail, re.IGNORECASE):
            return requested.casefold()
    return None


def purchase_categories(service, conn, day):
    month = day[:7]
    month_bounds(month)
    plan = service.plan_rows(conn, month, month)
    ids, _, _ = resolve_month(month, *plan)
    active_users = set(conn.scalars(select(s.users.c.id).where(s.users.c.active, ~s.users.c.deleted)))
    return [
        {'id': row['id'], 'name': row['name']}
        for row in plan[0]
        if row['id'] in ids and not row['deleted'] and not row['parent_id'] and row['kind'] != 'savings'
        and (not row['owner_id'] or row['owner_id'] in active_users)
    ]


def operation_id(question):
    return uuid5(NAMESPACE_URL, f'pigpen/advisor/purchase/{question.actor_id}/{question.turn_id}')


def saved_purchase(conn, question):
    outcome = conn.scalar(select(s.operations.c.outcome).where(s.operations.c.id == str(operation_id(question))))
    if outcome and outcome['result'].get('purchaser_id') == str(question.actor_id):
        return outcome['result']
    return None


def record_purchase(service, question, args, today):
    details = user_details(question)
    verify_details(details, args)
    day = args.transaction_date.isoformat() if args.transaction_date else today
    with service.db.transaction() as conn:
        categories = purchase_categories(service, conn, day)
    requested = explicit_category(details, args.requested_category)
    if requested:
        category = next((row for row in categories if row['name'].casefold() == requested), None)
    else:
        category = next((row for row in categories if row['id'] == str(args.category_id)), None)
    if category is None:
        raise DomainError('category_unavailable', 'That category is unavailable for the purchase date.')
    if category['id'] == OTHER_CATEGORY_ID and not args.category_explanation:
        raise DomainError('category_explanation', 'Other requires an explanation.')
    identifier = operation_id(question)
    command = OPERATION.validate_python({
        'operation_id': identifier, 'entity_id': identifier, 'kind': 'purchase.create',
        'actor_id': question.actor_id, 'client_time': datetime.now(UTC),
        'data': {
            'item': args.item, 'amount_minor': args.amount_minor, 'category_id': category['id'],
            'transaction_date': day, 'merchant': args.merchant, 'description': args.description or '',
            'category_explanation': (args.category_explanation or '') if category['id'] == OTHER_CATEGORY_ID else '',
        },
    })
    try:
        return service.execute(command)['result']
    except DomainError as error:
        if error.code == 'operation_conflict':
            with service.db.transaction() as conn:
                previous = saved_purchase(conn, question)
            if previous:
                return previous
        raise


def purchase_answer(conn, purchase):
    category = get(conn, s.categories, purchase['category_id'])['name']
    day = date.fromisoformat(purchase['transaction_date'])
    amount, cents = divmod(purchase['amount_minor'], 100)
    total = f'${amount:,}' + (f'.{cents:02d}' if cents else '')
    return f'Recorded “{purchase["item"]}” for {total} on {day:%B} {day.day}, {day.year} under {category}.'
