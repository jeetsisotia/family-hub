# Owner physical-device acceptance checklist (consolidated, 19 Dec 2026)

For the owner's own phone (OnePlus, Android 16 if that is the device). Nothing below has physical-device evidence yet; emulator and unit results are not a substitute. Tick only what you see working. Use a normal in-place upgrade: do not uninstall, clear data or disable Play Protect. Report anything that fails with the build number and a screenshot.

## A. Before you start (once)
- [ ] Install the newest published build over the existing app (in-place). Existing records, family and sign-in are still there.
- [ ] Settings shows the new build number; What's New opens once.
- [ ] Notification permission and exact-alarm permission are on; battery setting for SARAH is not 'restricted'.

## B. Per release (items from each release's What's New)
Builds 345 to 366 were published; 367 is not yet.

### Build 345: Dependable notifications and safer deletes
- [ ] Tapping a bank SMS notification opens that transaction, even when the app was closed.
- [ ] Named bill-due messages (for example a phone bill) are added to Due soon automatically.
- [ ] Deleting an entry needs one confirmation, and a delete that is not accepted is shown with Retry.
- [ ] Members who can only view Family money save new entries for themselves.
- [ ] The app loads your records once when it opens, so screens fill in sooner.

### Build 346: Exact money, investments and loan planning
- [ ] New: Investments in the Money hub. Link your SIP debits from bank SMS or add what you put in; each entry says whether it was imported or entered by you.
- [ ] Totals are exact to the paisa, and Transactions now shows the same spending as Finance home.
- [ ] Money back not yet linked to a purchase is listed, so you can link it in one tap.
- [ ] Loans: see what a prepayment would save, or what closing the loan now would mean.
- [ ] Credit cards show how much of the limit is in use.
- [ ] Opening a private bank SMS entry from its notification now keeps it in your Personal list.
- [ ] If a change cannot be saved, SARAH now tells you instead of failing quietly.

### Build 347: Plans, reimbursements and year reviews
- [ ] New in the Money hub: Plans & reviews. See a year review for the financial year (April to March) or the calendar year: income, spending, saving, investing, months and top categories.
- [ ] Reimbursements: mark a spend that someone will pay you back, then link the money when it arrives; it stops counting as your spending.
- [ ] Lending: record money you lent or borrowed and see who owes whom. It never counts as spending or income.
- [ ] Sinking funds: for savings goals with a date, see what to set aside each month and whether you are on track.
- [ ] The year review lists totals for categories you may need at tax time, such as insurance and investments.

### Build 348: Safer medicines, direct editing, smarter categories and balance checks
- [ ] Marking a medicine dose as taken now counts it once, from Health, the notification or SARAH, and Undo puts back exactly one.
- [ ] Edit on a card, account, loan or memory now opens only that item, and you return to it after saving.
- [ ] Changing a category, from the category list or Edit details, shows every transaction from that merchant: choose only this one, the uncategorised ones, all, or pick them yourself, then apply with Undo.
- [ ] Merchant names that your bank cuts short now match the full name.
- [ ] When your bank or card shows a different balance or available limit, Review the difference shows both figures for the same date and the likely causes, with the entries behind them.
- [ ] A balance adjustment is saved only after you see its amount, date, reason and the balance before and after. Statement matching now asks for the statement date.
- [ ] Things you share into SARAH stay with your account, older ones are never dropped to make room, and files over 20 MB are refused instead of being saved incomplete.
- [ ] Shopping prices keep paise when you edit an item, and the bought history can show all past items.
- [ ] Votes, decisions, flashcard reviews and research saves now tell you if they could not be saved.
- [ ] Saved AI conversations are no longer cut at 100 conversations or 200 messages, the limits are shown in Conversations, and a deleted conversation stays deleted if you turn sync on later.
- [ ] Tracked jobs can be edited, removing one asks first, Prepare application no longer makes a second task for the same job, and deleting your career profile asks first.
- [ ] In chats, a message that fails again after Retry stays marked as not sent, and reactions or pins that cannot be saved now tell you.
- [ ] Edit on a subscription or insurance bill opens that subscription or policy, not the whole list.
- [ ] A gym workout is saved once even if you tap Finish twice or retry after a failure, and a workout in progress survives rotating the phone.
- [ ] Logged periods can have their dates edited, the same period cannot be added twice or overlap another, and a delete that fails now tells you.

