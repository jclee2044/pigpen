"""Read item blocks in receipts with distinct unit, extended and net price fields."""
import re
from statistics import median

from .receipt_layout import group_rows
from .receipt_parser import (
    DAMAGED_PRICE, FOREIGN_CURRENCY, NET_PRICE_LABEL, PRICE_RANGE, SUBTOTAL_LABEL, SUMMARY, parse_receipt,
)

SKU = re.compile(r'[a-z]{1,6}\s*[-–]\s*\d{3,12}', re.I)
DECIMAL = re.compile(r'(\d{1,6})[.,](\d{2})')


def label(token):
    return token['text'].strip(' :;.').casefold()


def amount(text, discount=False):
    value = text.strip().replace(' ', '')
    if discount:
        if not (value.startswith('(') and value.endswith(')')):
            return None
        value = value[1:-1]
    match = DECIMAL.fullmatch(value.lstrip('$'))
    if match:
        return int(match[1]) * 100 + int(match[2])


def price_values(tokens, threshold=.85, discount=False):
    amounts = set()
    for token in tokens:
        value = amount(token['text'], discount)
        if value is not None and token['score'] >= threshold:
            amounts.add(value)
    return amounts


def recover_item_price(rows, read_cell):
    """Reread one damaged item price on a simple subtotal, tax and card receipt."""
    damaged = [i for i, row in enumerate(rows) if DAMAGED_PRICE.search(row['text'])]
    if len(damaged) != 1:
        return rows
    index = damaged[0]
    pieces = rows[index].get('tokens', [])
    if (len(pieces) < 2 or not DAMAGED_PRICE.fullmatch(pieces[-1]['text'])
            or SUMMARY.search(rows[index]['text'])):
        return rows
    # Require one contiguous summary and a matching card payment.
    stops = [i for i, row in enumerate(rows) if row.get('tokens')
             and re.fullmatch(SUBTOTAL_LABEL, label(row['tokens'][0]))]
    if len(stops) != 1 or not index < stops[0] <= len(rows) - 4:
        return rows
    stop = stops[0]
    fields = [r.get('tokens', []) for r in rows[stop:stop+4]]
    if any(len(field) != 2 or field[1]['score'] < .9 for field in fields):
        return rows
    sub, tax, total, card = fields
    if (label(tax[0]) not in ('tax', 'tas', 'sales tax') or label(total[0]) != 'total'
            or label(card[0]) not in ('visa', 'mastercard', 'credit', 'debit')
            or min(t[0]['score'] for t in (sub, total, card)) < .85):
        return rows
    subtotal, tax_value, charge, paid = [amount(field[1]['text']) for field in fields]
    if not subtotal or tax_value is None or not charge or charge != paid or charge <= tax_value:
        return rows
    if subtotal + tax_value != charge:
        # A leading 5 can be a dollar sign. Check the remaining printed digits
        # against tax, total, card payment and every recognized item price.
        raw = sub[1]['text'].strip()
        if not raw.startswith('5') or amount(raw[1:]) != charge - tax_value:
            return rows
        subtotal = charge - tax_value
    original = parse_receipt(rows)
    if original['amount_minor'] != charge:
        return rows
    box = pieces[-1]
    # A gap alone cannot supply the price. Require two complete readings
    # from the same box, preserving the original cents.
    known = sum(item['line_total_minor'] for item in original['line_items'])
    if known >= subtotal:
        return rows
    readings = read_cell(box, box['width'] * 1.14)
    matches = [r for r in readings if r['score'] >= .75 and r['text'].startswith('$')
               and r['text'][-3:] == box['text'][-3:] and amount(r['text']) == subtotal - known]
    if len(matches) < 2 or max(r['score'] for r in matches) < .85:
        return rows

    def replace_price(row, price):
        tokens = [*row['tokens'][:-1], {**row['tokens'][-1], **price}]
        return {**row, 'tokens':tokens, 'text':' '.join(t['text'] for t in tokens),
                'score':min(t['score'] for t in tokens)}

    fixed = rows.copy()
    fixed[index] = replace_price(rows[index], max(matches, key=lambda r: r['score']))
    fixed[stop] = replace_price(rows[stop], {'text':f'${subtotal//100}.{subtotal%100:02}'})
    result = parse_receipt(fixed)
    if result['amount_minor'] != charge or sum(i['line_total_minor'] for i in result['line_items']) != subtotal:
        return rows
    return fixed


