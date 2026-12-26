"""Recover directional camera blur in local OCR crops. Never change an attachment."""
import cv2
import numpy as np


def motion_vector(gray, pitch, *, local=False):
    """Find the shadow of a linear exposure in the real cepstrum of the print."""
    height, width = gray.shape
    if pitch < 12 or min(height, width) < pitch * 4:
        return None
    pixels = gray.astype(np.float32)
    ink = pixels - cv2.GaussianBlur(pixels, (0, 0), pitch * .15)
    window = np.outer(np.hanning(height), np.hanning(width))
    spectrum = np.fft.rfft2(ink * window)
    cepstrum = np.fft.irfft2(np.log(np.abs(spectrum) + 1e-5), s=gray.shape)
    horizontal = round(.4 * pitch)
    top = max(4, round(.22 * pitch))
    region = np.roll(cepstrum[top:round(.8 * pitch)], horizontal, axis=1)[:, :2*horizontal + 1]
    row, column = np.unravel_index(region.argmin(), region.shape)
    if region[row, column] > (-.021 if local else -.029):
        return None
    dy, dx = row + top, column - horizontal
    yy, xx = np.mgrid[dy-1:dy+2, dx-1:dx+2]
    weights = np.maximum(0, -cepstrum[yy, xx] - .016)
    if not local and np.count_nonzero(weights > .005) < 3:
        return None
    return float(np.average(xx, weights=weights)), float(np.average(yy, weights=weights))


def local_motion(gray, center, pitch):
    """Check shorter exposures independently on either side of a join.

    A short strip may lack a strong spectral peak. Accept a weaker estimate
    only when overlapping windows agree on both direction and length.
    """
    estimates = []
    for shift in (-1, 0, 1):
        top = max(0, round(center + (shift-2.35)*pitch))
        bottom = min(len(gray), round(center + (shift+2.35)*pitch))
        vector = motion_vector(gray[top:bottom], pitch, local=True)
        if vector:
            estimates.append(vector)
    for dx, dy in estimates:
        nearby = [(x,y) for x,y in estimates if abs(x-dx) < 1 and abs(y-dy) < 1.6]
        if len(nearby) >= 2:
            return tuple(float(n) for n in np.mean(nearby, axis=0))
    return None


def restore_print(gray, vector, noise=.015):
    """Regularized inversion keeps the weak frequencies bounded."""
    dx, dy = vector
    horizontal = np.fft.rfftfreq(gray.shape[1])[None, :]
    vertical = np.fft.fftfreq(gray.shape[0])[:, None]
    response = np.sinc(horizontal * dx + vertical * dy)
    inverse = (1 + noise) * response / (response**2 + noise)
    restored = np.fft.irfft2(np.fft.rfft2(gray) * inverse, s=gray.shape)
    return np.clip(restored, 0, 255).astype(np.uint8)


def motion_bands(pixels, cells):
    """Keep a local blur estimate within the portion of the sweep that produced it."""
    if not cells:
        return []
    height, width = pixels.shape[:2]
    pitch = float(np.median([cell[3] for cell in cells]))
    if not 12 <= pitch <= 60:
        return []
    left = max(0, round(min(cell[0] for cell in cells) - pitch))
    right = min(width, round(max(cell[1] for cell in cells) + pitch))
    start = max(0, round(min(c[2] for c in cells)))
    end = min(height, round(max(c[2] for c in cells))+1)
    if right <= left or (end-start) * (right-left) > 5_000_000:
        return []
    bands = []
    for center in range(start, end, round(pitch*3)):
        top = max(0, round(center - pitch*4))
        bottom = min(height, round(center + pitch*4))
        gray = cv2.cvtColor(pixels[top:bottom, left:right], cv2.COLOR_RGB2GRAY)
        vector = motion_vector(gray, pitch)
        if vector:
            top = max(0, round(center - pitch*8))
            bottom = min(height, round(center + pitch*8))
            gray = cv2.cvtColor(pixels[top:bottom, left:right], cv2.COLOR_RGB2GRAY)
            # Vary regularization for letters at the limits of legibility.
            # Retain bounded local alternatives, never a second panorama.
            dx, dy = vector
            bands.append((center, top, left, restore_print(gray, vector),
                          restore_print(gray, vector, .035), restore_print(gray, (dx*1.1, dy), .02)))
            if len(bands) == 8:
                break
    return bands
