"""Compact scanned photos after recognition. Manual attachments never enter this queue."""
from hashlib import sha256
from io import BytesIO
from math import sqrt
from pathlib import Path

from PIL import Image, ImageOps
from sqlalchemy import select, update

from . import schema as s
from .attachments import attachment_path, image_metadata, store_image
from .errors import DomainError
from .image_lock import image_lock
from .receipts import expired
from .records import now
from .service import Service


def compact_photo(data):
    """Store continuous tones for faint printing and handwriting at full size when possible."""
    def encode(image, quality):
        output = BytesIO()
        image.save(output, 'WEBP', quality=quality, method=5)
        return output.getvalue()

    with Image.open(BytesIO(data)) as image:
        # Don't flatten multi-frame uploads or attempt WebP beyond its dimension limit.
        if getattr(image, 'is_animated', False) or max(image.size) > 16383:
            return None
        ImageOps.exif_transpose(image, in_place=True)
        # OCR has already read the original color upload. Keep transparency
        # and avoid a binary threshold that could erase pencil or faded ink.
        gray = image.convert('RGBA').convert('LA') if image.has_transparency_data else image.convert('L')
        result = encode(gray, 52)
        target = len(data) // 4
        if len(result) > target:
            result = min(result, encode(gray, 40), key=len)
        if len(result) > target:
            # Keep narrow panoramas and small print legible even when the target
            # is unattainable for a tiny or already highly compressed upload.
            scale = max(.80, 850 / min(image.size), sqrt(target / len(result)) * .96)
            if scale < 1:
                size = tuple(round(side * scale) for side in image.size)
                smaller = gray.resize(size, Image.Resampling.LANCZOS)
                result = min(result, encode(smaller, 52), key=len)
        # Already compressed camera JPEGs sometimes need another pass.
        # Avoid aggressive quantization on small images with very few pixels per glyph.
        if min(gray.size) >= 500:
            for quality in (28, 20):
                if len(result) <= target:
                    break
                result = min(result, encode(gray, quality), key=len)
        if len(result) >= len(data):
            return None
        return result


def remove_unused(settings, keys, protected):
    """Caller holds the image lock, after committing the reference changes."""
    for key in keys - protected:
        try:
            path = attachment_path(settings, {'storage_key': key})
        except DomainError:
            continue  # Already removed, unavailable or unsafe.
        path.unlink(missing_ok=True)


def active_keys(c):
    return set(c.execute(select(s.receipt_scans.c.storage_key).where(
        s.receipt_scans.c.expired_at.is_(None)).union(
        select(s.attachments.c.storage_key).where(s.attachments.c.expired_at.is_(None))
    )).scalars())


COMPACTABLE = ('ready', 'confirmed', 'canceled')


def compact_next(db, skipped):
    """Do one idle job. Retry transient failures on the next maintenance pass."""
    scans = s.receipt_scans
    eligible = (scans.c.source_key.is_(None) & scans.c.expired_at.is_(None)
                & scans.c.status.in_(COMPACTABLE)
                & (scans.c.keep_indefinitely | (scans.c.expires_at > now())))
    with db.transaction() as c:
        query = select(scans).where(eligible).order_by(scans.c.created_at).limit(1)
        if skipped:
            query = query.where(scans.c.id.not_in(skipped))
        row = c.execute(query).mappings().first()
    if not row:
        return False

    # A bad object must not block the rest of the queue. No image lock or
    # database transaction during encoding. Recheck everything before switching.
    skipped.add(row['id'])
    _compact(db, row)
    skipped.discard(row['id'])
    return True


def _compact(db, row):
    scans = s.receipt_scans
    key = row['storage_key']
    path = attachment_path(db.settings, row)
    data = path.read_bytes()
    if (len(data) != row['byte_size'] or key.split('.')[0] != row['checksum']
            or sha256(data).hexdigest() != row['checksum']):
        raise DomainError('storage', 'Receipt image failed its integrity check.', 503)
    result = compact_photo(data)
    fields = {}
    if result:
        filename = Path(row['filename']).stem[:195] + '.webp'
        fields = image_metadata(result, 'image/webp', filename)

    with image_lock(db.settings):
        with db.transaction(write=True) as c:
            current = c.execute(select(scans).where(
                scans.c.id == row['id'], scans.c.storage_key == key, scans.c.source_key.is_(None),
                scans.c.status.in_(COMPACTABLE))).mappings().first()
            if not current or expired(current):
                return
            if result:
                store_image(db.settings, result, fields)
                if attachment_path(db.settings, fields).read_bytes() != result:
                    raise DomainError('storage', 'Receipt image failed its integrity check.', 503)
                for image in c.execute(select(s.attachments).where(
                        s.attachments.c.receipt_scan_id == row['id'])).mappings():
                    if image['storage_key'] != key:
                        raise DomainError('storage', 'Inconsistent receipt attachment.', 503)
                    Service(db).save(c, s.attachments, fields, dict(image))
            # Internal storage changes must not invalidate an open review.
            c.execute(update(scans).where(scans.c.id == row['id']).values(source_key=key, **fields))
        if result:
            with db.transaction() as c:
                remove_unused(db.settings, {key}, active_keys(c))
