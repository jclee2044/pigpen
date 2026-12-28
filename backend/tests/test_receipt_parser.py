"""Synthetic regressions for real-world layouts, without storing receipt text."""
from pigpen.receipt_parser import parse_receipt


def rows(*texts):
    return [{'text':text,'score':.99} for text in texts]


def test_total_variants_and_paid_gratuity():
    for label in ['TOTL','Amt Due','TOTAL DUE','Balance Due']:
        result=parse_receipt(rows('LOCAL CAFE','Tea .75','Subtotal .75','Gratuity .15',f'{label} .90','Visa .90'))
        assert result['amount_minor']==90
        assert result['line_items']==[{'description':'Tea','line_total_minor':75},
                                     {'description':'Tip','line_total_minor':15}]
        assert result['item']=='Tea'
    assert parse_receipt(rows('Total 10.00','Tip ____'))['amount_minor'] is None


def test_restaurant_charge_tip_and_final_total():
    for base in ['Amount', 'Total before tip', 'Check Total', 'Total']:
        r=parse_receipt(rows('CORNER CAFE', f'{base} 18.25', 'Tip 3.75', 'Total 22.00'))
        assert r['amount_minor']==2200
        assert r['line_items']==[{'description':'Tip','line_total_minor':375}]
        assert r['description']=='Tip — $3.75'
        assert r['item']=='Purchase at CORNER CAFE'
    zero=parse_receipt(rows('Amount 8.25','Tip 0.00','Total 8.25'))
    assert zero['amount_minor']==825 and zero['line_items']==[]
    settled=parse_receipt(rows('Amount 12.50','Tip 1.50','Total 14.00','Visa 14.00','Balance Due 0.00'))
    assert settled['amount_minor']==1400 and settled['description']=='Tip — $1.50'


def test_settled_register_balance_with_detached_card_amount():
    footer = ['Sub-Total Total Items 3 $8.75', 'PA Sales Tax $0.25', 'Total $9.00',
              'Visa Debit ####0032', 'Approval Code 012345 $9.00', 'Amount Due $0.00']
    result = parse_receipt(rows('TOWN MARKET', *footer))
    assert result['amount_minor'] == 900
    assert result['evidence']['total_lines'] == ['Total $9.00']
    for index, replacement in [(0, 'Sub-Total Total Items 3 $8.50'), (1, 'PA Sales Tax $0.55'),
                               (2, 'Total $10.00'), (3, 'Visa Debit $8.00'),
                               (4, 'Approval Code 012345 $9.50'), (5, 'Amount Due $1.00'),
                               (5, 'Total $0.00')]:
        changed = footer.copy()
        changed[index] = replacement
        assert parse_receipt(rows('TOWN MARKET', *changed))['amount_minor'] is None
    for extra in ['Tip ___', 'Final Total $9.50']:
        assert parse_receipt(rows('TOWN MARKET', *footer, extra))['amount_minor'] is None
    faint_tax = rows('TOWN MARKET', *footer)
    faint_tax[2]['score'] = .85
    assert parse_receipt(faint_tax)['amount_minor'] is None


def test_register_product_rows_use_extended_prices_and_keep_repeated_labels():
    lines = ['MARKET', '800012 Grocery Non Taxable', '2 @$1.20 $2.40 N',
             '800012 Grocery Non Taxable', '1 0 $2.75 $2.75 N',
             '012345678901 Freezer Bags', '1 @ $3.00 $3.00', 'Sub-Total Total Items 4 $8.15',
             'PA Sales Tax $0.18', 'Total $8.33', 'Amount Due $0.00']
    result = parse_receipt(rows(*lines))
    assert result['amount_minor'] == 833
    assert result['description'] == ('2 Grocery Non Taxable — $2.40\n'
                                     'Grocery Non Taxable — $2.75\nFreezer Bags — $3.00')
    for index, replacement in [(2, '2 @$2.10 $2.40 N'), (2, '2 @$1.20 $,2.40 N'),
                               (4, '10 $2.75 $2.75 N'), (5, '012345678901'),
                               (7, 'Sub-Total Total Items 3 $8.15'),
                               (7, 'Sub-Total Total Items 4 $8.16')]:
        changed = lines.copy()
        changed[index] = replacement
        assert parse_receipt(rows(*changed))['description'] == ''


