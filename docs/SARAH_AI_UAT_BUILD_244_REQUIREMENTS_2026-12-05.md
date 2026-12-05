SARAH AI — CONSOLIDATED DEVELOPMENT INSTRUCTIONS AND BUILD 244 UAT FEEDBACK

Date: 5 December 2026
Repository: jeetsisotia/family-hub
Current installed version: 2.1.244 (Build 244)

1. CONTEXT AND PRIMARY OBJECTIVE

Continue all development work assigned through yesterday's master specification and approved SARAH AI super-app roadmap.

This document consolidates today's complete discussion, screenshots, screen recordings, application-wide UX requirements and Build 244 UAT feedback.

It supersedes today's fragmented instructions but does not cancel yesterday's approved requirements.

Review the existing master specification, roadmap, defect tracker, active branches, pull requests, coordination issue #118 and all attached evidence.

The objective is to transform SARAH AI into a premium, intelligent, secure, high-performance super app that can progressively replace multiple standalone applications through one coherent experience.

Do not make the application complicated by continuously adding more buttons, pages, menus and separate implementations.

Simplify, consolidate, categorize and improve the existing architecture.

2. BUILD 244 UAT STATUS

Update the defect tracker as follows:

ID| Status| Remaining requirement
D01| Partially resolved| Custom categories missing from transaction selectors
D02| Reopened| Incorrect uncategorized transaction results
D03| Resolved in UAT| Preserve wallet last-four-digit fix
D04| Reverification required| Validate actual unmapped transactions
D05| Partially resolved| Internal browser and Jobs agent intelligence
D06| Partially resolved| Trip agent interaction and workflow sequencing
D07| Resolved in UAT| Preserve AI home and Agent Hub functionality
D08| Partially resolved| EMI and bank transaction reconciliation
WEB01| Pending| Deployed Web Assistant verification

Do not close partially resolved defects merely because the original checklist partially passes.

3. D08 — LOAN EMI AND BANK TRANSACTION RECONCILIATION

The historical EMI correction is working. However, there is no option to link an existing bank transaction to a specific EMI.

Implement bidirectional reconciliation.

From transaction details, provide:

- Link to loan EMI.
- Select loan.
- Select instalment.
- Review amount and payment date.
- Confirm mapping.
- View linked EMI.
- Change or remove mapping.

From loan and EMI details, provide:

- Link existing transaction.
- Search matching transactions.
- Suggested matches based on amount, date, description and account.
- Manual confirmation.
- View linked payment.
- Unlink or correct payment.

Use the KIA Seltos loan as a regression scenario:

- Total instalments: 84.
- First 24 historical instalments marked paid.
- EMI 25 amount: ₹20,660.
- Relevant transaction date: 5 December 2026.

Investigate whether the EMI expense and corresponding bank debit represent the same payment.

Prevent double counting.

Linking an existing transaction must not create another expense.

Support partial payments, multiple payments where applicable, reversals, advance payments and corrections.

Distinguish scheduled, upcoming, overdue, partially paid and paid instalments.

Never mark an EMI paid solely because its due date has passed.

Maintain an audit trail and preserve historical records.

4. D02 AND D04 — FINANCIAL FILTERING AND ACCURACY

The summary cards now display transaction counts, but the transactions shown do not correctly correspond to the missing-category filter.

Fix the underlying filtering logic.

For spending without a category:

- Include only transactions with missing, invalid or unresolved category mappings.
- Exclude correctly categorized transactions.
- Ensure displayed counts and amounts match the exact transaction records.

For spending without an account or card:

- Include only transactions without valid payment-source mappings.
- Exclude correctly mapped transactions.
- Recognize valid wallets, cash, bank accounts, FASTag and other supported payment methods.

Use one authoritative filtering implementation for:

- Dashboard counts.
- Dashboard amounts.
- Transaction lists.
- Reports.
- Financial insights.
- Android and Web.

Apply consistent date ranges, transaction classifications and Personal/Family scope.

Test actual transaction IDs rather than only matching counts.

After mapping a transaction, it must disappear from the corresponding unresolved list and update the summary immediately.

Provide individual and bulk mapping options with appropriate confirmation.

Prevent transfers, card bill payments and duplicated records from incorrectly inflating spending.

