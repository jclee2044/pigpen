# Backend JSON contract

Implementation contract, November 6, 2026. The backend is a single-household service. Profile selection provides attribution, not authentication. Only expose it to trusted household devices; public Internet access is not configured.

## Confirmed decisions

The user confirmed USD, America/New_York, copying the previous month's allocations without carrying unused money forward, allocations only on Personal parents, and approval by **every other active profile**. These supersede earlier proposals where inconsistent. Production financial databases, attachments, secrets, and backups must be outside the Git checkout. Source, migrations, dependency locks and synthetic fixtures belong in Git.

Other implemented working choices remain revisable: distinct profile names; archival preserves history; positive purchases; monthly recurring bills clamped to month end; JPEG/PNG/WebP uploads up to 10 MiB; seven-day retry backoff cap; comments on requests/wish lists. Backup destination/retention, remote access, hostname and certificates require deployment decisions. No OCR, AI, bank integration or authentication is implemented.

## Wire conventions

- Base path `/api/v1`; JSON fields use snake_case.
- Money is an integer in minor units (100 = USD 1.00); floats, booleans and negative purchase amounts are rejected.
- UUID strings identify records and operations; clients generate IDs before offline creation. Dates are ISO `YYYY-MM-DD`, months `YYYY-MM`, event times timezone-aware ISO timestamps normalized to UTC.
- Mutable records expose integer `revision`, timestamps, and `deleted` tombstones. Archived records remain readable but cannot receive new entries.
- Errors: `{ "error": { "code": "...", "message": "...", "details": ... } }`. Invalid input is 422; unknown ID 404; stale revision/idempotency conflict 409. Conflict details contain the current record. Errors and logs never echo financial request bodies or subscription secrets.

## Writes: one operation executor

`POST /operations` accepts `{ "operation_id": UUID, "entity_id": UUID, "actor_id": UUID|null, "client_time": timestamp, "kind": string, "data": object }` and returns `{ "operation_id": UUID, "result": object }`. Pydantic/OpenAPI provides the exact discriminated union for each kind. Repeating an identical operation returns its original response. Reusing an ID with different content returns 409. Deduplication records are retained, including after deletions.

Kinds: `household.initialize`, `user.create`, `user.update`, `category.create`, `category.update`, `budget.set`, `purchase.create`, `purchase.update`, `purchase.delete`, `income.create`, `income.update`, `income.delete`, `savings.create`, `savings.delete`, `bill.create`, `bill.update`, `bill.pay`, `wishlist.create`, `wishlist.update`, `wishlist.delete`, `request.create`, `request.update`, `request.cancel`, `vote.set`, `comment.create`, `notification.read`, `installation.select`, `subscription.set`, `subscription.disable`.

Only household initialization and profile creation permit a null actor. Other commands require an active actor. Initializing the household explicitly precedes profile creation. Profile creation atomically creates its Personal category. The server records each write, deduplication outcome, audit event, change-log entries, and any notification/outbox records in one transaction. A failed command changes none of them.

Updates/deletes require `expected_revision`. Votes additionally require `request_revision`; votes use explicit `approved: true|false`. Each reviewer has an independent vote revision (0 before the first vote). Substantive request changes invalidate previous approvals. A linked purchase requires the current request revision, confirmed approval from all other active profiles, and an unlinked open request. Approval does not reserve money. Offline client support covers purchase/request creation, vote changes and monthly budget edits through `/operations`.

## Reads

`GET /runtime` returns `{ "environment": "production"|"development"|"test" }` from the server's validated configuration, with `Cache-Control: no-store`. It identifies the connected data source without exposing private paths, credentials or household values. It does not initialize storage or replace `/health`; clients may omit its optional source label if unavailable and continue using the existing data/sync contract. Production UI labels this source **Live data**, with connection/offline state shown separately.

`GET /health` reports process/database readiness without household data. GET `/household`, `/avatar-options`, `/users`, `/categories`, `/purchases`, `/income`, `/savings`, `/recurring-bills`, `/wishlist-items`, `/approval-requests`, `/comments`, `/notifications` expose household records. Collections accept `limit` (1–100), `offset`, and documented optional month/category/owner/target/recipient filters. Responses are `{ "items": [...], "limit": n, "offset": n }`. Tombstones are omitted from ordinary lists. `GET /records/{resource}/{id}` returns one record from a fixed allowlist, never arbitrary database tables. Request detail includes current approval status and reviewer votes.

`GET /budget-months/{month}` returns allocations, spending, Personal rollups, income, savings contributions, savings balance, planned unallocated income, and totals. A purchase's transaction date determines its month. Parent/child purchases are counted once. GET `/bill-occurrences?month=...` derives upcoming monthly occurrences; only recorded payments count as purchases.

## Synchronization