def test_register_product_can_have_overlapping_code_and_name_boxes():
    receipt = rows('MARKET', '800012 Apples', '1 @ $2.25 $2.25',
                   '012345678901 F', 'Freezer Bags', '2 @ $3.00 $6.00',
                   'Sub-Total Total Items 3 $8.25', 'Tax $0.36', 'Total $8.61')
    assert parse_receipt(receipt)['description'] == ''
    receipt[3]['tokens'] = [{'x': 8, 'width': 85, 'height': 18, 'raw_y': 120}]
    receipt[4]['tokens'] = [{'x': 84, 'width': 130, 'height': 18, 'raw_y': 121}]
    assert parse_receipt(receipt)['description'] == 'Apples — $2.25\n2 Freezer Bags — $6.00'
    receipt[4]['tokens'][0]['raw_y'] = 140
    assert parse_receipt(receipt)['description'] == ''


def test_ambiguous_restaurant_fields_require_review():
    for texts in [
        ('Amount 12.00','Tip 2.00','Total 17.00'),
        ('Total 12.00','Tip 2.00'),
        ('Amount 12.00','Tip ___','Total 14.00'),
        ('Amount 12.00','Tip 2.00','Total ___'),
        ('Amount 12.00','Tip 2.00','Tip 1.00','Total 15.00'),
        ('Amount 12.00','Tip 2.00','Total 14.00','Grand total 20.00'),
        ('Amount 12.00','Tip 2.00','Total EUR 14.00'),
        ('Amount 12.00','Suggested tips','Tip 2.00','Total 14.00'),
    ]:
        result=parse_receipt(rows(*texts))
        assert result['amount_minor'] is None
        assert result['line_items']==[]
    uncertain=rows('Amount 12.00','Tip 2.00','Total 14.00')
    uncertain[1]['score']=.50
    assert parse_receipt(uncertain)['amount_minor'] is None


def test_tip_guides_and_service_fees_are_not_paid_tips():
    for texts in [
        ('Total 30.00','Suggested tips','15% 4.50','Tip 6.00'),
        ('Total 30.00','Recommended gratuity 6.00'),
        ('Amount 28.00','Service charge 2.00','Total 30.00'),
    ]:
        result=parse_receipt(rows(*texts))
        assert result['amount_minor']==3000 and result['line_items']==[]


def test_low_confidence_total_needs_independent_evidence():
    total={'text':'Jotal 10.80','score':.6,'tokens':[{'text':'Jotal','score':.6},{'text':'10.80','score':.99}]}
    assert parse_receipt([total])['amount_minor'] is None
    assert parse_receipt([*rows('Subtotal 10.00','Tax .80'),total])['amount_minor']==1080
    assert parse_receipt([*rows('Subtotal 11.00','Tax .80'),total])['amount_minor'] is None


def test_headers_unit_prices_discounts_and_fees():
    result=parse_receipt(rows('YOUR GUEST NUMBER IS','24','Guests Server','CAFE42','2 Tea 2.00 4.00','COUPON 1.00-0','Cake 3.00','Subtotal 6.00','RESORT TAX2% .12','SERUICE20% 1.20','TOTAL 7.32'))
    assert result['merchant']=='CAFE42'
    assert result['line_items']==[{'description':'2 Tea','line_total_minor':400},{'description':'Cake','line_total_minor':300}]
    assert result['amount_minor']==732


def test_dates_and_absent_business_name():
    assert parse_receipt(rows('123 Main Street','Somewhere, CA 90000','[Seat 1]','TOTAL 1.00'))['merchant'] is None
    for text,expected in [('02/03/19','2019-02-03'),('01-27-2018','2018-01-27'),('30-Aug-2019','2019-08-30')]:
        assert parse_receipt(rows(text))['transaction_date']==expected
    assert parse_receipt(rows('02/03/19','02/04/19'))['transaction_date'] is None
    assert parse_receipt(rows('02/30/19'))['transaction_date'] is None


def test_restaurant_welcome_heading_and_printed_timestamp():
    receipt = rows('Welcome to Chick-fil-A', 'Downtown', 'Springfield, IL', 'Guest Copy',
                   'Apr 7 2026 at 2:15:00 PM', 'Meal 6.00', 'Tea 1.00', 'Total 7.00')
    result = parse_receipt(receipt)
    assert result['merchant'] == 'Chick-fil-A'
    assert result['item'] == 'Purchase at Chick-fil-A'
    assert result['transaction_date'] == '2026-04-07'
    assert parse_receipt(receipt + rows('04/08/26'))['transaction_date'] is None
    assert parse_receipt(rows('Feb 30 2026 at 8:00 AM'))['transaction_date'] is None
    assert parse_receipt(rows('Welcome to Chick-fil-A Cafe', 'Town Market'))['merchant'] == 'Town Market'


