# Running and recovering the backend

The implemented backend is a single-household FastAPI service. The frontend remains the scaffold; no UI/API connection is made by this work. The API contract and confirmed business decisions are in [backend-api.md](backend-api.md). Historical scaffold instructions in README/setup.md describe the initial state; the commands here describe the implemented backend.

## Private storage is separate from GitHub

Confirmed requirement: actual financial records never belong in the source checkout or a GitHub repository. Configuration rejects all runtime directories inside this checkout, including paths resolving there through symlinks. The application does not create databases on import or startup.

| Location | Contents |
| --- | --- |
| Source checkout | Python/Vue source, Alembic migrations, dependency pins/locks, docs, synthetic tests, avatar artwork, placeholder configuration |
| Explicit external development directory | Disposable synthetic development database and uploads |
| Explicit external production directory | Real SQLite database, WAL/SHM/journal files, receipt/bank images |
| Private configuration outside checkout | Production environment file and VAPID private key |
| Separate backup destination | Private database snapshots, attachment objects and checksum manifest |
| pytest temporary directory | Synthetic isolated databases, deleted by ordinary test cleanup |

Migration/restore registers each directory with an environment marker. Development/test processes refuse a directory registered for production, and existing unregistered databases are not automatically adopted. Use distinct development and production directories, owned by the service account with access restricted to that account. The server-local SQLite file is accessed only on this host, never via an SMB/NFS mount or directly by browsers. The browser communicates through JSON. Keep logs and diagnostic exports private too. `.gitignore` covers database files/sidecars, uploads, backups, environment files and private keys as a second safeguard; it is not the primary separation mechanism. Do not force-add runtime data.

## Install and verify

From the project root, using the project-owned interpreter:

```sh
/usr/bin/python3.14 -m venv backend/.venv
backend/.venv/bin/python -m pip --no-cache-dir install -r backend/requirements.txt -c backend/requirements.lock
backend/.venv/bin/python -m pip --no-cache-dir check
backend/.venv/bin/python -m pytest -q backend/tests
```

Direct dependencies: FastAPI standard tooling and pytest from the scaffold; SQLAlchemy 2.1.8 for persistence; Alembic 1.20.1 for migrations; Pillow 13.0.0 for decoding/validating uploaded images; pywebpush 2.5.0 for standards-compliant encrypted Web Push. All transitive versions are retained in requirements.lock. No global project dependencies or additional database/queue server are needed. Lock verification is for the existing Python 3.14.7/Linux environment; other platforms require their own verification. Build isolation for the http-ece source distribution may also download its build tooling during a fresh install; the runtime dependency lock is version-based, not an artifact-hash/build-tool lock.

## Start an empty development household

Choose a disposable data location **outside** this repository. Commands below are examples for the operator; they have not created this directory on your machine.

```sh
cd backend
export PIGPEN_ENV=development
export PIGPEN_DATA_DIR="$HOME/.local/share/pigpen-development"
.venv/bin/python -m pigpen migrate
.venv/bin/python -m pigpen check
.venv/bin/python -m pigpen serve
```

The API binds to 127.0.0.1:8000 by default. Health: `http://127.0.0.1:8000/api/v1/health`; interactive contract: `http://127.0.0.1:8000/docs`. Initialize the household with `household.initialize`, then create profiles using `user.create`. The executor takes UUIDs for both operations and records, and timezone-aware client timestamps. Subsequent commands specify the acting profile UUID. The operation schema and example below use synthetic data only:

```json
{
  "operation_id": "a3ca571b-ce86-48fa-b7c5-c6b69cb55565",
  "entity_id": "8b6f3f6c-f60e-442b-8f90-1c1799197d44",
  "actor_id": null,
  "client_time": "2026-11-06T12:00:00-05:00",
  "kind": "household.initialize",
  "data": { "name": "Synthetic household", "currency": "USD", "timezone": "America/New_York" }
}
```

