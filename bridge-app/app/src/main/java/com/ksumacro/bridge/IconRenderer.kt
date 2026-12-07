package com.ksumacro.bridge

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.GradientDrawable

object IconRenderer {

    private val ICON_MAP = mapOf(
        "bolt" to R.drawable.ic_m_bolt,
        "rocket" to R.drawable.ic_m_rocket,
        "terminal" to R.drawable.ic_m_terminal,
        "wrench" to R.drawable.ic_m_wrench,
        "package" to R.drawable.ic_m_package,
        "refresh" to R.drawable.ic_m_refresh,
        "broom" to R.drawable.ic_m_broom,
        "shield" to R.drawable.ic_m_shield,
        "gamepad" to R.drawable.ic_m_gamepad,
        "smartphone" to R.drawable.ic_m_smartphone,
        "flame" to R.drawable.ic_m_flame,
        "sliders" to R.drawable.ic_m_sliders,
        "lock" to R.drawable.ic_m_lock,
        "globe" to R.drawable.ic_m_globe,
        "snowflake" to R.drawable.ic_m_snowflake,
        "cpu" to R.drawable.ic_m_cpu,
        "layers" to R.drawable.ic_m_layers,
        "wifi" to R.drawable.ic_m_wifi,
        "database" to R.drawable.ic_m_database,
        "clock" to R.drawable.ic_m_clock,
        // Legacy emoji fallbacks
        "⚡" to R.drawable.ic_m_bolt,
        "🚀" to R.drawable.ic_m_rocket,
        "🛠️" to R.drawable.ic_m_wrench,
        "📦" to R.drawable.ic_m_package,
        "🔄" to R.drawable.ic_m_refresh,
        "🧹" to R.drawable.ic_m_broom,
        "🔐" to R.drawable.ic_m_lock,
        "🎮" to R.drawable.ic_m_gamepad,
        "📱" to R.drawable.ic_m_smartphone,
        "🔥" to R.drawable.ic_m_flame,
        "⚙️" to R.drawable.ic_m_sliders,
        "🛡️" to R.drawable.ic_m_shield,
        "🌐" to R.drawable.ic_m_globe,
        "❄️" to R.drawable.ic_m_snowflake,
        "💾" to R.drawable.ic_m_database
    )

    fun resolveDrawableRes(iconKey: String?): Int {
        val k = iconKey?.trim().orEmpty()
        return ICON_MAP[k] ?: R.drawable.ic_m_bolt
    }

    fun parseColorSafe(hex: String?, fallback: Int = 0xFF3B6FD8.toInt()): Int {
        if (hex.isNullOrBlank()) return fallback
        return try {
            Color.parseColor(hex.trim())
        } catch (_: Exception) {
            fallback
        }
    }

    /**
     * Generates a 192x192 clean Material You adaptive icon bitmap with flat tonal color + vector icon.
     */
    fun renderAdaptiveBitmap(context: Context, iconKey: String?, colorHex: String?): Bitmap {
        val size = 192
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val baseColor = parseColorSafe(colorHex)

        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = baseColor }
        canvas.drawRect(0f, 0f, size.toFloat(), size.toFloat(), bgPaint)

        // Subtle Monet tonal inner circle inside adaptive safe zone
        val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(30, 255, 255, 255)
            style = Paint.Style.FILL
        }
        canvas.drawCircle(size / 2f, size / 2f, size * 0.27f, ringPaint)

        drawVectorCentered(context, canvas, iconKey, size, (size * 0.34f).toInt())
        return bmp
    }

    /**
     * Generates a clean rounded squircle bitmap for 1x1 Home Screen widgets.
     */
    fun renderSquircleBitmap(context: Context, iconKey: String?, colorHex: String?): Bitmap {
        val size = 160
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val baseColor = parseColorSafe(colorHex)

        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = baseColor }
        val rect = RectF(6f, 6f, size - 6f, size - 6f)
        canvas.drawRoundRect(rect, 40f, 40f, bgPaint)

        drawVectorCentered(context, canvas, iconKey, size, (size * 0.44f).toInt())
        return bmp
    }

    fun makeBadgeDrawable(colorHex: String?, radiusDp: Float = 14f, density: Float = 3f): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = radiusDp * density
            setColor(parseColorSafe(colorHex))
        }
    }

    private fun drawVectorCentered(context: Context, canvas: Canvas, iconKey: String?, canvasSize: Int, iconSize: Int) {
        val drawable = context.getDrawable(resolveDrawableRes(iconKey))?.mutate() ?: return
        drawable.setTint(Color.WHITE)
        val left = (canvasSize - iconSize) / 2
        val top = (canvasSize - iconSize) / 2
        drawable.setBounds(left, top, left + iconSize, top + iconSize)
        drawable.draw(canvas)
    }
}