`POST /sync/push` accepts `{ "operations": [...] }` (up to 100) for purchase/request creation and votes, in client dependency order. Each operation commits independently; responses preserve order with either the original result or an actionable error. Retrying a previously accepted operation always checks deduplication before current entity state.

`GET /sync/pull?cursor=0&limit=100` returns `{ "changes": [{ "cursor", "resource", "record" }], "next_cursor", "has_more" }`. Records are snapshots at the recorded revision, including tombstones. The cursor advances only through returned changes. No change-log pruning in v1. `GET /sync/snapshot` reads all synchronized records and its cursor from the same read transaction. Household data and active-profile attribution remain separate on the client.

## Attachments and notifications

`POST /purchases/{id}/attachments` is multipart (`operation_id`, `actor_id`, timezone-aware `client_time`, `file`). The server validates decoded image format/size, generates the storage name and checksum, and returns metadata. GET `/purchases/{id}/attachments`, GET `/attachments/{id}/content`, and DELETE `/attachments/{id}?operation_id=...&actor_id=...&expected_revision=...&client_time=...` manage attachment metadata. No offline upload guarantee. Filenames are never used as paths. Deleted/orphaned files are retained until an explicit future cleanup policy so backups cannot lose referenced objects.

Notifications are created from committed changes. The outbox stores recipient IDs; delivery rechecks the current installation/profile binding. Minimal push payloads contain only a notification ID and app link. The worker retries transient failures, disables expired subscriptions and persists attempts; HTTP push is at-least-once, and clients should replace displayed notifications using the stable notification ID as a tag.

`GET /push-config` returns `{ "enabled": boolean, "public_key": string|null }`. The public key is URL-safe base64 of the uncompressed P-256 public point; private credentials are never returned. Missing key/contact disables browser registration; invalid configured keys return a generic 503. Clients explicitly request permission on a user gesture, subscribe through the service worker, then send `subscription.set` with the existing installation/subscription revision. Disable the server subscription before unsubscribing the browser. Push links resolve only notifications belonging to the currently selected profile; selecting another profile rebinds future delivery.

## Runtime configuration and recovery

`PIGPEN_ENV=development|production|test`, `PIGPEN_DATA_DIR=/absolute/path`, optional `PIGPEN_VAPID_PRIVATE_KEY` and `PIGPEN_VAPID_SUBJECT`. Production rejects data directories inside the source tree. No implicit production path, no production fallback for tests, and no database creation/migration on import or application startup. Run migrations explicitly before serving. Development uses synthetic data in a distinct configured directory. Tests explicitly configure temporary storage.

The CLI provides migration, snapshot backup, restore into a new directory, and one-shot outbox delivery. Backup combines SQLite's online backup with referenced attachment objects and a checksum manifest. Restore refuses an existing target; VAPID/private configuration is managed separately and never added to a repository or backup manifest. Backup retention and service/HTTPS installation remain operator decisions.

November 7 confirmation: seven daily and four weekly full backups at the private external destination are now approved as policy. `backup-scheduled DESTINATION` implements that policy in a new, dedicated environment-registered root. It verifies current snapshots before pruning only its recognized expired snapshots. Service installation remains a separate approval; see [home-server-deployment.md](home-server-deployment.md). `vapid-keygen /absolute/private/new.pem` explicitly creates a private P-256 key outside the checkout and refuses an existing file.

Plan edits may retain an existing archived category allocation unchanged, preserving historical plans. New or changed amounts on archived categories remain invalid; new-month copying includes only active categories.

## Built frontend serving

Optional `PIGPEN_STATIC_DIR=/absolute/path/to/frontend/dist` mounts the built Vue app after API routes. Static and private data directories must not overlap. Browser routes fall back to index.html; unknown API routes and missing assets remain 404. HTML/service worker require revalidation; hashed assets are immutable. The service worker caches only the built public shell, never API responses. Household records and pending operations use the separate IndexedDB transaction layer.

## Recurring budget defaults — November 7, 2026

Confirmed: assume the same plan across months; no manual copy action. A month without a saved plan uses the latest earlier saved plan (including expected income), even across skipped months. Only active categories inherit allocations. Months before the first plan remain unbudgeted. An explicit monthly plan, including an empty plan, overrides inheritance; edits preserve other saved months. Spending, income receipts and savings movements stay dated to their actual month; unused funds never roll forward.

`GET /budget-months/{month}` calculates effective inherited totals without writing a plan. Its `budget` remains null until that month has its own saved record. Snapshot clients derive the same fallback from budget-month and allocation records. `budget.set` with omitted/null allocations initializes from the latest earlier plan; explicit allocations override this fallback. The UI pre-fills effective expected income and allocations when editing. JSON shapes and revision rules are unchanged.