5. D03 — WALLET LAST FOUR DIGITS

This issue is resolved in user testing.

Amazon Pay wallet and ICICI FASTag no longer unnecessarily request card digits.

Preserve this correction.

Add regression coverage for:

- Cash.
- Digital wallets.
- FASTag.
- Bank accounts.
- Credit cards.
- Debit cards.
- Other supported payment methods.

Display fields conditionally according to the selected account type.

6. D01 — CUSTOM CATEGORY SYNCHRONIZATION

Emoji search and additional emoji selection functionality are now available.

However, newly created categories are missing from the transaction category selector.

The attached screenshots show a custom category named Saloon in category management, but it does not appear when changing a transaction category.

Investigate whether transaction selectors use a hardcoded built-in category list.

Implement one authoritative category repository across Android and Web.

Ensure valid custom categories are available in:

- Transaction details.
- Change category.
- Edit transaction.
- Add expense.
- Add income.
- Imported transaction mapping.
- Bulk categorization.
- Budgets.
- Reports.
- Financial insights.
- Supported AI finance actions.

Respect Spending, Income and Both category types.

Respect Personal and Family scope and permissions.

New categories should become available immediately without requiring an application restart.

Verify category creation, editing, renaming, deletion and synchronization.

Preserve historical transaction references.

Provide a complete searchable emoji library, recent emojis, supported skin tones and Unicode sequences.

Reject invalid non-emoji input where an emoji is required.

Preserve the completed emoji improvements.

7. FINANCIAL TRANSACTION DETAILS UI/UX

The current transaction bottom sheet is excessively transparent and difficult to read.

Replace it with a clean, compact and sufficiently opaque interface.

Display:

- Transaction name.
- Amount.
- Date.
- Transaction type.
- Current category.
- Payment source.
- Payment status.
- Personal/Family scope.

Provide relevant contextual actions:

- Edit details.
- Change category.
- Change payment source.
- Link to EMI or bill.
- Correct payment status.
- Classify as transfer or non-expense.
- Other supported actions.

Do not display every available category as a large chip within the transaction details sheet.

Open a dedicated searchable category picker.

Include recently used, built-in and custom categories.

Only show categories appropriate to the transaction type.

An income-only Salary category should not appear for an EMI expense.

Improve visibility, contrast, spacing and scrolling.

Apply the same standards throughout the financial module.

8. COMPLETE APPLICATION-WIDE UI/UX AUDIT

Audit every existing Android and Web screen, subpage, category, dialog, menu, toolbar and setting.

Do not restrict the audit to today's screenshots.

Identify:

- Duplicate buttons.
- Duplicate destinations.
- Repeated settings.
- Overlapping modules.
- Unnecessary navigation steps.
- Hidden important features.
- Dead or misleading controls.
- Excessive headers.
- Oversized cards.
- Excessive spacing.
- Poor visibility.
- Incorrect category placement.
- Missing search and filters.
- Noninteractive pages.
- Poor loading and empty states.
- Incorrect active navigation states.
- Inconsistent terminology.
- Accessibility issues.
- Android and Web inconsistencies.

Create an inventory of existing functionality and an old-to-new destination mapping before relocating or removing options.

One function should have one authoritative destination.

Intentional shortcuts are acceptable for important daily and emergency actions.

Preserve all existing working functionality, permissions, data and deep links.

9. GLOBAL NAVIGATION SIMPLIFICATION

Retain five primary navigation tabs:

- Home.
- Chats.
- AI.
- Browse.
- You.

Keep one consistent App Hub shortcut in the application header.

Remove unnecessary duplicate Home and App Hub buttons from primary pages and internal browser toolbars.

Simplify page headings and secondary navigation.

Maintain appropriate back navigation on nested pages.

Never trap users inside a module.

Verify why the You tab remains highlighted when opening Money, Travel and AI Tasks.

Correct active navigation state according to the actual route and navigation context.

Maintain consistent navigation across Android, mobile Web and desktop Web, adapted appropriately to screen size.

10. HOME PAGE AND SOS

Make Home the intelligent daily overview and quick-action centre.

Provide prominent access to:

- Ask Sarah.
- SOS.
- Voice assistant.
- Today's activities.
- Notifications.
- Tasks and reminders.
- Financial insights.
- Health insights.
- Family activities.

