# PigPen functionality

## 1. Product and release scope

PigPen helps a household allocate money each month, record purchases, track wish-list items, and approve proposed uses of shared funds. Initially two people share the app, with support for adding more users later. All household information is visible to every user.

Version 1 includes profiles, monthly budgets, income, recurring bills, starting savings, manual purchases, image attachments, wish lists, approval toggles, push and in-app notifications, and offline viewing and purchase/approval entry.

Automatic receipt/screenshot extraction and LLM suggestions are deferred. Future document extraction must run locally. There are no savings goals or other goal objects: budgets specify monetary allocations per category.

## 2. Profiles and identity

- On a browser/device with no selected identity, show existing profiles and an option to create a profile. Creating one requires a name and a pig avatar from a built-in selection.
- Remember the selected profile in that browser/device and open under it on subsequent visits.
- The profile screen supports switching users and adding profiles. No password or PIN is required in version 1.
- Adding a user automatically creates their personal category.
- Attribute purchases, wish-list items, requests, and approval changes to the acting profile.
- All data is public within the household. Profile selection provides attribution, not verified authentication.
- Offline queued actions retain their original acting profile even if the device switches users before synchronization.

**Proposed defaults:** allow name/avatar edits; require distinct display names to avoid confusion; archive users instead of deleting their history. Creating and switching to an uncached profile requires connectivity.

## 3. Monthly budget

There is one shared household budget with an individual personal allowance for each user. Users define how much money is allocated to each category for a selected month. Display allocated, spent, and remaining amounts, plus household totals.

Initial shared categories:

- Housing
- Food
- Gas
- Dates
- Savings
- Phone
- Car insurance
- Subscriptions (supports subcategories)

Each user additionally has their own Personal category, visibly labeled with their name. Users may create, rename, and archive additional categories. Archiving removes a category from new-entry choices while preserving its transactions and historical allocations.

Personal categories and shared expense categories with “Allow subcategories” enabled can contain user-defined subcategories, with one nesting level. Subscriptions supports subcategories by default. Users choose whether new shared categories allow subcategories, and can enable this later through category management. Each parent holds the budget; spending in its subcategories counts toward that budget exactly once. Subcategories have no separate allocations. Savings does not support subcategories.

**Proposed defaults:**

- Set allocations in a single household currency, initially USD.
- Use calendar months in the household timezone, initially America/New_York.
- Copy the previous month's allocations when initializing a new month, with an opportunity to edit them. Preserve past months independently.
- Do not roll unused category allocations forward automatically. Recorded savings persist across months.
- Personal subcategories classify purchases without separate allocations in version 1. The Personal parent holds the allowance.
- Retain the system-created Personal category for each active user; it may be renamed but cannot be archived independently of that user.
- Warn about overspending or allocations exceeding expected income, but allow the user to continue.
- Treat an unallocated category as zero allocated, making its spending visible as over budget.

Example: Alex receives a $200 Personal allocation. Purchases of $30 in Books and $20 in Hobbies leave $150 in Alex's Personal allowance.

## 4. Income, recurring bills, and starting savings

Users can enter income, recurring bills, and starting savings in addition to purchases and category allocations.

**Proposed version 1 behavior:**

- Income entries contain a description, amount, date, and attributed user. They contribute to actual income for their month.
- Expected monthly income can be entered separately to support planning before income arrives. Expected and actual income must be labeled separately and never added together.
- Recurring bill definitions contain a name, expected amount, category, frequency, next due date, and optional notes. Initially support monthly recurrence and configurable due days.
- Bills appear as upcoming commitments. Marking a bill paid creates or links one purchase; the bill definition itself is not spending.
- For due days that do not occur in a month, use that month's final day.
- Starting savings is a dated opening amount recorded once, not new monthly income.
- Savings allocations represent intended contributions. Record actual contributions and withdrawals separately; do not count a savings contribution as both an expense and a savings movement.
- Show recorded savings as opening savings plus contributions minus withdrawals. Label it as manually tracked savings, not a bank-verified balance.

Account connections, reconciliation, debt management, and comprehensive account balances are outside the defined first-release scope.

## 5. Purchases and attachments

Users enter an item/service, amount, and category. The app records the acting user and current date automatically, while allowing the transaction date to be corrected. Purchases can be browsed by category and month; Personal purchases can also be filtered by user and subcategory.

**Proposed default fields:** required item/service, positive amount, category, purchaser, and transaction date; optional merchant and free-text description. Description can hold receipt line items. Purchase details show attachments, description, and any linked approval or recurring bill. Support editing and deleting an incorrectly entered purchase while retaining an audit event.

