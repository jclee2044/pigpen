"""Re-read damaged prices in the tax-coded column on grocery receipts."""
import re
from collections import Counter
from statistics import median

from .receipt_item_table import amount, reconcile, spelling, within_one_letter
from .receipt_parser import PAY_ROW, STORE_COUPON, SUMMARY, WEIGHT_RATE, money, parse_receipt, printed_item_count


def verified_price(read_cell, price, right, height, expected):
    """Crop just left of the tax marker and require agreement with visible digits."""
    box = {**price, 'height': height, 'center_x': right - 1.32 * height}
    readings = read_cell(box, height * 1.86)
    clear = [reading for reading in readings if reading['score'] >= .9
             and re.fullmatch(r'\d+\.\d{2}', reading['text'])]
    if len(clear) < 3 or len({reading['text'] for reading in clear}) != 1:
        return None
    value = clear[0]['text']
    if expected.startswith('.'):
        if not value.endswith(expected):
            return None
    elif value != expected:
        return None
    return {**price, 'text': value, 'score': min(reading['score'] for reading in clear)}


def read_grocery_prices(rows, read_cell):
    if not any(STORE_COUPON.match(before['text']) and PAY_ROW.match(after['text'])
               for before, after in zip(rows, rows[1:])):
        return rows
    result = rows.copy()
    attempts = 0
    for index, row in enumerate(rows):
        text = row['text']
        tokens = row.get('tokens', [])
        if SUMMARY.search(text):
            break
        if (len(tokens) < 2 or PAY_ROW.match(text) or STORE_COUPON.match(text)
                or not re.search('[a-zA-Z]', tokens[0]['text'])):
            continue
        last = tokens[-1]
        fused = re.fullmatch(r'(\d+\.\d{2})[18]', last['text'])
        if fused:
            expected = fused[1]
            price = last
            right = last['x'] + last['width'] * .76
            label = tokens[:-1]
        elif len(tokens) >= 3 and re.fullmatch(r'[BTI18]', last['text'], re.I):
            price = tokens[-2]
            label = tokens[:-2]
            right = last['x']
            if re.fullmatch(r'\d+\.\d{2}', price['text']):
                result[index] = {**row, 'score': min(t['score'] for t in tokens[:-1])}
                continue
            if not re.fullmatch(r'\d{2}', price['text']):
                continue
            expected = '.' + price['text']
        else:
            continue
        if attempts >= 12:
            continue
        attempts += 1
        corrected = verified_price(read_cell, price, right, row['height'], expected)
        if not corrected:
            continue
        verified = [*label, corrected]
        result[index] = {**row, 'text': ' '.join(t['text'] for t in verified),
                         'score': min(t['score'] for t in verified), 'tokens': verified}
    return result


def grocery_blocks(body, pitch):
    """Locate product rows from the labels, even when a price cell was missed."""
    blocks = []
    for index, row in enumerate(body):
        text = row['text'].strip()
        if PAY_ROW.match(text):
            if not index or not re.match(r'[s589]c\s', body[index-1]['text'], re.I):
                return []
            coupon = body[index-1]
            step = row['y'] - coupon['y']
            if not .6 * pitch < step < 1.4 * pitch:
                return []
            # A blurred coupon can drift toward either neighbor. Check the
            # two-line product-to-net distance before extrapolating its center.
            if blocks and (abs(blocks[-1][0]['y'] - (coupon['y'] - step)) < pitch * .5 or
                           abs(row['y'] - blocks[-1][0]['y'] - 2*pitch) < pitch * .35):
                product, previous = blocks.pop()
                if previous:
                    return []
            else:
                product = {'y': coupon['y'] - step, 'tokens': [], 'text': ''}
            blocks.append((product, {**row, 'coupon': coupon}))
        elif not re.match(r'^[s589]c\b', text, re.I) and not WEIGHT_RATE.fullmatch(text):
            if blocks and abs(row['y'] - blocks[-1][0]['y']) < pitch * .45:
                if len(text) > len(blocks[-1][0]['text']):
                    blocks[-1] = row, None
            else:
                blocks.append((row, None))
    return blocks