def test_truncated_payment_slip_does_not_name_a_purchase_after_card_metadata():
    for header in ('Chip Read', 'Entry Method: Chip Read', 'Issuer', 'Mode: Issuer', 'Approval Code: 123'):
        slip = rows(header, 'Bill: Test Customer', 'Total: $15.45', 'Tip: ___', 'Total: ___')
        result = parse_receipt(slip)
        assert result['merchant'] is None and result['item'] == 'Receipt purchase'
        assert result['amount_minor'] is None
        assert parse_receipt(rows("Bill's Cafe") + slip)['merchant'] == "Bill's Cafe"


def test_partial_second_total_does_not_suggest_the_pre_tip_charge():
    result = parse_receipt(rows('LOCAL GRILL', 'Total: $15.45', '??? $4', 'Total: $19 45'))
    assert result['amount_minor'] is None
    assert result['line_items'] == []


def test_ambiguous_money_and_final_totals_stay_blank():
    assert parse_receipt(rows('TOTAL 1.000'))['amount_minor'] is None
    assert parse_receipt(rows('TOTAL 1.00','TOTAL 2.00'))['amount_minor'] is None
    assert parse_receipt(rows('TOTAL €1.00'))['amount_minor'] is None


def test_time_prefix_aggregate_seats_and_service_total():
    assert parse_receipt(rows('09:38PM TOTAL 11.91'))['amount_minor']==1191
    assert parse_receipt(rows('Total 20.62','Total 13.13','Total 33.75','Balance Due 33.75'))['amount_minor']==3375
    assert parse_receipt(rows('Total 20.62','Total 12.13','Balance Due 33.75'))['amount_minor'] is None
    assert parse_receipt(rows('TO-GO 13.78','Visa 13.78'))['amount_minor']==1378
    assert parse_receipt(rows('TO-GO 13.78'))['amount_minor'] is None


def test_trailing_discount_is_not_positive_merchandise():
    result=parse_receipt(rows('Pie 19.98','Birthday offer 5.00-','Subtotal 14.98','TOTAL 14.98'))
    assert result['line_items']==[{'description':'Pie','line_total_minor':1998}]


def test_receipt_share_and_printed_tip_are_distinguished():
    assert parse_receipt(rows('Total 77.49','Receipt Total 38.75'))['amount_minor']==3875
    assert parse_receipt(rows('Total 43.60','Voluntary 18% Tip 7.20','Total 50.80'))['amount_minor']==5080
    assert parse_receipt(rows('Total 43.60','Suggested Tip 7.20','Total 50.80'))['amount_minor'] is None
    assert parse_receipt(rows('Total 43.60','Tip 7.20','Total 60.80'))['amount_minor'] is None
    assert parse_receipt(rows('Offer (8.99)','Combo, Onion (0.75)','TOTAL 10.00'))['line_items']==[]


def test_wrapped_total_needs_layout_evidence():
    assert parse_receipt(rows('TOTAL','10.00'))['amount_minor'] is None
    wrapped=[{'text':'TOTAL','score':.99,'y':100,'height':20}, {'text':'10.00','score':.99,'y':120,'height':25}]
    assert parse_receipt(wrapped)['amount_minor']==1000
    wrapped[1]['y']=150
    assert parse_receipt(wrapped)['amount_minor'] is None


def test_settled_balance_and_additional_service_charge():
    assert parse_receipt(rows('Total 52.47','Payments 52.47','Amount Due 0.00'))['amount_minor']==5247
    assert parse_receipt(rows('Total 52.47','Amount Due 0.00'))['amount_minor'] is None
    assert parse_receipt(rows('Total 24.36','Service Charge 8.90','Total 33.26'))['amount_minor']==3326
    assert parse_receipt(rows('Total 55.51','Gratuity 9.01','Total 64.52','Balance Due 64.52'))['amount_minor']==6452
    assert parse_receipt(rows('12/20 14:29 TOTAL 47.09'))['amount_minor']==4709
    assert parse_receipt(rows('Cash 13.25','Payment 13.12','Change Due .13'))['amount_minor']==1312
    assert parse_receipt(rows('Payment 13.12'))['amount_minor'] is None
    assert parse_receipt(rows('Take-Out Total 7.27'))['amount_minor']==727


