package com.keepit.app

import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/** speechSynthesis for the pages, spoken by the device's own voices. */
class Speech(ctx: Context, private val emit: (frame: String, id: String, event: String) -> Unit) {
    private val main = Handler(Looper.getMainLooper())
    private var ready = false
    private val tts: TextToSpeech = TextToSpeech(ctx.applicationContext) { status -> ready = status == TextToSpeech.SUCCESS }

    init {
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String) = send(id, "start", first = true)
            override fun onDone(id: String) = send(id, "end", last = true)
            @Deprecated("Deprecated in Java")
            override fun onError(id: String) = send(id, "error", last = true)
            override fun onError(id: String, errorCode: Int) = send(id, "error", last = true)
            override fun onStop(id: String, interrupted: Boolean) = send(id, "end", last = true)
        })
    }

    // utterance ids: frame|id|part|parts
    private fun send(utt: String, event: String, first: Boolean = false, last: Boolean = false) {
        val p = utt.split("|")
        if (p.size < 4) return
        val part = p[2].toIntOrNull() ?: 0
        val parts = p[3].toIntOrNull() ?: 1
        if (first && part != 0) return
        if (last && event == "end" && part != parts - 1) return
        main.post { emit(p[0], p[1], event) }
    }

    fun voices(): JSONArray {
        val out = JSONArray()
        if (!ready) return out
        val def = try { tts.defaultVoice?.name } catch (_: Exception) { null }
        try {
            tts.voices?.filter { it.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) != true }
                ?.sortedBy { it.locale.toLanguageTag() }
                ?.forEach { v -> out.put(JSONObject().put("name", v.name).put("lang", v.locale.toLanguageTag()).put("def", v.name == def)) }
        } catch (_: Exception) {
        }
        return out
    }

    fun speak(frame: String, a: JSONObject): Boolean {
        if (!ready) return false
        val id = a.getString("u")
        val text = a.optString("text")
        val voiceName = a.optString("voice")
        val lang = a.optString("lang")
        val voice = if (voiceName.isNotEmpty()) tts.voices?.firstOrNull { it.name == voiceName } else null
        if (voice != null) tts.voice = voice
        else if (lang.isNotEmpty()) tts.language = Locale.forLanguageTag(lang)
        tts.setSpeechRate(a.optDouble("rate", 1.0).toFloat().coerceIn(0.1f, 10f))
        tts.setPitch(a.optDouble("pitch", 1.0).toFloat().coerceIn(0.1f, 2f))
        val params = Bundle().apply { putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, a.optDouble("volume", 1.0).toFloat().coerceIn(0f, 1f)) }
        val max = (TextToSpeech.getMaxSpeechInputLength() - 10).coerceAtLeast(500)
        val parts = split(text, max)
        parts.forEachIndexed { i, s -> tts.speak(s, TextToSpeech.QUEUE_ADD, params, "$frame|$id|$i|${parts.size}") }
        return true
    }

    private fun split(text: String, max: Int): List<String> {
        if (text.length <= max) return listOf(text)
        val out = ArrayList<String>()
        var rest = text
        while (rest.length > max) {
            var cut = rest.lastIndexOfAny(charArrayOf('.', '!', '?', '\n', ';', ','), max)
            if (cut < max / 2) cut = rest.lastIndexOf(' ', max)
            if (cut < max / 2) cut = max - 1
            out.add(rest.substring(0, cut + 1))
            rest = rest.substring(cut + 1)
        }
        if (rest.isNotBlank()) out.add(rest)
        return out
    }

    fun cancel() { tts.stop() }

    fun shutdown() { try { tts.shutdown() } catch (_: Exception) {} }
}
