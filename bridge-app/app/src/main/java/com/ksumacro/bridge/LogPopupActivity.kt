package com.ksumacro.bridge

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * Floating Material 3 translucent dialog showing real-time colored terminal output
 * for a running macro, or viewing a saved log file tapped from Background mode.
 */
class LogPopupActivity : Activity() {

    companion object {
        const val EXTRA_VIEW_LOG_FILE = "view_log_file"
        const val EXTRA_LAST_EXIT_CODE = "last_exit_code"
    }

    private lateinit var imgIcon: ImageView
    private lateinit var txtTitle: TextView
    private lateinit var txtStatus: TextView
    private lateinit var txtTimer: TextView
    private lateinit var progressBar: ProgressBar
    private lateinit var scrollLog: ScrollView
    private lateinit var txtLog: TextView
    private lateinit var btnCancel: Button
    private lateinit var btnCopy: Button
    private lateinit var btnRerun: Button
    private lateinit var btnClose: Button

    private val handler = Handler(Looper.getMainLooper())
    private val activeProc = AtomicReference<Process?>(null)
    private val isRunning = AtomicBoolean(false)
    private val logBuilder = SpannableStringBuilder()

    private var macroId = ""
    private var macroName = ""
    private var source = "shortcut"
    private var startTimeMs = 0L