def test_currency_hints_and_unreliable_item_prices():
    assert parse_receipt(rows('Grand Total Rs. 617.00','TOTAL 617.00'))['amount_minor'] is None
    assert parse_receipt(rows('Edmonton AB T5P 4A9','TOTAL 26.15'))['amount_minor'] is None
    assert parse_receipt(rows('AM Dining Rm','TOTAL 26.96'))['amount_minor']==2696
    result=parse_receipt(rows('Wine 822.50','Pizza 827.00','Subtotal 49.50','Tax 2.97','Total 52.47'))
    assert result['line_items']==[] and result['amount_minor']==5247


def test_currency_glyph_in_explicit_total_label():
    assert parse_receipt(rows('Total: S93.58'))['amount_minor']==9358
    assert parse_receipt(rows('Soda S2.00'))['amount_minor'] is None


def test_unlabeled_later_amount_may_be_handwritten_final_total():
    result=parse_receipt(rows('Subtotal 131.00','Tax 12.71','Total 143.71','Thank you 153.71'))
    assert result['amount_minor'] is None
    assert parse_receipt(rows('Total 10.00','Cash 20.00','Change 10.00'))['amount_minor']==1000
    assert parse_receipt(rows('Total 10.00','Suggested tips','20% 2.00 12.00'))['amount_minor']==1000


def test_conflicting_item_amounts_do_not_become_a_small_tax_total():
    assert parse_receipt(rows('Meal 6.99','Meal 6.99','TOTL 2.43','CASH 30.58','CHNG 40.00'))['amount_minor'] is None
    assert parse_receipt(rows('Meal 10.00','Discount 9.00','TOTAL 1.00'))['amount_minor']==100
    assert parse_receipt(rows('Meal 10.00','Receipt Total 5.00'))['amount_minor']==500


def test_dollar_decimal_comma_and_generic_service_item():
    result=parse_receipt(rows('City, State ZIP','Sandwich $8.99','Fries $3,49','Drink $2.29','Subtotal $14.77','Tax $1,26','Total $16,03'))
    assert result['amount_minor']==1603
    assert len(result['line_items'])==3
    assert result['merchant'] is None
    result=parse_receipt(rows('Transaction:123456','Product/Service $24.99','Additional Item $15.99','Subtotal $40.98','Tax $3.48','Total $44.46'))
    assert result['amount_minor']==4446 and len(result['line_items'])==2
    assert result['merchant'] is None
    assert parse_receipt(rows('Total $1,234.56'))['amount_minor']==123456
    assert parse_receipt(rows('Total 16,03'))['amount_minor'] is None
    assert parse_receipt(rows('Total $16,03','Total $17.03'))['amount_minor'] is None


def test_receipt_policy_amount_is_not_a_second_charge():
    for text in ['FOR PURCHASES UNDER $20.00', 'FOR PUFCHASES UNDER $20.00']:
        assert parse_receipt(rows('LOCAL SHOP','TOTAL 17.80','NO SIGNATURE REQUIRED',text))['amount_minor']==1780
    assert parse_receipt(rows('LOCAL SHOP','TOTAL 17.80','Handwritten 20.00'))['amount_minor'] is None


def test_tax_inclusive_subtotal_requires_printed_arithmetic():
    valid=rows('LOCAL CAFE','Amount: $25.34','Tax Rate:(9.00%): $2.28','Sub-Total: $27.62','TIP GUIDE','15% = $3.80')
    assert parse_receipt(valid)['amount_minor']==2762
    assert parse_receipt(valid[:2]+valid[3:])['amount_minor'] is None
    assert parse_receipt(rows('Amount 25.34','Tax 2.28','Sub-Total 28.62'))['amount_minor'] is None
    assert parse_receipt(rows('Amount 25.34','Tax 2.28','Sub-Total 27.62','Tip ___'))['amount_minor'] is None
    assert parse_receipt(rows('Amount 25.34','Tax 2.28','Sub-Total 27.62','Service charge 2.00'))['amount_minor'] is None
    for index in [1,2,3]:
        low=[*valid];low[index]={**low[index],'score':.6}
        assert parse_receipt(low)['amount_minor'] is None


def test_readable_receipt_evidence_required():
    from pigpen.receipt_parser import has_receipt_text
    assert has_receipt_text(rows('LOCAL CAFE','123 MAIN ST','2026-11-22','TOTAL 7.95'))
    assert has_receipt_text(rows('Amount $21.80','Tip ___','Total ___'))
    assert not has_receipt_text([])
    assert not has_receipt_text(rows('A LETTER','TO A FRIEND','ABOUT THE WEATHER','HELLO WORLD'))
    assert not has_receipt_text([{'text':'TOTAL 7.95','score':.1}]*10)