One receipt represents one total purchase. Version 1 lets users attach receipt photos or bank screenshots and enter their totals and descriptions manually. It does not extract transactions from images. Offline image uploads are not required in version 1; users can save the purchase offline and attach images after reconnecting.

Future extraction must run on the home server, propose a total and relevant details, and require review before saving. If available, line items belong in the expandable description. Extracted dates can replace the default transaction date after review. Duplicate-import detection and multi-transaction bank screenshot behavior must be specified before extraction ships.

**Proposed attachment defaults:** accept JPEG, PNG, and WebP up to 10 MB per file; preserve originals until explicitly deleted; allow removal of an attachment without removing its purchase. Split transactions, refunds, payment-account tracking, and recurring income are not yet specified.

## 6. Wish lists

Each item contains a name, price, description, and optional link, and records its owner and creation time. All users can view household wish lists. Creating an item notifies the other users. Wish cards show the item/service name on the left and price on the right in a shared row, with both fonts 30% smaller than the previous card layout. Long names wrap within the left side. Tapping anywhere on a wish card opens its detail view. The list has no separate View wish or Ask for approval buttons; Ask for approval is available in the detail view.

**Proposed defaults:** the creator manages the item; support active, purchased, and archived states. A wish-list item may be used to prefill an approval request or purchase, but neither is created automatically. Marking an item purchased does not itself record spending.

## 7. Shared-fund approval requests

Users may explicitly submit any proposed purchase for approval, whether or not it already fits a category. A request contains an item name, estimated price, description, optional link, requester, and optional proposed category.

The other user controls an approval toggle. Turning it on approves the request; turning it off removes approval. Each accepted change sends a notification to the other user. The requester cannot approve their own request.

Approval does not create a purchase or reserve money. A user explicitly records the actual purchase and links it to the request. The actual amount and date can differ from the proposal. This is a household agreement workflow; the app cannot prevent spending outside the app.

**Proposed defaults requiring confirmation:**

- For more than two users, one approval from any active non-requester is sufficient. Each reviewer has their own toggle; the request is approved while at least one eligible reviewer has theirs on.
- Notify all other active household profiles about new requests and accepted toggle changes, even when another reviewer's approval keeps the overall request approved.
- An off toggle means "not approved by this reviewer," not a separate rejected state.
- The requester may cancel a request. Changing its price, item, or substantive description clears approvals and notifies reviewers.
- Once linked to a recorded purchase, retain the final approval history and make the toggles read-only.
- If a purchase has no suitable category, select or create one before recording it.
- Changes to a submitted request and its cancellation require connectivity in version 1.

## 8. Notifications

Provide both an in-app notification inbox and browser push notifications for:

- New wish-list items.
- New approval requests.
- Approval toggled on or off and resulting approval changes.
- Budget limits reached or exceeded.
- Comments.

Push requires the device/browser user's permission. In-app notifications remain available if permission is denied or push is unsupported. Users can open a notification to its associated record and mark notifications read.

**Proposed defaults:** support plain-text comments on wish-list items and approval requests, since comment notifications were requested. Notify other household profiles when a comment is added. Notify once per category/month for reaching its allocation and once for exceeding it; an allocation edit alone does not trigger spending alerts. Notify all active users for shared-category limits and the allowance owner for Personal limits.

Push subscriptions are associated with the profile currently selected on that installation. Switching profiles reassigns future push delivery for that installation. Notifications already displayed by the operating system may remain visible. Multiple devices may subscribe for the same profile.

Push delivery depends on browser/platform support and network access; it is not a guarantee that another user saw a request. Avoid financial details in push previews by default.

## 9. Offline use and synchronization

- After an initial online visit, show previously loaded data with a last-synchronized indicator.
- Permit offline purchase entry, approval-request creation, and approval-toggle changes on cached requests.
- Clearly distinguish queued changes from server-confirmed records. An offline approval displays "pending sync" and does not count as a shared confirmed approval.
- Retry synchronization on reconnect, app foregrounding, and explicit user action. Background synchronization may improve delivery where supported but is not required for correctness.
- Preserve the original purchase date and acting profile when uploading queued actions.
- Send notifications only after the server accepts the associated action.
- Never create duplicate purchases or notifications because an operation was retried.
- If another user changed the same approval while a device was offline, require review against the current request instead of silently overwriting it.
- Keep a failed or conflicting action visible with an explanation and a retry, revise, or discard option.

**Proposed default:** budget, profile, recurring-bill, wish-list, comment, and attachment mutations require connectivity in version 1. Offline purchase edits/deletions are also deferred; new purchases and approval actions are the guaranteed offline writes.

