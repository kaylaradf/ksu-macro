(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KsuBridge = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KSUMACRO = '/data/adb/modules/ksu_macro/bin/ksumacro';
  let cbCounter = 0;

  function isKsuEnv() {
    return typeof window !== 'undefined' && typeof window.ksu !== 'undefined' && typeof window.ksu.exec === 'function';
  }

  function toBase64(str) {
    const bytes = new TextEncoder().encode(String(str));
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }

  function fromBase64(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    if (!clean) return '';
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function shellQuote(s) {
    return "'" + String(s == null ? '' : s).replace(/'/g, "'\\''") + "'";
  }

  function exec(command, options) {
    if (isKsuEnv()) {
      return new Promise((resolve) => {
        const cbName = '__ksu_cb_' + Date.now() + '_' + (++cbCounter);
        window[cbName] = function (errno, stdout, stderr) {
          try {
            delete window[cbName];
          } catch (_) {
            window[cbName] = undefined;
          }
          resolve({
            errno: Number(errno) || 0,
            stdout: stdout || '',
            stderr: stderr || '',
          });
        };
        try {
          window.ksu.exec(command, JSON.stringify(options || {}), cbName);
        } catch (err) {
          try {
            delete window[cbName];
          } catch (_) {}
          resolve({ errno: 1, stdout: '', stderr: String(err && err.message ? err.message : err) });
        }
      });
    }
    return mockExec(command);
  }

  function toast(msg) {
    if (isKsuEnv() && typeof window.ksu.toast === 'function') {
      try {
        window.ksu.toast(String(msg));
        return;
      } catch (_) {}
    }
    if (typeof window !== 'undefined' && typeof window.showWebToast === 'function') {
      window.showWebToast(String(msg));
    }
  }

  async function ksuCmd(args) {
    const cmd = KSUMACRO + ' ' + args.map(shellQuote).join(' ');
    return exec(cmd);
  }

  async function writeFile(relPath, content) {
    const b64 = toBase64(content);
    const chunkSize = 12000;
    for (let i = 0; i < b64.length || i === 0; i += chunkSize) {
      const chunk = b64.slice(i, i + chunkSize);
      const mode = i === 0 ? 'write' : 'append';
      const res = await ksuCmd(['write-b64', relPath, mode, chunk]);
      if (res.errno !== 0) {
        throw new Error(res.stderr || 'Failed writing ' + relPath);
      }
      if (chunk.length < chunkSize) break;
    }
  }

  async function readFile(relPath) {
    const res = await ksuCmd(['read-b64', relPath]);
    if (res.errno !== 0) {
      throw new Error(res.stderr || 'Failed reading ' + relPath);
    }
    return fromBase64(res.stdout);
  }

  async function runMacro(id, onLine) {
    // Prefer ksu.spawn when available for live streaming in KernelSU/KernelSU Next WebUI
    if (isKsuEnv() && typeof window.ksu.spawn === 'function') {
      return new Promise((resolve) => {
        const cbName = '__ksu_spawn_' + Date.now() + '_' + (++cbCounter);
        let stdoutBuf = '';
        let stderrBuf = '';
        let exitCode = 0;
        let finished = false;

        const finish = (code) => {
          if (finished) return;
          finished = true;
          try {
            delete window[cbName];
          } catch (_) {
            window[cbName] = undefined;
          }
          resolve({ errno: code, stdout: stdoutBuf, stderr: stderrBuf });
        };

        window[cbName] = {
          stdout: {
            emit: function (_ev, data) {
              const text = String(data || '');
              stdoutBuf += text;
              if (onLine) {
                text.split('\n').forEach((l) => {
                  if (l !== '') onLine(l);
                });
              }
            },
          },
          stderr: {
            emit: function (_ev, data) {
              const text = String(data || '');
              stderrBuf += text;
              if (onLine) {
                text.split('\n').forEach((l) => {
                  if (l !== '') onLine(l);
                });
              }
            },
          },
          emit: function (ev, data) {
            if (ev === 'exit') {
              exitCode = Number(data) || 0;
              finish(exitCode);
            } else if (ev === 'error') {
              stderrBuf += String(data || '');
              finish(1);
            }
          },
        };

        try {
          window.ksu.spawn(
            KSUMACRO,
            JSON.stringify(['run', id, '--stream', '--source', 'webui']),
            JSON.stringify({}),
            cbName
          );
        } catch (_) {
          // Fallback to ksu.exec if spawn signature differs
          finished = true;
          ksuCmd(['run', id, '--stream', '--source', 'webui']).then((res) => {
            if (onLine && res.stdout) {
              res.stdout.split('\n').forEach((l) => l && onLine(l));
            }
            resolve(res);
          });
        }
      });
    }

    const res = await ksuCmd(['run', id, '--stream', '--source', 'webui']);
    if (onLine && res.stdout) {
      res.stdout.split('\n').forEach((l) => {
        if (l) onLine(l);
      });
    }
    return res;
  }

  // ---- Local Mock Backend (for desktop/browser preview & automated UI tests) ----
  const MOCK_KEY = 'ksumacro_mock_store_v1';

  function getMockStore() {
    if (typeof localStorage === 'undefined') return { files: {}, logs: {} };
    try {
      const saved = JSON.parse(localStorage.getItem(MOCK_KEY) || 'null');
      if (saved && saved.files) return saved;
    } catch (_) {}

    const sample = {
      id: 'gspaces',
      name: 'Reset Gspace',
      description: 'Force stop, clear data, uninstall, reinstall Gspace APK, and grant HyperOS permissions',
      icon: 'rocket',
      color: '#3B6FD8',
      exec_mode: 'popup',
      stop_on_error: true,
      run_on_boot: false,
      steps: [
        { id: 's1', type: 'force_stop', label: 'Force Stop com.gspace.android', enabled: true, continue_on_error: true, params: { package: 'com.gspace.android' } },
        { id: 's2', type: 'clear_data', label: 'Clear Data com.gspace.android', enabled: true, continue_on_error: true, params: { package: 'com.gspace.android' } },
        { id: 's3', type: 'uninstall_app', label: 'Uninstall com.gspace.android', enabled: true, continue_on_error: true, params: { package: 'com.gspace.android', keep_data: false } },
        { id: 's4', type: 'install_apk', label: 'Install gspace.apk', enabled: true, continue_on_error: false, params: { apk_path: '/storage/emulated/0/Download/gspace.apk', replace: true, grant_permissions: false, allow_downgrade: false } },
        { id: 's5', type: 'appops', label: 'AppOps com.gspace.android (1)', enabled: true, continue_on_error: false, params: { package: 'com.gspace.android', mode: 'allow', ops: ['REQUEST_INSTALL_PACKAGES'] } },
        { id: 's6', type: 'appops', label: 'AppOps com.gspace.android (5)', enabled: true, continue_on_error: false, params: { package: 'com.gspace.android', mode: 'allow', ops: ['10022', 'GET_INSTALLED_APPS', 'QUERY_ALL_PACKAGES', 'SYSTEM_ALERT_WINDOW', '10021'] } },
      ],
    };

    const store = {
      files: {
        'macros/gspaces.json': JSON.stringify(sample, null, 2),
        'macros/gspaces.meta':
          'ID=gspaces\nNAME=Reset Gspace\nEXEC_MODE=popup\nICON=rocket\nCOLOR=#3B6FD8\nSTEP_COUNT=6\nRUN_ON_BOOT=0\n',
        'scripts/gspaces.sh': '#!/system/bin/sh\necho "Mock gspaces"\n',
        'config.env': 'MAX_LOGS=30\nDEFAULT_EXEC_MODE=popup\n',
      },
      lastRun: {},
      logs: {},
    };
    saveMockStore(store);
    return store;
  }

  function saveMockStore(store) {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MOCK_KEY, JSON.stringify(store));
    }
  }

  function parseArgs(cmd) {
    const tokens = [];
    const re = /'([^']*(?:'\\''[^']*)*)'|(\S+)/g;
    let m;
    while ((m = re.exec(cmd)) !== null) {
      if (m[1] !== undefined) {
        tokens.push(m[1].replace(/'\\''/g, "'"));
      } else {
        tokens.push(m[2]);
      }
    }
    return tokens;
  }

  async function mockExec(command) {
    const args = parseArgs(command);
    if (!args.length) return { errno: 0, stdout: '', stderr: '' };
    const sub = args[1] || '';
    const store = getMockStore();

    if (sub === 'status') {
      const count = Object.keys(store.files).filter((k) => k.startsWith('macros/') && k.endsWith('.meta')).length;
      return {
        errno: 0,
        stdout: [
          'DATA_DIR=/data/adb/ksu_macros',
          'MOD_DIR=/data/adb/modules/ksu_macro',
          'MACRO_COUNT=' + count,
          'MAX_LOGS=30',
          'DEFAULT_EXEC_MODE=popup',
          'BRIDGE_INSTALLED=1',
          'BRIDGE_VERSION=1.0.0',
          'BRIDGE_APK_BUNDLED=1',
          'HYPEROS_SHORTCUT_PERM=allow',
          'NOTIF_PERM=granted',
        ].join('\n'),
        stderr: '',
      };
    }

    if (sub === 'list') {
      const rows = [];
      for (const k of Object.keys(store.files)) {
        if (k.startsWith('macros/') && k.endsWith('.meta')) {
          const id = k.slice('macros/'.length, -'.meta'.length);
          const meta = {};
          store.files[k].split('\n').forEach((line) => {
            const idx = line.indexOf('=');
            if (idx > 0) meta[line.slice(0, idx)] = line.slice(idx + 1);
          });
          const lr = store.lastRun[id] || { status: 'never', ts: 0, dur: 0, log: '' };
          rows.push(
            [
              id,
              meta.NAME || id,
              meta.EXEC_MODE || 'popup',
              meta.ICON || 'bolt',
              meta.COLOR || '#3B6FD8',
              meta.STEP_COUNT || '0',
              meta.RUN_ON_BOOT || '0',
              lr.status,
              lr.ts,
              lr.dur,
              lr.log,
            ].join('\t')
          );
        }
      }
      return { errno: 0, stdout: rows.join('\n'), stderr: '' };
    }

    if (sub === 'write-b64') {
      const rel = args[2];
      const mode = args[3];
      const payload = fromBase64(args[4] || '');
      store.files[rel] = mode === 'append' ? (store.files[rel] || '') + payload : payload;
      saveMockStore(store);
      return { errno: 0, stdout: 'OK', stderr: '' };
    }

    if (sub === 'read-b64') {
      const rel = args[2];
      if (!(rel in store.files)) return { errno: 1, stdout: '', stderr: 'Not found' };
      return { errno: 0, stdout: toBase64(store.files[rel]), stderr: '' };
    }

    if (sub === 'delete') {
      const id = args[2];
      delete store.files['macros/' + id + '.json'];
      delete store.files['macros/' + id + '.meta'];
      delete store.files['scripts/' + id + '.sh'];
      delete store.lastRun[id];
      saveMockStore(store);
      return { errno: 0, stdout: 'OK', stderr: '' };
    }

    if (sub === 'run') {
      const id = args[2];
      const rawJson = store.files['macros/' + id + '.json'];
      const m = rawJson ? JSON.parse(rawJson) : { id, name: id, steps: [] };
      const steps = (m.steps || []).filter((s) => s.enabled !== false);
      const lines = ['@@START ' + id + ' ' + steps.length + ' ' + m.name];
      const logLines = [
        '=== KSU Macro Execution Log ===',
        'Macro: ' + m.name + ' (' + id + ')',
        'Source: webui (mock)',
        'Started: ' + new Date().toISOString().replace('T', ' ').slice(0, 19),
        '===============================',
      ];
      steps.forEach((s, i) => {
        lines.push('@@STEP ' + (i + 1) + ' ' + steps.length + ' ' + (s.label || s.type));
        lines.push('[mock] executed ' + s.type);
        lines.push('@@STEP_END ' + (i + 1) + ' ' + steps.length + ' 0 120');
        logLines.push('[' + (i + 1) + '/' + steps.length + '] ' + (s.label || s.type));
        logLines.push('[mock] executed ' + s.type);
        logLines.push('-> exit=0 (120ms)');
      });
      const logName = Date.now() + '_' + id + '.log';
      logLines.push('===============================', 'Exit Code: 0 (350ms)');
      store.logs[logName] = logLines.join('\n');
      store.lastRun[id] = { status: 'ok', ts: Math.floor(Date.now() / 1000), dur: 350, log: logName };
      saveMockStore(store);
      lines.push('@@DONE 0 350 ' + logName);
      return { errno: 0, stdout: lines.join('\n'), stderr: '' };
    }

    if (sub === 'logs') {
      const sub2 = args[2] || 'list';
      if (sub2 === 'list') {
        const rows = Object.keys(store.logs)
          .sort()
          .reverse()
          .map((fn) => {
            const body = store.logs[fn];
            const mName = (body.match(/^Macro:\s*(.+)$/m) || [])[1] || fn;
            const rc = (body.match(/^Exit Code:\s*(\d+)/m) || [])[1] || '0';
            const src = (body.match(/^Source:\s*(.+)$/m) || [])[1] || 'webui';
            const st = (body.match(/^Started:\s*(.+)$/m) || [])[1] || '';
            return [fn, mName, rc, src, st, body.length].join('\t');
          });
        return { errno: 0, stdout: rows.join('\n'), stderr: '' };
      }
      if (sub2 === 'read') {
        const fn = args[3];
        if (!store.logs[fn]) return { errno: 1, stdout: '', stderr: 'Log not found' };
        return { errno: 0, stdout: store.logs[fn], stderr: '' };
      }
      if (sub2 === 'clear') {
        store.logs = {};
        saveMockStore(store);
        return { errno: 0, stdout: 'OK', stderr: '' };
      }
    }

    if (sub === 'list-apps') {
      return {
        errno: 0,
        stdout: [
          'com.gspace.android\tuser',
          'com.whatsapp\tuser',
          'com.instagram.android\tuser',
          'com.shopee.id\tuser',
          'com.termux\tuser',
          'com.android.settings\tsystem',
          'com.miui.securitycenter\tsystem',
        ].join('\n'),
        stderr: '',
      };
    }

    if (sub === 'list-apks') {
      return {
        errno: 0,
        stdout: [
          '/storage/emulated/0/Download/gspace.apk',
          '/storage/emulated/0/Download/sample-app.apk',
        ].join('\n'),
        stderr: '',
      };
    }

    if (sub === 'pin' || sub === 'grant-bridge' || sub === 'install-bridge' || sub === 'open-bridge') {
      return { errno: 0, stdout: 'OK (mock ' + sub + ')', stderr: '' };
    }

    return { errno: 0, stdout: '', stderr: '' };
  }

  return {
    KSUMACRO,
    isKsuEnv,
    exec,
    ksuCmd,
    toast,
    writeFile,
    readFile,
    runMacro,
    toBase64,
    fromBase64,
  };
});
