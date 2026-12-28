# Receipt scanning implementation plan

November 9, 2026. Branch: `codex/receipt-scan`. Status: implementation authorized November 9, 2026; see the implementation verification record below. The original proposed steps are retained as the planning history.

## Recommendation

Use local RapidOCR with ONNX Runtime to recognize receipt text and positions, a small framework-free Python parser to produce purchase suggestions, and the existing purchase form for review. Generate a conservative name from recognized merchant/item text. Save only after confirmation through PigPen's operation executor. Keep one receipt as one purchase; place readable line items in its description and retain the image as an attachment.

This is the recommended starting point under PigPen's local-processing requirement, not a demonstrated accuracy winner. Benchmark representative receipt photos before committing to the engine. OCR recognizes text; identifying the correct total and associating line-item prices still require parsing and validation.

## Requirements and proposed scope

The current request authorizes research and planning for receipt scanning, name/total extraction or generation, optional line items, and creation of a purchase record. Existing requirements in [functionality.md](functionality.md) specify home-server extraction, review before saving, one purchase per receipt, and line items in the description. Earlier statements deferring extraction remain historical; this plan does not claim the feature is implemented.

Proposed first release: one JPEG/PNG/WebP receipt photo per scan, English receipts, USD, online scanning, manual category selection, editable date/merchant/name/total/description, and automatic attachment on confirmed save. Keep manual purchase entry available when scanning fails or the server is unreachable. Bank screenshots, PDFs, multiple photos per receipt, refunds, split transactions, automatic categorization and LLM advice are outside this iteration. Unsupported formats should give an actionable message, including HEIC if a phone supplies it; verify actual iPhone capture behavior before release.

TODO before implementation: obtain a representative set of receipt layouts and confirm whether photo-only input and description-based line items meet the intended workflow. Do not introduce a separate line-item ledger without a new requirement. Local processing and review already have documented answers and need no repeated confirmation.

## Receipt photo retention

Confirmed November 9, 2026: automatically delete receipt photos after three months of storage, with a per-photo option to keep them indefinitely. Keep the purchase record and its confirmed name, amount, date and line-item description after the image expires. This replaces indefinite retention as the default for receipt photos in this feature.

Proposed implementation details: calculate expiry as three calendar months from the original server storage timestamp, clamping to the last valid day of the destination month. Show the expiry date and a “Keep indefinitely” toggle during review and in purchase details. The override removes the expiry; turning it off restores the original expiry and must warn if the photo is already overdue. A daily cleanup processes due photos, so actual removal occurs on the first successful cleanup after expiry. Reprocessing must not reset the storage age.

Add retention metadata and a revision-checked operation to the documented contract before client integration. Cleanup must recheck overrides and all references immediately before unlinking a checksum-shared object: an unexpired or indefinitely retained reference protects the bytes. Expire the relevant attachment metadata through normal audit/sync behavior, preserve an image-expired state for the UI, and remove derived image copies as well. Use retryable cleanup state so crashes cannot leave silently broken attachments. Coordinate with backup creation so cleanup cannot invalidate an in-progress snapshot.

Existing full backups can retain a copy after its live photo expires. Proposed policy: omit expired photo bytes from new backups while preserving record metadata; let existing snapshots age out under the confirmed seven-daily/four-weekly schedule. Restore must preserve retention metadata and apply expired-image handling before serving attachments. Confirmed November 9: delete from live storage; allow normal backup retention, including preserving separately retained upgrade backups. Strict all-copy deletion requires a revised backup policy; do not rewrite or delete historical backups implicitly. Also confirm treatment of pre-feature receipt attachments whose receipt type is not recorded; do not apply cleanup to unrelated bank screenshots.

Add tests for calendar-month boundaries, indefinite retention, reverting overrides, races between override and cleanup, shared checksums, pending/canceled scans, crash recovery, backup/restore and unchanged purchase totals. No existing photos are deleted by this planning change.

## Options considered

| Option | Benefit | Cost or limitation | Decision |
| --- | --- | --- | --- |
| RapidOCR with ONNX Runtime | Local Python OCR with a CPU inference path; avoids a separate hosted API | Requires model assets, native wheels and receipt parsing | First candidate to benchmark |
| PaddleOCR directly | Local OCR pipeline with orientation and document correction options | Additional inference-engine setup and configuration | Compare if the first candidate misses accuracy targets |
| Tesseract | Established local OCR engine | Image preprocessing and receipt parsing still needed; system executable may need installation | Baseline if already available; do not install globally without approval |
| Local vision language model | Can potentially interpret varied layouts and produce names | Adds model serving, resource demands and generated-field validation | Escalation only if OCR plus parsing proves insufficient |
| Amazon Textract AnalyzeExpense | Purpose-built vendor, total and line-item extraction | Sends documents to a cloud service and introduces account/billing configuration | Excluded by current local-processing requirement |

RapidOCR's official [installation guide](https://rapidai.github.io/RapidOCRDocs/main/en/install_usage/rapidocr/install/) specifies the maintained `rapidocr` package and a separately installed inference engine such as `onnxruntime`; older engine-specific packages are being retired. Its [repository](https://github.com/RapidAI/RapidOCR) documents local integration. Pin the tested package/model combination instead of following changing defaults.