### Build 349: Category rules you can manage
- [ ] Money → Category rules lists the merchants SARAH categorises for you. Change a rule's category, turn it off, delete it after a confirmation, or reapply it to past entries with a preview and Undo.
- [ ] Renaming, merging or deleting a category now updates the rules and subcategories that use it. Deleting one without a replacement turns its rules off instead of leaving them pointing at nothing.
- [ ] In You → App version, Take the app tour again is always at the top, and long lists of changes start collapsed with Show all.

### Build 350: Private search and safer restore
- [ ] Search looks only through what is on your phone. Your words go to connected apps or Wikipedia only when you tap that button, and recent searches are kept separately for each account.
- [ ] Restoring a backup checks which family it is from: a backup of another family is refused, and someone else's Only me entries are never copied into yours.
- [ ] A restore never overwrites or duplicates what you already have, including entries you moved between Only me and the family, and it checks on the server that every restored entry arrived.
- [ ] A backup is read back after saving to make sure it is complete, and it tells you if any picture could not be included.

### Build 351: Budgets, salary, net worth and claims
- [ ] Each budget in Insights now shows how much you can still spend per day this month, and warns early when your pace would take you over.
- [ ] Turn on Carry over for a category and what you did not spend last month is added to this month, shown on the budget. Overspending is never carried.
- [ ] Plans & reviews has a Salary tab: salary credits month by month, the day it usually arrives, how it changed, and a note if this month's salary has not been recorded yet.
- [ ] Financial health now keeps a month-by-month record of your net worth, starting this month, so you can see how it changes. It is kept only for you.
- [ ] A bank message for a spend in another currency (for example USD) is no longer imported with your rupee card limit or balance as the amount.
- [ ] Insurance claims: in Plans & reviews → Reimbursements, link a medical or repair bill to one of your policies, add the claim number, and track it as Filed, Approved, Paid or Rejected.

### Build 352: Safer buttons, foreign spends and retries
- [ ] Review and apply, and the reconcile screen, are no longer hidden behind the phone's navigation bar.
- [ ] A bank text for a spend in dollars, euros or another currency is now kept with its currency and amount. If the text gives no rupee charge, the rupee amount stays empty for you to enter, and the notification says so.
- [ ] Tapping Retry on an assistant action that did not save can no longer add the same task, expense, vital or workout twice.

### Build 353: Medicine supply in days
- [ ] Medicine refill warnings now count days of doses left from the times you set, instead of a fixed number of tablets. A medicine taken three times a day warns sooner than one taken once.
- [ ] A course that ends before your stock does no longer asks for a refill. These are plain counts from the numbers you entered, assuming one unit per dose, not medical advice.

### Build 354: Money accuracy and safer edits
- [ ] Bank texts like USD25.00, or with the card limit stated before the spend, no longer record the limit as what you spent. A rupee spend after a stated limit uses the spend.
- [ ] Salary: a mid-month bonus no longer moves your usual salary day, and a note like salary advance repaid to a friend is not counted as pay.
- [ ] Budget days left are counted by calendar day, so a clock change cannot show the wrong number.
- [ ] Goals keep every person's exact total even after more than 1,000 contributions.
- [ ] If two people edit one record, an amount you did not change cannot overwrite the other person's newer amount, and a field you cleared stays cleared.
- [ ] Tapping Taken on a medicine notification clears it only after the dose is saved; if saving fails it stays and tells you.

### Build 355: Private medicine alerts and your trends
- [ ] Medicine reminders now show only "Medicine reminder" on the lock screen. The medicine's name appears once the phone is unlocked.
- [ ] Health shows how each vital changed between your own readings over 7, 30 or 90 days. These are plain differences, never labelled normal or high.
- [ ] Gym history shows your heaviest set and estimated 1-rep max per exercise, with a note when the latest workout set a new heaviest weight.

