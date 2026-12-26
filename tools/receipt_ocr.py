"""Isolated OCR subprocess. Local verified models only; JSON on stdout."""
import json, sys
from pathlib import Path
from hashlib import sha256
import socket
# Inference is intentionally network-independent, including lazy dependency calls.
def no_network(*args, **kwargs):
    raise RuntimeError('Network disabled in receipt OCR')
socket.socket.connect = no_network
socket.create_connection = no_network
from PIL import Image, ImageOps
from receipt_image import isolate_receipt, ReceiptBoundaryError
from receipt_logo import has_chick_fil_a, has_target_bullseye
from receipt_motion import local_motion, motion_bands, restore_print
import cv2
import numpy as np
import onnxruntime
onnxruntime.disable_telemetry_events()
from rapidocr import RapidOCR
root=Path(__file__).resolve().parents[1]
models=root/'backend/.ocr-models'
manifest=json.loads((root/'tools/receipt-models.json').read_text())
for name, digest in manifest.items():
    assert sha256((models/name).read_bytes()).hexdigest()==digest,'OCR model checksum mismatch'
engine=RapidOCR(params={'Global.log_level':'critical',
 'Det.model_path':str(models/'PP-OCRv6_det_small.onnx'),
 'Cls.model_path':str(models/'ch_ppocr_mobile_v2.0_cls_mobile.onnx'),
 'Rec.model_path':str(models/'PP-OCRv6_rec_small.onnx'),
 'EngineConfig.onnxruntime.intra_op_num_threads':2,'EngineConfig.onnxruntime.inter_op_num_threads':1})
with Image.open(sys.argv[1]) as source:
    image=ImageOps.exif_transpose(source).convert('RGB')
    tall = image.height > 2.5 * image.width and image.height > 2000
    image.thumbnail((1280, 12000) if tall else (2000, 3000))
    try:
        pixels=isolate_receipt(np.asarray(image))
    except ReceiptBoundaryError:
        print(json.dumps({'error':'receipt_boundary'}))
        sys.exit(0)

sys.path.insert(0,str(root/'backend'))
from receipt_tip_fields import read_tip_form
from pigpen.receipt_grocery import read_grocery_prices, recover_grocery_items
from pigpen.receipt_item_table import group_purchase_rows, read_item_table, recover_item_price, recover_purchase_section
from pigpen.receipt_parser import has_receipt_text
from pigpen.receipt_layout import choose_reading
tokens=[]
def detections(result, left, top, xscale=1, yscale=1):
    if result.txts:
        for box, text, score in zip(result.boxes, result.txts, result.scores):
            box = box.astype(float)
            box[:,0] = left + box[:,0] / xscale
            box[:,1] = top + box[:,1] / yscale
            yield {'x':float(box[:,0].min()), 'center_x':float(box[:,0].mean()),
                   'raw_y':float(box[:,1].mean()), 'width':float(np.ptp(box[:,0])),
                   'height':float((np.linalg.norm(box[3]-box[0])+np.linalg.norm(box[2]-box[1]))/2),
                   'slope':float((box[1,1]-box[0,1])/max(box[1,0]-box[0,0],1)),
                   'text':str(text),'score':float(score)}


def read_band(start, end, padding):
    top = max(0, start - padding)
    result = engine(pixels[top:end+padding, :, ::-1])
    tokens.extend(t for t in detections(result, 0, top) if start <= t['raw_y'] < end)