**Confirmed December 18, 2026**. After an initial online visit, the Budget editor can save expected income and category allocations for the selected month without service. This supersedes the proposed connectivity requirement for `budget.set`. The Budget page shows the device's saved amounts and their sync status. Further edits can replace the same profile's unsent changes for that month. PigPen syncs on reconnection or when reopened with access to the server. If the shared budget changed in the meantime, the saved amounts remain available for review alongside the latest shared values. Category management still requires connectivity.

## 10. Decisions still open

The user confirmed the main requirements. The following unanswered details have proposed defaults above and can be revised before implementation:

1. Currency, allocation carryover, and whether Personal subcategories need individual allocations.
2. Required purchase fields and support for refunds, split purchases, and payment accounts.
3. Expected-income planning, bill frequencies, and savings movement behavior.
4. Multi-user approval aggregation, request revisions, and post-purchase toggle behavior.
5. Comment placement, budget-alert thresholds, and notification recipients/preferences.
6. Attachment limits/retention, backup retention, and home-network versus remote access.

These are working design choices, not blockers to documenting or starting the app. Receipt extraction and LLM advice remain explicitly deferred.

## 11. Avatar customization assets

Confirmed November 6, 2026: pig avatars support independently swappable hats, glasses, optional eyelashes, bandana colors (including no bandana), and flat background colors. The initial [layered SVG asset pack](../assets/avatars/pig-v1/README.md) includes a standalone customization preview. Its particular styles and palette are initial artwork choices. Profile UI integration, persistence, and the frontend/backend contract are not implemented by this asset work.

## 12. Backend implementation decisions

Confirmed during backend implementation on November 6, 2026: use USD and America/New_York, copy prior-month allocations without carrying unused funds forward, allocate Personal allowances only on parent categories, and require approval from every other active household profile. These confirmations supersede the earlier corresponding proposals, including the one-reviewer approval proposal in section 7. All other proposed behavior retains its stated status.

The actual financial database and its attachments/backups/private configuration must be separate from the source checkout and GitHub. The backend enforces external runtime paths and separate environment registration. See [implemented API contract](backend-api.md), [operations and recovery](backend-operations.md), and [verification gates](backend-progress.md). Profile avatar choices are persisted by the API; frontend integration remains future work.

## 13. Recurring budget and empty states — November 7, 2026

Confirmed: budgets automatically continue from the latest earlier saved plan across months, with monthly edits retained as overrides. This supersedes the manual previous-month copy behavior in sections 3 and 12. Expected income also continues; actual spending and unused money do not. See the API contract for inheritance details. All empty collections use the shared pig illustration and “Nothing here yet” copy. Narrow-screen filters must stack without overlapping native date/month/select controls.

## Profile entry screen — confirmed November 7, 2026

On devices without a selected active profile, show a separate entry screen with the stacked PigPen logo, “Choose or create your profile”, the existing profile cards and Add profile action. Hide the app header/menu, desktop sidebar and bottom navigation until selection. Selecting or creating a profile enters the application. Remember the selection locally for subsequent launches; an inactive/missing selection returns to entry. This clarifies the original profile-selection requirement without changing attribution or the API contract.

## Budget allocation units — November 8, 2026

Confirmed request: below expected income in Edit budget, provide Dollars and Percentages tabs. Switching automatically shows the equivalent value for each category; save both amount and percentage.

Implementation choices: percentages use expected income, display two decimal places, and convert to cents with half-up rounding. Switching views keeps exact cents unchanged. Income changes preserve allocated dollars and recalculate percentages. Zero income preserves amounts and disables percentage entry until a positive income is entered. Over-budget allocations remain allowed. These calculation choices are documented behavior rather than additional user-confirmed requirements.

November 8, 2026 confirmation: notifications must be accessible at the top of the app and use real browser/OS push delivery. The header bell opens the recipient inbox with an unread count; the inbox also exposes device push opt-in. Permission remains an explicit device action.

November 8 correction: “at the top” means a temporary incoming-notification banner, not a persistent header bell. Keep the bell, inbox link and unread count in the household dropdown. Show a tappable, dismissible top banner for new notifications while using PigPen; retain OS push for background delivery. Lower the mobile navigation row toward the screen bottom. This supersedes the earlier persistent-header interpretation.


