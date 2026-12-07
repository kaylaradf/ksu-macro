package com.ksumacro.bridge

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.Toast

/**
 * Transparent entry point launched by Home Screen shortcuts and 1x1 widgets.
 * Reads the latest EXEC_MODE from /data/adb/ksu_macros/macros/<id>.meta via root
 * so changing mode in WebUI immediately applies to existing shortcuts.
 */
class RunMacroActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val macroId = intent.getStringExtra(PinShortcutActivity.EXTRA_MACRO_ID)?.trim().orEmpty()
        if (macroId.isBlank()) {
            Toast.makeText(this, "Macro ID tidak ditemukan", Toast.LENGTH_SHORT).show()
            finish()
            return
        }

        val fallbackName = intent.getStringExtra(PinShortcutActivity.EXTRA_MACRO_NAME) ?: macroId
        val fallbackIcon = intent.getStringExtra(PinShortcutActivity.EXTRA_ICON_GLYPH) ?: "bolt"
        val fallbackColor = intent.getStringExtra(PinShortcutActivity.EXTRA_ICON_COLOR) ?: "#3B6FD8"
        val fallbackMode = intent.getStringExtra(PinShortcutActivity.EXTRA_EXEC_MODE) ?: "popup"
        val source = intent.getStringExtra("source") ?: "shortcut"

        Thread {
            val meta = RootExecutor.getMacroMeta(macroId)
            val name = meta["NAME"]?.ifBlank { fallbackName } ?: fallbackName
            val icon = meta["ICON"]?.ifBlank { fallbackIcon } ?: fallbackIcon
            val color = meta["COLOR"]?.ifBlank { fallbackColor } ?: fallbackColor
            val execMode = meta["EXEC_MODE"]?.ifBlank { fallbackMode } ?: fallbackMode

            runOnUiThread {
                if (execMode == "background") {
                    val svcIntent = Intent(this, MacroRunnerService::class.java).apply {
                        action = MacroRunnerService.ACTION_RUN
                        putExtra(PinShortcutActivity.EXTRA_MACRO_ID, macroId)
                        putExtra(PinShortcutActivity.EXTRA_MACRO_NAME, name)
                        putExtra(PinShortcutActivity.EXTRA_ICON_GLYPH, icon)
                        putExtra(PinShortcutActivity.EXTRA_ICON_COLOR, color)
                        putExtra("source", source)
                    }
                    startForegroundService(svcIntent)
                } else {
                    val popIntent = Intent(this, LogPopupActivity::class.java).apply {
                        putExtra(PinShortcutActivity.EXTRA_MACRO_ID, macroId)
                        putExtra(PinShortcutActivity.EXTRA_MACRO_NAME, name)
                        putExtra(PinShortcutActivity.EXTRA_ICON_GLYPH, icon)
                        putExtra(PinShortcutActivity.EXTRA_ICON_COLOR, color)
                        putExtra("source", source)
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                    }
                    startActivity(popIntent)
                }
                finish()
            }
        }.start()
    }
}
