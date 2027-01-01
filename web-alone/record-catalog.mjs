/**
 * Browser editors for the portable item records already implemented on Android.
 * Field tuples intentionally retain app.js's [key, label, kind, required] contract.
 * Arrays mean select choices; scalar kinds are text, area, number, date, time,
 * member and boolean. Dynamic choices and conditional fields live in fieldMeta.
 *
 * This is record-editor parity, not the native specialist workflows (loan
 * payments, split settlement, medicine adherence, habit streaks or flashcard study).
 * Run `node tools/web-test/record-catalog.mjs` after changing either platform.
 */

export const MONEY_CATEGORIES = ["Groceries", "Rent", "Utilities", "Education", "Health", "Transport", "Travel", "Fuel", "Dining", "Shopping", "Entertainment", "EMI", "Insurance", "Salary", "Other"];
export const PAYMENT_METHODS = ["UPI", "Credit card", "Debit card", "Net banking", "Wallet", "FASTag", "Cash", "EMI", "Pay later", "Cheque", "Auto-debit", "Other"];
export const RECORD_GROUPS = [{"id": "money", "title": "Money & business"}, {"id": "home", "title": "Home, shopping & living"}, {"id": "family", "title": "Chats & family"}, {"id": "health", "title": "Health & wellbeing"}, {"id": "plan", "title": "Plans, work & documents"}, {"id": "tools", "title": "Apps & utilities"}, {"id": "learning", "title": "Learn & research"}];

