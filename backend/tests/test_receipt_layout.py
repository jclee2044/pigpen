from pigpen.receipt_layout import group_rows
from pigpen.receipt_parser import parse_receipt


def token(text,x,y,width=100,height=45):
    return dict(text=text,x=x,center_x=x+width/2,raw_y=y,width=width,height=height,slope=-.02,score=.99)


def test_slanted_prices_do_not_shift_into_next_summary_label():
    result=group_rows([token('Counter-Take Out',200,644,300),token('2.00',650,687),
        token('TAX 8.25%',200,720,200),token('.17',650,728),
        token('Amount Due',200,760,200),token('$2.17',650,769),
        token('Cash Tender',200,833,200),token('$3.00',650,849),
        token('Change',200,875,150),token('$.83',650,890),token('THANK YOU',300,908,250)])
    assert [r['text'] for r in result]==['Counter-Take Out 2.00','TAX 8.25% .17','Amount Due $2.17','Cash Tender $3.00','Change $.83','THANK YOU']
    assert parse_receipt(result)['amount_minor']==217


def test_unit_and_extended_prices_and_unpriced_modifiers():
    result=group_rows([token('2 Tea',0,100),token('2.00',200,100),token('4.00',400,100),
                      token('No sugar',0,150),token('TOTAL',0,200),token('4.00',400,200)])
    assert [r['text'] for r in result]==['2 Tea 2.00 4.00','No sugar','TOTAL 4.00']
    assert parse_receipt(result)['line_items']==[{'description':'2 Tea','line_total_minor':400}]


def test_shallow_skew_preserves_price_column_across_a_wide_receipt():
    tokens = []
    for i, (label, price) in enumerate([
        ('Sandwich', '7.99'), ('Coffee', '2.29'), ('Subtotal', '10.28'),
        ('Tax', '0.62'), ('Total', '10.90'),
    ]):
        y = 240 + 19*i
        tokens.extend([{**token(label, 40, y, 110, 22), 'slope': -.06},
                       {**token(price, 370, y-18, 65, 22), 'slope': -.06}])
    result = group_rows(tokens)
    assert [r['text'] for r in result] == [
        'Sandwich 7.99', 'Coffee 2.29', 'Subtotal 10.28', 'Tax 0.62', 'Total 10.90']
    assert parse_receipt(result)['amount_minor'] == 1090


def test_small_type_retry_keeps_whole_readings_and_protects_amounts():
    from pigpen.receipt_layout import choose_reading

    def reading(name, final):
        return [token(text, 10, 50*i) for i, text in enumerate(
            [name, 'Milk 3.00', 'Tax 0.25', final])]

    first = reading('Mkt', 'Total 3.25')
    improved = reading('Neighborhood Market', 'Total 3.25')
    assert choose_reading(first, improved) is improved
    assert choose_reading(improved, first) is improved
    for final in ['Total 8.25', 'Total 3.25 EUR', 'Total ___']:
        assert choose_reading(first, reading('Neighborhood Market', final)) is first


def test_overlapping_word_padding_keeps_heading_in_reading_order():
    words = [token('Cafe', 295, 83, 89, 40), token('Harbor', 144, 93, 162, 42)]
    assert group_rows(words)[0]['text'] == 'Harbor Cafe'
    assert len(group_rows([token('Sale', 40, 90), token('Total', 44, 90)])) == 2


def test_total_due_can_overlap_on_one_baseline_only():
    words = [token('TOTAL', 35, 471, 126, 25), token('DUE', 153, 474, 77, 25),
             token('$94.18', 330, 476, 134, 29)]
    assert parse_receipt(group_rows(words))['amount_minor'] == 9418
    words[0]['raw_y'] -= 25
    assert parse_receipt(group_rows(words))['amount_minor'] is None


def slip_and_invoice():
    # The invoice heading starts higher. Its quantity and price share the
    # baseline of a card detail, and its price exceeds the charge on the slip.
    return [
        token('NORTH GARAGE', 100, 70, 220, 32), token('SALE', 160, 180, 100, 35),
        token('01/23/26', 15, 240, 115, 32), token('VISA', 10, 340, 75, 32),
        token('Contactless', 250, 340, 155, 32), token('AMOUNT', 10, 450, 160, 40),
        token('$1,234.56', 260, 450, 150, 40), token('APPROVED', 140, 540, 140, 35),
        token('North G', 630, 30, 150, 40), token('123 Main', 635, 70, 140, 40),
        token('Qty', 560, 285, 60, 34), token('Sale', 700, 285, 70, 34),
        token('1.00', 550, 340, 70, 34), token('1999.95', 672, 340, 110, 34),
    ]


def test_approved_slip_excludes_adjacent_invoice_header_and_prices():
    from pigpen.receipt_parser import has_receipt_text

    for offset in (0, -940):
        tokens = slip_and_invoice()
        for t in tokens[8:]:
            t['x'] += offset
            t['center_x'] += offset
        rows = group_rows(tokens[::-1])
        assert has_receipt_text(rows)
        result = parse_receipt(rows)
        assert result['merchant'] == 'NORTH GARAGE'
        assert result['item'] == 'Purchase at NORTH GARAGE'
        assert result['transaction_date'] == '2026-01-23'
        assert result['amount_minor'] == 123456
        assert result['line_items'] == []
        assert result['evidence']['total_lines'] == ['AMOUNT $1,234.56']
        assert result['evidence']['decisions']['rows'] == [
            {'row': 5, 'reason': 'total', 'amount_minor': 123456, 'score': .99}]


def test_ambiguous_invoice_columns_do_not_override_card_safeguards():
    for extra in (token('TIP ___', 10, 500), token('VOID', 550, 90),
                  token('CAD', 600, 125), token('Tax 4.00', 10, 395),
                  token('AMOUNT $95.00', 560, 600), token('9.99', 335, 600, 65),
                  token('Unclear', 390, 110, 150)):
        assert parse_receipt(group_rows(slip_and_invoice() + [extra]))['amount_minor'] is None
    for name, changes in [('APPROVED', {'score': .8}), ('VISA', {'score': .8}),
                          ('Sale', {'text': 'Balance'}), ('Qty', {'score': .8}),
                          ('1.00', {'raw_y': 390}), ('SALE', {'center_x': 90, 'x': 40}),
                          ('$1,234.56', {'score': .8})]:
        tokens = slip_and_invoice()
        next(t for t in tokens if t['text'] == name).update(changes)
        assert parse_receipt(group_rows(tokens))['amount_minor'] is None


def test_overlapping_weak_quantity_does_not_take_the_price_from_a_clear_name():
    name = token('Fries LG', 79, 850, 112, 33)
    count = {**token('1', 42, 852, 39, 29), 'score': .68}
    price = token('$3.15', 570, 853, 82, 38)
    assert parse_receipt(group_rows([count, name, price]))['description'] == 'Fries LG — $3.15'
    count['raw_y'] += 32
    price['raw_y'] += 32
    assert not parse_receipt(group_rows([count, name, price]))['line_items']