    private val timerRunnable = object : Runnable {
        override fun run() {
            if (isRunning.get()) {
                val sec = (System.currentTimeMillis() - startTimeMs) / 1000.0
                txtTimer.text = String.format("%.1fs", sec)
                handler.postDelayed(this, 200)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_log_popup)

        val dm = resources.displayMetrics
        window.setLayout((dm.widthPixels * 0.92).toInt(), WindowManager.LayoutParams.WRAP_CONTENT)

        imgIcon = findViewById(R.id.imgIcon)
        txtTitle = findViewById(R.id.txtTitle)
        txtStatus = findViewById(R.id.txtStatus)
        txtTimer = findViewById(R.id.txtTimer)
        progressBar = findViewById(R.id.progressBar)
        scrollLog = findViewById(R.id.scrollLog)
        txtLog = findViewById(R.id.txtLog)
        btnCancel = findViewById(R.id.btnCancel)
        btnCopy = findViewById(R.id.btnCopy)
        btnRerun = findViewById(R.id.btnRerun)
        btnClose = findViewById(R.id.btnClose)

        macroId = intent.getStringExtra(PinShortcutActivity.EXTRA_MACRO_ID).orEmpty()
        macroName = intent.getStringExtra(PinShortcutActivity.EXTRA_MACRO_NAME)?.ifBlank { macroId } ?: macroId
        val iconKey = intent.getStringExtra(PinShortcutActivity.EXTRA_ICON_GLYPH) ?: "bolt"
        val iconColor = intent.getStringExtra(PinShortcutActivity.EXTRA_ICON_COLOR) ?: "#3B6FD8"
        source = intent.getStringExtra("source") ?: "shortcut"

        imgIcon.setImageResource(IconRenderer.resolveDrawableRes(iconKey))
        imgIcon.background = IconRenderer.makeBadgeDrawable(iconColor, 14f, resources.displayMetrics.density)
        txtTitle.text = macroName

        btnCopy.setOnClickListener {
            val cm = getSystemService(ClipboardManager::class.java)
            cm.setPrimaryClip(ClipData.newPlainText("KSU Macro Log", txtLog.text.toString()))
            Toast.makeText(this, "Log disalin ke clipboard", Toast.LENGTH_SHORT).show()
        }

        btnCancel.setOnClickListener {
            try {
                activeProc.getAndSet(null)?.destroyForcibly()
            } catch (_: Exception) {
            }
            appendColored("\n[Dibatalkan oleh pengguna]\n", 0xFFFFB4AB.toInt())
        }

        btnRerun.setOnClickListener {
            if (!isRunning.get() && macroId.isNotBlank()) {
                startLiveRun()
            }
        }

        btnClose.setOnClickListener {
            finish()
        }

        val viewLogFile = intent.getStringExtra(EXTRA_VIEW_LOG_FILE).orEmpty()
        if (viewLogFile.isNotBlank()) {
            loadSavedLog(viewLogFile, intent.getIntExtra(EXTRA_LAST_EXIT_CODE, 0))
        } else if (macroId.isNotBlank()) {
            startLiveRun()
        } else {
            txtStatus.text = "Macro ID kosong"
            progressBar.visibility = View.GONE
            btnCancel.visibility = View.GONE
        }
    }

    private fun loadSavedLog(filename: String, lastExit: Int) {
        progressBar.visibility = View.GONE
        btnCancel.visibility = View.GONE
        btnRerun.visibility = if (macroId.isNotBlank()) View.VISIBLE else View.GONE
        txtTimer.text = ""
        txtStatus.text = if (lastExit == 0) "Log Terakhir • Sukses" else "Log Terakhir • Exit $lastExit"
        txtStatus.setTextColor(if (lastExit == 0) 0xFF88D8A8.toInt() else 0xFFFFB4AB.toInt())

        Thread {
            val res = RootExecutor.readLog(filename)
            val content = if (res.exitCode == 0) res.stdout else (res.stderr.ifBlank { "Gagal membaca log." })
            runOnUiThread {
                logBuilder.clear()
                logBuilder.append(content)
                txtLog.text = logBuilder
            }
        }.start()
    }

    private fun startLiveRun() {
        logBuilder.clear()
        txtLog.text = ""
        isRunning.set(true)
        startTimeMs = System.currentTimeMillis()
        txtStatus.text = "Menjalankan..."
        txtStatus.setTextColor(0xFFADC6FF.toInt())
        txtTimer.text = "0.0s"
        progressBar.visibility = View.VISIBLE
        progressBar.isIndeterminate = true
        btnCancel.visibility = View.VISIBLE
        btnRerun.visibility = View.GONE
        handler.post(timerRunnable)

        Thread {
            val rc = RootExecutor.runMacroStreaming(macroId, source, activeProc) { line ->
                runOnUiThread { handleStreamLine(line) }
            }
            val elapsedSec = String.format("%.2fs", (System.currentTimeMillis() - startTimeMs) / 1000.0)
            runOnUiThread {
                isRunning.set(false)
                handler.removeCallbacks(timerRunnable)
                txtTimer.text = elapsedSec
                progressBar.isIndeterminate = false
                progressBar.max = 100
                progressBar.progress = 100
                btnCancel.visibility = View.GONE
                btnRerun.visibility = View.VISIBLE

                if (rc == 0) {
                    txtStatus.text = "Selesai sukses ($elapsedSec)"
                    txtStatus.setTextColor(0xFF88D8A8.toInt())
                } else {
                    txtStatus.text = "Gagal (exit $rc)"
                    txtStatus.setTextColor(0xFFFFB4AB.toInt())
                }
            }
        }.start()
    }

    private fun handleStreamLine(line: String) {
        when {
            line.startsWith("@@START ") -> {
                appendColored("=== Mulai eksekusi $macroName ===\n", 0xFFADC6FF.toInt())
            }
            line.startsWith("@@STEP ") -> {
                val parts = line.split(" ", limit = 4)
                val idx = parts.getOrNull(1)?.toIntOrNull() ?: 0
                val total = parts.getOrNull(2)?.toIntOrNull() ?: 0
                val label = parts.getOrNull(3) ?: "Step $idx"
                txtStatus.text = "Step $idx/$total: $label"
                if (total > 0) {
                    progressBar.isIndeterminate = false
                    progressBar.max = total
                    progressBar.progress = (idx - 1).coerceAtLeast(0)
                }
                appendColored("\n[$idx/$total] $label\n", 0xFFADC6FF.toInt())
            }
            line.startsWith("@@STEP_END ") -> {
                val parts = line.split(" ")
                val idx = parts.getOrNull(1)?.toIntOrNull() ?: 0
                val total = parts.getOrNull(2)?.toIntOrNull() ?: 0
                val rc = parts.getOrNull(3)?.toIntOrNull() ?: 0
                val dur = parts.getOrNull(4) ?: "0"
                if (total > 0) {
                    progressBar.isIndeterminate = false
                    progressBar.max = total
                    progressBar.progress = idx
                }
                if (rc == 0) {
                    appendColored("  OK (${dur}ms)\n", 0xFF88D8A8.toInt())
                } else {
                    appendColored("  FAIL exit=$rc (${dur}ms)\n", 0xFFFFB4AB.toInt())
                }
            }
            line.startsWith("@@DONE ") -> {
                val parts = line.split(" ")
                val rc = parts.getOrNull(1)?.toIntOrNull() ?: 0
                val durMs = parts.getOrNull(2)?.toLongOrNull() ?: 0L
                val sec = String.format("%.2fs", durMs / 1000.0)
                if (rc == 0) {
                    appendColored("\n=== SUKSES ($sec) ===\n", 0xFF88D8A8.toInt())
                } else {
                    appendColored("\n=== GAGAL (exit $rc, $sec) ===\n", 0xFFFFB4AB.toInt())
                }
            }
            else -> {
                appendColored("$line\n", Color.parseColor("#E2E6EF"))
            }
        }
    }

    private fun appendColored(text: String, color: Int) {
        val start = logBuilder.length
        logBuilder.append(text)
        logBuilder.setSpan(
            ForegroundColorSpan(color),
            start,
            logBuilder.length,
            Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
        )
        txtLog.text = logBuilder
        scrollLog.post { scrollLog.fullScroll(View.FOCUS_DOWN) }
    }

    override fun onDestroy() {
        isRunning.set(false)
        handler.removeCallbacks(timerRunnable)
        try {
            activeProc.getAndSet(null)?.destroyForcibly()
        } catch (_: Exception) {
        }
        super.onDestroy()
    }
}
