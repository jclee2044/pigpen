"""Recognize printed merchant logos in the header of a framed receipt."""
import cv2
import numpy as np


def has_target_bullseye(pixels):
    height, width = pixels.shape[:2]
    header = pixels[:min(round(height * .35), round(width * .85))]
    if min(header.shape[:2]) < 20:
        return False
    gray = cv2.cvtColor(header, cv2.COLOR_RGB2GRAY)
    if width > 600:
        gray = cv2.resize(gray, (600, max(1, round(len(gray) * 600 / width))),
                          interpolation=cv2.INTER_AREA)
    gray = cv2.GaussianBlur(gray, (3, 3), 0)
    _, ink = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)
    contours, tree = cv2.findContours(ink, cv2.RETR_TREE, cv2.CHAIN_APPROX_NONE)
    angles = np.arange(32) * (2 * np.pi / 32)
    radii = np.array([0, .23, .44, .57, .76, .88, 1.12])[:, None]
    for index, contour in enumerate(contours):
        # The outer ring must enclose a gap in the ink.
        if tree[0, index, 2] < 0 or len(contour) < 5:
            continue
        _, _, w, h = cv2.boundingRect(contour)
        if not max(18, gray.shape[1] * .09) <= max(w, h) <= gray.shape[1] * .62:
            continue
        (cx, cy), (minor, major), angle = cv2.fitEllipse(contour)
        if minor < .62 * major or minor <= 0:
            continue
        # Sample concentric ellipses to allow for a tilted camera. On each
        # ray, the gap and surrounding paper must both be lighter than the
        # solid center and outer ring. This rejects lettering and QR squares.
        dx = minor / 2 * np.cos(angles)
        dy = major / 2 * np.sin(angles)
        rotation = np.deg2rad(angle)
        x = np.rint(cx + radii * (dx * np.cos(rotation) - dy * np.sin(rotation))).astype(int)
        y = np.rint(cy + radii * (dx * np.sin(rotation) + dy * np.cos(rotation))).astype(int)
        if x.min() < 0 or x.max() >= gray.shape[1] or y.min() < 0 or y.max() >= len(gray):
            continue
        center, dot, gap_in, gap_out, ring_in, ring_out, outside = gray[y, x].astype(int)
        paper = np.minimum.reduce((gap_in, gap_out, outside))
        print_ink = np.maximum.reduce((center, dot, ring_in, ring_out))
        if np.mean(paper - print_ink >= 28) >= .90:
            return True
    return False


def _chicken_head(round_badge):
    # Approximate the four comb lobes, hooked C, eye and beak with geometric
    # primitives. The circular app mark reverses the comb and outer arc.
    mark = np.zeros((110, 120), np.uint8)
    if round_badge:
        cv2.circle(mark, (60, 59), 58, 255, -1)
    for x, y, a, b, angle in ((26, 40, 7, 10, -45), (42, 25, 9, 16, -22),
                               (68, 20, 11, 19, 12), (99, 33, 15, 24, 48)):
        cv2.ellipse(mark, (x, y), (a, b), angle, 0, 360, 0 if round_badge else 255, -1)
    arc = np.array([[6, 110], [12, 91], [23, 72], [36, 58], [52, 50],
                    [65, 51], [74, 59], [77, 72], [74, 91], [66, 106]])
    cv2.polylines(mark, [arc], False, 0 if round_badge else 255, 9)
    cv2.ellipse(mark, (62, 74), (4, 7), 30, 0, 360, 0 if round_badge else 255, -1)
    cv2.fillConvexPoly(mark, np.array([[86, 71], [104, 83], [83, 93]]), 0 if round_badge else 255)
    cv2.line(mark, (41, 90), (33, 110), 0 if round_badge else 255, 10)
    return cv2.resize(mark, (48, 44), interpolation=cv2.INTER_AREA)


def has_chick_fil_a(pixels):
    height, width = pixels.shape[:2]
    header = pixels[:min(round(height*.35), round(width*.85))]
    if min(header.shape[:2]) < 28:
        return False
    gray = cv2.cvtColor(header, cv2.COLOR_RGB2GRAY)
    if width > 320:
        gray = cv2.resize(gray, (320, max(1, round(len(gray)*320/width))), interpolation=cv2.INTER_AREA)
    # Correlation is independent of ink colour and paper brightness. Limit
    # the scale search to plausible header sizes and reject faint noise.
    for badge in (False, True):
        template = _chicken_head(badge)
        for angle in (0, -10, 10):
            rotation = cv2.getRotationMatrix2D((24, 22), angle, 1)
            rotated = cv2.warpAffine(template, rotation, (48, 44))
            for size in np.geomspace(max(23, gray.shape[1]*.09), gray.shape[1]*.55, 17):
                w, h = round(size), round(size*44/48)
                if h > len(gray) or w > gray.shape[1]:
                    continue
                pattern = cv2.resize(rotated, (w, h), interpolation=cv2.INTER_AREA)
                scores = cv2.matchTemplate(gray, pattern, cv2.TM_CCOEFF_NORMED)
                score, _, (x, y), _ = cv2.minMaxLoc(scores)
                if score < -.56 and gray[y:y+h, x:x+w].std() > 14:
                    return True
    return False
