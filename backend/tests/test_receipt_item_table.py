"""Synthetic item-block layouts, with independent positions for each column."""
from pigpen.receipt_item_table import read_item_table, reconcile
from pigpen.receipt_parser import parse_receipt


def token(text, x, y, score=.99):
    return dict(text=text,x=x,center_x=x+10,width=20,height=16,raw_y=y,score=score,slope=0)


def row(*pieces):
    return dict(text=' '.join(t['text'] for t in pieces),score=min(t['score'] for t in pieces),tokens=list(pieces))


def sample():
    return [
        row(token('LOCAL SHOP', 5, 5)),
        row(token('Description', 60, 30),token('Qty',140,30),token('Price',180,30),token('Total',240,30)),
        row(token('AB-12345',20,60),token('2',140,64),token('$4.00',180,64),token('$8.00',240,66)),
        row(token('Blue bowl',60,72)),
        row(token('Sale',20,85),token('($1.00)',240,91)),
        row(token('Net Price:',20,99)),
        # A sloping previous net has been grouped with the next SKU by the ordinary OCR.
        row(token('AB-12345',20,114),token('$7.00',240,106)),
        row(token('Blue bowl',60,127),token('1',140,119),token('$4.00',180,119),token('$4.00',240,121)),
        row(token('Sale',20,140),token('($1.00)',240,146)),
        row(token('Net Prices',20,154),token('$3.00',240,161)),
        row(token('Subtotal:',150,182),token('$10.00',240,185)),
        row(token('Tax:',150,202),token('$0.60',240,205)),
        row(token('Total',150,222),token('$10.60',240,225)),
        row(token('Card',150,242),token('$10.60',240,245)),
    ]


def parse(rows, supplemental=(), read_cell=lambda *_: []):
    return parse_receipt(read_item_table(rows, lambda *_: supplemental, read_cell))


def test_wrapped_discount_items_use_extended_price_and_keep_repeated_codes():
    result=parse(sample())
    assert result['description']=='Blue bowl — $7.00\nBlue bowl — $3.00'
    assert result['amount_minor']==1060
    assert not any('could not be verified' in w for w in result['warnings'])


def test_price_and_subtotal_cannot_supply_a_missing_name():
    rows=sample()
    rows[3]=row(token('Bell',60,72,.65))
    result=parse(rows)
    assert result['description']=='Item AB-12345 — $7.00\nBlue bowl — $3.00'
    assert any('printed codes' in w for w in result['warnings'])


def test_missing_net_requires_observed_discount_and_full_reconciliation():
    rows=sample()
    rows[6]=row(token('AB-12345',20,114))
    assert parse(rows)['line_items'][0]['line_total_minor']==700
    rows[10]=row(token('Subtotal:',150,182),token('$12.00',240,185))
    result=parse(rows)
    assert result['description']=='Blue bowl — $3.00'
    assert any('could not be verified' in w for w in result['warnings'])


def test_reread_total_must_be_printed_and_reconcile_with_tax():
    rows=sample()
    rows[12]=row(token('Total',150,222),token('$18.60',240,225))
    rows[13]=row(token('Card',150,242),token('$18.60',240,245))
    assert parse(rows)['amount_minor'] is None
    assert parse(rows,read_cell=lambda box,_: [token('$10.60',240,box['raw_y'])] if box['raw_y']>220 else [])['amount_minor']==1060


def test_ambiguous_net_combinations_and_unrelated_layout():
    assert reconcile([{100,200},{100,200}],300) is None
    rows=sample()
    rows[1]=row(token('General merchandise',10,30))
    assert read_item_table(rows,lambda *_: 1/0,lambda *_: 1/0) is rows
    assert parse_receipt([row(token('Net Prices:',20,85))])['merchant'] is None
    assert parse_receipt([row(token('Net Prices $14.49',20,90)),
                          row(token('TOTAL $28.67',20,120))])['line_items']==[]


def test_fees_beyond_subtotal_keep_existing_total_rules():
    rows=sample()
    rows.insert(12,row(token('Service charge',150,213),token('$1.00',240,214)))
    rows[13]=row(token('Total',150,222),token('$11.60',240,225))
    assert parse(rows)['amount_minor']==1160


def test_independent_name_readings_can_disagree_on_dashes():
    rows=sample()
    rows[3]=row(token('Sky-blue bowl',60,72,.96))
    result=parse(rows,[token('Sky blue bowl',60,71,.94)])
    assert result['line_items'][0]['description']=='Sky-blue bowl'


