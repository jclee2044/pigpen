"""Synthetic grocery receipts with sale prices, weights and tax codes."""
from pigpen.receipt_grocery import (
    confirm_prefix, coupon_difference, grocery_amounts, grocery_blocks, grocery_name, join_coupon_fragments,
    locate_missing_rows, read_grocery_prices, recover_grocery_items, supported_spelling,
)
from pigpen.receipt_parser import parse_receipt, printed_item_count


def rows(*texts):
    return [{'text': text, 'score': .99} for text in texts]


def test_discounted_products_keep_order_and_individual_net_prices():
    result = parse_receipt(rows(
        'MARKET', '0 65 (0.66) 1b @ 5.99 /1b', 'WT TOMATO 3.89 B',
        'SODA PC 2.29 T', 'SC 0592 SODA 0.29-T', 'PRICE YOU PAY 2.00',
        'SODA PC 2.29 T', 'SC 0592 SODA 0.79-1', 'PRICE YOU PAY 1.50',
        'SOAP 4.49 I', 'BREAD PC 4.79 B', 'SC 5589 BREAD 0.80-B', 'PRICE YOU PAY 3.99',
        'SC FUEL POINTS', 'TAX 0.80', '**** BALANCE 16.67', 'DEBIT 16.67',
        'TOTAL SAVINGS 1.88'))
    assert result['description'].splitlines() == [
        'WT TOMATO — $3.89', 'SODA — $2.00', 'SODA — $1.50', 'SOAP — $4.49', 'BREAD — $3.99']
    assert sum(item['line_total_minor'] for item in result['line_items']) == 1587
    assert result['amount_minor'] == 1667
    assert not any('exceed' in message for message in result['warnings'])


def test_unit_rate_is_excluded_without_losing_extended_prices():
    result = parse_receipt(rows('0.65 lb @ $5.99/lb', 'WT FRUIT 3.89 B',
                                '2 Tea 2.00 4.00', 'TOTAL 7.89'))
    assert result['description'] == 'WT FRUIT — $3.89\n2 Tea — $4.00'


def test_adjacent_sale_price_and_ocr_variants():
    result = parse_receipt(rows('Soda PC — $2.29', 'PRICE YOU PAY — $2.00',
                                'Oil PC', 'SC Z313 Oil 1.30-8', 'PRICE VOU PAY 2.59',
                                'Soap PC 5.99 B', 'SC 0331 Soap 1.00-1', 'PRICE YOU PAL 4.99',
                                'TOTAL 9.58'))
    assert result['description'] == 'Soda — $2.00\nOil — $2.59\nSoap — $4.99'


def test_orphan_prices_cannot_replace_other_items_or_the_charge():
    result = parse_receipt(rows('PRICE YOU PAY 1.00', 'Tea 3.99', 'SC 1111 Bread 1.00-B',
                                'PRICE YOU PAY 2.99', 'Tax .20', 'PRICE YOU PAY .10',
                                'Total 4.19', 'PRICE YOU PAY 10.99'))
    assert result['description'] == 'Tea — $3.99'
    assert result['amount_minor'] == 419
    assert result['merchant'] is None


def test_disagreement_or_unclear_net_omits_only_affected_item():
    for text, score in [('PRICE YOU PAY 4.99', .99), ('PRICE YOU PAY 2.19', .99),
                        ('PRICE YOU PAY 2.00', .65), ('PRICE YOU PAY 2.009', .99)]:
        data = rows('Tea 1.99', 'Bread PC 2.49 B', 'SC 4567 Bread 0.49-B')
        result = parse_receipt([*data, {'text': text, 'score': score}, *rows('Total 3.99')])
        assert result['description'] == 'Tea — $1.99'
        assert any('could not be verified' in message for message in result['warnings'])


def test_uncertain_gross_cell_does_not_hide_clear_name_and_discounted_price():
    product = {'text': 'Milk PC 1.99 B', 'score': .8, 'tokens': [
        {'text': 'Milk PC', 'score': .98}, {'text': '1.99 B', 'score': .8}]}
    prices = rows('SC 0877 Milk 0.99-B', 'PRICE YOU PAY 1.00', 'Total 1.00')
    assert parse_receipt([product, *prices])['description'] == 'Milk — $1.00'
    product['tokens'][0]['score'] = .7
    assert parse_receipt([product, *prices])['line_items'] == []