export const RECORD_SPECS = {
  vault: {
    col: "items",
    title: "Home item",
    moduleTitle: "Home Vault",
    route: "home_vault",
    group: "home",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#VaultModule",
    titleKey: "title",
    fields: [
      ["title", "Item name", "text", 1],
      ["category", "Category", ["Electronics", "Appliance", "Furniture", "Jewellery", "Tools", "Other"]],
      ["brand", "Brand", "text"],
      ["model", "Model", "text"],
      ["serialNumber", "Serial number", "text"],
      ["purchaseDateMillis", "Purchase date", "date"],
      ["amountInr", "Price (₹)", "number"],
      ["warrantyExpiryMillis", "Warranty expires", "date"],
      ["nextServiceMillis", "Next service due", "date"],
      ["serviceProvider", "Service provider", "text"],
      ["servicePhone", "Service phone", "text"],
      ["notes", "Invoice details, repairs and maintenance history", "area"],
    ],
    subtitleKeys: ["category", "brand", "model"],
    amountKey: "amountInr",
    phoneKey: "servicePhone",
    dateKeys: [{"key": "warrantyExpiryMillis", "label": "Warranty ends"}, {"key": "nextServiceMillis", "label": "Service due"}],
    privateDefault: false,
    emptyText: "Add everything you buy for the home: invoice details, warranty and service dates.",
  },
  document: {
    col: "items",
    title: "Document",
    moduleTitle: "Documents",
    route: "documents",
    group: "plan",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#DocumentsModule",
    titleKey: "title",
    fields: [
      ["title", "Document name", "text", 1],
      ["category", "Type", ["Aadhaar", "PAN", "Passport", "Driving licence", "Voter ID", "Vehicle RC", "Health insurance", "Life insurance", "Vehicle insurance", "Vehicle PUC", "Warranty", "Property", "Bank", "Education", "Other"]],
      ["holder", "Belongs to", "member"],
      ["number", "Document or policy number", "text"],
      ["expiryDateMillis", "Expires or renews on", "date"],
      ["remindBefore", "Remind me", ["7 days before", "15 days before", "30 days before", "60 days before", "90 days before"]],
      ["renewalStatus", "Renewal", ["Not started", "In progress", "Renewed", "Not renewing"]],
      ["renewalNotes", "Renewal notes (agent, documents needed)", "area"],
      ["notes", "Where the original is kept, other details", "area"],
    ],
    subtitleKeys: ["category", "holder", "number"],
    dateKeys: [{"key": "expiryDateMillis", "label": "Expires"}],
    privateDefault: false,
    emptyText: "Keep a record of your documents and get reminders before they expire. (Details only, no file uploads.)",
    note: "Document details and renewal tracking only; the mobile app does not upload document files.",
  },
  health: {
    col: "items",
    title: "Health record",
    moduleTitle: "Health",
    route: "health",
    group: "health",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#HealthModule",
    titleKey: "title",
    fields: [
      ["memberName", "Family member", "member", 1],
      ["category", "Type", ["Health profile", "Medicine", "Appointment", "Vaccination", "Medical report", "Health insurance"]],
      ["title", "Title (for example BP tablet, Dr Sharma visit)", "text", 1],
      ["dateMillis", "Date or next due", "date"],
      ["notes", "Details: dose, doctor, blood group, allergies", "area"],
    ],
    subtitleKeys: ["memberName", "category", "notes"],
    dateKeys: [{"key": "dateMillis", "label": "Due"}],
    alertOverdue: false,
    alertDays: 7,
    privateDefault: true,
  },
  vehicle: {
    col: "items",
    title: "Vehicle",
    moduleTitle: "Vehicles",
    route: "vehicles",
    group: "home",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#VehiclesModule",
    titleKey: "title",
    fields: [
      ["title", "Vehicle (for example Honda City)", "text", 1],
      ["category", "Type", ["Car", "Bike", "Scooter", "Other"]],
      ["regNumber", "Registration number", "text"],
      ["insuranceExpiryMillis", "Insurance expires", "date"],
      ["pucExpiryMillis", "PUC expires", "date"],
      ["serviceDueMillis", "Next service due", "date"],
      ["lastServiceMillis", "Last service", "date"],
      ["vendor", "Service centre or mechanic", "text"],
      ["phone", "Their phone", "text"],
      ["warrantyExpiryMillis", "Warranty or extended warranty ends", "date"],
      ["notes", "RC details, service history, challans", "area"],
    ],
    externalMediaFields: [{"key": "receiptPhoto", "label": "Service bill or insurance copy"}],
    note: "Receipt images remain on the device where they were added; editing these details preserves their references.",
    subtitleKeys: ["category", "regNumber"],
    dateKeys: [{"key": "insuranceExpiryMillis", "label": "Insurance"}, {"key": "pucExpiryMillis", "label": "PUC"}, {"key": "serviceDueMillis", "label": "Service"}, {"key": "warrantyExpiryMillis", "label": "Warranty ends"}],
    privateDefault: false,
  },
  property: {
    col: "items",
    title: "Property",
    moduleTitle: "Property",
    route: "property",
    group: "home",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#PropertyModule",
    titleKey: "title",
    fields: [
      ["title", "Property", "text", 1],
      ["category", "Type", ["House", "Flat", "Plot", "Shop", "Rented out", "Rented in", "Other"]],
      ["location", "Location", "text"],
      ["amountInr", "Rent or value (₹)", "number"],
      ["taxDueMillis", "Property tax due", "date"],
      ["rentDueMillis", "Rent due", "date"],
      ["notes", "Papers, maintenance, tax records", "area"],
    ],
    subtitleKeys: ["category", "location"],
    amountKey: "amountInr",
    dateKeys: [{"key": "taxDueMillis", "label": "Tax due"}, {"key": "rentDueMillis", "label": "Rent due"}],
    privateDefault: false,
  },
  subscription: {
    col: "items",
    title: "Subscription",
    moduleTitle: "Subscriptions",
    route: "subscriptions",
    group: "money",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#SubscriptionsModule",
    titleKey: "title",
    fields: [
      ["title", "Name", "text", 1],
      ["provider", "Provider (for example Netflix, Jio)", "text"],
      ["status", "Status", ["Active", "Paused", "Cancelled"]],
      ["category", "Type", ["OTT", "Music", "Software", "Membership", "Gym", "Insurance", "Utility", "Other"]],
      ["paymentMethod", "Paid with", ["UPI", "Credit card", "Debit card", "Net banking", "Wallet", "FASTag", "Cash", "EMI", "Pay later", "Cheque", "Auto-debit", "Other"]],
      ["amountInr", "Amount (₹)", "number", 1],
      ["cycle", "Billing cycle", ["Monthly", "Quarterly", "Half-yearly", "Yearly"]],
      ["renewalMillis", "Renews on", "date"],
      ["notes", "Plan, account, notes", "area"],
    ],
    subtitleKeys: ["category", "cycle"],
    amountKey: "amountInr",
    repeatKey: "cycle",
    kind: "subscription",
    dateKeys: [{"key": "renewalMillis", "label": "Renews"}],
    alertOverdue: false,
    alertDays: 7,
    privateDefault: true,
  },
  loan: {
    col: "items",
    title: "Loan",
    moduleTitle: "Loans & EMIs",
    route: "loans",
    group: "money",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#LoansModule",
    titleKey: "title",
    fields: [
      ["title", "Loan name", "text", 1],
      ["loanType", "Type", ["Home", "Car", "Two-wheeler", "Personal", "Education", "Gold", "Credit card EMI", "Business", "Other"]],
      ["lender", "Bank or lender", "text"],
      ["principal", "Loan amount (₹)", "number"],
      ["interestRate", "Interest rate (% a year)", "number"],
      ["tenureMonths", "Tenure (months)", "number"],
      ["startMillis", "First EMI date", "date"],
      ["emiAmount", "Monthly EMI (₹, empty = work it out)", "number"],
      ["paidInstallments", "Number of EMIs already paid (count, not ₹)", "number"],
      ["amountInr", "Principal outstanding today (₹, if known)", "number"],
      ["nextDueMillis", "Next EMI due (if no first EMI date)", "date"],
      ["account", "EMI paid from", ["None"]],
      ["notes", "Loan account number, notes", "area"],
    ],
    fieldMeta: {"account": {"dynamic": "accounts"}},
    subtitleKeys: ["loanType", "lender"],
    amountKey: "amountInr",
    kind: "loan",
    dateKeys: [{"key": "nextDueMillis", "label": "EMI due"}],
    privateDefault: false,
  },
  staff: {
    col: "items",
    title: "Staff member",
    moduleTitle: "Staff",
    route: "staff",
    group: "home",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#StaffModule",
    titleKey: "title",
    fields: [
      ["title", "Name", "text", 1],
      ["category", "Role", ["Maid", "Cook", "Driver", "Gardener", "Security", "Other"]],
      ["phone", "Phone", "text"],
      ["amountInr", "Monthly salary (₹)", "number"],
      ["salaryDueMillis", "Salary due on", "date"],
      ["notes", "Timings, leave record, notes", "area"],
    ],
    subtitleKeys: ["category", "phone"],
    amountKey: "amountInr",
    repeatKey: "repeat",
    phoneKey: "phone",
    dateKeys: [{"key": "salaryDueMillis", "label": "Salary due"}],
    alertOverdue: false,
    alertDays: 5,
    privateDefault: false,
    constants: {"repeat": "MONTHLY"},
  },
  emergency: {
    col: "items",
    title: "Emergency contact",
    moduleTitle: "Emergency",
    route: "emergency",
    group: "health",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#EmergencyModule",
    titleKey: "title",
    fields: [
      ["title", "Name", "text", 1],
      ["category", "Type", ["Contact", "Doctor", "Hospital", "Police or fire", "Insurance helpline", "Medical info", "Other"]],
      ["phone", "Phone", "text"],
      ["notes", "Details (blood group, address, allergies)", "area"],
    ],
    subtitleKeys: ["category", "phone", "notes"],
    phoneKey: "phone",
    alerts: false,
    privateDefault: false,
    emptyText: "Add emergency contacts, doctors and critical medical information.",
  },
  notice: {
    col: "items",
    title: "Notice",
    moduleTitle: "Notice Board",
    route: "notices",
    group: "family",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#NoticesModule",
    titleKey: "title",
    fields: [
      ["title", "Headline", "text", 1],
      ["notes", "Message", "area"],
    ],
    subtitleKeys: ["notes", "createdByName"],
    newestFirst: true,
    autoCreatedAt: true,
    alerts: false,
    privateDefault: false,
    emptyText: "No announcements yet. Post something the whole family should see.",
  },
  settle: {
    col: "items",
    title: "Shared expense",
    moduleTitle: "Settle Up",
    route: "settle",
    group: "money",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#SettleModule",
    titleKey: "title",
    fields: [
      ["title", "What was it for", "text", 1],
      ["amountInr", "Amount (₹)", "number", 1],
      ["paidBy", "Paid by", "member", 1],
      ["splitWith", "Split with (names, comma-separated; empty = everyone)", "text"],
      ["splitMode", "How to split", ["Equally", "Exact amounts", "Percentages", "Shares"]],
      ["splitDetail", "Amount, % or shares per person (e.g. Asha 500, Ravi 300)", "text"],
      ["trip", "Trip (optional, to split trip costs)", "text"],
      ["notes", "Notes", "area"],
    ],
    fieldMeta: {"splitDetail": {"when": {"key": "splitMode", "notIn": ["", "Equally"]}}},
    subtitleKeys: ["paidBy", "notes"],
    amountKey: "amountInr",
    doneKey: "settled",
    doneLabel: "Settled",
    kind: "settle",
    newestFirst: true,
    autoCreatedAt: true,
    alerts: false,
    privateDefault: false,
    constants: {"settled": false},
    emptyText: "Add shared expenses: split equally, by exact amounts, % or shares. The app works out the fewest payments.",
  },
  maintenance: {
    col: "items",
    title: "Maintenance record",
    moduleTitle: "Maintenance",
    route: "maintenance",
    group: "home",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#MaintenanceModule",
    titleKey: "title",
    fields: [
      ["title", "What needs doing (for example AC service)", "text", 1],
      ["category", "Type", ["AC service", "Water purifier", "Appliance", "Plumbing", "Electrical", "Painting", "Pest control", "Water tank", "Other"]],
      ["vendor", "Vendor or technician", "text"],
      ["purchaseMillis", "Bought on (appliances)", "date"],
      ["warrantyStartMillis", "Warranty starts", "date"],
      ["warrantyExpiryMillis", "Warranty ends", "date"],
      ["lastServiceMillis", "Last service", "date"],
      ["phone", "Phone", "text"],
      ["costInr", "Last cost (₹)", "number"],
      ["nextDueMillis", "Next due", "date"],
      ["repeat", "Repeats", ["None", "Monthly", "Quarterly", "Yearly"]],
      ["notes", "Notes", "area"],
    ],
    externalMediaFields: [{"key": "receiptPhoto", "label": "Receipt, invoice or warranty card"}],
    note: "Receipt images remain on the device where they were added; editing these details preserves their references.",
    subtitleKeys: ["category", "vendor"],
    amountKey: "costInr",
    repeatKey: "repeat",
    phoneKey: "phone",
    dateKeys: [{"key": "nextDueMillis", "label": "Due"}, {"key": "warrantyExpiryMillis", "label": "Warranty ends"}],
    alertOverdue: true,
    alertDays: 14,
    privateDefault: false,
  },
  note: {
    col: "items",
    title: "Family note",
    moduleTitle: "Family Notes",
    route: "notes",
    group: "family",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#NotesModule",
    titleKey: "title",
    fields: [
      ["title", "Title", "text", 1],
      ["category", "Type", ["Idea", "Recipe", "Wifi or codes", "Gift idea", "Other"]],
      ["notes", "Note", "area"],
    ],
    subtitleKeys: ["notes"],
    newestFirst: true,
    autoCreatedAt: true,
    alerts: false,
    privateDefault: false,
    emptyText: "Keep quick notes, recipes and ideas that everyone in the family can see.",
  },
  meal: {
    col: "items",
    title: "Meal",
    moduleTitle: "Meal Planner",
    route: "meals",
    group: "home",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#MealsModule",
    titleKey: "title",
    fields: [
      ["title", "Dish", "text", 1],
      ["category", "Meal", ["Breakfast", "Lunch", "Snack", "Dinner"]],
      ["dateMillis", "Day", "date", 1],
      ["notes", "Ingredients or notes", "area"],
    ],
    subtitleKeys: ["category", "notes"],
    dateKeys: [{"key": "dateMillis", "label": "Planned"}],
    alerts: false,
    privateDefault: false,
    emptyText: "Plan what the family will eat. Add a dish and a day.",
  },
  chore: {
    col: "items",
    title: "Chore",
    moduleTitle: "Chores",
    route: "chores",
    group: "home",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#ChoresModule",
    titleKey: "title",
    fields: [
      ["title", "Chore", "text", 1],
      ["assignedTo", "Assigned to", "member"],
      ["dueMillis", "Due", "date"],
      ["repeat", "Repeats", ["None", "Weekly", "Monthly"]],
      ["notes", "Notes", "area"],
    ],
    subtitleKeys: ["assignedTo", "repeat"],
    repeatKey: "repeat",
    doneKey: "done",
    doneLabel: "Done",
    dateKeys: [{"key": "dueMillis", "label": "Due"}],
    alertDays: 3,
    privateDefault: false,
    constants: {"done": false},
    emptyText: "Share out the chores and see who does what.",
  },
  birthday: {
    col: "items",
    title: "Birthday or anniversary",
    moduleTitle: "Birthdays",
    route: "birthdays",
    group: "family",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#BirthdaysModule",
    titleKey: "title",
    fields: [
      ["title", "Name", "text", 1],
      ["category", "Occasion", ["Birthday", "Anniversary", "Other"]],
      ["dateMillis", "Date", "date", 1],
      ["repeat", "Repeats", ["Yearly", "None"]],
      ["notes", "Gift ideas, notes", "area"],
    ],
    subtitleKeys: ["category", "notes"],
    repeatKey: "repeat",
    dateKeys: [{"key": "dateMillis", "label": "On"}],
    alertOverdue: false,
    alertDays: 14,
    privateDefault: false,
    constants: {"repeat": "YEARLY"},
    emptyText: "Add birthdays and anniversaries so nobody is forgotten.",
  },
  pet: {
    col: "items",
    title: "Pet",
    moduleTitle: "Pets",
    route: "pets",
    group: "home",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#PetsModule",
    titleKey: "title",
    fields: [
      ["title", "Pet name", "text", 1],
      ["category", "Kind", ["Dog", "Cat", "Bird", "Fish", "Other"]],
      ["vetName", "Vet", "text"],
      ["phone", "Vet phone", "text"],
      ["vaccineDueMillis", "Next vaccination", "date"],
      ["notes", "Food, medicines, notes", "area"],
    ],
    subtitleKeys: ["category", "vetName"],
    phoneKey: "phone",
    dateKeys: [{"key": "vaccineDueMillis", "label": "Vaccination"}],
    alertOverdue: true,
    alertDays: 14,
    privateDefault: false,
  },
  school: {
    col: "items",
    title: "School record",
    moduleTitle: "School",
    route: "school",
    group: "family",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#SchoolModule",
    titleKey: "title",
    fields: [
      ["title", "What (fee, exam, event)", "text", 1],
      ["category", "Type", ["Fee", "Exam", "Event", "Homework", "Holiday", "Other"]],
      ["childName", "Child", "member"],
      ["amountInr", "Amount (₹)", "number"],
      ["dueMillis", "Date", "date"],
      ["notes", "Notes", "area"],
    ],
    subtitleKeys: ["category", "childName"],
    amountKey: "amountInr",
    doneKey: "done",
    doneLabel: "Done",
    dateKeys: [{"key": "dueMillis", "label": "On"}],
    alertDays: 14,
    privateDefault: false,
    constants: {"done": false},
  },
  goal: {
    col: "items",
    title: "Savings goal",
    moduleTitle: "Savings Goals",
    route: "goals",
    group: "money",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#GoalsModule",
    titleKey: "title",
    fields: [
      ["title", "Goal (for example new car)", "text", 1],
      ["amountInr", "Target (₹)", "number", 1],
      ["savedInr", "Saved so far (₹)", "number"],
      ["targetMillis", "Target date", "date"],
      ["notes", "Notes", "area"],
      ["archived", "Archived (hide from the progress card)", "boolean"],
    ],
    subtitleKeys: ["savedInr", "notes"],
    amountKey: "amountInr",
    doneKey: "done",
    doneLabel: "Achieved",
    dateKeys: [{"key": "targetMillis", "label": "Target"}],
    alertOverdue: false,
    alertDays: 30,
    privateDefault: false,
    constants: {"done": false},
  },
  challenge: {
    col: "items",
    title: "Savings challenge",
    moduleTitle: "Savings Challenges",
    route: "challenges",
    group: "money",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#ChallengesModule",
    titleKey: "title",
    fields: [
      ["title", "Name (for example Holiday fund)", "text", 1],
      ["kind", "Challenge", ["52-week challenge", "Same amount every day", "Same amount every week", "No-spend days"], 1],
      ["stepInr", "Amount (₹): week 1 for the 52-week challenge, or each day or week", "number"],
      ["length", "How many days or weeks (not for 52-week)", "number"],
      ["startMillis", "Start date", "date", 1],
      ["savedInr", "Saved so far (₹)", "number"],
      ["notes", "Notes", "area"],
    ],
    fieldMeta: {"stepInr": {"when": {"key": "kind", "notIn": ["No-spend days"]}}, "length": {"when": {"key": "kind", "notIn": ["52-week challenge"]}}, "savedInr": {"when": {"key": "kind", "notIn": ["No-spend days"]}}},
    subtitleKeys: ["kind", "savedInr"],
    amountKey: "savedInr",
    doneKey: "done",
    doneLabel: "Completed",
    alertOverdue: false,
    privateDefault: false,
    constants: {"done": false},
  },
  medicine: {
    col: "items",
    title: "Medicine",
    moduleTitle: "Medicines",
    route: "medicines",
    group: "health",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#MedicinesModule",
    titleKey: "title",
    fields: [
      ["title", "Medicine name", "text", 1],
      ["memberName", "For", "member"],
      ["dose", "Dose (for example 1 tablet or 5 ml)", "text"],
      ["times", "Times, 24-hour (for example 08:00, 20:00)", "text", 1],
      ["food", "When", ["After food", "Before food", "With food", "Any time"]],
      ["startMillis", "Start date", "date"],
      ["endMillis", "Last day (leave empty if ongoing)", "date"],
      ["stock", "Tablets or doses left", "number"],
      ["notes", "Notes (doctor, purpose)", "area"],
    ],
    subtitleKeys: ["memberName", "dose", "times", "food"],
    kind: "medicine",
    dateKeys: [{"key": "endMillis", "label": "Course ends"}],
    alertOverdue: false,
    alertDays: 3,
    privateDefault: true,
    emptyText: "Add medicines with their times. Sarah AI reminds you at each time and you can mark them as taken.",
  },
  reminder: {
    col: "items",
    title: "Reminder",
    moduleTitle: "Reminders",
    route: "reminders",
    group: "plan",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#RemindersModule",
    titleKey: "title",
    fields: [
      ["title", "Remind me to", "text", 1],
      ["dateMillis", "Date", "date", 1],
      ["time", "Time (leave empty for all day)", "time"],
      ["repeat", "Repeats", ["None", "Daily", "Weekly", "Monthly", "Yearly", "Every few days"]],
      ["everyDays", "Repeat every how many days", "number"],
      ["earlyAlert", "Early alert", ["No early alert", "5 minutes before", "15 minutes before", "30 minutes before", "1 hour before", "1 day before"]],
      ["memberName", "Whose phone rings", "member"],
      ["notes", "Notes", "area"],
      ["category", "Category", ["", "Bills", "Health", "Family", "Work", "Home", "Other"]],
    ],
    fieldMeta: {"everyDays": {"when": {"key": "repeat", "equals": "Every few days"}}},
    subtitleKeys: ["timeText", "repeat", "memberName", "notes"],
    repeatKey: "repeat",
    doneKey: "done",
    doneLabel: "Done",
    dateKeys: [{"key": "dateMillis", "label": "Remind"}],
    alertDays: 2,
    privateDefault: true,
    constants: {"done": false},
    emptyText: "Set a reminder with a date and time and you'll get a notification right on time.",
    snooze: true,
    webOnlyFields: ["category"],
  },
  food: {
    col: "items",
    title: "Food diary entry",
    moduleTitle: "Food diary",
    route: "food",
    group: "health",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#FoodModule",
    titleKey: "title",
    fields: [
      ["title", "What you ate (for example 2 rotis and dal)", "text", 1],
      ["meal", "Meal", ["Breakfast", "Lunch", "Dinner", "Snack"]],
      ["kcal", "Calories (kcal, optional)", "number"],
      ["dateMillis", "Date", "date", 1],
      ["memberName", "Whose", "member"],
      ["notes", "Notes", "area"],
    ],
    subtitleKeys: ["meal", "kcalText", "memberName"],
    kind: "food",
    dateKeys: [{"key": "dateMillis", "label": "Eaten"}],
    newestFirst: true,
    alerts: false,
    privateDefault: true,
    emptyText: "Note what you eat, with calories if you know them. Only you see it unless you share it. Sarah AI does not estimate calories or give diet advice.",
  },
  vital: {
    col: "items",
    title: "Vital reading",
    moduleTitle: "Health readings",
    route: "vitals",
    group: "health",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#VitalsModule",
    titleKey: "kind",
    fields: [
      ["kind", "Reading", ["Weight (kg)", "Blood pressure", "Sugar fasting", "Sugar after food", "Heart rate", "SpO2 (%)", "Temperature", "Sleep (hours)", "Other"], 1],
      ["value", "Value (for example 72.5 or 120/80)", "text", 1],
      ["dateMillis", "Date", "date", 1],
      ["memberName", "Whose", "member"],
      ["notes", "Notes", "area"],
    ],
    subtitleKeys: ["value", "memberName", "notes"],
    dateKeys: [{"key": "dateMillis", "label": "Measured"}],
    newestFirst: true,
    alerts: false,
    privateDefault: true,
    emptyText: "Log weight, blood pressure, sugar and more to see your trends in Health.",
  },
  habit: {
    col: "items",
    title: "Habit",
    moduleTitle: "Daily Habits",
    route: "habits",
    group: "health",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#HabitsModule",
    titleKey: "title",
    fields: [
      ["title", "Habit (for example Walk 30 minutes)", "text", 1],
      ["notes", "Details", "area"],
    ],
    subtitleKeys: ["notes"],
    alerts: false,
    privateDefault: true,
    emptyText: "Add habits you want to keep, then tick them off each day in Health.",
  },
  workout: {
    col: "items",
    title: "Workout",
    moduleTitle: "Workouts",
    route: "workouts",
    group: "health",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#WorkoutsModule",
    titleKey: "activity",
    fields: [
      ["activity", "Activity", ["Walk", "Run", "Cycling", "Yoga", "Gym", "Swimming", "Sports", "Dance", "Other"], 1],
      ["minutes", "Minutes", "number", 1],
      ["dateMillis", "Date", "date", 1],
      ["caloriesKcal", "Calories burned (optional)", "number"],
      ["memberName", "Who", "member"],
      ["notes", "Notes", "area"],
    ],
    subtitleKeys: ["minutesText", "memberName", "notes"],
    dateKeys: [{"key": "dateMillis", "label": "Done on"}],
    newestFirst: true,
    alerts: false,
    privateDefault: true,
    emptyText: "Log walks, yoga, gym and sports to see your active minutes each week in Health & Fitness.",
  },
  card: {
    col: "items",
    title: "Credit card",
    moduleTitle: "Credit Cards",
    route: "card_list",
    group: "money",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#CardsModule",
    titleKey: "title",
    fields: [
      ["title", "Card name (for example HDFC Millennia)", "text", 1],
      ["bank", "Bank", "text"],
      ["last4", "Last 4 digits", "text"],
      ["statementDay", "Statement date (day of month, 1 to 31)", "number", 1],
      ["dueDay", "Payment due date (day of month)", "number", 1],
      ["limitInr", "Credit limit (₹)", "number"],
      ["openingOutstanding", "Amount owed today (₹, before entries added here)", "number"],
      ["openingDateMillis", "Owed as on", "date"],
      ["rewardPoints", "Reward points", "number"],
      ["notes", "Notes", "area"],
    ],
    subtitleKeys: ["bank", "last4"],
    kind: "card",
    alerts: false,
    privateDefault: true,
    emptyText: "Add your credit cards with statement and due dates to follow each billing cycle.",
  },
  policy: {
    col: "items",
    title: "Insurance policy",
    moduleTitle: "Insurance policies",
    route: "policies",
    group: "money",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#PoliciesModule",
    titleKey: "title",
    fields: [
      ["title", "Policy name", "text", 1],
      ["insurer", "Insurer", "text"],
      ["category", "Type", ["Health", "Life", "Motor", "Home", "Travel", "Other"]],
      ["amountInr", "Premium (₹)", "number"],
      ["premiumCycle", "Premium paid", ["Yearly", "Half-yearly", "Quarterly", "Monthly"]],
      ["premiumDueMillis", "Next premium due", "date"],
      ["expiryMillis", "Policy expires on", "date"],
      ["notes", "Who is covered, cover amount, notes", "area"],
    ],
    subtitleKeys: ["category", "insurer"],
    amountKey: "amountInr",
    kind: "policy",
    dateKeys: [{"key": "premiumDueMillis", "label": "Premium due"}, {"key": "expiryMillis", "label": "Expires"}],
    alertDays: 30,
    privateDefault: false,
    emptyText: "Add your insurance policies, or find them in SMS and Gmail from Import, to be reminded before premiums and renewals.",
  },
  account: {
    col: "items",
    title: "Bank account",
    moduleTitle: "Bank accounts",
    route: "accounts",
    group: "money",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#AccountsModule",
    titleKey: "title",
    fields: [
      ["title", "Account name (for example HDFC savings, Cash)", "text", 1],
      ["category", "Type", ["Savings", "Salary", "Current", "Joint", "Cash", "Wallet", "Other"]],
      ["bank", "Bank", "text"],
      ["last4", "Last 4 digits", "text"],
      ["openingBalance", "Balance today (₹)", "number"],
      ["openingDateMillis", "Balance as on", "date"],
      ["notes", "Notes", "area"],
    ],
    fieldMeta: {"bank": {"when": {"key": "category", "notIn": ["Cash", "Wallet"]}}, "last4": {"when": {"key": "category", "notIn": ["Cash", "Wallet"]}}},
    subtitleKeys: ["bank", "last4"],
    kind: "account",
    alerts: false,
    privateDefault: true,
    emptyText: "Add bank accounts, cash and wallets with today's balance. Import also finds accounts in bank SMS by the last four digits.",
  },
  debit_card: {
    col: "items",
    title: "Debit card",
    moduleTitle: "Debit cards",
    route: "debit_cards",
    group: "money",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#DebitCardsModule",
    titleKey: "title",
    fields: [
      ["title", "Card name (for example HDFC debit)", "text", 1],
      ["account", "Linked bank account", ["None"], 1],
      ["bank", "Bank", "text"],
      ["last4", "Last 4 digits", "text"],
      ["notes", "Notes", "area"],
    ],
    fieldMeta: {"account": {"dynamic": "accounts"}},
    subtitleKeys: ["account", "last4"],
    kind: "debit_card",
    alerts: false,
    privateDefault: true,
    emptyText: "Link each debit card to its bank account, so card spends come out of the right balance. Only the last four digits are kept.",
    webOnlyFields: ["bank"],
  },
  category: {
    col: "items",
    title: "Money category",
    moduleTitle: "Money categories",
    route: "categories",
    group: "money",
    source: "app/src/main/java/com/familyhub/app/ui/modules/ModuleDefs.kt#CategoriesModule",
    titleKey: "title",
    fields: [
      ["title", "Name", "text", 1],
      ["parent", "Inside category (None = a main category)", ["None"]],
      ["kind", "Used for", ["Spending", "Income", "Both"]],
      ["budgetInr", "Monthly budget (₹, optional)", "number"],
    ],
    fieldMeta: {"parent": {"dynamic": "categories"}},
    subtitleKeys: ["parent", "kind"],
    kind: "category",
    alerts: false,
    privateDefault: false,
    emptyText: "The built-in categories are always there. Add your own, or subcategories inside one (for example Dining › Swiggy).",
  },
  meeting_note: {
    col: "items",
    title: "Meeting note",
    moduleTitle: "Meeting Notes",
    route: "meeting_notes",
    group: "tools",
    source: "app/src/main/java/com/familyhub/app/ui/modules/SuperModules.kt#MeetingNotesModule",
    titleKey: "title",
    fields: [
      ["title", "Meeting", "text", 1],
      ["dateMillis", "Date", "date", 1],
      ["time", "Time", "time"],
      ["attendees", "Who was there", "text"],
      ["notes", "Notes", "area"],
      ["actions", "Action items (one per line)", "area"],
      ["followUpMillis", "Follow up on", "date"],
    ],
    subtitleKeys: ["attendees", "actions"],
    dateKeys: [{"key": "followUpMillis", "label": "Follow up"}],
    newestFirst: true,
    alertDays: 3,
    privateDefault: true,
    emptyText: "Write what was decided and who does what. Add a follow-up date to be reminded.",
  },
  place: {
    col: "items",
    title: "Saved place",
    moduleTitle: "Saved Places",
    route: "places",
    group: "tools",
    source: "app/src/main/java/com/familyhub/app/ui/modules/SuperModules.kt#PlacesModule",
    titleKey: "title",
    fields: [
      ["title", "Name (for example Home, Office, School)", "text", 1],
      ["category", "Kind", ["Home", "Work", "School", "Family", "Doctor", "Shop", "Restaurant", "Travel", "Other"]],
      ["address", "Address", "area", 1],
      ["phone", "Phone", "text"],
      ["notes", "Notes (gate code, floor, parking)", "area"],
    ],
    subtitleKeys: ["category", "address"],
    phoneKey: "phone",
    alerts: false,
    privateDefault: true,
    emptyText: "Save addresses once and use them for cabs, directions and sharing.",
  },
  order: {
    col: "items",
    title: "Order",
    moduleTitle: "Orders & Returns",
    route: "orders",
    group: "tools",
    source: "app/src/main/java/com/familyhub/app/ui/modules/SuperModules.kt#OrdersModule",
    titleKey: "title",
    fields: [
      ["title", "What you ordered", "text", 1],
      ["store", "Store", ["Amazon", "Flipkart", "Myntra", "Ajio", "Swiggy", "Zomato", "Blinkit", "Zepto", "BigBasket", "Other"]],
      ["amount", "Amount (₹)", "number"],
      ["orderedMillis", "Ordered on", "date", 1],
      ["status", "Status", ["Ordered", "Shipped", "Delivered", "Return requested", "Returned", "Refunded", "Cancelled"]],
      ["deliveryMillis", "Expected delivery", "date"],
      ["returnByMillis", "Return by", "date"],
      ["orderId", "Order number", "text"],
      ["notes", "Notes", "area"],
    ],
    subtitleKeys: ["store", "status"],
    amountKey: "amount",
    dateKeys: [{"key": "returnByMillis", "label": "Return by"}, {"key": "deliveryMillis", "label": "Delivery"}],
    newestFirst: true,
    alertDays: 3,
    privateDefault: true,
    emptyText: "Add orders by hand to keep delivery and return dates in one place. SARAH AI does not read your shopping accounts.",
  },
  project: {
    col: "items",
    title: "Goal or project",
    moduleTitle: "Goals and projects",
    route: "projects",
    group: "tools",
    source: "app/src/main/java/com/familyhub/app/ui/modules/SuperModules.kt#ProjectsModule",
    titleKey: "title",
    fields: [
      ["title", "Name", "text", 1],
      ["planKind", "Type", ["Project", "Goal"]],
      ["status", "Status", ["Planned", "In progress", "Blocked", "Done"]],
      ["priority", "Priority", ["High", "Medium", "Low"]],
      ["owner", "Owner", "member"],
      ["dueMillis", "Deadline", "date"],
      ["dependsOn", "Waits for (other project or task)", "text"],
      ["steps", "Steps (one per line; start a line with ✓ when done)", "area"],
      ["notes", "Notes", "area"],
    ],
    subtitleKeys: ["planKind", "status", "owner"],
    dateKeys: [{"key": "dueMillis", "label": "Deadline"}],
    newestFirst: true,
    autoCreatedAt: true,
    alertDays: 7,
    privateDefault: true,
    emptyText: "Track a goal or project with milestones, an owner and a deadline.",
  },
  flashcard: {
    col: "items",
    title: "Flashcard",
    moduleTitle: "Flashcards",
    route: "flashcards",
    group: "learning",
    source: "app/src/main/java/com/familyhub/app/ui/modules/SuperModules.kt#FlashcardsModule",
    titleKey: "front",
    fields: [
      ["deck", "Deck (for example Spanish, Class 10 science)", "text", 1],
      ["front", "Question or word", "area", 1],
      ["back", "Answer", "area", 1],
      ["memberName", "Learner", "member"],
    ],
    subtitleKeys: ["deck", "back"],
    autoCreatedAt: true,
    alerts: false,
    privateDefault: true,
    emptyText: "Add cards, then study them in Learning: cards you know come back less often.",
  },
  knowledge: {
    col: "items",
    title: "Knowledge entry",
    moduleTitle: "Knowledge Vault",
    route: "knowledge",
    group: "tools",
    source: "app/src/main/java/com/familyhub/app/ui/modules/SuperModules.kt#KnowledgeModule",
    titleKey: "title",
    fields: [
      ["title", "Title", "text", 1],
      ["kind", "Kind", ["Note", "Link", "Research", "Quote", "File", "Saved message"]],
      ["url", "Link", "text"],
      ["content", "Content", "area"],
      ["tags", "Tags (comma separated)", "text"],
    ],
    subtitleKeys: ["kind", "tags"],
    newestFirst: true,
    autoCreatedAt: true,
    alerts: false,
    privateDefault: true,
    emptyText: "Save links, notes, research and things shared to SARAH AI. Everything here is searchable.",
  },
};