Offline budget editing, December 18, 2026. The client stores the existing `budget.set` envelope with the month, expected income, complete allocations, original actor and cached budget revision. A new month uses a client-generated entity ID and revision 0. The client may replace an unsent edit of the same month. Once a request may have reached the server, it replays the same envelope and operation ID. The server keeps its existing rejection rules for stale revisions, competing first saves and invalid allocations. The client retains rejected values for review against the latest shared budget and submits any reviewed replacement with the current revision and a new operation ID.

Avatar eyewear extension, November 7, 2026: `avatar.glasses` remains a manifest-listed string ID (for example `rounded-tortoiseshell`). Existing IDs remain valid and unchanged. `/avatar-options` glasses entries add `shape` and `frameColor` metadata for separate presentation controls; these fields are not profile fields. Shape/color variants are explicit allowed IDs, with `none` omitting the layer and `original` preserving each style’s original color. No schema migration or additional profile field is required.

Shared category order — November 7, 2026: `category.reorder` targets the household ID with `{ "expected_revision": <household revision>, "category_ids": [<top-level category UUID>, ...] }`. IDs must be unique, existing nondeleted top-level categories (up to 500). The supplied subset comes first; omitted categories retain their prior order and new categories follow the stored order. It atomically updates `household.category_order` (a UUID string array), advances the household revision, and emits the ordinary household sync record. Active household members can reorder any top-level category, including Personal parents. Standard revision conflict and operation-id deduplication apply. Archiving, amounts and category ownership are unaffected. Pointer drop and keyboard movement save this shared preference independently of unsaved budget amounts. Migration 0007 adds an empty order for existing households.

## Allocation amount/percentage editor — November 8, 2026

Confirmed request: the budget editor has Dollars and Percentages tabs directly below expected income, and persists both equivalent values. Implementation contract: Each allocation persists `amount_minor` and nullable `percentage_basis_points` (100 = 1.00% of expected income). `budget.set` continues accepting dollar amounts; the domain service derives and stores percentages on every save, including income-only edits and inherited plans. Snapshot allocation records include the new field. Existing records are backfilled by migration 0008. No new dependencies or request fields are needed.

Both views represent the same allocation: entering a percentage rounds the corresponding dollar amount to the nearest cent; percentages display to two decimal places with half-up rounding. Switching tabs alone preserves exact cents and never reapplies a rounded percentage. Changing expected income preserves dollar amounts and recalculates percentages. At zero income percentages are undefined (`null`), and percentage entry is disabled with guidance to enter income. Allocations above 100% remain allowed. Archived allocations retain their dollar amounts and stay read-only. The tab choice is editor state, not a change to the household plan.

## Category rename and restore — November 8, 2026

The existing `category.update` command accepts `{ "name": "Category name", "active": true, "expected_revision": 1 }`; `active: true` restores an archived category and `name` renames it without changing its ID, purchase links or saved allocations. The current revision is required. Personal categories remain editable only by their owner; Personal parent availability follows profile management. The Budget page exposes these existing operations through Manage categories. No new endpoint or schema is required.


Category hierarchies — November 8, 2026 (confirmed request): Subscriptions is a shared expense parent that allows subcategories. New shared expense categories offer an optional subcategory capability. One nesting level and parent-only allocations apply to both shared and Personal categories; child purchases roll up exactly once.

Contract before client integration: category records include `allows_subcategories: boolean`. `category.create` adds optional `allows_subcategories` (default false) and accepts expense children with `parent_id` pointing to an active, top-level expense parent with that flag enabled; expense `owner_id` stays null. Children cannot themselves allow children. Personal ownership rules remain in force and Personal parents always allow children. Savings cannot have children. `category.update` accepts optional `allows_subcategories`; omission preserves it for older clients. Disabling is rejected while any nondeleted child exists, including archived children. Parent links/kind/owner are immutable. Archived parents block new child entries and purchases until restored.

Migration 0009 preserves existing categories/references, enables Personal parents, and adds Subscriptions to existing households (or enables an existing shared top-level Subscriptions category). It publishes ordinary category change records so connected clients see these changes. Household initialization includes Subscriptions. This supersedes the earlier Personal-only hierarchy restriction.

Wish deletion — November 8, 2026: `wishlist.delete` uses the standard operation envelope with `entity_id` set to the wish ID and `data: { "expected_revision": number }`. Only the active owner may delete (403 for another profile); stale revisions return 409. The result is the revised wish with `deleted: true`, propagated through sync (including snapshots) and omitted from ordinary lists. Replaying the same operation returns the original outcome. Comments/history and independent approval requests/purchases remain intact. Online-only; no schema change.

Category deletion entry points — November 8, 2026 (confirmed request): Manage categories supports swiping left to reveal Delete, and Edit category offers Delete category. Both require an explicit confirmation. They use the existing `category.update` command with the saved name, `active: false`, and current `expected_revision`, matching deletion from Edit budget. This archives the category; past purchases and saved budgets remain, future months skip it, and Manage categories can restore it. Personal parents cannot be archived here; Personal children remain owner-only. No new API or schema is needed.

