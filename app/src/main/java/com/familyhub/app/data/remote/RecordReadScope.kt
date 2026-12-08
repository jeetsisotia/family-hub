package com.familyhub.app.data.remote

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.onStart

/** Publish a reset on rebinding so a screen never retains the prior scope's rows. */
@OptIn(ExperimentalCoroutinesApi::class)
internal fun <T, TRecord> Flow<T>.switchRecordScope(read: (T) -> Flow<List<TRecord>>): Flow<List<TRecord>> = flow {
    var started = false
    emitAll(flatMapLatest { scope ->
        read(scope).onStart {
            if (started) emit(emptyList())
            started = true
        }
    })
}
