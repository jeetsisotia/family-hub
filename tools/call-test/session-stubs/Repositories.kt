@file:Suppress("UNUSED_PARAMETER")
package com.familyhub.app.data.remote
import callfixture.Fixture
import callfixture.Write
import kotlinx.coroutines.flow.*

data class CallRecord(val id: String, val callerUid: String, val callerName: String, val calleeUid: String,
    val calleeName: String = "", val video: Boolean = false, val state: String = "ringing", val clientAt: Long = System.currentTimeMillis())
data class GroupCall(val id: String, val hostUid: String, val hostName: String, val video: Boolean,
    val memberUids: List<String>, val names: Map<String,String>, val joined: List<String>, val state: String, val clientAt: Long)
private fun <T> observed(source: Flow<T>): Flow<T> = flow {
    Fixture.observers++
    try { emitAll(source) } finally { Fixture.observers-- }
}
class CallRepository {
    companion object {
        val histories = mutableMapOf<Pair<String,String>, MutableStateFlow<List<CallRecord>>>()
        val answers = mutableMapOf<Pair<String,String>, MutableStateFlow<String?>>()
        fun history(fid:String,uid:String) = histories.getOrPut(fid to uid) { MutableStateFlow(emptyList()) }
        fun answer(fid:String,id:String) = answers.getOrPut(fid to id) { MutableStateFlow(null) }
    }
    fun newCallId() = Fixture.id()
    fun observeMyCalls(fid:String,uid:String):Flow<List<CallRecord>> = observed(history(fid,uid))
    fun observeAnswer(fid:String,id:String):Flow<String?> = observed(answer(fid,id))
    suspend fun start(fid:String,id:String,uid:String,name:String,calleeUid:String,calleeName:String,video:Boolean,offer:String) {
        Fixture.writes += Write("call.start",fid,uid,id,calleeUid)
        Fixture.await("call.start",Unit)
    }
    suspend fun readSignal(fid:String,id:String,kind:String):String? = Fixture.await("call.read", "offer")
    suspend fun accept(fid:String,id:String,uid:String,answer:String) { Fixture.writes += Write("call.accept",fid,uid,id); Fixture.await("call.accept",Unit) }
    suspend fun setState(fid:String,id:String,state:String) { Fixture.writes += Write("call.state",fid,"",id,state); Fixture.await("call.state",Unit) }
    suspend fun cleanUp(fid:String,id:String,assertSession:()->Unit) { assertSession(); Fixture.writes += Write("call.cleanup",fid,"",id); Fixture.await("call.cleanup",Unit) }
}
class GroupCallRepository {
    data class Signal(val sdp:String,val nonce:String,val at:Long=0)
    companion object {
        val histories = mutableMapOf<Pair<String,String>, MutableStateFlow<List<GroupCall>>>()
        val records = mutableMapOf<Pair<String,String>, MutableStateFlow<GroupCall?>>()
        val signals = mutableMapOf<String, MutableStateFlow<Signal?>>()
        fun history(fid:String,uid:String) = histories.getOrPut(fid to uid) { MutableStateFlow(emptyList()) }
        fun record(fid:String,id:String) = records.getOrPut(fid to id) { MutableStateFlow(null) }
        fun signal(fid:String,id:String,from:String,to:String,kind:String) = signals.getOrPut(listOf(fid,id,from,to,kind).joinToString("/")) { MutableStateFlow(null) }
    }
    fun observeMine(fid:String,uid:String):Flow<List<GroupCall>> = observed(history(fid,uid))
    fun observe(fid:String,id:String):Flow<GroupCall?> = observed(record(fid,id))
    fun observeSignal(fid:String,id:String,from:String,to:String,kind:String):Flow<Signal?> = observed(signal(fid,id,from,to,kind))
    suspend fun start(fid:String,id:String,uid:String,name:String,invited:Map<String,String>,video:Boolean) { Fixture.writes += Write("group.start",fid,uid,id,invited.keys.joinToString()); Fixture.await("group.start",Unit) }
    suspend fun join(fid:String,id:String,uid:String) { Fixture.writes += Write("group.join",fid,uid,id); Fixture.await("group.join",Unit) }
    suspend fun leave(fid:String,id:String,uid:String) { Fixture.writes += Write("group.leave",fid,uid,id); Fixture.await("group.leave",Unit) }
    suspend fun end(fid:String,id:String) { Fixture.writes += Write("group.end",fid,"",id); Fixture.await("group.end",Unit) }
    suspend fun sendSignal(fid:String,id:String,from:String,to:String,kind:String,sdp:String,nonce:String) { Fixture.writes += Write("group.signal",fid,from,id,to+":"+kind+":"+nonce); Fixture.await("group.signal",Unit) }
    suspend fun cleanUp(fid:String,id:String,uid:String,others:Collection<String>,assertSession:()->Unit) { assertSession(); Fixture.writes += Write("group.cleanup",fid,uid,id); Fixture.await("group.cleanup",Unit) }
}