### Descriptive notification previews — November 8, 2026

November 19, 2026: the encrypted Web Push `title` field is now a short string chosen by the server from the stored notification kind. Titles distinguish new wish-list items, purchases, approval requests, request updates, cancellations and denials, approvals granted and removed, comments, and category budgets reached or exceeded. Comment nudges use the comment title and retain their existing body wording. Unknown kinds and payloads with no usable title display “PigPen”. The preview body and remaining payload fields follow the contract below.

Confirmed update superseding generic-only previews: new notification records expose `message: string` (older records may have an empty/missing message). The server snapshots a plain-text message at event creation using only the acting profile's name, action, and relevant item/category name. It excludes structured amounts, prices, balances, percentages, merchants, descriptions and comment bodies. Digits in names such as “Switch 2” remain intact. Older notifications retain their existing generic labels.

The encrypted Web Push JSON contract is `{ "notification_id": string, "url": "/notifications", "tag": string, "title": string, "body": string }`. `body` is the same server-generated notification message, or a generic fallback for legacy records. The client displays the approved title and body fields. Existing recipient checks, stable tags, retries and same-origin deep links remain. New `purchase.created` notifications go to other active profiles only after committed purchase creation, including purchases linked to approvals; replaying an operation creates no duplicates. In-app inbox/banner use the persisted message with legacy label fallback. Comment notifications describe who commented and the target, without revealing comment text.

Approval card actions — November 8, 2026: `request.delete` accepts `{ "expected_revision": number }` and tombstones a request owned by the actor; linked/purchased requests cannot be deleted. `request.deny` accepts `{ "expected_revision": number, "reason": string }` (trimmed, 1–4000 characters). An active profile other than the requester can deny an open request. Denial atomically closes it with status `denied`, adds an attributed discussion comment containing the reason, and notifies other profiles without exposing the reason in push previews. Both operations are online-only, revision checked, audited, synchronized, and replay safe. Denied requests cannot be approved, edited or purchased; history remains accessible through All requests. Migration 0011 extends the request status constraint; it preserves existing records and foreign keys. Requester deletion preserves comments and prior audit history.

Comment notification resend — November 8, 2026: `comment.resend` uses the standard operation envelope with `entity_id` set to the existing comment ID and `data: {}`. Only its original author may resend (403 otherwise); the comment and its non-deleted wish/request must exist (404 otherwise). This online-only command returns the unchanged comment and atomically creates fresh `comment.created` inbox/outbox notifications for every other active profile, using existing private preview rules. It creates no comment or comment revision. A new confirmed resend uses a new operation ID; retries reuse the original ID and cannot duplicate notifications.

Comment nudge wording — November 8, 2026: confirmed `comment.resend` notifications use “[Actor] nudged you about a comment about the [item]”, substituting the acting profile name and wish/request item name (without brackets). Existing `comment.created` kind, recipient rules, replay safety and private-preview allowlist remain. This message appears in inbox/banner and encrypted push body. Original comment creation retains its existing wording; prior persisted notifications retain their snapshots.

Wish-list ordering — November 8, 2026: `wishlist.reorder` targets the owner's user ID with `{ "expected_revision": <user revision>, "item_ids": [<wish UUID>, ...] }` (up to 500 unique, nondeleted wishes belonging to that owner). Only that owner can reorder. Supplied wishes come first, omitted wishes retain their stored order, and new wishes follow in creation order. The operation updates `users.wishlist_order` (UUID array), increments the user revision, and propagates through ordinary user synchronization. Standard conflict and replay rules apply; online-only. Migration 0012 initializes existing profiles with an empty order. Filtering displays a subsequence of this order; moving filtered wishes preserves hidden wishes' slots.

Shared wish-list ordering — November 8, 2026 (supersedes owner-only ordering above): any active household profile may reorder any nondeleted wishes, across owners. `wishlist.reorder` targets the household ID and accepts `{ "expected_revision": <household revision>, "item_ids": [<wish UUID>, ...] }` (up to 500 unique IDs). The operation updates `household.wishlist_order`, advances the household revision, and emits its sync record atomically. Supplied items come first; omitted items retain their stored order and new items append in creation/ID order. Filters retain hidden items' slots when reordering visible wishes. Migration 0013 preserves the prior visible per-owner ordering as the initial shared sequence. Conflict, audit, replay and online-only rules remain. Cached older clients may still target a user ID with its user revision and owner-only item subset: any active actor may do so; the operation updates that legacy user order and merges it into the corresponding slots in the current household order atomically. Wish editing/deletion permissions remain owner-only.

## Receipt scans — November 9, 2026

