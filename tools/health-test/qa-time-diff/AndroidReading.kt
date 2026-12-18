import com.familyhub.app.health.MedicineModel
fun main() { for (l in java.io.File(System.getProperty("corpus")).readLines()) {
  val r = runCatching { MedicineModel.rows(mapOf<String, Any?>("times" to l)).joinToString(",") { "%02d:%02d".format(it.time.hour, it.time.minute) } }.getOrElse { "ERR" }
  println("$l\t$r") } }
