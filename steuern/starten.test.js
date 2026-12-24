const test = require('node:test');
const assert = require('node:assert/strict');
const { ausRegister, createStarter } = require('./starten');

const umgebung = { SystemRoot: 'C:\\Windows', LOCALAPPDATA: 'C:\\L' };
const aufbau = (o) => {
  const auf = [];
  const shell = { openPath: async (p) => { auf.push(p); return o.fehler || ''; }, openExternal: async (u) => { auf.push(u); } };
  return { auf, starten: createStarter({ shell, umgebung, da: (p) => (o.da || []).includes(p), register: async () => o.register || null }) };
};

test('Windows program by its full path, installed program from the register, link as a link', async () => {
  let a = aufbau({ da: ['C:\\Windows\\System32\\calc.exe'] });
  await a.starten({ ziel: 'calc.exe' });
  assert.deepEqual(a.auf, ['C:\\Windows\\System32\\calc.exe']);
  a = aufbau({ register: 'C:\\Office\\WINWORD.EXE' });
  await a.starten({ ziel: 'winword.exe' });
  assert.deepEqual(a.auf, ['C:\\Office\\WINWORD.EXE']);
  a = aufbau({});
  await a.starten({ ziel: 'ms-settings:' });
  assert.deepEqual(a.auf, ['ms-settings:']);
});

test('not installed or refused by Windows: an error, nothing opens', async () => {
  const a = aufbau({});
  await assert.rejects(a.starten({ ziel: 'excel.exe' }));
  assert.deepEqual(a.auf, []);
  await assert.rejects(aufbau({ da: ['C:\\Windows\\System32\\calc.exe'], fehler: 'Access denied' }).starten({ ziel: 'calc.exe' }));
});

test('App Paths: the person first, then the computer; German and English output', async () => {
  const gefragt = [];
  const reg = (_exe, args, _o, fertig) => {
    gefragt.push(args[1].slice(0, 4));
    if (args[1].startsWith('HKCU')) fertig(new Error('1'), '');
    else fertig(null, '\r\nHKEY_LOCAL_MACHINE\\...\\WINWORD.EXE\r\n    (Standard)    REG_SZ    "C:\\Program Files\\Office\\WINWORD.EXE"\r\n\r\n');
  };
  assert.equal(await ausRegister('winword.exe', reg), 'C:\\Program Files\\Office\\WINWORD.EXE');
  assert.deepEqual(gefragt, ['HKCU', 'HKLM']);
});