def join_coupon_fragments(body, pitch):
    """A coupon code and its description can be detected as two overlapping rows."""
    merged = []
    for row in body:
        if (merged and abs(row['y'] - merged[-1]['y']) < .4 * pitch and
                any(STORE_COUPON.match(part['text'] + ' ') for part in (row, merged[-1]))):
            previous = merged.pop()
            pieces = sorted(previous['tokens'] + row['tokens'], key=lambda token: token['x'])
            row = {**row, 'tokens': pieces, 'text': ' '.join(token['text'] for token in pieces),
                   'score': min(row['score'], previous['score'])}
        merged.append(row)
    return merged


def locate_missing_rows(blocks, pitch, sold):
    """Propose crop positions only when whole-line gaps explain the printed count."""
    if not sold or len(blocks) >= sold:
        return blocks
    located = []
    for product, sale in blocks:
        if located:
            previous, previous_sale = located[-1]
            top = (previous_sale or previous)['y']
            distance = product['y'] - top
            steps = round(distance / pitch)
            if 2 <= steps <= 4 and abs(distance / pitch - steps) < .25:
                for step in range(1, steps):
                    located.append(({'y': top + distance * step / steps, 'tokens': [], 'text': ''}, None))
        located.append((product, sale))
    return located if len(located) == sold else blocks


def grocery_cells(body, blocks, pitch, discounts):
    """Trace the moving edges of the name, regular-price and sale-price columns."""
    paid, regular, descriptions = [], [], []
    for row in body:
        first, *rest = row['tokens']
        if PAY_ROW.match(row['text']):
            if rest and re.fullmatch(r'\d+\.\d\d', rest[-1]['text']):
                paid.append(rest[-1])
        else:
            if not re.match(r'^sc\b', row['text'], re.I) and re.search('[a-z]{3}', first['text'], re.I):
                descriptions.append(first['x'])
            if rest and re.fullmatch(r'\d+\.\d\d\s*-?[BTI018]', rest[-1]['text'], re.I):
                regular.append(rest[-1])
    if min(len(paid), len(regular), len(descriptions)) < 3:
        return []
    name_start = median(descriptions)
    name_end = median(token['x'] for token in paid) - pitch * .85
    if name_end - name_start < pitch * 3:
        return []
    offsets = [row['tokens'][0]['raw_y'] - row['y'] for row in body]
    offset = median(offsets)
    if abs(offset) < .15 * pitch:
        offset = 0
    # Row positions have been deskewed. Map both ends back into the original
    # photograph before cropping, or an angled line may lose its last digit.
    price_offsets = [token['raw_y'] - row['y'] for row in body for token in row['tokens']
                     if token['x'] > name_end and re.search(r'\d+\.\d\d', token['text'])]
    price_offset = median(price_offsets) if price_offsets else offset
    cells = []
    for index, (product, sale) in enumerate(blocks):
        y = product['y']
        nearby = [row['y'] for row in body if abs(row['y'] - y) < 8 * pitch]
        steps = [after-before for before, after in zip(nearby, nearby[1:]) if .65*pitch < after-before < 1.35*pitch]
        step = median(steps) if steps else pitch
        first = next(iter(product['tokens']), None)
        left = first['x'] if first and abs(first['x'] - name_start) < step else name_start
        label_end = name_end
        if offset and not sale:
            left = min(left, name_start)
            if first and first['x'] + first['width'] > name_end:
                label_end = min(name_end + step, first['x'] + first['width'] + step*.3)
        cells.append((left - step*.25, label_end, y + offset, step))
        price_row = sale or product
        center = price_row['y']
        column = paid if sale else regular
        neighbors = sorted(column, key=lambda token: abs(token['raw_y'] - center))[:7]
        right = median(token['x'] + token['width'] for token in neighbors)
        if not sale:
            right -= step
        price = next((token for token in reversed(price_row['tokens'])
                      if token['x'] > right - 4*step and abs(token['raw_y'] - center - price_offset) < step*.4), None)
        if price:
            center = price['raw_y']
        else:
            center += price_offset if offset else step * .12
        cells.append((right - 3.5*step, right, center, step))
        if (sale and len(discounts) < 8 and not money(sale['coupon']['text'])
                and not money(product['text']) and re.search(r'\bPC\b', product['text'], re.I)):
            nearby_prices = sorted(regular, key=lambda token: abs(token['raw_y'] - center))[:7]
            edge = median(token['x'] + token['width'] for token in nearby_prices) - step
            discounts[index] = [(edge - 3.6*step, edge, row['y'] + price_offset, step)
                                for row in (product, sale['coupon'])]
    return cells


