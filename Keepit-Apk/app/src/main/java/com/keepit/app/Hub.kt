package com.keepit.app

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/** One tab = one WebView. Tab 1 is the app's single tab; popups (windows.create) are overlay tabs. */
class Tab(val id: Int, val windowId: Int, val web: WebView, val overlay: Boolean) {
    var url = ""
    var title = ""
    var status = "complete"
    var zoom = 1.0
}

/**
 * Routes the extension APIs between every document (pages, content scripts, background page) and the app:
 * messages, storage, tabs/windows, scripting, fetch, files and speech.
 */
class Hub(private val act: MainActivity, val assets: ExtAssets, private val store: Store) {
    companion object {
        const val NO_RECEIVER = "Could not establish connection. Receiving end does not exist."
        const val MAIN_TAB = 1
        const val MAIN_WINDOW = 1
    }

    inner class Frame(val token: String, val web: WebView, var proxy: JavaScriptReplyProxy, val origin: String, val main: Boolean, var url: String, val frameId: Int) {
        val ext get() = origin == ExtAssets.ORIGIN
        fun post(s: String) { try { proxy.postMessage(s) } catch (_: Exception) {} }
    }

    private inner class Bcast(val caller: Frame, val reqId: Int, val expected: Int) {
        var acks = 0
        var any = false
        var will = false
        var done = false
    }

    private val main = Handler(Looper.getMainLooper())
    private val pool = Executors.newFixedThreadPool(4)
    private val frames = LinkedHashMap<String, Frame>()
    val tabs = LinkedHashMap<Int, Tab>()
    private val pending = HashMap<String, Bcast>()
    private var nextTab = 2
    private var nextWindow = 2
    private var nextFrame = 1
    private var nextKey = 1
    var bgWeb: WebView? = null
    private var bgReady = false
    private val bgQueue = ArrayList<() -> Unit>()
    val speech = Speech(act) { frame, id, ev -> frames[frame]?.post(JSONObject().put("t", "tts").put("u", id).put("e", ev).toString()) }

    fun newTabId() = nextTab++
    fun newWindowId() = nextWindow++

    fun listener(): WebViewCompat.WebMessageListener = WebViewCompat.WebMessageListener { view: WebView, message: WebMessageCompat, origin: Uri, isMainFrame: Boolean, proxy: JavaScriptReplyProxy ->
        val data = message.data ?: return@WebMessageListener
        try { onMessage(view, data, origin, isMainFrame, proxy) } catch (e: Exception) { android.util.Log.w("Keepit", "bridge", e) }
    }

    private fun tabOf(web: WebView) = tabs.values.firstOrNull { it.web === web }

    // ---- replies ---------------------------------------------------------------------------------
    private fun ok(f: Frame, id: Int, v: Any?) {
        if (id == 0) return
        f.post(JSONObject().put("t", "r").put("i", id).put("ok", true).put("v", v ?: JSONObject.NULL).toString())
    }

    private fun fail(f: Frame, id: Int, e: String?) {
        if (id == 0) return
        f.post(JSONObject().put("t", "r").put("i", id).put("ok", false).put("e", e ?: "Error").toString())
    }

    // ---- events ----------------------------------------------------------------------------------
    private fun event(name: String, args: JSONArray, all: Boolean = false) {
        val s = JSONObject().put("t", "ev").put("n", name).put("a", args).toString()
        frames.values.filter { all || it.ext }.forEach { it.post(s) }
    }

    fun tabJson(t: Tab): JSONObject {
        val w = act.screenCss()
        return JSONObject().put("id", t.id).put("index", 0).put("windowId", t.windowId).put("active", true).put("highlighted", true)
            .put("selected", true).put("pinned", false).put("incognito", false).put("audible", false).put("discarded", false)
            .put("autoDiscardable", true).put("groupId", -1).put("url", t.url).put("title", t.title).put("status", t.status)
            .put("width", w.first).put("height", w.second).put("lastAccessed", System.currentTimeMillis())
            .put("_type", if (t.overlay) "popup" else "normal")
    }

    private fun windowJson(windowId: Int, populate: Boolean): JSONObject? {
        val t = tabs.values.firstOrNull { it.windowId == windowId } ?: return null
        val w = act.screenCss()
        val top = act.topOverlay()
        val o = JSONObject().put("id", windowId).put("focused", if (top != null) top.windowId == windowId else windowId == MAIN_WINDOW)
            .put("top", 0).put("left", 0).put("width", w.first).put("height", w.second).put("incognito", false)
            .put("type", if (t.overlay) "popup" else "normal").put("state", "normal").put("alwaysOnTop", false)
        if (populate) o.put("tabs", JSONArray().put(tabJson(t)))
        return o
    }