Implementation contract before client integration. Scan one JPEG/PNG/WebP (existing 10 MiB/25 MP limits), online, using local OCR. `POST /receipt-scans` accepts multipart `operation_id`, `actor_id`, timezone-aware `client_time`, `file`; its stable operation ID also identifies the scan. Returns 202 with a scan; identical retries return it, changed actor/file/time under the same ID returns 409. `GET /receipt-scans?actor_id=UUID` lists up to 50 recent unconfirmed drafts, and `GET /receipt-scans/{id}` resumes one. `GET /receipt-scans/{id}/content` serves its unexpired image with no-store. Scan responses include id, revision, actor_id, status, suggestions, error, created_at, expires_at, keep_indefinitely, expired_at and purchase_id; filesystem keys are not returned. Suggestions include item, merchant, amount_minor (nullable integer cents), transaction_date, description, line_items and warnings. Total evidence is stored only on the server. Missing/ambiguous amounts require manual entry. States: queued, processing, ready, failed, canceled, confirmed. At most one OCR process runs; jobs have a recoverable lease and bounded attempts, duration and queue capacity. Scan reads never create purchases or notifications.

For a restaurant payment slip, the scanner checks the pre-tip charge plus the entered tip against the final total in cents. A confirmed positive tip appears once in `line_items` with `description` set to `Tip` and in the editable purchase description. The suggested `amount_minor` already includes the tip. Blank or conflicting payment fields require review. Suggested gratuity percentages do not produce tip items.

New online-only operation kinds use the existing `/operations` envelope and replay guarantees:

- `receipt.confirm`: entity_id is the new purchase UUID; data contains `scan_id`, `expected_revision`, `keep_indefinitely`, `allow_duplicate` (default false) and `purchase` with the existing PurchaseCreate fields. Validates originating actor and ready scan. Commits purchase, attachment, scan confirmation and existing audit/sync/notifications atomically. Same scan cannot be confirmed twice. A matching receipt image or merchant/date/amount produces 409 `receipt_duplicate` with purchase IDs unless explicitly overridden. As of December 24, 2026, both checks only return purchases still in history. This supersedes the earlier rule that included deleted purchases. Canceled or abandoned drafts never count. Removing a photo removes that image match, but the purchase details can still match.
- `receipt.cancel` and `receipt.retry`: entity_id is scan ID; data `{expected_revision}`. Only the originating actor can mutate drafts. Retry is available only for failed jobs and resets bounded attempts.
- `receipt.retention`: entity_id is scan ID; data `{expected_revision, keep_indefinitely}`. Active household profiles can change confirmed receipt retention; draft changes are owner-only. Expired images cannot be restored. Turning the override off restores the original expiry.

New attachments expose nullable `receipt_scan_id`, `expires_at`, `expired_at`, plus `keep_indefinitely`. Ordinary/manual attachments retain their existing policy. Receipt expiry is three calendar months after initial server storage (UTC, clamped month end). Daily cleanup expires metadata and deletes unprotected image objects, preserving purchases and descriptions. Shared image bytes remain while any nonexpired/indefinite reference needs them. The content routes deny expired access even before cleanup. Existing backups retain copies until normal retention expires (user confirmed); new snapshots omit expired image references. Backup/cleanup/storage share a file lock. No existing unclassified attachment is automatically deleted.

### Receipt extraction review refinement — November 9, 2026

Receipt suggestions remain advisory. The review form now requires an explicit acknowledgement that the amount, currency, date and details were checked against the photo before a first save. A retry replays the previously reviewed payload. This is a presentation safeguard; the `receipt.confirm` JSON schema and its atomic/idempotent behavior are unchanged.

The local adapter retains token coordinates and confidence internally. Framework-free layout matching pairs price rows and text rows in reading order, allowing unmatched modifiers and prices. Parser versions identify updated interpretation rules; OCR confidence is not a calibrated financial accuracy probability. Recognized final-total labels, split receipt totals, corroborated payments, printed gratuities, zero settled balances and conflicting totals are treated separately. Missing/ambiguous values remain null. Dates use US month/day ordering for numeric dates and 2000–2099 for two-digit years. Currency hints can force manual USD entry, but an absent currency hint does not establish USD: the reviewer must verify it. Handwriting and foreign-currency conversion are not supported guarantees.

Line items are optional suggestions formatted into the editable description, not a reconciled item ledger. Unit/extended-price rows use the rightmost recognized amount. Discounts, tax, service charges and tender are excluded where recognized; missing or unreliable items are flagged, and implausibly large item sums are omitted. No purchase is created until confirmation. Existing ready drafts keep the parser version that generated them and receive the same required review in the updated UI.

Receipt isolation refinement (November 9, 2026): OCR first isolates a dominant light-paper quadrilateral or recognizes an already tight neutral-paper-bordered scan. Surrounding pixels are excluded when a boundary is found. Uncertain boundaries return the existing failed status with a retake instruction; no purchase is created. Original photo retention is unchanged. No endpoint/schema changes. Detection cannot prove arbitrary printed content belongs semantically to a receipt.