def test_balance_with_weaker_label_requires_clear_price_and_one_matching_tender():
    balance = {'text': '**** BALANCE 8.45', 'score': .83,
               'tokens': [{'text': '**** BALANCE', 'score': .83}, {'text': '8.45', 'score': .99}]}
    assert parse_receipt([balance, *rows('DEBIT 8.45')])['amount_minor'] == 845
    for tenders in [(), ('DEBIT 8.46',), ('DEBIT 8.45', 'VISA 8.45')]:
        assert parse_receipt([balance, *rows(*tenders)])['amount_minor'] is None
    balance['tokens'][1]['score'] = .8
    assert parse_receipt([balance, *rows('DEBIT 8.45')])['amount_minor'] is None


def test_recheck_fused_tax_code_or_clipped_cents_with_independent_readings():
    def item(*parts):
        return {'text': ' '.join(parts), 'height': 17, 'score': .8,
                'tokens': [dict(text=part, score=.97, x=50*index, width=30) for index, part in enumerate(parts)]}

    data = rows('Soda PC 2.29', 'SC 1234 Soda .29-T', 'PRICE YOU PAY 2.00')
    data.extend([item('Chocolate', '7.198'), item('Cheese', '49', '8'), item('Eggs', '2.99', 'B'),
                 item('Tax', '0.998'), item('Total', '1.000')])
    def reread(box, gap):
        return rows(*(['7.19' if box['text'] == '7.198' else '3.49'] * 3))
    checked = read_grocery_prices(data, reread)
    assert parse_receipt(checked)['description'].splitlines() == [
        'Soda — $2.00', 'Chocolate — $7.19', 'Cheese — $3.49', 'Eggs — $2.99']
    assert checked[-2:] == data[-2:]
    assert read_grocery_prices(data[3:], reread) == data[3:]
    for readings in [rows('7.19'), rows('7.19', '7.19', '7.19', '7.18'), rows('7.18') * 3]:
        assert read_grocery_prices(data, lambda *_: readings)[3:5] == data[3:5]


def test_genuine_excess_total_warning_is_preserved():
    result = parse_receipt(rows('Milk PC 4.99', 'SC 1123 Milk 0.50-B', 'PRICE YOU PAY 4.49',
                                'Eggs 3.00', '**** BALANCE 5.00', 'DEBIT 5.00'))
    assert result['amount_minor'] == 500
    assert any('exceed the total' in message for message in result['warnings'])


def blurred_basket():
    data = rows('Local Market')

    def line(label, price, column):
        center = len(data)*20
        tokens = [dict(text=label, x=100, raw_y=center, width=150, score=.97)]
        if price:
            tokens.append(dict(text=price, x=column, width=70, raw_y=center, score=.98))
        data.append(dict(text=' '.join(token['text'] for token in tokens), score=.97,
                         y=center, tokens=tokens))

    for name in ['Tea', 'Soap', 'Tea']:
        line(name + ' PC', '3.00 B', 370)
        line('SC 1001 ' + name, '1.00-B', 370)
        line('PRICE YOU PAY', '2.00', 320)
    line('Corn', '', 370)
    data.extend(rows('Tax 0.25', '*** BALANCE 7.24', 'DEBIT 7.24', 'TO"AL NUMBER OF ITEMS SOLD = 4'))
    return data


def test_recheck_preserves_repeats_and_only_uses_read_prices():
    data = blurred_basket()
    data[4]['text'] = '72 2SS PC 3.00 B'
    data[4]['tokens'][0]['text'] = '72 2SS PC'

    readings = [rows(text) * 4 for text in ['Tea', '2.00', 'Soap', '2.00', 'Tea', '2.00', 'Corn', '0.99']]

    def reread(cells):
        assert len(cells) == 8
        assert cells[1][1] < cells[-1][1]
        return readings

    result = parse_receipt(recover_grocery_items(data, reread))
    assert result['description'] == 'Tea — $2.00\nSoap — $2.00\nTea — $2.00\nCorn — $0.99'
    assert result['amount_minor'] == 724
    assert not any('could not be verified' in message for message in result['warnings'])
    missing = readings.copy()
    missing[-1] = []
    result = parse_receipt(recover_grocery_items(data, lambda _: missing))
    assert 'Corn' not in result['description']
    assert result['amount_minor'] == 724


