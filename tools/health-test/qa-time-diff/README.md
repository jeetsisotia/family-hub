QA differential check: how Android (`MedicineModel.rows`) and the web (`medicineTimes`, `canonicalMedicineTimes`, `medicineNeedsReview`) read the same saved `times` text.
Android: kotlinc InventoryEngine.kt MedicineSchedule.kt LegacyMigration.kt TimeText.kt DoseRules.kt MedicineModel.kt MedicineLedger.kt AndroidReading.kt, then java -Dcorpus=corpus.txt.
Web: node web-reading.mjs corpus.txt. Compare the active readings column by column. Result on ed6a41d1: identical for all 33 strings.
