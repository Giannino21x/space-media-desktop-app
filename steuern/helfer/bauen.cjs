// Builds the Windows helper of «Computer steuern» with the C# compiler that is part of Windows (.NET Framework 4).
// Usage: node steuern/helfer/bauen.cjs → steuern/helfer/bin/space-computer.exe (not in git; the release build signs it).
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const netz = path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319');
const ausgabe = path.join(__dirname, 'bin', 'space-computer.exe');

fs.mkdirSync(path.dirname(ausgabe), { recursive: true });
execFileSync(path.join(netz, 'csc.exe'), [
  '/nologo', '/target:exe', '/platform:x64', '/optimize+', '/warnaserror+', '/codepage:65001',
  `/lib:${path.join(netz, 'WPF')}`,
  '/r:UIAutomationClient.dll', '/r:UIAutomationTypes.dll', '/r:WindowsBase.dll', '/r:System.Web.Extensions.dll', '/r:System.Drawing.dll', '/r:System.Core.dll', '/r:Accessibility.dll',
  `/win32manifest:${path.join(__dirname, 'SpaceComputer.manifest')}`, `/out:${ausgabe}`, path.join(__dirname, 'SpaceComputer.cs'),
], { stdio: 'inherit', windowsHide: true });
console.log(ausgabe);
