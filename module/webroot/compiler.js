(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KsuCompiler = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function sanitizeId(raw) {
    const cleaned = String(raw || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48);
    return cleaned || 'macro_' + Date.now().toString(36);
  }

  function shellQuote(str) {
    return "'" + String(str == null ? '' : str).replace(/'/g, "'\\''") + "'";
  }

  function sanitizeMetaVal(str) {
    return String(str == null ? '' : str).replace(/[\r\n\t]/g, ' ').trim();
  }

  function renderStepCommand(step) {
    const p = step.params || {};
    switch (step.type) {
      case 'shell':
        return String(p.command || '').trim() || ': # empty shell step';

      case 'force_stop': {
        const pkg = String(p.package || '').trim();
        if (!pkg) return 'echo "Missing package name" >&2; exit 1';
        return 'am force-stop ' + shellQuote(pkg);
      }

      case 'clear_data': {
        const pkg = String(p.package || '').trim();
        if (!pkg) return 'echo "Missing package name" >&2; exit 1';
        return 'pm clear ' + shellQuote(pkg);
      }

      case 'uninstall_app': {
        const pkg = String(p.package || '').trim();
        if (!pkg) return 'echo "Missing package name" >&2; exit 1';
        const flag = p.keep_data ? '-k ' : '';
        return 'pm uninstall ' + flag + shellQuote(pkg);
      }

      case 'install_apk': {
        const apkPath = String(p.apk_path || '').trim();
        if (!apkPath) return 'echo "Missing APK path" >&2; exit 1';
        const flags = [];
        if (p.replace !== false) flags.push('-r');
        if (p.grant_permissions) flags.push('-g');
        if (p.allow_downgrade) flags.push('-d');
        const flagStr = flags.length ? flags.join(' ') + ' ' : '';
        const postDelay = p.post_delay === undefined ? 2 : Number(p.post_delay) || 0;
        const lines = [
          '_src=' + shellQuote(apkPath),
          'if [ ! -f "$_src" ]; then echo "APK not found: $_src" >&2; exit 1; fi',
          '_tmp="/data/local/tmp/ksum_install_$$.apk"',
          'cp "$_src" "$_tmp" || exit 1',
          'chmod 644 "$_tmp" 2>/dev/null || true',
          'pm install ' + flagStr + '"$_tmp"',
          '_inst_rc=$?',
          'rm -f "$_tmp"',
        ];
        if (postDelay > 0) {
          lines.push('if [ "$_inst_rc" -eq 0 ]; then sleep ' + postDelay + '; fi');
        }
        lines.push('exit "$_inst_rc"');
        return lines.join('\n');
      }

      case 'grant_perms': {
        const pkg = String(p.package || '').trim();
        if (!pkg) return 'echo "Missing package name" >&2; exit 1';
        if (p.grant_all !== false) {
          return [
            '_pkg=' + shellQuote(pkg),
            '_granted=0',
            '_perms=$(dumpsys package "$_pkg" 2>/dev/null | awk \'',
            '  /requested permissions:/ { in_req=1; next }',
            '  /install permissions:|runtime permissions:|User [0-9]+:|Package \\[/ { if (in_req) in_req=0 }',
            '  in_req { sub(/:.*/, ""); gsub(/^[[:space:]]+|[[:space:]]+$/, ""); if ($0 ~ /\\.permission\\./) print }',
            '\' | sort -u)',
            '_perms=$(printf "%s\\ncom.android.permission.GET_INSTALLED_APPS\\n" "$_perms" | sort -u)',
            'for _perm in $_perms; do',
            '  [ -n "$_perm" ] || continue',
            '  if pm grant --user 0 "$_pkg" "$_perm" 2>/dev/null; then',
            '    echo "  + $_perm"',
            '    _granted=$((_granted + 1))',
            '  fi',
            'done',
            'echo "Granted $_granted runtime permissions for $_pkg"',
            'exit 0',
          ].join('\n');
        }
        const perms = Array.isArray(p.permissions)
          ? p.permissions.map((x) => String(x).trim()).filter(Boolean)
          : String(p.permissions || '')
              .split(/[,\s]+/)
              .map((x) => x.trim())
              .filter(Boolean);
        if (!perms.length) return 'echo "No permissions specified" >&2; exit 1';
        const lines = ['_pkg=' + shellQuote(pkg), '_ok=0', '_fail=0'];
        for (const perm of perms) {
          lines.push(
            'if pm grant --user 0 "$_pkg" ' + shellQuote(perm) + ' 2>&1; then',
            '  echo "  + ' + perm + '"',
            '  _ok=$((_ok + 1))',
            'else',
            '  _fail=$((_fail + 1))',
            'fi'
          );
        }
        lines.push('if [ "$_ok" -eq 0 ] && [ "$_fail" -gt 0 ]; then exit 1; fi');
        lines.push('exit 0');
        return lines.join('\n');
      }

      case 'appops': {
        const pkg = String(p.package || '').trim();
        if (!pkg) return 'echo "Missing package name" >&2; exit 1';
        const mode = ['allow', 'ignore', 'deny', 'default'].includes(p.mode) ? p.mode : 'allow';
        const scope = ['auto', 'uid', 'package', 'both'].includes(p.scope) ? p.scope : 'auto';
        const UID_SCOPED_OPS = new Set([
          'REQUEST_INSTALL_PACKAGES',
          'SYSTEM_ALERT_WINDOW',
          'MANAGE_EXTERNAL_STORAGE',
          'ACCESS_RESTRICTED_SETTINGS',
          'WRITE_SETTINGS',
          'GET_USAGE_STATS',
          'RUN_IN_BACKGROUND',
          'RUN_ANY_IN_BACKGROUND',
          'START_FOREGROUND',
          'SCHEDULE_EXACT_ALARM',
          'USE_EXACT_ALARM',
          'POST_NOTIFICATION',
        ]);
        const ops = Array.isArray(p.ops)
          ? p.ops.map((x) => String(x).trim()).filter(Boolean)
          : String(p.ops || '')
              .split(/[,\s]+/)
              .map((x) => x.trim())
              .filter(Boolean);
        if (!ops.length) return 'echo "No appops specified" >&2; exit 1';

        const lines = ['_pkg=' + shellQuote(pkg), '_ok=0', '_fail=0'];
        for (const op of ops) {
          const opQ = shellQuote(op);
          const modeQ = shellQuote(mode);
          const useUid = scope === 'uid' || scope === 'both' || (scope === 'auto' && UID_SCOPED_OPS.has(op));
          const usePkg = scope === 'package' || scope === 'both' || (scope === 'auto' && !UID_SCOPED_OPS.has(op));

          if (useUid && usePkg) {
            lines.push(
              'echo "appops set --uid & --user 0 $_pkg ' + op + ' ' + mode + '"',
              '_step_ok=0',
              '(appops set --user 0 --uid "$_pkg" ' + opQ + ' ' + modeQ + ' 2>/dev/null || appops set --uid "$_pkg" ' + opQ + ' ' + modeQ + ' 2>&1) && _step_ok=1',
              'appops set --user 0 "$_pkg" ' + opQ + ' ' + modeQ + ' 2>&1 && _step_ok=1',
              'if [ "$_step_ok" -eq 1 ]; then _ok=$((_ok + 1)); else _fail=$((_fail + 1)); echo "  (op ' + op + ' unsupported or failed)"; fi'
            );
          } else if (useUid) {
            lines.push(
              'echo "appops set --uid $_pkg ' + op + ' ' + mode + '"',
              'if appops set --user 0 --uid "$_pkg" ' + opQ + ' ' + modeQ + ' 2>/dev/null || appops set --uid "$_pkg" ' + opQ + ' ' + modeQ + ' 2>&1; then',
              '  _ok=$((_ok + 1))',
              '  _st=$(appops get --user 0 "$_pkg" ' + opQ + ' 2>/dev/null | tr "\\n" " ")',
              '  [ -n "$_st" ] && echo "  -> $_st"',
              'else',
              '  _fail=$((_fail + 1))',
              '  echo "  (op ' + op + ' unsupported or failed)"',
              'fi'
            );
          } else {
            lines.push(
              'echo "appops set --user 0 $_pkg ' + op + ' ' + mode + '"',
              'if appops set --user 0 "$_pkg" ' + opQ + ' ' + modeQ + ' 2>&1; then',
              '  _ok=$((_ok + 1))',
              '  _st=$(appops get --user 0 "$_pkg" ' + opQ + ' 2>/dev/null | tr "\\n" " ")',
              '  [ -n "$_st" ] && echo "  -> $_st"',
              'else',
              '  _fail=$((_fail + 1))',
              '  echo "  (op ' + op + ' unsupported or failed)"',
              'fi'
            );
          }

          if (mode === 'allow' && (op === '10022' || op === 'GET_INSTALLED_APPS')) {
            lines.push(
              'pm grant --user 0 "$_pkg" com.android.permission.GET_INSTALLED_APPS 2>/dev/null && echo "  + pm grant com.android.permission.GET_INSTALLED_APPS" || true'
            );
          }
        }
        lines.push('appops write-settings 2>/dev/null || true');
        lines.push('if [ "$_ok" -eq 0 ] && [ "$_fail" -gt 0 ]; then exit 1; fi');
        lines.push('exit 0');
        return lines.join('\n');
      }

      case 'launch_app': {
        const pkg = String(p.package || '').trim();
        if (!pkg) return 'echo "Missing package name" >&2; exit 1';
        return 'monkey -p ' + shellQuote(pkg) + ' -c android.intent.category.LAUNCHER 1';
      }

      case 'toggle_app': {
        const pkg = String(p.package || '').trim();
        if (!pkg) return 'echo "Missing package name" >&2; exit 1';
        if (p.state === 'enable') {
          return 'pm enable ' + shellQuote(pkg);
        }
        return 'pm disable-user --user 0 ' + shellQuote(pkg);
      }

      case 'delay': {
        const sec = Number(p.seconds);
        const safeSec = Number.isFinite(sec) && sec > 0 ? sec : 1;
        return 'sleep ' + safeSec;
      }

      default:
        return 'echo "Unknown step type: ' + String(step.type) + '" >&2; exit 1';
    }
  }

  function stepSummary(step) {
    const p = step.params || {};
    switch (step.type) {
      case 'shell': {
        const first = String(p.command || '').trim().split('\n')[0] || '(kosong)';
        return first.length > 54 ? first.slice(0, 54) + '…' : first;
      }
      case 'force_stop':
      case 'clear_data':
      case 'launch_app':
        return p.package || '(belum pilih paket)';
      case 'uninstall_app':
        return (p.package || '(belum pilih paket)') + (p.keep_data ? ' (keep data)' : '');
      case 'install_apk':
        return p.apk_path || '(belum isi path APK)';
      case 'grant_perms': {
        const perms = Array.isArray(p.permissions) ? p.permissions : [];
        return (p.package || '?') + ' → ' + (p.grant_all !== false ? 'Semua runtime perms' : perms.length + ' perms');
      }
      case 'appops': {
        const ops = Array.isArray(p.ops) ? p.ops : [];
        return (p.package || '?') + ' → ' + (p.mode || 'allow') + ' (' + ops.length + ' ops, ' + (p.scope || 'auto') + ')';
      }
      case 'toggle_app':
        return (p.state === 'enable' ? 'Enable ' : 'Disable ') + (p.package || '?');
      case 'delay':
        return 'Tunggu ' + (p.seconds || 1) + ' detik';
      default:
        return step.type;
    }
  }

  function compileMacroMeta(macro) {
    const enabledSteps = (macro.steps || []).filter((s) => s.enabled !== false);
    const lines = [
      'ID=' + sanitizeId(macro.id || macro.name),
      'NAME=' + sanitizeMetaVal(macro.name || macro.id || 'Untitled'),
      'EXEC_MODE=' + (macro.exec_mode === 'background' ? 'background' : 'popup'),
      'ICON=' + sanitizeMetaVal(macro.icon || 'bolt'),
      'COLOR=' + sanitizeMetaVal(macro.color || '#3B6FD8'),
      'STEP_COUNT=' + enabledSteps.length,
      'RUN_ON_BOOT=' + (macro.run_on_boot ? '1' : '0'),
    ];
    return lines.join('\n') + '\n';
  }

  function compileMacroScript(macro) {
    const enabledSteps = (macro.steps || []).filter((s) => s.enabled !== false);
    const total = enabledSteps.length;
    const stopOnError = macro.stop_on_error !== false;
    const id = sanitizeId(macro.id || macro.name);
    const name = sanitizeMetaVal(macro.name || id);

    const out = [];
    out.push('#!/system/bin/sh');
    out.push('# Auto-generated by KSU Macro WebUI — DO NOT EDIT MANUALLY unless testing');
    out.push('# Macro: ' + name + ' (' + id + ')');
    out.push('');
    out.push('STREAM="${KSU_MACRO_STREAM:-0}"');
    out.push('LOG_FILE="${KSU_MACRO_LOG_FILE:-/dev/null}"');
    out.push('TOTAL_STEPS=' + total);
    out.push('OVERALL_RC=0');
    out.push('');
    out.push('_now_ms() {');
    out.push('    _t=$(date +%s%3N 2>/dev/null || echo "")');
    out.push('    case "$_t" in');
    out.push('        *[!0-9]*|"") echo "$(date +%s)000" ;;');
    out.push('        *) echo "$_t" ;;');
    out.push('    esac');
    out.push('}');
    out.push('');
    out.push('_tmp_dir="/data/local/tmp"');
    out.push('[ -w "$_tmp_dir" ] || _tmp_dir="${TMPDIR:-/tmp}"');
    out.push('');
    out.push('_run_step() {');
    out.push('    _idx="$1"');
    out.push('    _label="$2"');
    out.push('    _cont="$3"');
    out.push('    _timeout="$4"');
    out.push('    _cmd="$5"');
    out.push('');
    out.push('    if [ "$STREAM" = "1" ]; then');
    out.push('        printf "@@STEP %s %s %s\\n" "$_idx" "$TOTAL_STEPS" "$_label"');
    out.push('    fi');
    out.push('    printf "\\n[%s/%s] %s\\n" "$_idx" "$TOTAL_STEPS" "$_label" >> "$LOG_FILE"');
    out.push('');
    out.push('    _s_start=$(_now_ms)');
    out.push('    _rc_file="$_tmp_dir/.ksum_rc_${$}_${_idx}"');
    out.push('    rm -f "$_rc_file"');
    out.push('');
    out.push('    (');
    out.push('        if [ "$_timeout" -gt 0 ] 2>/dev/null && command -v timeout >/dev/null 2>&1; then');
    out.push('            timeout "$_timeout" sh -c "$_cmd"');
    out.push('        else');
    out.push('            sh -c "$_cmd"');
    out.push('        fi');
    out.push('        echo "$?" > "$_rc_file"');
    out.push('    ) 2>&1 | while IFS= read -r _line; do');
    out.push('        printf "%s\\n" "$_line" >> "$LOG_FILE"');
    out.push('        printf "%s\\n" "$_line"');
    out.push('    done');
    out.push('');
    out.push('    _rc=$(cat "$_rc_file" 2>/dev/null || echo 1)');
    out.push('    rm -f "$_rc_file"');
    out.push('    _s_end=$(_now_ms)');
    out.push('    _s_dur=$((_s_end - _s_start))');
    out.push('    [ "$_s_dur" -lt 0 ] && _s_dur=0');
    out.push('');
    out.push('    printf "  => exit=%s (%sms)\\n" "$_rc" "$_s_dur" >> "$LOG_FILE"');
    out.push('    if [ "$STREAM" = "1" ]; then');
    out.push('        printf "@@STEP_END %s %s %s %s\\n" "$_idx" "$TOTAL_STEPS" "$_rc" "$_s_dur"');
    out.push('    fi');
    out.push('');
    out.push('    if [ "$_rc" -ne 0 ]; then');
    out.push('        if [ "$_cont" = "1" ]; then');
    out.push('            printf "Warning: step %s exited %s (continue_on_error=1)\\n" "$_idx" "$_rc" >> "$LOG_FILE"');
    out.push('            return 0');
    out.push('        fi');
    out.push('        OVERALL_RC="$_rc"');
    out.push('        return "$_rc"');
    out.push('    fi');
    out.push('    return 0');
    out.push('}');
    out.push('');
    out.push('if [ "$STREAM" = "1" ]; then');
    out.push('    printf "@@START %s %s %s\\n" ' + shellQuote(id) + ' ' + shellQuote(total) + ' ' + shellQuote(name));
    out.push('fi');
    out.push('');

    if (total === 0) {
      out.push('echo "No enabled steps to run." | tee -a "$LOG_FILE"');
    } else {
      enabledSteps.forEach((step, i) => {
        const idx = i + 1;
        const label = sanitizeMetaVal(step.label || stepSummary(step) || 'Step ' + idx);
        const cont = step.continue_on_error || !stopOnError ? '1' : '0';
        const timeout = Number(step.params && step.params.timeout) || 0;
        const cmd = renderStepCommand(step);

        out.push('# Step ' + idx + ': ' + label);
        out.push(
          '_run_step ' +
            idx +
            ' ' +
            shellQuote(label) +
            ' ' +
            cont +
            ' ' +
            timeout +
            ' ' +
            shellQuote(cmd) +
            (cont === '0' ? ' || exit "$OVERALL_RC"' : '')
        );
        out.push('');
      });
    }

    out.push('exit "$OVERALL_RC"');
    return out.join('\n') + '\n';
  }

  /**
   * Parse a MacroDroid .macro export JSON and convert its actions to KSU Macro steps.
   */
  function importMacroDroid(jsonText) {
    const data = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
    const m = data && data.macro ? data.macro : data;
    if (!m || !Array.isArray(m.m_actionList)) {
      throw new Error('File bukan format .macro MacroDroid yang valid (m_actionList tidak ditemukan).');
    }

    const name = String(m.m_name || 'Imported Macro').trim();
    const id = sanitizeId(name);
    const steps = [];
    let stepSeq = 1;

    const pushStep = (type, label, params, extra) => {
      steps.push(
        Object.assign(
          {
            id: 's' + stepSeq++,
            type,
            label,
            enabled: true,
            continue_on_error: false,
            params,
          },
          extra || {}
        )
      );
    };

    const seenForceStop = new Set();

    for (const action of m.m_actionList) {
      if (action.m_isDisabled) continue;
      const cls = String(action.m_classType || '');

      if (cls === 'KillBackgroundAppAction' || cls === 'CloseApplicationAction') {
        const pkg =
          action.killByPackageName ||
          (Array.isArray(action.m_packageNameList) && action.m_packageNameList[0]) ||
          '';
        if (pkg && !seenForceStop.has(pkg)) {
          seenForceStop.add(pkg);
          pushStep('force_stop', 'Force Stop ' + pkg, { package: pkg }, { continue_on_error: true });
        }
        continue;
      }

      if (cls === 'ClearAppDataAction') {
        const pkg =
          action.clearByPackageName ||
          (Array.isArray(action.m_packageNameList) && action.m_packageNameList[0]) ||
          '';
        if (pkg) {
          pushStep('clear_data', 'Clear Data ' + pkg, { package: pkg }, { continue_on_error: true });
        }
        continue;
      }

      if (cls === 'PauseAction') {
        const secs =
          (Number(action.m_delayInSeconds) || 0) +
          (Number(action.m_delayInMilliSeconds) || 0) / 1000;
        pushStep('delay', 'Wait ' + (secs || 1) + 's', { seconds: secs || 1 });
        continue;
      }

      if (cls === 'LaunchActivityAction') {
        const pkg = action.m_packageToLaunch || '';
        if (pkg) {
          pushStep('launch_app', 'Launch ' + pkg, { package: pkg });
        }
        continue;
      }

      if (cls === 'ShellScriptAction') {
        const rawScript = String(action.m_script || '').trim();
        if (!rawScript) continue;

        // Pattern 1: Simple pm uninstall <pkg>
        const uninstMatch = rawScript.match(/^pm\s+uninstall\s+(-k\s+)?([a-zA-Z0-9._-]+)\s*$/);
        if (uninstMatch) {
          pushStep(
            'uninstall_app',
            'Uninstall ' + uninstMatch[2],
            { package: uninstMatch[2], keep_data: Boolean(uninstMatch[1]) },
            { continue_on_error: true }
          );
          continue;
        }

        // Pattern 2: cp "<path>.apk" /data/local/tmp/... + pm install ...
        const cpApkMatch = rawScript.match(/cp\s+["']?([^\s"']+\.apk)["']?\s+\/data\/local\/tmp\//);
        if (cpApkMatch && /pm\s+install\b/.test(rawScript)) {
          pushStep('install_apk', 'Install ' + cpApkMatch[1].split('/').pop(), {
            apk_path: cpApkMatch[1],
            replace: true,
            grant_permissions: /\s-g\b/.test(rawScript),
            allow_downgrade: /\s-d\b/.test(rawScript),
          });
          continue;
        }

        // Pattern 3: Single or multi-line appops set (including nested su -c PKG='...' HyperOS block)
        const appopsParsed = tryParseAppopsBlock(rawScript);
        if (appopsParsed) {
          pushStep('appops', 'AppOps ' + appopsParsed.package + ' (' + appopsParsed.ops.length + ')', appopsParsed);
          continue;
        }

        // Fallback: keep as raw Shell Command
        const firstLine = rawScript.split('\n').find((l) => l.trim() && !l.trim().startsWith('#')) || 'Shell Script';
        pushStep('shell', firstLine.slice(0, 40), {
          command: rawScript,
          timeout: Number(action.timeoutSeconds) || 0,
        });
      }
    }

    return {
      id,
      name,
      description: String(m.m_description || '').trim() || 'Imported from MacroDroid (' + name + ')',
      icon: 'rocket',
      color: '#3B6FD8',
      exec_mode: 'popup',
      stop_on_error: true,
      run_on_boot: false,
      steps,
    };
  }

  function tryParseAppopsBlock(script) {
    // Unwrap optional outer `su -c "..."` wrapper
    let body = script.trim();
    const suMatch = body.match(/^su\s+-c\s+"([\s\S]*)"\s*$/);
    if (suMatch) {
      body = suMatch[1].replace(/\\\$/g, '$');
    }

    const lines = body
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));

    let pkgVar = '';
    let targetPkg = '';
    let targetMode = '';
    const ops = [];

    for (const line of lines) {
      const varMatch = line.match(/^([A-Z_][A-Z0-9_]*)=['"]?([a-zA-Z0-9._-]+)['"]?$/);
      if (varMatch) {
        pkgVar = '$' + varMatch[1];
        targetPkg = varMatch[2];
        continue;
      }
      const opMatch = line.match(/^appops\s+set\s+([^\s]+)\s+([^\s]+)\s+(allow|ignore|deny|default)(?:\s+2>\/dev\/null)?$/);
      if (!opMatch) return null;

      let pkg = opMatch[1].replace(/^['"]|['"]$/g, '');
      if (pkg === pkgVar && targetPkg) pkg = targetPkg;
      if (!targetPkg) targetPkg = pkg;
      if (pkg !== targetPkg) return null;

      const mode = opMatch[3];
      if (!targetMode) targetMode = mode;
      if (mode !== targetMode) return null;

      ops.push(opMatch[2]);
    }

    if (!targetPkg || !ops.length) return null;
    return {
      package: targetPkg,
      mode: targetMode || 'allow',
      ops,
    };
  }

  return {
    sanitizeId,
    shellQuote,
    renderStepCommand,
    stepSummary,
    compileMacroMeta,
    compileMacroScript,
    importMacroDroid,
  };
});
