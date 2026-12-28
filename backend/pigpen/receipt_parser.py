"""Conservative receipt suggestions; no HTTP, database or OCR dependencies."""
import calendar
import re
from datetime import datetime, date
from decimal import Decimal

PARSER_VERSION = '37'
CARD_CONFLICT = re.compile(r'\b(?:tip|gratuity|total|refund|return|void|reversal|declined|pre[- ]?auth(?:orization)?|cashback)\b', re.I)
PROMOTION = re.compile(r'^[\s*#-]*y?ou\s+(?:saved|earned)\b[\s:!$-]*(?=\d|\.\d|$)', re.I)
# The orientation classifier can flip a narrow range independently of the
# description and charge. Both dollar signs then follow their digits.
PRICE_RANGE = re.compile(r"\$\s*\d+(?:\.\d{2})?\s*[-–]\s*\$\s*\d+(?:\.\d{2})?"
                         r"|\d{2}[.']\d+\s*\$\s*[-–]\s*\d+\s*\$")
CARD_DETAILS = re.compile(r'^(?:(?:chip read|entry method|approval code|response code|transaction id|'
                          r'terminal id|paid with)\b|reference\s*#|(?:issuer|mode|arc|arqc|bill)\s*(?:$|:))', re.I)
PAY_ROW = re.compile(r'^(?:[po0]r[i1l]ce|rice)\s+[yv][o0][ui]\s+pa[yl]\b', re.I)
STORE_COUPON = re.compile(r'^[s589]c\s+(?=[\w)/]{0,3}\d)[\w)/]{4}\s+', re.I)
WEIGHT_RATE = re.compile(r'[\d.,()\s]+(?:[l1i]bs?|kg|oz|g)?\s*(?:@|at)\s*\$?[\d.,]+'
                         r'\s*(?:(?:/|per)\s*(?:[l1i]bs?|kg|oz|g))?', re.I)
FOREIGN_CURRENCY = re.compile(r'€|£|\b(EUR|GBP|CAD|AUD|JPY|MYR|SGD|INR|NZD|CHF|RM|Rs|RS|RUPEES|EURO|SDN\W*BHD)\b')
NET_PRICE_LABEL = re.compile(r'n[eo]t\s*(?:p?r[i1]?c?e?s?|p?\s*r?c[0-9a-z ]*)', re.I)
PRICE = re.compile(r'(?<![\d.,])(?:[-−]\s*\$\s*|\$?)(-?(?:\d{1,6}(?:,\d{3})*)?\.\d{2})(?!\d)')
SUBTOTAL_LABEL = r'sub[ -]*t(?:i?[o0]|c)t(?:a[l1]l?)?|supbttal|sub/tt[1l]|original\s+ttl'
REGISTER_PRICE = r'\d{1,6}(?:,\d{3})*\.\d{2}'
COUNTED_SUBTOTAL = re.compile(rf'(?:{SUBTOTAL_LABEL})\s+total items\s+([1-9]\d{{0,3}})\s+\$?\s*{REGISTER_PRICE}', re.I)
REGISTER_PRODUCT = re.compile(r'\d{5,14}(?:\s+(.+))?')
# A degraded @ can read as 0. Require a clear @ elsewhere in the same block.
REGISTER_EXTENSION = re.compile(rf'([1-9]\d{{0,2}})(?:\s*(@)|\s+0)\s*\$\s*{REGISTER_PRICE}\s+\$\s*{REGISTER_PRICE}\s*N?', re.I)
# A damaged dollar token must not yield a partial amount from its numeric suffix.
DAMAGED_PRICE = re.compile(r'\$\s*(?=[\dilT]*[ilT])[\dilT]{1,6}\.\d{2}\s*$', re.I)
SUMMARY = re.compile(rf'\b({SUBTOTAL_LABEL}|sub\s*w|total|tota|tctal|totl|jotal|tax\w*|txtl|tip|gratuity|discount|coupon|savings|change|chng|cash|tend\w*|balance|visa|mastercard|debit|credit|payment|paid|amt\s+due|amount\s+due|ser[vu]ice(?:\s*\d|\s+charge|\s+fee)|serv\.|processing\s+fee|atm\s+charge|counter[- ](?:eat|take)|carry\s*out|delivery\s+charge)\b', re.I)
ADDRESS = re.compile(r'\d.*\b(st|street|ave|avenue|road|rd|blvd|drive|dr|hwy|turnpike)\b', re.I)
HEADER = re.compile(r'\b(for a chance|survey|discover|store|served|place your|waiter|duplicate|demo\s+system|acct|auth|trans(?:action)?|card|seat|amount|guest\w*|server|date|table|cashier|check|order|receipt|invoice|thank\w*|welcome|tel|te1|phone|fax|terminal|register|station|qty|dine|dessert|beverage)\b|https?://|www\.|\b\d{5}(?:-\d{4})?\b', re.I)
TIPPED_TOTAL_LABEL = r'total\s+with\s+tip'
TOTAL = re.compile(rf'(take[- ]out\s+total|(?:receipt|grand|final|check)\s+total|{TIPPED_TOTAL_LABEL}|total(?:\s+(?:sale|due|amount|paid|charge))?|totl|tota|tctal|jotal|(?:amount|a[mn]t|balance)\s+due)', re.I)
TIP_LABEL = re.compile(r'(?:(?:additional|automatic)\s+)?(?:tip(?: amount)?|gratuity)(?:\s+\d+(?:\.\d+)?%)?|voluntary\s+\d+(?:\.\d+)?%\s+tip', re.I)
TIP_GUIDE = re.compile(r'suggested|recommended|tip\s+(?:guide|helper|suggestions?)|gratuity\s+guide', re.I)
SALES_TAX = re.compile(r'(?:(?:[a-z]{2}\s+)?sales\s+)?tax(?:\s+rate)?(?:\s*\d+)?[ :]*(?:\(?[\d.]+%\)?)?', re.I)
BALANCE_DUE = re.compile(r'(?:amount|amt|balance)\s+due\b', re.I)


