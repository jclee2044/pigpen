from datetime import datetime, timedelta, timezone
from hashlib import sha256
from io import BytesIO
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from conftest import submit
from pigpen import receipt_storage
from pigpen.app import create_app
from pigpen.database import Database, migrate
from pigpen.receipt_storage import compact_next, compact_photo
from pigpen.receipt_worker import cleanup, process_once
from pigpen.recovery import backup, restore, validate_backup
from test_attachments_push import purchase
from test_receipts import confirmation


def photo():
    image = Image.new('RGB', (960, 1280), 'white')
    draw = ImageDraw.Draw(image)
    for y in range(30, 1250, 50):
        draw.text((90, y), 'Groceries                        $3.50', font_size=30, fill='black')
    buf = BytesIO()
    image.save(buf, 'JPEG', quality=99)
    return buf.getvalue()


def upload(client, actor, data, identifier=None, url='/api/v1/receipt-scans'):
    return client.post(url, data=dict(operation_id=identifier or str(uuid4()), actor_id=actor,
                       client_time='2026-11-09T12:00:00Z'), files={'file': ('paper.jpg', data, 'image/jpeg')})


def test_storage_preserves_original_ocr_replay_and_duplicate_identity(client, users, settings):
    actor = users[0]['id']
    db = Database(settings)
    data = photo()
    row = upload(client, actor, data).json()
    url = '/api/v1/receipt-scans/' + row['id']
    assert not compact_next(db, set())
    seen = []
    assert process_once(db, lambda path: seen.append(path.read_bytes()) or {'item': 'Milk'})
    assert seen == [data]
    review = client.get(url).json()
    assert compact_next(db, set())
    assert not compact_next(db, set())
    stored = client.get(url + '/content')
    assert stored.headers['content-type'] == 'image/webp'
    assert len(stored.content) <= len(data) // 4
    assert Image.open(BytesIO(stored.content)).size == (960, 1280)
    assert [p.read_bytes() for p in settings.uploads_dir.iterdir()] == [stored.content]
    replay = upload(client, actor, data, row['id']).json()
    assert 'source_key' not in replay and replay['revision'] == review['revision']
    assert replay['suggestions'] == review['suggestions']
    assert upload(client, actor, data + b'changed', row['id']).status_code == 409
    assert client.post('/api/v1/operations', json=confirmation(client, users, review)).status_code == 200
    # A repeat upload is still an original when compared with a compact attachment.
    other = upload(client, actor, data).json()
    process_once(db, lambda path: {})
    op = confirmation(client, users, client.get('/api/v1/receipt-scans/' + other['id']).json())
    op['data']['purchase']['merchant'] = 'Another merchant'
    for compressed in (False, True):
        if compressed:
            assert compact_next(db, set())
        assert client.post('/api/v1/operations', json=op).json()['error']['code'] == 'receipt_duplicate'
    assert len(list(settings.uploads_dir.iterdir())) == 1


def test_existing_attachment_sync_restore_expiry_and_shared_manual(client, users, settings, tmp_path):
    actor, data, db = users[0]['id'], photo(), Database(settings)
    row = upload(client, actor, data).json()
    process_once(db, lambda path: {})
    url = '/api/v1/receipt-scans/' + row['id']
    scan = client.get(url).json()
    op = confirmation(client, users, scan, keep_indefinitely=True)
    saved = client.post('/api/v1/operations', json=op).json()['result']
    manual = upload(client, actor, data, url='/api/v1/purchases/' + purchase(client, actor)['id'] + '/attachments')
    manual_url = '/api/v1/attachments/' + manual.json()['result']['id'] + '/content'
    cursor = client.get('/api/v1/sync/snapshot').json()['cursor']
    before = backup(settings, tmp_path/'original')
    assert compact_next(db, set())
    change, = client.get('/api/v1/sync/pull', params={'cursor': cursor}).json()['changes']
    image = change['record']
    assert change['resource'] == 'attachments' and image['purchase_id'] == saved['id']
    assert image['keep_indefinitely'] and image['expires_at'] == scan['expires_at']
    assert image['filename'] == 'paper.webp' and image['media_type'] == 'image/webp'
    attachment = '/api/v1/attachments/' + image['id'] + '/content'
    encoded = client.get(attachment).content
    assert encoded == client.get(url + '/content').content
    assert client.get(attachment, headers={'Range': 'bytes=0-3'}).content == b'RIFF'
    assert len(encoded) == image['byte_size'] and sha256(encoded).hexdigest() == image['checksum']
    assert client.get(manual_url).content == data
    after = backup(settings, tmp_path/'compact')
    with TestClient(create_app(restore(after, tmp_path/'restored', 'test'))) as recovered:
        assert recovered.get(attachment).content == encoded
    stamp = (datetime.now(timezone.utc) + timedelta(days=100)).isoformat()
    cleanup(db, stamp)
    assert client.get(attachment).content == encoded
    submit(client, 'receipt.retention', dict(expected_revision=client.get(url).json()['revision'],
           keep_indefinitely=False), actor, row['id'])
    cleanup(db, stamp)
    assert client.get(attachment).status_code == 410
    assert client.get(manual_url).content == data
    assert not list(settings.uploads_dir.glob('*.webp'))
    validate_backup(before)