/** Existing dedicated implementations, intentionally outside the item editor. */
export const SPECIALIZED_RECORDS = Object.freeze({
  travel: { col: "trips", route: "travel", source: "ModuleDefs.kt#TravelModule", pullRequest: 43, reason: "Trip planner and its own collection" },
  product: { col: "items", route: "wishlist", source: "SuperModules.kt#WishlistModule", pullRequest: 44, reason: "Saved-products implementation" },
  memory: { col: "items", route: "memories", source: "ModuleDefs.kt#MemoriesModule", pullRequest: 45, reason: "Memory metadata, media parts, albums, reactions and comments" },
});

// Small, explicit browser input constraints. Last-four values stay strings so
// leading zeroes survive; a full account or card number is never collected here.
for (const spec of Object.values(RECORD_SPECS)) {
  if (spec.dateKeys?.length) spec.dateKey = spec.dateKeys[0].key;
  if (spec.fields.some(([key]) => key === "last4")) {
    spec.fieldMeta = { ...spec.fieldMeta, last4: { ...spec.fieldMeta?.last4, inputMode: "numeric", maxLength: 4, pattern: "[0-9]{0,4}" } };
  }
}
RECORD_SPECS.card.fieldMeta = { ...RECORD_SPECS.card.fieldMeta,
  statementDay: { min: 1, max: 31, step: 1 }, dueDay: { min: 1, max: 31, step: 1 } };
