package org.json

import java.util.concurrent.ConcurrentHashMap

/** Exact generated-JSON fixture adapter. It does not emulate arbitrary provider responses. */
private object Fixtures {
    val objects = ConcurrentHashMap<String, Map<String, Any?>>()
    val arrays = ConcurrentHashMap<String, List<Any?>>()
    fun render(value: Any?): String = when (value) {
        null -> "null"
        is String -> "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n") + "\""
        else -> value.toString()
    }
}
class JSONObject {
    private val values: MutableMap<String, Any?>
    constructor() { values = linkedMapOf() }
    constructor(text: String) { values = if (text == "{}") linkedMapOf() else (Fixtures.objects[text] ?: error("Unexpected JSON fixture: $text")).toMutableMap() }
    fun put(key: String, value: Any?): JSONObject { values[key] = value; return this }
    fun optString(key: String, fallback: String = ""): String = values[key] as? String ?: fallback
    fun optLong(key: String, fallback: Long = 0): Long = (values[key] as? Number)?.toLong() ?: fallback
    fun optBoolean(key: String, fallback: Boolean = false): Boolean = values[key] as? Boolean ?: fallback
    fun optJSONObject(key: String): JSONObject? = values[key] as? JSONObject
    fun optJSONArray(key: String): JSONArray? = values[key] as? JSONArray
    fun has(key: String): Boolean = key in values
    override fun toString(): String = values.entries.joinToString(",", "{", "}") { Fixtures.render(it.key) + ":" + Fixtures.render(it.value) }
        .also { Fixtures.objects[it] = values.toMap() }
}
class JSONArray {
    private val values: MutableList<Any?>
    constructor() { values = mutableListOf() }
    fun put(value: Any?): JSONArray { values += value; return this }
    fun length(): Int = values.size
    fun getJSONObject(index: Int): JSONObject = values[index] as JSONObject
    fun optJSONObject(index: Int): JSONObject? = values.getOrNull(index) as? JSONObject
    override fun toString(): String = values.joinToString(",", "[", "]", transform = Fixtures::render).also { Fixtures.arrays[it] = values.toList() }
}