def test_weaker_total_requires_two_trusted_independent_calculations():
    evidence=rows('Subtotal 7.50','Tax .45','TOTAL 7.95','Cash 10.00','Change 2.05')
    evidence[2]['score']=.89
    assert parse_receipt(evidence)['amount_minor']==795
    assert parse_receipt(evidence[:-1])['amount_minor'] is None
    for index,text in [(0,'Subtotal 8.50'),(4,'Change 2.00')]:
        changed=[dict(row) for row in evidence];changed[index]['text']=text
        assert parse_receipt(changed)['amount_minor'] is None
    for index in [0,1,2,3,4]:
        changed=[dict(row) for row in evidence];changed[index]['score']=.7
        assert parse_receipt(changed)['amount_minor'] is None


def test_grocery_balance_requires_matching_card_charge():
    rows_with_balance = rows('CORNER MARKET', 'Bread 5.00', 'Tax .50', '*** BALANCE 5.50')
    assert parse_receipt(rows_with_balance + rows('DEBIT 5.50'))['amount_minor'] == 550
    for tenders in [(), ('DEBIT 4.50',), ('DEBIT 5.50', 'CREDIT 3.00'), ('Gift card balance 5.50',)]:
        assert parse_receipt(rows_with_balance + rows(*tenders))['amount_minor'] is None


def test_target_header_logo_takes_precedence_over_department():
    lines = rows('GARAGE & HARDWARE', 'Brush 3.00', 'Tape 2.00', 'TOTAL 5.00')
    ordinary = parse_receipt(lines)
    assert ordinary['merchant'] == 'GARAGE & HARDWARE'
    lines[0]['header_logo'] = 'target_bullseye'
    scanned = parse_receipt(lines)
    expected = ordinary['evidence']['decisions']
    assert expected['merchant_source'] == 'header' and expected['merchant_row'] == 1
    expected.update(merchant_source='recognized_brand', merchant_row=None)
    assert scanned == {**ordinary, 'merchant': 'Target', 'item': 'Purchase at Target'}


def test_approved_card_sale_with_only_amount():
    from pigpen.receipt_parser import has_receipt_text
    slip = rows('LOCAL THRIFT', 'SALE', '01/23/26 12:34:00', 'VISA Chip',
                'AMOUNT $12.34', 'APPROVED', 'VISA DEBIT', 'CUSTOMER COPY')
    assert has_receipt_text(slip)
    result = parse_receipt(slip)
    assert result['merchant'] == 'LOCAL THRIFT'
    assert result['transaction_date'] == '2026-01-23'
    assert result['amount_minor'] == 1234
    assert result['line_items'] == []
    assert result['evidence']['total_lines'] == ['AMOUNT $12.34']
    assert parse_receipt(slip + rows('TOTAL $14.00'))['amount_minor'] == 1400


def test_bare_amount_requires_clear_card_sale_and_no_competing_fields():
    from pigpen.receipt_parser import has_receipt_text
    slip = rows('LOCAL SHOP', 'SALE', 'Mastercard', 'Amount: $12.34', 'Approved')
    assert parse_receipt(slip)['amount_minor'] == 1234
    for i in range(1, len(slip)):
        weak = [dict(line) for line in slip]
        weak[i]['score'] = .80
        assert not has_receipt_text(weak)
        assert parse_receipt(weak)['amount_minor'] is None
    for extra in ('Tip ____', 'Gratuity', 'Tax $1.20', 'AMOUNT $15.00', 'REFUND',
                  'VOID', 'DECLINED', 'PRE-AUTH', 'Balance $9.00', 'CAD'):
        assert parse_receipt(slip + rows(extra))['amount_minor'] is None


def test_recognized_receipt_headings_and_store_numbers():
    for header, expected in [
        (["ALTAR'O STATE"], "Altar'd State"),
        (["A L T A R ’ D  S T A T E"], "Altar'd State"),
        (['Alterd State'], "Altar'd State"),
        (['ALTAR’D', 'STATE'], "Altar'd State"),
        (['UNI', 'QLO'], 'Uniqlo'),
        (['UN1QL0 USA'], 'Uniqlo'),
        (['Chick-fil-A #01234'], 'Chick-fil-A'),
        (['CHICK FIL A'], 'Chick-fil-A'),
        (['GOODWILL STORE #12'], 'Goodwill'),
        (['G00DW1LL'], 'Goodwill'),
        (['SAVERS'], 'Unique'),
        (['Savers Thrift Store #123'], 'Unique'),
    ]:
        result = parse_receipt(rows(*header, 'Total 21.19'))
        assert result['merchant'] == expected, header
        assert result['item'] == f'Purchase at {expected}'
        assert result['amount_minor'] == 2119