def bands(tokens, tolerance):
    """Group alternate readings at the same physical line, preserving repeats."""
    groups = []
    for token in sorted(tokens, key=lambda t: t['raw_y']):
        if groups and token['raw_y'] - groups[-1][0]['raw_y'] < tolerance:
            groups[-1].append(token)
        else:
            groups.append([token])
    return groups


def description_tokens(sku, body, gap, name_offset):
    y, h = sku['raw_y'], sku['height']
    return [t for t in body if y + .25*h < t['raw_y'] < y + 1.4*h
            and abs(t['x'] - sku['x'] - name_offset) < gap * .42
            and t['score'] >= .84 and re.search('[a-z]{2}', t['text'], re.I)
            and not SKU.fullmatch(label(t)) and not NET_PRICE_LABEL.fullmatch(label(t))]


def spelling(text):
    return re.sub(r'[^\w]', '', text.casefold())


def verified_name(readings):
    if readings:
        best = max(readings, key=lambda t: t['score'])
        agreeing = [t for t in readings if spelling(t['text']) == spelling(best['text'])]
        if best['score'] >= .975 or len(agreeing) >= 2:
            return best['text'].strip()
    return None


def within_one_letter(first, second):
    return len(first) == len(second) and sum(a != b for a,b in zip(first,second)) <= 1


def check_small_names(anchors, readings, names, read_word):
    """Use another occurrence of a code to corroborate a reading of this row."""
    by_code = {}
    for i, anchor in enumerate(anchors):
        if anchor['score'] >= .92:
            by_code.setdefault(label(anchor), []).append(i)
    remaining = 12
    for group in by_code.values():
        if len(group) < 2 or len({names[i] for i in group}) == 1:
            continue
        known = {spelling(names[i]): names[i] for i in group if names[i]}
        if not known or len(known) > 2 or not within_one_letter(min(known),max(known)):
            continue
        # Prices remain separate. Even a repeated product code does not supply
        # a missing description. Every occurrence must show the same spelling.
        common = set(known)
        for i in group:
            local = {spelling(t['text']) for t in readings[i] if t['score'] >= .9}
            if readings[i] and remaining and not known.keys() <= local and read_word:
                remaining -= 1
                box = min(readings[i],key=lambda t:t['height'])
                local.update(spelling(t['text']) for t in read_word(box) if t['score'] >= .94)
            common &= local
            if not common:
                break
        if len(common) == 1:
            name = known[common.pop()]
            for i in group:
                names[i] = name
        elif len(known) > 1:
            for i in group:
                names[i] = None


def item_block(sku, body, tokens, header):
    y, h = sku['raw_y'], sku['height']
    qty_x, unit_x, total_x = (header[k]['center_x'] for k in ('qty', 'price', 'total'))
    gap = total_x - unit_x
    markers = [t for t in body if abs(t['x'] - sku['x']) < gap * .4 and NET_PRICE_LABEL.fullmatch(label(t))]
    if len(bands(markers, h*.45)) != 1:
        return set(), set()
    net_y = median(t['raw_y'] for t in markers)
    # Measure this block's own skew from the printed price row. A curled or
    # rotated receipt can place the net price level with the NEXT left-hand SKU.
    units = [t for t in tokens if abs(t['center_x'] - unit_x) < .48*gap
             and abs(t['raw_y']-y) < .85*h and amount(t['text']) is not None]
    unit_y = median(t['raw_y'] for t in units) if units else y
    column = [t for t in tokens if abs(t['center_x'] - total_x) < .56*gap]
    gross_boxes = [t for t in column if abs(t['raw_y']-unit_y) < .36*h
                   and amount(t['text']) is not None]
    gross_y = median(t['raw_y'] for t in gross_boxes) if gross_boxes else unit_y
    target = net_y + gross_y - y
    net_boxes = [t for t in column if abs(t['raw_y'] - target) < .47*h]
    net = price_values(net_boxes)
    gross = price_values(gross_boxes)
    quantities = {t['text'].strip() for t in body if t['score'] >= .9
                  and abs(t['center_x'] - qty_x) < gap*.4 and abs(t['raw_y'] - unit_y) < .45*h
                  and t['text'].strip().isdigit()}
    if quantities == {'1'}:
        gross.update(price_values(units))
    if gross:
        net = {value for value in net if value <= max(gross)}
    decreases = [t for t in column if gross_y+.42*h < t['raw_y'] < target-.28*h
                 and amount(t['text'], discount=True) is not None]
    deductions = [price_values(group, .84, discount=True) for group in bands(decreases, h*.42)]
    calculated = set()
    if deductions and all(len(values) == 1 for values in deductions):
        discount = sum(next(iter(values)) for values in deductions)
        calculated = {value-discount for value in gross if value >= discount}
    consistent = net & calculated
    if consistent:
        return consistent, consistent
    # An arithmetic-only suggestion must reconcile across the complete receipt.
    # A conflicting direct reading is never silently replaced for a partial list.
    direct = {v for v in net if v in price_values(net_boxes,.97) or
              sum(amount(t['text']) == v and t['score'] >= .9 for t in net_boxes) >= 2}
    return net | calculated, direct if not calculated else set()