def expiry(stored_at):
    stamp = datetime.fromisoformat(stored_at.replace('Z', '+00:00'))
    year, month = divmod(stamp.year * 12 + stamp.month - 1 + 3, 12)
    return stamp.replace(year=year, month=month+1, day=min(stamp.day, calendar.monthrange(year, month+1)[1])).isoformat()


def money(text):
    # OCR sometimes reads a decimal point as a comma after an explicit dollar
    # sign. Keep thousands separators and unmarked comma amounts untouched.
    text=re.sub(r'(\$\s*\d{1,6}),(\d{2})(?![\d.,])',r'\1.\2',text)
    prices = []
    for match in PRICE.finditer(text):
        cents = int(Decimal(match.group(1).replace(',', '')) * 100)
        if match.group().startswith(('-', '−')):
            cents = -abs(cents)
        prices.append((match, cents))
    return prices


def receipt_dates(text):
    if re.search(r'\breturns?\b.*\b(?:pol[i1l]cy|thru|through|by|until)\b', text, re.I):
        return []
    values=[]
    # This USD parser uses US month/day ordering and 2000–2099 for two-digit years.
    patterns=[(r'\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b',(1,2,3)),
              (r'\b(\d{1,2})[-/](\d{1,2})[-/]((?:20)?\d{2})\b',(3,1,2))]
    for pattern,order in patterns:
        for m in re.finditer(pattern,text):
            y,mo,d=(int(m.group(i)) for i in order)
            try: values.append(date(y+2000 if y<100 else y,mo,d).isoformat())
            except ValueError: pass
    for pattern,formats in [(r'\b\d{1,2}-[A-Za-z]{3}-20\d{2}\b',['%d-%b-%Y']),
                            (r'\b[A-Za-z]{3,9}\s+\d{1,2},?\s+20\d{2}\b',
                             ['%b %d %Y','%b %d, %Y','%B %d %Y','%B %d, %Y']),
                            (r'\b[A-Za-z]{3}\.\d{1,2}\s+\d{2}\b',['%b.%d %y'])]:
        for m in re.finditer(pattern,text):
            for fmt in formats:
                try: values.append(datetime.strptime(m.group(),fmt).date().isoformat())
                except ValueError: pass
    return values


def paid_tip_total(tip_rows, following_totals, totals, amount):
    """Return the final charge and its included tip, or abstain on a conflict."""
    if len(tip_rows)!=1:
        return None, None
    tip, score, base = tip_rows[0]
    # The general parser may already have removed a settled zero balance.
    finals = [row for row in following_totals if row in totals]
    if not finals or tip<0 or score<.80:
        return None, None
    if base is None:
        # An itemized restaurant bill can include gratuity before its only total.
        if score>=.9 and amount is not None and tip<amount and finals[-1][0]==amount:
            return amount, tip
        return None, None
    charge, charge_score = base
    final = charge + tip
    if (charge<=0 or charge_score<.9 or finals[-1][0]!=final
        or not any(value==final and confidence>=.80 for value,confidence,_,_ in finals)
        or any(row[0] not in (charge, final) for row in totals)):
        return None, None
    return final, tip


def sale_label(product, regular):
    """Score the description separately when the shelf price is in its own cell."""
    text = product['text'].strip()
    name = text[:regular[0][0].start()].strip(' $:–—') if regular else text
    score = product.get('score', 0)
    tokens = product.get('tokens', [])
    if len(tokens) > 1 and re.fullmatch(r'(?:PC\s*)?[\d.,: ]+[BTI]?', tokens[-1]['text'], re.I):
        if not regular:
            name = ' '.join(token['text'] for token in tokens[:-1])
        score = min(token['score'] for token in tokens[:-1])
    marked = bool(re.search(r'\s+PC$', name, re.I))
    return name[:-3].strip() if marked else name, score, marked


def printed_item_count(lines):
    counts = {int(match[1]) for line in lines if line.get('score', 0) >= .9
              and (match := re.fullmatch(r'(?:to[t" ]?al\s+(?:number of\s+)?items sold|number of ite[mn]s purchased)'
                                          r'(?:\s*:\s*|\s*=\s+|\s+)([1-9]\d{0,3})',
                                          line['text'].strip(), re.I))}
    return counts.pop() if len(counts) == 1 else None


def register_product(lines, index):
    """Read a code and name immediately above the quantity and prices."""
    row = lines[index]
    text = row['text'].strip()
    if product := REGISTER_PRODUCT.fullmatch(text):
        return index, product[1] or '', row.get('score', 0)
    if index == 0 or len(row.get('tokens', [])) != 1:
        return index, '', 0
    # Separate boxes can overlap where the leading letter meets the code.
    code_row = lines[index - 1]
    if len(code_row.get('tokens', [])) != 1 or not (code := REGISTER_PRODUCT.fullmatch(code_row['text'].strip())):
        return index, '', 0
    prefix = code[1] or ''
    if len(prefix) > 1 or not text.casefold().startswith(prefix.casefold()):
        return index, '', 0
    code_box, name_box = code_row['tokens'][0], row['tokens'][0]
    height = min(code_box['height'], name_box['height'])
    gap = name_box['x'] - (code_box['x'] + code_box['width'])
    if abs(name_box['raw_y'] - code_box['raw_y']) < .35 * height and -.65 * height < gap < height:
        return index - 1, text, min(row.get('score', 0), code_row.get('score', 0))
    return index, '', 0


