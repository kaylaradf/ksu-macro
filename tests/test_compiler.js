#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const compiler = require(path.join(rootDir, 'module/webroot/compiler.js'));
const presets = require(path.join(rootDir, 'module/webroot/presets.js'));

// 1. Test MacroDroid .macro import using user's actual gspaces_(2).macro
const gspacesPath = '/home/antigravity/upload/98bdd672-62bf-48f2-ba9b-a98ec6dd8771/gspaces_(2).macro';
if (fs.existsSync(gspacesPath)) {
  const raw = fs.readFileSync(gspacesPath, 'utf8');
  const imported = compiler.importMacroDroid(raw);
  assert.strictEqual(imported.id, 'gspaces');
  assert.strictEqual(imported.steps.length, 6, 'Should deduplicate Kill+Close and convert all actions to 6 clean steps');
  assert.strictEqual(imported.steps[0].type, 'force_stop');
  assert.strictEqual(imported.steps[0].params.package, 'com.gspace.android');
  assert.strictEqual(imported.steps[1].type, 'clear_data');
  assert.strictEqual(imported.steps[2].type, 'uninstall_app');
  assert.strictEqual(imported.steps[3].type, 'install_apk');
  assert.strictEqual(imported.steps[3].params.apk_path, '/storage/emulated/0/Download/gspace.apk');
  assert.strictEqual(imported.steps[4].type, 'appops');
  assert.deepStrictEqual(imported.steps[4].params.ops, ['REQUEST_INSTALL_PACKAGES']);
  assert.strictEqual(imported.steps[5].type, 'appops');
  assert.deepStrictEqual(imported.steps[5].params.ops, [
    '10022',
    'GET_INSTALLED_APPS',
    'QUERY_ALL_PACKAGES',
    'SYSTEM_ALERT_WINDOW',
    '10021',
  ]);

  const script = compiler.compileMacroScript(imported);
  assert(!script.includes('su -c'), 'Should unwrap redundant nested su -c');
  execFileSync('sh', ['-n'], { input: script });
  console.log('✓ MacroDroid gspaces_(2).macro import & sh -n validation passed');
}

// 2. Test all preset types + tricky characters (single quotes, spaces, dollar signs)
const kitchenSink = {
  id: 'all_presets_test',
  name: "All Presets 'Quoted' $Test",
  icon: '🛠️',
  color: '#10B981',
  exec_mode: 'background',
  stop_on_error: true,
  run_on_boot: false,
  steps: [
    { id: '1', type: 'shell', label: "Echo 'quoted'", enabled: true, params: { command: "echo 'hi' && echo \"$HOME\"", timeout: 5 } },
    { id: '2', type: 'force_stop', label: 'Stop', enabled: true, params: { package: 'com.example.app' } },
    { id: '3', type: 'clear_data', label: 'Clear', enabled: true, params: { package: 'com.example.app' } },
    { id: '4', type: 'uninstall_app', label: 'Uninstall', enabled: true, params: { package: 'com.example.app', keep_data: true } },
    { id: '5', type: 'install_apk', label: 'Install', enabled: true, params: { apk_path: "/storage/emulated/0/Download/my 'app' v1.apk", replace: true, grant_permissions: true, allow_downgrade: true, post_delay: 2 } },
    { id: '5b', type: 'grant_perms', label: 'Grant All', enabled: true, params: { package: 'com.example.app', grant_all: true, permissions: [] } },
    { id: '5c', type: 'grant_perms', label: 'Grant Specific', enabled: true, params: { package: 'com.example.app', grant_all: false, permissions: ['android.permission.POST_NOTIFICATIONS'] } },
    { id: '6', type: 'appops', label: 'AppOps', enabled: true, params: { package: 'com.example.app', mode: 'allow', scope: 'auto', ops: ['REQUEST_INSTALL_PACKAGES', 'SYSTEM_ALERT_WINDOW', '10022'] } },
    { id: '7', type: 'launch_app', label: 'Launch', enabled: true, params: { package: 'com.example.app' } },
    { id: '8', type: 'toggle_app', label: 'Disable', enabled: true, params: { package: 'com.example.app', state: 'disable' } },
    { id: '9', type: 'toggle_app', label: 'Enable', enabled: true, params: { package: 'com.example.app', state: 'enable' } },
    { id: '10', type: 'delay', label: 'Wait', enabled: true, params: { seconds: 0.5 } },
    { id: '11', type: 'shell', label: 'Disabled step', enabled: false, params: { command: 'exit 99' } },
  ],
};

const meta = compiler.compileMacroMeta(kitchenSink);
assert(meta.includes('STEP_COUNT=12'), 'Disabled step should not be counted in STEP_COUNT');
assert(meta.includes('EXEC_MODE=background'), 'EXEC_MODE should be background');

const fullScript = compiler.compileMacroScript(kitchenSink);
assert(!fullScript.includes('exit 99'), 'Disabled step should not be compiled into script');
assert(fullScript.includes('--uid'), 'UID-scoped Android appops must use --uid');
assert(fullScript.includes('appops write-settings'), 'AppOps step must flush with appops write-settings');
assert(fullScript.includes('com.android.permission.GET_INSTALLED_APPS'), '10022 should also grant HyperOS GET_INSTALLED_APPS');
execFileSync('sh', ['-n'], { input: fullScript });
console.log('✓ All ' + presets.STEP_PRESETS.length + ' preset types compiled & passed sh -n');
console.log('ALL COMPILER TESTS PASSED!');