def test_one_unit_may_confirm_a_faint_extended_price_but_two_units_may_not():
    rows=sample()
    rows[6]=row(token('AB-12345',20,114))
    rows[2]=row(token('AB-12345',20,60),token('2',140,64),token('$4.00',180,64))
    assert parse(rows)['description']=='Blue bowl — $3.00'
    rows[2]=row(token('AB-12345',20,60),token('1',140,64),token('$8.00',180,64))
    assert parse(rows)['description']=='Blue bowl — $7.00\nBlue bowl — $3.00'


def test_two_misread_headings_still_select_the_ordered_table():
    rows = sample()
    rows[1] = row(token('Desoription',60,30),token('Oty',140,30),
                  token('Price',180,30),token('Total',240,30))
    result = parse(rows)
    assert result['amount_minor'] == 1060
    assert result['description'] == 'Blue bowl — $7.00\nBlue bowl — $3.00'


def test_similar_heading_words_need_order_and_two_exact_matches():
    rows = sample()
    for headings in [('Desoription','Qty','Total','Price'), ('Desoription','Oty','Prize','Total')]:
        rows[1] = row(*(token(word,x,30) for word,x in zip(headings,(60,140,180,240))))
        assert read_item_table(rows,lambda *_: 1/0,lambda *_: 1/0) is rows


def test_repeated_code_only_confirms_a_name_observed_on_each_item():
    rows = sample()
    rows[3] = row(token('Blue bowl',60,72))
    rows[7]['tokens'][0]['text'] = 'Blue bawl'
    corrected = parse_receipt(read_item_table(rows,lambda *_:[],lambda *_:[],
        lambda box: [token('Blue bowl',60,127)] if box['raw_y']==127 else []))
    assert corrected['description'] == 'Blue bowl — $7.00\nBlue bowl — $3.00'
    assert parse(rows)['description'] == 'Item AB-12345 — $7.00\nItem AB-12345 — $3.00'
    rows[7]['tokens'][0]['text'] = 'Red cup'
    assert parse(rows)['description'] == 'Blue bowl — $7.00\nRed cup — $3.00'


def test_printed_item_count_warns_about_an_empty_list_without_creating_items():
    result = parse_receipt([row(token('PAPER MARKET',20,10)),row(token('TOTAL $3.20',20,40)),
                            row(token('Total Items Sold: 3',20,80))])
    assert result['amount_minor'] == 320 and result['line_items'] == []
    assert any('lists 3 items' in warning for warning in result['warnings'])


def wrapped_sample():
    return [
        row(token('Goocwillp', 80, 5, .88)),
        row(token('Iten', 10, 30), token('aty', 140, 30), token('Price', 180, 30), token('Total', 240, 30)),
        row(token('Description', 16, 46)),
        row(token('12345-GREEN', 10, 75), token('1.99', 183, 75), token('1.99', 243, 76)),
        row(token('Hardcover', 16, 91)),
        row(token('12345-YELLOW', 10, 107), token('1.99', 183, 107), token('1.99', 243, 107)),
        row(token('Hardcover', 16, 123)),
        row(token('Subtotal', 130, 155), token('3.98', 240, 155)),
        row(token('Tax', 130, 171), token('0.24', 240, 171)),
        row(token('Total', 130, 187), token('4.22', 240, 187)),
        row(token('Number of itens purchased: 2', 10, 235)),
        row(token('Thank you for shopping at Goodwill', 10, 273)),
    ]


def test_split_heading_and_repeated_names_under_price_rows():
    result = parse(wrapped_sample())
    assert result['item'] == 'Purchase at Goodwill'
    assert result['merchant'] == 'Goodwill'
    assert result['description'] == 'Hardcover — $1.99\nHardcover — $1.99'
    assert result['amount_minor'] == 422
    assert not any('could not be verified' in message for message in result['warnings'])


def test_split_heading_keeps_extended_price_and_skips_unverified_rows():
    rows = wrapped_sample()
    rows[3] = row(token('54321-RED', 10, 75), token('2', 140, 75), token('1.99', 180, 75), token('3.98', 240, 75))
    rows[5] = row(token('12345-YELLOW', 10, 107), token('1.99', 183, 107))
    result = parse(rows)
    assert result['description'] == 'Hardcover — $3.98'
    assert any('lists 2 items' in message for message in result['warnings'])
    rows.pop(4)
    assert parse(rows)['line_items'] == []