def register_item_rows(lines):
    """Match quantity extensions to product rows and reconcile the printed subtotal."""
    summaries = [(index, int(match[1])) for index, line in enumerate(lines)
                 if line.get('score', 0) >= .9 and (match := COUNTED_SUBTOTAL.fullmatch(line['text'].strip()))]
    if len(summaries) != 1:
        return {}
    end, printed_quantity = summaries[0]
    subtotal = money(lines[end]['text'])[0][1]
    items = {}
    quantity = 0
    saw_at_sign = False
    index = end - 1
    while index > 0 and (extension := REGISTER_EXTENSION.fullmatch(lines[index]['text'].strip())):
        row = lines[index]
        count = int(extension[1])
        (_, unit_price), (_, extended_price) = money(row['text'])
        start, name, name_score = register_product(lines, index - 1)
        if (min(row.get('score', 0), name_score) < .85 or not re.search(r'[a-z]{3}', name, re.I)
                or money(name) or extended_price <= 0 or count * unit_price != extended_price):
            return {}
        quantity += count
        saw_at_sign |= extension[2] == '@'
        items[index] = {'description': f'{count} {name}' if count > 1 else name,
                        'line_total_minor': extended_price}
        index = start - 1
    if saw_at_sign and quantity == printed_quantity and sum(item['line_total_minor'] for item in items.values()) == subtotal:
        return items
    return {}


def goodwill_merchant(lines):
    """Require independent evidence for a stylized or missing logo."""
    # OCR can merge the logo symbol with the end of the word. If it drops
    # the logo entirely, the first readable header may be a branch location.
    logo = any(re.fullmatch(r'g[o0]{2}[dc]w[i1l][l1i]{2}[a-z0-9®©]?', line['text'].strip(' #*'), re.I)
               for line in lines[:3])
    clear = [line['text'] for line in lines if line.get('score', 0) >= .9]
    website = any(re.search(r'\b(?:www\.)?[a-z]{0,4}goodwill\.org\b', text, re.I) for text in clear)
    store = any(re.search(r'\b(?:shopping|purchased|purchases?) at goodwill\b', text, re.I) for text in clear)
    return (logo and (website or store)) or (website and store)


# Match whole headings, including common OCR substitutions and stacked
# lettering. Do not replace a merchant on the strength of an item description.
BRAND_HEADINGS = (
    (r'a[l1]t[ae]r[do0]state', "Altar'd State"),
    (r'un[i1l]q[l1i][o0](?:usa)?', 'Uniqlo'),
    (r'ch[i1]ckf[i1l][l1i]a', 'Chick-fil-A'),
    (r'g[o0]{2}dw[i1l][l1i]{2}(?:industries)?', 'Goodwill'),
    (r'savers(?:thrift(?:store)?)?', 'Unique'),
)


def known_merchant(lines):
    if not lines:
        return None
    logo = lines[0].get('header_logo')
    if logo == 'target_bullseye':
        return 'Target'
    if logo == 'chick_fil_a':
        return 'Chick-fil-A'
    # Lost narrow strokes in a thermal heading need an independent store URL.
    if (any(re.fullmatch(r'(?:wel[a-z]{3,5} to )?chick-f[il]{0,2}-a', line['text'].strip(), re.I)
            and line.get('score', 0) >= .85 for line in lines[:3])
            and any(re.search(r'\bwww\.chick-f[il]{1,2}-a\.com\b', line['text'], re.I)
                    and line.get('score', 0) >= .9 for line in lines[-6:])):
        return 'Chick-fil-A'
    if goodwill_merchant(lines):
        return 'Goodwill'
    previous = ''
    for line in lines[:4]:
        text = line['text'].strip()
        if money(text) or CARD_DETAILS.match(text) or re.search(r'\b(?:qty|price|subtotal|total)\b', text, re.I):
            break
        if line.get('score', 0) < .75:
            previous = ''
            continue
        heading = re.sub(r'^welcome\s+to\s+', '', text, flags=re.I)
        heading = re.sub(r'(?:\s+|#)(?:store\s*)?#?\s*\d{1,6}$', '', heading, flags=re.I)
        key = re.sub(r"[-’'‘`®©™.\s*#–—]", '', heading.lower())
        for pattern, name in BRAND_HEADINGS:
            if re.fullmatch(pattern, key) or re.fullmatch(pattern, previous + key):
                return name
        previous = key
    return None


def printed_merchant(lines, start, first):
    """Only expand a short heading with a corroborated, complete printed name."""
    def key(text):
        return re.sub('[^a-z0-9]', '', text.casefold())

    stacked = key(first)
    for index in range(start + 1, min(start + 5, len(lines), 8)):
        line = lines[index]
        text = line['text'].strip(' #*')
        if (money(text) or '$' in text or HEADER.search(text) or ADDRESS.search(text)
                or CARD_DETAILS.match(text) or SUMMARY.search(text) or ':' in text):
            break
        if (line.get('score', 0) >= .9 and len(text) <= 200
                and text.casefold().startswith(first.casefold() + ' ')):
            # The same words may be split across several logo lines, or a
            # longer business heading may immediately precede the address.
            above_address = index + 1 < len(lines) and ADDRESS.match(lines[index + 1]['text'].strip())
            if (key(text) == stacked or
                    (above_address and re.search(r'\b(?:cafe|coffee|restaurant|market|bakery|co|company|llc|inc)\b', text, re.I))):
                return text, index
        stacked += key(text)
    return first, start


def item_exclusion(label, text, last, value, confidence):
    if not re.search('[a-zA-Z]', label):
        return 'missing_label'
    if confidence < .85:
        return 'low_score'
    if value <= 0 or text[last.end():].lstrip().startswith(('-', ')')) or '(' in text[max(0, last.start()-2):last.start()]:
        return 'adjustment'
    if HEADER.search(label):
        return 'header'
    if address := ADDRESS.search(label):
        # A small quantity and product words after the road suffix distinguish
        # a priced menu item from a numbered address or unit designation.
        tail = label[address.end():].strip()
        if (not re.match(r'^[1-9]\d?\s+', label) or not re.match(r'[A-Za-z]{3}', tail)
                or re.match(r'(?:suite|ste|apt|unit|floor|bldg|building|north|south|east|west)\b', tail, re.I)):
            return 'address'
    return None