def test_no_brand_replacement_from_items_or_similar_names():
    for heading in ['Life Savers', 'Savers Bank', 'Goodwill Cafe', 'Uniqlo Outlet Mall']:
        assert parse_receipt(rows(heading, 'Total 4.00'))['merchant'] == heading
    for item in ['Savers', 'Goodwill', 'Uniqlo']:
        assert parse_receipt(rows('LOCAL MARKET', item+' 4.00', 'Total 4.00'))['merchant'] == 'LOCAL MARKET'
        assert parse_receipt(rows('LOCAL MARKET', 'Qty Item Price', item, 'Total 4.00'))['merchant'] == 'LOCAL MARKET'


def test_chick_fil_a_logo_with_no_legible_brand_text():
    lines = rows('Mall Location', 'Total 5.50')
    lines[0]['header_logo'] = 'chick_fil_a'
    assert parse_receipt(lines)['merchant'] == 'Chick-fil-A'


def test_savings_are_neither_merchandise_nor_a_second_charge():
    receipt = rows('LOCAL SHOP', 'Puzzle 8.99T', 'You Saved 14.00 buying Pre-Owned!',
                   'L> Protection - 1 YR $0-$9.99 0.99T', 'Purchase Subtotal 9.98',
                   'Taxable Subtotal 8.99', 'Sales Tax : $0.54', 'TOTAL 10.52',
                   'Visa: *1234 10.52', 'You saved $14.00 today!')
    result = parse_receipt(receipt)
    assert result['amount_minor'] == 1052
    assert result['item'] == 'Purchase at LOCAL SHOP'
    assert result['description'] == 'Puzzle — $8.99\nProtection - 1 YR — $0.99'
    assert result['evidence']['total_lines'] == ['TOTAL 10.52']
    assert not any('after the printed total' in warning for warning in result['warnings'])
    assert parse_receipt(receipt + rows('$17.00'))['amount_minor'] is None
    assert parse_receipt(receipt + rows('You saved $2.00 today! 17.00'))['amount_minor'] is None


def test_unpriced_tiers_and_savings_with_displaced_prices_do_not_supply_items():
    result = parse_receipt(rows('LOCAL SHOP', 'You Saved 14.00 buying Pre-Owned! 0.99T',
                                'Protection $0-$9.99', 'TOTAL 10.52', '*** YOU SAVED: $14.00 ***'))
    assert result['line_items'] == []
    assert result['item'] == 'Purchase at LOCAL SHOP'
    assert result['amount_minor'] == 1052
    assert parse_receipt(rows('You saved $14.00 today!'))['amount_minor'] is None
    assert parse_receipt(rows('You Saved Me 8.00', 'TOTAL 8.00'))['item'] == 'You Saved Me'


def test_clipped_savings_footer_and_independent_extra_amount():
    receipt = rows('LOCAL SHOP', 'Puzzle 8.99T', 'TOTAL 9.53', 'ou saved $12.00 today!')
    assert parse_receipt(receipt)['amount_minor'] == 953
    assert parse_receipt(receipt + rows('13.00'))['amount_minor'] is None


def test_abbreviated_subtotals_and_service_totals_require_corroboration():
    receipt = rows('CAFE', 'Soup 8.00', 'Subtot 8.00', 'Tax 0.60', '*DRV THRU 8.60', 'Cash 8.60')
    result = parse_receipt(receipt)
    assert result['amount_minor'] == 860
    assert result['line_items'] == [{'description': 'Soup', 'line_total_minor': 800}]
    assert parse_receipt(rows('DRV THRU 8.60'))['amount_minor'] is None


def test_closed_check_payment_needs_matching_card_and_breakdown():
    lines = ['MARKET', 'Tea 5.00', 'Visa 5.45', 'Food 5.00', 'Tax .45', 'Payment 5.45', 'Check Closed']
    assert parse_receipt(rows(*lines))['amount_minor'] == 545
    for index, replacement in [(2,'Visa 4.55'), (3,'Food 4.00'), (4,'Tax .55'),
                               (5,'Payment 4.55'), (6,'Open Check')]:
        other = lines.copy()
        other[index] = replacement
        assert parse_receipt(rows(*other))['amount_minor'] is None
    for note in ['Tip ____', 'Additional Tip: 2.00', 'Total 5.45 EUR']:
        assert parse_receipt(rows(*lines, note))['amount_minor'] is None


