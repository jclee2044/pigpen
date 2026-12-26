"""Read the three amount fields on a restaurant payment slip in their own column."""
import re
from itertools import product

from pigpen.receipt_layout import group_rows
from pigpen.receipt_parser import TIPPED_TOTAL_LABEL, money


def label(token):
    return token['text'].strip(' $:._').casefold()


def amount_candidates(anchor, tokens):
    """Handwriting often sits above the printed label's baseline."""
    candidates = []
    for token in tokens:
        if token['x'] < anchor['x'] + anchor['width'] or not re.search(r'\d', token['text']):
            continue
        offset = token['center_x'] - anchor['center_x']
        expected_y = anchor['raw_y'] + anchor['slope'] * offset
        distance = abs(token['raw_y'] - expected_y) / max(anchor['height'], token['height'], 1)
        if distance <= .95:
            candidates.append((distance, token))
    return [t for _, t in sorted(candidates, key=lambda pair: pair[0])[:3]]


def field_values(text, score, *, whole_dollars):
    text = text.strip().replace(' ', '')
    if score < .8:
        return {}
    # A comma on a handwritten line can be a misread decimal point. This
    # interpretation is considered only against a decimal-priced base and
    # the independently read final amount in the same column.
    if whole_dollars and re.fullmatch(r'\$?\d{1,6},\d\d', text):
        text = text.replace(',', '.')
    if re.fullmatch(r'\$?(?:\d{1,6}(?:,\d{3})*)?\.\d\d', text):
        return {money(text)[0][1]: score}
    if whole_dollars and re.fullmatch(r'\$?\d{1,5}', text):
        return {int(text.lstrip('$')) * 100: score}
    return {}


def recover_tip_label(tokens, read_upright):
    """The angle classifier can turn a short printed label upside down."""
    totals = [t for t in tokens if label(t) == 'total' and t['score'] >= .9]
    if len(totals) != 2:
        return tokens
    first, last = sorted(totals, key=lambda t: t['raw_y'])
    h = first['height']
    if not 2 * h <= last['raw_y'] - first['raw_y'] <= 7 * h or abs(last['x'] - first['x']) > h:
        return tokens
    middle = [t for t in tokens if first['raw_y'] < t['raw_y'] < last['raw_y']
              and abs(t['x'] - first['x']) <= h]
    if len(middle) == 1 and middle[0]['score'] < .8:
        box = middle[0]
        for text, score in read_upright(box):
            if score >= .9 and text.strip(' :._').casefold() == 'tip':
                return [{**t, 'text': text, 'score': score} if t is box else t for t in tokens]
    return tokens


def split_total(rows, base, tip, final, read_upright):
    """Check a separate cents box against the printed charge and tip."""
    form = [r for r in rows if any(t is a for t in r['tokens'] for a in (base, tip, final))]
    if len(form) != 3:
        return
    charge_row, tip_row, total_row = form
    printed, written_tip, written_total = (row['tokens'][1:] for row in form)
    if len(written_total) != 2 or not all(row['tokens'][0] is anchor
                                          for row, anchor in zip(form, (base, tip, final))):
        return
    dollars, cents = written_total
    if not re.fullmatch(r'\$?\s*\d{1,5}', dollars['text'].strip()):
        return
    # Do not pass a fragmented amount to the single-box path. Either digit
    # group alone could happen to balance against an unrelated amount.
    if len(printed) != 1 or len(written_tip) not in (1, 2) or charge_row['score'] < .9:
        return rows
    price, gratuity = printed[0], written_tip[0]
    h = max(tip['height'], final['height'])
    if (abs(price['center_x'] - cents['center_x']) > 1.5 * h or
            abs(gratuity['center_x'] - dollars['center_x']) > 1.5 * h or
            dollars['x'] + dollars['width'] > cents['x']):
        return rows
    charges = field_values(price['text'], price['score'], whole_dollars=False)
    tips = field_values(gratuity['text'], gratuity['score'], whole_dollars=True)
    if not charges or not tips or cents['score'] < .9 or not re.fullmatch(r'[.,]?\d\d', cents['text']):
        return rows
    charge, tip_value = next(iter(charges)), next(iter(tips))
    tip_score = gratuity['score']
    if len(written_tip) == 2:
        fraction = written_tip[1]
        if abs(fraction['center_x'] - cents['center_x']) > h:
            return rows
        if re.search(r'\d', fraction['text']):
            if (fraction['score'] < .9 or not re.fullmatch(r'[.,]?\d\d', fraction['text'])
                    or not re.fullmatch(r'\$?\s*\d{1,5}', gratuity['text'].strip())):
                return rows
            tip_value += int(fraction['text'][-2:])
            tip_score = min(tip_score, fraction['score'])
        elif not re.fullmatch(r'[A-Za-z]', fraction['text']):
            return rows
    digits = dollars['text'].strip(' $')
    score = dollars['score']
    if score < .8:
        # Trim some blank space above/below the writing. A retry may only
        # confirm the original digits, never infer them from the difference.
        for text, confidence in read_upright({**dollars, 'height': dollars['height'] * .9}):
            if text.strip(' $') == digits:
                score = max(score, confidence)
    total = int(digits) * 100 + int(cents['text'][-2:])
    if score < .8 or charge <= 0 or charge + tip_value != total:
        return rows

    def joined(row, anchor, value, confidence):
        number = f'{value // 100}.{value % 100:02}'
        first, last = row['tokens'][1], row['tokens'][-1]
        width = last['x'] + last['width'] - first['x']
        amount = {**first, 'text': number, 'score': confidence,
                  'width': width, 'center_x': first['x'] + width / 2}
        return {**row, 'text': f'{label(anchor)} {number}', 'score': min(anchor['score'], confidence),
                'tokens': [anchor, amount]}

    return [joined(row, tip, tip_value, tip_score) if row is tip_row else
            joined(row, final, total, min(score, cents['score'])) if row is total_row else row
            for row in rows]


