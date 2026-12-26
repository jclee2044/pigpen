"""Run with PYTHONPATH=backend and the project Python interpreter."""
import unittest

from receipt_tip_fields import read_tip_form
from pigpen.receipt_parser import parse_receipt


def token(text, x, y):
    return dict(text=text, x=x, center_x=x+20, raw_y=y, width=40, height=18, slope=0, score=.97)


def slip(tip, final):
    return [token('Amount', 10, 20), token('20.00', 150, 20),
            token('Tip', 10, 50), token(tip, 148, 43),
            token('Total', 10, 80), token(final, 145, 74)]


def split_slip():
    return [token('Total:', 10, 20), token('$16.72', 220, 20),
            token('Tip:', 10, 50), token('$4', 125, 48),
            token('Total:', 10, 80), token('$ 20', 125, 77), token('72', 220, 75)]


class TipFieldTests(unittest.TestCase):
    def test_separate_handwritten_dollars_and_cents(self):
        tokens = [token('Amount:', 10, -30), token('$0.01', 220, -30)] + split_slip()
        result = parse_receipt(read_tip_form(tokens, lambda box: []))
        self.assertEqual(result['amount_minor'], 2072)
        self.assertEqual(result['line_items'], [{'description': 'Tip', 'line_total_minor': 400}])
        self.assertEqual(result['evidence']['total_lines'], ['Total: $16.72', 'total 20.72'])

    def test_separate_cents_on_both_rows(self):
        tokens = split_slip() + [token('25', 220, 50)]
        tokens[6]['text'] = '97'
        result = parse_receipt(read_tip_form(tokens, lambda box: []))
        self.assertEqual(result['amount_minor'], 2097)
        self.assertEqual(result['description'], 'Tip — $4.25')

    def test_upright_label_and_dollar_retry_require_confirmation(self):
        tokens = split_slip() + [token('o', 220, 50)]
        tokens[2].update(text=':di1', score=.55)
        tokens[5].update(text='20', score=.78)
        def retry(box):
            return [('Tip:', .98)] if box is tokens[2] else [('$20', .88)]
        result = parse_receipt(read_tip_form(tokens, retry))
        self.assertEqual(result['amount_minor'], 2072)
        self.assertEqual(result['description'], 'Tip — $4.00')
        for retry in (lambda box: [], lambda box: [('Tip:', .98)], lambda box: [('$20', .99)]):
            result = parse_receipt(read_tip_form(tokens, retry))
            self.assertIsNone(result['amount_minor'])
            self.assertEqual(result['line_items'], [])

    def test_conflicting_or_unreadable_boxes_require_review(self):
        for index, change in [(1, dict(score=.7)), (3, dict(text='')), (5, dict(text='21')),
                              (6, dict(score=.6)), (6, dict(text='71')), (6, dict(text='7')),
                              (6, dict(x=171, center_x=191))]:
            with self.subTest(index=index, change=change):
                tokens = split_slip()
                tokens[index].update(change)
                result = parse_receipt(read_tip_form(tokens, lambda box: []))
                self.assertIsNone(result['amount_minor'])
                self.assertEqual(result['line_items'], [])
        for fraction in ('35', '7', 'CAD'):
            tokens = split_slip() + [token(fraction, 220, 50)]
            self.assertIsNone(parse_receipt(read_tip_form(tokens, lambda box: []))['amount_minor'])

    def test_confirm_upright_reads_against_printed_charge(self):
        tokens = slip('05.48', '924.50')
        def upright(box):
            return [('4.50', .93)] if box is tokens[3] else [('924.50', .95), ('$24.50', .89)]
        result = parse_receipt(read_tip_form(tokens, upright))
        self.assertEqual(result['amount_minor'], 2450)
        self.assertEqual(result['description'], 'Tip — $4.50')

    def test_competing_upright_readings_stay_unresolved(self):
        tokens = slip('05.48', '924.50')
        def upright(box):
            return [('4.50', .94), ('1.50', .93)] if box is tokens[3] else [('24.50', .93), ('21.50', .94)]
        result = parse_receipt(read_tip_form(tokens, upright))
        self.assertIsNone(result['amount_minor'])
        self.assertEqual(result['line_items'], [])

    def test_whole_dollar_tip_on_a_completed_slip(self):
        result = parse_receipt(read_tip_form(slip('3', '23.00'), lambda box: []))
        self.assertEqual(result['amount_minor'], 2300)
        self.assertEqual(result['description'], 'Tip — $3.00')

    def test_handwritten_tip_reread_requires_matching_final(self):
        tokens = slip('$0s0', '$5.30')
        tokens[0]['text'] = 'Check Total'
        tokens[1]['text'] = '$4.50'
        tokens[3]['score'] = .56
        tokens[4]['text'] = 'TOTAL WITH TIP'
        tokens.extend([token('Suggested Tip', 10, 200), token('18% $0.81', 150, 230)])

        def reread(box):
            self.assertIs(box, tokens[3])
            return [('$0.80', .94)]

        result = parse_receipt(read_tip_form(tokens, lambda box: [], reread))
        self.assertEqual(result['amount_minor'], 530)
        self.assertEqual(result['line_items'], [{'description': 'Tip', 'line_total_minor': 80}])

        for final in ('$5.31', '$', '$5 30'):
            with self.subTest(final=final):
                tokens[5]['text'] = final
                result = parse_receipt(read_tip_form(tokens, lambda box: [], reread))
                self.assertIsNone(result['amount_minor'])
                self.assertEqual(result['line_items'], [])

    def test_blank_tipped_total_blocks_the_pre_tip_amount(self):
        result = parse_receipt([{'text': text, 'score': .99} for text in
                                ('Check Total $4.50', 'TOTAL WITH TIP $')])
        self.assertIsNone(result['amount_minor'])


if __name__ == '__main__':
    unittest.main()