RECORD_SPECS.reminder.fieldMeta.everyDays = { ...RECORD_SPECS.reminder.fieldMeta.everyDays, min: 1, step: 1 };

const has = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

function specFor(type) {
  if (!has(RECORD_SPECS, type)) throw new TypeError(`Unknown record type: ${type}`);
  return RECORD_SPECS[type];
}

/** A date-picker day becomes local noon, matching Android localNoon(). */
export function recordDateToMillis(value) {
  if (value === "" || value == null) return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isFinite(new Date(value).getTime())) throw new TypeError("Date must be valid and finite");
    return value;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).trim());
  if (!match) throw new TypeError("Use a date in YYYY-MM-DD format");
  const [, year, month, day] = match.map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(12, 0, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new TypeError("Choose a valid calendar date");
  }
  return date.getTime();
}

export function recordDateInput(value) {
  if (value === "" || value == null || !Number.isFinite(Number(value))) return "";
  const date = new Date(Number(value));
  if (!Number.isFinite(date.getTime())) return "";
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * The calendar day picked for a medicine's start or last day, as a day number. It is stored as noon where the person was. Same rule as
 * CourseDay on Android: a stored noon is read as the day it was picked, wherever this browser is now.
 */
export function pickedDayNumber(millis) {
  const here = new Date(millis), local = Math.floor(Date.UTC(here.getFullYear(), here.getMonth(), here.getDate()) / 86400000);
  const clock = here.getHours() * 60 + here.getMinutes(), whole = here.getSeconds() === 0 && here.getMilliseconds() === 0;
  // Noon or midnight here: picked in this time zone. A moment with seconds is no picked day.
  if ((whole && (clock === 0 || clock === 720)) || millis % 60000 !== 0) return local;
  // Noon somewhere else: the same date in UTC, or, east of UTC+12, still the evening before.
  const utc = Math.floor(millis / 86400000), hour = here.getUTCHours();
  return hour === 23 || (hour === 22 && here.getUTCMinutes() !== 0) ? utc + 1 : utc;
}
export function pickedDateInput(value) {
  if (value === "" || value == null || recordDateInput(value) === "") return "";
  return new Date(pickedDayNumber(Number(value)) * 86400000).toISOString().slice(0, 10);
}

/** Accept the same saved time forms as ReminderRules.normalizeTime on Android. */
export function normalizeRecordTime(value) {
  const text = String(value ?? "").trim().toLowerCase().split(/[,;]/)[0].trim();
  if (!text) return "";
  const pm = text.endsWith("pm") || text.endsWith("p.m.");
  const am = text.endsWith("am") || text.endsWith("a.m.");
  const parts = text.replace(/[^0-9:.]/g, "").replaceAll(".", ":").split(":").filter(Boolean);
  if (!parts.length) return "";
  let hour = Number(parts[0]);
  const minute = parts[1] == null ? 0 : Number(parts[1]);
  if (pm && hour < 12) hour += 12;
  if (am && hour === 12) hour = 0;
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) return "";
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** Native initialDraft defaults; scope is chosen separately using privateDefault. */
export function getRecordDefaults(type, { now = Date.now(), userName = "" } = {}) {
  const spec = specFor(type), out = {};
  for (const [key, , kind, required] of spec.fields) {
    if (Array.isArray(kind)) out[key] = kind[0] ?? "";
    else if (kind === "member") out[key] = userName;
    else if (kind === "boolean") out[key] = false;
    else if (kind === "date") out[key] = required ? recordDateToMillis(recordDateInput(now)) : null;
    else out[key] = "";
  }
  for (const [key, value] of Object.entries(spec.constants || {})) if (!has(out, key)) out[key] = value;
  return out;
}

/** Hidden fields are neither required nor overwritten, as in Android buildRecord. */
/** An entry of the phone's diary of symptoms and mood. The browser has no page for it, and its general form could share it. */
// The same rule as VitalsTrend.formQuestion on Android: ask before saving a reading that the trends leave out. It says nothing about health.
const VITAL_NUMBER = /^\s*(\d{1,6}(?:[.,]\d{1,3})?)\s*(?:\/\s*(\d{1,6}(?:[.,]\d{1,3})?))?\s*([A-Za-z°%/]{0,10})\s*$/;
export function vitalQuestion(kind, value) {
  const key = String(kind || "").trim().toLowerCase(), text = String(value ?? "").trim();
  if (!key || key === "other") return null;
  const m = VITAL_NUMBER.exec(text);
  const a = m ? Number(m[1].replace(",", ".")) : 0, b = m?.[2] ? Number(m[2].replace(",", ".")) : null;
  const bp = key === "blood pressure";
  let ok = a > 0 && (b === null || b > 0) && bp === (b !== null);
  if (ok) {
    const unit = (m[3] || "").toLowerCase();
    if (key === "weight (kg)") ok = unit === "lb" || unit === "lbs" ? a >= 4 && a <= 1550 : unit === "kg" || !unit ? a >= 2 && a <= 700 : true;
    else if (key === "spo2 (%)") ok = a >= 30 && a <= 100;
    else if (key === "heart rate") ok = a >= 20 && a <= 300;
    else if (bp) ok = a >= 40 && a <= 300 && b >= 20 && b <= 200 && b < a;
    else if (key === "sleep (hours)") ok = a <= 24;
  }
  return ok ? null : `"${text}" does not look like a ${kind} reading (${bp ? "two numbers like 120/80, the larger first" : key === "sleep (hours)" ? "one number like 7.5" : "one number"}), so it would not show in your trends. Correct it, or tap Save again to keep it as typed.`;
}

export const isDiaryRecord = (row) => row?.type === "health" && String(row.category ?? "").trim() === "Diary";

export function isRecordFieldVisible(type, key, values = {}) {
  const condition = specFor(type).fieldMeta?.[key]?.when;
  if (!condition) return true;
  const value = values[condition.key] ?? "";
  if (has(condition, "equals")) return value === condition.equals;
  return !condition.notIn?.includes(value);
}

/**
 * Call with only records the current user and selected scope may see. These
 * choices store native display names, not new IDs. Keep unknown current values
 * so opening an old record never silently changes its selection.
 */
export function resolveFieldOptions(type, key, { items = [], categories = [], currentValue } = {}) {
  const spec = specFor(type), field = spec.fields.find(([name]) => name === key);
  if (!field || !Array.isArray(field[2])) return [];
  const options = [...field[2]], dynamic = spec.fieldMeta?.[key]?.dynamic;
  const active = items.filter((item) => !item.isDeleted);
  if (dynamic === "accounts") options.push(...active.filter((item) => item.type === "account").map((item) => item.title));
  if (dynamic === "categories") {
    options.push(...MONEY_CATEGORIES, ...categories,
      ...active.filter((item) => item.type === "category" && (!item.parent || item.parent === "None")).map((item) => item.title));
  }
  const unique = [...new Set(options.filter((value) => typeof value === "string"))];
  if (currentValue != null && !unique.includes(String(currentValue))) unique.unshift(String(currentValue));
  return unique;
}

export class RecordValidationError extends TypeError {
  constructor(field, message) {
    super(message);
    this.name = "RecordValidationError";
    this.field = field;
  }
}

function parseValue(key, label, kind, value, required, constraints = {}) {
  const empty = value == null || (typeof value === "string" && value.trim() === "");
  if (required && empty) throw new RecordValidationError(key, `${label} is required`);
  if (kind === "number") {
    if (empty) return null;
    const number = Number(value);
    if (typeof value === "boolean" || !Number.isFinite(number)) throw new RecordValidationError(key, `${label} must be a valid number`);
    if (constraints.min != null && number < constraints.min) throw new RecordValidationError(key, `${label} must be at least ${constraints.min}`);
    if (constraints.max != null && number > constraints.max) throw new RecordValidationError(key, `${label} must be at most ${constraints.max}`);
    if (constraints.step === 1 && !Number.isInteger(number)) throw new RecordValidationError(key, `${label} must be a whole number`);
    return number;
  }
  if (kind === "date") {
    try { return recordDateToMillis(value); }
    catch (error) { throw new RecordValidationError(key, `${label}: ${error.message}`); }
  }
  if (kind === "boolean") {
    if (value === true || value === "true" || value === "on" || value === 1) return true;
    if (empty || value === false || value === "false" || value === "off" || value === 0) return false;
    throw new RecordValidationError(key, `${label} must be on or off`);
  }
  const text = empty ? "" : String(value).trim();
  if (constraints.pattern && !new RegExp(`^(?:${constraints.pattern})$`).test(text)) {
    throw new RecordValidationError(key, `${label} must contain only the last four digits`);
  }
  if (kind === "time") {
    const time = normalizeRecordTime(text);
    if (text && !time) throw new RecordValidationError(key, `${label} must be a valid time`);
    return time;
  }
  return text;
}

/**
 * Strict reading used on SAVE. Each entry (split on , ; / or a new line) must be one clock time; the result is canonical "HH:mm, HH:mm".
 * Space-only separation ("08:00 20:00") is read as separate times only when every part is a clean 24-hour HH:mm.
 */
export function canonicalMedicineTimes(text) {
  const entries = String(text ?? "").split(/[,;/\n]/).map((part) => part.trim()).filter(Boolean), times = [], bad = [];
  for (const entry of entries) {
    const parts = /^\d{1,2}:\d{2}(\s+\d{1,2}:\d{2})+$/.test(entry) ? entry.split(/\s+/) : [entry];
    for (const part of parts) { const time = normalizeRecordTime(part); if (time && /^\d{1,2}[:.]\d{2}\s*(am|pm|a\.m\.|p\.m\.)?$/i.test(part.trim()) || time && /^\d{1,2}\s*(am|pm|a\.m\.|p\.m\.)$/i.test(part.trim())) times.push(time); else bad.push(part); }
  }
  return { times: [...new Set(times)].sort(), bad };
}

/**
 * Return a field PATCH for updateDoc, or a complete set of editor fields for a
 * new record. No scope, ID, attachment or sync metadata is copied from input.
 * Absent and hidden fields stay untouched on edits. The caller retains all
 * existing unknown fields when moving scope and adds its usual audit metadata.
 */
export function serializeRecordValues(type, values, { existing = null, now = Date.now(), userName = "" } = {}) {
  const spec = specFor(type), input = values || {};
  const draft = { ...(existing || getRecordDefaults(type, { now, userName })), ...input }, out = {};
  for (const [key, label, kind, required] of spec.fields) {
    if (existing && !has(input, key)) continue;
    if (!isRecordFieldVisible(type, key, draft)) continue;
    out[key] = parseValue(key, label, kind, draft[key], required, spec.fieldMeta?.[key]);
    if (type === "medicine" && key === "times" && out[key] && String(existing?.times ?? "").trim() !== String(out[key]).trim()) {   // unchanged legacy text is never rewritten
      const { times, bad } = canonicalMedicineTimes(out[key]);
      if (bad.length || !times.length) throw new RecordValidationError(key, `${label}: "${bad[0] ?? out[key]}" is not a time. Use 24-hour times such as 08:00, 20:00.`);
      out[key] = times.join(", ");
    }
    // The same day picked again keeps the saved moment; otherwise every save would count as a new schedule.
    if (type === "medicine" && kind === "date" && out[key] != null && Number.isFinite(existing?.[key]) && pickedDayNumber(existing[key]) === pickedDayNumber(out[key])) out[key] = existing[key];
  }
  for (const [key, value] of Object.entries(spec.constants || {})) {
    if (!has(draft, key)) out[key] = value;
    else if (!existing && !has(out, key)) out[key] = draft[key];
  }
  // As on Android, a new medicine records when it was added: without a start date its doses count from then.
  if (!existing && (spec.autoCreatedAt || type === "medicine")) out.createdAtMillis = now;
  const merged = { ...existing, ...out };
  if (type === "food" && has(out, "kcal")) {
    out.kcalText = merged.kcal != null && Math.trunc(merged.kcal) > 0 ? `${Math.trunc(merged.kcal)} kcal` : "";
  }
  if (type === "workout" && has(out, "minutes")) out.minutesText = merged.minutes == null ? "" : `${Math.trunc(merged.minutes)} min`;
  if (type === "account" || type === "card") {
    const amountKey = type === "account" ? "openingBalance" : "openingOutstanding";
    if ((has(out, amountKey) || has(out, "openingDateMillis")) && merged[amountKey] != null && merged.openingDateMillis == null) {
      const date = new Date(now); date.setHours(0, 0, 0, 0);
      out.openingDateMillis = date.getTime();
    }
  }
  if (type === "loan") {
    const relevant = ["principal", "interestRate", "tenureMonths", "emiAmount", "amountInr"];
    if (!existing || relevant.some((key) => has(out, key))) {
      const { principal: principal, interestRate: rate, tenureMonths: length } = merged;
      const months = Math.trunc(length), monthlyRate = rate / 1200;
      if (merged.emiAmount == null && principal != null && rate != null && length != null && months > 0) {
        const factor = Math.pow(1 + monthlyRate, months);
        const amount = monthlyRate === 0 ? principal / months : principal * monthlyRate * factor / (factor - 1);
        if (!Number.isFinite(amount)) throw new RecordValidationError("emiAmount", "These loan terms do not produce a valid EMI amount");
        out.emiAmount = Math.round(amount * 100) / 100;
      }
      if (merged.amountInr == null && principal != null) out.amountInr = principal;
    }
  }
  return out;
}

/** Complete record for copy-on-scope-move; input cannot replace ownership data. */
export function mergeRecordValues(type, values, options = {}) {
  const merged = { ...options.existing, ...serializeRecordValues(type, values, options) };
  delete merged.id;
  delete merged._private;
  delete merged.targetFamilyId;
  return merged;
}