def reconcile(candidates, subtotal):
    """Return the sole sequence of observed amounts adding to a printed subtotal."""
    if subtotal is None or not all(candidates):
        return None
    # Track ambiguity without enumerating permutations of repeated products.
    states = {0: ()}
    for values in candidates:
        updated = {}
        for prior, sequence in states.items():
            for value in values:
                new = prior + value
                if new <= subtotal:
                    updated[new] = None if sequence is None or new in updated else (*sequence, value)
        if len(updated) > 512:
            return None
        states = updated
    return states.get(subtotal)


def table_header(tokens, first='description'):
    """Find the four ordered headings, allowing a misread letter in up to two."""
    if len(tokens) < 4:
        return None
    columns = (first, 'qty', 'price', 'total')
    header = {}
    exact = 0
    for token in sorted(tokens, key=lambda t: t['center_x']):
        word = label(token)
        for column in columns:
            if within_one_letter(word, column):
                if column in header:
                    return None
                header[column] = token
                exact += word == column
                break
    if tuple(header) == columns and exact >= 2:
        return header
    return None


def wrapped_items(rows, start, stop, header):
    """Item code and prices on one line, description immediately below."""
    unit, total = (header[key]['center_x'] for key in ('price', 'total'))
    gap = total - unit
    body = rows[start+2:stop]
    codes = [i for i, row in enumerate(body) if row['tokens'] and
             re.fullmatch(r'\d{3,12}\s*[-–]\s*[a-z]+', label(row['tokens'][0]))]
    if not codes or gap <= 0:
        return rows
    items = []
    for i in codes:
        if i+1 >= len(body) or i+1 in codes:
            continue
        cells = body[i]['tokens']
        code = cells[0]
        name = body[i+1]
        # Quantity is often too narrow for OCR. Never multiply or add the
        # prices. Only the value printed under Total is the extended price.
        prices = [t for t in cells if amount(t['text']) is not None]
        if (len(prices) != 2 or any(abs(t['center_x']-x) > .4*gap for t,x in zip(prices, (unit,total)))
                or prices[-1]['score'] < .9 or name['score'] < .9
                or not name['tokens'] or not re.search(r'[a-z]{2}', name['text'], re.I)
                or any(t['center_x'] >= header['qty']['center_x'] or amount(t['text']) is not None
                       for t in name['tokens'])
                or not 0 < name['tokens'][0]['raw_y']-code['raw_y'] <= 1.8*code['height']):
            continue
        items.append({'description':name['text'].strip(), 'line_total_minor':amount(prices[-1]['text'])})
    subtotal = price_values(rows[stop]['tokens'], .9)
    complete = len(items) == len(codes) and subtotal == {sum(item['line_total_minor'] for item in items)}
    table = {'text':'Item table', 'score':1, 'net_items':items, 'partial_net_items':not complete}
    return rows[:start] + [table] + rows[stop:]


def group_purchase_rows(tokens):
    """An overlapping tier box can steal the price from the add-on beside it."""
    return group_rows([t for t in tokens if not PRICE_RANGE.fullmatch(t['text'].strip())])