POST this JSON to `/api/v1/operations`. Use fresh UUIDs for each new operation and record, and preserve the original payload/IDs on retry. APIs do not seed sample financial transactions automatically. No production financial database was created during implementation.

## Migrations and restart

Before upgrading a populated production database, create and verify a backup. Stop API/worker processes through their supervisor, run `python -m pigpen migrate` with the **production** environment selected explicitly, run `check`, then restart. Migration SQL is frozen in versioned files; normal startup does not run migrations. Automatic destructive downgrades are intentionally unavailable. Recovery uses a tested backup restored to a new location.

Health returns 503 for an absent or outdated schema and does not expose household data. The CLI refuses to serve an unready database. One API process and short SQLite transactions are the initial deployment choice; writes serialize with BEGIN IMMEDIATE, a five-second busy timeout, and atomic audit/change/outbox records. Transient storage errors are retryable; clients retain the original operation ID.

## Backup and restore

These examples require explicitly configured source storage. Choose a new absolute backup destination separate from runtime data and outside Git:

```sh
cd backend
.venv/bin/python -m pigpen backup /absolute/private/backup/pigpen-snapshot-001
.venv/bin/python -m pigpen restore /absolute/private/backup/pigpen-snapshot-001 /absolute/private/pigpen-restore-check --environment development
```

Backup uses SQLite's online backup API, checks database integrity/foreign keys, reads attachment references from that snapshot, and copies/checks immutable image objects. It does not copy a live SQLite main file blindly. It publishes a checksum manifest only after validation. Deleted/orphaned image objects are retained in live storage pending an explicit future cleanup policy; backups include objects referenced by the snapshot, including tombstoned attachment metadata.

Restore validates paths, checksums, database integrity and attachment completeness. It refuses existing targets, then publishes a new data directory. Select that directory explicitly to run a restore check; never test by overwriting live financials. VAPID credentials and private configuration are separate secrets and must be backed up through an operator-managed private mechanism. Retention/destination/scheduling are not configured by this work.

## Push delivery

The notification inbox works without push credentials. To enable actual delivery, obtain a private VAPID key and configure its path in `PIGPEN_VAPID_PRIVATE_KEY` plus a real `mailto:` or HTTPS contact in `PIGPEN_VAPID_SUBJECT`, outside the source checkout. The frontend must register a service worker and browser push subscription in a secure context; that integration is separate frontend work.

Register an installation with `installation.select`, then `subscription.set`; selecting a new profile revises the installation binding. GET `/api/v1/installations/{id}` returns binding/revision information without endpoint secrets. Supported endpoints are HTTPS browser-provider hosts for FCM, Mozilla, Apple and Windows push; additional providers need explicit review. HTTP redirects are disabled for push requests.

```sh
cd backend
.venv/bin/python -m pigpen deliver-once
```

One invocation handles at most one due job. Schedule repeated calls using the provided example timer or another supervisor. Jobs use leases and persisted retry backoff. Successful devices are recorded so a failure on another device does not resend to them on ordinary retries. Expired endpoints are disabled. Subscription/profile bindings are checked immediately before sending; a push already in flight or displayed by the OS cannot be recalled. Network delivery is at-least-once across a crash after sending but before recording success. The minimal payload supplies a stable notification ID/tag for client deduplication and includes no financial details. No real push notifications were sent during implementation; tests substitute a delivery function.

## Deployment boundary

The files under backend/deploy/ are **examples**, not installed services. Replace all paths, service-user and hostname placeholders before use. Serve built Vue assets and reverse-proxy the API under one HTTPS origin. The API example binds only to loopback. Choose trusted-household network access and certificates before device testing. Profile selection is attribution, not authentication; public exposure requires a separate access-control decision.

No system users, service units, firewall rules, remote access, certificates, production directories, or backup schedules were configured. Installing or changing those machine-level settings requires the operator's approval. Device PWA behavior, push permission prompts, real encrypted delivery and production restore remain deployment acceptance checks.

