const { execSync } = require('child_process');
const path = require('path');
const os = require('os');

const desktopPath = path.join(os.homedir(), 'Desktop');
const exePath = path.resolve('MediaDownloaderUltra.exe');
const cwd = path.resolve('.');
const shortcutPath = path.join(desktopPath, 'MediaDownloader Ultra.lnk');
const iconPath = path.resolve('app.ico');

const ps = `$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('${shortcutPath.replace(/\\/g, '\\\\')}'); $s.TargetPath = '${exePath.replace(/\\/g, '\\\\')}'; $s.WorkingDirectory = '${cwd.replace(/\\/g, '\\\\')}'; $s.IconLocation = '${iconPath.replace(/\\/g, '\\\\')}'; $s.Description = 'MediaDownloader Ultra 4.0 (Rust + Tauri v2)'; $s.Save();`;

try {
  execSync(`powershell -NoProfile -Command "${ps}"`, { stdio: 'inherit' });
  console.log('[SHORTCUT] Acceso directo en el Escritorio actualizado a MediaDownloaderUltra.exe.');
} catch (e) {
  console.error('[ERROR]', e.message);
}