def read_tip_form(tokens, read_upright, read_handwritten=None):
    """Re-pair only an unambiguous amount + tip = final total from three boxes."""
    tokens = recover_tip_label(tokens, read_upright)
    ordinary = group_rows(tokens)
    tips = [t for t in tokens if label(t) in ('tip', 'tip amount', 'gratuity', 'additional tip')]
    if len(tips) != 1:
        return ordinary
    tip = tips[0]
    finals = [t for t in tokens if (label(t) in ('total', 'grand total', 'final total', 'total charge')
              or re.fullmatch(TIPPED_TOTAL_LABEL, label(t)))
              and 0 < t['raw_y'] - tip['raw_y'] <= 4 * tip['height']
              and abs(t['x'] - tip['x']) <= 2 * tip['height']]
    bases = [t for t in tokens if label(t) in ('amount', 'sale amount', 'purchase amount', 'check amount', 'total',
                                                'subtotal', 'check total', 'balance due', 'total before tip')
             and 0 < tip['raw_y'] - t['raw_y'] <= 8 * tip['height']]
    if len(finals) != 1 or not bases:
        return ordinary
    base, final = max(bases, key=lambda t: t['raw_y']), finals[0]
    explicit_final = re.fullmatch(TIPPED_TOTAL_LABEL, label(final))
    if min(base['score'], tip['score'], final['score']) < .8:
        return ordinary
    split = split_total(ordinary, base, tip, final, read_upright)
    if split is not None:
        return split
    fields = [amount_candidates(anchor, tokens) for anchor in (base, tip, final)]
    if not all(fields):
        return ordinary

    rereads = {}
    def readings(token, retry, *, tip_field=False):
        values = field_values(token['text'], token['score'], whole_dollars=True)
        if not retry:
            return values
        key = (id(token), tip_field)
        if key not in rereads:
            for text, score in read_upright(token):
                for value in field_values(text, score, whole_dollars=True):
                    values[value] = max(values.get(value, 0), score)
            if not values and tip_field and explicit_final and read_handwritten is not None:
                for text, score in read_handwritten(token):
                    for value, confidence in field_values(text, score, whole_dollars=False).items():
                        values[value] = max(values.get(value, 0), confidence)
            rereads[key] = values
        return rereads[key]

    for retry in (False, True):
        matches = {}
        for b, t, f in product(*fields):
            if not b['raw_y'] < t['raw_y'] < f['raw_y'] or b['score'] < .9:
                continue
            edges = [v['x'] + v['width'] for v in (b, t, f)]
            if max(edges) - min(edges) > 2.5 * max(base['height'], tip['height'], final['height']):
                continue
            charges = field_values(b['text'], b['score'], whole_dollars=False)
            if not charges:
                continue
            tips_read, totals_read = readings(t, retry, tip_field=True), readings(f, retry)
            for charge, gratuity in product(charges, tips_read):
                total = charge + gratuity
                if charge > 0 and total in totals_read:
                    fields_read = ((base, b, charge, b['score']), (tip, t, gratuity, tips_read[gratuity]),
                                   (final, f, total, totals_read[total]))
                    matches.setdefault((charge, gratuity, id(t), id(f)), fields_read)
        # Card authorization sometimes repeats the same printed charge on
        # the next line. Candidates are ordered by distance to their label.
        if len(matches) > 1:
            return ordinary
        if matches:
            fields_read = next(iter(matches.values()))
            used = {id(t) for anchor, price, _, _ in fields_read for t in (anchor, price)}
            rows = group_rows([t for t in tokens if id(t) not in used])
            for anchor, price, value, score in fields_read:
                row = next(r for r in ordinary if any(t is anchor for t in r['tokens']))
                number = f'{value // 100}.{value % 100:02}'
                rows.append({**row, 'text': f"{label(anchor)} {number}", 'score': min(anchor['score'], score),
                             'tokens': [anchor, {**price, 'text': number, 'score': score}]})
            return sorted(rows, key=lambda r: r['y'])
    return ordinary