def supported_spelling(name, choices, detected):
    """Resolve single-character disagreements only with a complete observed label."""
    variants = Counter(token['text'] for token in choices if within_one_letter(name, token['text']))
    sizes = {'SMALL', 'MEDIUM', 'LARGE', 'MINI', 'JUMBO', 'EXTRA'}
    if sizes.intersection(name.split()) and sum(t['text'] == name and t['score'] >= .92 for t in choices) >= 2:
        return name
    for variant, count in variants.most_common():
        if variant == name:
            continue
        index = next(i for i, char in enumerate(name) if variant[i] != char)
        # An intact size word needs independent readings at high confidence.
        if (count >= 2 and sizes.intersection(variant.split()).difference(name.split())
                and sum(t['text'] == variant and t['score'] >= .92 for t in choices) >= 2):
            return variant
        # Restored pixels can turn a letter into a similar digit or an I into
        # a T. Require the original detection to corroborate the disputed glyph.
        if (len(detected) == len(name) and detected[index] == variant[index]
                and sum(a != b for a, b in zip(variant, detected)) <= 2
                and {variant[index], name[index]} in ({'I','T'}, {'B','8'}, {'O','0'}, {'I','1'})
                and (count >= 2 or (variant[index].isalpha() and name[index].isdigit()))):
            return variant
    return name


def grocery_name(product, sale, readings, initials):
    """Choose a spelling seen on this product, using its coupon as supporting text."""
    labels = [token for token in product['tokens'] if re.search('[a-z]{3}', token['text'], re.I)]
    choices = [token for token in readings + labels if token['score'] >= .85
               and re.search('[a-z]{3}', token['text'], re.I) and not money(token['text'])
               and not PAY_ROW.match(token['text']) and not STORE_COUPON.match(token['text'])]
    if not choices:
        return None
    def key(token):
        return spelling(token['text']).replace('_', '')

    support = Counter(key(token) for token in choices)
    if sale:
        coupon = sale['coupon']['tokens'][0]
        repeated = spelling(STORE_COUPON.sub('', coupon['text']))
        if coupon['score'] >= .95 and repeated in support:
            support[repeated] += 5
        elif len(repeated) >= 8 and coupon['score'] >= .8:
            for variant in support:
                if variant.startswith(repeated) and len(variant) == len(repeated) + 1:
                    support[variant] += 3
    best = max(choices, key=lambda token: (support[key(token)], token['score']))
    if support[key(best)] < 2 and best['score'] < .9:
        return None
    if labels and labels[0]['score'] >= .95:
        original = key(labels[0])
        if (len(original) > len(key(best)) and original.startswith(key(best))) or (
                not sale and support[original] >= 3 and labels[0]['score'] >= best['score']):
            best = labels[0]
    name = best['text'].replace('_', ' ').strip(' "')
    if sale and labels and coupon['score'] >= .9 and repeated == key(labels[0]):
        name = labels[0]['text'].strip()
    if any(token.get('restored') for token in readings):
        name = supported_spelling(name, choices, labels[0]['text'] if labels else '')
    name = re.sub(r'\s+PC$', '', name, flags=re.I)
    if (sale and len(initials) == 2 and coupon['score'] >= .94
            and repeated == spelling(initials + name[2:]) and name[2:3] == ' '):
        name = initials + name[2:]
    if len(initials) == 2 and name.startswith(initials[0]) and name[2:3] == ' ':
        for token in choices:
            if token['score'] >= .9 and token['text'] == initials + name[2:]:
                name = token['text']
                break
    if re.match(r'^wt\s', product['text'], re.I) and not name.lower().startswith('wt '):
        name = 'WT ' + name
    return name


