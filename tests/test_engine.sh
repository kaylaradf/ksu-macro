#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
KSUMACRO="$ROOT_DIR/module/bin/ksumacro"

TMP_DATA="$(mktemp -d)"
trap 'rm -rf "$TMP_DATA"' EXIT

export KSU_MACRO_DATA_DIR="$TMP_DATA"
export KSU_MACRO_MOD_DIR="$ROOT_DIR/module"

fail() {
    echo "FAIL: $*" >&2
    exit 1
}

assert_contains() {
    local hay="$1"
    local needle="$2"
    local msg="$3"
    if ! printf '%s' "$hay" | grep -Fq "$needle"; then
        fail "$msg (expected '$needle' in output)"
    fi
}

echo "1. Testing path/id validation..."
if sh "$KSUMACRO" get-meta "../etc/passwd" >/dev/null 2>&1; then
    fail "get-meta should reject path traversal"
fi
if sh "$KSUMACRO" write-b64 "../evil.sh" write "YWJj" >/dev/null 2>&1; then
    fail "write-b64 should reject path traversal"
fi
if sh "$KSUMACRO" write-b64 "other/file.txt" write "YWJj" >/dev/null 2>&1; then
    fail "write-b64 should reject disallowed directory"
fi

echo "2. Testing write-b64 / read-b64 round-trip with Unicode & emoji..."
ORIG="NAME=Test 🚀 Macro
EXEC_MODE=popup
ICON=🚀
COLOR=#6366F1
STEP_COUNT=2
RUN_ON_BOOT=1
"
B64="$(printf '%s' "$ORIG" | base64 | tr -d '\r\n')"
sh "$KSUMACRO" write-b64 "macros/demo.meta" write "$B64" >/dev/null
READ_BACK="$(sh "$KSUMACRO" read-b64 "macros/demo.meta" | base64 -d)"
# Compare stripping trailing newline normalization
[ "${READ_BACK%$'\n'}" = "${ORIG%$'\n'}" ] || fail "read-b64 mismatch"

echo "3. Testing list & get-meta..."
META_OUT="$(sh "$KSUMACRO" get-meta demo)"
assert_contains "$META_OUT" "EXEC_MODE=popup" "get-meta should return EXEC_MODE"
LIST_OUT="$(sh "$KSUMACRO" list)"
assert_contains "$LIST_OUT" "demo" "list should include demo"
assert_contains "$LIST_OUT" "Test 🚀 Macro" "list should include macro name"

echo "4. Testing compiled macro execution with --stream, continue_on_error, and stop_on_error..."
node -e '
const fs = require("fs");
const compiler = require(process.argv[1]);
const macroOk = {
  id: "demo",
  name: "Demo Run",
  icon: "⚡",
  color: "#6366F1",
  exec_mode: "popup",
  stop_on_error: true,
  run_on_boot: true,
  steps: [
    { id: "s1", type: "shell", label: "Echo hello", enabled: true, continue_on_error: false, params: { command: "echo HELLO_STEP_1" } },
    { id: "s2", type: "shell", label: "Allowed failure", enabled: true, continue_on_error: true, params: { command: "echo WILL_FAIL; exit 7" } },
    { id: "s3", type: "shell", label: "Final echo", enabled: true, continue_on_error: false, params: { command: "echo AFTER_ALLOWED_FAIL" } }
  ]
};
fs.writeFileSync(process.argv[2] + "/macros/demo.json", JSON.stringify(macroOk));
fs.writeFileSync(process.argv[2] + "/macros/demo.meta", compiler.compileMacroMeta(macroOk));
fs.writeFileSync(process.argv[2] + "/scripts/demo.sh", compiler.compileMacroScript(macroOk));

const macroFail = {
  id: "failfast",
  name: "Fail Fast",
  icon: "🛑",
  color: "#EF4444",
  exec_mode: "background",
  stop_on_error: true,
  run_on_boot: false,
  steps: [
    { id: "s1", type: "shell", label: "Step 1 fail", enabled: true, continue_on_error: false, params: { command: "echo BOOM; exit 42" } },
    { id: "s2", type: "shell", label: "Should not run", enabled: true, continue_on_error: false, params: { command: "echo NEVER_SEEN" } }
  ]
};
fs.writeFileSync(process.argv[2] + "/macros/failfast.json", JSON.stringify(macroFail));
fs.writeFileSync(process.argv[2] + "/macros/failfast.meta", compiler.compileMacroMeta(macroFail));
fs.writeFileSync(process.argv[2] + "/scripts/failfast.sh", compiler.compileMacroScript(macroFail));
' "$ROOT_DIR/module/webroot/compiler.js" "$TMP_DATA"

STREAM_OUT="$(sh "$KSUMACRO" run demo --stream --source test)"
assert_contains "$STREAM_OUT" "@@START demo 3 Demo Run" "missing @@START"
assert_contains "$STREAM_OUT" "@@STEP 1 3 Echo hello" "missing @@STEP 1"
assert_contains "$STREAM_OUT" "HELLO_STEP_1" "missing step 1 output"
assert_contains "$STREAM_OUT" "@@STEP_END 2 3 7" "step 2 should report real exit code 7"
assert_contains "$STREAM_OUT" "AFTER_ALLOWED_FAIL" "step 3 should run after continue_on_error step 2"
assert_contains "$STREAM_OUT" "@@DONE 0 " "overall run should succeed (exit 0)"

set +e
FAIL_OUT="$(sh "$KSUMACRO" run failfast --stream --source test)"
FAIL_RC=$?
set -e
[ "$FAIL_RC" -eq 42 ] || fail "Expected exit code 42 from failfast, got $FAIL_RC"
assert_contains "$FAIL_OUT" "BOOM" "missing BOOM output"
if printf '%s' "$FAIL_OUT" | grep -Fq "NEVER_SEEN"; then
    fail "step 2 should NOT have executed after stop_on_error failure"
fi
assert_contains "$FAIL_OUT" "@@DONE 42 " "missing @@DONE 42"

echo "5. Testing logs list / read / clear & delete..."
LOGS_LIST="$(sh "$KSUMACRO" logs list)"
assert_contains "$LOGS_LIST" "Demo Run" "logs list should include Demo Run"
assert_contains "$LOGS_LIST" "Fail Fast" "logs list should include Fail Fast"
FIRST_LOG="$(printf '%s\n' "$LOGS_LIST" | head -n 1 | cut -f1)"
LOG_BODY="$(sh "$KSUMACRO" logs read "$FIRST_LOG")"
assert_contains "$LOG_BODY" "=== KSU Macro Execution Log ===" "log body header missing"

sh "$KSUMACRO" logs clear >/dev/null
[ -z "$(sh "$KSUMACRO" logs list)" ] || fail "logs list should be empty after clear"

sh "$KSUMACRO" delete failfast >/dev/null
if sh "$KSUMACRO" get-meta failfast >/dev/null 2>&1; then
    fail "failfast should be deleted"
fi

echo "6. Testing run-boot..."
sh "$KSUMACRO" run-boot
BOOT_LOGS="$(sh "$KSUMACRO" logs list)"
assert_contains "$BOOT_LOGS" "boot" "run-boot should execute RUN_ON_BOOT=1 macro"

echo "ALL ENGINE TESTS PASSED!"
