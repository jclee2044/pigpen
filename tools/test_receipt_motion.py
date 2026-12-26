"""Synthetic local OCR checks. Run with the project's OCR interpreter."""
import unittest

import cv2
import numpy as np

from receipt_motion import local_motion, motion_bands, motion_vector, restore_print


class MotionTests(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(17)
        self.printed = rng.normal(200, 14, (210, 530)).astype(np.uint8)
        for y in range(20, 210, 23):
            cv2.putText(self.printed, 'CORN & BREAD 2.99', (12, y), cv2.FONT_HERSHEY_SIMPLEX, .56, 12, 2)
        # A continuous diagonal camera exposure with a little sensor noise.
        x = np.fft.rfftfreq(530)[None, :]
        y = np.fft.fftfreq(210)[:, None]
        exposure = np.fft.rfft2(self.printed) * np.sinc(-3.5*x + 8.5*y)
        self.blurred = np.fft.irfft2(exposure, s=self.printed.shape) + rng.normal(0, 2, self.printed.shape)

    def test_estimate_and_restore_a_diagonal_streak(self):
        vector = motion_vector(self.blurred, 23)
        np.testing.assert_allclose(vector, (-3.5, 8.5), atol=.45)
        restored = restore_print(self.blurred, vector)
        before = np.mean((self.blurred - self.printed)**2)
        after = np.mean((restored.astype(float) - self.printed)**2)
        self.assertLess(after, before)

    def test_clear_blank_and_small_print_do_not_trigger_restoration(self):
        self.assertIsNone(motion_vector(self.printed, 23))
        self.assertIsNone(motion_vector(np.full_like(self.printed, 255), 23))
        self.assertIsNone(motion_vector(self.blurred, 9))
        self.assertIsNone(motion_vector(self.blurred[:65], 23))

    def test_short_windows_must_agree_before_restoring_a_local_strip(self):
        np.testing.assert_allclose(local_motion(self.blurred, 105, 23), (-3.5, 8.5), atol=.6)
        self.assertIsNone(local_motion(np.full_like(self.printed, 225), 105, 23))
        self.assertIsNone(local_motion(self.blurred[:65], 32, 23))

    def test_alternate_readings_leave_the_source_intact(self):
        pixels = np.repeat(np.clip(self.blurred, 0, 255).astype(np.uint8)[:, :, None], 3, axis=2)
        original = pixels.copy()
        bands = motion_bands(pixels, [(0, 530, 105, 23)])
        self.assertEqual(len(bands), 1)
        np.testing.assert_array_equal(pixels, original)
        self.assertEqual(motion_bands(pixels, [(0, 530, 105, 9)]), [])


if __name__ == '__main__':
    unittest.main()