def test_complete_receipts_and_impossible_counts_skip_additional_ocr():
    def unexpected(_):
        raise AssertionError('No second pass expected')

    data = blurred_basket()
    with_conflict = data + rows('TOTAL TAX 0.75')
    assert recover_grocery_items(with_conflict, unexpected) is with_conflict
    data[-1]['text'] = 'TOTAL NUMBER OF ITEMS SOLD = 5'
    assert recover_grocery_items(data, unexpected) is data
    data[-1]['text'] = 'TOTAL NUMBER OF ITEMS SOLD = 4'
    data[-5]['text'] = 'Corn 0.99 B'
    assert recover_grocery_items(data, unexpected) is data
    assert recover_grocery_items(rows('Bread 4.00', 'Total 4.00'), unexpected)[0]['text'] == 'Bread 4.00'


def test_printed_count_warns_about_incomplete_grocery_results():
    result = parse_receipt(blurred_basket())
    assert any('lists 4 items. Found 3' in message for message in result['warnings'])
    assert printed_item_count(rows('Total items sold:9')) == 9
    assert printed_item_count(rows('TO AL NUMBER OF ITEMS SOLD = 35')) == 35
    assert printed_item_count(rows('Total items sold: 9', 'Total items sold: 11')) is None
    assert printed_item_count([{'text': 'Total items sold: 9', 'score': .7}]) is None


def test_missing_product_before_coupon_gets_its_own_position():
    data = blurred_basket()
    del data[4]
    blocks = grocery_blocks(data[1:-4], 20)
    assert len(blocks) == 4
    assert blocks[0][0]['text'] == 'Tea PC 3.00 B'
    assert blocks[1][0]['tokens'] == [] and blocks[1][0]['y'] == 80
    assert blocks[1][1]['text'] == 'PRICE YOU PAY 2.00'


def test_ambiguous_cell_needs_repeated_support_and_cannot_create_missing_digits():
    product = {'text': 'Jam', 'tokens': []}
    assert grocery_amounts(product, None, rows('5.99', '5.98')) == set()
    assert grocery_amounts(product, None, rows('5.998') * 4) == set()
    assert grocery_amounts(product, None, rows('5.99', '5.99', '5.98')) == {599}
    assert grocery_amounts(product, None, rows('5.99', '5.98') * 2) == {598, 599}


def test_weak_balance_requires_both_payment_and_separately_printed_charge():
    balance = {'text': '*=** BALANCE 7.24', 'score': .78, 'tokens': rows('7.24')}
    printed = {'text': 'REF TOTAL:7.24', 'score': .78, 'tokens': rows('REF', 'TOTAL:7.24')}
    assert parse_receipt([balance, printed, *rows('DEBIT 7.24')])['amount_minor'] == 724
    assert parse_receipt([balance, *rows('DEBIT 7.24')])['amount_minor'] is None
    assert parse_receipt([balance, printed, *rows('DEBIT 7.25')])['amount_minor'] is None


def test_misread_pay_labels_and_fragmented_coupons_are_never_products():
    result = parse_receipt(rows('ORICE YOU PAY 9.99', 'Jam PC 3.99 B',
                                '9C S/03 Jam 1.00-B', 'ORICE YOU PAY 2.99', 'Total 2.99'))
    assert result['description'] == 'Jam — $2.99'
    product = {'text': '', 'tokens': []}
    assert grocery_name(product, None, rows('ORICE YOU PAY') * 5, '') is None
    assert parse_receipt(rows('PRICE YOI PAY 4.99', 'Total 4.99'))['line_items'] == []
    data = blurred_basket()
    code, label = data[2].copy(), data[2].copy()
    code.update(text='SC 1001', tokens=[dict(x=1, text='SC 1001')])
    label.update(text='Tea', y=code['y']-2, tokens=[dict(x=45, text='Tea')])
    merged = join_coupon_fragments([data[1], label, code, data[3]], 20)
    assert [row['text'] for row in merged] == ['Tea PC 3.00 B', 'SC 1001 Tea', 'PRICE YOU PAY 2.00']
    assert len(grocery_blocks(merged, 20)) == 1