## Working choices and limitations

The confirmed budget/approval decisions are recorded separately from revisable defaults. The API implements a single shared Savings category; ordinary positive purchases; online edits/deletions; monthly bills; owner-managed wish lists; profile self-edit/archive; and plain-text comments. An archived profile is retained permanently; reactivation is not exposed in v1. Editing a linked purchase preserves approval/bill history; deleting it retains its historical link and prevents accidentally paying the same occurrence again. Correct a linked payment by editing its record; a new unlink/reopen workflow would require a separate product decision.

Pagination/filtering applies to ordinary resource collections. Summary calculation currently reads household records into Python for transparent exact arithmetic; the single-household workload keeps this simple. Measure before introducing aggregation caches or a more complex data pipeline. Sync history and accepted-operation deduplication are retained without pruning in v1. Refunds, split transactions, recurring income, extraction and AI remain outside this implementation.

## Frontend and deployment checkpoint — November 7

The Vue/TypeScript/Router frontend is now integrated through the documented JSON contract. Native IndexedDB stores confirmed snapshots and durable original operation envelopes. A native service worker/manifest provides the installed app shell and offline reopening; no additional PWA runtime dependency was needed. Optional `PIGPEN_STATIC_DIR` serves a verified build from FastAPI under the API origin. See [frontend-progress.md](frontend-progress.md) for acceptance evidence and [home-server-deployment.md](home-server-deployment.md) for the concrete reviewed deployment, confirmed backup policy and remaining device checks.

`cryptography==50.0.2`, previously transitively locked, is now declared directly for public VAPID derivation and explicit private-key generation. No resolved backend version changed. The browser receives only `GET /api/v1/push-config` public configuration. Missing push credentials leave the inbox usable. Permission is requested on the user's Enable action. Real provider delivery remains unverified.

### VAPID contact URI compatibility — November 8, 2026