The [PaddleOCR pipeline documentation](https://www.paddleocr.ai/main/en/version3.x/pipeline_usage/OCR.html) documents model configuration and local model paths. [Tesseract's quality guide](https://tesseract-ocr.github.io/tessdoc/ImproveQuality.html) identifies skew, uneven backgrounds and segmentation as recognition concerns. These support testing phone photos rather than relying on clean scanned examples. [Textract's receipt documentation](https://docs.aws.amazon.com/textract/latest/dg/invoices-receipts.html) lists vendor, total, quantity and item-price fields; it provides a useful comparison, but does not establish accuracy on this household's receipts.

The preference for RapidOCR is an engineering judgment about integration size and local operation. No provider benchmark establishes PigPen accuracy, latency or Python 3.14 compatibility.

## Existing integration points

- `frontend/src/components/PurchaseForm.vue` already collects item, amount, category, date, merchant and description, then calls `mutate('purchase.create', ...)`.
- `backend/pigpen/contracts.py` defines `PurchaseCreate`; `backend/pigpen/budget.py` validates category/approval relationships and creates purchases with notifications and spending alerts.
- `backend/pigpen/attachments.py` validates decoded JPEG/PNG/WebP images, enforces 10 MiB and 25 million pixels, and stores immutable checksum-addressed objects. Existing attachment uploads require an existing purchase, so scanning needs a draft image path before a purchase exists.
- Purchases already store `item`, integer `amount_minor`, `merchant`, `description` and `transaction_date`. The form limits item/merchant to 200 characters and description to 4,000. No purchase line-item table is needed for the proposed scope.
- Writes use `/api/v1/operations` with replay protection, audit/change records and notifications. Scanning must not bypass these services with direct purchase inserts.

## Execution steps

### 1 Prove extraction feasibility

Prepare approximately 30–50 labeled receipts spanning grocery stores, restaurants, fuel, retail, discounts, taxes, tips, long receipts, rotated photos, shadows and faint print. Keep real receipts and OCR results in private approved storage outside Git; commit only synthetic fixtures. Separate parser-development examples from held-out evaluation receipts.

Explain new dependencies before installing them in a project-owned environment. Test RapidOCR and ONNX Runtime wheels on the existing Python 3.14/Linux deployment. Check CPU/RAM needs, model licenses and transitive dependencies. If incompatible, propose a separate project-owned worker interpreter/runtime; do not change the application interpreter or machine packages silently. Pin dependencies, models and checksums; provision models before deployment and prove inference works with outbound network disabled.

Measure exact total accuracy, merchant accuracy, line-item description/price pairing, abstention rate, latency and peak memory. Proposed gate: at least 95% exact totals on readable supported held-out receipts, with ambiguous totals left blank or visibly flagged; target warm p95 extraction under 10 seconds on the actual server. Report counts as well as percentages, and assess cold start separately. These are acceptance targets, not current performance claims. If missed, compare direct PaddleOCR/preprocessing on the same set before adding an LLM or expanding scope.

### 2 Specify the contract before connecting clients

Document the final JSON schemas, state transitions, errors and examples in `docs/backend-api.md`, then generate TypeScript types. Proposed routes are multipart `POST /api/v1/receipt-scans` and JSON `GET /api/v1/receipt-scans/{id}`. POST includes stable operation/scan IDs, actor, client timestamp and image; it returns 202 with the persisted scan. Replays of the same request return the same scan; changed content with reused IDs returns 409.

The proposed result contains scan ID/revision/status, nullable merchant/item/amount/date suggestions, line-item suggestions, a formatted description, field evidence and warning codes. Money uses integer cents; uncertain values are null. Each line item may carry description, quantity as a decimal string, unit price and line total, with absent values left null. Recognition scores are evidence, not calibrated probabilities that a financial field is correct.

Document online-only confirmation, unsupported media, corrupt/oversized files, busy queues, worker timeouts, missing models, stale drafts, duplicates and canceled scans. Keep image access controlled and responses out of service-worker caches. Scanning produces no purchase or notification.

### 3 Add durable scan storage and execution

Add an additive migration for scan jobs: actor, image metadata/checksum, status, engine/model/parser versions, extracted result, revision, timestamps, attempts/lease, failure code and confirmed purchase ID. Proposed states: queued, processing, ready, failed, canceled and confirmed. Keep scan internals outside normal purchase sync; confirmed purchases and attachments use existing sync behavior.

Reuse validated immutable storage for the draft image. A small local worker claims jobs with short leases, performs OCR outside SQLite transactions, and persists results with lease/revision guards. Recover expired claims after restart; bound concurrency, queue size, attempts and execution time. Begin with one worker and no Redis/Celery dependency. Wire lifecycle into approved deployment tooling; ask before new machine-level service configuration.

Extend backup/restore to include unexpired or indefinitely retained images referenced by unconfirmed scans, not just purchase attachments. Apply the receipt photo retention policy above to canceled drafts as well. Avoid logging receipt text. Test backups while scans are pending and processing.

### 4 Implement conservative parsing

Keep the engine adapter separate from framework-free parsing functions and thin FastAPI routes. Normalize EXIF orientation using existing Pillow support, retain the original, and apply bounded preprocessing only when benchmark results justify it.

Group text using spatial coordinates. Rank explicitly labeled final totals; distinguish subtotal, tax, savings, tendered cash, change, balances and suggested tips. Never assume the largest number is the total. Use decimal parsing to integer cents; reject unsupported currency, ambiguous decimal formats and nonpositive totals under current purchase rules.

Extract line-item descriptions and their associated prices when supported by layout evidence. Keep discounts/tax/tips distinct and use arithmetic only as a consistency check; incomplete item recognition must not replace a printed total. Flag restaurant receipts with incomplete handwritten totals rather than guessing.

Generate a name using readable recognized text: a single reliable item description, otherwise `Purchase at {merchant}`, otherwise an editable `Receipt purchase` placeholder. Do not invent a product category. Suggest a date only when unambiguous; otherwise retain the visible current-date default for review. Format line items into the description. Never silently truncate beyond 4,000 characters: retain full extraction in the draft and require the user to edit the description or explicitly accept a shortened summary.

### 5 Make confirmation atomic and replay safe

Extend `purchase.create` with an optional receipt scan reference and expected scan revision, preserving old clients. Inside its existing transaction, validate that the scan is ready/unconfirmed, apply reviewed purchase fields through existing business rules, link the stored image as an attachment, mark the scan confirmed and commit normal audit/sync/notification records together. Reuse internal attachment validation; never accept a client-supplied filesystem path.

Require scan confirmation online initially; do not add it to the offline queue until dependencies and replay semantics are explicitly supported. Keep ordinary manual offline purchases working. Persist the operation ID and exact reviewed payload through timeouts so retry returns the original result.

Enforce one confirmation per scan even if two tabs use different operation IDs. Detect identical image checksums across scans and existing attachments and show the prior purchase before confirmation. Warn on same merchant/date/total for rephotographed receipts, but allow explicit override because legitimate repeat purchases exist. Check duplicates again at confirmation; exact-image overrides must be deliberate and audited. Define behavior for a previously deleted purchase; never silently recreate it on retry.

### 6 Build the capture and review flow

Add Scan receipt beside manual purchase creation. Offer mobile camera capture and a normal file picker fallback. Show preview, scanning progress, retry/cancel and recoverable errors. Keep API calls in `frontend/src/api/`, scan state in a composable/state module and presentation in Vue components.

Prefill the existing purchase form with suggestions, display the source image and warnings, and require the existing category selection. Make every suggested field editable. Do not overwrite edits if a delayed result arrives or the user switches profiles; bind each draft to its originating actor. Saving creates exactly one purchase with its receipt attached. Closing or canceling never records spending. Support resuming a persisted draft after refresh.

### 7 Verify the complete workflow

Test parsing against labeled fixtures and held-out photos. Test worker crashes, lease expiry, corrupt images, large dimensions, missing models, timeouts, duplicate uploads, concurrent confirmations, changed replay payloads, stale revisions, archived categories and profile changes. Assert no purchase exists before review and one purchase/attachment/notification set exists after successful confirmation or retries.

Run backend tests, generated-contract checks, frontend unit tests, lint and build. Add focused browser tests for capture/upload, review/correction, cancel/resume, failure/manual fallback, duplicate warning and exactly-once save. Verify existing manual/offline entry still works. Check backup/restore with draft and confirmed receipts. Test real Safari/iPhone and installed-PWA camera behavior; Chromium file-upload mocks cannot prove it.

Expected commands: `backend/.venv/bin/python -m pytest -q backend/tests`, `backend/.venv/bin/python tools/generate_api_types.py --check`, `npm --prefix frontend test`, `npm --prefix frontend run lint:check`, `npm --prefix frontend run build`, and the relevant Playwright/PWA configurations. Record actual commands, counts and unresolved failures during implementation.

### 8 Deploy the verified feature

Update functionality, API, operations and deployment docs. Under the standing deployment authorization, take and verify a consistent backup, retain previous application assets/backend and pinned OCR models, apply the additive migration, deploy the tested worker/application and verify HTTPS health and release bytes. Keep scanning disabled until model/worker readiness passes.

Verify the live UI with synthetic intercepted data and no production financial mutations. An actual receipt-to-database acceptance run requires an explicitly identified test record or user-driven household purchase. Preserve a rollback path that disables scanning and restores prior application behavior without destructively downgrading the database. Test compatibility of old application code with the additive schema and retain the backup for recovery.

## Planning verification

Created and switched to `codex/receipt-scan` from `master`. The initial sandboxed Git command could not write refs; the authorized elevated retry succeeded. Inspected project docs and purchase/attachment/contract code with `rg`, `cat` and `sed`; researched official OCR documentation. Only this plan was added. Existing untracked screenshots/test output were preserved. No commit, push, dependency installation, application change or deployment was performed. OCR accuracy, resource use, runtime compatibility and real-device capture remain implementation gates.

## Implementation decisions and verification

The user authorized implementation and verification step by step. The implemented save operation is `receipt.confirm`, wrapping existing purchase validation/creation inside the normal operation transaction, rather than changing `purchase.create`; this preserves old payload hashes and offline clients. Scan confirmation is online-only, while normal manual purchase entry remains available offline. The existing API service starts the bounded OCR worker; no new machine service is installed. Existing unclassified/manual image attachments are preserved; three-month retention applies to scanned receipt images.

Python 3.14 compatibility passed in a separate project-owned environment. RapidOCR 3.10.0/ONNX Runtime 1.31.1 and bundled PP-OCRv6 small detection/recognition plus the legacy angle classifier are pinned, with model checksums and license notices retained. Initial environment/model sizes are 382 MiB and 31 MiB. Thirty synthetic tilted/blurred receipt variations produced 30 exact totals and zero incorrect totals/abstentions, p95 whole-process time 1.754 seconds, peak child RSS 298,600 KiB. This verifies a constrained synthetic smoke set, not the proposed real-receipt accuracy gate. Real household receipts and physical iPhone/Safari capture remain acceptance checks.

See `output/receipt-scan/verification.md` for final commands, test counts, deployment result and limitations.

### Public receipt acceptance results — November 9, 2026

The user requested online receipt-image testing. The unchanged deployed extractor was evaluated on 12 preselected ExpressExpense receipt photos plus an independent Walmart example. Of 12 visible final totals, 9 were correct, 3 were blank and none were wrong; a separate unfilled-tip receipt correctly abstained. Merchant detection and line-item association also failed on several ordinary layouts. **The real-image extraction acceptance gate remains unmet; the feature must not be described as fully done.** These findings supersede any inference of broad reliability from the 30 synthetic examples. The application was not changed during this evaluation. See [case results, sources and remaining work](../output/receipt-online/report.md).

## Real-photo reliability follow-up

The user requested continued implementation after the public-image failures. The follow-up adds framework-free spatial matching, additional total/payment/gratuity handling, stricter separation of discounts and fees, date formats, currency cautions, and a required review acknowledgement. No OCR model/runtime dependency was changed. Successive randomly selected public batches exposed additional defects and became development/regression cases as soon as they informed changes; they must not be reported as untouched acceptance results afterward. The dataset contains repeated photographs of the same receipts, which further limits independence.

Recommendation scope is an editable **scan-and-review assistant** for ordinary printed receipts, with manual correction/fallback. The proposed 95% held-out exact-total target remains a proposed gate for a broader extraction-reliability claim, not permission to silently guess or reinterpret a test failure. The final report separates regression measurements, untouched results, optional/incomplete item extraction and physical-device checks. See [follow-up evidence](../output/receipt-online/follow-up.md).


Receipt camera entry — November 9, 2026 (confirmed): the Purchases + dropdown uses the same household-dropdown transition and sits flush against the button's bottom edge. Scan receipt automatically requests the rear-facing camera in a fullscreen view, with a shutter and bottom-left existing-photo picker. Captures and selected photos show a preview before Scan photo; Retake photo returns to the camera. Camera permission/unavailability errors retain library and native-camera fallback options. Streams stop on capture, close, backgrounding and component removal; late permission results are released. Browser permission is still required, and physical iPhone/Safari behavior remains a device acceptance check.

Removed the Resume a receipt UI and its explanatory copy, superseding earlier resume-entry requirements. Durable backend scans and their existing retention remain unchanged; reopening starts a fresh capture. The purchase form suppresses the two generic review/line-item notices while preserving concrete extraction-problem warnings, required review acknowledgement and photo-retention controls. No API, backend or dependency changes.


Receipt camera polish — November 9, 2026 (confirmed): camera preview fills the viewport with cover scaling instead of letterboxing, and captured JPEGs use a centered portrait crop (at most 3:4, matching a portrait viewport). Keep the whole receipt visible within the viewfinder; library images remain unchanged. Camera controls use PigPen's pink header, rose buttons, serif heading and theme surfaces. File-input cancel is stopped before it reaches the dialog cancel handler; an interrupted stream restarts when returning. Desktop pointer users see only Enter manually; primary coarse-pointer devices expose scanning (capability heuristic, not user-agent sniffing). Review checkboxes use inline flex labels, “I verified the receipt” and “Cancel”. No dependencies or API changes.


### Automatic capture feasibility (proposal, not implemented)

Automatic shutter is possible, but low camera motion alone cannot establish receipt presence or readable text. Proposed pipeline: detect a receipt-shaped document with all edges inside a safe viewfinder area; require sufficiently large text/receipt coverage, acceptable exposure and sharpness; compare successive frames for motion; then capture once after roughly one second of stable acceptable frames. Reset on movement, lost edges, glare or blur. Keep a manual shutter and preview/retake. A document detector can confuse other paper with a receipt, so receipt/text validation needs its own evaluation. No system can promise every printed character is readable merely from steadiness.

For privacy and server cost, evaluate low-resolution frames locally on the device; do not repeatedly upload camera frames to server OCR. A reliable detector/model and phone-specific thresholds require a separately evaluated implementation; no camera-analysis dependencies were added in this change. Validate moving/blurred/glare/cropped/no-receipt negatives as well as successful captures before enabling automatically. Remaining acceptance includes actual iPhone/Safari camera and picker behavior.

References: [file-input cancel bubbles when a picker is dismissed](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/cancel_event); [OpenCV edge detection](https://opencv.org/edge-detection-using-opencv/); [focus measure evaluation research](https://arxiv.org/abs/1604.00546). The proposed combined detector/stability policy above is an implementation recommendation, not a capability guaranteed by these APIs.


Receipt zoom and compact review — November 9, 2026: explicit zero shutter padding and equal minmax grid columns center both outer shutter and inner disk. Camera supports pinch, 1×/2×/3× presets and a 1–4× slider using a center digital crop; captured JPEG uses the same zoom. This does not claim native iPhone optical/ultrawide lens switching. Camera view disables browser pan/zoom with touch-action and local Safari gesture suppression; normal page zoom elsewhere remains unchanged. The reusable ReceiptPhotoPreview opens the existing image viewer from pre-upload and review screens; saved purchase attachments already use that viewer. The expiry note is 12px with a 4px gap beneath Keep photo indefinitely. No dependency/API/backend changes.

The supplied KFC receipt was run through the actual local OCR adapter/parser: merchant KFC, item Purchase at KFC, total 1588 cents, date 2024-11-21, three items 899/349/229 cents. “lelp” could not be reproduced from the attached file; no merchant alias/guess was added. The failing camera image would be needed to isolate that recognition error. Automatic receipt detection/capture remains proposed, not enabled. Manual shutter remains required.

Browser references: [touch-action](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action), [camera constraints and capabilities](https://developer.mozilla.org/en-US/docs/Web/API/Media_Capture_and_Streams_API/Constraints). Digital crop is the chosen portable implementation rather than an assumption of hardware zoom support.


Direct scanning and full-frame 1× — November 9, 2026 (confirmed): captured/selected images upload immediately and advance through OCR to the editable purchase form without a separate photo-approval/Scan photo step. The form offers Retake photo, which cancels that unsaved scan through the existing operation contract and opens a fresh camera at 1×. Retake is blocked during saving/replay and offline; errors remain visible in the form. Upload failures retain the file and idempotency key for Retry scan, with a retake alternative. Review and explicit Save purchase remain required. This change does not implement automatic receipt detection/shutter release.

Camera 1× now fits the complete source frame in a dedicated viewfinder between the header and controls, rather than cropping a landscape feed to a screen-shaped portrait. Image aspect ratio follows the actual feed; original width/height are preserved at 1×, and 2×–4× use a matching centered digital crop. This supersedes the earlier forced portrait image requirement to resolve the reported excessive zoom and preserve receipt edges. The app stays in a portrait-friendly full-screen layout but a landscape feed has surrounding space. Request resizeMode none where supported, without forcing an aspect ratio; browser/device lens selection can still limit the available field of view. Device camera is now available alongside the shutter to use native capture controls; ultrawide lens availability is not promised. No dependencies/API/backend changes.

Reference: [camera constraints and resizeMode](https://developer.mozilla.org/en-US/docs/Web/API/MediaTrackConstraints). The full-frame solution removes PigPen's extra cropping; physical iPhone lens selection and native picker behavior still require device verification.

Current implementation checkpoint (November 9, 2026): later confirmed UI requirements supersede the historical proposal-only notes above. Automatic capture is enabled using local receipt-shaped-paper/text, sharpness and motion heuristics; four sharp frames across 700ms are required. Manual capture remains. The 3:4 viewfinder and image crop match; no Device camera button or approval preview remains. Current controls are Hold steady, Cancel, Save, and Keep editing / Leave. The date is inline and purchase categories are parent-only. Three-month expiry with indefinite override and normal backup retention is implemented. Physical iPhone capture calibration remains unverified; heuristic detection and OCR require review.


Curled-receipt detection — November 22, 2026: the user reported both missed automatic capture and receipt-identification failure after using the shutter. Camera analysis now adapts its paper threshold to the surrounding brightness, measures ink against local illumination and counts text lines in narrow strips. This tolerates moderate fold shadows and curved text while retaining visible-edge, sharpness and four-frame/700ms stability checks. Server isolation adds a conservative curved-outline fallback for a complete, dominant neutral sheet with exterior contrast. It masks surrounding pixels white without forcing the outline into four corners. The existing quadrilateral path still handles ordinary flat paper; ambiguous scenes still fail. No new dependencies, model changes or API shapes. This is segmentation, not document dewarping; severely crumpled/occluded print and physical-phone behavior remain acceptance limitations.

Real-photo check — November 22, 2026: eight public ExpressExpense photographs selected for actual curls, wrinkles, folds and shadows expose limitations beyond the preceding synthetic checks. With unchanged deployed code and each original treated as a full camera frame, 0/8 triggered automatic capture under ideal steadiness. Manual-camera JPEG processing yielded two correct printed totals, five boundary rejections and one blank amount. The last case (BreadFish) passed isolation but lost its header/footer and returned an incorrect merchant; acceptance is not evidence of a complete crop. Original/library images also yielded only two correct printed totals. The new fallback recovered one genuine curved receipt (El Gran Mar de Plata, $5.35) previously rejected, but the problem is not solved. Framing and low resolution contribute to some failures; visible-edge examples also fail. No application changes or deployment in this evaluation. The sample is from a previously used public corpus, not an independent holdout or a representative accuracy estimate. Sources, original photos, expected amounts, camera decisions, OCR transcripts, output crops, commands and limitations: `output/receipt-real-curves/report.md`. Physical camera and the user's failing receipt remain untested.

Real-photo correction implementation — November 22, 2026: replace the white-paper silhouette and whole-frame edge density heuristics with local text-on-paper analysis, compact neighboring letter components, line evidence, stroke sharpness and the existing stability window. Visible paper borders are no longer mandatory; strong clipped text still inhibits automatic capture, and manual capture remains available. Preview analysis uses at most 480 pixels on the longer side and does not upscale small sources. Work is capped for very noisy frames. The 1× preview and saved photo now use the complete source aspect ratio, superseding the historical forced 3:4 crop; 1–4× zoom remains centered and matches the preview. This directly prevents the extra loss seen on square/landscape camera sources.

Server framing uses a permissive neutral-paper region only to trim a padded exterior rectangle. No silhouette masking or perspective warp is applied. When paper/background merge or the original is already closely cropped, preserve the complete image rather than guessing a crop. OCR then requires readable receipt/monetary evidence; existing review and failed-scan flows apply. Original attachments remain unchanged. Two parser fixes address explicit purchase-policy thresholds after a total and a printed tax-inclusive subtotal corroborated by net amount plus tax. These are constrained arithmetic/text rules, not invented amounts. No new dependencies, models, API shapes or database changes.

Regression fixtures are the original public photos in `tools/fixtures/receipt-photos/` with source attribution/checksums. Six additional photos were reserved for this revision's validation; their source corpus has been used in earlier parser development, so they are not a fully independent OCR benchmark. Final commands/results and deployment evidence will be recorded in `output/receipt-reliable/report.md`. Physical-phone acceptance remains open.

Real-photo verification and deployment completed November 22, 2026 in separate release `c039134f07f7193e`. Eight actual curled/wrinkled photographs now yield expected totals with preserved receipt pixels; seven capture automatically, one clipped low-resolution image requires manual capture. Six further photos meet expected amounts or deliberate abstentions. This is a regression set, not independent accuracy measurement; real phone autofocus/exposure remains to be checked. Full images, commands and limits: `output/receipt-reliable/report.md`. Frozen runtime/deployment instructions are in `docs/home-server-deployment.md`.

## Long receipt capture — December 14, 2026

In the receipt camera, tap for a single photo or hold the shutter at the top of a long receipt and move straight down at a steady distance with both sides visible. The camera matches overlapping sections locally and gives guidance when alignment is lost. Release with the bottom visible. After a lost match, hold again over the last captured section to continue, or start over. Only the completed JPEG goes to the existing receipt-scans upload endpoint. Review, confirmation, cancellation and attachment retention use the existing one-image contract. Capture progress is local to the open camera.

### Continuous panorama follow-up

A held shutter now samples arriving video frames, with a timer fallback. Alignment checks repeated item rows across the receipt and matches patches of print through small changes in camera angle, distance and exposure. Each accepted view is straightened into the coordinates of the first section before its new rows are appended. The camera keeps the capture resolution consistent if the video stream changes resolution at the same aspect ratio.

The joined receipt grows in the main camera window. A separate live inset guides the next movement. When the paper extends beyond the screen, the main window follows the newly captured rows. A gap pauses progress until common lines come back into view. A stalled camera offers a restart while retaining previously joined sections.

### Discounted items on multiline receipts — December 14, 2026

When the printed table has separate Description, Qty, Price and Total columns, product codes and Net Price rows, the reader groups each product from its code through its own net price. It uses the after-discount line amount for the editable description and preserves repeated products. A second local OCR pass widens narrow print and reduces fold shadows. If a name is unclear and the product code is legible, review shows the printed code with a prompt to check the name. Ambiguous prices can leave a partial list.

A printed subtotal can verify a unique sequence of observed net prices and item-level discount calculations. Each suggested item amount needs price evidence within its own product block. On a simple subtotal, tax and total slip, a conflicting total triggers another reading of the printed amount fields. If the conflict persists, review leaves the amount for manual entry.

A December 14 follow-up recovered a missing retail table on a second scan of the same sheet. The reader checks the four printed headings in column order and can tolerate a single misread letter in up to two headings when the product codes and net-price rows are present. Small print gets a magnified reading. A repeated product code can confirm a spelling only when that spelling is readable at every occurrence being matched. If the receipt prints a positive item count and the item list is empty, review prompts the purchaser to check the photo.

### Grocery sale prices and weighted produce — December 14, 2026

The reader associates “PRICE YOU PAY” with the immediately preceding product, allowing an intervening store coupon. Each occurrence keeps its own net price. When legible, the regular price and coupon must agree with the printed net amount. An unclear or conflicting sale price prompts review. A separate weight calculation is excluded so the produce appears once at the extended price.

On a receipt with this coupon layout the reader can recheck up to 12 damaged price cells locally. The crop excludes the adjacent tax code. At least three clear readings must agree with one another and with the digits in the original row. The reader never fills in a missing price by subtracting the other items from the charge.

### Motion blur on a repeat grocery scan — December 14, 2026

If the first grocery pass disagrees with the printed item count or the charge less tax, the reader can check up to 64 product rows on receipts with repeated store coupon and “PRICE YOU PAY” groups. It uses the local spacing of neighboring rows and the separate regular and sale price columns. Upright readings of each cell use the original pixels and a vertically sharpened copy. A missing label above a coupon gets a fresh reading of that location.

Only observed prices can enter the calculation. The reader accepts a complete sequence when exactly one combination matches the charge less tax and the number of products agrees with any legible item count. If it cannot verify the whole list, it can offer a longer partial list of individually supported items with a warning. No prices or product names come from previous purchases or other scans.

### Blurred sections during a sweep — December 15, 2026

The camera compares fine edges and broader contrast in matching lines across consecutive views. It favors the clearer view when joining them. A marked loss of fine detail pauses the join and leaves the last clear view in place. A stationary camera can supply the next clear exposure without restarting the sweep.

The local reader handles split store coupons and distorted sale labels. It uses the measured tilt to place name and price crops on the original image. Gaps of one to three rows are reread only when those positions explain the printed count exactly. The count supplies locations only. Each recovered row still needs readable product and price evidence.

For a limited set of blurred regions, the reader estimates directional motion and checks additional, locally restored copies of the print. These copies never replace the uploaded image. Conflicting spellings can be resolved using a complete alternate reading supported by the original label or repeated readings of a size word. Up to eight unclear sale groups get separate checks of the regular price and coupon cells. The difference is eligible only with a printed item count and repeated, unambiguous readings of both amounts. All candidates must still produce a unique sequence matching the charge less printed tax. The reader omits uncertain entries from a partial recovery and keeps the review warning.

### Finishing at the bottom and checking weak rows — December 15, 2026

Once the camera has joined a view containing the bottom edge, it can finish on release even if the live picture no longer overlaps the receipt. The edge check compares paper and background brightness across the center of the captured frame and requires the transition to line up across at least seven of nine samples. A short movement can capture the edge before the usual minimum travel distance. If the final view cannot be joined and the bottom is uncertain, the user can finish with the existing preview or resume. An interrupted gesture never submits automatically.

For repeated grocery sales, the reader checks the full distance between product and net price if a shifted coupon would otherwise create a second product. The optional retry uses the printed item count and revisits at most ten uncertain products. It can check the repeated label on a coupon, inspect a longer label up to its printed width, or read a word fragment separately to confirm a complete observed spelling. Shorter overlapping regions must agree on local motion before the reader tries another restoration. Repeated price readings still need a unique reconciliation. If that fails, the retry is discarded and the existing review safeguards apply.

### Crop camera scans to the paper — December 15, 2026

The camera traces both sides of the paper and any visible top and bottom edges. It uses a reduced frame to locate the outline, then clips the original camera pixels. Printed strokes, prices and shadows inside that outline retain their original detail. A single camera photo uses the same edge detection as a long scan.

During a sweep, the camera matches overlapping print and adds the accepted paper sections to a fixed-width vertical image. The growing preview and the JPEG sent for reading and attachment are drawn from the same sections. When the camera loses the sides of a previously detected sheet, it keeps the last accepted preview and asks the user to bring the edges back into view. A close-up can fill the frame. A contrasting surface helps the camera locate the edges.

### Patterned surfaces and wrapped item descriptions — December 15, 2026

The split camera keeps the same framing before, during and after a hold. For a sweep with both paper edges visible, the crop follows the consistent part of each edge, smooths small measurement steps and maps each horizontal row to the same width. The preview and saved JPEG use the same straightened sections. This is an estimate from the camera image. A flat sheet with its edges visible against a contrasting surface is still the easiest to isolate.

Parser v20 recognizes receipts that put an item code and two prices above a separate description. It checks column positions and vertical proximity, keeps each printed line total once, preserves repeated names and compares their sum to the subtotal. An unclear row or a mismatch prompts review. A clear shopping message or store web address can corroborate a misread Goodwill logo. Existing purchases and in-progress reviews are unchanged.

### Target receipt header — December 15, 2026

The local reader checks the top of the framed receipt for a solid center, light gap and dark outer ring in the proportions of the Target logo. It checks the pattern around a fitted ellipse to accommodate camera tilt and can read black or red ink. A match takes precedence over a department heading when suggesting the merchant. A scan still needs readable monetary text to reach review.

### Card sale slips with only an amount — December 15, 2026

Both scan acceptance and total selection recognize a high-confidence sale heading, card indicator, approval and one positive AMOUNT. A second price, tip field, separate total or reversal evidence disables this fallback. The existing currency and review checks still apply. A slip without products leaves the item list empty.

### Single photos on fabric — December 15, 2026

When a background has strong edges of its own, the single-photo camera also checks for a narrower sheet of neutral paper around the center of the frame. A small neighborhood vote filters out light threads. The camera uses this inner outline only when both sides are consistent and it substantially reduces the width. It clips the full-resolution frame before saving the JPEG. Existing attachments, library uploads and continuous sweeps are unchanged.

### Single-photo corners and shaded ends — December 15, 2026

The camera samples the paper near the center to estimate its color under the current lighting. It follows consistent side boundaries even when the width at mid-height is unchanged. This allows the camera to exclude a patch of fabric at one corner and detect a shaded bottom edge independently. Tinted paper and uncertain color outlines use the brightness detector. This replaces the earlier minimum width reduction check for single photos. The saved photo and the review image still use the same JPEG.

### Upright single-camera photos — December 15, 2026

When all four edges are clear, the camera estimates the angle of the printed rows, smooths both long sides and maps the sheet to a rectangle. It samples the original frame once per output pixel before JPEG encoding. The correction applies to both the photo in review and the saved attachment. If the paper is partly out of frame, the measurements conflict, or the input exceeds 12 million pixels, the camera uses the existing rotation and outline crop. This adjustment addresses tilt and taper. It does not detect upside-down content. Library uploads, long sweeps and old attachments are unchanged.

The phone performs framing, cropping and straightening with browser image processing. The local server reads the submitted JPEG with RapidOCR and ONNX Runtime, then Python rules turn recognized text into suggestions. No hosted model is called for scanning.

### Dim restaurant slips and separate cents boxes — December 15, 2026

A single camera photo can contain the edge of a second copy. If color matching fails in warm light, the camera can trace the bright area connected to the center of the frame. A shadow across paper that continues to the frame edge should leave the header visible. The local reader also accepts a smaller, rectangular, centered slip with clear long sides, even when it touches the top of an uploaded photo. Comparable sheets still require a retake. The OCR crop preserves the original upload.

The reader can check a faint Tip label between two aligned totals by reading it upright. For split handwriting, it checks the dollar and cents columns against the printed charge and the tip. A whole-dollar tip needs matching cents in the printed and final amounts. Clearly conflicting digits or an unresolved second total require review. Card processing labels such as “Chip Read” cannot supply the merchant. Only a fresh scan uses the new interpretation. Existing drafts, saved purchases, and continuous capture are unchanged.

### Manual receipt cropping — December 15, 2026

The browser retains the full single-shot camera frame in memory for the current scan, before digital zoom, masking or straightening. Automatic capture still uploads the processed photo. The editor starts with a rectangle around the detected paper on the original frame. Each adjustment samples that original, so widening the selection can recover edges even after several edits. Retaking, leaving, switching profiles or saving releases the frame. For library photos and long sweeps the available area is the selected file or completed stitched image. Old attachments cannot recover discarded pixels.

Applying the rectangle sends the selected area through the existing scan upload and status endpoints. A full library image within the upload limit can be reused directly. New crops up to two megapixels prefer lossless PNG to protect faint handwriting. Larger crops use JPEG with a 12-megapixel output limit. The existing 10 MiB upload limit applies. A manual shutter press with no detected outline opens the editor before the first upload.

The current review stays available until a replacement succeeds. A failed read lets the user adjust the selection or cancel back to the previous review. On success the app cancels the superseded scan, updates fields that still match the previous suggestions and keeps manual edits, category and photo retention choices. Approval of the details and any duplicate override must be given again. Only saving the reviewed purchase attaches the selected image. The API contract and draft retention policy are unchanged.

### Tap the receipt to crop — December 15, 2026

The preview is the only entry point to the crop editor. This supersedes the automatic editor opening on a manual shutter press with no detected outline. In that case the browser shows a scaled preview of the local frame and waits for the user to tap the photo and apply a selection before any upload. A failed scan or interrupted upload displays the selected image using a temporary browser URL. The preview releases that URL when it changes or closes. Tapping, resizing and canceling a selection make no scan request. Existing review, replacement and save behavior remains unchanged.

### Pale tabletops and merchant headers — December 16, 2026

For single camera photos the browser compares two paper color tolerances. A narrower fit can separate a pale tabletop from the sheet when the brightness is similar. It checks for a repeated color change along each side and keeps the wider fit if rows of dark strokes suggest it would lose print. The wider fit still supplies the ends when available to protect shaded headers and footers. Tap the preview to correct uncertain edges. This does not reprocess saved images, library uploads or long sweeps.

Parser v24 normalizes the merchant suggestion on fresh scans, including the misread heading “ALTAR'O STATE”. The local reader looks for the Chick-fil-A chicken head in the printed wordmark and circular badge without requiring legible brand lettering. It still needs readable receipt text to make a review. Faint, clipped or heavily distorted logos can be missed. Nothing changes existing purchases or pending reviews.

### Retail savings and add-ons — December 16, 2026

A “You saved” amount can appear between products and again below the payment. Parser v25 ignores that promotion in both places. A printed coverage tier such as $0–$9.99 needs a separate charge to become an item.

When the recognized items between Purchases and Purchase Subtotal do not add up, the local reader can reread that section once at the original resolution. The second reading must show the same purchase subtotal and item charges that add up to it. The taxable subtotal may cover only some products. Original tax, final total and payment rows stay in place. If the retry fails to reconcile, the first reading remains available for review. Rescan to apply this change to a photo. Existing drafts and purchases keep their original fields.

### Overlapping retail columns — December 16, 2026

Parser v26 removes standalone coverage ranges before pairing the reread product names and charges. A second pass may separate the Purchase Subtotal label and value. To confirm the first reading, an adjacent amount must match the original printed amount, vertical position and right edge. The observed item charges must still add up exactly. This check cannot supply a missing charge or override a different subtotal.

If only an add-on is readable and the section still fails that check, the review keeps the incomplete-item warning and uses the merchant-based purchase name. Clipped savings footers missing the initial Y are also recognized. Recheck every field before saving.

### Protecting receipt edges and reading small print — December 17, 2026

Still photos now keep a small margin outside the detected edges. The camera looks for print continuing across a shadow, crease or dark logo and checks for a gap before extending toward another slip. When it recovers an uncertain edge, it skips perspective correction. If the measured sheet covers at least 96% of the frame, the camera keeps the whole frame. This intentionally leaves a little more background in some photos. With no reliable outline, the shutter can still keep a local photo for manual adjustment. Tap the preview to edit the original. Continuous long-receipt capture is unchanged.

The server checks for rows of print beyond a dark end before trimming again. A dominant sheet in warm light can reach the text check even when its outline is irregular. A small-print retry enlarges and normalizes contrast once. It can replace the first pass only with a higher-scoring receipt reading. If both passes are readable and disagree on the amount, the first reading stays in place. The reader also accounts for sloping price columns and slightly overlapping bold words.

#### Public-photo regression results

Tested 142 labeled photographs from [ExpressExpense.com SRD](https://expressexpense.com/blog/free-receipt-images-ocr-machine-learning-dataset/) and 80 test scans from [ICDAR 2019 SROIE](https://huggingface.co/datasets/jsdnrs/ICDAR2019-SROIE), plus 80 generated perspective views of those scans on varied backgrounds with lighting changes. The photographs include similar layouts and copies. They are development examples, not independent estimates of future performance. All processing ran locally.

| Measure | Previous release | December 17 |
| --- | ---: | ---: |
| Automatic crops that cut into a labeled text box | 6 of 159 | 0 of 159 |
| Views held for manual cropping among 160 annotated views | 1 | 1 |
| Median paper area lost on the 79 automatically cropped perspective views | 2.05% | 0.06% |
| Median background share of those crops | 0.00% | 1.44% |
| Exact totals from original photos with a known amount | 100 of 129 | 124 of 129 |
| Exact totals after browser camera processing, counting manual cases as misses | 102 of 129 | 117 of 129 |

Crop scoring compared the browser mask and any perspective trim with the published text boxes in the original and transformed coordinates. The final automatic crops covered all 8,827 annotated boxes. The second group of 40 scans exposed a folded corner and was rerun after the full-frame safeguard. A box check cannot detect every bad crop. The restaurant photos lack box annotations and were checked separately with previews and amounts.

For direct uploads, five known totals remained blank. On the camera path, eight known totals needed a manual crop and four had no amount suggestion. Neither path suggested an incorrect total on this set. Among the 13 photos without a reliable reference amount, direct uploads left all 13 blank and the camera left 12 blank with one manual crop. Tests used existing manually read labels. Unchanged OCR results were reused where applicable, with changed crops and affected readings processed again.

For the first 40 SROIE scans, the browser-to-OCR test matched 4,710 of 5,074 reference words, up from 4,623. Recall went from 91.1% to 92.8% and precision from 90.5% to 90.9%. On their angled views, matches went from 4,190 to 4,327. Recall rose from 82.6% to 85.3% while precision slipped from 85.9% to 84.9%. This counts repeated uppercase alphanumeric tokens per image, ignoring order and punctuation. It measures readable words, not line order or item-to-price pairing. Always check the review before saving.

## Troubleshooting a missing item — December 18, 2026

Scan decisions are for backend troubleshooting only. The original Scan details panel has been removed from receipt review and saved purchases. On the server, use a read-only query against the matching scan ID to inspect the original decisions, independent of edits to the purchase. Scans made before parser 28 may have no decision history.

```sql
SELECT json_extract(suggestions, '$.parser_version') AS parser_version,
       json_extract(suggestions, '$.evidence.decisions') AS decisions
FROM receipt_scans WHERE id = :scan_id;
```

Compare a missing item's printed price with the numbered rows. A skipped amount can point to a rule such as an address match, an unclear name, or the end of the item list. An absent price can also mean recognition or layout grouping missed it. Row numbers refer to grouped scanner rows, so they can differ from printed line numbers. Scores describe how clearly OCR read the text. Even a high score can accompany a classification mistake. See the [scan decision contract](backend-api.md#receipt-scan-decisions--december-18-2026) for limits and storage.

Parser 28 separates the address check for priced item names from the merchant filter. It accepts a short quantity with descriptive words after the street suffix while still excluding street addresses ending at the suffix and common suite and unit designations. For a short logo heading, it checks for a more complete printed name supported by the stacked logo text or a business heading above the address. This change only affects new scans. Review remains required.

## Card slip over an invoice — December 18, 2026

Parser 29 checks whether a card slip and part of an invoice share the photo. A clear dollar amount between centered SALE and APPROVED headings defines the slip's width. The scanner can exclude a separate invoice header and one quantity/price pair when the figures align under their own column headings to one side. It then reads the merchant and charge from the slip together. The original photo still shows both documents.

If text crosses the boundary, another charge appears, or the slip fails the existing approval checks, the scanner keeps the full reading. A tip, reversal, unclear amount or unsupported currency can still prevent a suggestion. When the approved amount is accepted, the backend records it as the printed total. Existing drafts retain their original suggestions. Use **Retake photo** and choose the image again to run a new scan.

## Match the visible camera area — December 18, 2026

The camera measures the left pane before sampling the video. It uses the centered area that fills that pane, then applies digital zoom. This keeps hidden edges out of automatic detection, the still image sent for recognition, and the stitched preview and photo. If the screen changes size, the next frame uses the new proportions. A large change in proportions during a sweep still requires starting over.

## Recovering overlap after a quick move — December 19, 2026

During a held scan, the camera can join a farther-down view when roughly a third of the previous frame is still visible and the shared print matches. It checks nearby matches first and requires stronger agreement for a longer jump. When the scanner cannot add a section, the status under the previews says that the preview is paused and gives the next action. The captured receipt stays visible on the right and grows again when the scanner can match the next section.

The single-shot crop editor continues to keep the original frame locally. Its initial selection maps the detected paper back through both the viewfinder crop and zoom. When no outline is found, the preview and initial selection cover the visible area and wait for confirmation before upload. The photo library and server API are unchanged.

## Welcome headings, timestamps and scrolling — December 19, 2026

Parser 30 accepts a “Welcome to” prefix on a recognized brand heading. It reads an abbreviated month, day and four-digit year with or without a comma before the year. Invalid dates are ignored and conflicting dates still leave the suggested date blank. These changes apply to new readings, including retries. The API and review step are unchanged.

Opening a modal keeps the underlying page in place. If a scan or review needs more room than the screen allows, its contents can scroll independently. Closing the last modal restores page scrolling.

## Damaged dollar signs and item prices — December 19, 2026

Parser 31 recognizes additional misread subtotal headings and keeps them out of the product list. When a dollar price contains letters that resemble digits, the reader can recheck the price box on a simple receipt with a subtotal, tax, total and matching card payment. Two complete readings must agree on the price and preserve the printed cents. The items must add up to the subtotal, and the subtotal plus tax must match the final charge. A bare leading 5 in the subtotal can represent the dollar sign only when all those checks agree. A clear price with a dollar sign retains its leading 5.

When the damaged price cannot be verified, the description omits that item and the review warns about the missing price. The parser also handles faint quantities overlapping product names and can check a damaged brand heading against the store website printed on the same receipt. Existing reviews and purchases retain their data. To get a new reading from a review, choose **Retake photo** and select the image again.

## Register item quantities and settled balances — December 22, 2026

Parser 32 reads register receipts that print the product code and name above the quantity, unit price and line charge. It uses the printed line charges in the description and preserves repeated labels. Each quantity times its unit price must match the corresponding charge. The summed quantities and charges must also match the printed item count and subtotal.

A clear subtotal and sales tax, including a state abbreviation such as PA, can confirm the printed total when the card amount is detached from its label. A later zero balance means the charge is settled when those figures agree and there is no competing payment amount. Use **Retake photo** to apply the new reading to an existing draft.

## Handwritten tips beside preprinted rules — December 22, 2026

Parser 33 recognizes “Total with Tip” on restaurant payment slips. When the first readings of the tip box are unclear, the local scanner can reread the handwriting with less of the printed rule in view. It offers the final charged amount and a tip line only when the separately read check, tip and final amount agree in cents. Blank or conflicting fields still require manual review. For an existing draft, choose **Retake photo** and select the receipt again.

## Loyalty numbers beside sale prices — December 26, 2026

Parser 34 handles a loyalty number read between “PRICE YOU PAY” and the net price when the next row says “VIC CUSTOMER”. The printed shelf price minus the coupon must match the printed net price. Existing reviews keep their original suggestions. Choose **Retake photo** and select the same receipt to refresh them.

## Rewards earned — December 26, 2026

Parser 35 skips “You earned” messages with a reward amount when building the suggested item list and description. Existing reviews keep their original suggestions. Choose **Retake photo** and select the same image again to refresh them.

### Loyalty discounts — December 26, 2026

Parser 36 recognizes a minus sign before the dollar sign and excludes negative adjustments from suggested purchases. For a LOY row immediately after a product or its zero-dollar rewards marker, it uses the printed net price only when the regular price minus the printed discount matches it exactly in cents. The receipt's final total remains the charge. Existing drafts and saved purchases are unchanged. Choose **Retake photo** and select the image again for a new reading.

### Blurred register totals and return dates — December 27, 2026

Parser 37 treats “TUTAL” as a summary row. A matching card payment directly below it confirms the amount. If the row has low confidence and the numbers disagree, the scanner can suggest the card payment with a warning when the printed item count and sum of clear charges agree with it, with no competing payment or adjustment. Check the photo before saving. Full month names are recognized and return policy deadlines are excluded from transaction dates. Existing drafts retain their earlier readings. Choose **Retake photo** and select the image again to refresh them.
