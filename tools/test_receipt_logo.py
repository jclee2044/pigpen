"""Run with the project OCR interpreter."""
import unittest
import cv2
import numpy as np

from receipt_logo import has_chick_fil_a, has_target_bullseye


def sheet():
    return np.full((820, 360, 3), 238, np.uint8)


def bullseye(image, center=(180, 75), *, axes=(54, 54), angle=0, ink=(55, 55, 55)):
    for ratio, color in ((1, ink), (2/3, (238, 238, 238)), (1/3, ink)):
        radii = tuple(round(r * ratio) for r in axes)
        cv2.ellipse(image, center, radii, angle, 0, 360, color, -1, cv2.LINE_AA)


class TargetLogoTests(unittest.TestCase):
    def test_black_red_and_tilted_faded_print(self):
        for axes, angle, ink in (((54, 54), 0, (55, 55, 55)),
                                 ((26, 26), 0, (210, 15, 23)),
                                 ((53, 38), 24, (135, 135, 135))):
            with self.subTest(axes=axes):
                image = sheet()
                bullseye(image, (82, 95), axes=axes, angle=angle, ink=ink)
                self.assertTrue(has_target_bullseye(image))

    def test_body_footer_tiny_header_mark_and_clipped_logo(self):
        for center, scale in (((180, 490), 60), ((180, 760), 35),
                              ((180, 60), 6), ((8, 30), 54)):
            with self.subTest(center=center):
                image = sheet()
                bullseye(image, center, axes=(scale, scale))
                self.assertFalse(has_target_bullseye(image))

    def test_similar_header_marks(self):
        for mark in ('ring', 'dot', 'off-center dot', 'hollow center', 'square finder', 'circled R'):
            with self.subTest(mark=mark):
                image = sheet()
                center = (180, 75)
                if mark == 'square finder':
                    for r, shade in ((53, 55), (33, 238), (17, 55)):
                        cv2.rectangle(image, (180-r, 75-r), (180+r, 75+r), (shade,)*3, -1)
                else:
                    cv2.circle(image, center, 48, (55,)*3, -1 if mark == 'dot' else 14)
                    if mark == 'off-center dot':
                        cv2.circle(image, (192, 71), 18, (55,)*3, -1)
                    elif mark == 'hollow center':
                        cv2.circle(image, center, 16, (55,)*3, 5)
                    elif mark == 'circled R':
                        cv2.putText(image, 'R', (162, 93), cv2.FONT_HERSHEY_SIMPLEX, 1.6, (55,)*3, 6)
                self.assertFalse(has_target_bullseye(image))



class ChickenLogoTests(unittest.TestCase):
    def test_crest_eye_beak_and_curved_letter_without_words(self):
        # Synthetic receipt stamp, with no text in the header.
        for angle, shade in ((0, 36), (8, 118), (-8, 80)):
            image = sheet()
            ink = (shade,)*3
            for x, y, w, h, tilt in [(87,60,7,10,-45), (102,46,9,15,-23),
                                      (128,40,11,19,13), (159,52,15,24,48)]:
                cv2.ellipse(image, (x,y), (w,h), tilt, 0, 360, ink, -1)
            cv2.ellipse(image, (103,130), (35,63), 19, 155, 345, ink, 9)
            cv2.ellipse(image, (122,94), (4,7), 30, 0, 360, ink, -1)
            cv2.fillConvexPoly(image, np.array([[146,91],[163,103],[144,112]]), ink)
            cv2.line(image, (101,110), (92,130), ink, 9)
            image = cv2.warpAffine(image, cv2.getRotationMatrix2D((120,75), angle, 1),
                                   (360,820), borderValue=(238,)*3)
            self.assertTrue(has_chick_fil_a(image))
            self.assertFalse(has_chick_fil_a(np.roll(image, 400, axis=0)))

    def test_ordinary_heading_and_round_symbols_are_not_logos(self):
        for text in ('SAVERS', 'Goodwill', 'CHICKEN', 'CAFE', '8888888'):
            image = sheet()
            cv2.putText(image, text, (12,90), cv2.FONT_HERSHEY_SCRIPT_COMPLEX, 1.7, (30,)*3, 3)
            bullseye(image, (180,190))
            self.assertFalse(has_chick_fil_a(image))
        self.assertFalse(has_chick_fil_a(sheet()))


if __name__ == '__main__':
    unittest.main()
