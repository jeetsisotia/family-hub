package com.familyhub.app.core.theme

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import java.util.Locale

/**
 * The welcome sound: soft music (res/raw/sarah_welcome_music, made for the app, no licence needed) and
 * "Welcome to Sarah AI" in a soft female voice from the phone's own text-to-speech (free, offline when the voice is
 * installed). Plays with the opening animation; silent when the phone is on silent or vibrate, when media volume is 0,
 * or when turned off in App design. Nothing is sent anywhere.
 */
object WelcomeSound {
    const val PHRASE = "Welcome to Sarah AI"
    private var tts: TextToSpeech? = null
    private var ready = false
    private var pendingSpeak = false
    private var player: MediaPlayer? = null

    private fun prefs(c: Context) = c.getSharedPreferences("family_hub_ui", Context.MODE_PRIVATE)
    fun enabled(c: Context) = prefs(c).getBoolean("welcome_sound", true)
    fun setEnabled(c: Context, on: Boolean) = prefs(c).edit().putBoolean("welcome_sound", on).apply()

    private fun allowedNow(c: Context): Boolean {
        if (!enabled(c)) return false
        val am = c.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return false
        if (am.ringerMode != AudioManager.RINGER_MODE_NORMAL) return false
        return am.getStreamVolume(AudioManager.STREAM_MUSIC) > 0
    }

    /** Starts the music and gets the voice ready. Call when the welcome screen appears. */
    fun start(c: Context, force: Boolean = false) {
        val ctx = c.applicationContext
        if (!force && !allowedNow(ctx)) return
        stop()
        try {
            player = MediaPlayer.create(ctx, com.familyhub.app.R.raw.sarah_welcome_music)?.apply {
                setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                setVolume(0.55f, 0.55f)
                setOnCompletionListener { it.release(); if (player === it) player = null }
                start()
            }
        } catch (_: Exception) { }
        ready = false; pendingSpeak = false
        tts = TextToSpeech(ctx) { status ->
            val t = tts ?: return@TextToSpeech
            if (status != TextToSpeech.SUCCESS) return@TextToSpeech
            try {
                val v = pickVoice(t.voices.orEmpty())
                if (v != null) t.voice = v else t.language = Locale("en", "IN")
                t.setPitch(1.08f); t.setSpeechRate(0.9f)
                t.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            } catch (_: Exception) { }
            ready = true
            if (pendingSpeak) speakNow()
        }
    }

    /** Says the phrase (as soon as the voice is ready). Call when the name appears. */
    fun speak() { if (ready) speakNow() else pendingSpeak = true }

    private fun speakNow() {
        pendingSpeak = false
        val t = tts ?: return
        try {
            t.speak(PHRASE, TextToSpeech.QUEUE_FLUSH, android.os.Bundle().apply { putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 0.9f) }, "sarah_welcome")
            t.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
                override fun onStart(id: String?) {}
                override fun onDone(id: String?) { release() }
                @Deprecated("Deprecated in Java") override fun onError(id: String?) { release() }
            })
        } catch (_: Exception) { release() }
    }

    private fun release() { try { tts?.shutdown() } catch (_: Exception) { }; tts = null; ready = false }

    fun stop() {
        try { player?.release() } catch (_: Exception) { }
        player = null
        release()
    }

    /**
     * A soft female voice: English (India, then UK/US), installed (not network-only), named female by the engine or one
     * of Google's known female voices; otherwise the language default.
     */
    fun pickVoice(voices: Set<Voice>): Voice? {
        val female = Regex("(?i)female|#female|-x-(ena|ahp|cxx|sfg|tpf|tpc|iol|gba|rjs|fis)|zira|aria|neerja|heera|veena|samantha|serena|kate")
        val male = Regex("(?i)\\bmale|-x-(end|iom|tpd|iob|gbd|rjm)")
        val ok = voices.filter { it.locale.language == "en" && !it.isNetworkConnectionRequired &&
            (it.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) != true) }
        fun rank(v: Voice): Int {
            var r = 0
            if (female.containsMatchIn(v.name) || v.features?.any { female.containsMatchIn(it) } == true) r += 100
            if (male.containsMatchIn(v.name)) r -= 100
            r += when (v.locale.country) { "IN" -> 30; "GB" -> 20; "US" -> 10; else -> 0 }
            r += v.quality / 100
            return r
        }
        return ok.maxByOrNull(::rank)?.takeIf { rank(it) >= 100 } ?: ok.filter { it.locale.country == "IN" }.maxByOrNull(::rank)
    }
}