def loyalty_price(lines, index, gross):
    """Accept an adjacent printed loyalty price only when the savings reconcile."""
    following = lines[index + 1:index + 3]
    if following and re.fullmatch(r'.*\breward[sz]\s+\$?0\.00', following[0]['text'].strip(), re.I):
        following = following[1:]
    if not following or following[0].get('score', 0) < .85:
        return None
    text = following[0]['text'].strip()
    if not re.match(r'LOY\b', text, re.I):
        return None
    prices = money(text)
    if len(prices) == 2:
        (_, net), (_, savings) = prices
        if savings < 0 and 0 < net == gross + savings:
            return net
    return None


def grocery_discounts(lines):
    """Associate each printed sale price with only its adjacent product."""
    products = {}
    for index, line in enumerate(lines):
        text = line['text'].strip()
        pay = PAY_ROW.match(text)
        if not pay:
            continue
        previous = index - 1
        coupon = None
        if previous >= 0 and STORE_COUPON.match(lines[previous]['text'].strip()):
            coupon = lines[previous]
            previous -= 1
        if previous < 0:
            continue
        product = lines[previous]
        source = product['text'].strip()
        if (PAY_ROW.match(source) or STORE_COUPON.match(source) or WEIGHT_RATE.fullmatch(source) or PROMOTION.match(source)
                or SUMMARY.search(source) or HEADER.search(source) or ADDRESS.search(source)):
            continue
        regular = money(source)
        name, score, marked = sale_label(product, regular)
        if not re.search('[a-zA-Z]', name) or NET_PRICE_LABEL.fullmatch(name):
            continue
        if not regular and coupon is None:
            continue
        if coupon and not marked:
            words = set(re.findall(r'[a-z]{3,}', name.casefold()))
            if not words.intersection(coupon['text'].casefold().split()):
                continue
        products[previous] = None
        net = money(text)
        if (len(net) != 1 or min(score, line.get('score', 0)) < .85 or
                text[net[0][0].end():].strip() or net[0][1] < 0):
            continue
        gap = text[pay.end():net[0][0].start()]
        if not re.fullmatch(r'[\s:$–—-]*', gap):
            # OCR can pull the loyalty number up from the next row. Require
            # an independent shelf price and coupon to verify the printed net.
            if not (re.fullmatch(r'\s+\d{10,13}\s+', gap) and index + 1 < len(lines)
                    and lines[index + 1]['text'].strip().upper() == 'VIC CUSTOMER'
                    and len(regular) == 1 and product.get('score', 0) >= .85
                    and coupon and coupon.get('score', 0) >= .85 and len(money(coupon['text'])) == 1):
                continue
        value = net[0][1]
        if regular:
            gross = regular[-1][1]
            if value > gross or source[regular[-1][0].end():].lstrip().startswith('-'):
                continue
            if coupon and coupon.get('score', 0) >= .85:
                savings = money(coupon['text'])
                if len(savings) == 1 and gross - abs(savings[0][1]) != value:
                    continue
        products[previous] = {'description': name, 'line_total_minor': value}
    return products


def approved_card_amount(lines):
    """An isolated AMOUNT is final only on a clearly approved card sale."""
    texts = [line['text'].strip() for line in lines if line.get('score', 0) >= .9]
    if not (any(re.fullmatch(r'(?:credit |debit |card )?sale', t, re.I) for t in texts)
            and any(re.fullmatch(r'approved', t, re.I) for t in texts)
            and any(re.search(r'\b(?:visa|mastercard|amex|discover|debit|credit)\b', t, re.I)
                    for t in texts)):
        return None
    candidate = None
    for line in lines:
        text = line.get('text', '').strip()
        if CARD_CONFLICT.search(text):
            return None
        prices = money(text)
        if not prices:
            continue
        if (candidate or line.get('score', 0) < .9 or len(prices) != 1 or prices[0][1] <= 0
                or not re.fullmatch(r'amount\s*:?\s*\$?\s*\d{1,6}(?:,\d{3})*\.\d{2}', text, re.I)):
            return None
        candidate = (prices[0][1], line['score'], line['score'], text)
    return candidate