def test_count_and_spacing_must_both_support_a_missing_row():
    blocks = [({'y': 20}, {'y': 60}), ({'y': 120}, None)]
    assert locate_missing_rows(blocks, 20, None) == blocks
    assert locate_missing_rows(blocks, 20, 3) == blocks
    assert locate_missing_rows(blocks, 23, 4) == blocks
    located = locate_missing_rows(blocks, 20, 4)
    assert [block[0]['y'] for block in located] == [20, 80, 100, 120]
    assert all(not row['tokens'] and not row['text'] for row, _ in located[1:3])


def test_gap_recovery_needs_a_readable_name_and_price_at_every_position():
    data = blurred_basket()
    data[-5]['y'] += 40
    data[-5]['tokens'][0]['raw_y'] += 40
    data[-4:] = rows('Tax 0.25', '*** BALANCE 10.24', 'DEBIT 10.24', 'TOTAL ITEMS SOLD: 6')
    readings = [rows(text)*3 for text in ['Tea', '2.00', 'Soap', '2.00', 'Tea', '2.00',
                                          'Apple', '1.00', 'Peach', '2.00', 'Corn', '0.99']]
    def reread(cells):
        assert len(cells) == 12 and cells[6][2] == 200 and cells[8][2] == 220
        return readings
    result = parse_receipt(recover_grocery_items(data, reread))
    assert result['description'].endswith('Apple — $1.00\nPeach — $2.00\nCorn — $0.99')
    readings[6] = []
    readings[9] = []
    partial = parse_receipt(recover_grocery_items(data, reread))
    assert 'Apple' not in partial['description'] and 'Peach' not in partial['description']
    assert any('could not be verified' in warning for warning in partial['warnings'])


def test_discount_difference_requires_repeated_unambiguous_readings():
    assert coupon_difference(rows('3.89')*2, rows('1.30')*2) == 259
    assert coupon_difference(rows('3.89'), rows('1.30')*2) is None
    assert coupon_difference(rows('3.89')*2, rows('1.30', '1.80')*2) is None
    assert coupon_difference(rows('3.89')*2, rows('4.00')*2) is None


def test_unclear_sale_price_uses_only_locally_confirmed_gross_less_coupon():
    data = blurred_basket()
    for i in (4, 5, 6):
        data[i]['tokens'] = data[i]['tokens'][:1]
        data[i]['text'] = data[i]['tokens'][0]['text']
    # Retain three legible price anchors outside the damaged group.
    for i in (1, 2, 3):
        data.insert(i+3, {**data[i], 'y': data[i]['y']+60})
    for row in data[7:-4]:
        row['y'] += 60
    data[-4:] = rows('Tax 0.25', '*** BALANCE 9.24', 'DEBIT 9.24', 'TOTAL ITEMS SOLD: 5')
    readings = [rows(text)*3 for text in ['Tea', '2.00', 'Tea', '2.00', 'Soap', '2.60',
                                          'Tea', '2.00', 'Corn', '0.99', '3.00', '1.00']]
    def reread(cells):
        assert len(cells) == 12
        return readings
    result = parse_receipt(recover_grocery_items(data, reread))
    assert 'Soap — $2.00' in result['description']
    readings[-1] = []
    result = parse_receipt(recover_grocery_items(data, reread))
    assert 'Soap — $2.00' not in result['description']