Receipt parser v10 (November 9, 2026): explicit dollar amounts with a two-digit comma decimal (OCR punctuation confusion) are recognized; ordinary thousands separators remain supported, and unmarked comma numbers remain untrusted. Generic Product/Service rows are no longer treated as service charges. Placeholder address and transaction headings are excluded from merchant candidates. No JSON contract changes; genuine conflicting totals still require manual entry.

## Budget assistant



The response also includes `checks`, an ordered array of short, server-written strings describing the budget or saved analysis loaded and any additional record lookups performed. For example, `["Loaded the December 2026 budget.", "Found 3 purchases matching “tea” in December 2026."]`. These describe observable actions only. The client measures elapsed request time and displays the checks in a collapsed disclosure for typed and spoken questions. Older responses and saved voice sessions may omit this field.

## Receipt parser refinements

Receipt isolation follow-up (November 22, 2026): a complete, dominant, gently curved neutral-paper outline may also pass isolation when all sides have sufficient background contrast. The OCR copy masks pixels outside that outline white; original attachments stay unchanged. Existing scan statuses/errors, review requirements and retention apply. This does not flatten warped text or guarantee receipt semantics.

Receipt preservation update — November 22, 2026: image framing now trims only a clear exterior rectangle with padding. It never masks the paper silhouette or perspective-warps curled paper; uncertain or already close boundaries retain the full photo. The OCR adapter checks for readable receipt text and monetary evidence before returning suggestions. Missing readable text uses the existing failed status and generic read/retake message. No endpoint, schema or client JSON changes. Camera 1× preview/capture preserves the actual source aspect ratio; zoom uses a matching centered crop. Amount parsing ignores explicit purchase-threshold policy text and accepts a printed tax-inclusive subtotal only when a high-confidence net amount, tax and subtotal reconcile exactly; missing tip and unsupported-currency safeguards remain.

## Monthly categories and Other — November 22, 2026

Confirmed: category inclusion belongs to a month; UI actions say **Remove**, with no archived list. This supersedes global category archival and the active-only inheritance rules above. See [the monthly-category JSON contract, migration rules and safeguards](monthly-categories.md). New `category.include` commands change monthly membership with revision checks; `category.create` accepts month/revision. Global availability changes through old `category.update` commands are rejected with `update_required`. Existing names, ownership, hierarchy and ordering remain shared. History retains allocated/spent categories independently of membership. Purchase choices use the transaction month; unchanged historical purchase category/month pairs remain editable. The synchronized `category-months` resource freezes inherited plan amounts and income when a month is established.

Purchase payloads and records include `category_explanation`, default empty for old records. The protected Other category is always available as the last purchase option and requires nonblank explanation text. Receipt confirmation uses the same validation. Bills and approval proposals require a specific category; recorded purchases may use Other. Migration 0015 preserves original financial rows and adds month snapshots plus the explanation column. Legacy operation hashes remain replayable. Rejected offline purchases remain on the device, with an explicit Add category and retry purchase action retaining their original actor, date and operation ID.

Receipt parser v11 also accepts a slightly lower-confidence printed total when both trusted subtotal-plus-tax and cash-minus-change calculations agree exactly. It does not invent a missing total. This receipt change ships separately from the monthly-category contract above; see the active runtime/release instructions in `docs/home-server-deployment.md`.

## Local receipt parser versions 14–27

Receipt parser v14 uses discounted line totals for recognized multiline retail tables. Each occurrence remains a separate entry in the existing `line_items` array and editable `description`. An unclear name can appear as `Item <printed code>` with a review warning. An unresolved conflict between a simple printed subtotal, tax and final total leaves `amount_minor` null. The existing upload, review and confirmation contract applies. A fresh scan uses the installed parser version.

Receipt parser v15 keeps the same response shape. It recognizes discounted product tables with minor OCR errors in their column headings. An empty item list and a legible printed item count produce a message in the existing review warnings.

Receipt parser v16 uses the printed “PRICE YOU PAY” for the adjacent grocery item in `line_items` and `description`. It excludes separate weight rates and store coupon rows. Conflicting sale amounts can leave an item out with a review warning. A generic balance still requires one matching trusted card payment. A lower-confidence balance label also requires a clear, separate amount token. The JSON contract and review flow are unchanged. A new scan uses the updated parser. Existing reviews and saved purchases retain their original data.

Receipt parser v17 rechecks incomplete grocery scans locally. It can report both the printed and recognized item counts in `warnings`. A complete recovery requires a unique sequence of observed prices matching the charge less printed tax. A partial recovery includes a review warning. A particularly faint balance label requires a clear price, one matching card payment and a separate reading of the charge on the payment slip. The response shape and existing purchases and reviews are unchanged.