Notification permission onboarding — November 8, 2026 (confirmed request): ask users to enable notifications on first entry. Implementation choices: display the prompt after household/profile selection when push is configured and the service worker is ready; request browser permission only from the Enable notifications button. Not now/Escape dismisses it for this browser installation, with later controls in Settings. Existing granted/denied permission is respected. iPhone Safari shows Home Screen installation guidance; that dismissal does not suppress the installed-app prompt. Unsupported browsers retain the inbox. No JSON contract changes.

Notification settings explanation (confirmed request): label push controls with their purpose and explain that alerts contain a generic message without amounts, purchase details or other financial information; users open PigPen for details.


Category display order — November 8, 2026 (confirmed): Personal categories and their subcategories appear at the bottom of category lists throughout the app, including dropdowns. Shared and Personal groups retain their saved household order internally; children follow their parent. Personal-last takes precedence over older saved orders. Spending breakdowns retain descending spending within each group. No financial records or API shapes change.

Wish deletion — November 8, 2026 (confirmed request): swipe left on a wish card to reveal an iPhone-style Delete action, then ask for confirmation before deleting. Implementation choices: preserve existing owner-only management; provide Delete wish in the detail dialog for keyboard/desktop access; retain history via a tombstone, and require connectivity.


Category dropdown consistency — November 8, 2026 (confirmed): every category dropdown must preserve the exact relative order shown in Manage categories. Forms may omit ineligible entries (such as Savings or archived categories); omission must not reorder the remaining categories. Placeholder options are not categories. Shared ordering comes from the common category selector, with Personal last and children after their parent.

November 8, 2026 confirmed notification wording update: show who did what in phone push alerts, the inbox and incoming banners, including item names when relevant (for example, `Alex just added "Switch 2" to the wish list`, `Sam submitted "Lawn chair" for approval`, `Sam added a purchase: "Lawn chair"`). Send new purchase alerts to other active profiles. Exclude financial numbers such as amounts, prices, balances and percentages; preserve numbers within item names. Do not include descriptions, merchant information or comment bodies. This supersedes the earlier generic-only notification preview/settings wording. Existing historical notifications can keep generic text.

Approval interaction confirmation — November 8, 2026: request cards share the wish-list summary layout and expose details and discussion inline. Requesters have Edit on the right and swipe-left Delete with confirmation. Reviewers have Deny on the left and Accept on the right. Deny opens a confirmation containing a required reason text box; submitting closes the request as Denied and keeps the attributed reason in the card discussion. Denied requests remain available under All requests. Purchased requests preserve their linked history and cannot be deleted.

Approval comments follow-up — November 8, 2026: comments are excluded from inline card information. A top-right comments icon displays the current comment count. Clicking the card or icon opens the full view with the complete discussion and comment entry; requesters can edit or confirm deletion there. Existing requester swipe deletion and reviewer Deny/Accept remain. This supersedes the earlier inline-discussion presentation, with no new API or migration.

Approval denial visibility — November 8, 2026: the filters are Open requests, All requests, My requests, Approved requests, Denied requests (in that order). Denied requests includes denied items. Deny sits directly left of Approve. Details identify the requester and status once, with no repeated reviewer waiting list; the denial dialog includes the required reason without repeating the item question. The requester receives an item-specific denial frame on the next Approvals visit, with View request opening the reason/discussion. First-view tracking is stored per household/profile on this device; notices persist for the current visit until dismissed and are omitted on subsequent visits/reloads. Denials synchronized while the page is already open also show a frame. Notification inbox state remains independent. No schema change.

Confirmed November 8, 2026: an author can double-tap their own wish-list or approval comment to open a small “Resend notification?” popup with Yes and No. Yes sends a fresh notification to everyone else (other active profiles); No dismisses without sending. No explanatory UI copy is required. The original comment stays unchanged.

Confirmed list ordering — November 8, 2026: purchases display newest transaction date first (newest creation time breaks same-date ties); approvals display newest request first, including filtered views. Wish-list owners can drag wishes before/after other wishes and save the order across devices, with arrow-key support.

Shared wish order — November 8, 2026 (confirmed, supersedes owner-only reordering): all active profiles can change the order of all wish-list items, including across owners. One order is shared across devices. Owner/status filters preserve hidden items' slots. Wish editing/deletion remains owner-only.

Receipt scanning — November 9, 2026: implemented local camera/file scanning for JPEG/PNG/WebP receipts. Purchases → Scan receipt extracts suggestions for name, merchant, date, final total and line items; the user reviews/edits them and selects a category before saving one purchase with its photo attached. Ambiguous totals stay blank. Scans can be resumed, discarded or retried; duplicate receipts/purchases require explicit override. Manual purchase entry and offline saving remain available. Scanning/confirmation require connectivity to the home server.