SOS must be accessible above the fold without scrolling.

Place SOS alongside important AI and daily quick actions.

Do not allow Home customization to hide essential emergency access.

Retain an appropriate secondary safety shortcut within Family Centre.

Keep Home cards compact, relevant and interactive.

Ensure summary cards open their corresponding underlying records.

11. SOS AND EMERGENCY SAFETY

Reuse the existing safety architecture.

Verify or improve approved functionality for:

- Emergency calls.
- Emergency contacts.
- SOS alerts.
- Authorized location sharing.
- Safety check-ins.
- Safety settings.
- Alert history.
- Test mode.

Provide accidental activation protection and appropriate cancellation behaviour.

Preserve permissions, consent, privacy controls and rate limits.

Provide offline emergency-call fallback where supported.

SOS must not depend on AI connectivity.

Never claim an emergency alert was successfully delivered without actual confirmation.

Test emergency workflows using simulations or authorized test contacts.

12. SIMPLIFY THE YOU PAGE

Remove the large Open App Hub button because the App Hub icon already exists in the header.

Reorganize You into the following categories:

Profile and active space

- Profile information.
- Account management.
- Account switching.
- Personal/Family space selection.
- Sign out.

Family Centre

- Families.
- Members and invitations.
- Family roles.
- Children and guardians.
- Family permissions.
- Family management.
- Secondary safety access.

Privacy & Security

- Personal sharing.
- Privacy controls.
- Security.
- Permissions.

Activity & Approvals

- Family activity.
- Pending approvals.
- Activity history.

Personalization

- Customize Home.
- Customize App Hub.
- Language.
- Accessibility.

Settings

- Application configuration.

Help & About

- Application version.
- Updates.
- Help and support.
- Legal information.

Remove duplicate family and account information.

Move family budget information to Money Insights.

Move invitation codes into controlled invitation management.

Replace the ambiguous language toggle with a proper language selector.

Avoid unnecessary exposure of sensitive information.

13. SIMPLIFY THE SETTINGS PAGE

Organize Settings into:

- Notifications.
- AI & Intelligence.
- Connected Apps.
- Data & Storage.
- Devices & Web.
- Advanced.

Provide searchable settings.

Remove repeated account, family, privacy, budget and invitation information already available elsewhere.

Combine Arrange Home and Arrange More into one Customize Layout section under Personalization.

Provide separate Home and App Hub customization sections within that screen.

Remove the manual Follow Phone, Light and Dark theme selector as previously instructed.

Use automatic page-specific themes.

Preserve accessibility preferences.

Move application version and update management to Help & About.

Preserve existing settings during migration.

14. APP HUB CATEGORIZATION

Create one compact, searchable and properly categorized App Hub.

Provide:

- Global tool search.
- Favourites.
- Recently used tools.
- Meaningful category grouping.
- Customizable ordering.

Recommended categories:

Money

Expenses, wallets, bank accounts, cards, loans, budgets, investments and insurance.

Family

Members, family management, shared tasks, calendars and safety.

Health

Steps, workouts, gym, nutrition and health records.

Travel

Trip planning, flights, hotels, transport and maps.

Career

Jobs, resume, applications and interviews.

Office

Documents, spreadsheets, presentations, PDFs and meetings.

Academy

Learning, courses, quizzes and flashcards.

Shopping

Products, comparisons, wishlists and orders.

Home & Living

Inventory, maintenance and approved smart-home functionality.

Creative

Photos, memories, design and media.

Developer

Coding, application development and website development.

Utilities

Calculator, scanner, QR, clock, converter and weather.

Reconcile these categories with yesterday's approved roadmap and actual existing functionality.

Do not remove working tools.

Do not create duplicate tools or misleading placeholders.

Keep AI accessible through its dedicated primary tab and contextual module actions.

15. D07 — AI HOME AND AGENT HUB

The Build 244 AI home and Agent Hub checklist is resolved in user testing.

Preserve:

- AI home navigation.
- Opening chat from the question input.
- Agent group navigation.
- Agent favourites.
- Planned-agent restrictions.

Continue yesterday's approved unified AI master roadmap.

Improve the AI interface without creating a parallel architecture.

Provide:

- Prominent conversational assistant.
- Searchable Agent Hub.
- Agent categories.
- Favourites.
- Recent agents.
- Research.
- Creation.
- Voice interaction.
- Supported camera and attachments.
- Automations.
- Task history.
- Approvals.
- Contextual module assistance.

Move provider configuration into AI settings.

Keep available local tools usable without an external API key.

Do not allow missing Gemini configuration to make the entire AI page unusable.

Clearly distinguish local capabilities from features requiring external connectivity.

Consolidate FamilyHub actions into the unified user-facing assistant while preserving underlying permissions and execution safeguards.

Standardize visible branding to SARAH AI.

16. COMMON AI AGENT ARCHITECTURE

The Jobs and Travel agents reveal a broader usability concern.

Agents should not merely behave as:

- Static forms.
- Website shortcut collections.
- Predefined technical checklists.
- Repetitive approval screens.
- Manual tasks presented as AI automation.

Audit every existing agent.

Implement a common intelligent, conversational and context-aware agent experience.

Each functional agent should provide:

- Clear purpose.
- Relevant input collection.
- Editable preferences.
- Persistent conversation.
- Context-aware follow-up questions.
- Supported research.
- Meaningful results.
- Intelligent recommendations.
- Appropriate comparisons.
- Task progress.
- Correct workflow sequencing.
- Relevant actions at the correct stage.
- Honest capability and connectivity indicators.
- Error handling and recovery.

Group related routine actions into an understandable workflow.

Avoid requiring separate approvals for every non-consequential planning step.

Preserve appropriate confirmation for:

- Bookings.
- Payments.
- Applications.
- External sharing.
- Sensitive data access.
- Consequential account changes.
- Other actions requiring authorization.

Do not weaken security or consent requirements.

Apply the common architecture across all existing and approved future agents.

17. AI TASKS AND AGENT ORCHESTRATION

The latest recording shows a lengthy task-oriented interface with repeated approvals and premature actions.

Replace the technical checklist experience with a clean task dashboard.

Display:

- Task name.
- Current stage.
- Progress.
- Completed research.
- Results.
- Pending decisions.
- Required approvals.
- Editable preferences.
- Conversation history.
- Pause, resume and cancel controls where supported.

Move detailed execution logs into an expandable activity section.

Preserve task context when switching between:

- AI assistant.
- Agent Hub.
- AI Tasks.
- Internal browser.
- Other application modules.

Do not lose progress when returning from an external website.

Clearly distinguish planned, running, waiting for approval, completed, failed and cancelled tasks.

Never claim an action has been completed without evidence.

18. D05 — JOBS AGENT AND INTERNAL BROWSER

Review the attached Jobs agent recording.

Supported job-search websites should open within SARAH AI's internal browser by default.

Investigate LinkedIn compatibility.

Do not automatically redirect every job search to Chrome or an external application.

Where LinkedIn or another website restricts embedded browsing or authentication, provide a secure external-browser or installed-app fallback with a clear explanation.

Do not bypass website security or authentication restrictions.

Preserve the search query, selected role, location, filters and agent conversation when opening or returning from the browser.

Improve the Jobs agent to provide genuine assistance for:

- Job search criteria.
- Role matching.
- Location preferences.
- Experience requirements.
- Salary preferences.
- Job comparison.
- Resume matching.
- Saved jobs.
- Application tracking.
- Interview preparation.
- Follow-up reminders.

Clearly distinguish actual retrieved job listings from external search links.

Do not fabricate job listings or claim an application was submitted without actual authorized submission.

Integrate these improvements with the existing Career roadmap.

19. D06 — TRIP PLANNING AGENT

Review all attached Travel recordings, including the additional recording 1000469142.mp4.

The latest recording indicates that the following regression scenario is correctly passed to Google Flights:

- Origin: Delhi.
- Destination: Dubai.
- Departure: 2 February 2027.
- Return: 8 February 2027.
- Three adult travellers.
- Round-trip search.
- Internal browser.

Preserve this working parameter mapping and independently verify it.

The remaining issue is the agent interaction and workflow sequencing.

Redesign Travel as a conversational, interactive travel assistant.

Collect and preserve:

