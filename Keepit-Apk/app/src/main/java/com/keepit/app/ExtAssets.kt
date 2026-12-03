package com.keepit.app

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream

/**
 * The extension (Keepit-OCR, copied into assets/ext at build time) served from a local https origin,
 * plus the manifest content scripts turned into what the WebViews inject.
 */
class ExtAssets(ctx: Context) {
    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val ORIGIN = "https://$HOST"
        const val BASE = "$ORIGIN/"
        // Same id as the extension: the shared Google sign-in redirect is https://<id>.chromiumapp.org/
        const val ID = "llccaghalhdccagffjggkjjfghjcphbm"
        const val HOME = "${BASE}pages/home.html"

        private val MIME = mapOf(
            "html" to "text/html", "htm" to "text/html", "js" to "text/javascript", "mjs" to "text/javascript",
            "css" to "text/css", "json" to "application/json", "svg" to "image/svg+xml", "png" to "image/png",
            "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "gif" to "image/gif", "webp" to "image/webp", "ico" to "image/x-icon",
            "woff" to "font/woff", "woff2" to "font/woff2", "ttf" to "font/ttf", "otf" to "font/otf", "wasm" to "application/wasm",
            "txt" to "text/plain", "md" to "text/markdown", "xml" to "application/xml", "pdf" to "application/pdf",
            "mp3" to "audio/mpeg", "wav" to "audio/wav", "ogg" to "audio/ogg", "mp4" to "video/mp4", "webm" to "video/webm",
            "gz" to "application/gzip", "traineddata" to "application/octet-stream", "bin" to "application/octet-stream", "onnx" to "application/octet-stream"
        )
        private val TEXT = setOf("text/html", "text/javascript", "text/css", "application/json", "image/svg+xml", "text/plain", "text/markdown", "application/xml")
    }

    private val am = ctx.assets
    val manifest = JSONObject(read("ext/manifest.json"))
    val version: String = manifest.optString("version")
    private val war = HashSet<String>().apply {
        val list = manifest.optJSONArray("web_accessible_resources") ?: JSONArray()
        for (i in 0 until list.length()) list.optJSONObject(i)?.optJSONArray("resources")?.let { r -> for (j in 0 until r.length()) add(r.optString(j)) }
    }

    fun read(path: String): String = am.open(path).use { it.readBytes().toString(Charsets.UTF_8) }

    private fun mime(path: String) = MIME[path.substringAfterLast('.', "").lowercase()] ?: "application/octet-stream"

    private fun backgroundHtml(): String {
        val scripts = manifest.optJSONObject("background")?.optJSONArray("scripts") ?: JSONArray()
        val sb = StringBuilder("<!doctype html><html><head><meta charset=\"utf-8\"><title>Keepit background</title></head><body>\n")
        for (i in 0 until scripts.length()) sb.append("<script src=\"/").append(scripts.optString(i).removePrefix("/")).append("\"></script>\n")
        return sb.append("</body></html>").toString()
    }

    private val handler = WebViewAssetLoader.PathHandler { path ->
        val clean = path.removePrefix("/")
        if (clean == "__apk/background.html") {
            return@PathHandler WebResourceResponse("text/html", "utf-8", 200, "OK", mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(backgroundHtml().toByteArray()))
        }
        val asset = if (clean.startsWith("__apk/")) "apk/" + clean.removePrefix("__apk/") else "ext/$clean"
        val stream = try { am.open(asset) } catch (_: Exception) { null }
            ?: return@PathHandler WebResourceResponse("text/plain", "utf-8", 404, "Not Found", mapOf(), ByteArrayInputStream(ByteArray(0)))
        val type = mime(clean)
        val headers = HashMap<String, String>()
        headers["Cache-Control"] = "no-cache"
        if (clean in war) headers["Access-Control-Allow-Origin"] = "*"
        WebResourceResponse(type, if (type in TEXT) "utf-8" else null, 200, "OK", headers, stream)
    }

    private val loader = WebViewAssetLoader.Builder().setDomain(HOST).addPathHandler("/", handler).build()

    fun intercept(url: Uri): WebResourceResponse? = if (url.host == HOST) loader.shouldInterceptRequest(url) else null

    // ---- content scripts ----------------------------------------------------------------------------
    private fun patternRegex(p: String): String {
        if (p == "<all_urls>") return "^(https?|file|ftp):"
        val m = Regex("^(\\*|https?|file|ftp|wss?)://([^/]*)(/.*)?$").find(p) ?: return "^$^"
        val esc = { s: String -> s.replace(Regex("[.+?^\${}()|\\[\\]\\\\]")) { "\\" + it.value } }
        val (s, h, pa) = m.destructured
        val scheme = if (s == "*") "https?" else esc(s)
        val host = when {
            h == "*" -> "[^/]*"
            h.startsWith("*.") -> "(?:[^/]*\\.)?" + esc(h.substring(2))
            else -> esc(h)
        }
        val path = esc(pa.ifEmpty { "/" }).replace("*", ".*")
        return "^$scheme://$host(?::\\d+)?$path$"
    }

    private fun groupRegexes(g: JSONObject, key: String): List<String> {
        val a = g.optJSONArray(key) ?: return emptyList()
        return (0 until a.length()).map { patternRegex(a.optString(it)) }
    }

    private fun cssJs(css: String) =
        "(function(){try{var s=new CSSStyleSheet();s.replaceSync(${JSONObject.quote(css)});document.adoptedStyleSheets=[...document.adoptedStyleSheets,s];}catch(e){console.error(e)}})();"

    private fun groupCss(g: JSONObject): String {
        val a = g.optJSONArray("css") ?: return ""
        return (0 until a.length()).joinToString("\n") { read("ext/" + a.optString(it).removePrefix("/")) }
    }

    /** Top-frame document_idle groups: injected by the app after DOMContentLoaded, each file as its own script. */
    class IdleGroup(val include: List<Regex>, val exclude: List<Regex>, val scripts: List<String>)

    val idleGroups = ArrayList<IdleGroup>()
    private val startScript = StringBuilder()

    init {
        val groups = manifest.optJSONArray("content_scripts") ?: JSONArray()
        for (i in 0 until groups.length()) {
            val g = groups.getJSONObject(i)
            val include = groupRegexes(g, "matches")
            val exclude = groupRegexes(g, "exclude_matches")
            val allFrames = g.optBoolean("all_frames", false)
            val runAt = g.optString("run_at", "document_idle")
            val files = g.optJSONArray("js") ?: JSONArray()
            val codes = (0 until files.length()).map { read("ext/" + files.optString(it).removePrefix("/")) }
            val css = groupCss(g)
            if (runAt == "document_idle" && !allFrames) {
                val scripts = ArrayList<String>()
                if (css.isNotEmpty()) scripts.add(cssJs(css))
                codes.forEach { scripts.add(it + "\n;void 0;") }
                idleGroups.add(IdleGroup(include.map { Regex(it) }, exclude.map { Regex(it) }, scripts))
                continue
            }
            // document_start / document_end / all-frames idle: run inside the document-start script
            val inc = JSONArray(include).toString()
            val exc = JSONArray(exclude).toString()
            startScript.append(";(function(){var h=location.href;if(location.origin===").append(JSONObject.quote(ORIGIN)).append(")return;")
                .append("if(!").append(inc).append(".some(function(r){return new RegExp(r).test(h)}))return;")
                .append("if(").append(exc).append(".some(function(r){return new RegExp(r).test(h)}))return;")
            if (!allFrames) startScript.append("if(window.top!==window)return;")
            startScript.append("var run=function(){")
            if (css.isNotEmpty()) startScript.append(cssJs(css))
            codes.forEach { startScript.append("try{(function(){\n").append(it).append("\n}).call(globalThis);}catch(e){console.error(e)}\n") }
            startScript.append("};")
            if (runAt == "document_start") startScript.append("run();")
            else startScript.append("if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run,{once:true});else run();")
            startScript.append("})();\n")
        }
    }

    fun documentStart(bg: Boolean): String {
        val cfg = JSONObject()
            .put("base", BASE).put("id", ID).put("bg", bg).put("manifest", manifest)
            .put("swPath", manifest.optJSONObject("background")?.optString("service_worker", "") ?: "")
        val bridge = read("apk/bridge.js").trim()
        val sb = StringBuilder("(").append(bridge).append(")(").append(cfg.toString()).append(");\n")
        if (!bg) sb.append(startScript)
        return sb.toString()
    }

    fun idleScriptsFor(url: String): List<String> =
        idleGroups.filter { g -> g.include.any { it.containsMatchIn(url) } && g.exclude.none { it.containsMatchIn(url) } }.flatMap { it.scripts }
}