Confirmed receipt retention: scanned photos expire three calendar months after initial server storage, with Keep indefinitely available during review and in purchase details. Purchase records and descriptions remain. Live cleanup preserves shared referenced images and existing unclassified/manual uploads. The user confirmed normal historical-backup retention. This implements the previously deferred receipt extraction scope; bank screenshot extraction, PDFs, refunds/splits, automatic categories and LLM advice remain outside this change. Real household accuracy and physical iPhone capture remain acceptance checks; see [verification](../output/receipt-scan/verification.md).

### Receipt review safeguard — November 9, 2026

Receipt scanning prefills an editable purchase draft. Before saving a scanned draft, explicitly confirm that the amount, currency, date and details were checked against the source photo, including handwritten changes. Unclear totals require manual entry; line items can be incomplete. The existing three-calendar-month scanned-photo expiry and Keep indefinitely override remain in effect, and ordinary backup retention may retain older copies as approved.

## Budget insights

The Home dashboard shows spending highlights for its selected month using confirmed purchases and effective budget allocations. Household members can ask for allocation advice, compare months, or inspect matching purchases. OpenAI uses a shared server key. Questions and follow-ups stay in the current tab session and clear when the profile or budget month changes. Suggestions are advisory. Pending purchases participate after sync.

Sir Pennysworth can record a purchase from a typed message or a voice call. “Record a $35 gas purchase” saves gas for $35 under Transportation for today when that category is available. A clear request saves directly under the selected profile. If he needs a detail resolved first, he asks in the same conversation and waits for the answer. His save confirmation links to the purchase. See the [advisor purchase contract](backend-api.md#recording-purchases-through-the-advisor).

## Monthly category inclusion — November 22, 2026

Confirmed: add or remove categories for the selected month; label the action **Remove**, without archive terminology or an archived-category screen. Preserve historical allocation/spending and cross-month analysis through shared category identities. Purchase entry offers the selected transaction month's categories, including when backdated. Its final option is **Other**, with a required **Please explain** field stored separately from the description. Existing purchases keep their category after removal.

Implementation defaults: establish an independent setup when a month gains budget, category or financial activity; unestablished months preview the latest preceding setup. Freeze elapsed months before editing inheritance. Removal retains existing allocations/spending but omits that category's allocation from subsequent unestablished months. Re-adding reuses identity; name search offers existing matches without listing every removed category. Removing a parent also excludes its children from choices. Personal parents and Other are protected. Shared names/hierarchy/order are not historical snapshots. See [contract and migration details](monthly-categories.md).

## Shared budget wheel — December 24, 2026

Confirmed. Use the approved two-view editor with one draft, explicit lock states, undo and a hard income ceiling. Dragging a divider exchanges money between unlocked neighbors. Lock & split shares a change across the other unlocked categories. The Buffer occupies the unassigned part of the wheel. This supersedes previous guidance allowing plans above income. Actual purchases may still exceed a planned amount.

Implementation choices. Locks travel with the household plan. Existing categories start unlocked, except removed allocations which remain read-only. Existing plans above income require a deliberate rebalance or an income correction before saving. Preserve exact dollar and percentage inputs, category ordering and removal under the editor's expandable details. Keep the user's existing amounts when increasing income and put the difference in Buffer unless it is locked. Never modify a historical plan on read.

## Lock & split editing — December 24, 2026

Confirmed. The budget editor uses Lock & split alone. Retire the adjustable wheel from the editor. Support pressing and holding a category to select several for a joint increase. Tapping the dollar amount lets the user set a fixed value. The existing monthly save, income limit and undo rules still apply.

Implementation choices. Keep the overview chart for reading. Apply the same dollar change to each selected category and redistribute the balance proportionally across unselected, unlocked categories, including an unlocked Buffer. Selection is temporary. Setting a fixed amount locks it in the draft. An explicit edit can update that amount while it stays locked. Use the existing monthly allocations and lock list for persistence.

## Fixed income percentages — December 24, 2026

Confirmed. In Lock & split, show a directly editable percentage immediately to the right of each dollar amount. Allow the user to fix the category by percentage.

Implementation choices. A fixed percentage follows changes to expected income. A fixed dollar amount stays constant. The two choices replace each other. Preserve the chosen percentage to two decimal places with the shared monthly plan, including Buffer. Existing locks remain fixed in dollars.

Requests ordering — New wishes appear first, newest to oldest, above the saved shared order. Manual reordering remains available. Approval requests appear by most recent creation or current positive approval activity, including in filtered views. Stale or withdrawn votes do not raise a request.