def test_logo_correction_requires_a_matching_heading_and_independent_store_reference():
    rows = wrapped_sample()
    assert parse(rows[:-1])['merchant'] == 'Goocwillp'
    rows[-1] = row(token('Visit www.dcgoodwill.org', 10, 273))
    assert parse(rows)['merchant'] == 'Goodwill'
    rows[0] = row(token('Goodwill Cafe', 80, 5))
    assert parse(rows)['merchant'] == 'Goodwill Cafe'


def test_unreadable_logo_needs_two_independent_store_references():
    rows = wrapped_sample()
    rows[0] = row(token('Branch Location', 80, 5))
    assert parse(rows)['merchant'] == 'Branch Location'
    rows.append(row(token('Visit www.dcgoodwill.org', 10, 300)))
    assert parse(rows)['merchant'] == 'Goodwill'
    rows[-1]['score'] = .6
    assert parse(rows)['merchant'] == 'Branch Location'


def test_split_heading_preserves_printed_amounts_and_warns_on_unreconciled_subtotal():
    rows = wrapped_sample()
    rows[7] = row(token('Subtotal', 130, 155), token('4.18', 240, 155))
    result = parse(rows)
    assert [item['line_total_minor'] for item in result['line_items']] == [199, 199]
    assert any('could not be verified' in message for message in result['warnings'])


def purchase_rows(*body, subtotal='9.98'):
    texts = ['LOCAL SHOP', '---PURCHASES', *body, 'Purchase Subtotal '+subtotal,
             'Taxable Subtotal 8.99', 'Sales Tax 0.54', 'TOTAL 10.52', 'You saved $14.00 today!']
    return [row(token(text, 5, i*18)) for i, text in enumerate(texts)]


def test_incomplete_purchase_section_rereads_only_items_and_keeps_original_total():
    from pigpen.receipt_item_table import recover_purchase_section
    first = purchase_rows('Puzzle', 'You Saved 14.00 buying Pre-Owned! 0.99T', 'L7')
    retry = purchase_rows('Puzzle 8.99T', 'You Saved 14.00 buying Pre-Owned!',
                          'L> Plan - 1 YR $0-$9.99 0.99T')
    assert recover_purchase_section(retry, lambda *_: 1/0) is retry
    retry[-2] = row(token('TOTAL 20.52', 5, 140))
    result = parse_receipt(recover_purchase_section(first, lambda *_: retry))
    assert result['description'] == 'Puzzle — $8.99\nPlan - 1 YR — $0.99'
    assert result['amount_minor'] == 1052
    assert not any('could not be verified' in warning for warning in result['warnings'])


def test_purchase_retry_needs_observed_prices_and_matching_purchase_subtotal():
    from pigpen.receipt_item_table import recover_purchase_section
    first = purchase_rows('Puzzle 8.99T', 'You Saved 14.00 buying Pre-Owned! 0.99T')
    for retry in [[], purchase_rows('Puzzle 8.99T', 'Plan 1.99T'),
                  purchase_rows('Puzzle 8.99T', 'Plan 0.99T', subtotal='8.99'),
                  purchase_rows('Puzzle 8.99T', 'Plan $0-$9.99')]:
        result = parse_receipt(recover_purchase_section(first, lambda *_: retry))
        assert result['description'] == 'Puzzle — $8.99'
        assert result['amount_minor'] == 1052
        assert any('could not be verified' in warning for warning in result['warnings'])
    for rows in [first[2:], purchase_rows('TOTAL 15.00'), purchase_rows('CAD 1.00')]:
        assert recover_purchase_section(rows, lambda *_: 1/0) is rows


