# KSU Macro

Pengganti MacroDroid ringan dan *root-native* untuk **KernelSU / KernelSU Next**, terdiri dari:

- **Modul KernelSU (`ksu-macro-v1.0.1.zip`)**: Root execution engine (`bin/ksumacro`) + **WebUI** *mobile-first* bergaya **Material You / Monet Pixel Clean OS** (100% offline, ikon vektor SVG tanpa emoticon, tema Sistem/Terang/Gelap + 5 palet Monet).
- **KSU Macro Bridge (`com.ksumacro.bridge`)**: APK pendamping ringan (~72 KB) yang otomatis terinstal saat flashing modul, khusus untuk membuat **Home Screen Shortcut per macro**, Widget 1×1 cadangan, **Mode Background (Notifikasi Progress + Toast)**, dan **Mode Pop-up Log Real-time**.

## Fitur Utama

- **10 Preset Step Visual**: Shell Command, Force Stop, Clear Data, Uninstall App, Install APK (aman via `/data/local/tmp` + opsi `-r`, `-g`, `-d`, jeda pasca-install), Grant Runtime Permissions (otomatis atau pilih spesifik), AppOps / Izin HyperOS (otomatis `--uid` untuk izin spesial Android & `--user 0` untuk kode HyperOS `10022`/`10021`/`10017`/`10008`), Launch App, Freeze/Unfreeze App, dan Delay.
- **Home Screen Shortcut & Widget 1×1**: Ikon vektor adaptif & warna custom per macro; mode eksekusi (**Pop-up Log** vs **Background**) otomatis mengikuti pengaturan terbaru di WebUI tanpa perlu buat ulang shortcut.
- **Copy / Duplikat Macro & Step**: Gandakan macro atau step yang sudah ada dalam 1 ketukan.
- **Import `.macro` MacroDroid**: Konversi otomatis macro dari MacroDroid ke preset KSU Macro.
- **Riwayat Log & Backup/Restore**: Inspeksi log per-eksekusi dan export/import semua macro ke `/storage/emulated/0/Download/`.

## Cara Pasang di HP

1. Build modul (`./build.sh`) atau unduh `ksu-macro-v1.0.1.zip`.
2. Flash melalui **KernelSU / KernelSU Next Manager → Modules → Install**, lalu **Reboot**.
3. Buka **KernelSU Manager → Superuser** dan aktifkan izin root untuk **KSU Macro Bridge** (cukup sekali).
4. Buka **Modules → KSU Macro → Open** untuk membuka WebUI, atur macro, lalu ketuk **Shortcut** untuk memasangnya di Home Screen.

## Cara Build dari Source

Membutuhkan JDK 17+, Gradle 8.8+, Android SDK (platform 35), dan `zip`.

```bash
./build.sh
```

Output build tersimpan di `dist/ksu-macro-v1.0.1.zip` dan `dist/ksu-macro-bridge.apk`.

## Pengujian

```bash
./tests/test_compiler.js
./tests/test_engine.sh
python3 ./tests/test_webui.py
```