The pinned py-vapid subject regex rejects HTTPS contact URIs containing ports or paths, including the approved installation URL on port 8445. PigPen now validates the HTTPS/mailto contact itself and passes a configured Vapid signer to pywebpush; audience validation, P-256 signing, encrypted payloads and redirect blocking remain in place. This follows the HTTPS/mailto contact schemes in RFC 8292 section 2.1 (https://www.rfc-editor.org/rfc/rfc8292.html#section-2.1). Invalid contact configuration returns the existing generic push-unavailable response. Pushes use a one-day provider TTL so temporarily disconnected devices can receive them later. No dependency or JSON contract changes.

## Local receipt OCR and retention — November 9, 2026

OCR is isolated from the API environment in `backend/.ocr-venv`: RapidOCR 3.10.0, ONNX Runtime 1.31.1 and Pillow 13.0.0, with full dependency pins in `backend/requirements-ocr.lock`. These dependencies provide local text detection/recognition and orientation handling; no hosted AI service, GPU, new system package or separate database is required. Model provenance/license notices are retained under `docs/licenses/receipt-ocr/`.

Provision from the checkout with the existing interpreter:

```sh
python3 -m venv backend/.ocr-venv
backend/.ocr-venv/bin/python -m pip install -r backend/requirements-ocr.txt -c backend/requirements-ocr.lock
backend/.ocr-venv/bin/python tools/provision_receipt_ocr.py
```

Provisioning copies the three models bundled in the pinned wheel into ignored `backend/.ocr-models/` and checks the committed `tools/receipt-models.json` hashes. Inference checks hashes, uses explicit local paths, disables ONNX telemetry and rejects Python network connections. Neither receipts nor extracted text are sent to an external service. Production/test receipt images and OCR output remain outside Git; committed fixtures are synthetic.

The existing API service owns one background worker thread; each job runs a fresh isolated OCR subprocess (two intra-op threads, one inter-op thread, 45-second timeout). SQLite leases prevent concurrent OCR jobs across workers, expire after 90 seconds, and recover interrupted work with at most three attempts. A fresh subprocess releases model RAM after each scan. No additional service/unit configuration is needed. Test apps do not start a worker unless the disposable browser harness explicitly requests one.

A daily cleanup also runs on worker startup and before each backup. It expires scanned-receipt photos three calendar months from original server storage, unless Keep indefinitely is enabled. It preserves purchase details, audits expiry, syncs expired attachment metadata, and removes bytes only when all references permit it. Failed/canceled drafts also expire. Ordinary/manual uploads retain their previous policy because receipt versus bank-image type is unknown. Historical backups retain photos until normal backup retention; separately retained upgrade backups are not automatically pruned. This backup behavior was confirmed by the user on November 9. Restore preserves expiry metadata; content routes refuse overdue images immediately, and startup cleanup removes expired objects.

Image storage, confirmation, retention and backup publication share `.images.lock` in private runtime storage. An interrupted unlink is retried from persisted expired metadata. Never manually remove referenced upload objects. To recover OCR after model corruption, rerun the pinned provisioner and retry the failed scan. Generic failures deliberately omit financial payloads and subprocess stderr. Old application code must not be used to access expired-image backups; rollback before feature use is covered by the deployment rehearsal, while later rollback requires retaining retention-aware content/backup handling or restoring a verified pre-feature snapshot explicitly.

Receipt follow-up verification: parser version 9 adds conservative amount conflict checks; `receipt_layout.py` performs framework-free row association used by the isolated adapter. No model or dependency changes were required. Existing ready drafts are not rewritten on upgrade. OCR suggestions and merchant/item text must be checked against the photo; the updated UI requires review before saving. Current source/release rollback and backup locations are in `docs/home-server-deployment.md`. The final public-corpus measurements and their non-independent/regression limitations are recorded in `output/receipt-online/follow-up.md`.

Receipt isolation uses existing OpenCV/numpy from the pinned OCR environment; no new dependencies, models or services. `tools/receipt_image.py` isolates a dominant light-paper boundary before recognition; ambiguous scenes fail with a retake instruction using the existing scan status/error contract. The stored original is unchanged. This is conservative geometric segmentation, not semantic receipt recognition: pale backgrounds, folds, heavy perspective or clipped edges can require a retake, and a white frame cannot prove all content inside it belongs to a receipt. Ready drafts are not reprocessed. Run `backend/.ocr-venv/bin/python tools/test_receipt_image.py` for isolation checks.

Parser v10 and tight-scan boundary refinement: a mostly white footer touching one edge is accepted only with three other near-completely paper-filled edges. This accommodates clipped digital-receipt footers. OCR dollar decimal commas are normalized without treating unmarked comma numbers as dollars. No new dependencies. Existing ready scans keep their original suggestions; rescan to use the new parser.

## Household budget assistant

Set `OPENAI_API_KEY` privately in the existing PigPen service environment file (`~/.config/pigpen/pigpen.env`, owner read/write only), then restart the user service with `systemctl --user restart pigpen.service`. Each household profile shares this key. Keep it outside the repository. The optional `PIGPEN_OPENAI_MODEL` defaults to `gpt-6-luna` and must support Responses function calling with reasoning effort `none`. This explicit effort preserves the previous GPT-5.4 Mini default rather than adopting Luna's medium default. With the key unset, local monthly insights remain available. A successful question from Home verifies key, billing and model access together.

Advisor chat contacts OpenAI when a user asks a question. Each question includes its recent conversation context, the selected month's figures, and bounded read results when needed. Purchase lookup results sent to OpenAI include saved purchase descriptions, including receipt text saved in that field. Raw receipt images are excluded. The service allows two simultaneous questions and eight starts per minute per process, with at most three model calls per question. Use the OpenAI project usage dashboard to monitor spending. Tab reload, Clear conversation, profile changes and month changes clear conversation memory.

### Advisor audio

Sir Pennysworth uses the saved Baritone voice. In `backend/pigpen/voice.py`, `NARRATOR_DESCRIPTION` asks for conversational pacing and everyday American vowels with a hint of an English accent, and `NARRATOR_PRONUNCIATION` softens the Rs. These instructions apply to each new call, including budget narration. Keep the voice ID unchanged when adjusting delivery. The offline portrait greetings in `assets/advisor/greetings/` are fixed recordings. Re-record affected lines with the same session settings and rebuild the frontend to update them.

Serve PigPen on HTTPS or localhost. Live calls use the existing server key, `gpt-live-1.1` and `store: false`. Set `PIGPEN_OPENAI_VOICE_ID` on the API service to the ID of the saved Sir Pennysworth voice in the same OpenAI project. The value stays on the server. When unset, the server uses Cedar, the earlier replacement for Marin. The [Live session settings](https://developers.openai.com/api/reference/resources/live/methods/create/) apply when a call starts. Each profile sees the generated-voice disclosure before its first call in that browser. The connected status uses a green dot and “Connected”.

The installed voice was created once from an original written description using [prompt-to-voice](https://developers.openai.com/api/docs/guides/custom-voices). Reuse the saved ID across releases. Creating a new voice from the same description can produce a different sound. Keep the ID and the description with the deployment record. No reference recording or household data is needed. Creating the voice is free. The server supplies the selected month and recent chat turns. A delegated Responses model uses the configured advisor model to call `ask_advisor`. PigPen routes questions and purchase requests through the regular advisor with its saved analysis and finding context. Purchases committed by either chat mode use the ordinary purchase audit and sync records. WebRTC sends audio directly between the browser and OpenAI. Live sessions and delegated requests incur provider usage. Completed voice transcripts and advisor answers are saved on this device for seven days and pruned when the advisor loads. Typed chat retains its existing tab lifetime. See the [WebRTC guide](https://developers.openai.com/api/docs/guides/voice-webrtc?voice-api=live) and [delegation guide](https://developers.openai.com/api/docs/guides/live-delegation).

Local dictation uses FFmpeg on the service PATH, NumPy for PCM conversion, and Sherpa ONNX with two CPU threads. Use the pinned backend manifest and lock from the README. Provision the model before starting the API. From the checkout root, with an empty model directory, download and verify the archive and extract the four required files.

```sh
mkdir -p backend/.dictation-model
curl -fL -o backend/.dictation-model/parakeet.tar.bz2 https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2
echo 'a2bc508667e1016024d4a335627c1f3d866a0b9e70a2279fed299b18e756e3d1  backend/.dictation-model/parakeet.tar.bz2' | sha256sum -c -
tar -xjf backend/.dictation-model/parakeet.tar.bz2 -C backend/.dictation-model --strip-components=1 sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/{encoder.int8.onnx,decoder.int8.onnx,joiner.int8.onnx,tokens.txt,README.md}
```

Each frozen release needs its own `backend/.dictation-model` path pointing at the provisioned directory. Keep weights outside Git. The API warms the recognizer on startup. An unavailable model logs a warning and dictation returns 503. Only one clip runs at a time. PigPen processes recordings in memory, and draft transcription has no per-use provider charge. Sending a draft follows the ordinary advisor’s data and billing rules. The [NVIDIA Parakeet TDT 0.6B v3 weights](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). PigPen uses the [Sherpa ONNX INT8 export](https://k2-fsa.github.io/sherpa/onnx/pretrained_models/offline-transducer/nemo-transducer-models.html) as distributed.


Curved receipt isolation (November 22, 2026): the existing OpenCV/numpy pipeline also accepts a fully visible, gently bowed paper contour against a contrasting background, using a background-adjusted threshold for fold shadows. The fallback preserves the paper's original geometry and masks exterior pixels white; ordinary flat paper still uses perspective correction. No dependencies, model, service or schema changes. Run `backend/.ocr-venv/bin/python tools/test_receipt_image.py` for curved/shaded, cropped, ambiguous-sheet and non-paper regressions. Original photos and existing ready suggestions are unchanged; retry a failed scan to use the improved isolation. Rollback source is retained in `output/receipt-curves/receipt_image-before.py`.

### Verified receipt runtime (November 22, 2026)

The live app and push service are pinned by systemd user drop-ins (`pigpen.service.d/50-verified-release.conf` and `pigpen-push.service.d/50-verified-release.conf`) to the verified snapshot `output/receipt-reliable/release-source/backend`. This keeps the receipt release separate from concurrent monthly-category work in the checkout. Static release is `c039134f07f7193e`; schema remains 0014. Preserve this snapshot and `output/receipt-reliable/rollback-source`. A future deployment must explicitly repoint both service drop-ins after verification. Rollback: `backend/.venv/bin/python output/receipt-reliable/deploy.py --rollback`; details and evidence are in `output/receipt-reliable/report.md`.

### Long receipt OCR — December 14, 2026

For portrait images taller than 2,000 pixels and 2.5 times their width, the worker preserves up to 1,280 × 12,000 pixels and reads overlapping bands. It assigns each detected word to a single vertical interval in the joined photo before grouping item and price rows. The review and attachment use the full uploaded JPEG. Parser v13 accepts a printed grocery BALANCE when one clear card tender corroborates the amount. An uncertain total stays editable in review.

## Scanned receipt storage — December 18, 2026

Before upgrading, verify a full recovery backup and retain the previous release. Run the explicit migration and readiness check with the intended environment selected. Migration 0018 adds a nullable internal `receipt_scans.source_key` for the original image identity. Older backups can be restored to a new directory and migrated before startup. Starting the upgraded worker also converts eligible pre-existing scans. Use the earlier release with a restored pre-upgrade backup for full rollback. Reconcile any intervening writes before switching data directories.

The local worker prioritizes OCR and processes one pending storage conversion at a time when idle. It keeps queued, processing and retryable failed scans in their original format. For ready, confirmed and canceled scans it normalizes orientation and encodes grayscale WebP using the existing Pillow installation. It aims for at most one quarter of the input bytes while preserving text, transparency and the full frame. It first tries full resolution. If needed, it can reduce each dimension by up to 20%, keeping the short edge at least 850 pixels when resizing. Tiny or already compressed images may exceed the target. The worker skips animation and dimensions unsupported by WebP, and retains the original when encoding saves no space.

Encoding runs outside the database transaction and image lock. The worker rechecks eligibility, publishes and verifies the immutable object, then switches scan and linked attachment metadata in one transaction. It releases the old object only after commit and only when no active reference remains. Image responses hold a shared lock through transfer. The daily cleanup retries interrupted source removals. A failed conversion leaves the scan usable and can be retried after restart or the next daily pass. A non-null source key prevents another generation of lossy compression. Keep the existing expiry, backup retention and manual upload policies. New snapshots include the current image bytes. Historical and upgrade snapshots retain earlier copies.

## Receipt reader release check — December 19, 2026

The worker locates the reader relative to the running backend snapshot. Include `tools/receipt_ocr.py`, `receipt_image.py`, `receipt_logo.py`, `receipt_motion.py`, `receipt_tip_fields.py` and `receipt-models.json` in that snapshot's tools directory. Retain the project OCR environment, models and test fixtures. A healthy database alone does not establish that scanning works.

From the staged release root, run `backend/.venv/bin/python -m pytest -q backend/tests/test_receipts.py -k working_receipt_reader` before switching releases. The test checks the package and runs the local reader against a public restaurant fixture. A skipped inference check on a development machine leaves the release unverified. A failed scan with an unexpired photo can use **Retry scan** after the reader is restored. No migration or rewrite of previous suggestions is needed.
