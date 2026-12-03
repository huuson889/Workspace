package com.keepit.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors

/**
 * browser.storage.local (kept on disk, one file per key, survives app updates) and
 * browser.storage.session (memory only). Values are kept as JSON text exactly as the page sent them.
 */
class Store(filesDir: File) {
    private val dir = File(filesDir, "storage-local").apply { mkdirs() }
    private val local = LinkedHashMap<String, String>()
    private val session = LinkedHashMap<String, String>()
    private val io = Executors.newSingleThreadExecutor()

    init {
        dir.listFiles()?.forEach { f ->
            if (!f.name.endsWith(".json")) return@forEach
            try {
                val o = JSONObject(f.readText())
                local[o.getString("k")] = o.getString("v")
            } catch (_: Exception) {
            }
        }
    }

    private fun map(area: String) = if (area == "session") session else local

    private fun fileOf(key: String): File {
        val d = MessageDigest.getInstance("SHA-1").digest(key.toByteArray())
        return File(dir, d.joinToString("") { "%02x".format(it) } + ".json")
    }

    private fun persist(area: String, key: String, value: String?) {
        if (area == "session") return
        io.execute {
            try {
                val f = fileOf(key)
                if (value == null) f.delete()
                else {
                    val tmp = File(f.path + ".tmp")
                    tmp.writeText(JSONObject().put("k", key).put("v", value).toString())
                    if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
                }
            } catch (_: Exception) {
            }
        }
    }

    fun get(area: String, keys: JSONArray?): JSONObject {
        val m = map(area)
        val out = JSONObject()
        if (keys == null) m.forEach { (k, v) -> out.put(k, v) }
        else for (i in 0 until keys.length()) {
            val k = keys.optString(i)
            m[k]?.let { out.put(k, it) }
        }
        return out
    }

    fun keys(area: String): JSONArray = JSONArray(map(area).keys.toList())

    fun bytes(area: String, keys: JSONArray?): Int {
        val m = map(area)
        val list = if (keys == null) m.keys.toList() else (0 until keys.length()).map { keys.optString(it) }
        return list.sumOf { k -> m[k]?.let { k.length + it.length } ?: 0 }
    }

    /** Returns the onChanged payload { key: { o, n } } (only keys whose value really changed). */
    fun set(area: String, items: JSONObject): JSONObject {
        val m = map(area)
        val changes = JSONObject()
        val it = items.keys()
        while (it.hasNext()) {
            val k = it.next()
            val v = items.getString(k)
            val old = m[k]
            if (old == v) continue
            m[k] = v
            persist(area, k, v)
            changes.put(k, JSONObject().apply { if (old != null) put("o", old); put("n", v) })
        }
        return changes
    }

    fun remove(area: String, keys: JSONArray): JSONObject {
        val m = map(area)
        val changes = JSONObject()
        for (i in 0 until keys.length()) {
            val k = keys.optString(i)
            val old = m.remove(k) ?: continue
            persist(area, k, null)
            changes.put(k, JSONObject().put("o", old))
        }
        return changes
    }

    fun clear(area: String): JSONObject {
        val all = JSONArray(map(area).keys.toList())
        return remove(area, all)
    }
}