def coupon_difference(gross, savings):
    """Require two separate, unambiguous printed readings before subtraction."""
    amounts = []
    for readings in (gross, savings):
        votes = Counter(amount(token['text']) for token in readings if token['score'] >= .85)
        values = {value for token in readings if token['score'] >= .9
                  and (value := amount(token['text'])) and votes[value] >= 2}
        if len(values) != 1:
            return None
        amounts.append(values.pop())
    return amounts[0] - amounts[1] if amounts[0] > amounts[1] else None


def grocery_amounts(product, sale, readings):
    """Keep only values observed in the correct column of this physical row."""
    row = sale or product
    votes = Counter(amount(token['text']) for token in readings if token['score'] >= .8)
    candidates = {value for token in readings if token['score'] >= .9
                  and (value := amount(token['text'])) and votes[value] >= 2}
    for token in row['tokens']:
        match = re.fullmatch(r'(?:PC\s*)?(\d+\.\d\d)(?:\s*[BTI]|\s+[018])?', token['text'], re.I)
        if match and token['score'] >= .85:
            candidates.add(amount(match[1]))
    if sale:
        coupon = sale['coupon']
        gross, savings = money(product['text']), money(coupon['text'])
        if (min(product.get('score', 0), coupon['score']) >= .9 and len(gross) == len(savings) == 1
                and re.search(r'\.\d\d\s*-', coupon['text'])):
            computed = gross[0][1] - abs(savings[0][1])
            candidates = {value for value in candidates if value == computed or votes[value] >= 4}
    return candidates


def confirm_prefix(name, readings, prefixes):
    """Use separate leading-word crops to choose between full, near-identical labels."""
    if not name or not prefixes:
        return name
    votes = Counter()
    candidates = {}
    for token in readings:
        variant = token['text'].strip().replace('_', ' ')
        if (token['score'] >= .9 and within_one_letter(name, variant)
                and not money(variant) and not PAY_ROW.match(variant) and not STORE_COUPON.match(variant)):
            candidates[spelling(variant)] = variant
    for prefix in prefixes:
        key = spelling(prefix['text'].replace('_', ' '))
        if prefix['score'] >= .85 and len(key) >= 5:
            votes.update(label for label in candidates if label.startswith(key))
    best = votes.most_common(2)
    if best and best[0][1] >= 2 and (len(best) == 1 or best[0][1] > best[1][1]):
        if best[0][0] != spelling(name):
            return candidates[best[0][0]]
    return name


def recheck_uncertain_rows(blocks, cells, readings, names, prices, alternatives, initials, target, retry_cells):
    """Revisit weak rows only. A retry must resolve the entire receipt uniquely."""
    requests = {}
    for index, (product, sale) in enumerate(blocks):
        support = sum(t['score'] >= .9 and amount(t['text']) in prices[index] for t in readings[2*index+1])
        label, price = cells[2*index:2*index+2]
        missing = not any(re.search('[a-z]{3}', t['text'], re.I) for t in product['tokens'])
        if support >= 3 and names[index] and not missing:
            continue
        if len(requests) >= 10:
            return None
        left, right, y, step = label
        if missing and sale:
            # The coupon repeats the product name, one line above the net.
            y = price[2] - step
            right = max(right-step, sale['coupon']['tokens'][0]['x'] + sale['coupon']['tokens'][0]['width'])
        elif product['tokens'] and not sale:
            first = product['tokens'][0]
            # A long label may extend beyond the usual width. Keep the
            # right edge clear of the separate regular-price column.
            if abs(first['x'] - left) < step and not money(first['text']):
                right = min(right+step, first['x'] + first['width'] + step*.35)
        requests[index] = ((left-step*.2, right, y, step), price if support < 3 else None)
    if not requests:
        return None
    extra = retry_cells([cell for pair in requests.values() for cell in pair if cell])
    proposed = [options.copy() for options in alternatives]
    labels = names.copy()
    results = iter(extra)
    for index, (_, price) in requests.items():
        product, sale = blocks[index]
        observations = next(results)
        prefixes = [t for t in observations if t.get('prefix')]
        full = readings[2*index] + [t for t in observations if not t.get('prefix')]
        candidate = confirm_prefix(grocery_name(product, sale, full, initials), full, prefixes)
        if candidate and (not names[index] or spelling(candidate) != spelling(names[index])):
            labels[index] = candidate
        if price:
            proposed[index].update(grocery_amounts(product, sale, next(results)))
    values = reconcile(proposed, target)
    if values and all(labels):
        return labels, values
    return None


