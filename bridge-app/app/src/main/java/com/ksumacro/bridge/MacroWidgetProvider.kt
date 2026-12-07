package com.ksumacro.bridge

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

class MacroWidgetProvider : AppWidgetProvider() {

    companion object {
        private const val PREFS = "ksu_macro_widgets"

        fun saveWidget(
            context: Context,
            widgetId: Int,
            macroId: String,
            macroName: String,
            icon: String,
            color: String,
            execMode: String
        ) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("id_$widgetId", macroId)
                .putString("name_$widgetId", macroName)
                .putString("icon_$widgetId", icon)
                .putString("color_$widgetId", color)
                .putString("mode_$widgetId", execMode)
                .apply()
        }

        fun updateWidget(context: Context, manager: AppWidgetManager, widgetId: Int) {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val macroId = prefs.getString("id_$widgetId", null) ?: return
            val name = prefs.getString("name_$widgetId", macroId) ?: macroId
            val icon = prefs.getString("icon_$widgetId", "bolt") ?: "bolt"
            val color = prefs.getString("color_$widgetId", "#3B6FD8") ?: "#3B6FD8"
            val mode = prefs.getString("mode_$widgetId", "popup") ?: "popup"

            val views = RemoteViews(context.packageName, R.layout.widget_macro)
            views.setImageViewBitmap(R.id.widgetIcon, IconRenderer.renderSquircleBitmap(context, icon, color))
            views.setTextViewText(R.id.widgetLabel, name)

            val runIntent = Intent(context, RunMacroActivity::class.java).apply {
                action = "com.ksumacro.bridge.ACTION_RUN_MACRO"
                putExtra(PinShortcutActivity.EXTRA_MACRO_ID, macroId)
                putExtra(PinShortcutActivity.EXTRA_MACRO_NAME, name)
                putExtra(PinShortcutActivity.EXTRA_ICON_GLYPH, icon)
                putExtra(PinShortcutActivity.EXTRA_ICON_COLOR, color)
                putExtra(PinShortcutActivity.EXTRA_EXEC_MODE, mode)
                putExtra("source", "widget")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }

            val pi = PendingIntent.getActivity(
                context,
                widgetId,
                runIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widgetRoot, pi)
            manager.updateAppWidget(widgetId, views)
        }
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        for (id in appWidgetIds) {
            updateWidget(context, appWidgetManager, id)
        }
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        val ed = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
        for (id in appWidgetIds) {
            ed.remove("id_$id")
                .remove("name_$id")
                .remove("icon_$id")
                .remove("color_$id")
                .remove("mode_$id")
        }
        ed.apply()
    }
}
