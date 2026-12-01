package com.google.android.gms.tasks

/** Inert task boundary. Production repository code supplies the operation order. */
class Task<T>(val operation: suspend () -> T)
