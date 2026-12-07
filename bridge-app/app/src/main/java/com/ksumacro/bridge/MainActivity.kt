package com.ksumacro.bridge

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.widget.Button
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {

    private lateinit var txtRootStatus: TextView
    private lateinit var txtRootHint: TextView
    private lateinit var btnRequestNotif: Button
    private lateinit var listContainer: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        txtRootStatus = findViewById(R.id.txtRootStatus)
        txtRootHint = findViewById(R.id.txtRootHint)
        btnRequestNotif = findViewById(R.id.btnRequestNotif)
        listContainer = findViewById(R.id.listContainer)

        findViewById<Button>(R.id.btnMainRefresh).setOnClickListener { refreshState() }
        btnRequestNotif.setOnClickListener {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 101)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        refreshState()
    }

    private fun refreshState() {
        val needsNotif = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        btnRequestNotif.visibility = if (needsNotif) View.VISIBLE else View.GONE

        txtRootStatus.text = "Memeriksa akses root & modul..."
        listContainer.removeAllViews()

        Thread {
            val hasRoot = RootExecutor.hasRootAccess()
            val modOk = if (hasRoot) RootExecutor.isModuleInstalled() else false
            val macros = if (hasRoot && modOk) RootExecutor.listMacros() else emptyList()

            runOnUiThread {
                when {
                    !hasRoot -> {
                        txtRootStatus.text = "Akses Root Belum Aktif"
                        txtRootStatus.setTextColor(0xFFFFB4AB.toInt())
                        txtRootHint.text =
                            "Buka KernelSU / KernelSU Next Manager -> tab Superuser -> aktifkan izin root untuk 'KSU Macro Bridge' agar shortcut dapat mengeksekusi macro."
                    }
                    !modOk -> {
                        txtRootStatus.text = "Modul KSU Macro Tidak Ditemukan"
                        txtRootStatus.setTextColor(0xFFF8BD6B.toInt())
                        txtRootHint.text =
                            "Pastikan modul ksu_macro terpasang & aktif di KernelSU Manager, lalu reboot perangkat."
                    }
                    else -> {
                        txtRootStatus.text = "Root & Modul Aktif (${macros.size} macro)"
                        txtRootStatus.setTextColor(0xFF88D8A8.toInt())
                        txtRootHint.text =
                            "Edit preset & urutan step melalui WebUI di KernelSU Manager -> Modules -> KSU Macro -> Open."
                    }
                }

                renderMacros(macros)
            }
        }.start()
    }

    private fun renderMacros(macros: List<MacroSummary>) {
        listContainer.removeAllViews()
        if (macros.isEmpty()) {
            val empty = TextView(this).apply {
                text = "Belum ada macro yang tersedia."
                setTextColor(0xFFC4C6D0.toInt())
                setPadding(8, 12, 8, 12)
            }
            listContainer.addView(empty)
            return
        }

        val inflater = LayoutInflater.from(this)
        for (m in macros) {
            val row = inflater.inflate(R.layout.item_macro_row, listContainer, false)
            val iconView = row.findViewById<ImageView>(R.id.rowIcon)
            iconView.setImageResource(IconRenderer.resolveDrawableRes(m.icon))
            iconView.background = IconRenderer.makeBadgeDrawable(m.color, 14f, resources.displayMetrics.density)
            row.findViewById<TextView>(R.id.rowName).text = m.name
            row.findViewById<TextView>(R.id.rowMeta).text =
                "${m.stepCount} step • ${if (m.execMode == "background") "Background" else "Pop-up"}"

            row.findViewById<ImageButton>(R.id.rowBtnRun).setOnClickListener {
                val runIntent = Intent(this, RunMacroActivity::class.java).apply {
                    putExtra(PinShortcutActivity.EXTRA_MACRO_ID, m.id)
                    putExtra(PinShortcutActivity.EXTRA_MACRO_NAME, m.name)
                    putExtra(PinShortcutActivity.EXTRA_ICON_GLYPH, m.icon)
                    putExtra(PinShortcutActivity.EXTRA_ICON_COLOR, m.color)
                    putExtra(PinShortcutActivity.EXTRA_EXEC_MODE, m.execMode)
                    putExtra("source", "bridge")
                }
                startActivity(runIntent)
            }

            row.findViewById<ImageButton>(R.id.rowBtnPin).setOnClickListener {
                PinShortcutActivity.requestPin(this, m.id, m.name, m.icon, m.color, m.execMode)
            }

            listContainer.addView(row)
        }
    }
}
