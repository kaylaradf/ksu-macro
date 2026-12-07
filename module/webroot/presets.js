(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KsuPresets = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STEP_PRESETS = [
    {
      type: 'shell',
      name: 'Shell Command',
      shortName: 'Shell',
      icon: 'terminal',
      desc: 'Jalankan perintah shell root bebas (multi-baris)',
      defaultLabel: 'Run Shell Command',
      defaultParams: { command: '', timeout: 0 },
    },
    {
      type: 'force_stop',
      name: 'Force Stop App',
      shortName: 'Force Stop',
      icon: 'stop_circle',
      desc: 'Hentikan paksa proses background dan aplikasi',
      defaultLabel: 'Force Stop App',
      defaultParams: { package: '' },
    },
    {
      type: 'clear_data',
      name: 'Clear App Data',
      shortName: 'Clear Data',
      icon: 'broom',
      desc: 'Hapus seluruh data dan cache aplikasi (pm clear)',
      defaultLabel: 'Clear App Data',
      defaultParams: { package: '' },
    },
    {
      type: 'uninstall_app',
      name: 'Uninstall App',
      shortName: 'Uninstall',
      icon: 'trash',
      desc: 'Hapus instalasi aplikasi (pm uninstall)',
      defaultLabel: 'Uninstall App',
      defaultParams: { package: '', keep_data: false },
    },
    {
      type: 'install_apk',
      name: 'Install APK',
      shortName: 'Install APK',
      icon: 'package',
      desc: 'Install APK dari storage lewat /data/local/tmp secara aman',
      defaultLabel: 'Install APK',
      defaultParams: {
        apk_path: '/storage/emulated/0/Download/',
        replace: true,
        grant_permissions: true,
        allow_downgrade: false,
        post_delay: 2,
      },
    },
    {
      type: 'grant_perms',
      name: 'Grant Permissions',
      shortName: 'Grant Perms',
      icon: 'lock',
      desc: 'Beri izin runtime (Storage, Notif, Lokasi, Kamera, GET_INSTALLED_APPS)',
      defaultLabel: 'Grant Runtime Permissions',
      defaultParams: {
        package: '',
        grant_all: true,
        permissions: [],
      },
    },
    {
      type: 'appops',
      name: 'AppOps / Izin HyperOS',
      shortName: 'AppOps',
      icon: 'shield',
      desc: 'Atur izin spesial Android (UID) & izin khusus HyperOS/MIUI',
      defaultLabel: 'Set AppOps Permissions',
      defaultParams: {
        package: '',
        mode: 'allow',
        scope: 'auto',
        ops: ['REQUEST_INSTALL_PACKAGES', 'SYSTEM_ALERT_WINDOW', '10022', '10021'],
      },
    },
    {
      type: 'launch_app',
      name: 'Launch App',
      shortName: 'Launch',
      icon: 'rocket',
      desc: 'Buka aplikasi secara otomatis',
      defaultLabel: 'Launch App',
      defaultParams: { package: '' },
    },
    {
      type: 'toggle_app',
      name: 'Freeze / Unfreeze App',
      shortName: 'Freeze App',
      icon: 'snowflake',
      desc: 'Nonaktifkan (disable) atau aktifkan (enable) paket aplikasi',
      defaultLabel: 'Toggle App State',
      defaultParams: { package: '', state: 'disable' },
    },
    {
      type: 'delay',
      name: 'Delay / Tunggu',
      shortName: 'Delay',
      icon: 'clock',
      desc: 'Tunggu beberapa detik sebelum lanjut ke step berikutnya',
      defaultLabel: 'Wait',
      defaultParams: { seconds: 2 },
    },
  ];

  const APPOPS_CHIPS = [
    { op: 'REQUEST_INSTALL_PACKAGES', label: 'Install Unknown Apps', tag: 'UID' },
    { op: 'SYSTEM_ALERT_WINDOW', label: 'Pop-up / Overlay', tag: 'UID' },
    { op: 'MANAGE_EXTERNAL_STORAGE', label: 'All Files Access', tag: 'UID' },
    { op: 'ACCESS_RESTRICTED_SETTINGS', label: 'Restricted Settings', tag: 'UID' },
    { op: 'WRITE_SETTINGS', label: 'Modify System Settings', tag: 'UID' },
    { op: 'GET_USAGE_STATS', label: 'Usage Access', tag: 'UID' },
    { op: '10022', label: '10022: Baca Daftar App', tag: 'HyperOS' },
    { op: '10021', label: '10021: Pop-up Background', tag: 'HyperOS' },
    { op: '10017', label: '10017: Home Shortcuts', tag: 'HyperOS' },
    { op: '10008', label: '10008: Autostart', tag: 'HyperOS' },
    { op: '10020', label: '10020: Show on Lockscreen', tag: 'HyperOS' },
    { op: 'RUN_IN_BACKGROUND', label: 'Run in Background', tag: 'UID' },
    { op: 'RUN_ANY_IN_BACKGROUND', label: 'Unrestricted Background', tag: 'UID' },
    { op: 'START_FOREGROUND', label: 'Foreground Service', tag: 'UID' },
  ];

  const RUNTIME_PERM_CHIPS = [
    { perm: 'android.permission.POST_NOTIFICATIONS', label: 'Notifications' },
    { perm: 'com.android.permission.GET_INSTALLED_APPS', label: 'HyperOS Installed Apps' },
    { perm: 'android.permission.READ_MEDIA_IMAGES', label: 'Photos / Images' },
    { perm: 'android.permission.READ_MEDIA_VIDEO', label: 'Videos' },
    { perm: 'android.permission.READ_MEDIA_AUDIO', label: 'Audio' },
    { perm: 'android.permission.READ_EXTERNAL_STORAGE', label: 'Read Storage' },
    { perm: 'android.permission.WRITE_EXTERNAL_STORAGE', label: 'Write Storage' },
    { perm: 'android.permission.ACCESS_FINE_LOCATION', label: 'Location' },
    { perm: 'android.permission.CAMERA', label: 'Camera' },
    { perm: 'android.permission.RECORD_AUDIO', label: 'Microphone' },
    { perm: 'android.permission.READ_CONTACTS', label: 'Contacts' },
    { perm: 'android.permission.READ_PHONE_STATE', label: 'Phone' },
  ];

  const ICON_CHOICES = [
    'bolt', 'rocket', 'terminal', 'wrench', 'package',
    'refresh', 'broom', 'shield', 'gamepad', 'smartphone',
    'flame', 'sliders', 'lock', 'globe', 'snowflake',
    'cpu', 'layers', 'wifi', 'database', 'clock',
  ];

  // Clean Material You / Monet tonal accent colors for Home Screen shortcuts
  const COLOR_CHOICES = [
    '#3B6FD8', '#5B5FC7', '#7E57C2', '#B54B82',
    '#C94A4A', '#CC6B34', '#B58524', '#2E8B63',
    '#1F8A8C', '#2B7BB9', '#5A6778', '#39414D',
  ];

  const MONET_PALETTES = [
    { id: 'pixel-blue', label: 'Pixel Blue', swatch: '#4C8DF6' },
    { id: 'sage', label: 'Sage', swatch: '#4B9A6E' },
    { id: 'lavender', label: 'Lavender', swatch: '#8E6CEF' },
    { id: 'terracotta', label: 'Terracotta', swatch: '#D06B47' },
    { id: 'mono', label: 'Monochrome', swatch: '#8E9199' },
  ];

  function getPreset(type) {
    return STEP_PRESETS.find((p) => p.type === type) || STEP_PRESETS[0];
  }

  return {
    STEP_PRESETS,
    APPOPS_CHIPS,
    RUNTIME_PERM_CHIPS,
    ICON_CHOICES,
    COLOR_CHOICES,
    MONET_PALETTES,
    getPreset,
  };
});
