package com.google.android.gms.tasks

class Task<T>(val execute: suspend () -> T)
