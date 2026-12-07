package com.ksumacro.bridge

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.widget.Button
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView

class WidgetConfigActivity : Activity() {

    private var appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setResult(RESULT_CANCELED)

        appWidgetId = intent?.extras?.getInt(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID
        ) ?: AppWidgetManager.INVALID_APPWIDGET_ID

        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish()
            return
        }

        setContentView(R.layout.activity_main)
        findViewById<TextView>(R.id.txtRootStatus).text = "Pilih Macro untuk Widget 1x1"
        findViewById<TextView>(R.id.txtRootHint).text = "Ketuk salah satu macro di bawah untuk dijadikan widget di Home Screen."
        findViewById<Button>(R.id.btnMainRefresh).setOnClickListener { loadList() }

        loadList()
    }

    private fun loadList() {
        val container = findViewById<LinearLayout>(R.id.listContainer)
        container.removeAllViews()

        Thread {
            val macros = RootExecutor.listMacros()
            runOnUiThread {
                if (macros.isEmpty()) {
                    val empty = TextView(this).apply {
                        text = "Tidak ada macro ditemukan (pastikan akses Superuser untuk KSU Macro Bridge aktif di KernelSU Manager)."
                        setTextColor(0xFFC4C6D0.toInt())
                        setPadding(8, 16, 8, 16)
                    }
                    container.addView(empty)
                    return@runOnUiThread
                }

                val inflater = LayoutInflater.from(this)
                for (m in macros) {
                    val row = inflater.inflate(R.layout.item_macro_row, container, false)
                    val iconView = row.findViewById<ImageView>(R.id.rowIcon)
                    iconView.setImageResource(IconRenderer.resolveDrawableRes(m.icon))
                    iconView.background = IconRenderer.makeBadgeDrawable(m.color, 14f, resources.displayMetrics.density)
                    row.findViewById<TextView>(R.id.rowName).text = m.name
                    row.findViewById<TextView>(R.id.rowMeta).text =
                        "${m.stepCount} step • ${if (m.execMode == "background") "Background" else "Pop-up"}"

                    row.findViewById<ImageButton>(R.id.rowBtnRun).visibility = View.GONE
                    val btnPick = row.findViewById<ImageButton>(R.id.rowBtnPin)
                    val pick = {
                        MacroWidgetProvider.saveWidget(this, appWidgetId, m.id, m.name, m.icon, m.color, m.execMode)
                        val mgr = AppWidgetManager.getInstance(this)
                        MacroWidgetProvider.updateWidget(this, mgr, appWidgetId)
                        val res = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
                        setResult(RESULT_OK, res)
                        finish()
                    }
                    btnPick.setOnClickListener { pick() }
                    row.setOnClickListener { pick() }
                    container.addView(row)
                }
            }
        }.start()
    }
}
