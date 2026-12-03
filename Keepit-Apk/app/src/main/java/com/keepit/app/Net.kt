package com.keepit.app

import android.util.Base64
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Network work the extension gets from host permissions / declarativeNetRequest. */
object Net {
    private val FORBIDDEN = setOf("host", "content-length", "connection", "accept-encoding", "cookie", "origin", "referer", "keep-alive", "transfer-encoding", "upgrade")
    private val AI_HOSTS = listOf("chatgpt.com", "chat.openai.com", "gemini.google.com", "claude.ai", "grok.com")
    var userAgent = ""

    class Raw(val status: Int, val reason: String, val url: String, val headers: Map<String, String>, val setCookies: List<String>, val body: ByteArray, val redirected: Boolean)

    private fun isTts(u: URL) = u.host == "translate.google.com" && u.path.startsWith("/translate_tts")

    fun request(url: String, method: String, headers: Map<String, String>, body: ByteArray?, cookies: Boolean, redirect: String): Raw {
        var u = URL(url)
        var m = method.uppercase()
        var b = body
        var hops = 0
        while (true) {
            val c = u.openConnection() as HttpURLConnection
            try {
                c.instanceFollowRedirects = false
                c.connectTimeout = 20000
                c.readTimeout = 60000
                c.requestMethod = m
                c.useCaches = false
                for ((k, v) in headers) if (k.lowercase() !in FORBIDDEN) c.setRequestProperty(k, v)
                if (headers.keys.none { it.equals("user-agent", true) } && userAgent.isNotEmpty()) c.setRequestProperty("User-Agent", userAgent)
                if (cookies) CookieManager.getInstance().getCookie(u.toString())?.let { c.setRequestProperty("Cookie", it) }
                if (isTts(u)) c.setRequestProperty("Referer", "https://translate.google.com/")
                if (b != null && m != "GET" && m != "HEAD") {
                    c.doOutput = true
                    c.setFixedLengthStreamingMode(b.size)
                    c.outputStream.use { it.write(b) }
                }
                val code = c.responseCode
                val setCookies = c.headerFields.entries.filter { it.key != null && it.key.equals("set-cookie", true) }.flatMap { it.value }
                if (cookies) setCookies.forEach { CookieManager.getInstance().setCookie(u.toString(), it) }
                val loc = c.getHeaderField("Location")
                if (code in 300..399 && loc != null && redirect != "manual") {
                    if (redirect == "error") throw IOException("redirect not allowed")
                    if (hops++ >= 20) throw IOException("too many redirects")
                    u = URL(u, loc)
                    if (code == 303 || ((code == 301 || code == 302) && m == "POST")) { m = "GET"; b = null }
                    continue
                }
                val stream = if (code >= 400) c.errorStream else c.inputStream
                val bytes = stream?.use { it.readBytes() } ?: ByteArray(0)
                val out = LinkedHashMap<String, String>()
                for ((k, v) in c.headerFields) {
                    if (k == null) continue
                    val lk = k.lowercase()
                    if (lk == "set-cookie" || lk == "content-encoding" || lk == "content-length" || lk == "transfer-encoding") continue
                    out[lk] = v.joinToString(", ")
                }
                return Raw(code, c.responseMessage ?: "", u.toString(), out, setCookies, bytes, hops > 0)
            } finally {
                c.disconnect()
            }
        }
    }

    /** fetch() for the background/extension pages: cross-origin without CORS, like host_permissions. */
    fun fetch(a: JSONObject): JSONObject {
        val h = LinkedHashMap<String, String>()
        a.optJSONObject("h")?.let { o -> o.keys().forEach { k -> h[k] = o.optString(k) } }
        val body = if (a.isNull("b")) null else Base64.decode(a.getString("b"), Base64.DEFAULT)
        val r = request(a.getString("url"), a.optString("m", "GET"), h, body, a.optBoolean("c"), a.optString("r", "follow"))
        val hdr = JSONObject(); r.headers.forEach { (k, v) -> hdr.put(k, v) }
        return JSONObject().put("s", r.status).put("st", r.reason).put("u", r.url).put("h", hdr)
            .put("b", Base64.encodeToString(r.body, Base64.NO_WRAP)).put("r", r.redirected)
    }

    private fun aiHost(host: String) = AI_HOSTS.any { host == it || host.endsWith(".$it") }

    /**
     * The AI sheet shows the AI site in a frame. The extension removes X-Frame-Options / CSP for those
     * sub-frames (declarativeNetRequest); the app does the same for the same sites.
     */
    fun aiFrame(req: WebResourceRequest): WebResourceResponse? {
        if (req.isForMainFrame || req.method != "GET") return null
        val url = req.url
        if (url.scheme != "https" || !aiHost(url.host ?: "")) return null
        val accept = req.requestHeaders.entries.firstOrNull { it.key.equals("accept", true) }?.value ?: ""
        if (!accept.startsWith("text/html")) return null
        return try {
            val headers = LinkedHashMap<String, String>()
            req.requestHeaders.forEach { (k, v) -> headers[k] = v }
            val r = request(url.toString(), "GET", headers, null, true, "follow")
            val type = r.headers["content-type"] ?: "text/html"
            val mime = type.substringBefore(";").trim().ifEmpty { "text/html" }
            val charset = Regex("charset=([^;]+)", RegexOption.IGNORE_CASE).find(type)?.groupValues?.get(1)?.trim()?.trim('"') ?: "utf-8"
            val out = r.headers.filterKeys { it != "x-frame-options" && it != "content-security-policy" && it != "content-security-policy-report-only" && it != "content-type" }
            WebResourceResponse(mime, charset, r.status, r.reason.ifEmpty { "OK" }, out, ByteArrayInputStream(r.body))
        } catch (_: Exception) {
            null
        }
    }
}
