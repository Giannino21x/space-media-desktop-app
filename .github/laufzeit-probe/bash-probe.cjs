// Proof without a model (workflow laufzeit-probe): claude.exe runs one Bash call through the shipped Git Bash, in an
// empty profile whose PATH holds only the Windows folders. A local stand-in for the Messages API answers the first
// request with a Bash tool call and the next one with a short text; no request leaves this computer.
//
// node bash-probe.cjs <claude.exe> <bash.exe> <empty profile folder>
// Exit 0 when the tool result carries the marker, Bash's version and the output of a process substitution.

const http = require('http');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const [claude, bash, profil] = process.argv.slice(2);
const MARKE = 'BASH-PROBE';
const BEFEHL = `echo ${MARKE} $BASH_VERSION && cat <(echo SUBST-OK) && uname -s && command -v cygpath`;
const TOOL_ID = 'toolu_laufzeit_probe';

let ergebnis = null;
const pfade = [];

function textVon(inhalt) {
  if (typeof inhalt === 'string') return inhalt;
  if (Array.isArray(inhalt)) return inhalt.map((t) => (t && t.type === 'text' ? t.text : '')).join('');
  return '';
}

function toolErgebnis(body) {
  for (const m of body.messages || []) {
    if (!Array.isArray(m.content)) continue;
    for (const c of m.content) if (c && c.type === 'tool_result' && c.tool_use_id === TOOL_ID) return textVon(c.content);
  }
  return null;
}

function antworten(res, body, inhalt, stop) {
  const msg = {
    id: `msg_probe_${pfade.length}`, type: 'message', role: 'assistant', model: body.model || 'claude-opus-5-5',
    content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 },
  };
  if (!body.stream) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ...msg, content: [inhalt], stop_reason: stop, usage: { input_tokens: 10, output_tokens: 5 } }));
    return;
  }
  const ev = [{ type: 'message_start', message: msg }];
  if (inhalt.type === 'tool_use') {
    ev.push({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: inhalt.id, name: inhalt.name, input: {} } });
    ev.push({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(inhalt.input) } });
  } else {
    ev.push({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
    ev.push({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: inhalt.text } });
  }
  ev.push({ type: 'content_block_stop', index: 0 });
  ev.push({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } });
  ev.push({ type: 'message_stop' });
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  for (const e of ev) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  res.end();
}

const server = http.createServer((req, res) => {
  let roh = '';
  req.on('data', (d) => { roh += d; });
  req.on('end', () => {
    const url = req.url.split('?')[0];
    pfade.push(`${req.method} ${url}`);
    if (url === '/v1/messages') console.log(`Werkzeuge: ${roh ? (JSON.parse(roh).tools || []).map((t) => t.name).join(' ') : '-'}`);
    let body = {};
    try { body = roh ? JSON.parse(roh) : {}; } catch { /* not json */ }
    if (req.method === 'POST' && url === '/v1/messages/count_tokens') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ input_tokens: 10 }));
      return;
    }
    if (req.method === 'POST' && url === '/v1/messages') {
      const fertig = toolErgebnis(body);
      if (fertig !== null) {
        ergebnis = fertig;
        antworten(res, body, { type: 'text', text: 'Probe fertig.' }, 'end_turn');
        return;
      }
      const hatBash = (body.tools || []).some((t) => t && t.name === 'Bash');
      if (hatBash) antworten(res, body, { type: 'tool_use', id: TOOL_ID, name: 'Bash', input: { command: BEFEHL, description: 'Probe' } }, 'tool_use');
      else antworten(res, body, { type: 'text', text: 'ok' }, 'end_turn');
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'not found' } }));
  });
});

server.listen(0, '127.0.0.1', () => {
  const port = server.address().port;
  for (const d of ['AppData/Roaming', 'AppData/Local', 'Temp', 'arbeit']) fs.mkdirSync(path.join(profil, d), { recursive: true });
  const windir = process.env.SystemRoot || 'C:\\Windows';
  const env = {
    SystemRoot: windir, windir, ComSpec: path.join(windir, 'System32', 'cmd.exe'),
    Path: `${path.join(windir, 'System32')};${windir}`, PATHEXT: '.COM;.EXE;.BAT;.CMD',
    USERPROFILE: profil, APPDATA: path.join(profil, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(profil, 'AppData', 'Local'),
    TEMP: path.join(profil, 'Temp'), TMP: path.join(profil, 'Temp'),
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`, ANTHROPIC_API_KEY: 'probe-ohne-modell',
    CLAUDE_CODE_GIT_BASH_PATH: bash, CLAUDE_CONFIG_DIR: path.join(profil, '.claude'),
    DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_TELEMETRY: '1', DISABLE_ERROR_REPORTING: '1',
  };
  for (const n of ['git', 'bash', 'node', 'python', 'claude']) {
    const r = spawnSync(path.join(windir, 'System32', 'where.exe'), [n], { env, encoding: 'utf8' });
    console.log(`where ${n}: ${r.status === 0 ? r.stdout.trim() : 'nicht gefunden'}`);
  }
  console.log(`C:\\Program Files\\Git da: ${fs.existsSync('C:\\Program Files\\Git')}`);
  const args = ['-p', 'Fuehre die Probe aus.', '--output-format', 'json', '--model', 'claude-opus-5-5', '--permission-mode', 'bypassPermissions', '--max-turns', '3'];
  const proc = spawn(claude, args, { cwd: path.join(profil, 'arbeit'), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let aus = '';
  proc.stdout.on('data', (d) => { aus += d; });
  proc.stderr.on('data', (d) => { aus += d; });
  const uhr = setTimeout(() => { console.log('Zeit um'); proc.kill(); }, 180_000);
  proc.on('close', (code) => {
    clearTimeout(uhr);
    server.close();
    console.log(`claude Ende ${code}`);
    console.log(`Anfragen: ${pfade.join(', ')}`);
    console.log(`Ausgabe: ${aus.trim().slice(-1500)}`);
    console.log(`Tool-Ergebnis: ${ergebnis === null ? '(keins)' : ergebnis.trim()}`);
    const gut = ergebnis !== null && ergebnis.includes(MARKE) && /BASH-PROBE \d+\.\d+/.test(ergebnis) && ergebnis.includes('SUBST-OK');
    console.log(gut ? 'BASH-PROBE BESTANDEN' : 'BASH-PROBE GESCHEITERT');
    process.exit(gut ? 0 : 1);
  });
});
