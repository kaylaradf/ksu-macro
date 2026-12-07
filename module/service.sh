#!/system/bin/sh
# KSU Macro Boot Service (service.sh)

MODDIR="${0%/*}"
KSUMACRO="$MODDIR/bin/ksumacro"
BRIDGE_PKG="com.ksumacro.bridge"

# Wait for Android boot completion
_tries=0
while [ "$(getprop sys.boot_completed 2>/dev/null)" != "1" ] && [ "$_tries" -lt 120 ]; do
    sleep 1
    _tries=$((_tries + 1))
done

# Give PackageManager & storage a brief moment to settle
sleep 3

# Ensure Bridge APK is installed if missing (e.g. after recovery flash)
if command -v pm >/dev/null 2>&1; then
    if ! pm path "$BRIDGE_PKG" >/dev/null 2>&1; then
        "$KSUMACRO" install-bridge >/dev/null 2>&1 || true
    else
        # Re-apply HyperOS shortcut & background popup permissions silently
        "$KSUMACRO" grant-bridge >/dev/null 2>&1 || true
    fi
fi

# Run any macros flagged RUN_ON_BOOT=1
"$KSUMACRO" run-boot >/dev/null 2>&1 &
