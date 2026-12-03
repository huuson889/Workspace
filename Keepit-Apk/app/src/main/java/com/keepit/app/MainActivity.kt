package com.keepit.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Color
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.MimeTypeMap
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.TextView
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

class MainActivity : Activity() {
    companion object {
        private const val REQ_FILE = 11
        private const val REQ_SAVE = 12
    }

    private lateinit var root: FrameLayout
    private lateinit var hub: Hub
    private lateinit var assets: ExtAssets
    private lateinit var mainTab: Tab
    private var userAgent = ""
    private var docStart = ""
    private val overlays = LinkedHashMap<Tab, View>()
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingSave: Pair<ByteArray, (Boolean) -> Unit>? = null
    // page fullscreen (Element.requestFullscreen → WebView custom view), like Chrome
    private var fsView: View? = null
    private var fsCallback: WebChromeClient.CustomViewCallback? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        root = FrameLayout(this)
        setContentView(root)
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            root.addView(TextView(this).apply {
                text = getString(R.string.webview_too_old)
                gravity = Gravity.CENTER
                setPadding(48, 48, 48, 48)
            })
            return
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        assets = ExtAssets(this)
        hub = Hub(this, assets, Store(filesDir))
        userAgent = WebSettings.getDefaultUserAgent(this).replace("; wv", "").replace(Regex(" Version/\\d+(\\.\\d+)*"), "")
        Net.userAgent = userAgent
        CookieManager.getInstance().setAcceptCookie(true)
        docStart = assets.documentStart(false)