    fun tabUpdated(t: Tab, change: JSONObject) = event("tabs.onUpdated", JSONArray().put(t.id).put(change).put(tabJson(t)))

    fun navEvent(name: String, t: Tab, url: String, extra: JSONObject? = null) {
        val d = JSONObject().put("tabId", t.id).put("frameId", 0).put("parentFrameId", -1).put("url", url)
            .put("timeStamp", System.currentTimeMillis().toDouble()).put("processId", 0)
            .put("frameType", "outermost_frame").put("documentLifecycle", "active")
        if (name == "webNavigation.onCommitted") d.put("transitionType", "link").put("transitionQualifiers", JSONArray())
        extra?.keys()?.forEach { d.put(it, extra.get(it)) }
        event(name, JSONArray().put(d))
    }

    fun tabCreated(t: Tab) {
        event("windows.onCreated", JSONArray().put(windowJson(t.windowId, false)))
        event("tabs.onCreated", JSONArray().put(tabJson(t)))
    }

    fun tabClosed(t: Tab) {
        tabs.remove(t.id)
        frames.values.removeAll { it.web === t.web }
        event("tabs.onRemoved", JSONArray().put(t.id).put(JSONObject().put("windowId", t.windowId).put("isWindowClosing", true)))
        event("windows.onRemoved", JSONArray().put(t.windowId))
        event("windows.onFocusChanged", JSONArray().put(act.topOverlay()?.windowId ?: MAIN_WINDOW))
    }

    // ---- background page lifecycle --------------------------------------------------------------------
    fun onBackgroundLoaded() {
        if (bgReady) return
        bgReady = true
        val prefs = act.getSharedPreferences("keepit", 0)
        val last = prefs.getString("version", null)
        val ver = assets.version
        if (last == null) event("runtime.onInstalled", JSONArray().put(JSONObject().put("reason", "install")))
        else if (last != ver) event("runtime.onInstalled", JSONArray().put(JSONObject().put("reason", "update").put("previousVersion", last)))
        else event("runtime.onStartup", JSONArray())
        prefs.edit().putString("version", ver).apply()
        val q = ArrayList(bgQueue); bgQueue.clear()
        q.forEach { it() }
    }

    fun onBackgroundGone() { bgReady = false; frames.values.removeAll { it.web === bgWeb } }

    // ---- incoming ----------------------------------------------------------------------------------
    private fun onMessage(web: WebView, data: String, sourceOrigin: Uri, isMainFrame: Boolean, proxy: JavaScriptReplyProxy) {
        val d = JSONObject(data)
        val token = d.optString("f")
        val op = d.optString("o")
        val id = d.optInt("i", 0)
        if (op == "hello") {
            val a = d.optJSONObject("a") ?: JSONObject()
            if (isMainFrame) frames.values.removeAll { it.web === web }
            val origin = sourceOrigin.toString().trimEnd('/')
            frames[token] = Frame(token, web, proxy, origin, isMainFrame, a.optString("url"), if (isMainFrame) 0 else nextFrame++)
            return
        }
        val f = frames[token] ?: return
        f.proxy = proxy
        val a = d.optJSONObject("a")
        when (op) {
            "bye" -> frames.remove(token)
            "st.get" -> ok(f, id, store.get(a!!.optString("a"), a.optJSONArray("k")))
            "st.keys" -> ok(f, id, store.keys(a!!.optString("a")))
            "st.bytes" -> ok(f, id, store.bytes(a!!.optString("a"), a.optJSONArray("k")))
            "st.set" -> changed(f, id, a!!.optString("a"), store.set(a.optString("a"), a.optJSONObject("items") ?: JSONObject()))
            "st.remove" -> changed(f, id, a!!.optString("a"), store.remove(a.optString("a"), a.optJSONArray("k") ?: JSONArray()))
            "st.clear" -> changed(f, id, a!!.optString("a"), store.clear(a.optString("a")))
            "rt.send" -> runtimeSend(f, id, a!!.optString("m", "null"), if (a.isNull("u")) null else a.optString("u"))
            "ack" -> onAck(a!!)
            "reply" -> onReply(a!!)
            "domReady" -> injectIdle(f)
            "tts.voices" -> ok(f, id, speech.voices())
            "tts.speak" -> if (speech.speak(f.token, a!!)) ok(f, id, true) else fail(f, id, "tts-unavailable")
            "tts.cancel" -> { speech.cancel(); ok(f, id, true) }
            // the page's video player (Keepit Overlay Rạp): orientation lock, media volume, screen brightness
            "dev.get" -> ok(f, id, act.deviceState())
            "dev.vol" -> { act.setMediaVolume(a!!.optDouble("v", -1.0)); ok(f, id, null) }
            "dev.bri" -> { act.setScreenBrightness(a!!.optDouble("v", -1.0)); ok(f, id, null) }
            "dev.orient" -> { act.lockOrientation(a!!.optString("o")); ok(f, id, null) }
            "file.save" -> {
                val bytes = try { Base64.decode(a!!.optString("b64"), Base64.DEFAULT) } catch (_: Exception) { null }
                if (bytes == null) fail(f, id, "bad-data")
                else act.saveFile(a!!.optString("name", "download"), a.optString("mime"), bytes) { saved -> ok(f, id, saved) }
            }
            else -> if (!f.ext) fail(f, id, "Not allowed") else extOp(f, op, id, a ?: JSONObject())
        }
    }

