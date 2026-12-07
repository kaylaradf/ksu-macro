(function () {
  'use strict';

  const Bridge = window.KsuBridge;
  const Presets = window.KsuPresets;
  const Compiler = window.KsuCompiler;
  const Icons = window.KsuIcons;

  const THEME_STORAGE_KEY = 'ksumacro_theme_mode';
  const MONET_STORAGE_KEY = 'ksumacro_monet_palette';

  const state = {
    activeTab: 'macros',
    status: {},
    macros: [],
    logs: [],
    editingMacro: null,
    isNewMacro: false,
    editingStepIndex: -1,
    editingStepDraft: null,
    appsCache: null,
    pickerCallback: null,
    pickerItems: [],
  };

  // Hydrate all static SVG icon placeholders in index.html
  function hydrateStaticIcons() {
    document.querySelectorAll('[data-ic]').forEach((el) => {
      const name = el.getAttribute('data-ic');
      const sz = Number(el.getAttribute('data-sz')) || 18;
      el.innerHTML = Icons.svg(name, sz);
    });
  }

  // ---- Monet & Theme Controls ----
  function applyAppearance(themeMode, monetPalette) {
    const root = document.documentElement;
    if (themeMode === 'light' || themeMode === 'dark') {
      root.setAttribute('data-theme', themeMode);
    } else {
      root.removeAttribute('data-theme');
    }
    if (monetPalette && monetPalette !== 'pixel-blue') {
      root.setAttribute('data-monet', monetPalette);
    } else {
      root.removeAttribute('data-monet');
    }
  }

  function initAppearance() {
    const savedTheme = (typeof localStorage !== 'undefined' && localStorage.getItem(THEME_STORAGE_KEY)) || 'system';
    const savedMonet = (typeof localStorage !== 'undefined' && localStorage.getItem(MONET_STORAGE_KEY)) || 'pixel-blue';
    applyAppearance(savedTheme, savedMonet);

    const seg = document.getElementById('themeSeg');
    if (seg) {
      seg.querySelectorAll('.seg-btn').forEach((btn) => {
        const val = btn.getAttribute('data-theme-val');
        btn.classList.toggle('active', val === savedTheme);
        btn.onclick = () => {
          if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_STORAGE_KEY, val);
          seg.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
          applyAppearance(val, (typeof localStorage !== 'undefined' && localStorage.getItem(MONET_STORAGE_KEY)) || 'pixel-blue');
        };
      });
    }

    const palWrap = document.getElementById('monetPalettePicker');
    if (palWrap) {
      const renderPalettes = (cur) => {
        palWrap.innerHTML = Presets.MONET_PALETTES.map(
          (p) =>
            '<button type="button" class="palette-chip ' +
            (cur === p.id ? 'selected' : '') +
            '" data-pal="' +
            escHtml(p.id) +
            '">' +
            '<span class="palette-dot" style="background:' +
            escHtml(p.swatch) +
            '"></span>' +
            '<span>' +
            escHtml(p.label) +
            '</span>' +
            '</button>'
        ).join('');
        palWrap.querySelectorAll('.palette-chip').forEach((btn) => {
          btn.onclick = () => {
            const pal = btn.getAttribute('data-pal');
            if (typeof localStorage !== 'undefined') localStorage.setItem(MONET_STORAGE_KEY, pal);
            const curTheme = (typeof localStorage !== 'undefined' && localStorage.getItem(THEME_STORAGE_KEY)) || 'system';
            applyAppearance(curTheme, pal);
            renderPalettes(pal);
          };
        });
      };
      renderPalettes(savedMonet);
    }
  }

  // ---- Toast ----
  let toastTimer = null;
  window.showWebToast = function (msg) {
    const el = document.getElementById('webToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  };

  function notify(msg) {
    Bridge.toast(msg);
    window.showWebToast(msg);
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatRelTime(epochSec) {
    const n = Number(epochSec) || 0;
    if (!n) return 'Belum dijalankan';
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - n);
    if (diff < 60) return diff + 'd lalu';
    if (diff < 3600) return Math.floor(diff / 60) + 'm lalu';
    if (diff < 86400) return Math.floor(diff / 3600) + 'j lalu';
    return Math.floor(diff / 86400) + 'h lalu';
  }

  // ---- Sheet Helpers ----
  function openSheet(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeSheet(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeSheet(btn.getAttribute('data-close')));
  });

  document.querySelectorAll('.sheet-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) bd.classList.remove('open');
    });
  });

  // ---- Tabs ----
  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    const panel = document.getElementById('tab-' + tab);
    if (panel) panel.classList.add('active');
    document.querySelectorAll('.nav-item').forEach((n) => {
      n.classList.toggle('active', n.getAttribute('data-tab') === tab);
    });
    document.getElementById('fabGroup').style.display = tab === 'macros' ? 'flex' : 'none';
    if (tab === 'logs') loadLogs();
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  // ---- Load Status & Macros ----
  async function loadStatus() {
    const res = await Bridge.ksuCmd(['status']);
    const map = {};
    if (res.errno === 0) {
      res.stdout.split('\n').forEach((line) => {
        const idx = line.indexOf('=');
        if (idx > 0) map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
      });
    }
    state.status = map;
    renderStatusBanner();
    document.getElementById('cfgMaxLogs').value = map.MAX_LOGS || 30;
    document.getElementById('cfgDefaultMode').value = map.DEFAULT_EXEC_MODE || 'popup';
    document.getElementById('envBadge').textContent = Bridge.isKsuEnv()
      ? 'KernelSU Root Mode'
      : 'Preview Mode';
  }

  function renderStatusBanner() {
    const s = state.status;
    const banner = document.getElementById('bridgeBanner');
    const title = document.getElementById('bridgeBannerTitle');
    const pills = document.getElementById('bridgePills');
    const actions = document.getElementById('bridgeBannerActions');

    const installed = s.BRIDGE_INSTALLED === '1';
    const permOk = s.HYPEROS_SHORTCUT_PERM === 'allow' && s.NOTIF_PERM === 'granted';

    banner.classList.toggle('warn', !installed || !permOk);

    if (!installed) {
      title.innerHTML = Icons.svg('alert_circle', 17) + '<span>Bridge APK belum terinstal</span>';
      actions.innerHTML =
        '<button class="btn btn-sm btn-primary" id="inlineInstallBridge">Install</button>';
      document.getElementById('inlineInstallBridge').onclick = handleInstallBridge;
    } else if (!permOk) {
      title.innerHTML = Icons.svg('alert_circle', 17) + '<span>Izin shortcut / notifikasi belum aktif</span>';
      actions.innerHTML =
        '<button class="btn btn-sm btn-primary" id="inlineGrantBridge">Aktifkan</button>';
      document.getElementById('inlineGrantBridge').onclick = handleGrantBridge;
    } else {
      title.innerHTML =
        Icons.svg('check_circle', 17) +
        '<span>Siap dipakai • ' +
        escHtml(s.MACRO_COUNT || 0) +
        ' macro</span>';
      actions.innerHTML = '';
    }

    pills.innerHTML = [
      installed
        ? '<span class="pill ok">' + Icons.svg('check', 13) + ' Bridge v' + escHtml(s.BRIDGE_VERSION || '1.0') + '</span>'
        : '<span class="pill err">' + Icons.svg('close', 13) + ' Bridge belum ada</span>',
      s.HYPEROS_SHORTCUT_PERM === 'allow'
        ? '<span class="pill ok">' + Icons.svg('check', 13) + ' HyperOS Shortcut</span>'
        : '<span class="pill warn">' + Icons.svg('alert_circle', 13) + ' Shortcut: ' + escHtml(s.HYPEROS_SHORTCUT_PERM || '?') + '</span>',
      s.NOTIF_PERM === 'granted'
        ? '<span class="pill ok">' + Icons.svg('check', 13) + ' Notifikasi</span>'
        : '<span class="pill warn">' + Icons.svg('alert_circle', 13) + ' Notif: ' + escHtml(s.NOTIF_PERM || '?') + '</span>',
    ].join('');
  }

  async function loadMacros() {
    const res = await Bridge.ksuCmd(['list']);
    const list = [];
    if (res.errno === 0 && res.stdout.trim()) {
      res.stdout
        .trim()
        .split('\n')
        .forEach((line) => {
          const cols = line.split('\t');
          if (!cols[0]) return;
          list.push({
            id: cols[0],
            name: cols[1] || cols[0],
            exec_mode: cols[2] || 'popup',
            icon: Icons.normalizeIconKey(cols[3] || 'bolt'),
            color: cols[4] || '#3B6FD8',
            step_count: Number(cols[5]) || 0,
            run_on_boot: cols[6] === '1',
            last_status: cols[7] || 'never',
            last_time: Number(cols[8]) || 0,
            last_dur: Number(cols[9]) || 0,
            last_log: cols[10] || '',
          });
        });
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
    state.macros = list;
    renderMacroList();
  }

  function renderMacroList() {
    const container = document.getElementById('macroList');
    if (!state.macros.length) {
      container.innerHTML =
        '<div class="card empty-state">' +
        '<div class="empty-ic">' +
        Icons.svg('bolt', 26) +
        '</div>' +
        '<div style="font-weight:600;color:var(--md-on-surface);margin-bottom:6px">Belum ada macro</div>' +
        '<div style="font-size:13px">Ketuk <b>Macro Baru</b> atau <b>Import</b> file <code>.macro</code> MacroDroid.</div>' +
        '</div>';
      return;
    }

    container.innerHTML = state.macros
      .map((m) => {
        const modeBadge =
          m.exec_mode === 'background'
            ? '<span class="pill">' + Icons.svg('bell', 12) + ' Background</span>'
            : '<span class="pill accent">' + Icons.svg('window', 12) + ' Pop-up</span>';
        const bootBadge = m.run_on_boot
          ? '<span class="pill warn">' + Icons.svg('power', 12) + ' Boot</span>'
          : '';
        let statusBadge = '<span class="pill">Belum dijalankan</span>';
        if (m.last_status === 'ok') {
          statusBadge = '<span class="pill ok">' + Icons.svg('check', 12) + ' ' + formatRelTime(m.last_time) + '</span>';
        } else if (m.last_status === 'fail') {
          statusBadge = '<span class="pill err">' + Icons.svg('close', 12) + ' Gagal • ' + formatRelTime(m.last_time) + '</span>';
        }

        return (
          '<div class="card macro-card" data-id="' +
          escHtml(m.id) +
          '">' +
          '<div class="macro-card-top">' +
          '<div class="macro-icon" style="background:' +
          escHtml(m.color) +
          '">' +
          Icons.svg(m.icon, 23) +
          '</div>' +
          '<div class="macro-info">' +
          '<div class="macro-name">' +
          escHtml(m.name) +
          '</div>' +
          '<div class="macro-meta">' +
          '<span class="pill">' +
          m.step_count +
          ' step</span>' +
          modeBadge +
          bootBadge +
          statusBadge +
          '</div>' +
          '</div>' +
          '</div>' +
          '<div class="macro-actions">' +
          '<div class="macro-actions-main">' +
          '<button class="btn btn-primary btn-sm" data-act="run">' +
          Icons.svg('play', 14) +
          '<span>Run</span></button>' +
          '<button class="btn btn-tonal btn-sm" data-act="pin">' +
          Icons.svg('pin', 14) +
          '<span>Shortcut</span></button>' +
          '</div>' +
          '<div class="macro-actions-icons">' +
          '<button class="btn btn-icon btn-ghost" data-act="dupe" title="Duplikat Macro" aria-label="Duplikat Macro">' +
          Icons.svg('copy', 17) +
          '</button>' +
          '<button class="btn btn-icon btn-ghost" data-act="edit" title="Edit Macro" aria-label="Edit Macro">' +
          Icons.svg('edit', 17) +
          '</button>' +
          '<button class="btn btn-icon btn-ghost" style="color:var(--md-err)" data-act="delete" title="Hapus Macro" aria-label="Hapus Macro">' +
          Icons.svg('trash', 17) +
          '</button>' +
          '</div>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    container.querySelectorAll('.macro-card').forEach((card) => {
      const id = card.getAttribute('data-id');
      card.querySelector('[data-act="run"]').onclick = () => runMacroInWebUI(id);
      card.querySelector('[data-act="pin"]').onclick = () => pinMacroShortcut(id);
      card.querySelector('[data-act="dupe"]').onclick = () => duplicateMacro(id);
      card.querySelector('[data-act="edit"]').onclick = () => openEditorForId(id);
      card.querySelector('[data-act="delete"]').onclick = () => deleteMacro(id);
    });
  }

  // ---- Duplicate Macro ----
  function generateUniqueId(baseId) {
    const existing = new Set(state.macros.map((m) => m.id));
    let candidate = Compiler.sanitizeId(baseId + '_copy');
    let n = 2;
    while (existing.has(candidate)) {
      candidate = Compiler.sanitizeId(baseId + '_copy_' + n);
      n++;
    }
    return candidate;
  }

  async function duplicateMacro(id) {
    try {
      const raw = await Bridge.readFile('macros/' + id + '.json');
      const orig = JSON.parse(raw);
      const copy = JSON.parse(JSON.stringify(orig));
      copy.id = generateUniqueId(orig.id || id);
      copy.name = (orig.name || id) + ' (Copy)';
      copy.icon = Icons.normalizeIconKey(copy.icon);
      await saveMacroObject(copy);
      notify('Macro diduplikasi: ' + copy.name);
      await refreshAll();
    } catch (e) {
      notify('Gagal menduplikasi macro: ' + e.message);
    }
  }

  // ---- Run Macro in WebUI ----
  async function runMacroInWebUI(id) {
    const m = state.macros.find((x) => x.id === id) || { id, name: id };
    document.getElementById('consoleTitle').innerHTML = Icons.svg('terminal', 18) + '<span>' + escHtml(m.name) + '</span>';
    const metaEl = document.getElementById('consoleMeta');
    const outEl = document.getElementById('consoleOutput');
    metaEl.innerHTML = '<span class="pill accent">Sedang berjalan...</span>';
    outEl.innerHTML = '';
    openSheet('consoleSheet');

    const appendLine = (line) => {
      const div = document.createElement('div');
      if (line.startsWith('@@START ')) {
        div.className = 'term-step';
        div.textContent = '=== Mulai eksekusi ===';
      } else if (line.startsWith('@@STEP ')) {
        const parts = line.split(' ');
        const idx = parts[1];
        const total = parts[2];
        const label = parts.slice(3).join(' ');
        div.className = 'term-step';
        div.textContent = '\n[' + idx + '/' + total + '] ' + label;
      } else if (line.startsWith('@@STEP_END ')) {
        const parts = line.split(' ');
        const rc = Number(parts[3]);
        const dur = parts[4];
        div.className = rc === 0 ? 'term-ok' : 'term-err';
        div.textContent = rc === 0 ? '  OK (' + dur + 'ms)' : '  FAIL exit=' + rc + ' (' + dur + 'ms)';
      } else if (line.startsWith('@@DONE ')) {
        const parts = line.split(' ');
        const rc = Number(parts[1]);
        const dur = parts[2];
        div.className = rc === 0 ? 'term-ok' : 'term-err';
        div.textContent =
          '\n=== ' + (rc === 0 ? 'SUKSES' : 'GAGAL (exit ' + rc + ')') + ' dalam ' + (dur / 1000).toFixed(2) + 's ===';
      } else {
        div.textContent = line;
      }
      outEl.appendChild(div);
      outEl.scrollTop = outEl.scrollHeight;
    };

    const res = await Bridge.runMacro(id, appendLine);
    if (res.stderr) {
      const errDiv = document.createElement('div');
      errDiv.className = 'term-err';
      errDiv.textContent = res.stderr;
      outEl.appendChild(errDiv);
    }

    metaEl.innerHTML =
      res.errno === 0
        ? '<span class="pill ok">' + Icons.svg('check', 13) + ' Sukses (exit 0)</span>'
        : '<span class="pill err">' + Icons.svg('close', 13) + ' Gagal (exit ' + res.errno + ')</span>';

    await loadMacros();
  }

  async function pinMacroShortcut(id) {
    const res = await Bridge.ksuCmd(['pin', id]);
    if (res.errno === 0) {
      notify('Meminta launcher menambahkan shortcut ke Home Screen...');
    } else if (res.errno === 2) {
      notify('Bridge APK belum terinstal. Install di banner atas atau Settings.');
    } else {
      notify('Gagal membuat shortcut: ' + (res.stderr || res.stdout));
    }
  }

  async function deleteMacro(id) {
    const m = state.macros.find((x) => x.id === id);
    if (!confirm('Hapus macro "' + (m ? m.name : id) + '"?')) return;
    const res = await Bridge.ksuCmd(['delete', id]);
    if (res.errno === 0) {
      notify('Macro dihapus');
      await refreshAll();
    } else {
      notify('Gagal menghapus: ' + res.stderr);
    }
  }

  // ---- Macro Editor ----
  async function openEditorForId(id) {
    try {
      const text = await Bridge.readFile('macros/' + id + '.json');
      const macro = JSON.parse(text);
      openEditor(macro, false);
    } catch (e) {
      notify('Gagal membuka macro: ' + e.message);
    }
  }

  function openNewMacro() {
    const defMode = state.status.DEFAULT_EXEC_MODE === 'background' ? 'background' : 'popup';
    openEditor(
      {
        id: '',
        name: '',
        description: '',
        icon: 'bolt',
        color: '#3B6FD8',
        exec_mode: defMode,
        stop_on_error: true,
        run_on_boot: false,
        steps: [],
      },
      true
    );
  }

  function openEditor(macro, isNew) {
    state.editingMacro = JSON.parse(JSON.stringify(macro));
    state.editingMacro.icon = Icons.normalizeIconKey(state.editingMacro.icon);
    state.isNewMacro = Boolean(isNew);

    document.getElementById('editorTitle').textContent = isNew ? 'Macro Baru' : 'Edit Macro';
    document.getElementById('edName').value = state.editingMacro.name || '';
    document.getElementById('edDesc').value = state.editingMacro.description || '';
    document.getElementById('edStopOnError').checked = state.editingMacro.stop_on_error !== false;
    document.getElementById('edRunOnBoot').checked = Boolean(state.editingMacro.run_on_boot);

    renderIconColorPickers();
    updateExecModeButtons();
    renderEditorSteps();

    document.getElementById('editorOverlay').classList.add('open');
  }

  function closeEditor() {
    document.getElementById('editorOverlay').classList.remove('open');
    state.editingMacro = null;
  }

  function renderIconColorPickers() {
    const m = state.editingMacro;
    const curIcon = Icons.normalizeIconKey(m.icon);
    m.icon = curIcon;

    const preview = document.getElementById('edIconPreview');
    preview.innerHTML = Icons.svg(curIcon, 24);
    preview.style.background = m.color || '#3B6FD8';

    const iconWrap = document.getElementById('edIconPicker');
    iconWrap.innerHTML = Presets.ICON_CHOICES.map(
      (ic) =>
        '<button type="button" class="icon-chip ' +
        (curIcon === ic ? 'selected' : '') +
        '" data-ic-key="' +
        escHtml(ic) +
        '" title="' +
        escHtml(ic) +
        '">' +
        Icons.svg(ic, 19) +
        '</button>'
    ).join('');
    iconWrap.querySelectorAll('.icon-chip').forEach((btn) => {
      btn.onclick = () => {
        m.icon = btn.getAttribute('data-ic-key');
        renderIconColorPickers();
      };
    });

    const colorWrap = document.getElementById('edColorPicker');
    colorWrap.innerHTML = Presets.COLOR_CHOICES.map(
      (c) =>
        '<button type="button" class="color-chip ' +
        (m.color === c ? 'selected' : '') +
        '" data-color="' +
        escHtml(c) +
        '" style="background:' +
        escHtml(c) +
        '" aria-label="' +
        escHtml(c) +
        '">' +
        (m.color === c ? Icons.svg('check', 15) : '') +
        '</button>'
    ).join('');
    colorWrap.querySelectorAll('.color-chip').forEach((btn) => {
      btn.onclick = () => {
        m.color = btn.getAttribute('data-color');
        renderIconColorPickers();
      };
    });
  }

  function updateExecModeButtons() {
    const mode = state.editingMacro.exec_mode === 'background' ? 'background' : 'popup';
    document.getElementById('modeOptPopup').classList.toggle('selected', mode === 'popup');
    document.getElementById('modeOptBg').classList.toggle('selected', mode === 'background');
  }

  document.getElementById('modeOptPopup').onclick = () => {
    if (!state.editingMacro) return;
    state.editingMacro.exec_mode = 'popup';
    updateExecModeButtons();
  };
  document.getElementById('modeOptBg').onclick = () => {
    if (!state.editingMacro) return;
    state.editingMacro.exec_mode = 'background';
    updateExecModeButtons();
  };

  function renderEditorSteps() {
    const steps = state.editingMacro.steps || [];
    document.getElementById('edStepCountTitle').textContent = 'Daftar Step (' + steps.length + ')';
    const wrap = document.getElementById('edStepList');

    if (!steps.length) {
      wrap.innerHTML =
        '<div class="card empty-state" style="padding:26px 14px">' +
        'Belum ada step. Ketuk <b>Tambah Step</b> untuk memilih preset atau shell command.' +
        '</div>';
      return;
    }

    wrap.innerHTML = steps
      .map((s, idx) => {
        const preset = Presets.getPreset(s.type);
        return (
          '<div class="step-card ' +
          (s.enabled === false ? 'disabled' : '') +
          '" data-idx="' +
          idx +
          '">' +
          '<div class="step-badge">' +
          '<span class="step-num-tag">' +
          (idx + 1) +
          '</span>' +
          Icons.svg(preset.icon, 18) +
          '</div>' +
          '<div class="step-body" data-sact="edit">' +
          '<div class="step-label">' +
          escHtml(s.label || preset.name) +
          (s.continue_on_error
            ? ' <span style="font-size:11px;font-weight:500;color:var(--md-warn)">(abaikan error)</span>'
            : '') +
          '</div>' +
          '<div class="step-summary">' +
          escHtml(Compiler.stepSummary(s)) +
          '</div>' +
          '</div>' +
          '<div class="step-controls">' +
          '<button class="mini-btn" data-sact="up" title="Naik"' +
          (idx === 0 ? ' disabled style="opacity:0.28"' : '') +
          '>' +
          Icons.svg('arrow_up', 16) +
          '</button>' +
          '<button class="mini-btn" data-sact="down" title="Turun"' +
          (idx === steps.length - 1 ? ' disabled style="opacity:0.28"' : '') +
          '>' +
          Icons.svg('arrow_down', 16) +
          '</button>' +
          '<button class="mini-btn" data-sact="dupe" title="Duplikat Step">' +
          Icons.svg('copy', 15) +
          '</button>' +
          '<button class="mini-btn" data-sact="toggle" title="Aktif/Nonaktif">' +
          Icons.svg(s.enabled === false ? 'eye_off' : 'eye', 15) +
          '</button>' +
          '<button class="mini-btn danger" data-sact="del" title="Hapus">' +
          Icons.svg('close', 16) +
          '</button>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    wrap.querySelectorAll('.step-card').forEach((card) => {
      const idx = Number(card.getAttribute('data-idx'));
      card.querySelector('[data-sact="edit"]').onclick = () => openStepEditor(idx);
      card.querySelector('[data-sact="up"]').onclick = () => moveStep(idx, -1);
      card.querySelector('[data-sact="down"]').onclick = () => moveStep(idx, 1);
      card.querySelector('[data-sact="dupe"]').onclick = () => {
        const cloned = JSON.parse(JSON.stringify(steps[idx]));
        cloned.id = 's' + Date.now().toString(36) + '_' + idx;
        cloned.label = (cloned.label || 'Step') + ' (Copy)';
        steps.splice(idx + 1, 0, cloned);
        renderEditorSteps();
      };
      card.querySelector('[data-sact="toggle"]').onclick = () => {
        steps[idx].enabled = steps[idx].enabled === false;
        renderEditorSteps();
      };
      card.querySelector('[data-sact="del"]').onclick = () => {
        steps.splice(idx, 1);
        renderEditorSteps();
      };
    });
  }

  function moveStep(idx, delta) {
    const steps = state.editingMacro.steps;
    const target = idx + delta;
    if (target < 0 || target >= steps.length) return;
    const tmp = steps[idx];
    steps[idx] = steps[target];
    steps[target] = tmp;
    renderEditorSteps();
  }

  // ---- Preset Picker & Step Editor ----
  function openPresetPicker() {
    const grid = document.getElementById('presetGrid');
    grid.innerHTML = Presets.STEP_PRESETS.map(
      (p) =>
        '<button type="button" class="preset-tile" data-type="' +
        escHtml(p.type) +
        '">' +
        '<div class="preset-tile-ic">' +
        Icons.svg(p.icon, 20) +
        '</div>' +
        '<div class="preset-tile-name">' +
        escHtml(p.name) +
        '</div>' +
        '<div class="preset-tile-desc">' +
        escHtml(p.desc) +
        '</div>' +
        '</button>'
    ).join('');

    grid.querySelectorAll('.preset-tile').forEach((tile) => {
      tile.onclick = () => {
        const type = tile.getAttribute('data-type');
        const preset = Presets.getPreset(type);
        closeSheet('presetSheet');
        const newStep = {
          id: 's' + Date.now().toString(36),
          type: preset.type,
          label: preset.defaultLabel,
          enabled: true,
          continue_on_error:
            preset.type === 'force_stop' || preset.type === 'clear_data' || preset.type === 'uninstall_app',
          params: JSON.parse(JSON.stringify(preset.defaultParams)),
        };
        state.editingStepIndex = -1;
        state.editingStepDraft = newStep;
        renderStepEditorForm();
        openSheet('stepSheet');
      };
    });

    openSheet('presetSheet');
  }

  function openStepEditor(idx) {
    state.editingStepIndex = idx;
    state.editingStepDraft = JSON.parse(JSON.stringify(state.editingMacro.steps[idx]));
    renderStepEditorForm();
    openSheet('stepSheet');
  }

  function renderStepEditorForm() {
    const s = state.editingStepDraft;
    const preset = Presets.getPreset(s.type);
    document.getElementById('stepSheetTitle').innerHTML =
      Icons.svg(preset.icon, 19) + '<span>' + escHtml(preset.name) + '</span>';
    const body = document.getElementById('stepSheetBody');
    const p = s.params || {};

    let fieldsHtml =
      '<div class="field">' +
      '<label>Label Step</label>' +
      '<input type="text" class="input" id="stLabel" value="' +
      escHtml(s.label || '') +
      '" placeholder="' +
      escHtml(preset.defaultLabel) +
      '" />' +
      '</div>';

    if (s.type === 'shell') {
      fieldsHtml +=
        '<div class="field">' +
        '<label>Perintah Shell (Root)</label>' +
        '<textarea class="textarea" id="stCmd" placeholder="Contoh: pm trim-caches 1G">' +
        escHtml(p.command || '') +
        '</textarea>' +
        '</div>' +
        '<div class="field">' +
        '<label>Timeout (detik, 0 = tanpa batas)</label>' +
        '<input type="number" class="input" id="stTimeout" min="0" value="' +
        escHtml(p.timeout || 0) +
        '" />' +
        '</div>';
    } else if (['force_stop', 'clear_data', 'uninstall_app', 'launch_app', 'toggle_app', 'appops', 'grant_perms'].includes(s.type)) {
      fieldsHtml +=
        '<div class="field">' +
        '<label>Nama Paket Aplikasi</label>' +
        '<div class="input-row">' +
        '<input type="text" class="input" id="stPkg" value="' +
        escHtml(p.package || '') +
        '" placeholder="com.gspace.android" />' +
        '<button type="button" class="btn btn-tonal btn-sm" id="btnPickApp">' +
        Icons.svg('smartphone', 15) +
        '<span>Pilih</span></button>' +
        '</div>' +
        '</div>';

      if (s.type === 'uninstall_app') {
        fieldsHtml +=
          '<div class="toggle-row">' +
          '<div><div class="toggle-title">Simpan data &amp; cache (-k)</div><div class="toggle-sub">Gunakan flag pm uninstall -k</div></div>' +
          '<label class="switch"><input type="checkbox" id="stKeepData" ' +
          (p.keep_data ? 'checked' : '') +
          ' /><span class="slider"></span></label>' +
          '</div>';
      }

      if (s.type === 'toggle_app') {
        fieldsHtml +=
          '<div class="field"><label>Aksi</label>' +
          '<select class="select" id="stToggleState">' +
          '<option value="disable"' +
          (p.state !== 'enable' ? ' selected' : '') +
          '>Freeze / Disable App</option>' +
          '<option value="enable"' +
          (p.state === 'enable' ? ' selected' : '') +
          '>Unfreeze / Enable App</option>' +
          '</select></div>';
      }

      if (s.type === 'grant_perms') {
        const grantAll = p.grant_all !== false;
        const curPerms = Array.isArray(p.permissions) ? p.permissions : [];
        fieldsHtml +=
          '<div class="toggle-row">' +
          '<div><div class="toggle-title">Grant semua runtime permissions</div><div class="toggle-sub">Otomatis baca &amp; izinkan seluruh izin runtime + GET_INSTALLED_APPS</div></div>' +
          '<label class="switch"><input type="checkbox" id="stGrantAll" ' +
          (grantAll ? 'checked' : '') +
          ' /><span class="slider"></span></label>' +
          '</div>' +
          '<div id="stCustomPermsBox" style="display:' +
          (grantAll ? 'none' : 'block') +
          '">' +
          '<div class="field"><label>Pilih Cepat Runtime Permissions</label>' +
          '<div class="chip-list" id="stPermChips">' +
          Presets.RUNTIME_PERM_CHIPS.map(
            (c) =>
              '<button type="button" class="op-chip ' +
              (curPerms.includes(c.perm) ? 'active' : '') +
              '" data-perm="' +
              escHtml(c.perm) +
              '">' +
              escHtml(c.label) +
              '</button>'
          ).join('') +
          '</div></div>' +
          '<div class="field"><label>Daftar Permissions (dipisah koma atau baris baru)</label>' +
          '<textarea class="textarea" id="stPermsText" style="min-height:70px">' +
          escHtml(curPerms.join(', ')) +
          '</textarea></div>' +
          '</div>';
      }

      if (s.type === 'appops') {
        const curOps = Array.isArray(p.ops) ? p.ops : [];
        const curScope = p.scope || 'auto';
        fieldsHtml +=
          '<div class="field"><label>Mode Izin</label>' +
          '<select class="select" id="stOpMode">' +
          ['allow', 'ignore', 'deny', 'default']
            .map((m) => '<option value="' + m + '"' + (p.mode === m ? ' selected' : '') + '>' + m + '</option>')
            .join('') +
          '</select></div>' +
          '<div class="field"><label>Scope AppOps (Penting di Android 11-15 / HyperOS)</label>' +
          '<select class="select" id="stOpScope">' +
          '<option value="auto"' + (curScope === 'auto' ? ' selected' : '') + '>Otomatis (--uid untuk izin spesial Android, --user 0 untuk HyperOS)</option>' +
          '<option value="uid"' + (curScope === 'uid' ? ' selected' : '') + '>Selalu UID (--uid)</option>' +
          '<option value="package"' + (curScope === 'package' ? ' selected' : '') + '>Selalu Package (--user 0)</option>' +
          '<option value="both"' + (curScope === 'both' ? ' selected' : '') + '>Keduanya (--uid &amp; --user 0)</option>' +
          '</select></div>' +
          '<div class="field"><label>Pilih Cepat Izin Android / HyperOS</label>' +
          '<div class="chip-list" id="stOpChips">' +
          Presets.APPOPS_CHIPS.map(
            (c) =>
              '<button type="button" class="op-chip ' +
              (curOps.includes(c.op) ? 'active' : '') +
              '" data-op="' +
              escHtml(c.op) +
              '">' +
              escHtml(c.label) +
              '</button>'
          ).join('') +
          '</div></div>' +
          '<div class="field"><label>Daftar Ops (dipisah koma atau baris baru)</label>' +
          '<textarea class="textarea" id="stOpsText" style="min-height:70px">' +
          escHtml(curOps.join(', ')) +
          '</textarea></div>';
      }
    } else if (s.type === 'install_apk') {
      const postDelay = p.post_delay === undefined ? 2 : p.post_delay;
      fieldsHtml +=
        '<div class="field">' +
        '<label>Path File APK</label>' +
        '<div class="input-row">' +
        '<input type="text" class="input" id="stApkPath" value="' +
        escHtml(p.apk_path || '') +
        '" placeholder="/storage/emulated/0/Download/app.apk" />' +
        '<button type="button" class="btn btn-tonal btn-sm" id="btnPickApk">' +
        Icons.svg('folder', 15) +
        '<span>Cari</span></button>' +
        '</div>' +
        '</div>' +
        '<div class="toggle-row"><div><div class="toggle-title">Replace existing (-r)</div></div>' +
        '<label class="switch"><input type="checkbox" id="stApkReplace" ' +
        (p.replace !== false ? 'checked' : '') +
        ' /><span class="slider"></span></label></div>' +
        '<div class="toggle-row"><div><div class="toggle-title">Auto-grant runtime permissions (-g)</div><div class="toggle-sub">Langsung izinkan semua runtime permissions saat install</div></div>' +
        '<label class="switch"><input type="checkbox" id="stApkGrant" ' +
        (p.grant_permissions ? 'checked' : '') +
        ' /><span class="slider"></span></label></div>' +
        '<div class="toggle-row"><div><div class="toggle-title">Izinkan downgrade (-d)</div></div>' +
        '<label class="switch"><input type="checkbox" id="stApkDowngrade" ' +
        (p.allow_downgrade ? 'checked' : '') +
        ' /><span class="slider"></span></label></div>' +
        '<div class="field"><label>Jeda setelah install (detik, cegah HyperOS reset izin)</label>' +
        '<input type="number" min="0" max="15" class="input" id="stApkDelay" value="' +
        escHtml(postDelay) +
        '" /></div>';
    } else if (s.type === 'delay') {
      fieldsHtml +=
        '<div class="field">' +
        '<label>Durasi Tunggu (detik)</label>' +
        '<input type="number" step="0.5" min="0.1" class="input" id="stDelay" value="' +
        escHtml(p.seconds || 2) +
        '" />' +
        '</div>';
    }

    fieldsHtml +=
      '<div class="toggle-row">' +
      '<div><div class="toggle-title">Lanjut jika step ini error</div><div class="toggle-sub">Berguna untuk Force Stop / Uninstall jika app belum terinstal</div></div>' +
      '<label class="switch"><input type="checkbox" id="stContErr" ' +
      (s.continue_on_error ? 'checked' : '') +
      ' /><span class="slider"></span></label>' +
      '</div>' +
      '<div class="field" style="margin-bottom:0">' +
      '<label>Preview Shell Command</label>' +
      '<div class="terminal" id="stCmdPreview" style="max-height:130px"></div>' +
      '</div>';

    body.innerHTML = fieldsHtml;

    const updatePreview = () => {
      syncStepDraftFromForm();
      const box = document.getElementById('stCustomPermsBox');
      const chkAll = document.getElementById('stGrantAll');
      if (box && chkAll) {
        box.style.display = chkAll.checked ? 'none' : 'block';
      }
      document.getElementById('stCmdPreview').textContent = Compiler.renderStepCommand(state.editingStepDraft);
    };

    body.querySelectorAll('input, textarea, select').forEach((el) => {
      el.addEventListener('input', updatePreview);
      el.addEventListener('change', updatePreview);
    });

    const pickAppBtn = document.getElementById('btnPickApp');
    if (pickAppBtn) {
      pickAppBtn.onclick = () =>
        openAppPicker((pkg) => {
          document.getElementById('stPkg').value = pkg;
          const lbl = document.getElementById('stLabel');
          if (!lbl.value || lbl.value === preset.defaultLabel) {
            lbl.value = preset.shortName + ' ' + pkg;
          }
          updatePreview();
        });
    }

    const pickApkBtn = document.getElementById('btnPickApk');
    if (pickApkBtn) {
      pickApkBtn.onclick = () =>
        openApkPicker((path) => {
          document.getElementById('stApkPath').value = path;
          const lbl = document.getElementById('stLabel');
          if (!lbl.value || lbl.value === preset.defaultLabel) {
            lbl.value = 'Install ' + path.split('/').pop();
          }
          updatePreview();
        });
    }

    const chipsWrap = document.getElementById('stOpChips');
    if (chipsWrap) {
      chipsWrap.querySelectorAll('.op-chip').forEach((chip) => {
        chip.onclick = () => {
          const op = chip.getAttribute('data-op');
          const txtEl = document.getElementById('stOpsText');
          const cur = txtEl.value
            .split(/[,\n]+/)
            .map((x) => x.trim())
            .filter(Boolean);
          const idx = cur.indexOf(op);
          if (idx >= 0) {
            cur.splice(idx, 1);
            chip.classList.remove('active');
          } else {
            cur.push(op);
            chip.classList.add('active');
          }
          txtEl.value = cur.join(', ');
          updatePreview();
        };
      });
    }

    const permChipsWrap = document.getElementById('stPermChips');
    if (permChipsWrap) {
      permChipsWrap.querySelectorAll('.op-chip').forEach((chip) => {
        chip.onclick = () => {
          const perm = chip.getAttribute('data-perm');
          const txtEl = document.getElementById('stPermsText');
          const cur = txtEl.value
            .split(/[,\n]+/)
            .map((x) => x.trim())
            .filter(Boolean);
          const idx = cur.indexOf(perm);
          if (idx >= 0) {
            cur.splice(idx, 1);
            chip.classList.remove('active');
          } else {
            cur.push(perm);
            chip.classList.add('active');
          }
          txtEl.value = cur.join(', ');
          updatePreview();
        };
      });
    }

    updatePreview();
  }

  function syncStepDraftFromForm() {
    const s = state.editingStepDraft;
    if (!s) return;
    const val = (id) => {
      const el = document.getElementById(id);
      return el ? el.value : '';
    };
    const chk = (id) => {
      const el = document.getElementById(id);
      return el ? el.checked : false;
    };

    s.label = val('stLabel').trim() || Presets.getPreset(s.type).defaultLabel;
    s.continue_on_error = chk('stContErr');

    if (s.type === 'shell') {
      s.params = { command: val('stCmd'), timeout: Number(val('stTimeout')) || 0 };
    } else if (['force_stop', 'clear_data', 'launch_app'].includes(s.type)) {
      s.params = { package: val('stPkg').trim() };
    } else if (s.type === 'uninstall_app') {
      s.params = { package: val('stPkg').trim(), keep_data: chk('stKeepData') };
    } else if (s.type === 'toggle_app') {
      s.params = { package: val('stPkg').trim(), state: val('stToggleState') || 'disable' };
    } else if (s.type === 'grant_perms') {
      const perms = val('stPermsText')
        .split(/[,\n]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      s.params = { package: val('stPkg').trim(), grant_all: chk('stGrantAll'), permissions: perms };
    } else if (s.type === 'appops') {
      const ops = val('stOpsText')
        .split(/[,\n]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      s.params = {
        package: val('stPkg').trim(),
        mode: val('stOpMode') || 'allow',
        scope: val('stOpScope') || 'auto',
        ops,
      };
    } else if (s.type === 'install_apk') {
      s.params = {
        apk_path: val('stApkPath').trim(),
        replace: chk('stApkReplace'),
        grant_permissions: chk('stApkGrant'),
        allow_downgrade: chk('stApkDowngrade'),
        post_delay: Number(val('stApkDelay')) || 0,
      };
    } else if (s.type === 'delay') {
      s.params = { seconds: Number(val('stDelay')) || 1 };
    }
  }

  document.getElementById('btnSaveStep').onclick = () => {
    syncStepDraftFromForm();
    if (state.editingStepIndex >= 0) {
      state.editingMacro.steps[state.editingStepIndex] = state.editingStepDraft;
    } else {
      state.editingMacro.steps.push(state.editingStepDraft);
    }
    closeSheet('stepSheet');
    renderEditorSteps();
  };

  // ---- App & APK Picker ----
  async function openAppPicker(onSelect) {
    document.getElementById('pickerTitle').textContent = 'Pilih Paket Aplikasi';
    document.getElementById('pickerSearch').value = '';
    document.getElementById('pickerList').innerHTML =
      '<div style="padding:14px;color:var(--md-on-surface-variant)">Memuat daftar aplikasi...</div>';
    state.pickerCallback = onSelect;
    openSheet('pickerSheet');

    if (!state.appsCache) {
      const res = await Bridge.ksuCmd(['list-apps']);
      state.appsCache = (res.stdout || '')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [pkg, kind] = line.split('\t');
          return { value: pkg, badge: kind === 'system' ? 'System' : 'User' };
        });
    }
    state.pickerItems = state.appsCache;
    renderPickerItems('');
  }

  async function openApkPicker(onSelect) {
    document.getElementById('pickerTitle').textContent = 'APK di /Download';
    document.getElementById('pickerSearch').value = '';
    document.getElementById('pickerList').innerHTML =
      '<div style="padding:14px;color:var(--md-on-surface-variant)">Mencari file .apk...</div>';
    state.pickerCallback = onSelect;
    openSheet('pickerSheet');

    const res = await Bridge.ksuCmd(['list-apks', '/storage/emulated/0/Download']);
    state.pickerItems = (res.stdout || '')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((path) => ({ value: path, badge: 'APK' }));
    renderPickerItems('');
  }

  function renderPickerItems(query) {
    const q = String(query || '').toLowerCase().trim();
    const filtered = state.pickerItems
      .filter((it) => !q || it.value.toLowerCase().includes(q))
      .slice(0, 120);
    const list = document.getElementById('pickerList');
    if (!filtered.length) {
      list.innerHTML =
        '<div style="padding:18px;text-align:center;color:var(--md-on-surface-variant)">Tidak ditemukan</div>';
      return;
    }
    list.innerHTML = filtered
      .map(
        (it) =>
          '<button type="button" class="picker-item" data-val="' +
          escHtml(it.value) +
          '"><span>' +
          escHtml(it.value) +
          '</span><span class="pill">' +
          escHtml(it.badge) +
          '</span></button>'
      )
      .join('');
    list.querySelectorAll('.picker-item').forEach((btn) => {
      btn.onclick = () => {
        const val = btn.getAttribute('data-val');
        closeSheet('pickerSheet');
        if (state.pickerCallback) state.pickerCallback(val);
      };
    });
  }

  document.getElementById('pickerSearch').addEventListener('input', (e) => {
    renderPickerItems(e.target.value);
  });

  // ---- Save Macro & Preview Script ----
  function syncMacroFromEditor() {
    const m = state.editingMacro;
    m.name = document.getElementById('edName').value.trim();
    m.description = document.getElementById('edDesc').value.trim();
    m.stop_on_error = document.getElementById('edStopOnError').checked;
    m.run_on_boot = document.getElementById('edRunOnBoot').checked;
    m.icon = Icons.normalizeIconKey(m.icon);
    if (!m.id) {
      m.id = Compiler.sanitizeId(m.name);
    }
    return m;
  }

  async function saveMacroObject(macro) {
    const id = Compiler.sanitizeId(macro.id || macro.name);
    macro.id = id;
    macro.icon = Icons.normalizeIconKey(macro.icon);
    const jsonText = JSON.stringify(macro, null, 2) + '\n';
    const metaText = Compiler.compileMacroMeta(macro);
    const scriptText = Compiler.compileMacroScript(macro);

    await Bridge.writeFile('macros/' + id + '.json', jsonText);
    await Bridge.writeFile('macros/' + id + '.meta', metaText);
    await Bridge.writeFile('scripts/' + id + '.sh', scriptText);
  }

  document.getElementById('btnEditorSave').onclick = async () => {
    const m = syncMacroFromEditor();
    if (!m.name) {
      notify('Nama macro tidak boleh kosong');
      return;
    }
    try {
      await saveMacroObject(m);
      closeEditor();
      notify('Macro "' + m.name + '" tersimpan');
      await refreshAll();
    } catch (e) {
      notify('Gagal menyimpan: ' + e.message);
    }
  };

  document.getElementById('btnPreviewScript').onclick = () => {
    const m = syncMacroFromEditor();
    document.getElementById('consoleTitle').innerHTML =
      Icons.svg('code', 18) + '<span>Preview Script</span>';
    document.getElementById('consoleMeta').innerHTML =
      '<span class="pill accent">scripts/' + escHtml(m.id || 'macro') + '.sh</span>';
    document.getElementById('consoleOutput').textContent = Compiler.compileMacroScript(m);
    openSheet('consoleSheet');
  };

  document.getElementById('btnEditorClose').onclick = closeEditor;
  document.getElementById('btnAddStep').onclick = openPresetPicker;

  // ---- Logs ----
  async function loadLogs() {
    const res = await Bridge.ksuCmd(['logs', 'list']);
    const items = [];
    if (res.errno === 0 && res.stdout.trim()) {
      res.stdout
        .trim()
        .split('\n')
        .forEach((line) => {
          const cols = line.split('\t');
          if (!cols[0]) return;
          items.push({
            filename: cols[0],
            macro: cols[1] || cols[0],
            rc: cols[2] || '?',
            source: cols[3] || 'cli',
            started: cols[4] || '',
            size: Number(cols[5]) || 0,
          });
        });
    }
    state.logs = items;
    const wrap = document.getElementById('logsList');
    if (!items.length) {
      wrap.innerHTML =
        '<div class="card empty-state"><div class="empty-ic">' +
        Icons.svg('file_text', 24) +
        '</div><div>Belum ada log eksekusi.</div></div>';
      return;
    }
    wrap.innerHTML = items
      .map(
        (l) =>
          '<div class="card log-card" data-fn="' +
          escHtml(l.filename) +
          '">' +
          '<div style="min-width:0">' +
          '<div style="font-weight:600;font-size:14.5px">' +
          escHtml(l.macro) +
          '</div>' +
          '<div style="font-size:12px;color:var(--md-on-surface-variant);margin-top:3px">' +
          escHtml(l.started) +
          ' • via ' +
          escHtml(l.source) +
          '</div>' +
          '</div>' +
          '<span class="pill ' +
          (l.rc === '0' ? 'ok' : 'err') +
          '">' +
          (l.rc === '0' ? Icons.svg('check', 12) + ' OK' : Icons.svg('close', 12) + ' ' + escHtml(l.rc)) +
          '</span>' +
          '</div>'
      )
      .join('');

    wrap.querySelectorAll('.log-card').forEach((card) => {
      card.onclick = async () => {
        const fn = card.getAttribute('data-fn');
        const r = await Bridge.ksuCmd(['logs', 'read', fn]);
        document.getElementById('consoleTitle').innerHTML =
          Icons.svg('file_text', 18) + '<span>' + escHtml(fn) + '</span>';
        document.getElementById('consoleMeta').innerHTML = '';
        document.getElementById('consoleOutput').textContent = r.stdout || r.stderr || '(kosong)';
        openSheet('consoleSheet');
      };
    });
  }

  document.getElementById('btnClearLogs').onclick = async () => {
    if (!confirm('Hapus semua file log?')) return;
    await Bridge.ksuCmd(['logs', 'clear']);
    notify('Semua log dihapus');
    loadLogs();
  };

  // ---- Import (.macro / .json) & Export ----
  async function processImportText(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (e) {
      throw new Error('JSON tidak valid: ' + e.message);
    }

    if (parsed && Array.isArray(parsed.macros)) {
      let count = 0;
      for (const m of parsed.macros) {
        if (m && m.name && Array.isArray(m.steps)) {
          await saveMacroObject(m);
          count++;
        }
      }
      await refreshAll();
      notify('Berhasil import ' + count + ' macro dari backup');
      return;
    }

    if (parsed && (parsed.macro || Array.isArray(parsed.m_actionList))) {
      const imported = Compiler.importMacroDroid(parsed);
      openEditor(imported, true);
      notify('MacroDroid "' + imported.name + '" dikonversi (' + imported.steps.length + ' step)');
      return;
    }

    if (parsed && parsed.name && Array.isArray(parsed.steps)) {
      openEditor(parsed, true);
      notify('Macro "' + parsed.name + '" dimuat');
      return;
    }

    throw new Error('Format file tidak dikenali.');
  }

  const fileInput = document.getElementById('hiddenFileInput');
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await processImportText(text);
    } catch (err) {
      notify('Import gagal: ' + err.message);
    }
  });

  document.getElementById('fabImport').onclick = () => fileInput.click();
  document.getElementById('btnImportFile').onclick = () => fileInput.click();
  document.getElementById('btnImportPaste').onclick = () => {
    document.getElementById('pasteInput').value = '';
    openSheet('pasteSheet');
  };
  document.getElementById('btnConfirmPaste').onclick = async () => {
    const raw = document.getElementById('pasteInput').value.trim();
    if (!raw) return;
    try {
      closeSheet('pasteSheet');
      await processImportText(raw);
    } catch (err) {
      notify('Import gagal: ' + err.message);
    }
  };

  document.getElementById('btnExportAll').onclick = async () => {
    try {
      const all = [];
      for (const m of state.macros) {
        try {
          const txt = await Bridge.readFile('macros/' + m.id + '.json');
          all.push(JSON.parse(txt));
        } catch (_) {}
      }
      const bundle = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), macros: all }, null, 2);
      const b64 = Bridge.toBase64(bundle);
      const dest = '/storage/emulated/0/Download/ksu-macro-backup-' + Date.now() + '.json';
      if (Bridge.isKsuEnv()) {
        const res = await Bridge.exec(
          "printf '%s' '" + b64 + "' | (base64 -d 2>/dev/null || busybox base64 -d) > '" + dest + "'"
        );
        if (res.errno !== 0) throw new Error(res.stderr || 'Gagal menulis backup');
        notify('Backup disimpan ke ' + dest);
      } else {
        document.getElementById('consoleTitle').innerHTML =
          Icons.svg('download', 18) + '<span>Backup JSON (' + all.length + ' macro)</span>';
        document.getElementById('consoleMeta').innerHTML = '';
        document.getElementById('consoleOutput').textContent = bundle;
        openSheet('consoleSheet');
      }
    } catch (e) {
      notify('Export gagal: ' + e.message);
    }
  };

  // ---- Settings & Bridge Actions ----
  async function handleInstallBridge() {
    notify('Menginstal KSU Macro Bridge APK...');
    const res = await Bridge.ksuCmd(['install-bridge']);
    if (res.errno === 0) {
      notify('Bridge APK terinstal. Aktifkan Superuser di KernelSU Manager.');
      await loadStatus();
    } else {
      notify('Gagal install Bridge: ' + (res.stderr || res.stdout));
    }
  }

  async function handleGrantBridge() {
    const res = await Bridge.ksuCmd(['grant-bridge']);
    if (res.errno === 0) {
      notify('Izin HyperOS shortcut & notifikasi diaktifkan');
      await loadStatus();
    } else {
      notify('Gagal grant izin: ' + (res.stderr || res.stdout));
    }
  }

  document.getElementById('btnInstallBridge').onclick = handleInstallBridge;
  document.getElementById('btnGrantBridge').onclick = handleGrantBridge;
  document.getElementById('btnOpenBridge').onclick = async () => {
    const res = await Bridge.ksuCmd(['open-bridge']);
    if (res.errno !== 0) notify('Gagal membuka Bridge APK: ' + (res.stderr || res.stdout));
  };

  document.getElementById('btnSaveConfig').onclick = async () => {
    const maxLogs = Math.max(5, Math.min(200, Number(document.getElementById('cfgMaxLogs').value) || 30));
    const defMode = document.getElementById('cfgDefaultMode').value === 'background' ? 'background' : 'popup';
    const content = 'MAX_LOGS=' + maxLogs + '\nDEFAULT_EXEC_MODE=' + defMode + '\n';
    try {
      await Bridge.writeFile('config.env', content);
      notify('Pengaturan disimpan');
      await loadStatus();
    } catch (e) {
      notify('Gagal menyimpan pengaturan: ' + e.message);
    }
  };

  document.getElementById('btnCopyConsole').onclick = async () => {
    const txt = document.getElementById('consoleOutput').textContent || '';
    try {
      await navigator.clipboard.writeText(txt);
      notify('Output disalin ke clipboard');
    } catch (_) {
      notify('Tidak bisa menyalin otomatis di WebView ini');
    }
  };

  document.getElementById('fabNew').onclick = openNewMacro;
  document.getElementById('btnRefresh').onclick = refreshAll;

  async function refreshAll() {
    await Promise.all([loadStatus(), loadMacros()]);
  }

  hydrateStaticIcons();
  initAppearance();
  refreshAll();
})();
