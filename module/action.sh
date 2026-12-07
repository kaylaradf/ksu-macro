#!/system/bin/sh
# KSU Macro Quick Action (action.sh) — runs when tapping "Action" in KernelSU Manager

MODDIR="${0%/*}"
KSUMACRO="$MODDIR/bin/ksumacro"

echo "=== KSU Macro Status ==="
"$KSUMACRO" status
echo ""
echo "=== Configured Macros ==="
_list=$("$KSUMACRO" list)
if [ -z "$_list" ]; then
    echo "(No macros configured yet. Open WebUI to create one!)"
else
    printf '%s\n' "$_list" | awk -F'\t' '{ printf "- %s (%s) [%s, %s steps, last: %s]\n", $2, $1, $3, $6, $8 }'
fi
echo ""
echo "Tip: Tap 'Open' (WebUI) in KernelSU Manager to edit macros and pin Home Screen shortcuts."