def test_split_subtotal_retry_matches_price_position_and_preserves_charged_total():
    from pigpen.receipt_item_table import recover_purchase_section
    first = purchase_rows('Puzzle <ABC> 8.', 'L> Plan - 1 YR 66.6$-0$ 0.99T')
    first[4] = row(token('Purchase Subtotal', 65, 72), token('9.98', 100, 72))
    retry = purchase_rows('Puzzle. <ABC> 8.99T', 'L> Plan - 1 YR 0.99T')
    retry[4] = row(token('Purchase Subtotal', 65, 72))
    for value, x, y in [('1 9.98', 100, 72), ('9.98', 100, 71)]:
        reread = retry[:5] + [row(token(value, x, y))] + retry[5:]
        result = parse_receipt(recover_purchase_section(first, lambda *_: reread))
        assert result['description'] == 'Puzzle <ABC> — $8.99\nPlan - 1 YR — $0.99'
        assert result['item'] == 'Purchase at LOCAL SHOP'
        assert result['amount_minor'] == 1052
        assert not any('could not be verified' in warning for warning in result['warnings'])
    for value, x, y in [('1 8.98', 100, 72), ('9.98', 40, 72), ('9.98', 100, 90), ('19.98', 100, 72)]:
        reread = retry[:5] + [row(token(value, x, y))] + retry[5:]
        result = parse_receipt(recover_purchase_section(first, lambda *_: reread))
        assert result['description'] == 'Plan - 1 YR — $0.99'
        assert result['item'] == 'Purchase at LOCAL SHOP'
        assert any('could not be verified' in warning for warning in result['warnings'])


def test_overlapping_price_tier_does_not_capture_the_add_on_charge():
    from pigpen.receipt_item_table import group_purchase_rows
    for tier in ['$0-$9.99', '66.6$-0$', "66'6$-0$"]:
        tokens = [token('Puzzle', 5, 20), token('8.99T', 100, 20),
                  token('4> Plan - 1 YR', 5, 40), token(tier, 22, 40), token('0.99T', 100, 40)]
        result = parse_receipt(group_purchase_rows(tokens))
        assert result['description'] == 'Puzzle — $8.99\nPlan - 1 YR — $0.99'


def restaurant_rows(price='$T1.35', subtotal='517.40', tax='$1.05', paid='$18.45'):
    pairs = [('Lunch special', price), ('Shake', '$2.90'), ('Sauce', '$0.00'), ('Fries', '$3.15'),
             ('Subtiotal', subtotal), ('Tax', tax), ('Total', '$18.45'), ('Visa', paid)]
    return [row(token(name, 5, i*20), token(value, 150, i*20)) for i,(name,value) in enumerate(pairs)]


def test_reread_damaged_price_requires_printed_evidence_and_exact_reconciliation():
    from pigpen.receipt_item_table import recover_item_price
    for price in ('$T1.35', '$T1I.35', '$1I.35'):
        rows = restaurant_rows(price)
        def reread(box, gap):
            assert box['text'] == price
            return [dict(text='$1.35', score=.96), dict(text='$11.35', score=.88),
                    dict(text='$11.35', score=.80)]
        result = parse_receipt(recover_item_price(rows, reread))
        assert result['amount_minor'] == 1845
        assert result['description'] == 'Lunch special — $11.35\nShake — $2.90\nFries — $3.15'
        assert not any('exceed' in w or 'unclear' in w for w in result['warnings'])
        assert [d['amount_minor'] for d in result['evidence']['decisions']['rows']
                if d['reason'] == 'subtotal'] == [1740]
        assert rows[0]['tokens'][-1]['text'] == price


def test_impossible_or_unconfirmed_price_never_becomes_an_item():
    from pigpen.receipt_item_table import recover_item_price
    valid = dict(text='$11.35', score=.93)
    for rows, readings in [
        (restaurant_rows(), []), (restaurant_rows(), [valid]),
        (restaurant_rows(), [dict(text='$1.35', score=.99)] * 2),
        (restaurant_rows(tax='$1.04'), [valid] * 2),
        (restaurant_rows(paid='$18.44'), [valid] * 2),
        (restaurant_rows(subtotal='$517.40'), [valid] * 2),
        (restaurant_rows(price='$T1.36'), [valid] * 2),
    ]:
        assert recover_item_price(rows, lambda *_: readings) is rows
        result = parse_receipt(rows)
        assert result['description'] == 'Shake — $2.90\nFries — $3.15'
        assert any('price was unclear' in w for w in result['warnings'])
        assert not any('exceed' in w for w in result['warnings'])


def test_valid_large_subtotal_and_clear_price_are_left_alone():
    from pigpen.receipt_item_table import recover_item_price
    rows = restaurant_rows(price='$511.35', subtotal='517.40', paid='$518.45')
    rows[-2] = row(token('Total', 5, 120), token('$518.45', 150, 120))
    assert recover_item_price(rows, lambda *_: 1/0) is rows
    result = parse_receipt(rows)
    assert result['amount_minor'] == 51845
    assert [i['line_total_minor'] for i in result['line_items']] == [51135, 290, 315]