### Build 356: Fewer wrong amounts, better medicine counts
- [ ] Bank messages with a reference number that starts with a currency code (for example Ref SAR1234) are no longer mistaken for a foreign spend. The rupee amount is recorded as before.
- [ ] Medicine supply now counts days on your own calendar, so the last day of a course is right early in the morning and late in the evening.
- [ ] Older goals that kept only their latest 200 contributions now show the rest as Earlier contributions, so each person's share adds up to the saved total.

### Build 357: Safer goal withdrawals
- [ ] Taking money out of a goal can no longer remove more than is saved, so nobody's share goes negative.
- [ ] Bank messages with an Auth reference such as Auth CHF12345 are no longer read as a foreign spend.

### Build 365: Private by account, neutral health numbers
- [ ] This build can no longer be opened with developer debugging tools, so your private data on the phone is better protected. It installs over your current version and keeps everything.
- [ ] Emergency contacts and your emergency card now stay with the account that saved them. Signing out clears them from the phone, and signing in as someone else starts empty.
- [ ] BMI shows only the number everywhere, with no labels or colours, calculated the same way on every screen.
- [ ] A dose taken when less than a whole unit of stock is left is recorded and marked not counted, so stock never goes below zero.
- [ ] Impossible readings (for example 150 percent oxygen) are left out of trends, and mixed units no longer show a meaningless range.

### Build 366: Safer reminders, phone numbers and amounts
- [ ] Medicine times are picked one by one with a time picker. A time that is mistyped is never guessed or dropped, and older schedules the app cannot read for sure are flagged for you to check.
- [ ] Emergency contact numbers typed with Hindi or Arabic digits now work for texts, calls and WhatsApp. Numbers with a wrong plus sign or another country code are no longer mixed up.
- [ ] Amounts typed with any keyboard digits are read correctly, and the Amount paid screen now says what is wrong instead of just greying out the button.
- [ ] A medicine or course that ends before it starts is no longer saved; you are asked to pick a later last day.
- [ ] Shared goals keep each person's deposits and withdrawals separately and never show a negative share.
- [ ] Settings has a new Alerts and sound section that shows why a reminder may be silent and can play a test alert.
- [ ] Older medicines whose times or dates look wrong are flagged for you to check. Until you do, their reminders keep ringing exactly as before.

### Build 367: Medicines: amounts, units and schedules that match your day
- [ ] Each time of day can have its own amount and a before or after food note, for example 10 ml in the morning and 5 ml in the afternoon.
- [ ] Choose the unit (tablet, ml, drop and more), how often (every day, every other day, weekdays, weekends, once a week or as needed) and a status (paused, discontinued or archived stop reminders but keep your history).
- [ ] Stock now follows the real amount you take. Undo gives back exactly what that dose used, and two phones marking the same dose count it once.
- [ ] Skip a dose on purpose from Today. It is kept in your history and does not count as missed.
- [ ] The month-end forecast waits until there is enough to go on: from the 7th day, or once you have a complete earlier month. One big payment on the 1st is no longer multiplied out.
- [ ] Valid splits are no longer refused: three people at 33.33% each, and shares written as 2x and 1x.
- [ ] Bench Press and Bench  Press now count as one exercise, and a workout moved to someone else stops counting for the previous person.
- [ ] Older medicines keep working as before: an amount you have not entered counts as one unit per dose, and the app says so. You still choose every dose yourself.

## C. Cross-cutting device checks (never done on a device)
- [ ] Reminders: a medicine, a bill and a task reminder each fire at their time, with sound, with the screen off, and after a reboot.
- [ ] Tapping a notification opens the exact record, and Back returns sensibly.
- [ ] SMS: a real bank SMS creates one transaction, not two; a repeated import creates no duplicates.
- [ ] Two accounts on one phone never see each other's private records.
- [ ] Backup then restore on the same phone returns the same data.
- [ ] Medicines (367, after release): several doses a day with different amounts, mark taken, undo, stock goes down and back exactly; a paused medicine gives no reminder.
- [ ] Do not test on live money or medicine you rely on; use a spare test record.