Receipt parser v18 can reread blurred grocery rows and exclude damaged spellings of “PRICE YOU PAY” from product descriptions. A net price may also come from separate, repeated readings of the regular price and its own coupon when the printed count agrees and only one set of supported prices reconciles with the pretax amount. A gap in the total alone is never price evidence. These updates apply to fresh scans. The JSON fields, confirmation flow and existing reviews are unchanged.

Receipt parser v19 handles a misread coupon prefix and a shifted coupon row. When a printed count supports the layout and the first recovery remains incomplete, a bounded local retry can check the weak rows. It accepts a replacement list only when all labels are readable and one sequence of supported prices matches the amount before tax. Existing review warnings and JSON fields still apply. Finishing a panorama sends one ordinary image through the existing receipt-scan endpoint.

Receipt parser v20 recognizes a two-line Item and Description heading with separate quantity, price and total columns. Each code row can supply the printed line total for the name immediately below it. Duplicate descriptions are preserved. A separate store reference on the receipt can confirm a noisy Goodwill logo. These changes apply to new scans. Existing reviews, saved purchases, photo retention and the JSON contract are unchanged.

Receipt parser v21 recognizes the Target bullseye in the header of a readable receipt. The review suggests `Target` in `merchant` even when the first readable heading names a department. The existing purchase naming rule uses `Purchase at Target` when the scan has zero or multiple recognized items. A single recognized item keeps its product name.

Receipt parser v22 can suggest the sole printed AMOUNT on an approved card sale without a TOTAL. The existing review fields and confirmation requirements are unchanged.

Receipt parser v23 handles restaurant slips with separate handwritten dollar and cent fields. It suggests the paid amount only when the printed charge and tip reconcile with the independently read final total. The tip appears once in the description and is already included in the amount. A cropped slip with only card details can have a null merchant and the editable name “Receipt purchase”. The JSON schema, review and confirmation behavior are unchanged.

Receipt parser v24 recognizes `Altar'd State`, `Uniqlo`, `Chick-fil-A` and `Goodwill` and maps a recognized Savers heading to `Unique` in the editable `merchant` suggestion. A Chick-fil-A header logo can supply the merchant without readable brand text. The same merchant is used in generated “Purchase at …” names. A single recognized product retains its item name. No JSON fields or confirmation rules changed.

Receipt parser v25 excludes “You saved” promotions from suggested items and trailing charge checks. On receipts with a Purchases section, the reader can retry missing line items against the printed purchase subtotal. A separate coverage price range is excluded from the charge. Unexplained larger amounts after the total still require review. The JSON fields and confirmation rules are unchanged.

Receipt parser v26 can verify a purchase subtotal that splits across overlapping text boxes during the second reading. It strips add-on arrows and rotated coverage ranges. An incomplete Purchases section falls back to the merchant-based name even if only one add-on was read. Existing drafts, saved purchases, response fields and review requirements are unchanged.

Receipt parser v27 recognizes abbreviated subtotals, tax and total due on one line, and corroborated drive-through amounts. A closed check without a total can use a single payment when the printed food charge plus tax and the card tender both match it. If the reader detects unsupported currency, it withholds both the amount and USD-formatted items. Unclear charges still require manual entry. The JSON fields, confirmation step, existing reviews and saved purchases are unchanged.

## Incremental cache validation — December 18, 2026

The existing snapshot and pull endpoints accept an optional `X-PigPen-Cursor` header. Pass `start` on a snapshot to request an opaque `cursor_token` in addition to the existing JSON. Send that token with the matching cursor on a pull. A successful opted-in pull includes the token for `next_cursor`. Tokens identify the change at that position so a restored and subsequently edited history can be distinguished even when its numeric cursor has caught up. An unknown or mismatched position returns the existing HTTP 409 `cursor` error. Recover using a fresh snapshot while retaining pending operations. Tokens are separate from profile or access control. Clients omitting the header receive the original JSON. Clients with a legacy cache refresh it once from a snapshot when online.

## Scanned receipt storage — December 18, 2026

The upload contract, endpoints and JSON fields are unchanged. The client can continue using the local photo for review, zoom and recropping. OCR and failed-scan retries read the original upload. After a scan becomes ready, confirmed or canceled, the server may store a smaller grayscale WebP. This supersedes earlier statements that the stored photo always matches the upload byte for byte. Keep indefinitely controls expiry and applies to the stored image.

The scan and its purchase attachment share the same stored object. Use the returned content type, filename, byte size and attachment checksum for the current representation. A storage update preserves the scan revision so a review in progress can still be confirmed. An existing attachment receives a new revision through normal sync. Upload replay and duplicate detection retain the original upload identity. Manual purchase uploads, which can include bank screenshots, are unchanged.

## Receipt scan decisions — December 18, 2026

