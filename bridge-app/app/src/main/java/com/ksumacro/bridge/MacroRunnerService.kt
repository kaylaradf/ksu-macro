package com.ksumacro.bridge

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.widget.Toast
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * Foreground service for Background execution mode:
 * shows silent live progress notification with Cancel action,
 * then posts a Toast and tappable completion notification opening the saved log.
 */
class MacroRunnerService : Service() {

    companion object {
        const val ACTION_RUN = "com.ksumacro.bridge.ACTION_RUN_BG"
        const val ACTION_CANCEL = "com.ksumacro.bridge.ACTION_CANCEL_BG"

        private const val CH_PROGRESS = "ksu_macro_progress"
        private const val CH_RESULT = "ksu_macro_result"
        private const val NOTIF_PROGRESS_ID = 4101
    }

    private val executor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val activeProc = AtomicReference<Process?>(null)
    private val cancelled = AtomicBoolean(false)

    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_CANCEL) {
            cancelled.set(true)
            try {
                activeProc.getAndSet(null)?.destroyForcibly()
            } catch (_: Exception) {
            }
            mainHandler.post {
                Toast.makeText(this, "Eksekusi macro dibatalkan", Toast.LENGTH_SHORT).show()
            }
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }

        val macroId = intent?.getStringExtra(PinShortcutActivity.EXTRA_MACRO_ID).orEmpty()
        val macroName = intent?.getStringExtra(PinShortcutActivity.EXTRA_MACRO_NAME)?.ifBlank { macroId } ?: macroId
        val iconGlyph = intent?.getStringExtra(PinShortcutActivity.EXTRA_ICON_GLYPH) ?: "bolt"
        val iconColor = intent?.getStringExtra(PinShortcutActivity.EXTRA_ICON_COLOR) ?: "#3B6FD8"
        val source = intent?.getStringExtra("source") ?: "shortcut"

        if (macroId.isBlank()) {
            stopSelf(startId)
            return START_NOT_STICKY
        }

        cancelled.set(false)
        val initialNotif = buildProgressNotification(macroName, "Menyiapkan eksekusi...", 0, 0, true)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIF_PROGRESS_ID,
                initialNotif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIF_PROGRESS_ID, initialNotif)
        }

        mainHandler.post {
            Toast.makeText(this, "Menjalankan $macroName...", Toast.LENGTH_SHORT).show()
        }

        executor.execute {
            runMacroInBackground(macroId, macroName, iconGlyph, iconColor, source, startId)
        }

        return START_NOT_STICKY
    }

    private fun runMacroInBackground(
        macroId: String,
        macroName: String,
        iconGlyph: String,
        iconColor: String,
        source: String,
        startId: Int
    ) {
        val nm = getSystemService(NotificationManager::class.java)
        val startTime = System.currentTimeMillis()
        var lastLogFile = ""
        var currentStep = 0
        var totalSteps = 0

        val exitCode = RootExecutor.runMacroStreaming(macroId, source, activeProc) { line ->
            when {
                line.startsWith("@@STEP ") -> {
                    val parts = line.split(" ", limit = 4)
                    currentStep = parts.getOrNull(1)?.toIntOrNull() ?: currentStep
                    totalSteps = parts.getOrNull(2)?.toIntOrNull() ?: totalSteps
                    val label = parts.getOrNull(3) ?: "Step $currentStep"
                    nm.notify(
                        NOTIF_PROGRESS_ID,
                        buildProgressNotification(
                            macroName,
                            "[$currentStep/$totalSteps] $label",
                            currentStep,
                            totalSteps,
                            totalSteps <= 0
                        )
                    )
                }
                line.startsWith("@@DONE ") -> {
                    val parts = line.split(" ")
                    lastLogFile = parts.getOrNull(3).orEmpty()
                }
            }
        }

        val elapsedSec = String.format("%.1fs", (System.currentTimeMillis() - startTime) / 1000.0)
        val wasCancelled = cancelled.get()

        if (!wasCancelled) {
            val ok = exitCode == 0
            val toastText = if (ok) {
                "$macroName selesai ($elapsedSec)"
            } else {
                "$macroName gagal (exit $exitCode)"
            }
            mainHandler.post {
                Toast.makeText(this, toastText, Toast.LENGTH_LONG).show()
            }

            val viewIntent = Intent(this, LogPopupActivity::class.java).apply {
                putExtra(PinShortcutActivity.EXTRA_MACRO_ID, macroId)
                putExtra(PinShortcutActivity.EXTRA_MACRO_NAME, macroName)
                putExtra(PinShortcutActivity.EXTRA_ICON_GLYPH, iconGlyph)
                putExtra(PinShortcutActivity.EXTRA_ICON_COLOR, iconColor)
                putExtra(LogPopupActivity.EXTRA_VIEW_LOG_FILE, lastLogFile)
                putExtra(LogPopupActivity.EXTRA_LAST_EXIT_CODE, exitCode)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            val pendingView = PendingIntent.getActivity(
                this,
                (System.currentTimeMillis() % 100000).toInt(),
                viewIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val summaryText = if (ok) {
                "Selesai sukses dalam $elapsedSec • Ketuk untuk lihat log"
            } else {
                "Gagal dengan exit code $exitCode ($elapsedSec) • Ketuk untuk lihat log"
            }

            val resultNotif = Notification.Builder(this, CH_RESULT)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle(if (ok) "$macroName • Sukses" else "$macroName • Gagal")
                .setContentText(summaryText)
                .setAutoCancel(true)
                .setContentIntent(pendingView)
                .build()

            nm.notify(4200 + (macroId.hashCode() and 0x7FFF) % 500, resultNotif)
        }

        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf(startId)
    }

    private fun buildProgressNotification(
        macroName: String,
        subtitle: String,
        progress: Int,
        max: Int,
        indeterminate: Boolean
    ): Notification {
        val cancelIntent = Intent(this, MacroRunnerService::class.java).apply {
            action = ACTION_CANCEL
        }
        val cancelPi = PendingIntent.getService(
            this,
            99,
            cancelIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return Notification.Builder(this, CH_PROGRESS)
            .setSmallIcon(R.drawable.ic_notif)
            .setContentTitle("Menjalankan $macroName")
            .setContentText(subtitle)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setProgress(max, progress, indeterminate)
            .addAction(
                Notification.Action.Builder(null, "Batal", cancelPi).build()
            )
            .build()
    }

    private fun createNotificationChannels() {
        val nm = getSystemService(NotificationManager::class.java)
        val progCh = NotificationChannel(
            CH_PROGRESS,
            "Macro Progress",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Notifikasi progress saat macro berjalan di background"
            setShowBadge(false)
        }
        val resCh = NotificationChannel(
            CH_RESULT,
            "Macro Results",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Ringkasan hasil eksekusi macro"
        }
        nm.createNotificationChannel(progCh)
        nm.createNotificationChannel(resCh)
    }

    override fun onDestroy() {
        try {
            activeProc.getAndSet(null)?.destroyForcibly()
        } catch (_: Exception) {
        }
        executor.shutdownNow()
        super.onDestroy()
    }
}
