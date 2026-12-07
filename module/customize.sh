#!/system/bin/sh
# KSU Macro Installer (customize.sh)

SKIPUNZIP=0

DATA_DIR="/data/adb/ksu_macros"
BRIDGE_PKG="com.ksumacro.bridge"

ui_print "*************************************"
ui_print "        KSU Macro Installer          "
ui_print "*************************************"

ui_print "- Setting executable permissions..."
chmod 0755 "$MODPATH/bin/ksumacro"
chmod 0755 "$MODPATH/system/bin/ksumacro"
chmod 0755 "$MODPATH/service.sh"
chmod 0755 "$MODPATH/action.sh"
chmod 0755 "$MODPATH/uninstall.sh" 2>/dev/null || true

ui_print "- Initializing persistent storage at $DATA_DIR..."
mkdir -p "$DATA_DIR/macros" "$DATA_DIR/scripts" "$DATA_DIR/logs"

if [ ! -f "$DATA_DIR/config.env" ]; then
    cat > "$DATA_DIR/config.env" << 'EOF'
MAX_LOGS=30
DEFAULT_EXEC_MODE=popup
EOF
fi

# Seed default gspaces example macro only on fresh install (when no macros exist yet)
if [ -z "$(ls -A "$DATA_DIR/macros" 2>/dev/null)" ] && [ -f "$MODPATH/defaults/gspaces.json" ]; then
    ui_print "- Seeding example macro: Reset Gspace (gspaces)..."
    cp "$MODPATH/defaults/gspaces.json" "$DATA_DIR/macros/gspaces.json"
    cp "$MODPATH/defaults/gspaces.meta" "$DATA_DIR/macros/gspaces.meta"
    cp "$MODPATH/defaults/gspaces.sh"   "$DATA_DIR/scripts/gspaces.sh"
    chmod 0700 "$DATA_DIR/scripts/gspaces.sh"
fi

# Install bundled Bridge APK if running inside live Android
if [ -f "$MODPATH/apk/ksu-macro-bridge.apk" ] && command -v pm >/dev/null 2>&1; then
    if [ "$(getprop sys.boot_completed 2>/dev/null)" = "1" ]; then
        ui_print "- Installing KSU Macro Bridge APK..."
        cp "$MODPATH/apk/ksu-macro-bridge.apk" /data/local/tmp/ksu-macro-bridge.apk
        chmod 0644 /data/local/tmp/ksu-macro-bridge.apk
        if pm install -r -g /data/local/tmp/ksu-macro-bridge.apk >/dev/null 2>&1; then
            ui_print "  Bridge APK installed successfully!"
            pm grant "$BRIDGE_PKG" android.permission.POST_NOTIFICATIONS 2>/dev/null || true
            appops set "$BRIDGE_PKG" 10017 allow 2>/dev/null || true
            appops set "$BRIDGE_PKG" 10021 allow 2>/dev/null || true
            appops set "$BRIDGE_PKG" SYSTEM_ALERT_WINDOW allow 2>/dev/null || true
            dumpsys deviceidle whitelist +"$BRIDGE_PKG" >/dev/null 2>&1 || true
            ui_print "  Granted notification & HyperOS shortcut permissions."
        else
            ui_print "! Could not install Bridge APK now; will retry on next boot."
        fi
        rm -f /data/local/tmp/ksu-macro-bridge.apk
    else
        ui_print "- Bridge APK will be installed automatically on first boot."
    fi
fi

ui_print ""
ui_print "Done! After reboot:"
ui_print "1. Open KSU Macro WebUI from KernelSU Manager."
ui_print "2. Grant Superuser to 'KSU Macro Bridge' once"
ui_print "   so Home Screen shortcuts can run root macros."
ui_print "*************************************"