def parse_receipt(lines):
    lines = [x for x in lines if x.get('text', '').strip()]
    # Pair a wrapped label with an immediately following price only when the
    # adapter retained spatial evidence. Never join arbitrary plain text rows.
    joined=[]
    for line in lines:
        text=line['text'].strip()
        if joined and re.fullmatch(r'\$?\s*\d+\.\d{2}',text) and not money(joined[-1]['text']):
            previous=joined[-1]
            if 'y' in line and 'y' in previous and 0 < line['y']-previous['y'] <= max(line['height'],previous['height'])*1.2:
                joined[-1]={**previous,'text':previous['text']+' '+text,'score':min(previous['score'],line['score']),
                            'tokens':previous.get('tokens',[])+line.get('tokens',[])}
                continue
        joined.append(line)
    lines=joined
    texts = [x['text'].strip() for x in lines]
    promotions = grocery_discounts(lines)
    register_items = register_item_rows(lines)
    warnings = ['Review the receipt, including handwritten changes, and every suggested field before saving. Amounts are in USD; verify the receipt currency.']
    if any(line.get('partial_net_items') for line in lines) or None in promotions.values():
        warnings.append('Some item names or net prices could not be verified. Check the item list against the receipt.')
    totals, items, dates, subtotals, taxes, payments, service_totals = [], [], [], [], [], [], []
    adjustments=[]
    trailing_amounts=[]
    net_amounts=[]
    subtotal_evidence=[]
    last_total_index=-1
    last_positive_total_index=-1
    tip_guide=False
    cash=[]
    changes=[]
    arithmetic_scores=[]
    paid_totals=[]
    merchant = known_merchant(lines)
    merchant_source = 'recognized_brand' if merchant else 'missing'
    merchant_row = None
    in_card_details = False
    unsupported = any(FOREIGN_CURRENCY.search(t) for t in texts)
    unsupported = unsupported or any(re.search(r'\b[A-Z]\d[A-Z]\s+\d[A-Z]\d\b',t) for t in texts[:12])
    payments=[v for t in texts if re.search(r'\b(?:cash|visa|vssa|mastercard|debit|credit|paid|payments?|atm)\b',t,re.I) and (p:=money(t)) for _,v in p[-1:]]
    # Some grocery receipts label the final charge simply BALANCE. Require an
    # independent, unambiguous card tender before using this generic label.
    card_tenders = [match[0][1] for line, t in zip(lines, texts)
                    if line.get('score', 0) >= .9 and
                    len(match := money(t)) == 1 and
                    re.fullmatch(r'(?:debit|credit|visa|mastercard)\s*[:*]?\s*\$?\d[\d,]*\.\d{2}', t, re.I)]
    item_region_ended=False
    negative_adjustment=False
    unclear_price=False
    blank_tip=False
    tip_rows=[]
    charge_before_tip=None
    following_totals=[]
    decisions = []
    truncated = False

    def record(index, reason, value=None, item_index=None):
        nonlocal truncated
        if len(decisions) >= 150:
            truncated = True
            return
        entry = {'row': index + 1, 'reason': reason}
        if not unsupported and value is not None:
            entry['amount_minor'] = value
        if item_index is not None:
            entry['item_index'] = item_index
        if 'net_items' not in lines[index] and 'score' in lines[index]:
            entry['score'] = round(lines[index]['score'], 3)
        decisions.append(entry)

    for index, (line, text) in enumerate(zip(lines, texts)):
        if not item_region_ended and (item := register_items.get(index)):
            record(index, 'item', item['line_total_minor'], len(items))
            items.append(item)
            continue
        if not item_region_ended and DAMAGED_PRICE.search(text) and not SUMMARY.search(text):
            record(index, 'uncertain_price')
            if not unclear_price:
                unclear_price = True
                warnings.append('An item price was unclear. Check the photo for missing items.')
            continue
        prices = money(text)
        price = prices[-1][1] if prices else None
        if PAY_ROW.match(text) or WEIGHT_RATE.fullmatch(text):
            if prices:
                record(index, 'sale_price' if PAY_ROW.match(text) else 'unit_rate', price)
            continue
        if STORE_COUPON.match(text) and index + 1 < len(lines) and PAY_ROW.match(texts[index + 1]):
            record(index, 'coupon', price)
            continue
        if index in promotions:
            if not item_region_ended and promotions[index] is not None:
                record(index, 'discounted_item', promotions[index]['line_total_minor'], len(items))
                items.append(promotions[index])
            else:
                record(index, 'after_summary' if item_region_ended else 'uncertain_discount', price)
            continue
        if 'net_items' in line:
            unclear = line.get('unclear_item_codes', [])
            if unclear:
                warnings.append('Check the item names for these printed codes: ' + ', '.join(unclear) + '.')
            for item in line['net_items']:
                record(index, 'table_item', item['line_total_minor'], len(items))
                items.append(item)
            if line.get('partial_net_items'):
                record(index, 'partial_table')
            continue
        confidence = line.get('score', 0)
        if PROMOTION.match(text):
            record(index, 'savings', prices[0][1] if prices else None)
            # A promotional message can share a row with a detached price. Only
            # the first amount belongs to the message.
            if last_total_index >= 0:
                trailing_amounts.extend((index, value) for _, value in prices[1:])
            continue
        merchant_text=re.sub(r'\s+check\s+[#\d].*$', '', text, flags=re.I)
        if CARD_DETAILS.match(text):
            in_card_details = True
        if index < 8 and merchant is None and not in_card_details and confidence >= .85 and not prices and '$' not in text and not re.match(r'\d{3}',text) and not HEADER.search(merchant_text) and not ADDRESS.search(merchant_text) and not NET_PRICE_LABEL.fullmatch(merchant_text.strip(' :;.')) and not SUMMARY.search(text) and re.search(r'[a-zA-Z]{3}',merchant_text) and merchant_text.strip(' -*').lower() not in ('the','place','restaurant','restaurants','grille','bar','indian cuisine','family restaurant','restaurants, inc.','city, state zip') and not re.search(r'\d{2}:\d{2}|\d[-/]\d',text):
            merchant = re.sub(r'\s+\d{1,2}:\d{2}\s*(?:AM|PM).*$', '', merchant_text, flags=re.I).strip(' #*')[:200]
            merchant, chosen = printed_merchant(lines, index, merchant)
            merchant_source = 'repeated_header' if chosen != index else 'header'
            merchant_row = chosen + 1
        dates.extend(receipt_dates(text))
        if TIP_GUIDE.search(text):tip_guide=True
        if tip_guide and (TIP_GUIDE.search(text) or '%' in text or re.match(r'^(?:tip|gratuity)\b',text,re.I)):
            if prices:
                record(index, 'tip_guide', price)
            continue
        if re.fullmatch(r'(?:tip|gratuity|total)[\s:$_.-]*',text,re.I):
            blank_tip=True
        tip_field=re.match(r'^(?:additional\s+)?(?:tip(?: amount)?|gratuity)\b(?=[\s:$_.\d-]*$|[\s:]+[$.\d_-])',text,re.I)
        if tip_field:
            amounts=[m for m,_ in prices if not text[m.end():].lstrip().startswith('%')]
            if len(amounts)!=1 or not TIP_LABEL.fullmatch(text[:amounts[0].start()].strip(' .$:*:')):
                blank_tip=True
        if re.match(rf'^{TIPPED_TOTAL_LABEL}\b', text, re.I) and (
                len(prices) != 1 or not re.fullmatch(
                    TIPPED_TOTAL_LABEL, text[:prices[0][0].start()].strip(' .$:*:'), re.I)):
            blank_tip = True
        if not prices:
            if totals and re.fullmatch(r'total[\s:$_.-]+\d+[\s._-]+\d\d', text, re.I):
                blank_tip = True
            continue
        last,value=prices[-1]
        label=text[:last.start()].strip(' .$:*:')
        if re.search(r'\b(?:pu.chases?|transactions?)\s+under\s*\$',text,re.I):
            record(index, 'header', value)
            continue
        label=re.sub(r'^(?:\d{1,2}/\d{1,2}\s+)?\d{1,2}:\d{2}\s*(?:[ap](?:m)?)?\s*','',label,flags=re.I)
        # A misread currency glyph can sit between a total label and its price.
        if re.fullmatch(r'total\s+[0-9]',label,re.I) and value in payments:label='TOTAL'
        if TIP_LABEL.fullmatch(label):
            tip_rows.append((value,confidence,charge_before_tip))
            adjustments.append(value)
        elif re.search(r'\b(?:service charge|processing fee|surcharge)\b',label,re.I):
            adjustments.append(value)
            charge_before_tip=None
        if re.fullmatch(r'cash',label,re.I):
            cash.append(value);arithmetic_scores.append(confidence)
        if re.fullmatch(r'change(?:\s+due)?',label,re.I):
            changes.append(value);arithmetic_scores.append(confidence)
        if re.fullmatch(r'payment',label,re.I):paid_totals.append((value,confidence,confidence,text))
        suffix=re.search(r'\btotal\s+paid$',label,re.I)
        if suffix and value in payments and item_region_ended:label='total paid'
        if label.endswith('S') and TOTAL.fullmatch(label[:-1].strip(' :')):label=label[:-1].strip(' :')
        if label.strip('* =').casefold() == 'balance' and card_tenders == [value] and len(prices) == 1:
            clear_number = any(token['score'] >= .9 and token['text'].strip() == last.group()
                               for token in line.get('tokens', []))
            repeated = any(token.get('score', 0) >= .9 and
                           re.fullmatch(r'(?:to[ti]al|pu[ri]chase)\s*:\s*\$?\d[\d,]*\.\d\d', token['text'], re.I)
                           and (numbers := money(token['text'])) and numbers[0][1] == value
                           for other in lines[index+1:] for token in other.get('tokens', []))
            if confidence >= .9 or (clear_number and (confidence >= .8 or (confidence >= .75 and repeated))):
                label = 'balance due'
        # Some narrow register layouts print tax and total due on one line.
        if (len(prices) == 2 and re.fullmatch(r'(?:sales )?tax[: ]+\$?\d*\.\d{2}\s+total due', label, re.I)):
            label = 'Total Due'
        if TOTAL.fullmatch(label) or label.casefold() == 'tutal':
            if tip_guide and not totals:
                record(index, 'tip_guide', value)
                continue
            record(index, 'total', value)
            last_total_index=index
            if value > 0:
                last_positive_total_index = index
            tip_guide=False
            charge_before_tip=(value,confidence)
            # A low-confidence label is usable only if independently corroborated.
            tokens=line.get('tokens',[])
            price_score=next((t['score'] for t in reversed(tokens) if money(t['text'])),confidence)
            totals.append((value,confidence,price_score,text))
            if tip_rows:
                following_totals.append(totals[-1])
            item_region_ended=True
        elif re.search(rf'\b(?:{SUBTOTAL_LABEL})\b',label,re.I):
            record(index, 'subtotal', value)
            subtotals.append(value);subtotal_evidence.append((value,confidence,text));item_region_ended=True
        elif re.fullmatch(r'(?:sale |check |purchase )?amount|total before tip',label,re.I):
            record(index, 'base_amount', value)
            net_amounts.append((value,confidence));item_region_ended=True
            charge_before_tip=(value,confidence)
        elif re.fullmatch(r'(?:to[- ]go|(?:drive|drv)\s+thru)',label,re.I):
            record(index, 'service_total', value)
            service_totals.append((value,confidence,confidence,text));item_region_ended=True
        elif SUMMARY.search(label):
            reason = 'tip' if TIP_LABEL.fullmatch(label) else 'summary'
            if SALES_TAX.fullmatch(label):
                reason = 'tax'
                taxes.append(value);arithmetic_scores.append(confidence)
                charge_before_tip=None
            record(index, reason, value)
            if re.search(r'\b(cash|visa|mastercard|debit|credit|paid)\b',label,re.I):payments.append(value)
            if not re.search(r'\b(coupon|discount|savings)\b',label,re.I):item_region_ended=True
        elif not tip_guide and last_total_index>=0:
            record(index, 'after_summary', value)
            trailing_amounts.append((index,value))
        elif item_region_ended:
            record(index, 'after_summary', value)
        elif reason := item_exclusion(label, text, last, value, confidence):
            if reason == 'adjustment' and value < 0:
                negative_adjustment = True
            record(index, reason, value)
        else:
            # In a unit/extended-price row, retain the rightmost printed price.
            label=text[:prices[0][0].start()].strip(' .$:*:')
            # Coverage tiers describe the product. Require a separate charge.
            if tier := PRICE_RANGE.search(text):
                if last.start() < tier.end():
                    record(index, 'price_range', value)
                    continue
                label = text[:tier.start()].strip()
            label = re.sub(r'^(?:[L4]>|↳|→)\s*', '', label)
            label = re.sub(r'\.\s*(?=<[A-Z0-9]{2,5}>$)', ' ', label)
            label=re.sub(r'\s+\d{8,}[A-Z]*\b.*$','',label).strip()
            if not label or re.fullmatch(r'(?:food|items|bar|[l1i]iquor)',label,re.I) or NET_PRICE_LABEL.fullmatch(label):
                record(index, 'section', value)
                continue
            net = loyalty_price(lines, index, value)
            value = net or value
            record(index, 'discounted_item' if net else 'item', value, len(items))
            items.append({'description': label, 'line_total_minor': value})
    # A closed check may print only PAYMENT, a card tender and the tax
    # breakdown. Require all three to agree before treating it as final.
    if (not totals and len(paid_totals) == 1 and len(taxes) == 1 and not adjustments
            and not cash and not changes and all(score >= .9 for score in arithmetic_scores)):
        paid = paid_totals[0]
        food = [prices[0][1] for line in lines if line.get('score',0) >= .9 and
                re.fullmatch(r'food\s+\$?\d+\.\d{2}', line['text'], re.I)
                and len(prices := money(line['text'])) == 1]
        if (len(food) == 1 and food[0] + taxes[0] == paid[0] and card_tenders == [paid[0]]
                and any(re.search(r'\bcheck closed\b', text, re.I) for text in texts)):
            totals.append(paid)
    if not totals and (sale := approved_card_amount(lines)):
        totals.append(sale)
        for entry in decisions:
            if entry['reason'] == 'base_amount':
                entry['reason'] = 'total'
    corroborated=set(payments)
    arithmetic_total=subtotals[0]+sum(taxes) if len(set(subtotals))==1 and taxes else None
    if arithmetic_total is not None:corroborated.add(arithmetic_total)
    if len(cash)==1 and len(changes)==1:
        corroborated.add(cash[0]-changes[0])
    totals.extend(t for t in paid_totals if len(cash)==1 and len(changes)==1 and t[0]==cash[0]-changes[0])
    # The tender may be detached from its label. A clear subtotal and tax
    # can corroborate the printed charge that precedes the settled balance.
    if (len(totals) == 2 and len(subtotals) == len(taxes) == 1 and not adjustments
            and all(score >= .9 for score in arithmetic_scores)
            and subtotal_evidence[0][1] >= .9):
        charge, balance = totals
        if (charge[0] > 0 and charge[0] == arithmetic_total and charge[1] >= .9 and balance[0] == 0
                and balance[1] >= .9 and BALANCE_DUE.match(balance[3])
                and all(payment == charge[0] for payment in payments)
                and all(value == charge[0] for i, value in trailing_amounts if i > last_positive_total_index)):
            totals.pop()
    # A settled zero balance does not negate a corroborated printed paid total.
    if any(v>0 and v in payments for v,_,_,_ in totals):
        totals=[t for t in totals if t[0]!=0 or not BALANCE_DUE.match(t[3])]
    totals.extend(t for t in service_totals if t[0] in corroborated)
    # Two independent printed calculations can corroborate a slightly weaker total.
    double_checked=(len(cash)==1 and len(changes)==1 and arithmetic_total is not None
                    and cash[0]-changes[0]==arithmetic_total and not adjustments
                    and all(score>=.9 for score in arithmetic_scores)
                    and all(score>=.9 for _,score,_ in subtotal_evidence))
    values={v for v,score,price_score,_ in totals if v>0 and (score>=.9 or (price_score>=.9 and v in corroborated) or (score>=.85 and v==arithmetic_total and (v in payments or double_checked)))}
    amount=next(iter(values)) if len(values)==1 and all(v in values for v,_,_,_ in totals) else None
    # A blurred total can disagree with the card row directly below it.
    # Keep both readings in evidence and require independent confirmation.
    if len(totals) == 1 and re.match(r'tutal\b', totals[0][3], re.I):
        printed, score, _, _ = totals[0]
        i = last_total_index
        amount = None
        if (re.fullmatch(r'tutal[: ]+\$?\d+\.\d{2}', totals[0][3], re.I)
                and len(card_tenders) == 1 and i + 1 < len(lines)
                and re.fullmatch(r'(visa|mastercard|debit|credit)\s+\$?\d+\.\d{2}', texts[i+1], re.I)
                and lines[i+1].get('score', 0) >= .9 and set(payments) == set(card_tenders)
                and not (cash or any(changes) or adjustments or negative_adjustment)
                and not any(re.search(r'\b(?:void|declined|reversal|cashback)\b', t, re.I) for t in texts)):
            paid = card_tenders[0]
            counts = [int(m[1]) for row in lines[:i] if row.get('score', 0) >= .9
                      and (m := re.fullmatch(r'([1-9]\d{0,3})\s+items?', row['text'].strip(), re.I))]
            reconciled = (counts == [len(items)] and not (unclear_price or truncated or taxes or subtotals)
                          and all(d.get('score', 0) >= .9 for d in decisions if 'item_index' in d)
                          and sum(item['line_total_minor'] for item in items) == paid)
            if paid > 0 and (printed == paid or (.75 <= score < .9 and reconciled)):
                amount = paid
                if printed != paid:
                    totals.append((paid, lines[i+1]['score'], lines[i+1]['score'], texts[i+1]))
                    warnings.append('The total was unclear. The card payment matches the items. Verify the charge.')
    # A separately printed balance may corroborate the aggregate of seat totals.
    if amount is None and totals and re.match(r'balance\s+due',totals[-1][3],re.I):
        final=totals[-1][0]
        preceding=[]
        for value,score,_,_ in totals[:-1]:
            if score>=.9 and value!=final:preceding.append(value)
        if preceding and sum(preceding)==final and totals[-1][1]>=.9:amount=final
    # Some receipts print a net Amount, Tax Rate and tax-inclusive Sub-Total.
    # Use that printed subtotal only when all three high-confidence amounts
    # reconcile exactly; never synthesize a missing final amount.
    if amount is None and not totals and len(net_amounts)==1 and len(taxes)==1 and not adjustments:
        net,confidence=net_amounts[0]
        inclusive=[(v,t) for v,score,t in subtotal_evidence if score>=.9 and v==net+taxes[0]]
        if confidence>=.9 and len(inclusive)==1 and all(score>=.9 for score in arithmetic_scores):
            amount,text=inclusive[0]
            totals.append((amount,1.0,1.0,text))
    receipt_totals=[v for v,score,_,t in totals if re.match(r'receipt\s+total',t,re.I) and score>=.9]
    if len(set(receipt_totals))==1:
        amount=receipt_totals[0]
    # Distinct before/after-tip totals need exact printed arithmetic evidence.
    distinct_totals=[]
    for total in totals:
        if not distinct_totals or total[0]!=distinct_totals[-1][0]:distinct_totals.append(total)
    if amount is None and len(distinct_totals)==2 and len(adjustments)==1:
        first,last=distinct_totals
        if first[0]+adjustments[0]==last[0] and first[1]>=.9 and last[1]>=.9:amount=last[0]
    tip=None
    if tip_rows:
        amount,tip=paid_tip_total(tip_rows,following_totals,totals,amount)
        if tip is None:
            warnings.append('Check the tip and final paid total against the receipt.')
    discounts=any(re.search(r'\b(discount|coupon|savings|complimentary|comps?|offer)\b|\d\.\d{2}\s*-|\(\$?\d+\.\d{2}\)',t,re.I) for t in texts)
    if amount is not None and items and sum(x['line_total_minor'] for x in items)>amount and not (discounts or negative_adjustment) and not receipt_totals and amount not in corroborated:
        amount=None
        warnings.append('Item amounts conflict with the printed total. Enter the verified charged amount.')
    if amount is not None and any(i>last_total_index and value>amount for i,value in trailing_amounts):
        amount=None
        warnings.append('Another amount appears after the printed total. Check handwritten changes and enter the final charged amount.')
    if any(line.get('net_total_conflict') for line in lines):
        amount = None
        warnings.append('The printed total conflicts with the subtotal and tax. Check the receipt before entering the charge.')
    if unsupported:
        # The description formatter only supports USD. Never relabel foreign prices.
        items = []
        amount = None
        warnings.append('Unsupported or ambiguous currency. Enter the USD amount manually.')
    if blank_tip:
        amount = None
        warnings.append('The tip or total line is blank or unclear. Enter the final paid total.')
    elif any(re.search(r'\b(tip|gratuity)\b',t,re.I) for t in texts):
        warnings.append('Check that the printed total includes the final tip, including any handwritten changes.')
    if amount is None:
        warnings.append('No unambiguous final total found. Enter the total from the receipt.')
    if items and subtotals and sum(x['line_total_minor'] for x in items)>2*max(subtotals):
        items=[]
        warnings.append('Item prices could not be matched reliably. Add line items manually if needed.')
    # Resolve tentative decisions after receipt-wide checks, before adding a tip.
    for entry in decisions:
        if 'item_index' in entry and not items:
            del entry['item_index']
            entry['reason'] = 'currency' if unsupported else 'price_conflict'
        if entry['reason'] == 'tip' and amount is not None and tip:
            entry['reason'] = 'included_tip'
            entry['item_index'] = len(items)
    sold = printed_item_count(lines)
    if sold and not items:
        warnings.append(f'The receipt lists {sold} items. Check the photo and add any missing items to the description.')
    elif sold and sold != len(items) and (promotions or any(line.get('grocery_items') or 'net_items' in line for line in lines)):
        warnings.insert(1, f'The receipt lists {sold} items. Found {len(items)}. Check the item list against the photo.')
    single_item = len(items) == 1 and not unclear_price and not any(line.get('partial_purchase') for line in lines)
    item_name=items[0]['description'][:200] if single_item else f'Purchase at {merchant}'[:200] if merchant else 'Receipt purchase'
    if amount is not None and tip:
        items.append({'description':'Tip','line_total_minor':tip})
    if items:
        warnings.append('Line items may be incomplete or misread. Check descriptions and prices; taxes, fees and discounts are not itemized here.')
    if items and amount and sum(x['line_total_minor'] for x in items) > amount:
        warnings.append('Recognized items exceed the total; check discounts and item prices.')
    description = '\n'.join(f"{x['description']} — ${x['line_total_minor']/100:.2f}" for x in items)
    if len(description)>4000:
        warnings.append('Line items exceed the description limit. Shorten the description before saving.')
    return {'item': item_name,
            'merchant':merchant,'amount_minor':amount,'transaction_date':dates[0] if len(set(dates))==1 else None,
            'description':description,'line_items':items,'warnings':warnings,
            'evidence':{'total_lines':[t for _,_,_,t in totals],
                        'decisions':{'merchant_source':merchant_source, 'merchant_row':merchant_row,
                                     'row_count':len(lines), 'rows':decisions, 'truncated':truncated}},
            'parser_version':PARSER_VERSION}


def has_receipt_text(lines):
    """Require readable monetary receipt evidence after permissive paper framing."""
    texts=[line.get('text','') for line in lines if line.get('score',0)>=.75]
    monetary=[text for text in texts if money(text)]
    summary=any(SUMMARY.search(text) and money(text) for text in texts)
    charge_slip=(any(re.match(r'^amount\b',t,re.I) for t in monetary)
                 and any(re.match(r'^(?:tip|gratuity)\b',t,re.I) for t in texts)
                 and any(re.match(r'^total\b',t,re.I) for t in texts))
    # Some parking slips stack the currency and number on separate rows.
    # Leave unsupported currency blank but retain the readable review.
    stacked = (len(monetary) >= 2 and any(FOREIGN_CURRENCY.search(t) for t in monetary)
               and any(re.match(r'^cash\b', t, re.I) for t in texts)
               and any(re.search(r'\b(?:GST|receipt|thank you)\b', t, re.I) for t in texts))
    return stacked or charge_slip or (len(texts)>=4 and len(monetary)>=1 and summary) or approved_card_amount(lines) is not None
