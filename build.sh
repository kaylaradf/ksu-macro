#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
BRIDGE_DIR="$ROOT_DIR/bridge-app"
MODULE_DIR="$ROOT_DIR/module"
DIST_DIR="$ROOT_DIR/dist"
KEYSTORE="$BRIDGE_DIR/ksu-macro-release.jks"
KS_PASS="${KSU_MACRO_KS_PASS:-ksumacro123}"

export ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

VERSION="$(awk -F= '/^version=/{print $2}' "$MODULE_DIR/module.prop" | tr -d '\r')"
ZIP_OUT="$DIST_DIR/ksu-macro-${VERSION}.zip"
APK_OUT="$DIST_DIR/ksu-macro-bridge.apk"

echo "=== [1/4] Checking release signing keystore ==="
if [ ! -f "$KEYSTORE" ]; then
    keytool -genkeypair -v \
        -keystore "$KEYSTORE" \
        -storepass "$KS_PASS" \
        -keypass "$KS_PASS" \
        -alias ksumacro \
        -keyalg RSA \
        -keysize 2048 \
        -validity 10000 \
        -dname "CN=KSU Macro Bridge, OU=KernelSU, O=KSU Macro, L=Local, ST=Local, C=ID"
fi

echo "=== [2/4] Building KSU Macro Bridge APK ==="
(
    cd "$BRIDGE_DIR"
    KSU_MACRO_KS_PASS="$KS_PASS" gradle assembleRelease --no-daemon
)

BUILT_APK="$BRIDGE_DIR/app/build/outputs/apk/release/app-release.apk"
if [ ! -f "$BUILT_APK" ]; then
    echo "ERROR: Expected APK not found at $BUILT_APK" >&2
    exit 1
fi

mkdir -p "$MODULE_DIR/apk" "$DIST_DIR"
cp "$BUILT_APK" "$MODULE_DIR/apk/ksu-macro-bridge.apk"
cp "$BUILT_APK" "$APK_OUT"

echo "=== [3/4] Validating module shell scripts & permissions ==="
chmod 0755 \
    "$MODULE_DIR/bin/ksumacro" \
    "$MODULE_DIR/system/bin/ksumacro" \
    "$MODULE_DIR/customize.sh" \
    "$MODULE_DIR/service.sh" \
    "$MODULE_DIR/action.sh" \
    "$MODULE_DIR/uninstall.sh"

for s in \
    "$MODULE_DIR/bin/ksumacro" \
    "$MODULE_DIR/system/bin/ksumacro" \
    "$MODULE_DIR/customize.sh" \
    "$MODULE_DIR/service.sh" \
    "$MODULE_DIR/action.sh" \
    "$MODULE_DIR/uninstall.sh" \
    "$MODULE_DIR/defaults/"*.sh; do
    [ -f "$s" ] || continue
    sh -n "$s"
done
echo "All module shell scripts passed sh -n."

echo "=== [4/4] Packaging KernelSU Module ZIP ==="
rm -f "$ZIP_OUT"
(
    cd "$MODULE_DIR"
    zip -r9 "$ZIP_OUT" . \
        -x '*.DS_Store' \
        -x '*/.DS_Store'
)

echo ""
echo "Build complete!"
ls -lh "$APK_OUT" "$ZIP_OUT"