def split_purchase_subtotal(rows, index, original):
    """Check a fragmented retry against the original printed price cell."""
    if not original or len(original['tokens']) < 2:
        return None
    price = original['tokens'][-1]
    # Overlapping detection boxes can put the price on its own row, with
    # the last stroke of the label appearing again as an isolated character.
    for other in rows[max(0, index-1):index+2]:
        match = re.fullmatch(r'(?:[1Il]\s+)?(\$?\d+\.\d\d)', other['text'].strip())
        if not match or other['score'] < .9 or not other.get('tokens'):
            continue
        box = other['tokens'][-1]
        if (abs(box['raw_y'] - price['raw_y']) < .4 * price['height']
                and abs(box['x'] + box['width'] - price['x'] - price['width']) < .5 * price['height']
                and amount(match[1]) == amount(price['text'])):
            return amount(match[1])
    return None


def purchase_section(rows, original=None):
    """Locate an explicitly bounded retail section, excluding taxable subtotals."""
    start = next((i for i, row in enumerate(rows) if row['score'] >= .85 and
                  row['text'].strip(' -–—').casefold() == 'purchases'), None)
    if start is None:
        return None
    for stop in range(start + 1, len(rows)):
        row = rows[stop]
        match = re.fullmatch(r'purchase\s+subtotal\s*:?\s*(\$?\d+\.\d\d)', row['text'].strip(), re.I)
        if match and row['score'] >= .9 and (subtotal := amount(match[1])):
            return start, stop, subtotal
        if row['score'] >= .9 and label(row) == 'purchase subtotal':
            if subtotal := split_purchase_subtotal(rows, stop, original):
                return start, stop, subtotal
        if SUMMARY.search(row['text']) or FOREIGN_CURRENCY.search(row['text']):
            break
    return None


def recover_purchase_section(rows, read_band):
    """Retry dense print once. Never infer missing prices from the difference."""
    section = purchase_section(rows)
    if not section:
        return rows
    start, stop, subtotal = section

    def reconciles(body):
        items = parse_receipt(body)['line_items']
        return sum(item['line_total_minor'] for item in items) == subtotal

    if reconciles(rows[start+1:stop]) or not rows[start].get('tokens') or not rows[stop].get('tokens'):
        return rows
    header, footer = rows[start]['tokens'][0], rows[stop]['tokens'][0]
    height = max(header['height'], footer['height'])
    if not 0 < footer['raw_y'] - header['raw_y'] <= 30 * height:
        return rows
    retry = read_band(header['raw_y'] - 1.25 * height, footer['raw_y'] + 1.25 * height)
    reread = purchase_section(retry, rows[stop])
    if reread and reread[2] == subtotal:
        body = retry[reread[0]+1:reread[1]]
        if reconciles(body):
            return rows[:start+1] + body + rows[stop:]
    partial = {**rows[start], 'partial_net_items': True, 'partial_purchase': True}
    return rows[:start] + [partial] + rows[start+1:]


