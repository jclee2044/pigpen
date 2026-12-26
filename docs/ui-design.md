# PigPen UI design reference

Direction 01 was accepted as the visual reference on November 6, 2026. Use these static mockups to guide the first UI implementation.

- [Full-size review gallery](../design/ui-v1/index.html): desktop and mobile views of Dashboard, Purchases, Budget, Wish lists, and Approvals, plus separate notification-list examples. Open the HTML file in a browser.
- [Overview image](../design/ui-v1/overview.png).
- [Design notes and rebuild instructions](../design/ui-v1/README.md): confirmed direction, sample data, provisional behavior, and verification limits.

![PigPen desktop and mobile design overview](../design/ui-v1/overview.png)

## Accepted visual direction

Gusto-inspired spacing and serif headings, a very light pink background, light pink and deeper rose accents, rounded cards, and earthy sage, clay, and butter pastels. Reuse the existing PigPen pig avatars.

Give all five main destinations equal prominence. Desktop uses a sidebar; mobile uses bottom navigation. Notifications have a separate list accessed from the corner bell. Wish lists use one household view filtered by owner. Keep the budget simple and within the documented product scope.

For now, approvals assume every active household member other than the requester must approve. This replaces the earlier one-reviewer proposal for this design reference; retain its provisional status until implementation rules are finalized.

## Reference boundaries

Acceptance establishes the visual direction. Sample names, amounts, dates, currency, and illustrative controls do not confirm previously open product rules. Consult [functionality](functionality.md) and the [design notes](../design/ui-v1/README.md) for that distinction.

The saved set includes editable SVGs and rendered PNGs at `design/ui-v1/`. It is static artwork, not an implemented application. Forms, detail screens, additional UI states, tablet adaptation, accessibility, and real-device behavior still need subsequent work.

## Dark appearance — November 8, 2026

Confirmed user request: Settings uses a gear icon, and includes dark mode. In dark mode the existing pink logo/header area stays the same; the application below it uses dark backgrounds and light, readable text. Cards, navigation, forms, dialogs and status colors follow the appearance preference.

Implementation choice: light mode remains the default until enabled. The Settings → Appearance → Dark mode switch applies immediately and is remembered per browser/device, independently of household financial data. It also follows changes made in another tab. Storage failure does not prevent changing appearance for the current session. The separate pink profile-entry screen retains its existing appearance.

## Purchase spending overview — November 8, 2026

On mobile, selecting a week lifts the weekly chart and reveals daily columns directly beneath the week buttons. The selected button displays the week’s total and underlines its date range. The daily plot gets 96–116 pixels of vertical space, followed by Week by category. Each day uses the weekly chart’s category colors and includes its total, including zero-spend days. Partial weeks show only dates in the displayed month. Tapping the selected week restores the month view. Reduced motion shows the change immediately.

Confirmed request: replace the purchases month dropdown with one visible month, horizontal swipe navigation, a large monthly spending total, and one bar per week. Tapping a bar shows the week's spending and category breakdown, inspired by the supplied iPhone Screen Time reference.

December 13, 2026 follow-up. Each category has a down chevron to the right of its total. Tapping the row turns the chevron upward and reveals the date, item, merchant and amount of each purchase contributing to that total. Tapping again collapses the row. Both the full month and selected week support this interaction.

Categories open independently and start collapsed when the period changes. Purchases appear newest first, use the device’s Show cents setting, and display “No merchant recorded” when the purchase has no merchant.

The purchase history at the bottom starts with the five newest purchases for the selected period. Scrolling down toward the end automatically reveals five more at a time until every match is visible. When the page fits without a scrollbar, more rows appear automatically until scrolling is possible or the list finishes. Changing the month, week or day starts the list at five again. The chart and category breakdown use all matching purchases from the synchronized cache.

December 16, 2026 follow-up. In monthly, weekly and daily category lists, tapping anywhere on a purchase row opens that purchase’s usual detail dialog with its saved line items and any available receipt images. Closing the dialog leaves the selected period and expanded category in place.

December 19, 2026 follow-up. The top-level Category dropdown was removed from Purchases. The chart and purchase history include all categories for the selected period, and the expandable rows provide the category breakdown. Adding and editing purchases still use the Category picker.

December 19, 2026 purchase history search. Search sits above the purchase rows alongside a Filters button. This month and All stay visible. Filters expands within the search area to show Custom, Person, Category and Sort by. Search matches words across the purchase item, merchant and saved notes. Custom dates include both endpoints and either date can be left blank. A parent category includes purchases recorded in its subcategories. Filters apply immediately and stay active when the controls collapse. Changing the chart's month, week or day still selects that period for the list. Filters apply to synchronized purchase history, including when offline. The spending chart uses all purchases in its selected period for totals and category shares.

Swiping left across the daily chart selects the next week in the displayed month. Swiping right selects the previous week. Week navigation stops at the first week, the last week or the current week. The monthly chart keeps its month swipe. On phone and desktop, selecting a day underlines its weekday and shows the category totals, percentages and purchase history for that date. Selecting the day again restores the week. Choosing another week clears the day selection. Zero-spend days can be selected.

Monthly categories labels read “63% of total monthly”. Selecting a week changes the label to “63% of total weekly”. Selecting a day shows “63% of total daily”. Each share uses household spending across all categories for that period. Percentages use up to one decimal place and show “<0.1%” for smaller positive shares.

Opening or closing a category slides its purchase list vertically. The list and chevron ease together over 240 milliseconds. Tapping again during the slide reverses it from its current position. With reduced motion enabled, both change immediately.

Implementation choices: weeks run Monday–Sunday and are clipped to the visible month, so adjacent months never contribute to its total. The chart uses stacked category colors. Selecting a week also filters the purchase list. Tap the selected week again to return to the full month. Month changes clear the week selection. Previous/next buttons and keyboard-operable week buttons provide alternatives to touch gestures. Empty weeks remain selectable. This uses the existing synchronized purchase/category records with no JSON contract or dependency change. TODO: confirm actual iPhone gesture feel on device.

Purchase month motion follow-up, November 8: confirmed request for a smooth horizontal transition inspired by iPhone Screen Time. Implementation choice: a 380ms ease-out slide moves the outgoing and incoming month's total, weekly chart and category breakdown together in the navigation direction, clipped within the card. Briefly guard navigation during the slide; departing content is inert and hidden from assistive technology. Reduced-motion preference skips the animation. Arrow and swipe navigation share the same transition. Actual iPhone motion feel remains device acceptance.

Purchase swipe boundary/response follow-up, November 8: user requested stopping at the current week, faster swipe-animation onset, and removal of Purchased by above the summary. Since the pager displays months, forward navigation now stops at the current month (America/New_York, matching transaction-date conventions); future week bars within it remain visible but disabled. A remembered future month is corrected when opening Purchases. Purchased by and its filtering state are removed; category filtering, including parent/child matching, remains. Implementation choice: recognize a horizontal gesture at 18px during pointer movement, rather than waiting for release at 50px, and settle the slide in 280ms. Vertical gestures cancel month navigation. One month changes per gesture; reduced-motion handling remains. Actual iPhone feel remains a device check.

## Thinking-pig loading state — November 8, 2026

Confirmed request: create a dedicated loading asset similar to the empty state, showing the pig mascot thinking, and use it throughout the app. Implemented as `assets/states/pig-thinking.svg`, derived from the existing mascot's vector outlines and palette, with an upward gaze, hoof at its chin, and dotted thought bubble. `AppLoading.vue` provides full-size and compact presentations, contextual status text, decorative image semantics and polite announcements. A gentle thinking motion respects reduced-motion preferences; the standalone asset remains static.

Startup uses the full-size version. Synchronization, pull-to-refresh, dialog submissions (including retries), household setup, comments, receipt upload, saved-action retries and notification settings use compact versions. Background synchronization does not move page content, and its indicator is hidden while pull-to-refresh displays the same status. Queued/offline actions retain their existing messages rather than suggesting active loading. No API contract or dependencies changed.

Loading follow-up, November 8: confirmed exception—the pull-down sync/update gesture uses the previous 12-spoke loading wheel, with screen-reader status text. Other loading feedback retains the thinking pig. Startup is centered horizontally and vertically in the viewport with a 440px maximum card width and safe-area padding; compact pig/text rows align on their vertical centers. The background sync pig stays hidden during pull-down refresh. Reduced-motion handling remains in both presentations.

Purchase forward-limit feedback, November 8: confirmed request for a small movement revealing only background when attempting to swipe beyond the current week. At the current-month boundary the summary now follows horizontal forward drags with resistance, capped below 52px, exposing the card background without rendering another month. Release, touch cancellation or lost pointer capture returns it smoothly over 320ms. Month, totals and selection stay unchanged; accidental bar clicks after dragging are suppressed. Reduced-motion preference removes the displacement/return animation. Earlier-month navigation keeps its existing slide. Actual iPhone feel remains device acceptance.


Wish item detail centering — November 8, 2026 (confirmed request): center the wish item detail dialog vertically in the overall viewport on mobile and desktop. Keep its bounded height and internal scrolling for long descriptions/comments. Other dialogs retain their existing positioning.

Profile editing — November 8, 2026 (confirmed request): each profile card has an Edit hyperlink in its top-right corner. It opens a dedicated page with the editable display name and avatar controls. Delete profile appears below the editor and requires a confirmation message. Implementation retains the existing archival behavior: deletion removes the profile from selection while preserving financial history, and the last active profile cannot be deleted. Opening the editor selects that profile to satisfy the existing self-edit API rule. Editing and deletion require connectivity. Automatic app activation is deferred while the profile editor is open.


Icon action buttons — November 8, 2026: confirmed request to use an edit icon for category editing in Manage categories, and plus icons for the Purchases, Approvals and Wish lists heading actions. Keep accessible action names, hover titles, existing behavior/disabled states and 44px touch targets.

Profile Edit icon follow-up — November 8, 2026 (confirmed request): replace the text Edit link with the existing pencil icon, aligned with the profile name. Remove the separate top action row and its excess padding. Retain the accessible Edit [name] label, hover title, 44px target and dedicated edit page. Profile choice and editing remain separate controls; the card selection button covers the card with the edit link above it.

Budget chart layout follow-up, November 8: confirmed request for a larger donut with the key in balanced columns underneath, adapting to category count. Implementation choice: center the donut at up to 400px (320px on phones), then fit one to four legend columns to the card width. Distribute entries evenly across rows and center shorter rows; keep category order and allow long labels to wrap. ResizeObserver recalculates the layout when available width changes. No dependency or API changes.

