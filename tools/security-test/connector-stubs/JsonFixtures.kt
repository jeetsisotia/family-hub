package org.json

import java.util.concurrent.ConcurrentHashMap

/**
 * Exact JSON fixture adapter, not a JSON parser test. Only strings rendered from these fixture objects
 * can be decoded. The connector's routing, transport, session checks and vault calls are real code.
 */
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
    constructor(text: String) {
        values = if (text == "{}") linkedMapOf() else
            (Fixtures.objects[text] ?: error("Unexpected JSON object fixture")).toMutableMap()
    }
    fun put(key: String, value: Any?): JSONObject { values[key] = value; return this }
    fun optString(key: String, fallback: String = ""): String = values[key] as? String ?: fallback
    fun optJSONObject(key: String): JSONObject? = values[key] as? JSONObject
    fun optJSONArray(key: String): JSONArray? = values[key] as? JSONArray
    fun getJSONObject(key: String): JSONObject = values[key] as JSONObject
    fun has(key: String): Boolean = key in values
    fun keys(): MutableIterator<String> = values.keys.iterator()
    override fun toString(): String = values.entries.joinToString(",", "{", "}") {
        Fixtures.render(it.key) + ":" + Fixtures.render(it.value)
    }.also { Fixtures.objects[it] = values.toMap() }
}

class JSONArray {
    private val values: MutableList<Any?>
    constructor() { values = mutableListOf() }
    constructor(text: String) {
        values = if (text == "[]") mutableListOf() else
            (Fixtures.arrays[text] ?: error("Unexpected JSON array fixture")).toMutableList()
    }
    fun put(value: Any?): JSONArray { values += value; return this }
    fun length(): Int = values.size
    fun getJSONObject(index: Int): JSONObject = values[index] as JSONObject
    override fun toString(): String = values.joinToString(",", "[", "]", transform = Fixtures::render)
        .also { Fixtures.arrays[it] = values.toList() }
}