def test_failed_retry_and_canceled_jobs(client, users, settings):
    data, db = photo(), Database(settings)
    row = upload(client, users[0]['id'], data).json()
    url = '/api/v1/receipt-scans/' + row['id']
    process_once(db, lambda path: 1 / 0)
    assert not compact_next(db, set())
    assert client.get(url + '/content').content == data
    submit(client, 'receipt.retry', dict(expected_revision=client.get(url).json()['revision']),
           users[0]['id'], row['id'])
    assert not compact_next(db, set())
    submit(client, 'receipt.cancel', dict(expected_revision=client.get(url).json()['revision']),
           users[0]['id'], row['id'])
    assert compact_next(db, set())
    assert client.get(url + '/content').headers['content-type'] == 'image/webp'


def test_interrupted_publication_and_cleanup(client, users, settings, monkeypatch):
    data, db = photo(), Database(settings)
    row = upload(client, users[0]['id'], data).json()
    process_once(db, lambda path: {})
    url = '/api/v1/receipt-scans/' + row['id'] + '/content'
    def fail(*args):
        raise OSError('interrupted')
    with monkeypatch.context() as patch:
        patch.setattr(receipt_storage, 'store_image', fail)
        with pytest.raises(OSError):
            compact_next(db, set())
    assert client.get(url).content == data
    with monkeypatch.context() as patch:
        patch.setattr(receipt_storage, 'remove_unused', fail)
        with pytest.raises(OSError):
            compact_next(db, set())
    assert len(list(settings.uploads_dir.iterdir())) == 2
    assert client.get(url).content != data
    cleanup(db)
    assert [p.read_bytes() for p in settings.uploads_dir.iterdir()] == [client.get(url).content]


def test_orientation_and_no_growth():
    image = Image.new('RGB', (1200, 800), 'white')
    exif = Image.Exif()
    exif[274] = 6
    data = BytesIO()
    image.save(data, 'JPEG', exif=exif)
    compact = Image.open(BytesIO(compact_photo(data.getvalue())))
    assert compact.size == (800, 1200)
    tiny = BytesIO()
    Image.new('RGB', (1, 1)).save(tiny, 'WEBP', lossless=True)
    assert compact_photo(tiny.getvalue()) is None


def test_pre_upgrade_snapshot_remains_recoverable(settings, tmp_path):
    migrate(settings, '0017')
    old = backup(settings, tmp_path/'backup')
    restored = restore(old, tmp_path/'restore', 'test')
    migrate(restored)
    assert Database(restored).ready()


def test_grayscale_preserves_tones_and_transparency():
    image = Image.new('RGBA', (800, 1200), (255, 255, 255, 0))
    draw = ImageDraw.Draw(image)
    draw.rectangle((20, 10, 770, 1180), fill=(255, 255, 255, 255))
    draw.rectangle((40, 30, 740, 700), fill=(120, 185, 245, 255))
    raw = BytesIO()
    image.save(raw, 'PNG')
    stored = Image.open(BytesIO(compact_photo(raw.getvalue())))
    assert stored.getpixel((0, 0))[3] == 0
    r, g, b, alpha = stored.getpixel((100, 100))
    assert 140 < r < 200 and r == g == b and alpha == 255


def test_already_compressed_photos_keep_full_resolution():
    from pathlib import Path
    fixtures = Path(__file__).resolve().parents[2] / 'tools/fixtures/receipt-photos'
    for name in ('1013-receipt.jpg', '1051-receipt.jpg'):
        path = fixtures / name
        if not path.is_file():
            pytest.skip('Local receipt photographs are unavailable')
        original = path.read_bytes()
        result = compact_photo(original)
        assert len(result) * 4 <= len(original)
        assert Image.open(BytesIO(result)).size == (750, 1000)
