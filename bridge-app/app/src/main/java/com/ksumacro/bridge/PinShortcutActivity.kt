package com.ksumacro.bridge

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.Bundle
import android.widget.Toast

class PinShortcutActivity : Activity() {

    companion object {
        const val EXTRA_MACRO_ID = "macro_id"
        const val EXTRA_MACRO_NAME = "macro_name"
        const val EXTRA_ICON_GLYPH = "icon_glyph"
        const val EXTRA_ICON_COLOR = "icon_color"
        const val EXTRA_EXEC_MODE = "exec_mode"

        fun requestPin(
            context: Context,
            macroId: String,
            macroName: String,
            iconGlyph: String,
            iconColor: String,
            execMode: String
        ): Boolean {
            val sm = context.getSystemService(ShortcutManager::class.java)
            if (sm == null || !sm.isRequestPinShortcutSupported) {
                Toast.makeText(
                    context,
                    "Launcher tidak mendukung pinned shortcut. Gunakan Widget 1×1 KSU Macro sebagai alternatif.",
                    Toast.LENGTH_LONG
                ).show()
                return false
            }

            val runIntent = Intent(context, RunMacroActivity::class.java).apply {
                action = "com.ksumacro.bridge.ACTION_RUN_MACRO"
                putExtra(EXTRA_MACRO_ID, macroId)
                putExtra(EXTRA_MACRO_NAME, macroName)
                putExtra(EXTRA_ICON_GLYPH, iconGlyph)
                putExtra(EXTRA_ICON_COLOR, iconColor)
                putExtra(EXTRA_EXEC_MODE, execMode)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }

            val bmp = IconRenderer.renderAdaptiveBitmap(context, iconGlyph, iconColor)
            val shortcutId = "ksu_macro_$macroId"

            val info = ShortcutInfo.Builder(context, shortcutId)
                .setShortLabel(macroName.take(24).ifBlank { macroId })
                .setLongLabel(macroName.ifBlank { macroId })
                .setIcon(Icon.createWithAdaptiveBitmap(bmp))
                .setIntent(runIntent)
                .build()

            // If a pinned shortcut with this ID already exists, refresh its icon & label too
            try {
                if (sm.pinnedShortcuts.any { it.id == shortcutId }) {
                    sm.updateShortcuts(listOf(info))
                }
            } catch (_: Exception) {
            }

            val ok = sm.requestPinShortcut(info, null)
            if (ok) {
                Toast.makeText(
                    context,
                    "Shortcut \"$macroName\" dikirim ke Home Screen",
                    Toast.LENGTH_SHORT
                ).show()
            } else {
                Toast.makeText(
                    context,
                    "Gagal pin shortcut. Cek izin 'Home screen shortcuts' (HyperOS) di Pengaturan WebUI.",
                    Toast.LENGTH_LONG
                ).show()
            }
            return ok
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val macroId = intent.getStringExtra(EXTRA_MACRO_ID)?.trim().orEmpty()
        if (macroId.isBlank()) {
            Toast.makeText(this, "macro_id kosong", Toast.LENGTH_SHORT).show()
            finish()
            return
        }

        val macroName = intent.getStringExtra(EXTRA_MACRO_NAME)?.ifBlank { macroId } ?: macroId
        val iconGlyph = intent.getStringExtra(EXTRA_ICON_GLYPH)?.ifBlank { "bolt" } ?: "bolt"
        val iconColor = intent.getStringExtra(EXTRA_ICON_COLOR)?.ifBlank { "#3B6FD8" } ?: "#3B6FD8"
        val execMode = intent.getStringExtra(EXTRA_EXEC_MODE)?.ifBlank { "popup" } ?: "popup"

        requestPin(this, macroId, macroName, iconGlyph, iconColor, execMode)
        finish()
    }
}