def test_spelling_ties_require_observed_words_and_corroboration():
    assert supported_spelling('LARGE BAG 8', rows('LARGE BAG B'), 'LARGE BAG B') == 'LARGE BAG B'
    assert supported_spelling('LARGE BAG 8', rows('LARGE BAG B'), '') == 'LARGE BAG 8'
    assert supported_spelling('TEA MINT', rows('TEA MINT'), 'TEA MINT') == 'TEA MINT'
    assert supported_spelling('LARCE TEA', rows('LARGE TEA'), '') == 'LARCE TEA'
    assert supported_spelling('LARCE TEA', rows('LARGE TEA')*2, '') == 'LARGE TEA'


def test_drifted_coupon_does_not_insert_a_phantom_item():
    data = blurred_basket()
    data[5]['text'] = '8c 1001 Soap 1.00-B'
    data[5]['y'] -= 6
    blocks = grocery_blocks(data[1:-4], 20)
    assert len(blocks) == 4
    assert blocks[1][0] is data[4]
    assert blocks[1][1]['coupon'] is data[5]
    assert 'Soap — $2.00' in parse_receipt(data)['description']
    # An unrelated previous sale is never used as the missing product.
    del data[4]
    blocks = grocery_blocks(data[1:-4], 20)
    assert len(blocks) == 4 and blocks[1][0]['tokens'] == []


def test_local_retry_only_replaces_partial_results_with_unique_supported_amounts():
    data = blurred_basket()
    first = [rows(text)*4 for text in ['Tea', '2.00', 'Soap', '2.00', 'Tea', '2.00', 'Corn']]
    first.append(rows('0.92')*2)
    def retry(cells):
        assert len(cells) == 2
        assert abs(cells[0][2] - data[-5]['y']) < 1
        return [rows('Corn')*2, rows('0.99')*2]
    result = parse_receipt(recover_grocery_items(data, lambda _: first, retry))
    assert result['description'].endswith('Corn — $0.99')
    for unsupported in ([], rows('0.99'), rows('0.98')*3):
        result = parse_receipt(recover_grocery_items(data, lambda _: first, lambda _: [rows('Corn'), unsupported]))
        assert 'Corn' not in result['description']
        assert result['amount_minor'] == 724
    def unexpected(_):
        raise AssertionError('Unexpected additional pass')
    recover_grocery_items(data[:-1], lambda _: first, unexpected)
    first[-1] = rows('0.99')*4
    recover_grocery_items(data, lambda _: first, unexpected)


def test_an_isolated_prefix_can_only_confirm_a_nearly_identical_full_reading():
    candidates = rows('MILK POWDER', 'MIIK POWDER')
    prefix = rows('MILK POW')
    assert confirm_prefix('MIIK POWDER', candidates, prefix*2) == 'MILK POWDER'
    assert confirm_prefix('MIIK POWDER', candidates, prefix) == 'MIIK POWDER'
    assert confirm_prefix('MIIK POWDER', candidates, rows('MILK POW', 'MIIK POW')*2) == 'MIIK POWDER'
    assert confirm_prefix('MIIK POWDER', rows('MILK BOTTLE'), prefix*2) == 'MIIK POWDER'
    assert supported_spelling('MEDIUM TEA', rows('MEDIUM TEA', 'MEDTUM TEA')*3, 'MEDTUM TEA') == 'MEDIUM TEA'


def test_loyalty_number_on_sale_row_requires_label_and_confirmed_discount():
    data = rows('MARKET', 'MILK 4.99 B', 'LEMONADE PC 2.99 B', 'SC 1234 LEMONADE 0.49-B',
                'PRICE YOU PAY 12345678901 2.50', 'VIC CUSTOMER', 'Total 7.49')
    result = parse_receipt(data)
    assert result['description'] == 'MILK — $4.99\nLEMONADE — $2.50'
    assert not any('could not be verified' in message for message in result['warnings'])
    for index, replacement in [(5, 'OTHER'), (4, 'PRICE YOU PAY 12345678901 2.51'),
                               (4, 'PRICE YOU PAY 3.00 2.50'), (3, 'SC 1234 LEMONADE'),
                               (2, 'LEMONADE PC')]:
        changed = data.copy()
        changed[index] = rows(replacement)[0]
        assert parse_receipt(changed)['description'] == 'MILK — $4.99'
