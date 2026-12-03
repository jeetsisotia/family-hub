package kotlinx.coroutines.tasks

suspend fun <T> com.google.android.gms.tasks.Task<T>.await(): T = operation()