Shared edit icon — November 8, 2026 (confirmed request): use a pencil in a square throughout the app in place of the simple pencil. The shared AppIcon edit path updates profile and category edit icons together. Existing accessible labels, targets and actions remain.

Budget wheel selection follow-up, November 8: confirmed request to reduce the previous donut to 75% and allow tapping/dragging around it to select a category with a small category/amount/percentage callout. Implementation: 75% of available width with 300px desktop and 240px phone caps; preserve the balanced key underneath. Start pointer selection on the ring and capture the pointer so dragging continuously selects by clockwise angle. Selected slices are emphasized and the callout persists after release. Arrow keys, Home/End and Escape provide keyboard selection/clearing. Callout percentages use expected income even when the wheel geometry uses total allocations in an over-budget plan; zero income shows “No expected income set.” Empty charts have no selectable segments. Mark the wheel as touch-interactive so the page's pull-to-refresh ignores its touch gesture. No API or dependency changes.

Budget wheel focus follow-up, November 8: confirmed request to remove the blue border after tapping. Suppress the SVG browser outline and WebKit tap highlight for pointer interaction. Keep the themed focus indicator for keyboard navigation, including switching back to keyboard after tapping; pointer interaction also clears a prior keyboard outline.

Budget deselection and key order, November 8: confirmed requests to tap back out of chart selection and read the key top-to-bottom, then left-to-right. A primary pointer press outside the wheel or in its center/empty area now clears selection, hides the callout and restores all segment colors; dragging around the ring still selects continuously. The document outside-pointer listener is removed on component unmount. Legend entries retain the existing category sequence and fill balanced columns downward, then across, with column heights differing by at most one. This supersedes the earlier row-first arrangement/centering choice.


Manage categories layout — November 8, 2026 (confirmed request): show subcategories as indented line items inside their parent category container, remove Available labels and the introductory paragraph, use the existing pink plus-icon button aligned right directly above the list, and reduce category edit buttons and icons to 80% of their prior dimensions (35.2px button, 14.4px icon). Archived labels and individual edit, add-subcategory, restore and swipe-delete actions remain. This supersedes the earlier 44px category edit-button choice on this dialog. No dependency or API changes.


Manage categories parent actions — November 8, 2026 (confirmed follow-up): keep the parent edit button aligned right on the category-name row and move + Add subcategory to the bottom of its parent container, below all child line items. Use a flexible name column with a separate actions column so the edit control stays on the same row at phone widths.

Budget key selection, November 8: confirmed request to remove percentages from the key and let users tap its categories to highlight the matching donut slice and show dollars/percentage below. Key entries are now native buttons containing a color marker and name, with a pressed state shared with wheel selection. Column-first order and balanced columns remain. Callout percentages still use expected income. Zero-allocation categories can be selected through the key and show $0/0% (or no expected income); they have no slice to highlight and leave visible slices undimmed. Pointer interaction within the key selects without dismissing the callout; outside/center taps and Escape dismiss it. Data changes reset stale selection. No dependencies/API changes.

Budget key compact spacing, November 8: confirmed request to restore the pre-button vertical spacing. Remove the category buttons' 44px minimum height and 6px/8px padding, retaining natural text-height entries and the original 14px row gap. Native button selection and column-first order remain. This supersedes the tappable key's previous 44px target implementation choice.

Budget key selected color, November 8: confirmed request for bold selected category names to match the active bottom navigation's dark pink. Use the same --rose color token for the pressed key button; retain its bold weight and compact spacing.

Budget center details, November 8: confirmed request to place selected-category details in the donut's center instead of below it, replacing expected income while selected, and trim the hint/callout space. Selection now shows category name, fitted dollar amount and percentage in the center; deselection restores expected income. Removed the separate feedback area and exploration hint entirely; the compact key follows the wheel with its existing gap. Long center labels wrap to two lines with ellipsis/title, with the full category/amount/expected-income-percentage available to assistive technology. Percentages still use expected income; zero income is labeled explicitly. Unchanged background snapshots preserve selection; actual category/income/allocation changes clear it. No dependencies/API changes.

Budget key drag selection, November 8: confirmed request to tap and scroll/slide through the key to select categories continuously like the wheel. Pointer capture on the key tracks the finger/mouse across category rows and columns, selecting the nearest row in the current column; gaps preserve continuous exploration. Capture ends on release/cancellation; the last selected category remains. Suppress the post-drag compatibility click so it cannot jump back to the starting category. Mark the key touch-interactive and disable browser panning/text selection on it so dragging explores categories without scrolling the page or invoking pull-to-refresh. Normal page scrolling is available outside the wheel/key. Native button keyboard/tap activation, compact spacing and center details remain.

Approval cards — November 8, 2026: confirmed request cards use the wish-list summary layout (profile/status, name left, amount right). Description, link, proposed category, each reviewer’s acceptance, comments and the denial reason appear inline, without a review page/dialog. Requesters see Edit on the right and can swipe left to reveal Delete, followed by confirmation. Reviewers see Deny on the left and Accept on the right. Deny opens confirmation with a required non-whitespace reason text box; submitting closes the request as Denied and preserves the attributed reason in the inline discussion. Closed requests remain in All requests; purchased requests retain history and cannot be deleted. Notification deep links focus the relevant card and show All requests. Left Arrow reveals owner deletion from card controls, with text-input cursor keys preserved. This supersedes the earlier Review/Approve button proposal for these cards.

Budget key scroll margins and highlight follow-up, November 8: confirmed requests to center the two key columns with clear margins on either side for scrolling the overall page, and fix the initial key category retaining a highlight after dragging to another. Key width now reserves 24px on each side inside the card content, capped at 520px; its capacity is at most two balanced columns and still fits two at 320px. Side margins are outside the touch-interactive key and use native page panning; drags beginning within the key remain selection gestures. Removed the key button hover background, which could linger independently of the correctly updated selected/bold state. Only the selected category receives the pink background/text and matching donut emphasis. This supersedes the previous up-to-four-column desktop layout choice.

Approval comments/full-view follow-up — November 8, 2026 (confirmed): comments are the exception to inline request information. Cards show a speech-bubble comments icon and live count in the top-right; the discussion and entry box appear only in the full-view dialog. Clicking the card, title, or comments control opens that view. The full view includes the request fields, reviewer state and complete discussion; requesters can Edit or Delete there, with the existing deletion confirmation and purchased-history restriction. Cards retain Deny-left/Accept-right, requester Edit-right and swipe-left Delete. Notification deep links open the full view, including for closed requests. This supersedes the earlier inline-comment presentation; no API or schema change.


Show cents setting — November 8, 2026: confirmed request to show or hide cent values from Settings. Implementation choice: a Show cents switch in Appearance, enabled by default and remembered on this device (shared with other open tabs on the same origin). Turning it off rounds displayed currency to the nearest whole dollar throughout the app; saved amounts, calculations, and editable amount fields keep exact cents. Missing/unavailable storage defaults to showing cents. No API contract or dependency changes.

Scanned receipt detail — November 27, 2026. A purchase with a linked scanned receipt displays the exact charged amount in its detail dialog, including cents, so it can be checked against the photo. Overview amounts continue to follow the device’s Show cents preference.


Confirmed budget editor category deletion — November 8, 2026: remove the per-category X controls. Swipe left on a shared allocation row to reveal Delete, then confirm before archiving the category. Cancel returns to the unchanged budget draft. Existing saved-budget/purchase history remains, and Personal categories stay protected. Keyboard users can focus a row and press Left Arrow; allocation inputs retain normal cursor keys. Reorder handles remain separate.

Approval edit-icon placement — November 8, 2026 (confirmed): move the requester's card Edit action to the top-right, immediately left of the comments icon/count, using the shared square-pencil icon. Remove the bottom-right Edit button and the per-reviewer awaiting/accepted list beneath the product name; reviewer state remains in the full view. Keep the card status badge, reviewer Deny/Accept controls and full-view Edit/Delete actions. No API/schema change.

Approval denial follow-up — November 8, 2026 (confirmed): place Deny directly left of the right-aligned Approve button. Details show the requesting profile’s name in one summary, e.g. “Alex’s request awaiting approval”; remove the duplicate reviewer-status list. The denial dialog retains the required reason field but omits the repeated “Deny ‘item’?” sentence. Show requests order is Open requests, All requests, My requests, Approved requests, Denied requests; Denied requests filters status denied. Approved requests retains the existing open-and-unanimously-approved filter behavior. Add a frame naming each newly denied own request when its requester next opens Approvals, with View request opening the discussion/reason and an optional dismiss button. Working choice: first-view acknowledgments are local to the household/profile/device using the existing IndexedDB metadata store, independent of notification read state. Frames remain for the current visit until dismissed; later visits/reloads omit seen denials. New denials also appear if synchronized while the page is open. No backend schema change.

Budget page cleanup — November 8, 2026 (confirmed request): remove the Net savings contribution row subtitle, Savings movements section and duplicate lower Manage categories section. Retain the top Manage categories button, income entries, recorded savings summary and monthly bills. Financial calculations and JSON contract remain unchanged.

Comment timestamps — November 8, 2026 (confirmed): wish-list and approval discussions display the date and time immediately to the right of the username, in lighter, regular-weight text. Localized dates include hours and minutes without seconds. Headers may wrap on narrow screens or for long usernames. Stored timestamps retain their existing precision; no API change.


Household menu spacing and motion — November 8, 2026 (confirmed): place the caret beneath Our household, beside the selected profile name, to reduce the header control width. Keep the label visible at narrow phone widths. Implementation choice: a 200ms fade/downward settle on opening and 150ms fade/upward exit on closing, with a rotating caret. Reduced-motion preference skips these transitions. Existing keyboard, outside-click and route dismissal remain. No dependencies or JSON contract changes.

Comment resend — November 8, 2026: double-tapping an authored comment opens a compact centered “Resend notification?” modal with No and Yes. No helper text is shown. Desktop double-click and keyboard Enter/Space also open the confirmation. Other authors’ comments do not offer resend. Movement/cancelled touch gestures do not count as taps. Confirmed requests use the existing safe pending-submission/retry flow. Dialog titles use unique IDs to support the nested confirmation accessibly.

Comment typography follow-up — November 8, 2026 (confirmed): use the same 12px regular font for both the date and time, with the username slightly larger at 14px. Keep minute precision and muted timestamp color. Prevent mobile text autosizing from changing the header hierarchy and inherit timestamp typography for detected date links.

Wish dragging and status — November 8, 2026 (confirmed): active wish cards omit the Active tag. The grip is excluded from page pull-to-refresh. The stationary wish list retains pointer capture as its cards move; continuous drags in either direction persist order on drop, while cancellation restores the prior order.


