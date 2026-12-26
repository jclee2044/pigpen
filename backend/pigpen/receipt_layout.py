"""Match OCR text and price rows in reading order, without OCR dependencies."""
import re
from statistics import median

from .receipt_parser import (
    CARD_CONFLICT, FOREIGN_CURRENCY, SUMMARY, approved_card_amount, has_receipt_text, money, parse_receipt,
)

PRICE_TOKEN = re.compile(r'^\s*[$€£]?\s*-?(?:\d[\d,]*)?\.\d{2}\s*(?:-?[A-Z0-9])?\s*$',re.I)


def group_rows(tokens):
    rows = _group_rows(tokens)
    if any(t['text'].strip().casefold() in ('qty', 'quantity') for t in tokens):
        return _card_slip(rows) or rows
    return rows


def _card_slip(rows):
    """Separate an approved slip from an adjacent invoice's quantity/price columns."""
    amounts = [r for r in rows if len(r['tokens']) == 2 and r['score'] >= .9
               and re.fullmatch(r'amount\s*:?\s*\$\s*[\d,]+\.\d{2}', r['text'], re.I)]
    if len(amounts) != 1:
        return None
    amount = amounts[0]
    label, price = amount['tokens']
    left, right = label['x'], price['x'] + price['width']
    mid, h = (left + right) / 2, amount['height']
    if abs(label['raw_y'] - price['raw_y']) > h/2:
        return None
    # Both centered headings must belong to the same strip as the charge.
    headings = [r for r in rows if len(r['tokens']) == 1 and r['score'] >= .9
                and abs(r['tokens'][0]['center_x'] - mid) < h]
    sales = [r for r in headings if r['text'].strip().casefold() == 'sale' and r['y'] < amount['y']]
    if len(sales) != 1 or not any(r['text'].strip().casefold() == 'approved' and r['y'] > amount['y']
                                 for r in headings):
        return None

    # A single baseline can contain both the card type and invoice prices.
    # Split by whole boxes, never by words within an OCR reading.
    slip, table, header = [], [], []
    for row in rows:
        for t in row['tokens']:
            if t['x'] >= left - h/2 and t['x'] + t['width'] <= right + h/2:
                slip.append(t)
            elif t['x'] < right + h/2 and t['x'] + t['width'] > left - h/2:
                return None
            elif row['y'] < sales[0]['y']:
                header.append(t)
            else:
                table.append(t)
    if not _invoice_columns(table, left, right, h):
        return None
    for t in header:
        text = t['text']
        if ((t['center_x'] < mid) != (table[0]['center_x'] < mid)
                or money(text) or CARD_CONFLICT.search(text) or FOREIGN_CURRENCY.search(text)
                or SUMMARY.search(text) or re.search(r'\b(?:amount|approved)\b', text, re.I)):
            return None
    isolated = _group_rows(slip)
    return isolated if approved_card_amount(isolated) else None


def _invoice_columns(table, left, right, h):
    # Require two distinct columns on one side, with the figures directly
    # beneath their headings. Any extra charge or footer keeps the full scan.
    if len(table) != 4 or min(t['score'] for t in table) < .9:
        return False
    table = sorted(table, key=lambda t: t['raw_y'])
    qty, unit = sorted(table[:2], key=lambda t: t['x'])
    count, value = sorted(table[2:], key=lambda t: t['x'])
    return (re.fullmatch(r'qty|quantity', qty['text'], re.I)
            and re.fullmatch(r'sale|price', unit['text'], re.I)
            and re.fullmatch(r'\d+(?:\.\d{2})?', count['text'])
            and re.fullmatch(r'\$?[\d,]+\.\d{2}', value['text'])
            and qty['x'] + qty['width'] < unit['x'] and count['x'] + count['width'] < value['x']
            and (unit['center_x'] < left - 2*h or qty['center_x'] > right + 2*h)
            and abs(qty['raw_y'] - unit['raw_y']) < h/2
            and abs(count['raw_y'] - value['raw_y']) < h/2
            and h/2 < count['raw_y'] - qty['raw_y'] < 3*h
            and abs(qty['center_x'] - count['center_x']) < h
            and abs(unit['center_x'] - value['center_x']) < h)