def recover_grocery_items(rows, read_cells, retry_cells=None):
    """Reconcile a second reading or retain a clearly flagged partial list."""
    sales = [index for index, row in enumerate(rows) if PAY_ROW.match(row['text'])]
    if len(sales) < 3 or sales[0] < 2:
        return rows
    tax_index = next((index for index in range(sales[-1]+1, len(rows))
                      if re.fullmatch(r'ta[xk]\s+\$?\d+\.\d\d', rows[index]['text'], re.I)), None)
    if tax_index is None or tax_index+1 >= len(rows) or 'BALANCE' not in rows[tax_index+1]['text'].upper():
        return rows
    review = parse_receipt(rows)
    charged = review['amount_minor']
    if not charged:
        return rows
    tax = money(rows[tax_index]['text'])[0][1]
    printed_taxes = {values[0][1] for row in rows[tax_index+1:] if row.get('score', 0) >= .9
                     and re.match(r't[ou]tal tax\b', row['text'], re.I)
                     and len(values := money(row['text'])) == 1}
    if (printed_taxes and printed_taxes != {tax}) or (not printed_taxes and rows[tax_index]['score'] < .85):
        return rows
    target = charged - tax
    sold = printed_item_count(rows)
    initial = review['line_items']
    if sum(item['line_total_minor'] for item in initial) == target and (not sold or len(initial) == sold):
        return rows
    start = sales[0] - 2
    while start and money(rows[start-1]['text']) and not WEIGHT_RATE.fullmatch(rows[start-1]['text']):
        start -= 1
    end = next((index for index in range(sales[-1]+1, tax_index)
                if 'FUEL POINTS' in rows[index]['text'].upper()), tax_index)
    body = rows[start:end]
    if any('y' not in row or not row.get('tokens') for row in body):
        return rows
    pitch = median(rows[index]['y'] - rows[index-1]['y'] for index in sales)
    if not 5 <= pitch <= 100:
        return rows
    body = join_coupon_fragments(body, pitch)
    blocks = locate_missing_rows(grocery_blocks(body, pitch), pitch, sold)
    if not blocks or len(blocks) > 64 or (sold and len(blocks) != sold):
        return rows
    discounts = {}
    cells = grocery_cells(body, blocks, pitch, discounts)
    if not cells:
        return rows
    readings = read_cells(cells + [cell for pair in discounts.values() for cell in pair])
    names, prices = [], []
    initials = ''.join(re.findall('[A-Z]', review['merchant'] or ''))
    for index, (product, sale) in enumerate(blocks):
        names.append(grocery_name(product, sale, readings[2*index], initials))
        prices.append(grocery_amounts(product, sale, readings[2*index+1]))
    # Include competing coupon evidence in the uniqueness check. Never
    # calculate a missing price as the difference from the receipt total.
    alternatives = [options.copy() for options in prices]
    if sold and discounts:
        for position, index in enumerate(discounts):
            start_cell = len(cells) + 2*position
            net = coupon_difference(*readings[start_cell:start_cell+2])
            if net is not None:
                alternatives[index].add(net)
    values = reconcile(alternatives, target)
    if sold and retry_cells and (not values or not all(names)):
        checked = recheck_uncertain_rows(blocks, cells, readings, names, prices, alternatives,
                                         initials, target, retry_cells)
        if checked:
            names, values = checked
    partial = not values or not all(names)
    if not values:
        values = []
        for index, options in enumerate(prices):
            support = sum(token['score'] >= .9 and amount(token['text']) in options
                          for token in readings[2*index+1])
            certain = len(options) == 1 and support >= 3 and options == alternatives[index]
            values.append(next(iter(options)) if certain else None)
    items = [{'description': name, 'line_total_minor': value}
             for name, value in zip(names, values) if name and value is not None]
    if partial and (len(items) <= len(initial) or sum(item['line_total_minor'] for item in items) >= target):
        return rows
    table = {'text': 'Grocery items', 'net_items': items, 'score': 1, 'partial_net_items': partial,
             'grocery_items': True}
    return rows[:start] + [table] + rows[end:]