Budget table fitting — November 8, 2026 (confirmed): keep all four budget columns visible without horizontal scrolling. The table scales its text to fit the available column width, recalculating after resizing, font loading and budget data changes. Amounts and headers stay on one line; long category names wrap. No financial calculation or JSON contract changes.

Thinking-pig anatomy correction — November 8, 2026: the raised thinking hoof replaces the mascot's right front leg rather than adding another limb. Removed that leg's resting outline/hoof, reshaped the bent foreleg and added its matching cloven hoof at the chin. Three legs rest on the ground and one front hoof is raised. Centering, reduced motion and the pull-down wheel remain unchanged.

Shared wish order — November 8, 2026 (confirmed): every wish has a drag grip for every active profile. Pointer/touch and arrow keys can move items across owners in one household order. Selecting an owner or status displays a subsequence; filtered moves preserve hidden slots.

Generic loading label — November 8, 2026 (confirmed): every thinking-pig indicator says exactly “Loading...” in full-size and compact usage. AppLoading owns this text; removed per-context label overrides including startup's “Loading PigPen…”. Pull-down sync/update retains its wheel and existing screen-reader instructions.

Wish-card drag motion — November 8, 2026 (confirmed): the lifted card follows the finger/mouse directly above the page, with a subtle shadow and dashed destination placeholder. Neighboring cards slide into position over 200ms, and the lifted card settles into its slot over 180ms on release. Cancellation returns it to its original slot. Reduced motion disables the optional sliding/settling transitions while retaining direct tracking and keyboard movement. Shared ordering and wish-management permissions remain unchanged.

Purchase detail images — November 8, 2026 (confirmed): omit empty-state artwork from purchase details. Existing attachments use compact 160×120px previews; tapping a preview or filename opens a fullscreen viewer. Pinch and double tap zoom, dragging moves around the enlarged image, and controls provide zoom out/in and reset. Desktop also supports wheel zoom and keyboard +/−/0 and arrow keys. Close or Escape returns to purchase details and restores thumbnail focus. Implementation choice: zoom is bounded to 1–6× with panning constrained to image edges. No dependency or API contract changes.

Wish drop behavior — November 8, 2026 (confirmed): releasing a reorder stays on the wish-list screen; compatibility clicks from that gesture cannot open details, while a new intentional tap or keyboard activation can. The first overlap between the dragged card's edge and another slot selects that position for release, without waiting for the finger/mouse to reach its midpoint. The existing sliding preview and shared order remain.

Purchase popup layout — November 8, 2026 (confirmed): vertically center purchase details in the viewport, center each uploaded image preview horizontally, and show Upload image only while a file is selected. Successful upload hides the button again; clearing the selection also hides it. The existing dialog height limit and internal scrolling keep long details accessible. No API/dependency changes.

Fullscreen purchase image dismissal — November 8, 2026 (confirmed): a downward single-finger drag moves the fitted image with the finger and reveals purchase details behind it. Releasing beyond the dismiss threshold slides the image away and returns to the same purchase popup; a short or cancelled pull settles back. Pinching cancels a pending dismissal; enlarged images retain drag-to-pan. Implementation choices: dismiss only at 1× fit, threshold is the smaller of 120px or 18% of the image viewport, with a 180ms exit/return transition skipped for reduced motion. Close/Escape remain available.

Wish save/scroll and swipe grip — November 8, 2026 (confirmed): releasing a reordered card preserves the current viewport. A healthy online reorder must not flash a Waiting to sync panel above the list; durable pending/error recovery remains available. The reorder grip belongs to the swipe surface and follows the card during partial/full swipe-to-delete and slide-back. Grip arrow keys do not also activate swipe keyboard shortcuts.


Desktop budget key, November 8: confirmed key to the right of the donut at desktop widths (1024px+); mouse hover selects the category and highlights its slice with center details. Existing selection persists after hover leaves. Smaller viewports retain the stacked layout and tap/drag behavior. This supersedes the earlier all-width stacked layout.


Desktop budget spacing, November 8: confirmed even distribution of the chart and two key columns across the card; use three equal desktop tracks when space permits, retaining the 300px donut on narrower desktops. Hover selection and mobile layout remain unchanged.


Desktop budget hover dismissal, November 8 (confirmed): hovering outside the donut or actual key category buttons clears the selection, including blank key space and page areas. This supersedes earlier persistence after hover leaves. Desktop mouse only; touch/keyboard behavior remains available.


Purchase entry menu — November 9, 2026 (confirmed): the Purchases + button opens a small popup with “Scan receipt” and “Enter manually”. The standalone scan toolbar button is removed. Options open the existing scan and manual forms; outside click, Escape and focus leaving dismiss the popup. Arrow Down focuses the first option; Tab traverses the buttons. No API or dependency changes.


Receipt camera entry — November 9, 2026 (confirmed): the Purchases + dropdown uses the same household-dropdown transition and sits flush against the button's bottom edge. Scan receipt automatically requests the rear-facing camera in a fullscreen view, with a shutter and bottom-left existing-photo picker. Captures and selected photos show a preview before Scan photo; Retake photo returns to the camera. Camera permission/unavailability errors retain library and native-camera fallback options. Streams stop on capture, close, backgrounding and component removal; late permission results are released. Browser permission is still required, and physical iPhone/Safari behavior remains a device acceptance check.

Removed the Resume a receipt UI and its explanatory copy, superseding earlier resume-entry requirements. Durable backend scans and their existing retention remain unchanged; reopening starts a fresh capture. The purchase form suppresses the two generic review/line-item notices while preserving concrete extraction-problem warnings, required review acknowledgement and photo-retention controls. No API, backend or dependency changes.


Receipt camera polish — November 9, 2026 (confirmed): camera preview fills the viewport with cover scaling instead of letterboxing, and captured JPEGs use a centered portrait crop (at most 3:4, matching a portrait viewport). Keep the whole receipt visible within the viewfinder; library images remain unchanged. Camera controls use PigPen's pink header, rose buttons, serif heading and theme surfaces. File-input cancel is stopped before it reaches the dialog cancel handler; an interrupted stream restarts when returning. Desktop pointer users see only Enter manually; primary coarse-pointer devices expose scanning (capability heuristic, not user-agent sniffing). Review checkboxes use inline flex labels, “I verified the receipt” and “Cancel”. No dependencies or API changes.

Receipt acknowledgement wording — November 9, 2026: confirmed label is now “I verified everything above is accurate”, replacing “I verified the receipt”.


Receipt zoom and compact review — November 9, 2026: explicit zero shutter padding and equal minmax grid columns center both outer shutter and inner disk. Camera supports pinch, 1×/2×/3× presets and a 1–4× slider using a center digital crop; captured JPEG uses the same zoom. This does not claim native iPhone optical/ultrawide lens switching. Camera view disables browser pan/zoom with touch-action and local Safari gesture suppression; normal page zoom elsewhere remains unchanged. The reusable ReceiptPhotoPreview opens the existing image viewer from pre-upload and review screens; saved purchase attachments already use that viewer. The expiry note is 12px with a 4px gap beneath Keep photo indefinitely. No dependency/API/backend changes.

The supplied KFC receipt was run through the actual local OCR adapter/parser: merchant KFC, item Purchase at KFC, total 1588 cents, date 2024-11-21, three items 899/349/229 cents. “lelp” could not be reproduced from the attached file; no merchant alias/guess was added. The failing camera image would be needed to isolate that recognition error. Automatic receipt detection/capture remains proposed, not enabled. Manual shutter remains required.