- Origin.
- Destination.
- Departure and return dates.
- Adults and children.
- Budget.
- Flight preferences.
- Accommodation preferences.
- Activities.
- Transport requirements.
- Other relevant travel preferences.

Automatically detect or suggest international travel based on origin and destination, with manual correction.

Correct workflow

Stage 1: Understand trip requirements.

Stage 2: Confirm or edit trip details.

Stage 3: Research flights, hotels, transport and activities.

Stage 4: Compare supported options and prepare estimated costs.

Stage 5: Prepare a day-wise itinerary.

Stage 6: Shortlist preferred options.

Stage 7: Assist with booking through supported websites.

Stage 8: Obtain actual booking confirmation.

Stage 9: Offer calendar events, payment reminders, travel documents and post-booking assistance.

Do not ask to add booking-related calendar events before booking confirmation.

Do not ask to create booking-related budget reminders during initial planning.

Optional planning checklists and budget estimates may be available without representing the trip as booked.

Clearly distinguish planned, shortlisted, booked, cancelled and completed items.

Travel intelligence

Audit approved capabilities for:

- Flight comparison.
- Hotel comparison.
- Direct versus connecting flights.
- Travel budget estimation.
- Local transportation.
- Day-wise itinerary.
- Visa requirements.
- Travel insurance.
- Currency information.
- Packing checklist.
- Travel documents.
- Booking management.
- Post-booking reminders.

Use supported and authorized data sources.

Clearly distinguish live retrieved information, estimated information and external search links.

Do not fabricate prices, availability or booking confirmations.

Maintain the zero-cost policy and provide honest fallbacks where integrations are unavailable.

20. INTERNAL BROWSER SIMPLIFICATION

The current browser contains repeated Home and App Hub buttons and excessive navigation rows.

Maximize available browsing space.

Provide a compact toolbar containing relevant controls:

- Address and search bar.
- Back.
- Forward.
- Refresh.
- Tab management.
- Overflow menu.

Organize secondary functions appropriately:

- Bookmarks.
- History.
- Downloads.
- Sharing.
- Desktop site.
- External browser fallback.
- Installed application handoff.
- Supported AI page summaries.

Preserve browsing context when switching between agents and websites.

Support authorized AI assistance with webpage content where technically available.

Do not imply the AI can read or interact with websites when it lacks the necessary capability or permission.

Preserve WebView security, authentication restrictions, privacy and safe URL handling.

21. COMPLETE CHAT INTERFACE IMPROVEMENT

Improve messaging using familiar interaction patterns from WhatsApp, Telegram and iMessage while preserving SARAH AI branding.

Simplify the chat list and individual conversation interface.

Provide a clean conversation header with:

- Back navigation.
- Contact or group avatar.
- Contact or group name.
- Relevant presence or group information.
- Voice call.
- Video call.
- Overflow menu.

Move secondary actions into contextual menus:

- Search conversation.
- Shared media.
- Links and documents.
- Disappearing messages.
- Group information.
- Notification settings.
- Other advanced options.

Remove excessive icons and unnecessary navigation controls.

Improve conversation search, filters, organization and empty states.

Keep the encryption disclosure compact, accurate and expandable.

Do not claim end-to-end encryption unless actually implemented and independently verified.

22. WHATSAPP-STYLE CHAT ATTACHMENT MENU

The current attachment menu occupies almost the entire screen, has poor visibility and contains overlapping options.

Replace the long vertical list with a compact, colourful, WhatsApp-inspired bottom-sheet icon grid.

Recommended categories:

- Gallery.
- Camera.
- Document.
- Location.
- Contact.
- Audio.
- Poll.
- GIF.

Combine Camera Photo and Record Short Video into one Camera option with photo and video modes.

Combine Photo and Video into Gallery.

Combine Search GIFs and GIF into one unified GIF picker, including local GIF selection where supported.

Provide:

- Recognizable colourful icons.
- Short labels.
- Solid or sufficiently opaque background.
- Clear contrast.
- Appropriate touch targets.
- Compact responsive layout.
- Smooth animations.
- Swipe dismissal.
- Outside-tap dismissal.
- Back-button dismissal.
- Proper keyboard handling.
- Draft preservation.
- Multiple media selection.
- Media previews.
- Caption entry.
- Upload progress.
- Cancellation and retry.

Only display functional attachment options.