        // background page (the extension's background scripts), kept alive and out of sight
        val bg = newWeb(bg = true)
        hub.bgWeb = bg
        root.addView(bg, FrameLayout.LayoutParams(1, 1))
        bg.alpha = 0f
        bg.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse? = assets.intercept(req.url)
            override fun onPageFinished(view: WebView, url: String) { hub.onBackgroundLoaded() }
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { hub.onBackgroundGone(); recreate(); return true }
        }

        // the app's single tab
        val web = newWeb(bg = false)
        mainTab = Tab(Hub.MAIN_TAB, Hub.MAIN_WINDOW, web, false)
        hub.tabs[mainTab.id] = mainTab
        setupTab(mainTab)
        root.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        bg.loadUrl(ExtAssets.BASE + "__apk/background.html")
        val start = intent?.data?.toString()?.takeIf { it.startsWith("http://") || it.startsWith("https://") }
        load(mainTab, start ?: ExtAssets.HOME)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val url = intent.data?.toString() ?: return
        if ((url.startsWith("http://") || url.startsWith("https://")) && ::mainTab.isInitialized) load(mainTab, url)
    }

    // The pages learn when the app is left / opened again (visibilitychange), like switching tabs in a browser.
    override fun onPause() {
        super.onPause()
        if (::mainTab.isInitialized) { mainTab.web.onPause(); overlays.keys.forEach { it.web.onPause() } }
    }

    override fun onResume() {
        super.onResume()
        if (::mainTab.isInitialized) { mainTab.web.onResume(); overlays.keys.forEach { it.web.onResume() } }
    }

    override fun onDestroy() {
        if (::hub.isInitialized) hub.speech.shutdown()
        super.onDestroy()
    }

    // ---- WebViews ------------------------------------------------------------------------------------
    @SuppressLint("SetJavaScriptEnabled")
    private fun newWeb(bg: Boolean): WebView {
        val web = WebView(this)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = true
            loadWithOverviewMode = true
            useWideViewPort = true
            builtInZoomControls = true
            displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            userAgentString = userAgent
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.REQUESTED_WITH_HEADER_ALLOW_LIST)) {
            WebSettingsCompat.setRequestedWithHeaderOriginAllowList(web.settings, emptySet())
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)
        WebViewCompat.addWebMessageListener(web, "KeepitNative", setOf("*"), hub.listener())
        WebViewCompat.addDocumentStartJavaScript(web, if (bg) assets.documentStart(true) else docStart, setOf("*"))
        return web
    }

    private fun setupTab(tab: Tab) {
        tab.web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse? =
                assets.intercept(req.url) ?: Net.aiFrame(req)

            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean = navigate(tab, req.url, req.isForMainFrame)

            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                if (!tab.overlay) { setScreenBrightness(-1.0); lockOrientation("none") }
                tab.url = url
                tab.status = "loading"
                hub.tabUpdated(tab, JSONObject().put("status", "loading").put("url", url))
                hub.navEvent("webNavigation.onCommitted", tab, url)
                if (tab.overlay) overlayTitle(tab, url)
            }

            override fun onPageFinished(view: WebView, url: String) {
                tab.status = "complete"
                hub.tabUpdated(tab, JSONObject().put("status", "complete"))
                hub.navEvent("webNavigation.onCompleted", tab, url)
            }

            override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
                if (url == tab.url) return
                tab.url = url
                hub.tabUpdated(tab, JSONObject().put("url", url))
                hub.navEvent("webNavigation.onHistoryStateUpdated", tab, url)
            }

            override fun onReceivedError(view: WebView, req: WebResourceRequest, error: WebResourceError) {
                if (req.isForMainFrame) hub.navEvent("webNavigation.onErrorOccurred", tab, req.url.toString(), JSONObject().put("error", error.description?.toString() ?: "net::ERR_FAILED"))
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { recreate(); return true }
        }
        tab.web.webChromeClient = object : WebChromeClient() {
            override fun onReceivedTitle(view: WebView, title: String?) {
                tab.title = title ?: ""
                hub.tabUpdated(tab, JSONObject().put("title", tab.title))
            }

            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean = chooseFile(callback, params)

            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (fsView != null) { callback.onCustomViewHidden(); return }
                fsView = view; fsCallback = callback
                root.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
                systemBars(false)
            }

            override fun onHideCustomView() { leaveFullscreen() }
        }
    }

    /** Every link stays in the app; only non-web schemes (mail, phone, store…) go to their own apps. */
    private fun navigate(tab: Tab, uri: Uri, mainFrame: Boolean): Boolean {
        val url = uri.toString()
        when (uri.scheme?.lowercase()) {
            "http", "https" -> {
                if (!mainFrame) return false
                hub.navEvent("webNavigation.onBeforeNavigate", tab, url)
                if (uri.host?.endsWith(".chromiumapp.org") == true) {
                    // Google sign-in callback: handed to the extension's own auth code, never loaded
                    hub.tabUpdated(tab, JSONObject().put("url", url))
                    return true
                }
                return false
            }
            "chrome-extension", "moz-extension" -> {
                if (mainFrame) load(tab, ExtAssets.BASE + (uri.encodedPath ?: "").removePrefix("/") + (uri.encodedQuery?.let { "?$it" } ?: "") + (uri.encodedFragment?.let { "#$it" } ?: ""))
                return true
            }
            "about", "data", "blob", "javascript" -> return false
            "intent" -> {
                try {
                    val intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
                    val fallback = intent.getStringExtra("browser_fallback_url")
                    if (fallback != null && (fallback.startsWith("https://") || fallback.startsWith("http://"))) { load(tab, fallback); return true }
                    intent.addCategory(Intent.CATEGORY_BROWSABLE)
                    intent.component = null
                    intent.selector = null
                    startActivity(intent)
                } catch (_: Exception) {
                }
                return true
            }
            else -> {
                try { startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)) } catch (_: ActivityNotFoundException) {} catch (_: Exception) {}
                return true
            }
        }
    }

    fun load(tab: Tab, url: String) {
        var u = url
        val m = Regex("^(?:chrome|moz)-extension://[^/]*/(.*)$", RegexOption.IGNORE_CASE).find(u)
        if (m != null) u = ExtAssets.BASE + m.groupValues[1]
        tab.web.loadUrl(u)
    }

    fun screenCss(): Pair<Int, Int> {
        val d = resources.displayMetrics.density
        val w = if (root.width > 0) root.width else resources.displayMetrics.widthPixels
        val h = if (root.height > 0) root.height else resources.displayMetrics.heightPixels
        return Pair((w / d).toInt(), (h / d).toInt())
    }

    // ---- page video player: fullscreen, orientation, media volume, screen brightness ---------------------------
    private fun leaveFullscreen() {
        val v = fsView ?: return
        fsView = null
        root.removeView(v)
        fsCallback?.onCustomViewHidden(); fsCallback = null
        systemBars(true)
        lockOrientation("none") // as Chrome: leaving fullscreen ends the page's orientation lock
    }

    @Suppress("DEPRECATION")
    private fun systemBars(show: Boolean) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val c = window.insetsController ?: return
            if (show) c.show(WindowInsets.Type.systemBars())
            else { c.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE; c.hide(WindowInsets.Type.systemBars()) }
        } else {
            window.decorView.systemUiVisibility = if (show) View.SYSTEM_UI_FLAG_VISIBLE else
                (View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE)
        }
    }

    /** screen.orientation.lock(type) / unlock() ("none"). */
    fun lockOrientation(type: String) {
        requestedOrientation = when (type) {
            "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            "landscape-primary" -> ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            "landscape-secondary" -> ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE
            "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
            "portrait-primary" -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            "portrait-secondary" -> ActivityInfo.SCREEN_ORIENTATION_REVERSE_PORTRAIT
            "natural" -> ActivityInfo.SCREEN_ORIENTATION_NOSENSOR
            "any" -> ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR
            else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }
    }

    private val audio by lazy { getSystemService(AUDIO_SERVICE) as AudioManager }

    /** vol = media volume 0..1; bri = this window's brightness 0..1 or -1 (the phone's own); sys = the phone's brightness 0..1. */
    fun deviceState(): JSONObject {
        val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val sys = try { Settings.System.getInt(contentResolver, Settings.System.SCREEN_BRIGHTNESS) / 255.0 } catch (_: Exception) { 0.5 }
        return JSONObject()
            .put("vol", audio.getStreamVolume(AudioManager.STREAM_MUSIC).toDouble() / max)
            .put("bri", window.attributes.screenBrightness.toDouble().let { if (it < 0) -1.0 else it })
            .put("sys", sys.coerceIn(0.0, 1.0))
    }

    fun setMediaVolume(v: Double) {
        if (v.isNaN() || v < 0) return
        val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        try { audio.setStreamVolume(AudioManager.STREAM_MUSIC, Math.round(v.coerceIn(0.0, 1.0) * max).toInt(), 0) } catch (_: SecurityException) {}
    }

    /** v in 0..1 sets the screen brightness while the app is open; v < 0 gives it back to the phone. */
    fun setScreenBrightness(v: Double) {
        val lp = window.attributes
        val want = if (v.isNaN() || v < 0) WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE else v.coerceIn(0.01, 1.0).toFloat()
        if (lp.screenBrightness == want) return
        lp.screenBrightness = want
        window.attributes = lp
    }

    // ---- popup layer (windows.create): shown over the single tab, closing returns to it ----------------------
    fun topOverlay(): Tab? = overlays.keys.lastOrNull()

    private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    private fun isNight() = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    fun openOverlay(url: String): Tab {
        val web = newWeb(bg = false)
        val tab = Tab(hub.newTabId(), hub.newWindowId(), web, true)
        hub.tabs[tab.id] = tab
        setupTab(tab)
        val night = isNight()
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(if (night) Color.rgb(24, 24, 27) else Color.WHITE)
            isClickable = true
        }
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val close = ImageButton(this).apply {
            setImageResource(R.drawable.ic_close)
            setBackgroundColor(Color.TRANSPARENT)
            contentDescription = getString(R.string.close)
            setColorFilter(if (night) Color.WHITE else Color.BLACK)
            setOnClickListener { closeOverlay(tab) }
        }
        val title = TextView(this).apply {
            tag = "title"
            setTextColor(if (night) Color.WHITE else Color.BLACK)
            textSize = 15f
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
        }
        bar.addView(close, LinearLayout.LayoutParams(dp(48), dp(48)))
        bar.addView(title, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        box.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48)))
        box.addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        root.addView(box, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        overlays[tab] = box
        tab.url = url
        hub.tabCreated(tab)
        load(tab, url)
        return tab
    }

    private fun overlayTitle(tab: Tab, url: String) {
        (overlays[tab]?.findViewWithTag<TextView>("title"))?.text = Uri.parse(url).host ?: ""
    }

    fun closeOverlay(tab: Tab) {
        val view = overlays.remove(tab) ?: return
        root.removeView(view)
        hub.tabClosed(tab)
        tab.web.stopLoading()
        tab.web.destroy()
    }

    // ---- Android Back: popup layer, then the open sheet, then history, then leave from Home -------------------
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (!::mainTab.isInitialized) { super.onBackPressed(); return }
        if (fsView != null) { leaveFullscreen(); return }
        topOverlay()?.let { closeOverlay(it); return }
        val web = mainTab.web
        web.evaluateJavascript("(function(){try{return !!(window.__keepitApkBack&&window.__keepitApkBack())}catch(e){return false}})()") { closed ->
            if (closed == "true") return@evaluateJavascript
            when {
                web.canGoBack() -> web.goBack()
                web.url?.substringBefore('?')?.substringBefore('#') != ExtAssets.HOME -> load(mainTab, ExtAssets.HOME)
                else -> finish()
            }
        }
    }

    // ---- files -------------------------------------------------------------------------------------------
    private fun chooseFile(callback: ValueCallback<Array<Uri>>, params: WebChromeClient.FileChooserParams): Boolean {
        fileCallback?.onReceiveValue(null)
        fileCallback = callback
        val mimes = params.acceptTypes.flatMap { it.split(',') }.map { it.trim().lowercase() }.filter { it.isNotEmpty() }.mapNotNull { t ->
            if (t.startsWith(".")) MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.substring(1)) else t
        }.distinct()
        val intent = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
        if (mimes.isNotEmpty() && mimes.none { it == "*/*" }) intent.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toTypedArray())
        if (params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        return try {
            startActivityForResult(intent, REQ_FILE)
            true
        } catch (_: Exception) {
            fileCallback = null
            false
        }
    }

    fun saveFile(name: String, mime: String, bytes: ByteArray, done: (Boolean) -> Unit) {
        pendingSave?.second?.invoke(false)
        pendingSave = Pair(bytes, done)
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(mime.ifEmpty { "application/octet-stream" }).putExtra(Intent.EXTRA_TITLE, name)
        try {
            startActivityForResult(intent, REQ_SAVE)
        } catch (_: Exception) {
            pendingSave = null
            done(false)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            REQ_FILE -> {
                val cb = fileCallback ?: return
                fileCallback = null
                if (resultCode != RESULT_OK || data == null) { cb.onReceiveValue(null); return }
                val clip = data.clipData
                val uris = if (clip != null && clip.itemCount > 0) Array(clip.itemCount) { clip.getItemAt(it).uri } else data.data?.let { arrayOf(it) }
                cb.onReceiveValue(uris)
            }
            REQ_SAVE -> {
                val (bytes, done) = pendingSave ?: return
                pendingSave = null
                val uri = data?.data
                if (resultCode != RESULT_OK || uri == null) { done(false); return }
                Thread {
                    val saved = try { contentResolver.openOutputStream(uri, "w")?.use { it.write(bytes); true } ?: false } catch (_: Exception) { false }
                    runOnUiThread { done(saved) }
                }.start()
            }
        }
    }
}