    private fun changed(f: Frame, id: Int, area: String, changes: JSONObject) {
        ok(f, id, null)
        if (changes.length() > 0) event("storage.onChanged", JSONArray().put(JSONObject().put("c", changes).put("a", area)), all = true)
    }

    // ---- messages ----------------------------------------------------------------------------------
    private fun sameOrigin(url: String, origin: String): Boolean {
        val u = try { Uri.parse(url) } catch (_: Exception) { return false }
        val port = if (u.port == -1) "" else ":${u.port}"
        return "${u.scheme}://${u.host}$port" == origin
    }

    private fun sender(f: Frame, url: String?): JSONObject {
        if (url != null && sameOrigin(url, f.origin)) f.url = url
        // like the extension's service worker: messages from the background carry the background script URL
        val sw = assets.manifest.optJSONObject("background")?.optString("service_worker", "") ?: ""
        val senderUrl = if (f.web === bgWeb && sw.isNotEmpty()) ExtAssets.BASE + sw.removePrefix("/") else f.url
        val s = JSONObject().put("id", ExtAssets.ID).put("url", senderUrl).put("origin", f.origin).put("documentId", f.token)
        tabOf(f.web)?.let { s.put("tab", tabJson(it)).put("frameId", f.frameId) }
        return s
    }

    private fun runtimeSend(f: Frame, id: Int, msg: String, url: String?) {
        if (!bgReady && f.web !== bgWeb) { bgQueue.add { runtimeSend(f, id, msg, url) }; return }
        val targets = frames.values.filter { it.ext && it !== f }
        broadcast(f, id, targets, msg, sender(f, url))
    }

    private fun broadcast(caller: Frame, id: Int, targets: List<Frame>, msg: String, sender: JSONObject) {
        if (targets.isEmpty()) { fail(caller, id, NO_RECEIVER); return }
        val k = "k${nextKey++}"
        val b = Bcast(caller, id, targets.size)
        pending[k] = b
        val env = JSONObject().put("t", "msg").put("k", k).put("m", msg).put("s", sender).toString()
        targets.forEach { it.post(env) }
        // frames that went away never answer
        main.postDelayed({ if (!b.done && !b.will) finish(k, b) }, 3000)
        main.postDelayed({ if (!b.done) { b.done = true; pending.remove(k); ok(caller, id, JSONObject()) } }, 300000)
    }

    private fun finish(k: String, b: Bcast) {
        b.done = true
        pending.remove(k)
        if (b.any) ok(b.caller, b.reqId, JSONObject()) else fail(b.caller, b.reqId, NO_RECEIVER)
    }

    private fun onAck(a: JSONObject) {
        val k = a.optString("k")
        val b = pending[k] ?: return
        b.acks++
        if (a.optBoolean("h")) b.any = true
        if (a.optBoolean("w")) b.will = true
        if (!b.done && !b.will && b.acks >= b.expected) finish(k, b)
    }

    private fun onReply(a: JSONObject) {
        val k = a.optString("k")
        val b = pending.remove(k) ?: return
        if (b.done) return
        b.done = true
        if (a.has("e")) fail(b.caller, b.reqId, a.optString("e"))
        else ok(b.caller, b.reqId, JSONObject().apply { if (!a.isNull("v")) put("v", a.getString("v")) })
    }

    // ---- content scripts at document_idle --------------------------------------------------------------
    private fun injectIdle(f: Frame) {
        if (!f.main || f.ext || frames[f.token] !== f || tabOf(f.web) == null) return
        val url = f.url
        if (!url.startsWith("http://") && !url.startsWith("https://")) return
        assets.idleScriptsFor(url).forEach { f.web.evaluateJavascript(it, null) }
    }

    // ---- extension-only APIs ---------------------------------------------------------------------------
    private fun tabFor(f: Frame, id: Int?): Tab? = if (id == null) (tabOf(f.web) ?: tabs[MAIN_TAB]) else tabs[id]

    private fun optId(a: JSONObject, key: String): Int? = if (a.isNull(key) || !a.has(key)) null else a.optInt(key)