Preserve the conversation scroll position when opening and closing the attachment sheet.

23. FIX BLURRED SENT AND RECEIVED IMAGES

Images sent and received through chat appear blurred, including when opened in the full-screen viewer.

Investigate the entire media pipeline:

- Original source resolution.
- Media picker.
- Bitmap decoding.
- Image resizing.
- Compression.
- EXIF orientation.
- Thumbnail generation.
- Firebase Storage upload.
- Downloaded resolution.
- Cache handling.
- Full-screen rendering.
- Android and Web compatibility.

Determine whether quality loss originates from the source, sender-side processing, upload, receiver-side loading or viewer rendering.

Do not use a low-resolution thumbnail as the final full-screen image.

Load appropriate high-resolution media when opened.

Introduce three photo quality options:

Standard

Reasonable compression for faster sharing.

HD

Higher resolution with reduced compression.

Original

Preserve original file bytes where supported and permitted.

Allow users to choose quality before sending.

Display quality indicators accurately.

Preserve aspect ratio and orientation.

Avoid repeated compression.

Use optimized thumbnails, lazy loading, appropriate caching and memory-safe decoding.

Apply reasonable file-size and storage limits consistent with the zero-cost policy.

Test with known high-resolution source images.

Compare source, uploaded, downloaded and rendered dimensions and quality.

Test:

- Android to Android.
- Android to Web.
- Web to Android.
- Web to Web.

Do not close this defect merely because image upload succeeds.

Verify actual received image quality.

24. FULL-SCREEN MEDIA VIEWER

Improve image and video viewing.

Verify or implement approved functionality for:

- Pinch-to-zoom.
- Double-tap zoom.
- Swipe between shared media.
- High-resolution loading.
- Download and save.
- Forward.
- Share.
- Reply.
- Media information.
- Sender and timestamp.
- Media position within conversation.
- Video playback controls.
- Loading progress.
- Error handling and retry.

Prevent unauthorized access to private media.

Do not introduce public storage links as a workaround for media loading.

Preserve account and family access controls and cache isolation.

25. ADDITIONAL CHAT FUNCTIONALITY AUDIT

Independently audit existing and approved functionality for:

Messaging

- Reply and quoted messages.
- Forward.
- Edit.
- Delete.
- Copy.
- Pin.
- Star.
- Reactions.
- Mentions.
- Polls.

Media and attachments

- Complete searchable emoji library.
- Recent emojis.
- GIF search and playback.
- HD photos.
- Original-quality files.
- Video sharing.
- Document sharing.
- Contact sharing.
- Location sharing.

Voice messages

- Recording.
- Pause and resume.
- Preview.
- Cancellation.
- Waveform.
- Playback speed.

Chat organization

- Conversation search.
- Message search.
- Unread filters.
- Favourites.
- Pinned conversations.
- Archive.
- Muting.
- Blocking.
- Shared media gallery.

Reliability

- Multiline composer.
- Keyboard handling.
- Draft preservation.
- Offline queue.
- Upload progress.
- Failed-message retry.
- Sending, sent, delivered and read status.
- Notification reliability.

Calling

- Voice calls.
- Video calls.
- Group calls.
- Missed calls.
- Call history.
- Call lifecycle.
- Appropriate group permissions.

Synchronization

- Android and Web messages.
- Media.
- Read status.
- Conversation changes.
- Notifications.

Identify missing, incomplete or defective functionality.

Implement approved requirements according to the existing roadmap.

Do not display misleading delivery or read indicators.

Do not claim reliable calling across all networks without verification.

26. APPLICATION-WIDE DESIGN SYSTEM

Maintain a premium, futuristic AI-oriented visual identity.

Preserve the original SARAH AI logo style.

Apply automatic page-specific colours and themes.

Ensure the logo remains clearly visible on every page.

Do not introduce a manual theme switcher.

Standardize:

- Typography.
- Icons.
- Compact cards.
- Spacing.
- Visual hierarchy.
- Contrast.
- Touch targets.
- Screen layouts.
- Animations.
- Navigation.
- Forms.
- Dialogs.
- Bottom sheets.
- Contextual actions.

Improve:

- Global search.
- Central notifications.
- Approvals.
- Activity history.
- Loading states.
- Empty states.
- Error recovery.
- Offline indicators.
- Keyboard handling.
- Accessibility.
- Scroll performance.
- Responsive layouts.
- Contextual AI assistance.

Every displayed functional control must actually work.

Avoid excessive buttons, duplicated settings and unnecessary screens.

27. WEB01 — DEPLOYED WEB VERIFICATION

Independently open the deployed SARAH AI website:

https://jeetsisotia.github.io/family-hub/

Verify the actual deployed application, not only source code or a local preview.

Check whether the Agent Hub appears prominently at the top of the authenticated Assistant page.

Test:

- Desktop browser.
- Mobile browser.
- PWA where supported.
- AI home.
- Agent Hub.
- Agent groups.
- Agent favourites.
- Planned-agent restrictions.
- Conversation navigation.
- Jobs agent.
- Trip planning agent.
- Financial category synchronization.
- Financial transaction filtering.
- Loan and EMI reconciliation.
- Chat attachments.
- Image quality.
- Media viewer.
- Personal/Family scope.

Check deployed commit information, service worker behaviour and stale caches.

Record actual screenshots and verification evidence.

If authenticated access is unavailable, clearly report the blocker rather than claiming verification.

Correct confirmed Android–Web parity gaps.

28. ANDROID AND WEB PARITY

Audit every existing Android and Web page.

Maintain consistent:

- Categories.
- Terminology.
- Navigation.
- User experience.
- Financial calculations.
- AI agent behaviour.
- Chat functionality.
- Permissions.
- Authorized data synchronization.

Respect platform-specific technical restrictions.

Where exact parity is impossible, provide honest and useful alternatives.

Do not create misleading controls for unavailable functionality.

29. SECURITY, PRIVACY AND DATA INTEGRITY

Preserve existing:

- Firebase configuration.
- Authentication.
- Firestore access rules.
- Storage access rules.
- Personal and family isolation.
- Account switching safeguards.
- Financial records.
- Loan history.
- Chat history.
- Shared media.
- User preferences.
- Permissions.
- Existing security controls.

Prevent cross-account access and cache leakage.

Verify scope isolation on every affected route.

Do not send private financial, health, family or chat content to external AI providers without appropriate authorization.

Do not weaken privacy protections to improve navigation, media loading or agent capabilities.

Maintain the approved zero-cost policy.

Do not introduce paid services without authorization.

Respect existing security holds and PR restrictions.

30. COMPETITIVE AND QUALITY BENCHMARKING

Compare the relevant SARAH AI modules against leading applications and current platform standards.

Use relevant interaction patterns from:

- WhatsApp.
- Telegram.
- iMessage.
- ChatGPT.
- Gemini.
- Claude.
- Google Chrome.
- Leading personal finance applications.
- Leading family management applications.
- Leading travel and career platforms.

Review relevant Google Play Store, Apple App Store and modern Web usability standards.

Identify useful improvements without copying protected branding or introducing unnecessary complexity.

Prioritize genuine functionality, reliability, accessibility, performance and privacy over superficial feature counts.

Integrate findings into the existing roadmap rather than creating another competing roadmap.

31. TESTING AND ACCEPTANCE CRITERIA

Create a complete screen-by-screen and defect-by-defect verification matrix.

Record:

- Screen or feature.
- Existing functionality.
- Identified issue.
- Root cause.
- Proposed correction.
- Implementation status.
- Relevant commit.
- Relevant PR.
- Regression tests.
- CI results.
- Android verification.
- Web verification.
- Physical-device evidence.
- Remaining limitations.

Mandatory acceptance criteria:

- Accurate financial transaction filtering.
- Correct custom category synchronization.
- Working EMI transaction reconciliation.
- No duplicate expense accounting.
- Preserved wallet fix.
- Preserved AI home and Agent Hub fixes.
- Internal browser integration with secure fallback.
- Improved Jobs agent interaction.
- Correct Travel parameters.
- No premature booking-related calendar actions.
- Meaningful AI agent interaction.
- Clear AI task progress.
- SOS directly accessible from Home.
- Simplified You and Settings.
- No unnecessary duplicate navigation.
- Searchable categorized App Hub.
- Compact WhatsApp-style attachment menu.
- Clear sent and received images when supported by the source.
- Correct HD and original media handling.
- Improved media viewer.
- No data loss.
- No privacy regression.
- No broken deep links.
- No unauthorized external costs.