def read_item_table(rows, read_region, read_cell, read_word=None):
    """Identify the printed columns before interpreting any item codes."""
    for start, row in enumerate(rows):
        header = table_header(row['tokens'])
        if not header and start+1 < len(rows) and within_one_letter(label(rows[start+1]), 'description'):
            header = table_header(row['tokens'], 'item')
        if header:
            break
    else:
        return rows
    if any(FOREIGN_CURRENCY.search(r['text']) for r in rows):
        return rows
    stop = next((i for i in range(start+1, len(rows)) if any(
        label(t) in ('subtotal','sub total','sub-total') for t in rows[i]['tokens'])), None)
    if stop is None:
        return rows
    if 'item' in header:
        return wrapped_items(rows, start, stop, header)
    body = [t for r in rows[start+1:stop] for t in r['tokens']]
    if not any(SKU.fullmatch(label(t)) for t in body) or not any(NET_PRICE_LABEL.fullmatch(label(t)) for t in body):
        return rows
    unit_x, total_x = (header[field]['center_x'] for field in ('price','total'))
    gap = total_x-unit_x
    if gap <= 0 or not header['description']['center_x'] < header['qty']['center_x'] < unit_x:
        return rows
    h = median(t['height'] for t in body if SKU.fullmatch(label(t)))
    sub = next(t for t in rows[stop]['tokens'] if label(t) in ('subtotal','sub total','sub-total'))
    left = min(t['x'] for t in body)
    extra = read_region(left-h/2, total_x+gap, header['total']['raw_y']-h, sub['raw_y'], h)
    tokens = [*body, *extra]
    ids = [t for t in tokens if SKU.fullmatch(label(t)) and t['x'] < header['description']['x']+.2*gap
           and header['total']['raw_y']+.4*h < t['raw_y'] < sub['raw_y']-.4*h]
    anchors = [max(group,key=lambda t:t['score']) for group in bands(ids,.45*h)]
    name_offset = header['description']['x'] - anchors[0]['x'] if anchors else 0
    readings, blocks = [], []
    for sku, end in zip(anchors, [t['raw_y'] for t in anchors[1:]] + [sub['raw_y']]):
        block = [t for t in tokens if sku['raw_y']-.2*sku['height'] <= t['raw_y'] < end-.18*sku['height']]
        readings.append(description_tokens(sku,block,gap,name_offset))
        blocks.append(item_block(sku,block,tokens,header))
    names = [verified_name(options) for options in readings]
    if h < 20:
        check_small_names(anchors,readings,names,read_word)
    sub_values = price_values(rows[stop]['tokens'])
    subtotal = next(iter(sub_values)) if len(sub_values)==1 else None
    resolved = reconcile([options for options,_ in blocks], subtotal)
    net_markers = [t for t in tokens if NET_PRICE_LABEL.fullmatch(label(t)) and t['x'] < header['description']['x']]
    if len(bands(net_markers,.45*h)) > len(anchors):
        resolved = None
    items = []
    unnamed = []
    for i,(_,direct) in enumerate(blocks):
        name = names[i]
        if resolved is not None:
            value = resolved[i]
        elif len(direct) == 1:
            value = next(iter(direct))
        else:
            continue
        if name is None:
            if anchors[i]['score'] < .95:
                continue
            code = anchors[i]['text'].strip()
            name = f'Item {code}'
            unnamed.append(code)
        items.append({'description':name, 'line_total_minor':value})
    footer = check_summary(rows[stop:], total_x, gap, read_cell, subtotal)
    table = {'text':'Item table','score':1,'net_items':items,
             'unclear_item_codes':unnamed,
             'partial_net_items':len(items)!=len(blocks) or not blocks or resolved is None}
    return rows[:start] + [table] + footer


def check_summary(rows, total_x, gap, read_cell, subtotal):
    """A second reading of the printed total must agree with subtotal plus tax."""
    if subtotal is None:
        return rows
    fields = {}
    for i,row in enumerate(rows[:8]):
        for t in row['tokens']:
            kind = label(t)
            if kind in ('tax','taxi','sales tax','total','card'):
                key = 'tax' if kind in ('tax','taxi','sales tax') else kind
                boxes = [p for p in row['tokens'] if abs(p['center_x'] - total_x) < gap*.65 and re.search(r'\d', p['text'])]
                if boxes and key not in fields:
                    fields[key] = (i, max(boxes,key=lambda p:p['center_x']))
    if not {'tax','total'} <= fields.keys():
        return rows
    # Fees, multiple taxes or split summary rows need the ordinary total logic.
    total_row = fields['total'][0]
    if not 0 < fields['tax'][0] < total_row or any(
        i != fields['tax'][0] and any(amount(t['text']) is not None for t in row['tokens'])
        for i,row in enumerate(rows[1:total_row],1)
    ):
        return rows
    values = {k:price_values([box]) for k,(_,box) in fields.items()}
    def supported():
        return {subtotal+t for t in values['tax'] if subtotal+t in values['total']
                and ('card' not in values or subtotal+t in values['card'])}
    matches = supported()
    if not matches:
        for k,(_,box) in fields.items():
            values[k].update(price_values(read_cell(box, gap), .87))
        matches = supported()
    if len(matches)!=1:
        return [{**row,'net_total_conflict':True} if i==fields['total'][0] else row for i,row in enumerate(rows)]
    final = matches.pop()
    result = rows.copy()
    for k,(i,_) in fields.items():
        value = final - subtotal if k=='tax' else final
        result[i] = dict(text=f'{k} ${value//100}.{value%100:02}',score=.99)
    return result