def _group_rows(tokens):
    if not tokens:
        return []
    slope=median(t['slope'] for t in tokens if t['width']>20) if any(t['width']>20 for t in tokens) else 0
    # Even a few degrees can move a distant price by a whole line. Use
    # projected baselines when multiple boxes agree on the direction.
    angled = [t for t in tokens if t['width'] > 2*t['height'] and abs(t['slope']) > .025]
    aligned = [t['slope'] for t in angled if t['slope'] * slope > 0]
    project = abs(slope) > .08 or (abs(slope) > .045 and len(aligned) >= max(4, .75 * len(angled)))

    def separate(a, b):
        # Box padding often overlaps between words of a bold heading.
        # Never apply this allowance to digits or stacked prices.
        overlap = min(a['x']+a['width'], b['x']+b['width']) - max(a['x'], b['x'])
        return overlap <= 0 or (
            overlap < min(a['height'], b['height']) * .35
            and overlap < min(a['width'], b['width']) * .2
            and a['text'].isalpha() and b['text'].isalpha())

    def group(pieces):
        rows=[]
        for piece in sorted(pieces,key=lambda p:p['raw_y']-slope*p['center_x']):
            y=piece['raw_y']-slope*piece['center_x']
            target=next((r for r in rows if abs(r['y']-y)<min(r['height'],piece['height'])*.55 and
                         all(separate(piece,t) for t in r['tokens'])),None)
            if target:target['tokens'].append(piece)
            else:rows.append({'y':y,'raw_y':piece['raw_y'],'height':piece['height'],'tokens':[piece]})
        return rows
    labels=group([t for t in tokens if not PRICE_TOKEN.fullmatch(t['text'])])
    prices=group([t for t in tokens if PRICE_TOKEN.fullmatch(t['text'])])
    # Global, monotonic pairing prevents an early price from stealing the next
    # label and shifting every subsequent amount by one line. Unmatched text
    # (headers/modifiers) and unmatched prices are allowed, never invented.
    n,m=len(labels),len(prices)
    costs=[[float('inf')]*(m+1) for _ in range(n+1)]
    previous={};costs[0][0]=0
    for i in range(n+1):
        for j in range(m+1):
            options=[]
            if i<n:options.append((i+1,j,.65,'label'))
            if j<m:options.append((i,j+1,1.1,'price'))
            if i<n and j<m:
                label,price=labels[i],prices[j]
                h=max(label['height'],price['height'],1)
                distance=abs(label['y']-price['y'])/h if project else abs(label['raw_y']-price['raw_y'])/h
                right=min(t['x'] for t in price['tokens'])>min(t['x'] for t in label['tokens'])
                if right and distance<=1.25:options.append((i+1,j+1,distance,'match'))
            for ni,nj,cost,kind in options:
                if costs[i][j]+cost<costs[ni][nj]:
                    costs[ni][nj]=costs[i][j]+cost;previous[ni,nj]=(i,j,kind)
    matched=set();i,j=n,m
    while i or j:
        pi,pj,kind=previous[i,j]
        if kind=='match':labels[pi]['tokens'].extend(prices[pj]['tokens']);matched.add(pj)
        i,j=pi,pj
    rows=labels+[r for j,r in enumerate(prices) if j not in matched]
    result=[]
    for row in sorted(rows,key=lambda r:r['y']):
        pieces=sorted(row['tokens'],key=lambda p:p['x'])
        # A faint quantity can overlap the name by a few pixels, forming
        # a separate row that steals the price from the same baseline.
        if (result and len(pieces) == 2 and pieces[0]['score'] < .8
                and re.fullmatch(r'[1-9]\d?', pieces[0]['text']) and PRICE_TOKEN.fullmatch(pieces[1]['text'])
                and len(result[-1]['tokens']) == 1):
            name = result[-1]['tokens'][0]
            qty, price = pieces
            if (re.search(r'[a-z]{3}', name['text'], re.I) and not money(name['text'])
                    and not SUMMARY.search(name['text'])
                    and qty['x'] < name['x'] < name['x'] + name['width'] < price['x']
                    and 0 < qty['x'] + qty['width'] - name['x'] < .2 * name['height']
                    and max(abs(t['raw_y'] - name['raw_y']) for t in pieces) < .3 * name['height']):
                result.pop()
                pieces = [name, price]
        result.append({'text':' '.join(p['text'] for p in pieces),'score':min(p['score'] for p in pieces),
                       'tokens':pieces,'y':row['y'],'height':row['height']})
    return result


def choose_reading(first, second):
    """Select one complete pass. Never splice conflicting prices across passes."""
    def quality(reading):
        return sum(t['score'] ** 4 * sum(c.isalnum() for c in t['text']) for t in reading)

    if quality(second) <= quality(first)*1.04:
        return first
    original = group_rows(first)
    alternate = group_rows(second)
    if not has_receipt_text(alternate):
        return first
    if has_receipt_text(original):
        a, b = parse_receipt(original), parse_receipt(alternate)
        if a['amount_minor'] != b['amount_minor']:
            return first
    return second