**Backend only.** Successful scans from parser 28 onward store `suggestions.evidence.decisions` with `total_lines` and `suggestions.parser_version` in the private receipt scan record. The browser receives only `item`, `merchant`, `amount_minor`, `transaction_date`, `description`, `line_items` and `warnings` inside non-null suggestions. This also applies to draft lists, existing scans, revision conflicts and replays of older operations. This supersedes the initial exposure of evidence through the scan API. No diagnostics endpoint is exposed.

The following example describes the stored decisions before edits. Older records can lack this field. Confirmation, expiry, sync and purchase fields are unchanged.

```json
{
  "merchant_source": "repeated_header",
  "merchant_row": 4,
  "row_count": 15,
  "rows": [
    {"row": 7, "reason": "item", "amount_minor": 425, "item_index": 0, "score": 0.98},
    {"row": 8, "reason": "address", "amount_minor": 125, "score": 0.93}
  ],
  "truncated": false
}
```

Merchant sources are `recognized_brand`, `repeated_header`, `header` or `missing`. The merchant row is null for brand rules or missing names. Row numbers are one-based after layout grouping and wrapped-price joins. The first 150 decisions cover priced rows and recovered items. Unpriced text generally has no entry. A table can supply several items on one row. Optional `item_index` points into the original zero-based `line_items`. Optional `score` is the OCR row score from 0 to 1, not a probability of correctness. Amounts are optional integer cents and omitted for unsupported currency. Reasons describe accepted items, discounted or table prices, filtered candidates, and summary fields. The trace stores no raw labels, card identifiers or OCR payloads. It stays with the existing scan suggestions after photo expiry and never becomes part of the purchase description.

Receipt parser v31 excludes damaged subtotal headings from suggested products. On a simple card receipt, a local reread can restore a damaged line price when the item list and printed amounts reconcile. Otherwise an uncertain item price can be omitted with a warning. The scan endpoints, response fields and confirmation requirements are unchanged.

## Shared budget editor — December 24, 2026

The income cap supersedes the earlier permission to overallocate. For every new `budget.set` the server sums integer cents after resolving omitted allocations and restoring amounts on removed categories. A total above `expected_income_minor` fails atomically with HTTP 422, code `budget_income`. Zero income permits only zero allocations. Earlier saved plans and successful operation replays retain their original amounts. The remaining income is a computed Buffer, never a purchase category or a savings movement. The client applies the cap before queuing an offline edit.

The request may include `budget_locks`, a list of unique top-level category UUIDs and optionally the literal `buffer`. A supplied list replaces the locks. Omission or null retains existing applicable locks for compatibility with older clients. An empty list unlocks everything. Locks constrain automatic editor adjustments, not user permissions. Saving new amounts and locks together uses the existing budget revision and operation ID semantics. The category-month record in snapshot and change responses carries `budget_locks` alongside category membership. Treat absent fields as empty. New months inherit the source month's applicable locks, including when established before a budget is saved. Moving money, locking and undo are draft-only until Save. Migration 0019 adds a JSON list with an empty default to category_months. It changes no financial amounts.

## Fixed income percentages — December 24, 2026

`budget.set` may include `percentage_locks`, an array of objects such as `{"category_id":"buffer","basis_points":1250}` for 12.50% of expected income. Each ID is unique, is in `budget_locks` and identifies an included allocation or Buffer. A lock without a matching percentage is fixed in dollars. Each share is an integer from 0 through 10000, with at most 10000 in total. An explicit array replaces the previous targets. An empty array clears all percentage targets. Omission or null preserves the targets for categories that remain locked. A client changing a percentage lock to dollars sends the full updated list.

Allocations remain integer cents. A percentage target must match the submitted amount (or computed Buffer) within less than one cent. This accommodates indivisible cents without permitting over-allocation. Invalid targets fail atomically with HTTP 422. The editor splits leftover cents by largest remainder, and shows the chosen rate even if the amount rounds. The existing `percentage_basis_points` on allocations still describes the actual amount. The new target list is part of the category-month snapshot and change stream. Months inherit applicable targets, and removing a category freezes its historical amount in dollars. Migration 0020 adds an empty JSON list without changing prior allocations or locks.

Requests display ordering — The client presents wishes absent from the saved household order newest first, followed by the saved order. Reordering still uses the existing shared endpoint. Approval cards are ordered by the latest of request creation and a positive vote on the current request revision, using existing vote timestamps. No JSON contract changes are needed.

### Advisor conversation history on llm-impl

For the advisor-enabled installation, `POST /api/v1/advisor/ask` and
`POST /api/voice/sessions` accept up to 16 prior messages (eight exchanges)
in chronological order. Each history entry has `role` (user or assistant)
and `content` (1–6000 characters). An assistant entry may carry the optional
`purchase_id` UUID from a successful save. Omit it on user messages.
The server checks the current purchase and purchaser before linking back.
History supplies context only. A saved purchase ends the pending request.
Corrections point to the existing purchase for manual editing and do not
return a new save ID. No new conversation storage is introduced.
