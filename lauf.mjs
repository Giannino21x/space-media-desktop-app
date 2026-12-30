// Safari in the iOS simulator over WebDriver: frame rate and saving state of the page, memory of its process. node lauf.mjs <url> <device>
import { execSync, spawn } from 'node:child_process'; import { writeFileSync } from 'node:fs'
const [, , url, geraet] = process.argv, sh = c => execSync(c, { encoding: 'utf8' }), w = ms => new Promise(r => setTimeout(r, ms))
const d = spawn('safaridriver', ['-p', '4555'], { stdio: 'ignore' }); await w(2000)
const ruf = async (m, p, b) => { const r = await fetch('http://127.0.0.1:4555' + p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json(); if (j.value?.error) throw new Error(j.value.error + ' ' + j.value.message); return j.value }
let s; for (let i = 0; i < 4 && !s; i++) try { s = (await ruf('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceName': geraet } } })).sessionId } catch (e) { console.log('Start', e.message.slice(0, 200)); await w(15000) }
if (!s) { d.kill(); process.exit(0) }
const js = (script, args = []) => ruf('POST', `/session/${s}/execute/sync`, { script, args })
const mb = () => { try { return sh("ps -axo rss,comm | grep -E 'com.apple.WebKit.(WebContent|GPU)' | grep -i -E 'simruntime|CoreSimulator' || true").trim().split('\n').filter(Boolean).map(z => `${/GPU/.test(z) ? 'Grafik' : 'Seite'} ${Math.round(parseInt(z) / 1024)} MB`).join(', ') } catch { return '?' } }
const bild = async n => writeFileSync(`bilder/${geraet.replace(/\W/g, '')}-${n}.png`, Buffer.from(await ruf('GET', `/session/${s}/screenshot`), 'base64'))
const zeile = async wo => { const r = await js(`window.__t=[];let a=performance.now();const f=t=>{__t.push(t);if(performance.now()-a<8000)requestAnimationFrame(f)};requestAnimationFrame(f)`); await w(9000)
  const m = await js(`const t=__t,d=t.slice(1).map((x,i)=>x-t[i]).sort((a,b)=>a-b);const q=i=>(document.getElementById(i)||{}).textContent;return {bilderProSek:Math.round(d.length/((t.at(-1)-t[0])/1000)),p95ms:Math.round(d[Math.floor(d.length*.95)]),max:Math.round(d.at(-1)),pult:{takt:q('w-takt'),zeit:q('w-zeit'),figuren:q('w-zahl'),spart:q('w-spart')}}`); console.log(wo, JSON.stringify(m), mb()) }
await js('return navigator.userAgent').then(x => console.log(x)); console.log('leer', mb())
await ruf('POST', `/session/${s}/url`, { url }); await w(5000); await bild('oben'); await zeile('oben')
for (const [n, sel] of [['neben', 't-neben'], ['klein', 't-klein'], ['acht', 't-acht'], ['pult', 'w-takt']]) { await js(`document.getElementById('${sel}').scrollIntoView({block:'center'})`); await w(1500); await bild(n); await zeile(n) }
await js(`document.getElementById('acht').querySelector('button')?.click();window.scrollTo(0,0)`); await js(`document.getElementById('gespraech').click()`); await w(1500); await bild('gespraech'); await zeile('Gespräch läuft')
await js(`const k=document.getElementById('leise');k.click()`); await w(1000); await zeile('Bewegung reduziert'); await ruf('DELETE', `/session/${s}`).catch(() => {}); d.kill(); process.exit(0)
