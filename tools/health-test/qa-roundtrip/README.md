QA cross-platform round trip (Android code <-> web code), synthetic data, local only.
1. Android take: kotlinc <engine files> AndroidTake.kt; java -jar r.jar take <stock> a.json   (real MedicineLedger.take; writes the record the app would store)
2. Web step:     node web-step.mjs a.json b.json undo|take   (real web/health-tools.mjs healthPlan; env T=HH:mm, D=yyyyMMdd)
3. Android read: kotlinc <engine files> AndroidRead.kt; java -jar r2.jar b.json [slot]   (real MedicineLedger.stockOf and undo on what the web wrote)
Use timestamps in the same day as the slots (the ledger ignores web doses dated before ledgerSince).
Engine files: health/inventory/InventoryEngine.kt, health/schedule/MedicineSchedule.kt, health/schedule/LegacyMigration.kt, health/TimeText.kt, health/DoseRules.kt, health/MedicineModel.kt, health/MedicineLedger.kt.
Result on a065c5ea: Android short take -> web undo restores exactly; web take -> Android undo exact when the record has a ledger.
Known edge (follow-up): web short take on a legacy record that has no ledger yet, then Android undo (old DoseRules path), restores 1.0 instead of the 0.5 taken.