def test_merged_malaysian_business_suffix_does_not_become_usd():
    for name in ['MARKET SDNBHD', "MARKET SDN'BHD", 'MARKET SDN. BHD.', 'MARKET SDN BHD']:
        result = parse_receipt(rows(name, 'Tea 4.20', 'Total Amount 4.20', 'Cash 4.20'))
        assert result['amount_minor'] is None
        assert any('currency' in w for w in result['warnings'])
        assert result['description'] == ''


def test_currency_and_amount_on_separate_rows_still_allow_non_dollar_review():
    from pigpen.receipt_parser import has_receipt_text
    lines = rows('Parking receipt', 'CASH', 'Fee 0.94 RM', 'GST RM', '0.06', 'AMT RM', '1.00')
    assert has_receipt_text(lines)
    assert parse_receipt(lines)['amount_minor'] is None
    assert not has_receipt_text(rows('Cash', 'Tea 1.20', 'Coffee 2.00', 'Thank you'))


def test_tax_and_total_due_on_one_row():
    result = parse_receipt(rows('Snack 11.88', 'Tax 1.19 Total Due: 13.07'))
    assert result['amount_minor'] == 1307
    assert parse_receipt(rows('Tax 1.19 Suggested Total Due: 13.07'))['amount_minor'] is None


def test_repeated_full_heading_and_priced_street_name():
    result = parse_receipt(rows('401', 'riverside', 'CoffeeCo', "&Cafe'", 'Riverside Coffee Co & Cafe',
                                '110 East Ave', '1 Oak Street Sandwich $7.25', 'Toasted', '1 Tea $2.00',
                                'Subtotal $9.25', 'Tax $0.55', 'Tip $1.20', 'Total $11.00'))
    assert result['merchant'] == 'Riverside Coffee Co & Cafe'
    assert result['item'] == 'Purchase at Riverside Coffee Co & Cafe'
    assert result['description'] == '1 Oak Street Sandwich — $7.25\n1 Tea — $2.00\nTip — $1.20'
    assert result['amount_minor'] == 1100
    trace = result['evidence']['decisions']
    assert trace['merchant_source'] == 'repeated_header' and trace['merchant_row'] == 5
    assert [r['reason'] for r in trace['rows']] == ['item', 'item', 'subtotal', 'tax', 'included_tip', 'total']
    assert [r['row'] for r in trace['rows']] == [7, 9, 10, 11, 12, 13]
    for entry in trace['rows']:
        if 'item_index' in entry:
            assert result['line_items'][entry['item_index']]['line_total_minor'] == entry['amount_minor']


def test_merchant_expansion_requires_independent_heading_evidence():
    for following in [('Oak Coffee Mug $4.50',), ('Oak Coffee Mug', 'Qty 1'), ('Oak Cafe', 'Tea 1.00'),
                      ('Oak Plaza', '14 First St'), ('Oakland Cafe', '14 First St'), ('Qty', 'Oak Cafe', '14 First St')]:
        assert parse_receipt(rows('OAK', *following, 'Total $4.50'))['merchant'] == 'OAK'
    lines = rows('OAK', 'Oak Bakery', '14 First St', 'Total $4.50')
    assert parse_receipt(lines)['merchant'] == 'Oak Bakery'
    lines[1]['score'] = .78
    assert parse_receipt(lines)['merchant'] == 'OAK'


def test_price_filters_record_decisions_without_private_labels():
    lines = rows('9 Main Street $2.50', '8 Elm Ave Suite 3 $2.00', '100 Park Road South $1.00',
                 'Server Taylor $3.00', 'Pie $4.00', '$1.25', '2 River Road Wraps $6.00',
                 'Total $6.00', 'Reference 123456789 $1.00')
    lines[4]['score'] = .67
    result = parse_receipt(lines)
    assert result['line_items'] == [{'description': '2 River Road Wraps', 'line_total_minor': 600}]
    trace = result['evidence']['decisions']
    assert [r['reason'] for r in trace['rows']] == [
        'address', 'address', 'address', 'header', 'low_score', 'missing_label', 'item', 'total', 'after_summary']
    assert trace['rows'][4] == {'row': 5, 'score': .67, 'reason': 'low_score', 'amount_minor': 400}
    assert not any(text in str(trace) for text in ['Taylor', '123456789', 'Main Street', 'Pie'])