Run appropriate:

- Unit tests.
- Integration tests.
- Android tests.
- Web tests.
- Firebase rules tests.
- Security tests.
- Privacy tests.
- Regression tests.
- Upgrade tests.

Distinguish automated CI, emulator, physical-device and deployed website verification.

Do not mark untested functionality as passed.

32. DEVELOPMENT PRIORITIES

P0 — Release blockers

- Confirmed security defects.
- Cross-account or cross-family data exposure.
- Data loss or corruption.
- Critical release compatibility defects.

P1 — High priority

- Incorrect financial filtering.
- Custom category synchronization.
- EMI reconciliation.
- Duplicate-expense prevention.
- SOS accessibility.
- Blurred media investigation and correction.

P2 — Major usability improvements

- Common AI agent architecture.
- AI Tasks simplification.
- Jobs agent.
- Trip planning agent.
- Internal browser integration.
- You page simplification.
- Settings consolidation.
- Transaction details redesign.
- WhatsApp-style attachment menu.
- Media viewer.
- Chat header and composer.
- Duplicate navigation removal.
- App Hub categorization.

P3 — Continuous improvements

- Remaining approved messaging enhancements.
- Application-wide design consistency.
- Accessibility.
- Performance optimization.
- Android and Web parity.
- Remaining approved super-app roadmap.

Continue yesterday's development priorities in parallel wherever safe.

Do not defer security-critical or financial-integrity defects for cosmetic improvements.

33. REPOSITORY AND BRANCH COORDINATION

Review the actual current repository structure and relevant implementation files, including existing:

- Navigation and hubs.
- Home.
- Profile and settings.
- Family management.
- Safety and SOS.
- Universal AI chat.
- Agent orchestration.
- AI Tasks.
- Finance actions.
- Category repositories.
- Transaction filters.
- Loan and EMI logic.
- Browser.
- Chat.
- Media compression.
- Media upload and caching.
- Media viewer.
- Firebase rules.
- Web application.
- Service worker.
- Inventory and parity documentation.
- Master specification and roadmap.

Reuse working architecture.

Do not create parallel implementations for the same feature.

Coordinate existing branches and PRs.

Avoid duplicate development, conflicting changes and unnecessary rewrites.

Preserve existing release and security holds.

34. NEXT APK RELEASE REQUIREMENTS

My current installed application is now 2.1.244, Build 244.

Replace earlier build 214 and build 235 references as the current upgrade baseline.

The next APK must install directly over Build 244 without uninstalling the application or losing data.

Preserve:

- Existing application ID.
- Existing signing identity.
- Firebase configuration.
- Account access.
- Database records.
- Financial records.
- Loan history.
- Chat history.
- Media.
- Family information.
- User settings.

Use a higher version code.

Verify:

- APK signing compatibility.
- In-place upgrade.
- Database migrations.
- Preference migration.
- Existing account access.
- Family isolation.
- Financial data preservation.
- Chat and media preservation.
- Rollback and recovery arrangements.

Preserve compatibility with older supported builds where required.

Deliver incremental verified updates without waiting for the entire super-app roadmap to be completed.

Provide the actual signed APK download link through the approved release channel after satisfying existing release and authorization gates.

Do not claim physical-device upgrade compatibility unless supported by actual verification.

35. EXECUTION AND REPORTING

Save today's consolidated requirements alongside the existing master specification.

Update the master roadmap and defect tracker.

Review all screenshots and recordings attached today.

Independently identify additional confirmed defects.

Do not simply provide an audit report or implementation plan.

Start actual implementation, testing, integration and release preparation.

Take independent technical decisions for routine implementation.

Only contact me when credentials, permissions, external costs, security decisions or release authorization are genuinely required.

Maintain clear reporting of:

- Completed work.
- In-progress work.
- Pending work.
- Reopened defects.
- Newly discovered defects.
- Test evidence.
- Known limitations.
- Release blockers.
- Next APK readiness.

Continue the existing development work without unnecessary interruption.

The final objective is to make SARAH AI a reliable, secure, intelligent and premium super app with genuine AI capabilities and a simple, coherent experience across all existing and future modules.