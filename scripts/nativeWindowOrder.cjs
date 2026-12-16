
const { execFileSync } = require('node:child_process');
const path = require('node:path');
function windowHandle(window) {
  const buffer = window.getNativeWindowHandle();
  return buffer.length === 8 ? buffer.readBigUInt64LE().toString() : String(buffer.readUInt32LE());
}
module.exports = function nativeWindowOrder(main, other) {
  const script = [
    "Add-Type -TypeDefinition @'",
    'using System; using System.Runtime.InteropServices;',
    'public static class MmNativeOrderCheck {',
    '[DllImport("user32.dll")] static extern IntPtr GetTopWindow(IntPtr h);',
    '[DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);',
    '[DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);',
    'public static int Rank(long target) {int n=0;for(var h=GetTopWindow(IntPtr.Zero);h!=IntPtr.Zero && n<20000;h=GetWindow(h,2),n++){if(h.ToInt64()==target)return n;}return -1;}',
    'public static bool Topmost(long target) {return (GetWindowLong(new IntPtr(target),-20)&8)!=0;}',
    '}',
    "'@",
    '[pscustomobject]@{ mainRank=[MmNativeOrderCheck]::Rank(' + windowHandle(main) + '); otherRank=[MmNativeOrderCheck]::Rank(' + windowHandle(other) + '); topmost=[MmNativeOrderCheck]::Topmost(' + windowHandle(main) + ') } | ConvertTo-Json -Compress'
  ].join('\n');
  return JSON.parse(execFileSync(path.join(process.env.WINDIR, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: 15000 }).trim());
};