Browser references: [touch-action](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action), [camera constraints and capabilities](https://developer.mozilla.org/en-US/docs/Web/API/Media_Capture_and_Streams_API/Constraints). Digital crop is the chosen portable implementation rather than an assumption of hardware zoom support.


Receipt close confirmation — November 9, 2026: PurchaseForm.vue now intercepts X, Escape and backdrop dismissal for a scanned receipt and asks “Continue without saving?” with Keep editing and Continue without saving. Dismissing the confirmation retains the form and edits. Confirmation closes without creating a purchase; prior durable draft/retention behavior remains. Pending receipt save/retry blocks this close path so an uncertain submission is not abandoned. Manual entry and explicit Cancel retain existing behavior. Updated receipt-scan.spec.ts verifies edit preservation, Escape, confirmed exit with no extra purchase and subsequent duplicate handling.

Commands/checks: npm --prefix frontend run build; npm --prefix frontend run lint:check; git diff --check; ./node_modules/.bin/playwright test --config playwright.receipts.config.ts -g 'fresh scan after closing' (frontend cwd, passed); backend/.venv/bin/python output/receipt-close-confirm/deploy.py; node output/receipt-close-confirm/verify.cjs. Deployed e23e80856cf60d89, retaining b291670075cf63b6. HTTPS health/all 12 public file bytes and live confirmation/responsive checks passed with all writes intercepted. No production records changed. No dependencies/backend/API changes. Physical iPhone and unrelated full suites not rerun. Evidence: output/receipt-close-confirm/.


Direct scanning and full-frame 1× — November 9, 2026 (confirmed): captured/selected images upload immediately and advance through OCR to the editable purchase form without a separate photo-approval/Scan photo step. The form offers Retake photo, which cancels that unsaved scan through the existing operation contract and opens a fresh camera at 1×. Retake is blocked during saving/replay and offline; errors remain visible in the form. Upload failures retain the file and idempotency key for Retry scan, with a retake alternative. Review and explicit Save purchase remain required. This change does not implement automatic receipt detection/shutter release.

Camera 1× now fits the complete source frame in a dedicated viewfinder between the header and controls, rather than cropping a landscape feed to a screen-shaped portrait. Image aspect ratio follows the actual feed; original width/height are preserved at 1×, and 2×–4× use a matching centered digital crop. This supersedes the earlier forced portrait image requirement to resolve the reported excessive zoom and preserve receipt edges. The app stays in a portrait-friendly full-screen layout but a landscape feed has surrounding space. Request resizeMode none where supported, without forcing an aspect ratio; browser/device lens selection can still limit the available field of view. Device camera is now available alongside the shutter to use native capture controls; ultrawide lens availability is not promised. No dependencies/API/backend changes.

Reference: [camera constraints and resizeMode](https://developer.mozilla.org/en-US/docs/Web/API/MediaTrackConstraints). The full-frame solution removes PigPen's extra cropping; physical iPhone lens selection and native picker behavior still require device verification.


Receipt portrait frame — November 9, 2026 (confirmed): use a 3:4 portrait viewfinder, filled edge to edge by the camera feed. Crop centrally to this ratio and apply the same crop to the captured image and zoom; a square source loses 12.5% from each side at 1×. Wider sources necessarily lose more, while already-tall sources may lose top/bottom. This supersedes full-source aspect display but avoids the earlier much taller screen-shaped crop. Removed Device camera from both the normal controls and error fallback, including its file input; the existing-photo picker remains. Prefer the in-app workflow for direct OCR and retake; native camera lens/processing controls are device-dependent and are not replicated by digital zoom. No dependencies/API/backend changes.


Receipt isolation and simplified selection — November 9, 2026: The upload/reading/error Scan receipt dialog is vertically centered. Purchase forms offer active parent categories only; an existing child selection initializes to its parent with a short explanation before saving. Other category selectors retain their own purposes. Clear receipt boundaries are cropped automatically for OCR; uncertain scenes offer Retake photo, without a crop editor or approval step. The user requested minimal steps and cognitive load. Camera permission remains browser-managed; no camera stream is kept running after leaving capture.

Automatic receipt capture enabled at user request — November 9, 2026. This supersedes earlier proposal-only notes. A local low-resolution preview detector looks for light paper with visible edges and multiple text-like rows, checks edge sharpness and frame motion, and captures after about 1.6 seconds of stability. One short status guides framing/steadiness. No photo approval screen; capture proceeds to OCR and the editable purchase form. Manual shutter and retake remain. Detection pauses during touch gestures, photo-library selection and backgrounding; camera and monitoring stop on exit. This is a geometric/contrast heuristic, not semantic receipt recognition or a guarantee every character is readable. Physical-device calibration remains acceptance work.

Receipt steadiness refinement — November 9, 2026: automatic capture aligns small translations, compares receipt pixels instead of the background, and compensates exposure changes. Requires at least four sharp detected samples spanning 900ms (about one second at the 250ms sampling rate); larger movement, blur or lost receipt resets detection. Scanning receipt… labels upload/queue, Reading receipt… labels OCR, replacing the generic duplicate Loading... indicator. Manual shutter remains.

Receipt actions refinement — November 9, 2026: scan Cancel is full-width. Unsaved-close confirmation keeps its question and uses Keep editing / Leave on one row. Purchase Cancel precedes Save purchase on one row, including manual entry; pending submissions remain protected. Transaction date label/input share one row. Capture stability accepts slightly more small movement and requires four sharp frames across at least 700ms (about 750ms at the preview interval); blur and larger motion still reset.

New-purchase submit button wording is now Save (November 9, 2026).

Camera steadiness status wording is now Hold steady (November 9, 2026).

Budget chat — November 11, 2026. Ask PigPen sits directly below Dashboard, aligned right on desktop and filling the available width on phones. Sending a question or choosing a prompt opens a larger chat with outgoing bubbles on the right and pig replies on the left. The existing thinking pig appears in the header, beside replies, and during generation. Closing returns to Home. Reload returns to the compact panel with a fresh conversation. Removed the OpenAI disclosure sentence at user request. Replies target 2–4 short sentences under 90 words with a concrete next action when appropriate.

Ask PigPen refinement — The pink dashboard card expands into a chat beneath the shared application header and contracts on close. Reduced-motion preferences switch the frame immediately. Dedicated speaking and listening pig portraits identify the assistant. Typing dots indicate a pending reply. The conversation continues when reopened during the same session.

Chat dismissal returns focus to the compact Ask PigPen heading so the question field only opens a keyboard when selected. The chat artwork now uses the household avatar mascot’s original shapes and grass bandana with a speech bubble for the card and a close-up for replies.

Ask PigPen uses the coin-slot pig cropped from the live wordmark image, and the card border shares the wordmark lettering color. Tapping the card opens the session chat. Its question input remains focused through expansion. Bubbles enter with a short stagger and respect reduced motion. The chat shell follows the visible viewport during keyboard changes and confines scrolling to the transcript.

Ask PigPen greeting art — Generated with built-in ImageGen using the live horizontal logo as the reference. Prompt: “Using only the pig illustration in this PigPen logo as character reference, create a new three-quarter front portrait of the same piggy-bank mascot greeting someone, one little front hoof slightly raised. Preserve its plump oval bank body, gold dollar coin in back slot, curly tail, closed crescent eyes, cheeks, stubby feet, small smile, chocolate outlines and soft pink painted shading. Faithful to the simple original printed logo illustration. Turn its face toward the viewer so both eyes are visible. One isolated full-body character, centered, tight square composition for a small chat avatar. Transparent background. No wordmark, no lettering beyond the coin symbol, no props or accessories.” Served as assets/advisor/pig-greeting.webp. The composer reads Message PigPen. With the software keyboard open, the application shell retains its layout height, the composer sits above the occluded area and the transcript scrolls to its newest message.

Ask PigPen face portrait — The dashboard card, chat header and reply bubbles share a transparent head portrait. The logo and three-quarter greeting illustration provide the references. The built-in ImageGen prompt was “Create a fresh FACE ONLY chat portrait of the exact PigPen piggy bank mascot shown in references. First reference is the original brand character; second is its three-quarter greeting pose. Draw a standalone compact head icon, slightly turned toward viewer, ending immediately at the rounded cheeks and chin. Only two soft triangular ears, happy crescent eyes, round blush cheeks, pink oval snout and warm curved smile. Match the reference pink shading and warm dark brown smooth outline, and include a small partial gold coin peeking between the ears, echoing its piggy-bank identity. Face fills square icon with minimal clear margin. Absolutely no torso, shoulders, feet, hooves, tail, speech bubbles, border, backdrop, text or wordmark. Transparent background, clear silhouette, readable at 34px.”

Dashboard composition — Tapping Message PigPen on Home focuses the field and allows a draft on the dashboard. Sending the draft opens chat. Tapping a prompt still opens chat with that question. In expanded chat, the composer floats above the keyboard and the transcript scrolls its newest messages above it. The chat frame and message area keep their resting dimensions.

Chat header and scrolling refinement — The shared app header keeps its fixed positioning through dashboard entry, chat focus, blur and transcript scrolling. In chat the visible space below the headers has two rows: a scrollable transcript and a composer with its natural height. On keyboard resize/pan, the transcript adjusts to the space above the composer. Opening chat and focusing its field align the newest message with the visible bottom. Scrolling up keeps the reading position. Typing on the dashboard continues to open chat only on submission.

Sir Pennysworth is PigPen’s budget mascot. The dashboard card reads “Ask Sir Pennysworth” and the chat field reads “Message Sir Pennysworth”. The open frame leaves a four-pixel gap below the shared header and above the mobile navigation. When the keyboard opens, the navigation stays at its resting position, the title stays at the visible top, and the lower frame edge follows the keyboard. Reduced-motion preferences disable the added resize transition.

Dashboard keyboard behavior — Focusing Message Sir Pennysworth keeps the draft on Home. While the keyboard is visible, the dashboard scrolls within the area below the shared header to place the card’s lower edge at the keyboard. The expanded conversation uses the same visible viewport, with scrolling confined to the transcript. The mobile navigation is hidden while the keyboard covers it.

The shared header retains its usual fixed positioning on the dashboard and in chat. A first tap focuses the message input without scrolling the document. The area below the header animates its lower edge to the keyboard, with a scrollable card summary on short screens. The bottom navigation uses its usual bottom anchor and stays hidden through keyboard dismissal until the visible area returns.

Tapping the Ask Sir Pennysworth frame expands its pink border from the card’s current bounds. The portrait stays at its natural size as the conversation appears. Pulling down on either header or a chat margin runs the usual household refresh and keeps the conversation open. The message list handles its own scrolling.

Chat dismissal recovery — November 11, 2026: closing the expanded conversation ends its input session and releases the dashboard scroll lock and keyboard navigation state. Home remains scrollable and its tabs usable even if Safari's visible height finishes a few pixels below its pre-keyboard value. Ordinary dashboard input blur still tracks the remaining keyboard dismissal frames.

Dashboard composer recovery — November 12, 2026: keyboard dismissal tolerates small viewport-height/pan differences and releases editing layout after a bounded 500ms fallback when Safari omits the final viewport event. Refocusing cancels that fallback. The compact card uses separate grid rows for its scrollable summary and composer; Dashboard's other sections leave the keyboard layout while drafting and return on dismissal. Retry and pending-action notices above Dashboard share the available height through bounded scrollable areas, keeping the field above the keyboard. This refines the earlier keyboard-blur behavior without changing draft retention, submission or expanded chat.

Dashboard prompt paint separation — November 12, 2026: the compact composer now has its own positioned opaque paper layer above the scrolling summary, matching the protection previously available only in expanded chat. Keyboard summary content has paint containment, and the prompt list has 16px bottom spacing. Prompt buttons remain available and continue opening chat; they must not paint or receive touches over any part of the input during keyboard resizing.

Focused-input pull-to-refresh — November 12, 2026: the user clarified that the remaining pink-header issue was an in-app downward refresh gesture, not browser Reload. During keyboard/chat layout, the shared header stays stationary and the refresh indicator now appears entirely below its bottom edge, accounting for phone safe areas and visual viewport pan. This supersedes the prior treatment that revealed the indicator over the header. Refresh remains available while drafting and in expanded chat.

Shared refresh movement correction — November 12, 2026: the user clarified that refreshing after focusing the dashboard input must behave like refresh elsewhere in PigPen. This supersedes the preceding stationary-header/below-header-indicator treatment. In keyboard and expanded-chat layouts, the shared header and page now follow the same pull distance and return animation. The normal indicator is revealed above the moving header, with its ordinary safe-area positioning adjusted for visual viewport pan. Input paint separation and keyboard dismissal recovery remain in place.

Natural dashboard drafting and scroll origin — November 12, 2026: confirmed that focusing Message Sir Pennysworth should retain the dashboard card's resting width, height, content and appearance, with its existing input focus outline. This supersedes the compact-card compression, auto docking margins, hidden dashboard sections and bounded notices described earlier. Keyboard mode now provides a scrollable dashboard area with the normal page spacing. It rebases the existing document scroll before the first paint, then smoothly scrolls only as needed to reveal the unchanged card above the keyboard. Blur restores the previous document scroll. Expanded chat retains its transcript layout. The refresh host keeps the same pink backdrop as normal app refresh, avoiding the white strip above the indicator/header.

Dashboard focus alignment — November 12, 2026: confirmed that tapping the message field should animate from the current vertical position to place the card's top four pixels below the shared header. This refines the previous input-visibility-only destination. Keep the card's normal dimensions and appearance. A 260ms eased scroll uses the rebased current scroll as its start, respects reduced motion and stops on manual touch/wheel scrolling. If a very short keyboard viewport cannot fit the whole natural card, retain input visibility without compressing it. Use positions relative to the dashboard scroll area so refresh transforms do not shift the target.

Focused-card gap refinement — November 12, 2026: user requested the aligned frame sit slightly lower. Implementation choice: increase the dashboard focus gap from 4px to 12px (eight pixels lower), preserving the current scroll animation and card dimensions. This supersedes the earlier four-pixel focus gap; expanded-chat spacing is unchanged.

Focused-card gap — November 12, 2026: user requested another four pixels lower; dashboard focus gap is now 16px instead of 12px. Animation and natural card layout are retained.

Monthly categories — November 22, 2026: Manage categories is scoped to the displayed budget month and lists included categories only. Category swipe/edit actions say Remove; confirmation preserves recorded amounts. Add category searches existing names to reuse identity without an archived list. Budget rows with retained allocations/spending remain visible after removal. New purchase choices follow the transaction date, preserving an existing historical category when editing within its original month. Other is the last option and reveals required Please explain text, saved separately and shown in purchase details. Removed selections after date changes offer explicit Add or selection of another category. Rejected offline purchases offer Add category and retry purchase without losing their original envelope. Purchase history filters include this month's available or recorded categories, not an unrelated archive catalog.

## Monthly analyses — November 22, 2026

Confirmed: retain the existing app shell, logo, mascot, typography, cards and chat styling. Home shows a deeper pink monthly-analysis card above Ask Sir Pennysworth on days 1–5 regardless of visits. Review past analyses replaces the second generic question bubble, retaining the compact two-bubble arrangement and keyboard geometry. The report shows expense budget/spending, significant findings with exact charts and expandable purchases, and contextual chat. Back/Home replaces Done reviewing. Past analyses remain accessible all month. See [behavior and JSON contract](monthly-analysis.md).

Monthly analysis color swap — November 22, 2026: use the former button rose (#a94665) for the homepage panel with white text. The button uses the former panel background (#edbdce with dark text in light mode; #603746 with light text in dark mode).

### Long receipt camera — December 14, 2026

Open Scan receipt and hold the shutter with the top and both sides of the paper in view. Move straight down at a steady distance. A miniature of the joined receipt grows as matching sections arrive. Release with the bottom visible to open the usual purchase review. If alignment is lost, move back to the last captured lines. A released or interrupted gesture can continue from that section, and Start over clears the partial scan. Tapping the shutter still takes a single photo.

After the reported one-section stall, the long receipt itself occupies the main view while the shutter is held. The paper extends down the window at a consistent display width. As it reaches the bottom edge, the window scrolls to follow the newest captured lines. A small live camera inset remains in the upper right for aiming. Tap, hold, release, resume and Start over use the same shutter controls as before.

December 15 follow-up. When a new section is much blurrier than the same print in the last view, the camera says “Motion blur. Pause here until the print is sharp.” Keep holding the shutter and pause movement. The preview and count resume when a clear section arrives. Releasing during this warning keeps the scan on the device and offers the usual hold-to-resume gesture.

December 15 completion update. When the joined preview includes the bottom edge, the camera says “Bottom in view. Release to finish.” Lifting a finger then finishes with that preview, even if the phone has already moved past the paper. If the last view cannot be joined and the bottom is uncertain, **Finish scan** uses the sections shown without needing another camera frame. Holding the shutter continues the same scan. **Start over** remains available. The same finish option is available after a canceled gesture or camera interruption. The purchase still requires review before saving.

### Side-by-side receipt scanning — December 15, 2026

Holding the shutter opens a larger live view on the left for aiming. The right pane shows the captured paper at a fixed width and scrolls down as new lines arrive. The camera crops the image to the detected paper edges for the preview, purchase review and saved photo. Tapping the shutter crops a single camera photo as well.

The right pane now takes about three eighths of the available width. Short scans grow downward as sections arrive. Once the paper reaches the available height, the preview scales down proportionally so the header and latest captured line stay visible together. The guidance sits below both panes. The saved photo uses the full stitched image.

During a long scan, the live camera now fills the available height of the left column. The picture keeps its proportions and shows the center of the feed when the column is narrower than the camera. Zoom controls are available for framing before the sweep. During capture and while paused, their space goes to the two previews. The receipt on the right and the saved photo use the full captured paper.

### Stable camera framing — December 15, 2026

The camera opens in split view. The left two thirds show the full camera frame at the selected zoom. The right third starts with a “Scan preview” placeholder, then fits the entire captured receipt as it grows. Holding, pausing and starting over keep both columns and the shutter in place. Zoom stays visible and locks during a sweep. Guidance has a reserved area below both panes, so a change in wording does not move the camera.

### Full-height receipt camera — December 15, 2026

The live picture fills the left column down to the zoom controls, with guidance over the lower edge and no “Live” badge. The preview centers the feed and crops excess edges to preserve its proportions. This display crop leaves receipt detection, saved images and the right-hand scan preview unchanged.

### Manual receipt cropping — December 15, 2026

Choose **Adjust crop** beside **Retake photo** on the purchase review or after a failed scan. The editor fits the original photo on screen and dims the area outside the selection. Drag an edge or corner to resize the rectangle, or drag inside it to move it. Keyboard users can focus a handle and use the arrow keys, holding Shift for larger steps.

**Full photo** selects the entire image. **Reset** returns to the selection shown when the editor opened. **Cancel** keeps the previous review. **Apply & rescan** reads the selection and returns to review. Changes you made to the purchase stay in place. Check the revised suggestions before saving. If a manual shutter press finds no paper outline, the editor opens immediately and Cancel returns to the camera.

### Tap the receipt to crop — December 15, 2026

This replaces the separate **Adjust crop** button and automatic editor opening described above. On an unsaved scan, tap the receipt photo to reveal the four corners. Drag a corner or edge, then choose **Apply & rescan**. **Cancel** returns to the preview without applying changes. On a successful scan, the magnifying glass in the editor opens the zoom viewer for the current receipt. Saved attachments still open directly in the viewer.

Failed scans and interrupted uploads also show a tappable photo. If the camera cannot find the paper edges, the preview stays on the device with a short instruction to tap the photo. The editor stays closed until the user selects the photo.

Sir Pennysworth reply links — December 16, 2026. In Home and monthly analysis chat, a reply with multiple supporting records shows one collapsed “Related links” row. Opening it reveals the original links in order. A single link remains directly accessible. Replies with no links have no footer.

Reply link selection — December 16, 2026. The earlier “Related links” control now contains at most two named purchases, in the order they appear in the reply. The interface matches full names across case and punctuation differences and skips ambiguous names. If there are no such matches, it shows the budget link only when the reply mentions the budget. It omits the link to the currently open analysis. The API still supplies the original candidates.

### Receipt camera framing — December 18, 2026

The left pane now sets the boundaries of the photo. This supersedes the display-only crop from December 15. A tap, automatic capture and each section of a long scan use the area shown at the current zoom. PigPen can still trim the background and straighten the paper within those boundaries. When no paper outline is found, the local preview shows the same area. Tapping a single photo opens the crop editor, where you can deliberately widen the selection to recover an edge from the original camera frame.

### Receipt feedback and activity icons — December 19, 2026

Confirmed: use the receipt-reading pig, the receipt crop and notification icons, and the camera feedback from the mobile preview. Add distinct mascot motion for work in progress.

Implementation: the camera brightens its corner marks when a single photo or a new long-receipt section is captured. A single photo briefly shows a still with “Photo captured.” The upload starts during that feedback, and the camera stream stops as soon as the photo is captured. The long-receipt count stays in its existing space as sections arrive. Reduced motion uses steady corners and the same status text.

The status now distinguishes “Sending photo…” from “Waiting to read receipt…” and “Reading receipt…”. The pig moves the photo toward the phone during sending, reads down the printed lines during OCR, and files the receipt during “Saving purchase…”. The same artwork accompanies preparing and applying a crop. Queued scans show a still illustration, and a failed status check pauses the motion. Motion follows the system preference and leaves the text visible.

The crop mark appears on the existing tappable thumbnail. The notification inbox shows a glyph for purchases, approval requests, comments and monthly analyses, with the existing unread label and record links.

## Saved purchase scrolling — December 18, 2026

A saved purchase scrolls independently of the page behind it. The centered dialog keeps its title and Close button visible while scrolling through line items, actions and attachments. The page stays in place during a swipe or wheel movement beside the dialog or past either end of its contents. Closing a purchase opened from the list leaves the reader at that row. Closing one opened through a detail link still clears the link. The receipt photo viewer keeps its own zoom and dismissal gestures.

### Saved purchase layout — December 22, 2026

The purchase name and total share a summary row. Merchant, date, category and purchaser appear below it. The header uses labeled icon controls for Edit, Delete and Close. The description is one block that preserves saved line breaks.

The attachment picker accepts multiple JPEG, PNG or WebP files per selection using the existing per-file upload limit. One attachment is centered. Multiple attachments appear two across, with each preview opening the fullscreen viewer. Removal and receipt photo retention remain available on their cards.

## Adding a category — December 18, 2026

In **Budget → Manage categories**, the add form now shows the available choices together. **Shared category** gets its own monthly budget and can allow subcategories. **Shared subcategory** uses a shared parent’s budget. **Personal subcategory** shows the active profile’s Personal budget by name. The old generic Subcategory option also listed the Personal parent, which gave two paths to the same destination.

The form names the only eligible shared parent automatically or asks the user to choose when several are available. It omits unavailable choices for the selected month. Adding directly from a parent shows its name, and the budget editor still adds only top-level shared categories. Suggestions for existing subcategories identify their parent. These are presentation changes. The monthly membership, ownership and allocation rules are unchanged.

## Sir Pennysworth audio — December 19, 2026

The dashboard and monthly analysis share a rounded composer with rose 44 px controls. On screens up to 700 px the microphone sits to the left of the waveform. The waveform starts a call when the field is empty. An upward arrow sends text or finishes dictation and sends the combined question. The red square stops dictation for review. The timer stops at 30 seconds. A retry also returns the result to the draft. At the 2,000-character limit the draft stays available for editing. The microphone is disabled while the server lacks a ready local recognizer.

During a call the red handset ends voice chat. Mobile captions start collapsed. Opening the transcript shows both speakers and PigPen lookup answers. Scrolling up pauses following until the reader returns to the bottom. Closing the chat or leaving the conversation releases the microphone and discards any pending clip. Completed voice history stays on the device for seven days, scoped to the profile, month and analysis or finding.

The compact audio composer now uses a 42 px single-line field with 32 px rose circles, 18 px icons and a 14 px placeholder. Each action keeps a 44 px tap target. Text entry stays at 16 px to avoid focus zoom on mobile. The same sizing applies to Home and analysis chats.

### Voice messages in the conversation — December 19, 2026

This replaces the separate transcript described above. On Home and in monthly analyses, voice and text share a single scrolling conversation. Spoken questions use the outgoing rose bubble. Sir Pennysworth’s replies use his usual avatar and incoming bubble. Speech fragments join before formatting, so a word or dollar amount can span several updates. The view trims spaces, cleans up spacing around punctuation and supplies a missing period or question mark. Typed wording and editable dictation drafts remain intact.

The collapsed **Worked for…** row shows how long the advisor request took. Expand it to see which budget, finding or purchase records PigPen checked. Voice lookups also show the answer used for the spoken reply and any relevant links. Calls saved before timing was available show **View lookup details**. Scrolling up or opening details pauses automatic scrolling. Returning to the bottom resumes it. Stored voice history still expires after seven days and stays with the selected profile, month and analysis or finding.

The timing label now uses regular 12 px text and a smaller chevron in a 32 px row directly above the reply. It aligns with the left edge of the reply bubble. Expanded details stay at 14 px.

New voice lookups show the formatted written answer in the incoming bubble as soon as it arrives. The bubble stays in place while Sir Pennysworth speaks. The “Worked for…” row shows the spoken reply alongside supporting records. Greetings and other direct speech still appear as captions in the conversation.

The written answer supplies the wording for the read-aloud script. For example, `$25.38` stays numeric in the bubble and becomes “twenty-five dollars and thirty-eight cents” in the script.

### Sir Pennysworth’s speaking voice — December 19, 2026

Sir Pennysworth sounds like an older storybook reader with a warm, textured baritone, a light British accent and soft Rs. Short greetings flow in one breath. In longer answers he pauses briefly at punctuation. The [live audio configuration](backend-operations.md#advisor-audio) uses a saved, original voice designed from text. The generated-voice notice appears before the first call per profile in that browser. Once the call connects, the status shows a green dot followed by “Connected”.

Sir Pennysworth keeps his English accent and says budget amounts in dollars and cents. His voice messages show grouped dollar figures such as $25.38 against $16,577 allocated. An amount with cents keeps two decimal places.

### Tap the dashboard portrait

Tap Sir Pennysworth’s portrait beside **Ask Sir Pennysworth** to see a brief wiggle and hear one of eleven greetings in his saved baritone, including “Welcome to PigPen” and “Sir Pennysworth, at your service.” Each greeting plays once per shuffled round. A new round starts with a different greeting from both the first and the last of the previous round. Tapping replaces any greeting still playing. Reduced motion keeps the portrait still while the greeting plays. The heading still opens chat.

The frontend bundles the recorded greetings for offline playback after the app shell is cached. Playing a greeting requires only the tap and creates no conversation entry. The greetings use the same Baritone voice and soft English Rs as live chat. If the saved narrator or pronunciation changes, record the greetings again with the updated settings.

## Sir Pennysworth dashboard moments — December 19, 2026

Confirmed request: implement all 16 approved animations and their proposed messages and triggers, with variation. The rectangular card appears on Home above Ask Sir Pennysworth, below the monthly review when present. Opening chat hides the card. The following timing, precedence and wording choices are implementation defaults.

| Scene | Confirmed change | Example |
| --- | --- | --- |
| Portrait on a bill | First positive income for the month | And we’re off! |
| Bill rain | Another entry below the target or without a target | $1,250 just in |
| Alternating cash dance | Second earner starts recording income | Team effort! |
| Cash bath | Income reaches or passes positive expected income | You hit $4,200! |
| Hooffuls of cash | New income after the target was met | $150 extra! |
| Coin slot dance | Savings allocation added or raised | Room to save |
| Mountain dive | An increase beats an earlier positive savings plan high | A new high! |
| Thinking at the chart | A purchase reaches 75% before midmonth | Already at 75% |
| Empty satchel | A funded category crosses into the last positive 10% | $36 left |
| Giant coin | A purchase takes the household or a funded category over budget | $42 over budget |
| Bill surfing | A correction, deletion or plan change restores a nonnegative balance | Back on track! |
| Paper airplane | A request is confirmed for its sender | Off it goes! |
| Coin flip | All required reviewers approve the current revision, shown to its requester | It’s a yes! |
| Bounce and dizzy spin | A purchase linked to an approved request is recorded | It’s yours! |
| Cash register | A monthly bill is paid by creating or linking a purchase | Internet paid |
| Dancing in gold | First Home visit after a month with positive spending under its expense plan | $186 under budget |

Use the household calendar and the current dashboard month. Savings allocations represent plans. Month-end spending excludes savings allocations from the comparison. Subcategories roll up to their parent once. Income target takes priority over a second earner. Routine entries rotate rain and cash dance artwork. The giant coin lands once and holds. Other scenes loop while on screen. Reduced motion uses a representative still.

Show one card at a time. Household overspending takes priority over a category crossing, then low funds, pace, recovery and celebrations. A coincident payment celebration does not queue behind an alert. Cards expire after 24 hours or at the end of the current month, and retire if their condition no longer applies. A user may dismiss the card. Dismissals and frequency limits are per household and profile on each device. New crossings can appear after a recovery. Low and pace reminders each have one appearance per category per month. Monthly milestones do not repeat after an edit or reload.

The first synced snapshot establishes a baseline. Subsequent confirmed snapshots, including reconnects, drive the local rules. A batch can produce a single card for its net effect. No historical activity is replayed on a new installation. The previous-month comparison runs separately on Home. Wording is selected locally using confirmed records. No additional notifications, model requests or server operations are sent.

### Persistent cards and variation — December 19, 2026

The user requested a persistent card with no X and more varied triggers and messages. This update supersedes the dismissal, expiry and rotation defaults above. Home keeps the card across reloads and offline visits until a newer eligible event replaces it, its facts no longer apply, or the household month changes. Chat and historical months still hide it. Priority selects one event when several arrive together. A later event can replace even an over-budget alert. A balance change can update the existing card without changing its wording choice.

The implementation has 24 event types, each with three headline and detail pairs. Twenty events alternate between two appropriate animations. Early spending pace, overspending, sending an approval request and recording a bill payment keep the chart, giant coin, paper plane and register respectively. That gives 72 message templates and 132 message and animation combinations across the 16 scenes. Changing an amount, name, date or category does not increase those counts. Each event has its own rotation per device, household and profile. Rotations continue across months. Reopening the same card leaves its position unchanged. The client selects wording locally from confirmed records.

The following additional triggers and thresholds are implementation defaults.

| Event | When it appears | Animation choices |
| --- | --- | --- |
| Halfway to expected income | A subsequent entry reaches 50% but stays below target. The second earner takes precedence. | Surfing, portrait bill |
| Savings contribution | A new positive contribution is recorded | Coin slot, pile bounce |
| Savings goal reached | Contributions less withdrawals reach a positive monthly savings allocation. Opening savings are excluded. | Gold dance, cash bath |
| Halfway through a category | A purchase crosses 50% and stays below 75% | Chart, coin flip |
| Budget fully used | A purchase takes a funded category or household from positive to exactly zero | Satchel, chart |
| Room restored | A correction or budget edit restores more than 10% of a category from the last 0–10% | Surfing, coin flip |
| All monthly bills paid | The last of two or more bills due this month is linked to a recorded payment | Alternating cash dance, surfing |
| Wish saved | An active wish is added, shown only to its owner | Paper airplane, coin flip |

The halfway milestones, monthly savings goal and completed bill list appear once per month, with category milestones tracked separately. Contributions and wishes are per record. A new crossing to zero or back above 10% can trigger again.

## Opening chase — December 19, 2026

The approved chase replaces the thinking pig on the opening screen. A gold coin as tall as Sir Pennysworth rolls in from the left. He enters 0.75 seconds later on his back hooves, reaching for it with both front hooves. Each step kicks up a dust cloud, with a slight bounce in his belly just after each landing. The four steps per second follow eighth notes at 120 BPM. Both characters leave to the right, followed by a one-second pause.

The opening screen originally stayed visible for at least 1.5 seconds. The revised minimum is **2.5 seconds**, including when saved data is available. PigPen loads in parallel. Longer starts repeat the 4.75-second loop until the app is ready. Reduced motion shows the mid-stride illustration. The chase runs once per page launch, with the existing compact feedback for in-app work and the wheel for pull-to-refresh.

December 21, 2026 follow-up. The gap between Sir Pennysworth’s outstretched hooves and the rolling coin is now five times wider, from 43.5 to 217.5 units on the 680-unit canvas. At the same speed, he enters about 1.37 seconds after the coin and the loop repeats every 5.37 seconds. The one-second pause and 2.5-second minimum launch time are unchanged.

December 22, 2026 follow-up. Reduced the gap by 20% to 174 drawing units, four times the original spacing. Sir Pennysworth enters about 1.21 seconds after the coin and the loop repeats every 5.21 seconds.

The opening screen uses one uninterrupted blush background from edge to edge. The lighter panel, border and surrounding white area are gone. The installed app uses the same light blush for its launch background. The animation follows the device’s saved PigPen appearance and uses dark blush in dark mode.

The full horizontal PigPen logo sits above the chase. The logo contains illustrated lettering, so the “Loading…” label below the chase uses custom vector letters that follow its rounded serifs, weight and double-storey g. Both use PigPen’s rose color in light mode and its lighter rose in dark mode. The screen reader status remains plain text. Short landscape screens scale the group to keep all three elements visible.

### Pull-to-refresh with an app update — December 19, 2026

Pulling to refresh starts with the existing sync wheel. When synchronization succeeds and PigPen finds a new app version that can safely be applied, the full opening screen covers the current page during installation and activation. This also applies when the new version has already downloaded. An ordinary data refresh keeps the sync wheel.

The chase continues from its previous position after the update reload. Both sides of the reload share the 2.5-second minimum. PigPen carries the elapsed time through one reload in the current tab. A failed or timed-out install returns to the current page. Existing safeguards still defer updates during edits, pending actions, dialogs and active submissions.

### One loading screen per opening — December 19, 2026

Opening PigPen and installing an automatic update during that opening share a single loading screen. If the download outlasts the 2.5-second minimum, the original chase stays on screen until the update is ready. If the update check finishes after the dashboard has appeared, the loading screen stays dismissed. The updated page skips the chase for that reload only. The next independent opening plays it normally. When session storage is unavailable, the current browser history entry now carries the timing through the reload.

## Coin sparks — December 19, 2026

The user selected the [Coin sparks preview](../design/success-overlays/index.html) for the live app. Four spinning coins and seven gold sparkles fan out over a small part of the interface for 1.36 seconds. The overlay is decorative and lets taps through. Reduced motion skips it.

The implementation plays once on the initiating device when the server confirms a new purchase, a new approval request or a positive approval vote. Purchase entry includes manual, receipt and linked purchases. The effect starts near the approval button or the new record’s visible amount. If the purchase row is out of view, the matching month’s displayed total provides a second anchor. When the dialog closes and neither amount is visible, the burst uses the submit button’s former position. Failed attempts, edits, offline queuing and background synchronization do not launch it.

### Recovering a previously dismissed card — December 19, 2026

The old X cleared the active card on the device but kept the Home visit and event history. When a profile opens the current month on Home, PigPen checks that older history once. If the slot is empty, it reconstructs the last saved event using confirmed records and checks that the message still applies to that profile. If the old history has no event keys, it checks the previous month's wrap-up, which originally had no saved key. Recovery preserves any newer card and leaves financial records untouched. The old format did not distinguish a manual dismissal from expiry or record the winning card when several events arrived together.

### Existing overages on Home — December 19, 2026

If the current month's card is empty or its message has gone stale, Home checks the confirmed budget even if an earlier recovery already ran. A negative household balance on a funded budget takes priority. Otherwise Home shows the largest overage among funded expense and personal categories. Savings categories and unfunded categories are excluded from the category check. This fills a gap when the original purchase predates the device's history or the user previously dismissed the card. No new purchase is required.

A valid newer card keeps its place. The balance check does not record a transaction, consume a message rotation, or change which transaction events have been seen. The giant coin lands once and stays down on reload. A corrected balance clears the alert or replaces it with the corresponding recovery event.

## More Sir Pennysworth animations — December 19, 2026

The selected concepts are 1, 2, 4, 5, 6, 8, 10, 11, 13, 18, 19 and all five bonus scenes. See the [interactive gallery](../output/encore/Sir-Pennysworth.html) and [video](../output/encore/Sir-Pennysworth.mp4). The gallery uses sample data. The dashboard uses confirmed records. Each new scene loops and has a still for reduced motion. The original giant coin still falls once and holds.

The following timing, thresholds and assignments are implementation defaults. These cards share the existing one-card display and per-profile rotation. New events can displace the previous card. When changes arrive together, a household overage remains the highest priority.

| Animation | Trigger or rotation |
| --- | --- |
| Moths in the wallet | A funded category or household reaches exactly zero. Alternates with the empty satchel. |
| Runaway shopping cart | A new ordinary purchase brings the count to three or more non-bill purchases recorded within one hour in the same budget month. |
| Bottomless receipt | A new ordinary purchase is at least $250. |
| Financial vacuum | A new purchase consumes at least half of the remaining funds in a partially used category. More than 10% of its allocation remains. |
| Leaking piggy bank | Alternates with the chart on the existing early 75% pace alert. |
| Coin wrecking ball | A spending increase crosses the category limit and puts spending at least 25% above plan. |
| Coin fountain | A contribution takes net savings above the monthly target. |
| Treasure chest | Rotates in for a record savings plan or reaching a savings goal. |
| Money making machine | Alternates with the cash dance on additional income after reaching the target. |
| Bill shredder | Alternates with the register when a monthly bill is paid. |
| Money juggling act | Adding a recurring bill leaves at least two unpaid bills due today or later this month. |
| Money magnet | Alternates with bill rain on routine income. |
| Golden pancake | A category crosses its limit while at least one other funded expense or personal category is also over. |
| Dollar bill parachute | Alternates with surfing on recoveries from negative or low balances. |
| Coin treadmill | A purchase brings spending into the range of 90–100% of positive recorded income. |
| Cash cannon | A repeat earner logs at least a third of the expected income. Reaching the income target still takes precedence. |

An ordinary purchase here excludes recurring bills and purchases linked to approval requests. The cart counts entries by their creation times, so it describes purchases *logged* within an hour. Savings and spending are evaluated separately. No income source is guessed from a description. Each of the 33 event types has three complete messages, giving 99 message templates across 32 scenes.

## Sir Pennysworth carousel on Home — December 19, 2026

Home now shows up to five different applicable Sir Pennysworth animations in the existing card. Swipe left or right, tap a dot or chevron, or use the left and right arrow keys while a control has focus. The ends wrap around. One update uses the original card without controls. With no applicable updates the card stays hidden. Chat and historical months still hide it. Only the visible animation runs. Reduced motion keeps the still artwork.

The following selection rules are implementation defaults. New confirmed updates lead in the existing priority order within each sync. The carousel retains other valid updates and can fill vacancies from confirmed records on an existing installation. It checks the current household month and profile, skips duplicate animation and event types, and never infers a budget correction from a single snapshot. Pending purchases remain excluded.

Selecting a card saves its event key for that household and profile on this device. It stays selected across navigation, sync, reopening and offline use while it still applies, even if the order changes. When the selection expires, Home shows the first remaining update. Changing months starts a new set while preserving the existing artwork and message rotations. The carousel stores no amounts, titles or descriptions and makes no additional server requests.

## Sir Pennysworth motion and anatomy — December 19, 2026

The current set has 29 animations. See the [four revised scenes in motion](../output/polish/Four-reworked-scenes.mp4), the [interactive gallery](../output/polish/Sir-Pennysworth.html) and [mobile cards](../output/polish/mobile-cards.png). The gallery and screenshots use sample amounts. The live carousel continues to use confirmed household records.

The leaking bank, golden pancake and cash cannon have been retired. As an implementation default the early spending warning uses the thinking chart, multiple overages use the wrecking coin, and large income entries alternate between the magnet and bill rain. A previously saved card whose artwork was retired uses the first current choice for its event. This preserves the 33 event types and 99 message templates. Existing carousel rules still remove duplicates.

- The financial vacuum draws in the coins, then compresses Sir Pennysworth until he disappears inside the nozzle. A hiccup sends him and the coins back out to restart the loop.
- Money arrives from the right and stays attached to the magnet when he walks off with it.
- He looks apprehensive while feeding the shredder and winces as the strips come out.
- He lifts the chest lid, gets gold coins for eyes and shuts the chest with his hoof still on the edge.

Curves now carry motion through intermediate poses with matching velocities. The head, snout and mouth share a turning pose, and the forelegs bend around the cheeks. The original giant coin still lands once and holds. The other 28 scenes loop. The app honors reduced motion and only animates a visible card.

## Money magnet and treasure chest — December 19, 2026

The magnet attracts only gold coins. All 15 arrive from the right and stay attached as Sir Pennysworth carries them away. The treasure chest has a hinged lid that reveals the gold sitting inside. The pile stays in the base while the lid opens and closes. Sir Pennysworth keeps his hoof on the brass corner and gets gold coins for eyes during the reveal.

Watch [both revised animations](../output/coin-lid/Magnet-and-treasure.mp4) or open the [updated interactive gallery](../output/coin-lid/Sir-Pennysworth.html). Both use sample data. The Home carousel, financial triggers and messages are unchanged.

### Side chevrons on Home — December 19, 2026

The carousel now has a previous chevron centered on the left edge and a next chevron centered on the right edge. The bottom row and dots are gone. The text and illustration sit between the controls. The position remains available to screen readers. Swipes, keyboard navigation, the five-animation limit and saved selection are unchanged. A single update has no chevrons.

### Subtle bottom chevrons on Home — December 19, 2026

The two Home carousel chevrons sit together at the bottom center of the card. There are no dots. The 16-pixel icons use a muted version of the text color and darken in light mode or brighten in dark mode on hover, keyboard focus or press. Each has a 44 × 44 pixel tap area. A single update still hides the controls.

### Three-card carousel and replay — December 19, 2026

Home shows at most three distinct Sir Pennysworth animations at a time. The last selection keeps a place while it applies, including when it was fourth or fifth in the previous version. A swipe, chevron or arrow key starts the destination animation from the beginning. The giant coin replays on return even after landing. A plain reload still restores its landed pose, and reduced motion still shows a static frame.

Each time a card opens it gets a random background from the existing sage, rose, gold, aqua, lavender and clay palette. The last two colors are excluded so three consecutive views use different colors. A short drag or sync that leaves the same card open keeps its color. The subtle bottom chevrons and absence of dots are unchanged.

### Persistent card colors — December 19, 2026

Each Sir Pennysworth card gets a random background once, when it joins the carousel. PigPen saves that palette choice with the card's event key for the household and profile on this device. The color stays with the card through swipes, animation replays, updated amounts, reordering, profile switches and offline reopening. Existing cards without a saved color get one on upgrade. A replacement draws a new color from the six-color palette, avoiding the three previous colors. Removed cards leave no saved color behind. Dark mode uses the matching dark shade.

### Sir Pennysworth’s steps and reaches — December 20, 2026

The 29 Home animations use the opening chase as a reference for arm swings, foot placement and weight shifts. The opening chase itself is unchanged. Watch [eight scenes before and after](../output/limb-motion/Before-and-after.mp4) or [open the gallery](../output/limb-motion/Sir-Pennysworth.html). The gallery uses sample records. Expand any scene to scrub through the poses or play it at half or quarter speed.

The shoulders roll with a reach and the elbows bend away from the cheeks. The register scene now uses the hoof nearest the keys and drawer. The cart handle sits lower so the hoof can stay on it through the skid. In the coin slot dance and dizzy bounce, the same four limbs follow the whole turn from profile to front and back. A lifted leg swings around the belly. The magnet walk and treadmill run have separate stance and recovery phases. The swimming strokes follow the bend of each arm as it disappears under the bills.

Scene lengths, card selection, event triggers and replay behavior are unchanged. Reduced motion still displays a single pose. The giant coin lands once and holds.

### Sir Pennysworth’s shoulders and reach — December 20, 2026

The Home illustrations now draw the shoulders and belly with a shared outline. His shoulders stay anchored to his chest as his elbows bend. When he touches his chin or folds the paper airplane, only the forearm passes in front of his scarf and cheek. The swimmer’s shoulders follow his chest through each turn.

In this version, the wrist follows a prop exactly for the first 42 drawing units of reach. The last three units ease into extension. The full arm curve, including the elbow bend, stays within 47 units. These are drawing defaults for this character. He shifts his weight to turn the crank, lifts the chest by a brass handle near the hinge and takes shorter strides on the treadmill. The cart handle, magnet, parachute cords, tosses and dance arcs all fit his reach. The opening chase, scene durations, triggers and carousel behavior are unchanged.

Watch the [side-by-side comparison of eight scenes](../output/arm-fit/Before-and-after.mp4) or [scrub through all 29 animations](../output/arm-fit/Sir-Pennysworth.html) using sample records.

### Sir Pennysworth’s front view — December 20, 2026

Sir Pennysworth now has a fuller, rounder torso in all 26 Home animations that show him from the front. In the standing pose beside the coin stacks, the visible height from his chin to the bottom of his belly increases from about 24 to 50 drawing units. His face stays the same size. The scarf sits higher, leaving room for a lighter pink belly and a small navel. His pocket covers the navel when he takes out the paper airplane.

The front pose blends into his existing profile as he turns. His arms still bend from fixed shoulders, and the poses that touch his chin, hold a bill or grip a prop follow the new proportions. The swimmer and the portrait on the bill have their own drawings. The three profile-only Home scenes and the opening chase are unchanged. Scene durations, event triggers and reduced-motion behavior are unchanged.

With Tailscale connected, [compare the pose beside the coin stacks](https://pigpen.example.com:8445/pennysworth/belly/preview.png), [watch eight scenes side by side](https://pigpen.example.com:8445/pennysworth/belly/watch.html) or [inspect all 29 animations](https://pigpen.example.com:8445/pennysworth/belly/gallery.html). The gallery uses sample records.

### Home, Budget and Requests — December 24, 2026

The requested direction is a quieter app. Keep the animated update and Ask Sir Pennysworth on Home, the interactive budget wheel and the existing Purchases page. Remove the repeated budget and purchase summaries on Home and the standing explanation of how new months work. Combining approvals and wish lists was suggested as a way to simplify navigation.

This release uses the following layout choices. They can be adjusted independently of the household rules.

- **Home** centers the update and Sir Pennysworth in one column. Spending highlights start folded when an update is visible and open when there is no update. A current monthly analysis or preview gets a compact link while it is available. Past analyses remain accessible from the advisor. Pending changes use one shared sync notice.
- **Budget** groups month selection, the wheel and Budgeted, Spent and Remaining. Previous and next month buttons flank the month picker. The category table follows with Manage categories next to its heading. Income entries and monthly bills expand separately, with the savings balance visible between them. The month inheritance, savings calculation and over-allocation warning still apply.
- **Purchases** keeps its existing layout and purchase history. The four main destinations use the same labels and order on phones and desktops.
- **Requests** opens to Approvals by default. Switch to Wish lists to browse or add a wish. Filters stay in place while switching views. Submitting a wish for approval opens the list of open requests. The two views retain their own permissions, actions and histories. Existing links to `/approvals` and `/wish-lists` still open the appropriate view and preserve links to individual records.

### Home summary and Budget edit button — December 24, 2026

The requested follow-up restores the earlier Ask Sir Pennysworth frame, allows it slightly more room and adds one high-level overview beneath it. Keep the new Requests page and the Budget overview. Use a pencil icon for the ordinary Budget edit action.

The advisor again shows up to two spending highlights immediately, with the rose outline, the reallocation question, Review past analyses and the message field. The centered column stays wider on desktop. Larger insight text and 44-pixel prompt targets use the additional room. Opening chat temporarily hides the overview.

The four links in the overview are a layout choice. Budget left and Purchases use the month shown on the advisor. An overrun is labeled Over budget and shows its magnitude. The budget figure includes net savings and follows the same offline draft and conflict rules as Budget. Purchases use confirmed spending. Open requests and active wishes count the whole household across months and open their matching Requests views. There are no category or transaction lists on Home.

The pencil keeps the original Edit name for assistive technology and has an Edit budget tooltip. A conflicting saved budget retains the explicit Review saved budget action. This change affects the entry point only.

### Wheel and Lock & split — December 24, 2026

The Budget pencil opens a larger editor. **Wheel** and **Lock & split** use one draft. Switching tabs preserves the selection, all amounts, locks and undo history. Save budget commits the month. The overview shows the unassigned Buffer or the remaining budget, and selecting a segment still shows category details.

- Drag a white divider between two unlocked slices to move money. Arrow keys move about one percent of income. Shift with an arrow moves one cent. Selecting a category also provides plus and minus controls, including for categories with no slice yet.
- In **Lock & split**, changing one slider redistributes the difference proportionately across the other unlocked rows. When all of those start at zero, they share the difference evenly. The editor assigns rounding cents in a stable order.
- A solid rose **Locked** button shows a closed padlock. An outlined **Unlocked** button shows an open one. Each button announces its category and state. Locked rows have no slider, and a divider touching a locked category is unavailable. Removed allocations remain fixed. The editor can also lock the Buffer.
- The Buffer accounts for income left after allocations. It never creates a transaction. **Exact amounts & category order** keeps the existing dollars, percentages and ordering controls available.
- For an earlier plan above income, choose **Rebalance budget**, lock amounts that must stay fixed, choose **Rebalance** and review the result. If the fixed amounts alone exceed income, unlock a category or correct income first. A rebalance changes only the draft and can be undone. The regular and close-confirmation Save buttons both require a valid plan.

The [budget contract](backend-api.md#shared-budget-editor--december-24-2026) describes saved lock states and the income ceiling.

### Lock & split with group selection — December 24, 2026

This change replaces the earlier two-tab editor. The pencil opens **Lock & split** directly. The overview wheel still shows category details. Small allocations and zero amounts can be edited from the list without finding a narrow slice.

- Hold an unlocked category for about half a second, then tap other category names. **Select** and the category buttons provide the same controls for keyboard users. Scrolling cancels the hold. A checkmark, outline and selected count show the group. **Done** clears it.
- Drag any selected slider to move all selected amounts by the same number of cents. **Add to each** accepts a specific increase and shows the combined cost before applying it. For example, adding $5 to three rows moves $15 from the other unlocked rows. The group stops at the smallest selected amount when decreasing and at the available funds when increasing.
- Tap an underlined dollar amount, enter its exact value and choose **Set & lock**. This works on previously locked amounts and on Buffer. Removed amounts remain read-only. The dialog rejects amounts that cannot fit alongside other locks and never silently substitutes a smaller number.
- **Undo** reverses one group adjustment or the exact amount and its lock together. **Save budget** saves the monthly plan and lock states. Selection itself is temporary.

### Sir Pennysworth on Home and in the logo — December 24, 2026

The requested changes keep the current piggy bank, match its pink coloring to Sir Pennysworth, add his green handkerchief and bring the large meadow illustration from the Storybook mockup to the app.

The header and startup wordmarks use the existing pig silhouette, gold coin and lettering. The bank gets rose shading and a knotted green scarf. Its source is `frontend/src/assets/pigpen-bank.svg`. Run `backend/.venv/bin/python tools/build_pwa_icons.py` to regenerate the transparent bank, stacked profile and install icons, and favicon. The original horizontal artwork remains the source for the lettering. In dark mode the brightness adjustment for the receipt and notification icons stays on those two images so it cannot bleach the brand colors.

For this layout, the linked overview moves above the animated updates. Sir Pennysworth holds a coin in the meadow alongside the selected month, budget balance and confirmed purchases. The picture is a still from the design study. The existing event animations continue in their own card. Requests and wishes remain linked below the grass. Expanding chat hides the overview as before. The mobile prompts share a row where they fit and stack on the narrowest phones. As the keyboard opens the scroll movement accounts for the changing space below the composer. The summary uses the same totals, including over-budget and pending-plan behavior, as the earlier overview.

### Fixed income percentages — December 24, 2026

In **Lock & split**, every editable row has two underlined controls, the dollar amount followed by its percentage of expected income. A locked row says **Fixed $** or **Fixed %** under its name.

Tap the percentage to enter a share between 0 and 100 with up to two decimal places. The dialog previews the corresponding dollars. Choose **Set & lock** to apply it to the draft. The other unlocked categories adjust to fit. A fixed share follows expected income changes, while a dollar lock keeps its amount. Tap the other control to switch the lock type, or tap the closed padlock to release it. **Undo** restores both the prior value and lock type. **Save budget** shares the changes.

The percentage control is unavailable without positive income. A draft can carry an existing percentage through an income change, even if the current dollar amount rounds to zero. The income ceiling still applies. If existing allocations need adjustment after changing income, use **Rebalance** and review the result. New months inherit the applicable locks.

### Compact budget rows — December 24, 2026

In **Lock & split**, a closed padlock on a solid rose button means locked. An open padlock on an outlined button means unlocked. The icon replaces the visible button text. Each button keeps a 44 × 44 pixel tap target and announces the category and lock state to screen readers.

The [phone layout](../output/budget-compact/live-393.png) gives the category name the space freed by the narrower button. Names, dollar amounts and percentages each stay on one line. If the whole row cannot fit on a phone, the three controls move together below the name. Exceptionally long names end in an ellipsis, with the full name available to assistive technology and in the value editor.

### Restored Home and wraparound handkerchief — December 24, 2026

This revision supersedes the meadow layout above. Home returns to the earlier order and spacing. When available, the animated budget update and monthly review come first. Ask Sir Pennysworth follows, with the four linked household totals underneath. Opening chat still hides those totals. The meadow and its separate portrait have been removed from the app.

The original piggy bank keeps the updated pink palette, coin and lettering. A slimmer green band comes out behind the ear, runs into a knot on the side of the neck and continues under the chin. The same artwork supplies the header, startup wordmark, profile chooser, install icons and favicon. The dark-mode correction remains in place.

### Softer piggy bank — December 24, 2026

The logo pig now uses slightly softer pinks. The saturation multiplier in the bank's SVG filter is 0.84. The gold coin and green handkerchief are drawn separately and keep their colors. The wordmark, in-app animations and restored Home layout stay the same.

### Soft fold ears — December 24, 2026

The logo and app icon use the Soft fold ears. Draw the far ear behind the forehead and the near ear last, over the entire end of the handkerchief. Its curved outline stays continuous where the green band disappears behind it. The softer pink, gold coin, wraparound scarf, lettering and animated character stay the same.

See the [ear detail](../output/soft-fold/detail.png), [live wordmark](../output/soft-fold/live-logo.png) and [Apple touch icon](../output/soft-fold/live-icon-180.png).

### Requests tab order — December 25, 2026

Wish lists appears first, followed by Approvals. Requests still opens to Approvals by default. Each view keeps its existing content, actions and filters.

### Requests landing view

Opening Requests now starts on Wish lists. Approvals remains available in the second tab. Links to open requests and approval notifications still open Approvals, and submitting a wish for approval opens the open requests list.

Requests ordering — Newly added wishes appear at the top of the shared list. A newly recorded approval moves its request toward the top of the Approvals list. Existing filters and wish drag controls remain available.