height, width = pixels.shape[:2]
if tall and height > 2000:
    # Overlap keeps words intact at band edges. Assign detections to disjoint
    # intervals in the original coordinate space so each row is parsed once.
    start = 0
    while height - start > 1700:
        target = start + 1400
        region = pixels[target-50:target+51, width//10:width-width//10]
        gray = region.mean(axis=2)
        contrast = np.abs(np.diff(gray, axis=0)).mean(axis=1)
        end = target - 49 + int(np.argmin(np.convolve(contrast, [.25, .5, .25], 'valid')))
        read_band(start, end, 100)
        start = end
    read_band(start, height, 100)
else:
    read_band(0, height, 0)


def refine_small_print(pixels, tokens):
    """Reread small thermal print at higher contrast, keeping original coordinates."""
    if not tokens or max(pixels.shape[:2]) > 1650:
        return tokens
    typical = float(np.median([t['height'] for t in tokens]))
    if typical > 19 or len(tokens) > 180:
        return tokens
    scale = min(2.5, 1800/max(pixels.shape[:2]), 32/max(typical, 1))
    gray = cv2.cvtColor(pixels, cv2.COLOR_RGB2GRAY)
    background = cv2.GaussianBlur(gray, (0, 0), max(3, typical*.55))
    flat = cv2.divide(gray, np.maximum(background, 45), scale=225)
    larger = cv2.resize(flat, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    result = engine(cv2.cvtColor(larger, cv2.COLOR_GRAY2BGR), use_cls=False)
    alternate = list(detections(result, 0, 0, scale, scale))
    return choose_reading(tokens, alternate)


tokens = refine_small_print(pixels, tokens)


def read_upright(token):
    # The orientation classifier can turn an isolated handwritten number
    # upside down even when the printed field label is upright.
    x, y = round(token['x']), round(token['raw_y'] - token['height'] / 2)
    w, h = round(token['width']), round(token['height'])
    readings = []
    for dx, dy in ((0, 0), (max(1, round(h*.07)), max(1, round(h*.04)))):
        crop = pixels[max(0,y-dy):max(0,y+h+dy), max(0,x-dx):max(0,x+w+dx)]
        if crop.size:
            reading = engine(crop[:,:,::-1], use_det=False, use_cls=False)
            if reading.txts:
                readings.append((reading.txts[0], float(reading.scores[0])))
    return readings


def read_handwritten_tip(token):
    # Keep the full amount width. Trim below the writing and stretch the
    # glyphs so the preprinted rule is less likely to swallow the decimal.
    x, y, w, h = (token[key] for key in ('x', 'raw_y', 'width', 'height'))
    crop = pixels[max(0, round(y - .6*h)):round(y + .48*h),
                  max(0, round(x)):round(x + w + .06*h), ::-1]
    if not crop.size:
        return []
    gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    background = cv2.GaussianBlur(gray, (0, 0), max(3, h*.2))
    flat = cv2.divide(gray, np.maximum(background, 45), scale=220)
    variants = (crop, cv2.cvtColor(flat, cv2.COLOR_GRAY2BGR))
    cells = [cv2.resize(image, None, fx=1.8, fy=1.3, interpolation=cv2.INTER_CUBIC)
             for image in variants]
    return [(r['text'], r['score']) for r in recognize_cells(cells)]


def read_purchase_band(top, bottom):
    top, bottom = max(0, round(top)), min(height, round(bottom))
    if not 0 < bottom - top <= 1700:
        return []
    result = engine(pixels[top:bottom, :, ::-1], use_cls=False)
    return group_purchase_rows(detections(result, 0, top))


def read_table_region(left, right, top, bottom, line_height):
    # Thermal type can be too narrow for the first pass. Widen the glyphs
    # and level the paper shadows, keeping detections in original coordinates.
    left, right = max(0,round(left)), min(width,round(right))
    top, bottom = max(0,round(top)), min(height,round(bottom+line_height*.6))
    # For thumbnail-sized type, enlarge both axes and retain context around
    # the band boundaries. All returned positions stay in source coordinates.
    small = line_height < 20
    step = max(96,round(line_height * (12 if small else 9)))
    padding = round(line_height * (2 if small else .8))
    if right<=left or bottom<=top or (bottom-top)/step>12:
        return []
    xscale, yscale = (2.7, 2) if small else (1.8, 1)
    found = []
    for start in range(top,bottom,step):
        y0 = max(0 if small else top,start-padding)
        y1 = min(height if small else bottom,start+step+padding)
        gray = cv2.cvtColor(pixels[y0:y1,left:right], cv2.COLOR_RGB2GRAY)
        sigma = max(1,line_height * (.45 if small else .27))
        flat = cv2.divide(gray,cv2.GaussianBlur(gray,(0,0),sigma),scale=215)
        wide = cv2.resize(flat,None,fx=xscale,fy=yscale,interpolation=cv2.INTER_CUBIC)
        result = engine(cv2.cvtColor(wide,cv2.COLOR_GRAY2BGR),use_cls=False)
        found.extend(t for t in detections(result,left,y0,xscale,yscale)
                     if start<=t['raw_y']<min(bottom,start+step))
    return found


def recognize_cells(crops):
    from rapidocr.ch_ppocr_rec import TextRecInput
    if not crops:
        return []
    result = engine.text_rec(TextRecInput(img=crops))
    return [{'text':text,'score':float(score)} for text,score in zip(result.txts,result.scores)]


def read_total_cell(box, gap):
    x,y,h = box['center_x'],box['raw_y'],box['height']
    left,right = max(0,round(x-gap*.71)),min(width,round(x+gap*.71))
    crops = []
    for offset in (-.15,0,.15):
        for half in (.36,.47):
            top, bottom = max(0,round(y+(offset-half)*h)),min(height,round(y+(offset+half)*h))
            if top>=bottom or left>=right:
                continue
            for stretch in (1.,1.7):
                cell = cv2.resize(pixels[top:bottom,left:right,::-1],None,fx=stretch*1.5,fy=1.5,interpolation=cv2.INTER_CUBIC)
                crops.append(cv2.copyMakeBorder(cell,4,4,4,4,cv2.BORDER_REPLICATE))
    return recognize_cells(crops)


def read_small_word(box):
    # Re-read a tiny description independently of its neighboring price rows.
    # These alternatives can only confirm a spelling already printed elsewhere.
    h = box['height']
    x, y = box['x'], box['raw_y']
    crops = []
    for pad, half, offset, stretch in ((0,.48,-.12,1.), (0,.58,0,1.5), (.12,.38,0,1.)):
        left, right = max(0,round(x-pad*h)), min(width,round(x+box['width']+pad*h))
        top, bottom = max(0,round(y+(offset-half)*h)), min(height,round(y+(offset+half)*h))
        if left < right and top < bottom:
            cell = cv2.resize(pixels[top:bottom,left:right,::-1],None,fx=3*stretch,fy=3,interpolation=cv2.INTER_CUBIC)
            crops.append(cv2.copyMakeBorder(cell,4,4,4,4,cv2.BORDER_REPLICATE))
    return recognize_cells(crops)


def read_grocery_cells(cells):
    """Read upright cells at several offsets, with and without vertical sharpening."""
    results = [[] for _ in cells]
    bands = motion_bands(pixels, cells)
    crops, owners = [], []
    natural, labels = [], []

    def add_variants(source, variants, batch=None):
        images, indices = batch or (crops, owners)
        for offset, half, stretch in variants:
            start = max(0, round(center+(offset-half)*step)-top)
            end = round(center+(offset+half)*step)-top
            cell = source[start:end]
            if not cell.size:
                continue
            enlarged = cv2.resize(cell, None, fx=scale*stretch, fy=scale, interpolation=cv2.INTER_CUBIC)
            images.append(cv2.copyMakeBorder(enlarged, 4,4,4,4, cv2.BORDER_REPLICATE))
            indices.append(index)

    variants = [(0,.52,1.35),(-.11,.55,1.1),(.1,.58,1.5),(0,.65,1.85)]
    for index, (x1, x2, center, step) in enumerate(cells):
        left, right = max(0, round(x1)), min(width, round(x2))
        top, bottom = max(0, round(center-2*step)), min(height, round(center+2*step))
        if left >= right or top >= bottom or right-left > 30*step:
            continue
        region = pixels[top:bottom, left:right, ::-1]
        gray = cv2.cvtColor(region, cv2.COLOR_BGR2GRAY)
        sharp = cv2.addWeighted(gray, 2.7, cv2.GaussianBlur(gray, (1,0), step*.16), -1.7, 0)
        scale = 32 / step
        add_variants(region, variants)
        add_variants(cv2.cvtColor(sharp, cv2.COLOR_GRAY2BGR), variants)
        if bands:
            middle, y0, x0, restored, soft, wide = min(bands, key=lambda band: abs(band[0]-center))
            label = right-left > 5*step
            if label and abs(middle-center) <= 7*step:
                x1, x2 = max(x0, round(x1-.2*step)), min(x0+restored.shape[1], round(x2+.18*step))
                add_variants(pixels[top:bottom, x1:x2, ::-1], [(-.06,.55,1.45)])
            if abs(middle-center) <= 5*step and top >= y0 and bottom <= y0+len(restored):
                clean = restored[top-y0:bottom-y0, left-x0:right-x0]
                extra = [(.05,.52,1.15),(.05,.57,1.4),(-.05,.58,1.65)] if label else []
                add_variants(cv2.cvtColor(clean, cv2.COLOR_GRAY2BGR), variants + extra)
                if label:
                    # A separate batch keeps the recognizer's aspect-ratio
                    # padding for natural-width labels independent of prices.
                    patch = restored[top-y0:bottom-y0, x1-x0:x2-x0]
                    add_variants(cv2.cvtColor(patch, cv2.COLOR_GRAY2BGR),
                                 [(0,.52,1.01),(.03,.54,1.03),(.07,.53,.92)], (natural, labels))
                    for source in (soft, wide):
                        patch = source[top-y0:bottom-y0, x1-x0:x2-x0]
                        add_variants(cv2.cvtColor(patch, cv2.COLOR_GRAY2BGR), [(.03,.54,1.03),(.05,.52,1.7)])
    for batch, indices in ((crops, owners), (natural, labels)):
        for owner, reading in zip(indices, recognize_cells(batch)):
            if batch is natural:
                reading['restored'] = True
            results[owner].append(reading)
    return results


def retry_grocery_cells(cells):
    """Read small, locally streaked sections that span different exposures."""
    results = [[] for _ in cells]
    crops, owners = [], []
    prefixes, prefix_owners = [], []
    pitch = float(np.median([cell[3] for cell in cells]))
    if not 12 <= pitch <= 60:
        return results
    left = max(0, round(min(c[0] for c in cells) - pitch))
    right = min(width, round(max(c[1] for c in cells) + pitch))
    if right <= left:
        return results
    gray = cv2.cvtColor(pixels[:,left:right], cv2.COLOR_RGB2GRAY)
    for i, (x1, x2, center, step) in enumerate(cells):
        if x2 <= x1 or x2-x1 > 30*step or not 0 <= center < height:
            continue
        top = max(0, round(center-4*step))
        bottom = min(height, round(center+4*step))
        region = gray[top:bottom]
        vector = local_motion(gray, center, step)
        sources = [region]
        if vector:
            sources.append(restore_print(region, vector))
        if x2-x1 > 6*step:
            # Read the leading words in isolation to disambiguate short
            # brand abbreviations. They can only confirm a full line.
            details = [region]
            if vector:
                details.append(restore_print(region, (vector[0]*1.25, vector[1])))
            for source in details:
                for offset, half, stretch in ((0,.5,1.3),(.1,.51,1.25),(.08,.47,1.45),(.1,.55,1.1)):
                    crop = source[max(0,round(center-top+(offset-half)*step)):round(center-top+(offset+half)*step),
                                  max(0,round(x1-left)):round(x1-left+5.25*step)]
                    if not crop.size:
                        continue
                    scaled = cv2.resize(crop,None,fx=stretch*32/step,fy=32/step,interpolation=cv2.INTER_CUBIC)
                    prefixes.append(cv2.copyMakeBorder(cv2.cvtColor(scaled, cv2.COLOR_GRAY2BGR),
                                                      4,4,4,4,cv2.BORDER_REPLICATE))
                    prefix_owners.append(i)
        for source in sources:
            variants = [(0,.5,1.3,0),(-.07,.52,1.6,.15),(0,.55,1.05,.1),(-.12,.53,1.1,.15),(.04,.53,1.6,.08)]
            for offset, half, stretch, pad in variants:
                crop = source[max(0,round(center-top+(offset-half)*step)):round(center-top+(offset+half)*step),
                              max(0,round(x1-left-pad*step)):round(x2-left+pad*step)]
                if not crop.size:
                    continue
                scaled = cv2.resize(crop, None, fx=stretch*32/step, fy=32/step, interpolation=cv2.INTER_CUBIC)
                crops.append(cv2.copyMakeBorder(cv2.cvtColor(scaled, cv2.COLOR_GRAY2BGR),
                                               4,4,4,4,cv2.BORDER_REPLICATE))
                owners.append((i,source is not region))
    for (index, restored), reading in zip(owners, recognize_cells(crops)):
        results[index].append({**reading,'restored':restored})
    for index, reading in zip(prefix_owners, recognize_cells(prefixes)):
        results[index].append({**reading,'prefix':True})
    return results


lines=read_tip_form(tokens, read_upright, read_handwritten_tip)
lines=recover_item_price(lines, read_total_cell)
lines=recover_purchase_section(lines, read_purchase_band)
lines=read_item_table(lines, read_table_region, read_total_cell, read_small_word)
lines=read_grocery_prices(lines, read_total_cell)
lines=recover_grocery_items(lines, read_grocery_cells, retry_grocery_cells)
if has_receipt_text(lines):
    if has_target_bullseye(pixels):
        lines[0]['header_logo'] = 'target_bullseye'
    elif has_chick_fil_a(pixels):
        lines[0]['header_logo'] = 'chick_fil_a'
    print(json.dumps(lines))
else:
    print(json.dumps({'error':'receipt_text'}))