def test_decisions_reflect_final_filters_and_have_a_size_limit():
    for heading, reason in [('EUR', 'currency'), ('MARKET', 'price_conflict')]:
        result = parse_receipt(rows(heading, 'Pie 25.00', 'Subtotal 5.00', 'Total 5.00'))
        decision = result['evidence']['decisions']['rows'][0]
        assert decision['reason'] == reason and 'item_index' not in decision
        if heading == 'EUR':
            assert 'amount_minor' not in decision
    result = parse_receipt(rows(*(['Tea 1.00'] * 160), 'Total 160.00'))
    trace = result['evidence']['decisions']
    assert trace['truncated'] and len(trace['rows']) == 150
    assert len(result['line_items']) == 160


def test_damaged_welcome_heading_requires_independent_brand_evidence():
    header = rows('Welteme to Chick-f-A', 'Total 4.25')
    assert parse_receipt(header)['merchant'] != 'Chick-fil-A'
    assert parse_receipt(header + rows('www.chick-fl-a.com/visit'))['merchant'] == 'Chick-fil-A'
    assert parse_receipt(rows('Other Cafe', 'Total 4.25', 'www.chick-fil-a.com'))['merchant'] == 'Other Cafe'


def test_rewards_earned_are_not_purchases():
    result = parse_receipt(rows(
        'CLUB STORE', "You earned $0.86 in Sam's Cash today.",
        'SOAP 3.00 T', 'TEA 2.00 O', 'TOTAL 5.00', 'YOU EARNED: $0.86'))
    assert result['description'] == 'SOAP — $3.00\nTEA — $2.00'
    assert len(result['line_items']) == 2
    assert result['amount_minor'] == 500
    assert parse_receipt(rows('You Earned It 8.00', 'TOTAL 8.00'))['item'] == 'You Earned It'


def test_loyalty_discount_uses_verified_net_price_once():
    for discount in ('-$0.20', '− $ 0.20', '$-0.20', '-0.20'):
        result = parse_receipt(rows('LOCAL MART', 'Frozen Drink $1.49', 'My Rewardz $0.00',
                                    f'LOY DRINK 1.29 {discount}', 'Sub. Total: $1.29',
                                    'Tax: $0.08', 'Total: $1.37', 'Discount Total: -$0.20'))
        assert result['amount_minor'] == 137
        assert result['item'] == 'Frozen Drink'
        assert result['description'] == 'Frozen Drink — $1.29'
        assert result['line_items'] == [{'description': 'Frozen Drink', 'line_total_minor': 129}]


def test_negative_adjustments_do_not_create_products_or_guess_net_prices():
    for adjustment in ('Special -$0.20', 'LOY DRINK 1.19 -$0.20', 'Special - $ 0.20'):
        result = parse_receipt(rows('LOCAL MART', 'Drink $1.49', adjustment, 'Chips $2.00',
                                    'Total $3.29'))
        assert result['description'] == 'Drink — $1.49\nChips — $2.00'
        assert result['amount_minor'] == 329


def test_blurred_register_total_and_return_deadline():
    lines = rows('LOCAL STORE', 'Soap 4.50N', 'Bag .05N', 'Tea 2.10N', '3 ITEMS',
                 'Survey ID', 'TUTAL 8.85', 'VISA 6.65', 'CHANGE .00',
                 'Return Pol1cy, thru 02/16/2027', 'DECEMBER 18, 2026 1:37 PM',
                 'Health Care Eligible Total 4.50')
    lines[6]['score'] = .86
    lines[6]['tokens'] = [{'text': '8.85', 'score': .94}]
    result = parse_receipt(lines)
    assert result['transaction_date'] == '2026-12-18'
    assert result['amount_minor'] == 665
    assert result['description'] == 'Soap — $4.50\nBag — $0.05\nTea — $2.10'
    assert result['evidence']['total_lines'] == ['TUTAL 8.85', 'VISA 6.65']
    for index, change in [(4, {'text': '4 ITEMS'}), (1, {'text': 'Soap 5.50N'}),
                          (6, {'score': .98}), (7, {'score': .7}), (8, {'text': 'Cash 2.20'}),
                          (8, {'text': 'VISA 2.20'}), (8, {'text': 'DECLINED'})]:
        variant = lines.copy()
        variant[index] = {**lines[index], **change}
        assert parse_receipt(variant)['amount_minor'] is None


def test_matching_misread_total_and_card():
    result = parse_receipt(rows('Soap 4.50N', 'TUTAL 4.50', 'Visa 4.50', 'Return by 02/01/2027'))
    assert result['amount_minor'] == 450
    assert result['description'] == 'Soap — $4.50'
    assert result['transaction_date'] is None
    assert parse_receipt(rows('TUTAL 4.50'))['amount_minor'] is None