    private fun extOp(f: Frame, op: String, id: Int, a: JSONObject) {
        when (op) {
            "tabs.all" -> ok(f, id, JSONArray().apply { tabs.values.forEach { put(tabJson(it)) } })
            "tabs.get" -> tabs[a.optInt("id", -1)]?.let { ok(f, id, tabJson(it)) } ?: fail(f, id, "No tab with id: ${a.opt("id")}.")
            "tabs.current" -> ok(f, id, tabOf(f.web)?.let { tabJson(it) })
            "tabs.create" -> {
                // single tab: "open in a new tab" opens in the app's tab
                val t = tabs[MAIN_TAB] ?: return fail(f, id, "No tab")
                val url = a.optString("url").ifEmpty { ExtAssets.HOME }
                act.load(t, url)
                ok(f, id, tabJson(t))
            }
            "tabs.update" -> {
                val t = tabFor(f, optId(a, "id")) ?: return fail(f, id, "No tab with id: ${a.opt("id")}.")
                if (!a.isNull("url")) act.load(t, a.getString("url"))
                ok(f, id, tabJson(t))
            }
            "tabs.reload" -> { tabFor(f, optId(a, "id"))?.web?.reload(); ok(f, id, null) }
            "tabs.remove" -> {
                val ids = a.optJSONArray("ids") ?: JSONArray()
                for (i in 0 until ids.length()) tabs[ids.optInt(i)]?.let { if (it.overlay) act.closeOverlay(it) }
                ok(f, id, null)
            }
            "tabs.send" -> {
                val t = tabs[a.optInt("t", -1)] ?: return fail(f, id, NO_RECEIVER)
                val fr = optId(a, "fr")
                val targets = frames.values.filter { it.web === t.web && it !== f && (fr == null || it.frameId == fr) }
                broadcast(f, id, targets, a.optString("m", "null"), sender(f, null))
            }
            "tabs.getZoom" -> ok(f, id, tabFor(f, optId(a, "id"))?.zoom ?: 1.0)
            "tabs.setZoom" -> {
                val t = tabFor(f, optId(a, "id")) ?: return fail(f, id, "No tab")
                val z = a.optDouble("z", 0.0).let { if (it <= 0) 1.0 else it.coerceIn(0.25, 5.0) }
                val old = t.zoom
                t.zoom = z
                t.web.settings.textZoom = (z * 100).toInt()
                event("tabs.onZoomChange", JSONArray().put(JSONObject().put("tabId", t.id).put("oldZoomFactor", old).put("newZoomFactor", z)))
                ok(f, id, null)
            }
            "win.current" -> ok(f, id, windowJson(tabOf(f.web)?.windowId ?: MAIN_WINDOW, false))
            "win.get" -> {
                val wid = optId(a, "id") ?: (tabOf(f.web)?.windowId ?: MAIN_WINDOW)
                windowJson(wid, a.optBoolean("p"))?.let { ok(f, id, it) } ?: fail(f, id, "No window with id: $wid.")
            }
            "win.all" -> ok(f, id, JSONArray().apply { tabs.values.map { it.windowId }.distinct().forEach { w -> windowJson(w, a.optBoolean("p"))?.let { put(it) } } })
            "win.create" -> {
                val t = act.openOverlay(a.optString("url").ifEmpty { "about:blank" })
                ok(f, id, windowJson(t.windowId, true))
            }
            "win.remove" -> {
                val wid = a.optInt("id", -1)
                tabs.values.firstOrNull { it.windowId == wid && it.overlay }?.let { act.closeOverlay(it) }
                ok(f, id, null)
            }
            "exec" -> {
                val t = tabs[a.optInt("t", -1)] ?: return fail(f, id, "No tab with id: ${a.opt("t")}.")
                val files = a.optJSONArray("files")
                if (!a.isNull("code")) t.web.evaluateJavascript(a.getString("code")) { r -> ok(f, id, r) }
                else if (files != null && files.length() > 0) {
                    for (i in 0 until files.length()) {
                        val code = try { assets.read("ext/" + files.optString(i)) + "\n;void 0;" } catch (_: Exception) { null } ?: continue
                        val last = i == files.length() - 1
                        t.web.evaluateJavascript(code) { if (last) ok(f, id, "{\"v\":null}") }
                    }
                } else ok(f, id, "{\"v\":null}")
            }
            "fetch" -> pool.execute {
                try {
                    val r = Net.fetch(a)
                    main.post { ok(f, id, r) }
                } catch (e: Exception) {
                    main.post { fail(f, id, e.message ?: "Failed to fetch") }
                }
            }
            else -> fail(f, id, "Unsupported: $op")
        }
    }
}
