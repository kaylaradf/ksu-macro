package com.ksumacro.bridge

import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.atomic.AtomicReference

data class MacroSummary(
    val id: String,
    val name: String,
    val execMode: String,
    val icon: String,
    val color: String,
    val stepCount: Int,
    val runOnBoot: Boolean,
    val lastStatus: String
)

data class ExecResult(
    val exitCode: Int,
    val stdout: String,
    val stderr: String
)

object RootExecutor {
    const val KSUMACRO_BIN = "/data/adb/modules/ksu_macro/bin/ksumacro"

    private fun shellQuote(arg: String): String =
        "'" + arg.replace("'", "'\\''") + "'"

    fun hasRootAccess(): Boolean {
        val res = exec("id -u")
        return res.exitCode == 0 && res.stdout.trim() == "0"
    }

    fun isModuleInstalled(): Boolean {
        val res = exec("[ -x '$KSUMACRO_BIN' ] && echo ok")
        return res.exitCode == 0 && res.stdout.trim() == "ok"
    }

    fun exec(command: String): ExecResult {
        return try {
            val proc = ProcessBuilder("su", "-c", command).start()
            val outBuf = StringBuilder()
            val errBuf = StringBuilder()
            val tOut = Thread {
                BufferedReader(InputStreamReader(proc.inputStream)).use { br ->
                    var line: String?
                    while (br.readLine().also { line = it } != null) {
                        outBuf.append(line).append('\n')
                    }
                }
            }
            val tErr = Thread {
                BufferedReader(InputStreamReader(proc.errorStream)).use { br ->
                    var line: String?
                    while (br.readLine().also { line = it } != null) {
                        errBuf.append(line).append('\n')
                    }
                }
            }
            tOut.start()
            tErr.start()
            val code = proc.waitFor()
            tOut.join(2000)
            tErr.join(2000)
            ExecResult(code, outBuf.toString(), errBuf.toString())
        } catch (e: Exception) {
            ExecResult(1, "", e.message ?: "Failed executing su")
        }
    }

    fun getMacroMeta(macroId: String): Map<String, String> {
        val res = exec("$KSUMACRO_BIN get-meta ${shellQuote(macroId)}")
        if (res.exitCode != 0) return emptyMap()
        val map = mutableMapOf<String, String>()
        res.stdout.lines().forEach { line ->
            val idx = line.indexOf('=')
            if (idx > 0) {
                map[line.substring(0, idx).trim()] = line.substring(idx + 1).trim()
            }
        }
        return map
    }

    fun listMacros(): List<MacroSummary> {
        val res = exec("$KSUMACRO_BIN list")
        if (res.exitCode != 0 || res.stdout.isBlank()) return emptyList()
        return res.stdout.trim().lines().mapNotNull { line ->
            val cols = line.split('\t')
            if (cols.isEmpty() || cols[0].isBlank()) return@mapNotNull null
            MacroSummary(
                id = cols[0],
                name = cols.getOrNull(1)?.ifBlank { cols[0] } ?: cols[0],
                execMode = cols.getOrNull(2)?.ifBlank { "popup" } ?: "popup",
                icon = cols.getOrNull(3)?.ifBlank { "bolt" } ?: "bolt",
                color = cols.getOrNull(4)?.ifBlank { "#3B6FD8" } ?: "#3B6FD8",
                stepCount = cols.getOrNull(5)?.toIntOrNull() ?: 0,
                runOnBoot = cols.getOrNull(6) == "1",
                lastStatus = cols.getOrNull(7) ?: "never"
            )
        }.sortedBy { it.name.lowercase() }
    }

    fun readLog(filename: String): ExecResult {
        return exec("$KSUMACRO_BIN logs read ${shellQuote(filename)}")
    }

    fun runMacroStreaming(
        macroId: String,
        source: String,
        processHolder: AtomicReference<Process?>,
        onLine: (String) -> Unit
    ): Int {
        val cmd = "$KSUMACRO_BIN run ${shellQuote(macroId)} --stream --source ${shellQuote(source)}"
        return try {
            val pb = ProcessBuilder("su", "-c", cmd)
            pb.redirectErrorStream(true)
            val proc = pb.start()
            processHolder.set(proc)
            BufferedReader(InputStreamReader(proc.inputStream)).use { br ->
                var line: String?
                while (br.readLine().also { line = it } != null) {
                    onLine(line!!)
                }
            }
            val code = proc.waitFor()
            processHolder.set(null)
            code
        } catch (e: Exception) {
            processHolder.set(null)
            onLine("ERROR: ${e.message ?: "Tidak dapat menjalankan su. Pastikan Superuser aktif untuk KSU Macro Bridge di KernelSU Manager."}")
            1
        }
    }
}
