"""Conservative paper framing using the existing OCR environment's OpenCV.

Never erase pixels inside a receipt or force curved paper into four corners.
An uncertain boundary keeps the original frame for OCR and content validation.
"""
import cv2
import numpy as np


class ReceiptBoundaryError(ValueError):
    pass


def _printed_region(gray):
    """Require a cluster of character-sized marks across several lines."""
    h, w = gray.shape
    radius = max(2, round(min(h, w) * .009))
    size = 2 * radius + 1
    paper = cv2.morphologyEx(gray, cv2.MORPH_CLOSE, np.ones((size, size), np.uint8))
    ink = ((cv2.subtract(paper, gray) > 20) & (paper > 58)).astype(np.uint8)
    _, _, stats, centers = cv2.connectedComponentsWithStats(ink)
    _, _, width, height, area = stats[1:].T
    letters = ((height >= 3) & (height <= h*.07) & (width < w*.12) &
               (area >= 4) & (area < width*height*.93) & (width < height*6))
    if letters.sum() < 30:
        return False
    cx, cy = centers[1:][letters].T
    # Count separate bands with repeated marks in the central part of the
    # photograph. A light object, single label or border is insufficient.
    middle = (cx > .2*w) & (cx < .8*w)
    bands = np.histogram(cy[middle], bins=16, range=(0, h))[0]
    return np.count_nonzero(bands >= 4) >= 5


def _uncertain_sheet(image, gray, hsv, reason):
    # Warm light or a shadow can break a sheet into patches. Look for a
    # contiguous, moderately light backdrop behind the print before allowing
    # the full frame through to the separate monetary-content check.
    h, w = gray.shape
    mask = ((gray > 54) & (hsv[:, :, 1] < 175)).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8))
    contours = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
    areas = sorted((cv2.contourArea(c) for c in contours), reverse=True)
    if (not areas or areas[0] < .32*w*h or (len(areas)>1 and areas[1] > .4*areas[0])
            or not _printed_region(gray)):
        raise ReceiptBoundaryError(reason)
    return image


def isolate_receipt(image):
    height, width = image.shape[:2]
    scale = min(1.0, 1000 / max(height, width))
    small = cv2.resize(image, (round(width * scale), round(height * scale)))
    hsv = cv2.cvtColor(small, cv2.COLOR_RGB2HSV)
    gray = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
    # A permissive paper mask includes shadowed/warm paper, not just the
    # brightest patch. Fill ink-sized gaps before looking at whole sheets.
    mask = ((gray > 65) & (hsv[:, :, 1] < 100)).astype(np.uint8) * 255
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    h, w = gray.shape
    contours = sorted(contours, key=cv2.contourArea, reverse=True)
    if not contours:
        return _uncertain_sheet(image, gray, hsv, 'No dominant paper region')
    area = cv2.contourArea(contours[0])
    x, y, cw, ch = cv2.boundingRect(contours[0])
    (_, _), (rw, rh), _ = cv2.minAreaRect(contours[0])
    rectangularity = area / max(rw * rh, 1)
    # A narrow slip may touch the top of the photo with a fragment of
    # another copy beside it. Require both long edges and a rectangular
    # sheet covering the center before relaxing the usual area threshold.
    centered_slip = (area >= .18 * w * h and rectangularity >= .9 and
                     ch >= max(.55 * h, 1.5 * cw) and x > 3 and x + cw < w - 3 and
                     cv2.pointPolygonTest(contours[0], (w / 2, h / 2), False) >= 0)
    if area < .25 * w * h and not centered_slip:
        return _uncertain_sheet(image, gray, hsv, 'No dominant paper region')
    competing_area = area * .45 if centered_slip else max(area * .45, w * h * .12)
    if any(cv2.contourArea(c) > competing_area for c in contours[1:]):
        raise ReceiptBoundaryError('Multiple paper regions')
    # Long restaurant slips can fill the frame vertically. Check that a
    # broad strip of the same sheet reaches both ends despite edge shadows.
    if .70 <= rectangularity < .80 and y == 0 and ch == h:
        sheet = np.zeros_like(mask)
        cv2.drawContours(sheet, contours[:1], -1, 255, cv2.FILLED)
        if np.count_nonzero(sheet[h // 20] & sheet[-1 - h // 20]) >= .55 * cw:
            return image
    if min(rw, rh) < min(w, h) * .18 or rectangularity < .80:
        return _uncertain_sheet(image, gray, hsv, 'Paper shape unclear')
    # A close crop or pale surface can merge with paper. Do not invent a
    # boundary or cut away a dark header/footer; let OCR validate the content.
    if not centered_slip and (x < 3 or y < 3 or x + cw > w - 3 or y + ch > h - 3):
        return image
    # Trim only the exterior bounding rectangle, with a generous margin.
    # No perspective warp or silhouette mask can delete ink within this frame.
    margin = max(8, round(min(w, h) * .025))
    left = max(0, int((x - margin) / scale))
    top = max(0, int((y - margin) / scale))
    right = min(width, int(np.ceil((x + cw + margin) / scale)))
    bottom = min(height, int(np.ceil((y + ch + margin) / scale)))
    if min(right - left, bottom - top) < 100:
        raise ReceiptBoundaryError('Receipt too small')
    # A very dark fold can end the contour before the paper ends. Look
    # for dark print on a lighter surface in the continuation of this
    # sheet, excluding neighboring slips outside its horizontal span.
    for end in (gray[:y, x:x+cw], gray[y+ch:, x:x+cw]):
        if end.shape[0] >= .1*h and _printed_region(end):
            return image
    return image[top:bottom, left:right].copy()
