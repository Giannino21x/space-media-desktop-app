// Sonde für den Rundgang im Simulator (Auftrag 40, 16.12.2026).
//
// Nur im Simulator-Build des Rundgangs: ziel-einrichten.rb hängt diese Datei erst im Lauf
// (.github/scripts/rundgang.sh) an das Ziel App. Archiv und TestFlight sehen sie nie.
// Läuft nur, wenn der UI-Test die App mit RUNDGANG_SONDE=1 startet.
//
// Kalender nachstellen (Entscheid Chief 16.12.2026): nur mit dem Startargument -RundgangKalender, das der Test
// allein für «Neuer Termin» setzt. Dann spielt die Seite drei Antworten nach, wie Auftrag 41 im Browser
// (/api/connections/list mit «calendar», /api/calendar/events leer, /api/calendar/konten mit einem erfundenen
// Kalender), nur für GET. Nichts auf Staging; der Workflow prüft am TestFlight-Archiv, dass nichts davon drin ist.
//
// Feste Antwort ohne Modell (Auftrag 51, Regel «kein Modell-Lauf über den API-Schlüssel», 17.12.2026): mit dem
// Startargument -RundgangAntwort beantwortet die Seite POST /api/chat selbst, mit einem festen Strom im Format des
// Servers (Zeilen «data: {…}», ai-sdk-handler.ts), Stück für Stück mit echten Pausen. Welcher Fall, steht im Text der
// Nachricht des Tests («Rundgang Fall lang …»). GET /api/chat (Wecken) und /api/agent-sdk/vorwaermen (Arbeitsrechner
// vorwärmen, Rechenzeit einer VM) beantwortet sie leer, /api/voice/transcribe mit einem festen Satz. Nichts davon erreicht den Server; was trotzdem an einen Weg
// mit Modell oder bezahltem Dienst hinausgeht, zählt die Sonde (nm). Während jeder festen Antwort misst sie alle
// 100 ms, ob das Ende der neuesten Nachricht unter dem Eingabefeld liegt und ob der Pfeil «nach unten» steht.
//
// Liest jede halbe Sekunde feste Merkmale der Seite (Attribute am html, Pfad, Masse) und legt
// sie als Wert eines unsichtbaren Bedienelements «rundgang.sonde» ab. Nie Inhalte der Seite:
// keine Texte, keine Antworten, keine Felder.
@import UIKit;
@import WebKit;
#import <AVFoundation/AVFoundation.h>
#import <objc/runtime.h>

@interface RundgangSonde : NSObject
+ (WKWebView *)webIn:(UIView *)ansicht;
+ (UIScrollView *)rollerIn:(UIView *)ansicht;
+ (void)rollerListe:(UIView *)ansicht in:(NSMutableArray *)liste;
+ (void)bildTakt:(CADisplayLink *)link;
+ (NSString *)bildWerte;
@end

@implementation RundgangSonde

static UIView *sondenAnsicht = nil;

static NSString *const kMessung =
    @"(function(){try{var d=document.documentElement,r={};"
    // Während die Clips laufen, liest die Sonde nichts von der Seite: das Lesen selbst hielte sie auf
    "var CL=window.__rgClips;if(CL&&CL.ruhe)return JSON.stringify({p:location.pathname,rs:document.readyState,ih:innerHeight,cl:CL.lies()});if(CL)r.cl=CL.lies();"
    "var DR=window.__rgDruck;if(DR){if(DR.kurz())return JSON.stringify({p:location.pathname,rs:document.readyState,ih:innerHeight,dr:DR.lies()});r.dr=DR.lies()}"
    "r.b=d.dataset.baukasten||'';r.t=d.dataset.theme||'';r.k=d.dataset.kbOpen||'';"
    "r.ko=(getComputedStyle(d).getPropertyValue('--kb-offset-global')||'').trim();"
    // ol (Weg 13, Auftrag 66): body[data-m2-ohne-leiste] steht, die Seite schickt Apples Leiste und ihre eigene weg
    "r.ol=document.body&&document.body.dataset.m2OhneLeiste==='1'?1:0;"
    // to (Weg 14): Zeitpunkt, an dem dieses Dokument begann (ms); ändert er sich, ist die Seite neu geladen
    "r.to=Math.round(performance.timeOrigin||0);"
    "r.p=location.pathname;r.rs=document.readyState;r.kn=window.__rundgangKalender?1:0;r.no=typeof window.__nativeOeffne==='function'?1:0;r.na=d.dataset.nativeAuswahl==='1'?1:0;"
    "try{var ss=window.sessionStorage;if(!window.__rgGeladen){window.__rgGeladen=1;"
    "ss.setItem('rgLadungen',String((+ss.getItem('rgLadungen')||0)+1))}r.ld=+ss.getItem('rgLadungen')||0;"
    "var h=JSON.parse(ss.getItem('rgPfade')||'[]'),q=r.ld+location.pathname;"
    "if(h[h.length-1]!==q){h.push(q);if(h.length>8)h.shift();ss.setItem('rgPfade',JSON.stringify(h))}"
    "r.ph=h.join('>');var n=performance.getEntriesByType('navigation')[0];r.nt=n?n.type:''}catch(y){}"
    "r.vh=Math.round(window.visualViewport?visualViewport.height:0);r.ih=innerHeight;"
    "var m=document.querySelector('.chat-messages');r.e=-1;"
    "if(m){var s=m;while(s&&s!==document.body){var o=getComputedStyle(s).overflowY;"
    "if((o==='auto'||o==='scroll')&&s.scrollHeight>s.clientHeight+2)break;s=s.parentElement}"
    "if(!s||s===document.body)s=document.scrollingElement;"
    "r.e=Math.round(s.scrollHeight-s.scrollTop-s.clientHeight)}"
    // ue: unterer Rand der neuesten Nachricht (samt Knopfzeile und Karte) minus Oberkante des Eingabefelds, in px;
    // > 0 heisst, das Ende liegt unter dem Feld. pf: der Pfeil «Zum Ende der Unterhaltung» steht.
    "var z=document.querySelector('.chat-input-area'),ms=document.querySelectorAll('.chat-messages .chat-message');r.ue=null;"
    "if(z&&ms.length){var u=-1e9;for(var k=0;k<ms.length;k++){var bb=ms[k].getBoundingClientRect().bottom;if(bb>u)u=bb}"
    "r.ue=Math.round(u-z.getBoundingClientRect().top)}"
    "var pb=document.querySelector('.chat-scroll-bottom-btn');r.pf=pb&&pb.getBoundingClientRect().height>0?1:0;"
    "var A=window.__rundgangAntwort;if(A){r.an=A.n;r.al=A.lauf;r.mw=A.mw;r.mz=A.mz;r.pw=A.pw;r.nm=A.nm;r.ab=A.ab;r.um=A.um||0;r.gs=A.gs||0;r.sz=(A.sp||[]).join(' ');r.st=A.st||0}"
    // Anrufleiste (Weg 12): lt/lb Ober- und Unterkante der Leiste (CSS-px = pt), kk Kante des Kopfs, au Aufrufe des stillen
    // Mikrofons, dv beantwortete Anfragen an Vorlesen und Live-Token (beides nur mit -RundgangAnruf)
    "var SL=document.querySelector('.spm-leiste,.spm');r.lt=-1;r.lb=-1;if(SL){var sb=SL.getBoundingClientRect();if(sb.height>0){r.lt=Math.round(sb.top);r.lb=Math.round(sb.bottom)}}"
    "r.kk=(getComputedStyle(d).getPropertyValue('--chat-kopf-kante')||'').trim();var RA=window.__rundgangAnruf;r.au=RA?RA.um:-1;r.dv=RA?RA.dv:-1;"
    "var F=document.querySelector('.chat-messages');if(F){r.fa=Math.round(F.scrollHeight-F.clientHeight-F.scrollTop);r.ft=Math.round(F.scrollTop)}r.sp=window.__rundgangSpaet||0;"
    // Leerer Chat (Auftrag 55): lz Zahl der Teile (Frage, Vorschläge), lo Oberkante des obersten, lu Unterkante des
    // untersten minus Oberkante des Eingabefelds (> 0 heisst verdeckt), lf Breite der Figur (0 = weg), lx Datum sichtbar
    "var G=document.querySelector('.glf');r.lz=0;if(G){var gi=document.querySelector('.chat-input-container')||z,gt=gi?gi.getBoundingClientRect().top:innerHeight,gu=-1e9,go=1e9,"
    "gl=G.querySelectorAll('.glf-frage,.glf-vorschlaege>li,.glf-gespraech>.ogs');for(var j=0;j<gl.length;j++){var rr=gl[j].getBoundingClientRect();if(rr.height>0){r.lz++;if(rr.bottom>gu)gu=rr.bottom;if(rr.top<go)go=rr.top}}"
    "r.lu=Math.round(gu-gt);r.lo=Math.round(go);var gf=G.querySelector('.glf-figur');r.lf=gf&&gf.getClientRects().length?Math.round(gf.getBoundingClientRect().width):0;"
    "var gd=G.querySelector('.glf-datum');r.lx=gd&&gd.getClientRects().length?1:0}"
    // Haptik (Auftrag 53 B): die Sonde umhüllt einmal je Ladung die Methoden von Capacitor.Plugins.Haptics und zählt
    // jeden Aufruf mit Zeitpunkt und Nummer der festen Antwort. hp: die Hülle kann playPattern (Ticken), hk/hi/hn/hs:
    // Zahl der Aufrufe playPattern, impact, notification, selection*; ha: Ticken während der neuesten Antwort, hg/hm/hd:
    // kleinster und mittlerer Abstand zweier Ticken und Spanne vom ersten zum letzten, in ms. Nur Zahlen, nie Werte der Seite.
    "var HP=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.Haptics;r.hp=HP&&typeof HP.playPattern==='function'?1:0;"
    "if(HP&&!HP.__rg){HP.__rg=1;var HL=window.__rgHaptik={z:[]};['impact','notification','selectionStart','selectionChanged','selectionEnd','vibrate','playPattern'].forEach(function(mm){"
    "var o=HP[mm];if(typeof o!=='function')return;HP[mm]=function(){var A=window.__rundgangAntwort;HL.z.push([mm,Math.round(performance.now()),A?A.n:-1]);"
    "if(HL.z.length>2000)HL.z.shift();return o.apply(this,arguments)}})}"
    "var HZ=window.__rgHaptik;if(HZ){var hk=0,hi=0,hn=0,hs=0,an=window.__rundgangAntwort?__rundgangAntwort.n:-2,ht=[];"
    "for(var q2=0;q2<HZ.z.length;q2++){var e2=HZ.z[q2],mm2=e2[0];if(mm2==='playPattern'){hk++;if(e2[2]===an)ht.push(e2[1])}else if(mm2==='impact')hi++;"
    "else if(mm2==='notification')hn++;else if(mm2.indexOf('selection')===0)hs++}"
    "r.hk=hk;r.hi=hi;r.hn=hn;r.hs=hs;r.ha=ht.length;r.hg=-1;r.hm=-1;r.hd=0;if(ht.length>1){var ab=[];"
    "for(var q3=1;q3<ht.length;q3++)ab.push(ht[q3]-ht[q3-1]);ab.sort(function(a,b){return a-b});r.hg=ab[0];r.hm=ab[ab.length>>1];r.hd=ht[ht.length-1]-ht[0]}}"
    // KI-Option des Testkontos (Regel 17.12.2026, nur mit RUNDGANG_KI_PRUEFEN): abo | kein-abo | fehlt (kKi)
    "r.ki=window.__rgKi==='?'?'':(window.__rgKi||((window.__rgKiN||0)>=10?'fehlt':''));"
    // Nur lesen (Auftrag 73, -RundgangNurLesen): nl Zahl der zurückgehaltenen Schreibaufrufe seit dem Einrichten (über
    // Neustarts, lokaler Speicher), nlp Art und Pfad (ohne IDs, ohne Abfrage); sv Aufrufe der Ersatz-Stimme
    "var NL=window.__rgNurLesen;if(NL){r.nl=NL.n;r.nlp=NL.p.join(' | ')}var SV=window.__rgStimme;r.sv=SV?SV.n:-1;"
    // Auftrag 77: tv Inhalt des Chat-Felds (nur der eigene Probetext des Tests), tf 1 = es hat den Fokus, nt Marke
    // html[data-native-tabs] (Apples Leiste angenommen)
    "var TA=document.querySelector('.chat-input-container textarea')||document.querySelector('textarea');"
    "r.tv=TA?TA.value:null;r.tf=TA&&document.activeElement===TA?1:0;r.nt=d.dataset.nativeTabs||'';"
    // nn Zahl der zurückgehaltenen «Neuer Chat» (kNeuLangsam), nf ms seit die letzte Antwort darauf da ist (-1 = noch nicht)
    "var NW=window.__rgNeu;if(NW){r.nn=NW.n;r.nf=NW.fertig>=0?Math.round(performance.now()-NW.fertig):-1}"
    // Nachlauf 79 (-RundgangGlasFarbe): ga letztes glass.activeHex an die Hülle, gn Zahl solcher Meldungen, gh 1 = Haken an
    // nativeChrome sitzt; wa Farbe des aktiven Web-Tabs (--accent-text-strong, wie die Brücke), neu gelesen nur, wenn
    // Pfad, Thema oder Gerüst wechseln (Probe im DOM). Nur Farben, nie Inhalte der Seite.
    "var GL=window.__rgGlas;if(GL){r.ga=GL.a;r.gn=GL.n;r.gh=GL.h||0;var gk=location.pathname+'|'+(d.dataset.theme||'')+'|'+(d.dataset.geruest||'');"
    "var GW=document.querySelector('.m2');if(GW&&GL.wk!==gk){try{var GS=document.createElement('span');GS.setAttribute('aria-hidden','true');"
    "GS.style.cssText='position:absolute;visibility:hidden;pointer-events:none;color:var(--accent-text-strong, var(--bar-select-ink))';"
    "GW.appendChild(GS);var gc=getComputedStyle(GS).color;GS.remove();"
    "var gm=/color\\(\\s*srgb\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)/i.exec(gc),gv=null;"
    "if(gm)gv=[gm[1]*255,gm[2]*255,gm[3]*255];else{gm=/rgba?\\(\\s*([\\d.]+)[ ,]+([\\d.]+)[ ,]+([\\d.]+)/i.exec(gc);if(gm)gv=[+gm[1],+gm[2],+gm[3]]}"
    "GL.w=gv?'#'+gv.map(function(n){return ('0'+Math.round(Math.max(0,Math.min(255,n))).toString(16)).slice(-2)}).join(''):gc;GL.wk=gk}catch(y){}}r.wa=GL.w}"
    // Auftrag 81: hm Anfragen an Modell-Wege, die den Server erreichten, hl Schreibaufrufe hinaus, snm von der Sonde
    // beantwortete Modell-Wege der Mail
    "var HI=window.__rgHinaus;if(HI){r.hm=HI.m;r.hl=Object.keys(HI.l).map(function(k){return HI.l[k]+'x '+k}).join(', ')}var ST=window.__rgStore;if(ST)r.snm=ST.nm;"
    // Auftrag 93: wp Web-Pille im Chat-Kopf: 1 sichtbar, 0 ausgeblendet, -1 keine; wn 1 = die Hülle meldet, dass sie zeichnet
    "var WP=document.querySelector('.gck-kapsel');r.wp=WP?(getComputedStyle(WP).visibility==='hidden'?0:1):-1;r.wn=d.dataset.nativeKopfMitte==='1'?1:0;"
    "if(window.__rgSpur)r.spur=window.__rgSpur.lies();if(window.__rgAlle)r.alle=window.__rgAlle.lies();if(window.__rgTaste)r.ta=window.__rgTaste.lies();if(window.__rgVO)r.vo=window.__rgVO;var LK=window.__rgKarten;if(LK)r.lk=LK.lies();var OE=window.__rgOeffnen;if(OE)r.oe=OE.lies();var SA=window.__rgSchaerfe;if(SA)r.sa=SA.lies();var WH=window.__rgWhats;if(WH)r.wh=WH.lies();var RO=window.__rgRoll;if(RO)r.ro=RO.lies();var SF=window.__rgSf;if(SF)r.sf=SF.lies();if(/[?&]zeichnen=/.test(location.search)||d.dataset.zeichnen)r.zq=d.dataset.zeichnen||'nichts';var FM=window.__rgFirma;if(FM)r.fm=FM.lies();var VL=window.__rgVl;if(VL)r.vl=VL.join(' ');var SU=window.__rgSchub;if(SU)r.sb=SU.lies();var MT=window.__rgText;if(MT)r.mt=MT.lies();var BR=window.__rgBereit;if(BR)r.br=BR.lies();var ZE=window.__rgZeile;if(ZE)r.ze=ZE.lies();var WB=window.__rgBlatt;if(WB)try{r.wb=WB.lies()}catch(x){r.wb={x:String(x).slice(0,80)}}var ZG=window.__rgZug;if(ZG)try{r.zg=ZG.lies()}catch(x){}var WE=window.__rgWelle;if(WE)try{r.we=WE.lies()}catch(x){}var SK=window.__rgSprach;if(SK)try{r.sk=SK.lies()}catch(x){r.sk={x:String(x).slice(0,80)}}if(!window.__rgBf){window.__rgBf=performance.now();requestAnimationFrame(function(){window.__rgBf=0})}r.bf=Math.round(performance.now()-window.__rgBf);if(window.__rgSteno)r.sg=window.__rgSteno.g;if(window.__rgTast)r.ta=window.__rgTast.lies();var NK=window.__rgKopf;if(NK)try{r.nk=NK.lies()}catch(x){r.nk={x:String(x).slice(0,80)}}var KT=window.__rgKante;if(KT)try{r.kt=KT.lies()}catch(x){r.kt={x:String(x).slice(0,80)}}var TB=window.__rgTabelle;if(TB)try{r.tb=TB.lies()}catch(x){r.tb={x:String(x).slice(0,80)}}var OZ=window.__rgOffen;if(OZ)try{r.oz=OZ.lies()}catch(x){}var KM=window.__rgTermin;if(KM)try{r.km=KM.lies()}catch(x){r.km={x:String(x).slice(0,80)}}var AU=window.__rgAuto;if(AU)try{r.au=AU.lies()}catch(x){r.au={x:String(x).slice(0,80)}}var SN=window.__rgSchreiben;if(SN)try{r.sn=SN.lies()}catch(x){r.sn={x:String(x).slice(0,80)}}var CO=window.__rgConto;if(CO)try{r.co=CO.lies()}catch(x){}var GR=window.__rgGross;if(GR)try{r.gr=GR.lies()}catch(x){}var RU=window.__rgRunde;if(RU)try{r.ru=RU.lies()}catch(x){}var QU=window.__rgQuer;if(QU)try{r.qu=QU.lies()}catch(x){r.qu={x:String(x).slice(0,80)}}"
    "return JSON.stringify(r)}catch(x){return '{\"x\":1}'}})()";

// KI-Option des Testkontos (Auftrag 53 B, Regel «kein Modell-Lauf über den API-Schlüssel» 17.12.2026): nur wenn der
// Test RUNDGANG_KI_PRUEFEN=1 setzt (chat_senden). Liest nach der Anmeldung einmal /api/connector/status, wie die
// Einstellungen der App, und legt nur ein festes Wort ab: «abo», wenn das Claude-Abo wirkt (claudeAbo auf einer
// koppelbaren Grundlage, lib/ai/abo-regeln.ts aboKoppelbar), sonst «kein-abo». Nie die Antwort selbst.
static NSString *const kKi =
    @"(function(){var w=window;if(location.pathname==='/login'||w.__rgKi||(w.__rgKiN||0)>=10)return;w.__rgKiN=(w.__rgKiN||0)+1;w.__rgKi='?';"
    "fetch('/api/connector/status',{credentials:'same-origin',cache:'no-store'}).then(function(x){return x.ok?x.json():null})"
    ".then(function(j){w.__rgKi=j?(j.claudeAbo===true&&(j.aiProvider==='eu'||j.aiProvider==='own')?'abo':'kein-abo'):''},"
    "function(){w.__rgKi=''})})()";

// Die feste Antwort (siehe Kopf). Texte sind erfunden; Fälle: kurz, denken (Denkschritt 3 s), lang (beginnt nach 1,5 s,
// fertig nach etwa 6 s, mehrere Absätze), riesig (mehr als ein Bildschirm), langsam (14 s, für den Hintergrund), karte
// (Entwurfskarte am Ende).
static NSString *const kAntwort =
    @"(function(){if(window.__rundgangAntwort)return;"
    "var A=window.__rundgangAntwort={n:0,lauf:0,mw:0,mz:0,pw:0,nm:0,ab:0,bis:0,wache:0,gs:0,sp:[],t0:0,fr:0,bz:0,st:0};"
    "var echt=window.fetch.bind(window),enc=new TextEncoder();"
    "var MODELL=/^\\/api\\/(chat(\\/(?!laufend)|$)|voice\\/(realtime|tts|transcribe)|mail\\/ai|mail\\/termin|agent-sdk|agent|computer|arbeitsplatz|onboarding\\/einlesen|team\\/feedback|meetings\\/[^\\/]+\\/ablauf)/;"
    "var SATZ='Das ist ein erfundener Absatz f\\u00fcr den Rundgang. Er hat genug W\\u00f6rter, damit die Antwort mehrere Zeilen f\\u00fcllt und der Faden mitlaufen muss.';"
    "function text(n){var a=[];for(var k=1;k<=n;k++)a.push(k%4===0?'- Punkt '+k+': '+SATZ+'\\n- Noch ein Punkt mit kurzem Text.':'Absatz '+k+'. '+SATZ);return a.join('\\n\\n')}"
    "function teile(t0,n,dauer){var w=text(n).split(' '),o=[],z=Math.ceil(w.length/3),d=Math.max(30,Math.round(dauer/z));"
    "for(var k=0;k<w.length;k+=3)o.push([k===0?t0:d,{content:w.slice(k,k+3).join(' ')+(k+3<w.length?' ':'')}]);return o}"
    // Ganze Absätze je Stück, wie der Weg über den Arbeitsrechner sie schickt (grosse Sprünge in der Höhe)
    "function absaetze(t0,n,d){var p=text(n).split('\\n\\n'),o=[];for(var k=0;k<p.length;k++)o.push([k===0?t0:d,{content:p[k]+(k+1<p.length?'\\n\\n':'')}]);return o}"
    // Übersicht des Bots (Wege j1 bis j3, x3): Zeilen mit Kennung, wie sie lib/genui/app-aktion.ts rechnet; das Ziel kommt als Aktion davor
    "function kenn(s){var h=0x811c9dc5;for(var k=0;k<s.length;k++)h=Math.imul(h^s.charCodeAt(k),0x01000193);return s.split(':')[0]+'#'+('000000'+(h>>>0).toString(36)).slice(-7)}\n"
    "function messetag(){var n=new Date(),s=new Date();s.setHours(9,0,0,0);if(+n>+s-900000){s=new Date(+n);s.setMinutes(0,0,0);s.setHours(s.getHours()+2)}return s.getFullYear()+'-'+('0'+(s.getMonth()+1)).slice(-2)+'-'+('0'+s.getDate()).slice(-2)}\n"
    "function ziel(a,i){return {bot_action:a==='termin'?{type:'calendar:focus',gelesen:true,payload:{date:messetag(),eventId:i}}:{type:'mail:focus',payload:{messageId:i}}}}\n"
    "function stuecke(t0,t){var o=[],w=t.match(/[\\s\\S]{1,24}/g);for(var k=0;k<w.length;k++)o.push([k===0?t0:45,{content:w[k]}]);return o}\n"
    "var TE=kenn('termin:ev-messe'),ZAUN='```openui-lang\\n';\n"
    "function fall(f){"
    "if(f==='anstehen')return [[300,ziel('termin','ev-messe')],[50,ziel('mail','gmail:m-laura')],[50,ziel('mail','gmail:m-druck')]].concat(stuecke(700,'Heute brauchen dich drei Sachen:\\n\\n'+ZAUN+'root = List([a, b, c])\\na = ListItem(\"Besprechung Messestand Bern\", \"Im Sitzungszimmer, mit Laura und Jan\", null, @OpenUrl(\"'+TE+'\"))\\nb = ListItem(\"Laura Brunner wartet auf dich\", \"Vorschlag für den Messestand\", null, @OpenUrl(\"'+kenn('mail:gmail:m-laura')+'\"))\\nc = ListItem(\"Druckerei Aare wartet auf dich\", \"Gut zum Druck bis Donnerstag\", null, @OpenUrl(\"'+kenn('mail:gmail:m-druck')+'\"))\\n```\\n\\nSonst ist heute nichts dringend.'));\n"
    "if(f==='neues')return [[300,ziel('mail','gmail:m-marco')],[50,ziel('termin','ev-messe')]].concat(stuecke(700,'Seit heute Morgen ist das neu:\\n\\n'+ZAUN+'root = List([a])\\na = ListItem(\"Marco Keller möchte verschieben\", \"Treffen auf Mittwoch\", null, @OpenUrl(\"'+kenn('mail:gmail:m-marco')+'\"))\\n```\\n\\n'+ZAUN+'root = Stack([zeilen_der_app])\\nzeilen_der_app = List([app1])\\napp1 = ListItem(\"Besprechung Messestand Bern\", \"Heute, Sitzungszimmer\", \"geändert\", @OpenUrl(\"'+TE+'\"))\\n```\\n'));\n"
    "if(f==='vier')return [[900,{content:'Die offenen Offerten (erfunden):\\n\\n| Offerte | Kunde | Betrag | Stand |\\n| --- | --- | --- | --- |\\n'+['Messestand Bern','Beschriftung Halle','Druck Flyer','Umbau Lager','Beleuchtung Empfang'].map(function(t,n){return '| '+t+' | '+['Seerose AG','Muster Treuhand','Rossi Bau GmbH'][n%3]+' | CHF '+(1200+n*850)+' | '+['offen','gesendet','angenommen'][n%3]+' |'}).join('\\n')}]];\n"
    "if(f==='fast')return [[900,{content:text(3)+'\\n\\n- Ein kurzer Punkt.\\n- Ende der Antwort (erfunden).'}]];\n"
    "if(f==='figur')return [[4500,{tool_status:'Liest die Unterlagen'}],[4500,{tool_status:null}]].concat(teile(0,3,4000));\n"
    "if(f==='denken'){var s1={satz:'Liest die Unterlagen',ab:0},s2={satz:'Formuliert die Antwort',ab:2};"
    "return [[300,{tool_status:'Liest die Unterlagen',denkspur:{schritte:[s1]}}],[1700,{tool_status:'Formuliert die Antwort',denkspur:{schritte:[s1,s2]}}]]"
    ".concat(teile(1000,2,2000),[[150,{denkspur:{schritte:[s1,s2],dauer:3}}]])}"
    "if(f==='lang')return [[500,{tool_status:'Arbeitet \\u2026'}],[1000,{tool_status:null}]].concat(absaetze(0,5,1100));"
    "if(f==='riesig')return teile(1200,14,10000);"
    // Knöpfe in den Zeilen und Tabelle am Handy (30.12.2026, ab dev ef4dd0d3e); Format wie tests/e2e/fixtures/chat-tabelle-ui.tsx
    "if(f==='taten')return [[900,{content:'Drei Sachen brauchen dich:\\n\\n```openui-lang\\nroot = List([a, b, c])\\na = ListItem(\"Muster AG: Antwort heute f\\u00e4llig (erfunden)\", \"Ich lese die Mail und entwerfe die Antwort\", null, @ToAssistant(\"Entwurf\"), \"Antwort entwerfen\")\\nb = ListItem(\"Anna Beispiel fragt: Passt Donnerstag 10 Uhr?\", \"Ich pr\\u00fcfe deinen Kalender\", null, @ToAssistant(\"Termin\"), \"Termin pr\\u00fcfen\")\\nc = ListItem(\"Zwei To-dos sehen nach Versehen aus\", \"Beide ohne Datum\", null, @ToAssistant(\"Weg\"), \"Beide l\\u00f6schen\")\\n```\\n\\nZwei Anfragen warten:\\n\\n```openui-lang\\nroot = Card([k1, b1, b2], \"Anfragen\")\\nk1 = KeyValue([{label: \"Wer\", value: \"Anna Beispiel\"}, {label: \"Wann\", value: \"Donnerstag 10 Uhr\"}])\\nb1 = Button(\"Zusagen\", @ToAssistant(\"Ja\"))\\nb2 = Button(\"Andere Zeit\", @ToAssistant(\"Nein\"))\\n```'}]];"
    "if(f==='tabelle'){var z=['Die Projekte (erfunden):','','| Nr. | Projekt | Kunde | Leitung | Stand |','| --- | --- | --- | --- | --- |'];for(var n=1;n<=18;n++)z.push('| '+(100+n)+' | '+['Seerose Sanierung','Website Relaunch','B\\u00fcroumzug'][n%3]+' '+n+' | '+['Seerose AG','Muster Treuhand','Rossi Bau GmbH'][n%3]+' | '+['Anna Muster','Beat Keller','Carla Rossi'][n%3]+' | '+['l\\u00e4uft','offen','\\u00fcberf\\u00e4llig'][n%3]+' |');return [[900,{content:z.join('\\n')}]]}"
    "if(f==='langsam')return teile(1200,10,14000);"
    "if(f==='karte')return teile(1000,2,2000).concat([[300,{email_draft:{to:'anna.muster@beispiel.ch',subject:'Rundgang (erfunden)',"
    "body:'Hallo Anna\\n\\nDas ist ein erfundener Entwurf f\\u00fcr den Rundgang.\\n\\nGruss'}}]]);"
    // Freigabe-Karte mit «…» (Menü bei offener Tastatur), nur zum Ansehen
    "if(f==='freigabe')return teile(700,1,900).concat([[300,{approval_request:{approvalId:'rundgang-frei-1',toolCallId:'rundgang-ruf-1',action:'SPACE_CALENDAR_CREATE',"
    "label:'Termin eintragen (erfunden)',prompt:'Soll ich den Termin am Donnerstag um 14 Uhr eintragen?',toolClass:'write',scopes:['once','session'],"
    "preview:{Titel:'Besprechung Messestand (erfunden)',Beginn:'Donnerstag, 14:00'},params:{title:'Besprechung Messestand (erfunden)'},botId:null}}]]);"
    "return teile(900,1,1500)}"
    "function ueber(){var z=document.querySelector('.chat-input-area'),ms=document.querySelectorAll('.chat-messages .chat-message');"
    "if(!z||!ms.length)return null;var u=-1e9;for(var k=0;k<ms.length;k++){var b=ms[k].getBoundingClientRect().bottom;if(b>u)u=b}"
    "return Math.round(u-z.getBoundingClientRect().top)}"
    "function pfeil(){var b=document.querySelector('.chat-scroll-bottom-btn');return b&&b.getBoundingClientRect().height>0}"
    // Schlimmster Stand während der Antwort und 2,5 s danach: Überstand über 12 px, der mindestens 0,5 s hält (mw px,
    // mz ms), und wie lange der Pfeil am Stück stand (pw ms). Kürzeres ist die Bewegung des Mitlaufens.
    // Spur (Lauf 3, 18.12.2026): ab dem Senden in ms, jede Probe mit dem Ende über 12 px unter dem Feld (u px, Abstand
    // des Fadens zu seinem Ende d px, /h wenn die Seite verborgen ist) und die Zeitpunkte von Sichtbarkeit (H, V, erstes
    // Bild danach R), Tastatur (K+, K-), erstem Text (A) und Ende (F). Nur Zahlen, höchstens 80 Einträge.
    "function mark(s){if(A.sp.length<80&&(A.lauf||Date.now()-A.bis<2500))A.sp.push(s+(Date.now()-A.t0))}"
    "document.addEventListener('visibilitychange',function(){var v=document.visibilityState!=='hidden';mark(v?'V':'H');if(v)requestAnimationFrame(function(){mark('R')})});"
    "addEventListener('keyboardWillShow',function(){mark('K+')});addEventListener('keyboardWillHide',function(){mark('K-')});"
    // Nur Zeit, in der die Seite zeichnet (Lauf 3, Entscheid Design 18.12.2026): Solange XCTest den Baum der
    // Bedienelemente liest (Bild, Abfrage der Sonde), zeichnet die WebView nicht, ihre Timer laufen aber weiter. Ein
    // Zähler in requestAnimationFrame läuft mit. Eine Probe ohne neues Bild seit der letzten, oder bei verborgener Seite,
    // ist Pause (/s in der Spur) und verlängert den Überstand nicht; wurde gezeichnet und der Faden steht trotzdem, zählt
    // die Zeit wie bisher. Nach einer Pause gilt für den Weg zum Ende dieselbe Grenze, in gezeichneter Zeit; Lücken unter
    // 250 ms (der Simulator zeichnet zeitweise nur alle 150 bis 200 ms) setzen sie nicht zurück, das ist strenger.
    // st: längste Pause am Stück bei sichtbarer Seite (ms).
    "function bilder(){A.fr++;if(A.lauf||Date.now()-A.bis<2500)requestAnimationFrame(bilder);else A.bz=0}"
    "var lang=0,still=0,tAlt=0,frAlt=-1,pseit=0;function wache(){var t=Date.now(),u=ueber(),dt=tAlt?t-tAlt:0;tAlt=t;"
    "var weg=document.visibilityState==='hidden',steht=A.fr===frAlt||weg;frAlt=A.fr;"
    "if(steht){still+=dt;if(!weg&&still>A.st)A.st=still}else{if(still>=250)lang=0;still=0}"
    "if(u!==null&&u>12){if(!steht){lang+=dt;if(lang>=500){if(u>A.mw)A.mw=u;if(lang>A.mz)A.mz=lang}}"
    "if(A.sp.length<80){var F=document.querySelector('.chat-messages');A.sp.push((t-A.t0)+':u'+u+(F?'/d'+Math.round(F.scrollHeight-F.clientHeight-F.scrollTop):'')+(document.visibilityState==='hidden'?'/h':steht?'/s':''))}}else lang=0;"
    "if(pfeil()){if(!pseit)pseit=t;if(t-pseit>A.pw)A.pw=t-pseit}else pseit=0;"
    "if(A.lauf||t-A.bis<2500)setTimeout(wache,100);else A.wache=0}"
    "function sse(o){return enc.encode('data: '+JSON.stringify(o)+'\\n\\n')}"
    "function meta(s){var m={};for(var k=0;k<s.length;k++){var e=s[k][1];if(e.denkspur&&e.denkspur.dauer)m.denkspur=e.denkspur;if(e.email_draft)m.emailDraft=e.email_draft;if(e.bot_action)(m.botActions=m.botActions||[]).push(e.bot_action);if(e.approval_request)m.approval=e.approval_request}"
    "return Object.keys(m).length?'\\n\\n<!--msg_meta:'+btoa(unescape(encodeURIComponent(JSON.stringify(m))))+'-->':''}"
    // Schluss wie beim Server: fertig, Modell, dann die Antwort gespeichert (dieselbe Route, über die sonst die App nach
    // dem Strom speichert) und ihre ID als antwort_gespeichert; scheitert das Speichern, speichert die App wie bisher selbst
    "function schluss(c,s,konv){c.enqueue(sse({antwort_fertig:true}));c.enqueue(sse({antwort_modell:'sonnet'}));"
    "var t='';for(var k=0;k<s.length;k++)if(s[k][1].content)t+=s[k][1].content;"
    "var fertig=function(){c.enqueue(enc.encode('data: [DONE]\\n\\n'));c.close();mark('F');A.lauf=0;A.bis=Date.now()};"
    "if(!konv){fertig();return}"
    "return echt('/api/conversations/'+konv+'/messages',{method:'POST',headers:{'Content-Type':'application/json'},"
    "body:JSON.stringify({role:'assistant',content:t+meta(s)})}).then(function(r){return r.ok?r.json():null})"
    ".then(function(j){if(j&&j.id){A.gs++;c.enqueue(sse({antwort_gespeichert:true,nachricht_id:j.id}))}},function(){}).then(fertig)}"
    "function strom(f,konv){var s=fall(f),i=0;A.n++;A.lauf=1;A.mw=0;A.mz=0;A.pw=0;A.ab=0;lang=0;still=0;tAlt=0;frAlt=-1;A.st=0;pseit=0;A.sp=[];A.t0=Date.now();"
    "if(!A.wache){A.wache=1;setTimeout(wache,100)}if(!A.bz){A.bz=1;requestAnimationFrame(bilder)}"
    "return new ReadableStream({pull:function(c){if(i>=s.length)return schluss(c,s,konv);"
    "var x=s[i++];return new Promise(function(ok){setTimeout(function(){if(x[1].content&&!A.ab){A.ab=1;mark('A')}"
    "c.enqueue(sse(x[1]));ok()},x[0])})},"
    "cancel:function(){A.lauf=0;A.bis=Date.now()}})}"
    "function leer(){return Promise.resolve(new Response(null,{status:204}))}"
    "window.fetch=function(e,i){try{"
    "var u=typeof e==='string'?e:(e&&e.url)||String(e);"
    "var m=((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();"
    "var p=new URL(u,location.href).pathname;"
    "if(p==='/api/verweise/karten'&&m==='POST'){var vb={};try{vb=JSON.parse((i&&i.body)||'{}')}catch(y){}var va=Array.isArray(vb.verweise)?vb.verweise:[];if(va.length&&va.every(function(v){return /^(ev-messe|gmail:m-)/.test(String(v.id))}))return Promise.resolve(new Response(JSON.stringify({karten:va.map(function(v){return {art:v.art,id:v.id,stand:'da',felder:v.art==='termin'?{art:'termin',titel:'Besprechung Messestand Bern',start:messetag()+'T12:00:00+01:00',ende:null,ganztag:false,ort:'Sitzungszimmer',online:false,gaeste:2,gefunden:true}:{art:'mail',von:'Erfunden',betreff:'Erfunden',datum:null,anhang:false,anfang:null}}})}),{status:200,headers:{'Content-Type':'application/json'}}))}\n"
    "if(p==='/api/agent-sdk/vorwaermen')return leer();"
    // Umschrift fest (für Auftrag 52): ein erfundener Satz, den /api/chat danach fest beantwortet
    "if(p==='/api/voice/transcribe'){A.um=(A.um||0)+1;return Promise.resolve(new Response(JSON.stringify({text:'Rundgang Fall kurz: gesprochener Satz (erfunden).'}),"
    "{status:200,headers:{'Content-Type':'application/json'}}))}"
    "if(p==='/api/chat'){if(m!=='POST')return leer();"
    "var t='';try{var b=JSON.parse((i&&i.body)||'{}'),ms=b.messages||[];t=String((ms[ms.length-1]||{}).content||'')}catch(y){}"
    "var f=(t.match(/Fall\\s+([a-z\\u00e4\\u00f6\\u00fc]+)/i)||[])[1];"
    "if(!f)return Promise.resolve(new Response(enc.encode('data: [DONE]\\n\\n'),{status:200,headers:{'Content-Type':'text/event-stream'}}));"
    "var konv=b&&typeof b.conversationId==='string'&&/^[0-9a-f-]{36}$/i.test(b.conversationId)?b.conversationId:null;"
    "return Promise.resolve(new Response(strom(f.toLowerCase(),konv),{status:200,headers:{'Content-Type':'text/event-stream'}}))}"
    "if(MODELL.test(p)&&(m!=='GET'||/^\\/api\\/voice\\/realtime/.test(p)))A.nm++;"
    "if(/^\\/api\\/todos(\\/[^\\/]+)?$/.test(p)&&(m==='POST'||m==='PATCH'))A.nm++;"
    "}catch(x){}return echt(e,i)}})()";

static NSString *const kKalender =
    @"(function(){if(window.__rundgangKalender)return;window.__rundgangKalender=true;"
    "var echt=window.fetch.bind(window);"
    "function antwort(o){return new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json'}})}"
    "window.fetch=function(e,i){try{"
    "var u=typeof e==='string'?e:(e&&e.url)||String(e);"
    "var m=((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();"
    "var p=new URL(u,location.href).pathname;"
    "if(m==='GET'&&p==='/api/connections/list')return echt(e,i).then(function(r){return r.json()})"
    ".catch(function(){return {}}).then(function(j){j=j||{};var a=Array.isArray(j.apps)?j.apps:[];"
    "if(a.indexOf('calendar')<0)a=a.concat('calendar');j.apps=a;return antwort(j)});"
    "if(m==='GET'&&p==='/api/calendar/events')return Promise.resolve(antwort({events:[],connected:true}));"
    "if(m==='GET'&&p==='/api/calendar/konten')return Promise.resolve(antwort({kalender:[{schluessel:'google',"
    "provider:'google',name:'Kalender (erfunden)',adresse:'kalender@beispiel.ch'}],getrennt:[]}));"
    "}catch(x){}return echt(e,i)}})()";

// Scroll-Ereignisse des Fadens so viele Bilder später (RUNDGANG_SCROLL_SPAET, Auftrag 51): Am iPhone rollt der Faden im
// UI-Prozess, seine scroll-Ereignisse erreichen die Seite rund zwei Bilder später als im Simulator, auch die eines Rollens,
// das die Seite selbst machte. Wie tests/e2e/faden-iphone-unten.spec.ts (`spaet`): das echte Ereignis am Faden wird
// angehalten und n Bilder später als neues gesendet; nur .chat-messages, sonst nichts.
static NSString *const kSpaet =
    @"(function(){if(window.__rundgangSpaet)return;var n0=window.__rundgangSpaet=%ld;"
    "addEventListener('scroll',function(e){var el=e.target;"
    "if(!e.isTrusted||!(el instanceof HTMLElement)||!el.classList.contains('chat-messages'))return;"
    "e.stopImmediatePropagation();var n=n0;"
    "function bild(){if(--n>0)requestAnimationFrame(bild);else setTimeout(function(){el.dispatchEvent(new Event('scroll'))},2)}"
    "requestAnimationFrame(bild)},{capture:true})})()";

// Anruf ohne Sprachdienst und ohne Modell (-RundgangAnruf, Weg 12, Regel 17.12.2026): ein stilles Mikrofon (Oszillator mit
// Lautstärke 0, kein Ton geht hinaus), der Status der Sprache ohne Live-Weg (die Abschnitt-Erkennung sendet bei Stille
// nichts), Vorlesen und Live-Token beantwortet die Sonde selbst mit 204. Das Gespräch steht also mit Leiste, hört aber
// nichts und spricht nie. Nach kAntwort angehängt: liegt aussen, /api/chat und Vorwärmen beantwortet weiter kAntwort.
static NSString *const kAnruf =
    @"(function(){if(window.__rundgangAnruf)return;var R=window.__rundgangAnruf={um:0,dv:0};"
    "function still(){R.um++;var C=window.AudioContext||window.webkitAudioContext;var c=new C(),o=c.createOscillator(),"
    "g=c.createGain(),d=c.createMediaStreamDestination();g.gain.value=0;o.connect(g);g.connect(d);o.start();"
    "return Promise.resolve(d.stream)}"
    "var md=navigator.mediaDevices,MP=window.MediaDevices&&window.MediaDevices.prototype;"
    "if(MP){try{Object.defineProperty(MP,'getUserMedia',{value:still,configurable:true,writable:true})}catch(x){}}"
    "if(md){try{Object.defineProperty(md,'getUserMedia',{value:still,configurable:true,writable:true})}catch(x){try{md.getUserMedia=still}catch(y){}}}"
    "else{try{Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:still},configurable:true})}catch(x){}}"
    "var echt=window.fetch;"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e);var p=new URL(u,location.href).pathname;"
    "if(p==='/api/voice/status')return echt.call(window,e,i).then(function(r){return r.json().then(function(j){"
    "j=j||{};j.realtime=false;j.inselLive=false;"
    "return new Response(JSON.stringify(j),{status:r.status,headers:{'Content-Type':'application/json'}})})});"
    "if(p.indexOf('/api/voice/tts')===0||p.indexOf('/api/voice/realtime')===0){R.dv++;"
    "return Promise.resolve(new Response(null,{status:204}))}"
    "}catch(x){}return echt.apply(window,arguments)}})()";

// Nur lesen (Auftrag 73, Prüfkonto von Apple auf Produktion, -RundgangNurLesen): die Seite schreibt nichts. Jede Anfrage
// ausser GET, HEAD und OPTIONS hält die Sonde zurück (fetch, XMLHttpRequest, sendBeacon) und antwortet 403, ausgenommen
// das Anmelden und Abmelden bei Supabase (/auth/v1/token, /auth/v1/logout). Zuerst eingehängt, damit auch die feste
// Antwort (kAntwort) und jede spätere Hülle durch sie gehen. Zählt jede zurückgehaltene Anfrage mit Art und Pfad (IDs
// ersetzt, keine Abfrage, kein Inhalt) im lokalen Speicher der Seite, damit die Zahl Neustarts übersteht.
static NSString *const kNurLesen =
    @"(function(){if(window.__rgNurLesen)return;var K='rgNurLesen',L=null;"
    "try{L=JSON.parse(localStorage.getItem(K)||'null')}catch(x){}if(!L||typeof L.n!=='number')L={n:0,p:[]};window.__rgNurLesen=L;"
    "function frei(m,u){m=String(m||'GET').toUpperCase();if(m==='GET'||m==='HEAD'||m==='OPTIONS')return true;"
    "try{var p=new URL(u,location.href).pathname;if(p.slice(-14)==='/auth/v1/token'||p.slice(-15)==='/auth/v1/logout')return true}catch(x){}return false}"
    "function merk(m,u){L.n++;var s='?';try{var x=new URL(u,location.href);s=(x.host===location.host?'':x.host)+x.pathname}catch(y){}"
    "s=String(m).toUpperCase()+' '+s.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi,':id').slice(0,80);"
    "if(L.p.indexOf(s)<0&&L.p.length<40)L.p.push(s);try{localStorage.setItem(K,JSON.stringify(L))}catch(z){}}"
    "var echt=window.fetch.bind(window);"
    "window.fetch=function(e,i){var u=typeof e==='string'?e:(e&&e.url)||String(e);var m=(i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET';"
    "if(!frei(m,u)){merk(m,u);return Promise.resolve(new Response(JSON.stringify({error:'Rundgang: nur lesen'}),{status:403,headers:{'Content-Type':'application/json'}}))}"
    "return echt(e,i)};"
    "var X=XMLHttpRequest.prototype,xo=X.open,xs=X.send;"
    "X.open=function(m,u){this.__rgA=[m,u];return xo.apply(this,arguments)};"
    "X.send=function(){var a=this.__rgA||['GET',''];if(!frei(a[0],a[1])){merk(a[0],a[1]);var t=this;setTimeout(function(){try{t.abort()}catch(x){}},0);return}"
    "return xs.apply(this,arguments)};"
    "if(navigator.sendBeacon){try{navigator.sendBeacon=function(u){merk('BEACON',u);return true}}catch(x){}}})()";

// Hell und dunkel ohne gespeicherte Einstellung (Auftrag 73, -RundgangThemaAuto): «auto» in den lokalen Speicher der
// Seite, vor ihrem ersten Skript. Die Seite liest ihn vor der Wahl des Kontos und folgt dann dem Aussehen des Simulators.
static NSString *const kThemaAuto = @"try{localStorage.setItem('theme','auto')}catch(x){}";

// Ersatz-Stimme (Auftrag 73, -RundgangStimme): getUserMedia liefert einen Strom aus der Seite selbst, ein Ton mit
// silbenartig schwankender Lautstärke (3 Hz), damit der Stimmring etwas hört. Er geht nur in den Strom, nie an den
// Lautsprecher, und nie an einen Dienst; der Weg endet mit «Verwerfen».
static NSString *const kStimme =
    @"(function(){if(window.__rgStimme)return;var S=window.__rgStimme={n:0};"
    "function stimme(){S.n++;var C=window.AudioContext||window.webkitAudioContext;var c=new C(),o=c.createOscillator(),l=c.createOscillator(),"
    "lg=c.createGain(),g=c.createGain(),d=c.createMediaStreamDestination();o.type='sawtooth';o.frequency.value=180;l.frequency.value=3;"
    "lg.gain.value=0.25;g.gain.value=0.3;l.connect(lg);lg.connect(g.gain);o.connect(g);g.connect(d);o.start();l.start();"
    "try{c.resume()}catch(x){}return Promise.resolve(d.stream)}"
    "var md=navigator.mediaDevices,MP=window.MediaDevices&&window.MediaDevices.prototype;"
    "if(MP){try{Object.defineProperty(MP,'getUserMedia',{value:stimme,configurable:true,writable:true})}catch(x){}}"
    "if(md){try{Object.defineProperty(md,'getUserMedia',{value:stimme,configurable:true,writable:true})}catch(x){try{md.getUserMedia=stimme}catch(y){}}}"
    "else{try{Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:stimme},configurable:true})}catch(x){}}})()";

// Langsames Netz für «Neuer Chat» (Auftrag 77, -RundgangNeuLangsam): POST /api/conversations mit «neu» geht erst nach 8 s
// an den Server. XCUITest braucht nach dem Tipp auf «Neuer Chat» rund 2 s, bis die Tastatur offen ist; ohne Verzögerung
// stand der neue Chat nach etwa 1 s, also vor dem ersten Zeichen. So kommt er, während der Test tippt (Nachtrag F6).
static NSString *const kNeuLangsam =
    @"(function(){if(window.__rgNeu)return;var N=window.__rgNeu={n:0,fertig:-1};var echt=window.fetch.bind(window);"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||'';var m=String((i&&i.method)||(e&&e.method)||'GET').toUpperCase();"
    "var b=i&&typeof i.body==='string'?i.body:'';"
    "if(m==='POST'&&new URL(u,location.href).pathname==='/api/conversations'&&b.indexOf('\"neu\":true')>=0){N.n++;N.fertig=-1;"
    "return new Promise(function(r){setTimeout(r,8000)}).then(function(){return echt(e,i)})"
    ".then(function(x){N.fertig=performance.now();return x},function(f){N.fertig=performance.now();throw f})}}catch(x){}"
    "return echt(e,i)}})()";

// Nachlauf 79 (-RundgangGlasFarbe): liest mit, welches glass.activeHex die Seite der Hülle schickt (Haken an
// webkit.messageHandlers.nativeChrome.postMessage, die Meldung geht unverändert weiter). Nur die Farbe, sonst nichts.
static NSString *const kGlasFarbe =
    @"(function(){if(window.__rgGlas)return;var G=window.__rgGlas={n:0,a:'',w:'',wk:'',h:0};"
    "try{var H=window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.nativeChrome;"
    "if(H&&typeof H.postMessage==='function'){var o=H.postMessage;"
    "H.postMessage=function(m){try{var g=m&&m.glass;if(g&&typeof g==='object'&&('activeHex' in g)){G.n++;G.a=String(g.activeHex||'')}}catch(x){}"
    "return o.apply(H,arguments)};G.h=H.postMessage!==o?1:0}}catch(x){}})()";

// Was wirklich hinausgeht (Auftrag 81, -RundgangHinaus): zuerst eingehängt, also innerste Hülle um fetch: jede Anfrage,
// die hier ankommt, geht an den Server. hm zählt die an einen Weg mit Modell oder bezahltem Sprachdienst (jede Methode,
// ohne /api/voice/status und /api/chat/laufend), hl nennt die Schreibaufrufe mit Pfad (IDs ersetzt). Über Neuladen hinweg.
static NSString *const kHinaus =
    @"(function(){if(window.__rgHinaus)return;var K='rgHinaus',H=null;try{H=JSON.parse(sessionStorage.getItem(K)||'null')}catch(x){}"
    "H=window.__rgHinaus=H&&H.l?H:{m:0,l:{}};"
    "var MODELL=/^\\/api\\/(chat(\\/(?!laufend)|$)|voice\\/(?!status)|mail\\/ai|mail\\/termin|agent-sdk|agent(\\/|$)|computer|arbeitsplatz|onboarding\\/einlesen|team\\/feedback|meetings\\/[^\\/]+\\/(ablauf|extract|transcribe)|todos\\/vorschlag)/;"
    // Zwei reine Lesewege aus der Datenbank, ohne Modell: Bewertungen im Chat, Mail-Liste nach Gruppen
    "var LESEN=/^\\/api\\/(chat\\/reactions|arbeitsplatz\\/prio-inbox)$/;"
    "var echt=window.fetch.bind(window);window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e);"
    "var m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase(),x=new URL(u,location.href);"
    "if(x.origin===location.origin){var mo=MODELL.test(x.pathname)&&!(m==='GET'&&LESEN.test(x.pathname));if(mo)H.m++;"
    "if(mo||(m!=='GET'&&m!=='HEAD')){var s=m+' '+x.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi,':id').slice(0,70);H.l[s]=(H.l[s]||0)+1;"
    "try{sessionStorage.setItem(K,JSON.stringify(H))}catch(z){}}}}catch(y){}return echt(e,i)}})()";

// Aussehen der App fest (Auftrag 81, -RundgangThemaHell, -RundgangThemaDunkel): die Wahl der Person weicht vom Simulator ab
static NSString *const kThemaFest = @"try{localStorage.setItem('theme','%@')}catch(x){}";

// Ersatz-Stimme mit Pausen (Auftrag 81, -RundgangStimmeTakt): 1,5 s Silben, 1 s Stille, im Kreis. Am Film ist damit
// messbar, ob der Ring der Stimme folgt oder von selbst läuft.
static NSString *const kStimmeTakt =
    @"(function(){if(window.__rgStimme)return;var S=window.__rgStimme={n:0};"
    "function stimme(){S.n++;var C=window.AudioContext||window.webkitAudioContext;var c=new C(),o=c.createOscillator(),l=c.createOscillator(),"
    "lg=c.createGain(),g=c.createGain(),tor=c.createGain(),d=c.createMediaStreamDestination();o.type='sawtooth';o.frequency.value=180;l.frequency.value=3;"
    "lg.gain.value=0.25;g.gain.value=0.3;l.connect(lg);lg.connect(g.gain);o.connect(g);g.connect(tor);tor.connect(d);"
    "var t=c.currentTime;for(var k=0;k<40;k++){tor.gain.setValueAtTime(1,t+k*2.5);tor.gain.setValueAtTime(0,t+k*2.5+1.5)}o.start();l.start();"
    "try{c.resume()}catch(x){}return Promise.resolve(d.stream)}"
    "var md=navigator.mediaDevices,MP=window.MediaDevices&&window.MediaDevices.prototype;"
    "if(MP){try{Object.defineProperty(MP,'getUserMedia',{value:stimme,configurable:true,writable:true})}catch(x){}}"
    "if(md){try{Object.defineProperty(md,'getUserMedia',{value:stimme,configurable:true,writable:true})}catch(x){try{md.getUserMedia=stimme}catch(y){}}}"
    "else{try{Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:stimme},configurable:true})}catch(x){}}})()";

// Store-Bilder (Auftrag 64, 18.12.2026): mit dem Startargument -RundgangStore spielt die Seite ein Postfach und einen
// Kalender vor (Entscheid Design: Mail und Termin aus festen erfundenen Antworten der Sonde, die App zeichnet sie
// unverändert). /api/connections/list bekommt «gmail» und «calendar» dazu, Liste, Inhalt und Konten der Mail sind fest
// (dieselben erfundenen Mails wie tests/e2e/fixtures/mail-erfunden.ts der App, an Lea Muster), der Kalender hat einen
// Termin heute um 09:00. Was in der Datenbank liegt, kommt vom Server: Postinos gespeicherter Entwurf
// (GET /api/mail/drafts/m-laura), aus dem die Sonde die Liste der vorbereiteten Antworten baut; Speichern desselben
// Entwurfs (PUT) beantwortet sie, ohne zu schreiben. Jeder Weg mit Modell (Zusammenfassung, Entwurf, Termin aus der
// Mail, Senden im Chat, Stimme) bekommt eine feste Antwort und zählt (nm, über Neuladen hinweg); nichts davon
// erreicht den Server. Für die Messung: snm (Zahl), sdr (Entwurf vom Server da), stz (Zeitzone der Seite).
static NSString *const kStore =
    @"(function(){if(window.__rgStore)return;\n"
    "var S=window.__rgStore={nm:0,pf:{},dr:0,tz:''};try{S.nm=+sessionStorage.getItem('rgStoreNm')||0}catch(x){}\n"
    "function nmPlus(){S.nm++;try{sessionStorage.setItem('rgStoreNm',String(S.nm))}catch(x){}}\n"
    "try{S.tz=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(x){}\n"
    "var echt=window.fetch.bind(window);\n"
    "function j(o,s){return Promise.resolve(new Response(JSON.stringify(o),{status:s||200,headers:{'Content-Type':'application/json'}}))}\n"
    "function leer(){return Promise.resolve(new Response(null,{status:204}))}\n"
    "function tag(d,h,mi){var x=new Date();x.setDate(x.getDate()+d);x.setHours(h,mi||0,0,0);return x}\n"
    "var LEA={name:'Lea Muster',email:'lea.muster@example.com'},JAN={name:'Jan Moser',email:'jan.moser@example.com'};\n"
    "function mail(id,from,subject,snippet,date,extra){var m={id:'gmail:'+id,threadId:'t-'+id,from:from,to:'Lea Muster <lea.muster@example.com>',subject:subject,snippet:snippet,date:date.toISOString(),isUnread:true,hasAttachments:false,isFromSpaceBot:false,isStarred:false,isForwarded:false,category:'arbeit',triage:'info',classifying:false,konto:'gmail'};for(var k in extra)m[k]=extra[k];return m}\n"
    "var LISTE=[\n"
    "mail('m-laura','Laura Brunner <laura.brunner@example.com>','Fwd: Messestand Bern 2027, Vorschlag f\\u00fcr Fl\\u00e4che und Aufbau','Zur Info f\\u00fcr morgen: Tobias hat mir nach unserem Treffen seinen Vorschlag geschickt.',tag(-1,18,33),{isForwarded:true}),\n"
    "mail('m-marco','Marco Keller <marco.keller@example.com>','Re: Termin n\\u00e4chste Woche verschieben','K\\u00f6nnen wir das Treffen auf Mittwoch schieben?',tag(-1,17,10),{category:'updates'}),\n"
    "mail('m-druck','Druckerei Aare <auftrag@druckerei-aare.example.com>','Gut zum Druck: Flyer Fr\\u00fchling','Im Anhang das Gut zum Druck f\\u00fcr die Flyer.',tag(-1,15,2),{hasAttachments:true,isStarred:true}),\n"
    "mail('m-sandra','Sandra Meier <sandra.meier@example.com>','Danke','Danke dir f\\u00fcr das gute Gespr\\u00e4ch heute.',tag(-1,13,45),{isUnread:false,category:'persoenlich'}),\n"
    "mail('m-peter','Peter Graf <peter.graf@example.com>','Rechnung 2026-118','Anbei die Rechnung f\\u00fcr November.',tag(-3,10,0),{isUnread:false,category:'finanzen',hasAttachments:true}),\n"
    "mail('m-projekt','Projektteam Website <web@projektteam.example.com>','Neue Startseite: zweiter Entwurf','Hier der zweite Entwurf der Startseite.',tag(-3,9,5),{isUnread:false})];\n"
    // Rundgang vor dem Release (-RundgangViel): genug Zeilen, damit Liste und Kalender unter Kopf und Leiste durchrollen
    "if(window.__rgViel)['Offerte Fenster','Lieferschein 4410','Protokoll Baustelle','Terminplan Januar','Fotos vom Aufbau','Muster Teppich','Parkplatz Messe','Anfrage Beschriftung','Preisliste 2027','R\\u00fcckmeldung Entwurf'].forEach(function(t,n){"
    "LISTE.push(mail('m-viel-'+n,'Beispiel '+(n+1)+' <beispiel'+(n+1)+'@example.com>',t+' (erfunden)','Eine erfundene Mail f\\u00fcr den Rundgang, damit die Liste rollt.',tag(-4-n,9,n),{isUnread:false}))});\n"
    "if(window.__rgSchub)LISTE.splice(2,0,mail('m-news','Muster Magazin <news@example.com>','Newsletter Januar (erfunden)','Zw\\u00f6lf erfundene Beitr\\u00e4ge.',tag(-1,16,0),{isUnread:false}));\n"
    "if(window.__rgBlatt)LISTE.splice(1,0,mail('m-lang','Anna-Katharina Beispiel-Mustermann <anna-katharina.beispiel-mustermann.verwaltung@liegenschaften-musterhausen.example.com>','Einladung zur Besichtigung der neuen Ausstellungsr\\u00e4ume in Musterhausen am Dienstag (erfunden)','Eine erfundene Mail mit langer Adresse und langem Betreff.',tag(-1,18,0),{isUnread:false}));\n"
    "function news(){var h='<table width=\"600\" style=\"width:600px;font-family:Arial\"><tr><td style=\"background:#00449e;color:#ffffff;padding:24px;font-size:24px\">Newsletter Januar</td></tr><tr><td><a href=\"https://example.com/rundgang\" style=\"display:block;padding:18px 0;font-size:18px\">Link am linken Rand</a></td></tr>';for(var k=1;k<=12;k++)h+='<tr><td style=\"padding:20px 0;border-bottom:1px solid #cccccc\"><h2>Beitrag '+k+' (erfunden)</h2><p>Ein erfundener Absatz, damit der Newsletter lang genug zum Rollen ist. Er steht am linken Rand.</p></td></tr>';return h+'</table>'}\n"
    "var BRAUCHT={'gmail:m-laura':'Wartet auf dich','gmail:m-druck':'Wartet auf dich'};\n"
    "var LAURA_HTML='<div dir=\"ltr\"><div>Hoi Lea, hoi Jan</div><div><br></div>'+\n"
    "'<div>Zur Info f\\u00fcr morgen: Tobias hat mir nach unserem Treffen Anfang Dezember seinen Vorschlag f\\u00fcr den Messestand in Bern geschickt. Ich habe ihm versprochen, mich bis Freitag zu melden.</div><div><br></div>'+\n"
    "'<div>Schaut ihn euch bitte vor der Besprechung morgen um 9 Uhr an, dann k\\u00f6nnen wir dort entscheiden, ob wir die gr\\u00f6ssere Fl\\u00e4che nehmen.</div><div><br></div>'+\n"
    "'<div>Drei Punkte sind offen: die Fl\\u00e4che (24 oder 36 Quadratmeter), der Strom f\\u00fcr die zwei Bildschirme und wer am Sonntag aufbaut.</div><div><br></div>'+\n"
    "'<div>Liebe Gr\\u00fcsse<br>Laura</div><br>'+\n"
    "'<div class=\"gmail_quote\"><div dir=\"ltr\" class=\"gmail_attr\">---------- Forwarded message ---------<br>Von: Tobias Wyss &lt;tobias.wyss@example.com&gt;<br>Date: Mi., 2. Dez. 2026 um 10:50<br>Subject: Messestand Bern 2027<br>To: Laura Brunner &lt;laura.brunner@example.com&gt;<br></div><br>'+\n"
    "'<div dir=\"ltr\">Hallo Laura, wie besprochen mein Vorschlag f\\u00fcr den Stand. Die gr\\u00f6ssere Fl\\u00e4che liegt direkt beim Eingang und kostet 1800 Franken mehr.</div></div></div>';\n"
    "var TEXTE={\n"
    "'m-laura':'Hoi Lea, hoi Jan\\n\\nZur Info f\\u00fcr morgen: Tobias hat mir nach unserem Treffen Anfang Dezember seinen Vorschlag f\\u00fcr den Messestand in Bern geschickt. Ich habe ihm versprochen, mich bis Freitag zu melden.\\n\\nSchaut ihn euch bitte vor der Besprechung morgen um 9 Uhr an, dann k\\u00f6nnen wir dort entscheiden, ob wir die gr\\u00f6ssere Fl\\u00e4che nehmen.',\n"
    "'m-marco':'Hallo Lea\\n\\nK\\u00f6nnen wir das Treffen von Dienstag auf Mittwoch schieben? Am Dienstag bin ich den ganzen Tag beim Kunden.\\n\\nGruss\\nMarco',\n"
    "'m-druck':'Guten Tag\\n\\nIm Anhang finden Sie das Gut zum Druck f\\u00fcr die Flyer Fr\\u00fchling. Bitte geben Sie es bis Donnerstag frei, dann liefern wir am Montag.\\n\\nFreundliche Gr\\u00fcsse\\nDruckerei Aare',\n"
    "'m-sandra':'Hallo Lea\\n\\nDanke dir f\\u00fcr das gute Gespr\\u00e4ch heute. Ich melde mich n\\u00e4chste Woche.\\n\\nSandra'};\n"
    "if(window.__rgViel){var lang='Hallo Lea';for(var ab=1;ab<=14;ab++)lang+='\\n\\nAbsatz '+ab+' (erfunden). Danke dir f\\u00fcr das gute Gespr\\u00e4ch heute. Diese Mail ist lang, damit sie unter Kopf und Leiste durchrollt.';TEXTE['m-sandra']=lang+'\\n\\nSandra'}\n"
    "function absender(f){var m=f.match(/^(.*?)\\s*<([^>]+)>$/);return m?{name:m[1],email:m[2]}:{name:'',email:f}}\n"
    "function detail(raw){for(var k=0;k<LISTE.length;k++){var m=LISTE[k];if(m.id!=='gmail:'+raw)continue;\n"
    "var d={id:raw,threadId:m.threadId,from:absender(m.from),subject:m.subject,snippet:m.snippet,date:m.date,isRead:!m.isUnread,hasAttachments:m.hasAttachments,labels:['INBOX'],to:[LEA],body:TEXTE[raw]||(m.snippet+'\\n\\nFreundliche Gr\\u00fcsse')};\n"
    "if(raw==='m-laura'){d.to=[LEA,JAN];d.isForwarded=true;d.bodyHtml=LAURA_HTML;d.forwardedInfo={originalFrom:{name:'Tobias Wyss',email:'tobias.wyss@example.com'},originalDate:'2026-12-02T09:50:00.000Z',originalSubject:'Messestand Bern 2027'}}\n"
    "if(raw==='m-druck')d.attachments=[{id:'a-gzd',filename:'flyer-fruehling-gzd.pdf',mimeType:'application/pdf',size:1240000}];\n"
    "if(raw==='m-news')d.bodyHtml=news();\n"
    "return d}return null}\n"
    "// One appointment today: 09:00 (the meeting Laura's mail names), later in the day if 09:00 is already near\n"
    "function termin(){var n=new Date(),s=tag(0,9,0);if(n.getTime()>s.getTime()-15*60000){s=new Date(n.getTime());s.setMinutes(0,0,0);s.setHours(s.getHours()+2)}\n"
    "var e=new Date(s.getTime()+3600000);return {id:'ev-messe',provider:'googlecalendar',konto:'googlecalendar',title:'Besprechung Messestand Bern',start:s.toISOString(),end:e.toISOString(),location:'Sitzungszimmer',isAllDay:false,allDay:false,attendees:[{email:'laura.brunner@example.com',name:'Laura Brunner'},{email:'jan.moser@example.com',name:'Jan Moser'}]}}\n"
    "function viele(){var o=[];for(var d=0;d<6;d++)[[8,0,'Tagesstart'],[11,0,'R\\u00fcckruf Offerte'],[13,30,'Baustelle Nord'],[16,0,'Planung Team']].forEach(function(z,n){"
    "var s=tag(d,z[0],z[1]);o.push(Object.assign({},termin(),{id:'ev-viel-'+d+'-'+n,title:z[2]+' (erfunden)',start:s.toISOString(),end:new Date(s.getTime()+2700000).toISOString(),attendees:[]}))});return o}\n"
    "var MODELL=/^\\/api\\/(chat(\\/(?!laufend)|$)|voice\\/|mail\\/ai|mail\\/termin|agent-sdk|agent\\/|computer|onboarding\\/einlesen|team\\/feedback|meetings\\/[^\\/]+\\/(ablauf|extract|transcribe)|todos\\/vorschlag)/;\n"
    "window.fetch=function(e,i){try{\n"
    "var u=typeof e==='string'?e:(e&&e.url)||String(e);\n"
    "var m=((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();\n"
    "var url=new URL(u,location.href);if(url.origin!==location.origin)return echt(e,i);var p=url.pathname;\n"
    "if(p.indexOf('/api/')===0){var key=m+' '+p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g,':id');S.pf[key]=(S.pf[key]||0)+1}\n"
    "if(m==='GET'&&p==='/api/connections/list')return echt(e,i).then(function(r){return r.json()}).catch(function(){return {}}).then(function(o){o=o||{};var a=Array.isArray(o.apps)?o.apps:[];\n"
    "['gmail','calendar'].forEach(function(x){if(a.indexOf(x)<0)a=a.concat(x)});o.apps=a;return new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json'}})});\n"
    "if(p==='/api/calendar/events')return j({events:[termin()].concat(window.__rgViel?viele():[]),connected:true});\n"
    "// Hints come from the server; only the card for a missing mailbox goes, the pictures show a connected mailbox\n"
    "if(m==='GET'&&p==='/api/hinweise')return echt(e,i).then(function(r){if(!r.ok)return r;return r.clone().json().then(function(o){if(o&&Array.isArray(o.karten))o.karten=o.karten.filter(function(k){return !k||k.id!=='mail-verbinden'});return new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})}).catch(function(){return r})});\n"
    "if(p==='/api/calendar/konten')return j({kalender:[{schluessel:'google',provider:'google',name:'Kalender (erfunden)',adresse:'lea.muster@example.com'}],getrennt:[]});\n"
    // Zweites Postfach (-RundgangZweiKonten): eine erfundene Mail; ?konto= zeigt nur das gewählte
    "var K2='outlook.52525252-5252-4252-8252-525252525252';if(window.__rgKonten2&&p==='/api/mail/inbox'){var ko=url.searchParams.get('konto'),zw=Object.assign({},LISTE[3],{id:K2+':m-zwei',threadId:'t-m-zwei',subject:'Zweites Postfach (erfunden)',konto:K2}),el=LISTE.map(function(e){return Object.assign({konto:'gmail'},e)});return j({emails:ko===K2?[zw]:ko?el:el.slice(0,2).concat([zw],el.slice(2)),hasMore:false,nextPageToken:null,postino:{braucht:Object.keys(BRAUCHT),abgelegt:[],unsortiert:0,gruende:BRAUCHT,worum:{}}})}\n"
    "if(window.__rgKonten2&&p==='/api/mail/konten')return m==='GET'?j({konten:[{id:null,schluessel:'gmail',provider:'gmail',adresse:LEA.email,name:null,haupt:true,ungelesen:3,standard:true},{id:K2.slice(8),schluessel:K2,provider:'outlook',adresse:'lea@verein.example.com',name:'Verein',haupt:false,ungelesen:1}]}):j({success:true});\n"
    "if(p==='/api/mail/inbox')return j({emails:LISTE,hasMore:false,nextPageToken:null,postino:{braucht:Object.keys(BRAUCHT),abgelegt:[],unsortiert:0,gruende:BRAUCHT,worum:{}}});\n"
    "if(p.indexOf('/api/mail/messages/')===0){var id=decodeURIComponent(p.slice(19)).replace(/^gmail:/,'');if(window.__rgSchub&&id==='m-peter')return Promise.reject(new TypeError('Load failed'));var d=detail(id);if(d&&window.__rgMailLangsam)return new Promise(function(f){setTimeout(function(){f(j(d))},4000)});return d?j(d):j({error:'Diese Mail gibt es nicht.'},404)}\n"
    "if(p==='/api/mail/sent'||p==='/api/mail/archived')return j({emails:[],hasMore:false,nextPageToken:null});\n"
    "if(p==='/api/mail/konten')return j({konten:[{schluessel:'gmail',provider:'gmail',adresse:LEA.email,name:null,haupt:true,ungelesen:0,standard:true}]});\n"
    "if(p.indexOf('/api/mail/sync')===0)return j({success:true,neu:0});\n"
    "if(p==='/api/mail/postino'||p==='/api/mail/archive'||p==='/api/mail/mark-read'||p==='/api/mail/star')return j({success:true,vorher:null});\n"
    "// Postino's saved draft comes from the server (email_drafts on Staging); the list of prepared replies is built from it\n"
    "if(p==='/api/mail/drafts'){if(m!=='GET')return j({prepared:0,failed:0});\n"
    "return echt('/api/mail/drafts/m-laura',{credentials:'same-origin',cache:'no-store'}).then(function(r){return r.ok?r.json():{}}).catch(function(){return {}}).then(function(o){if(window.__rgBereit)o={draft:{draft_text:__rgBereit.text,generated_at:new Date().toISOString(),note:null}};\n"
    "var dr=o&&o.draft&&typeof o.draft.draft_text==='string'?o.draft:null;S.dr=dr?1:0;\n"
    "var em=dr?[Object.assign({},LISTE[0],{preparedDraft:{text:dr.draft_text,generatedAt:dr.generated_at,note:dr.note||null,offen:window.__rgBereit?__rgBereit.offen:null}})]:[];\n"
    "return new Response(JSON.stringify({ownerId:'sonde',emails:em,pending:0}),{status:200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})})}\n"
    "if(p.indexOf('/api/mail/drafts/')===0&&m!=='GET')return j({success:true});\n"
    "if(p==='/api/mail/ai/summary'){nmPlus();return j({summary:{inhalt:'Laura leitet den Vorschlag von Tobias f\\u00fcr den Messestand weiter.',aktion:'Vorschlag vor 9 Uhr ansehen',kategorie:'aktion'}})}\n"
    "if(p.indexOf('/api/mail/ai/')===0){if(p!=='/api/mail/ai/categorize'&&p!=='/api/mail/ai/triage')nmPlus();return j({categories:{},success:true})}\n"
    "if(p==='/api/mail/termin/vorschlaege')return j({slots:[],dauer:30,vorname:null});\n"
    "if(p.indexOf('/api/mail/termin/')===0){nmPlus();return j({termin:null,abgleich:null})}\n"
    "if(p.indexOf('/api/mail/')===0&&p.indexOf('/api/mail/drafts/')!==0)return j({});\n"
    "if(p==='/api/agent-sdk/vorwaermen')return leer();\n"
    // Läuft die feste Antwort mit (-RundgangAntwort, -RundgangAnruf), beantwortet sie Chat und Stimme, nicht diese Sonde
    "if(window.__rundgangAntwort&&/^\\/api\\/(chat$|voice\\/)/.test(p))return echt(e,i);\n"
    "if(p==='/api/chat'&&m==='POST'){nmPlus();return Promise.resolve(new Response(new TextEncoder().encode('data: [DONE]\\n\\n'),{status:200,headers:{'Content-Type':'text/event-stream'}}))}\n"
    "if(p.indexOf('/api/voice/')===0&&p!=='/api/voice/status'){nmPlus();return leer()}\n"
    "if(MODELL.test(p)&&m!=='GET'){nmPlus();return leer()}\n"
    "}catch(x){}return echt(e,i)}})();\n";

// Postino im Team (Auftrag 81 d, -RundgangPostino): das Testkonto hat nur den SPACE Bot; die Antwort von GET /api/team
// bekommt Postino dazu (Felder wie BotSummary, erfundene Kennung). Auf dem Server entsteht nichts
static NSString *const kPostino =
    @"(function(){if(window.__rgPostino)return;window.__rgPostino=1;var echt=window.fetch.bind(window);window.fetch=function(e,i){try{"
    "var u=typeof e==='string'?e:(e&&e.url)||String(e),x=new URL(u,location.href),m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();"
    "if(m==='GET'&&x.origin===location.origin&&x.pathname==='/api/team')return echt(e,i).then(function(r){if(!r.ok)return r;return r.clone().json().then(function(o){"
    "var b=o&&o.bots;if(!Array.isArray(b)||!b.length||b.some(function(z){return z.templateId==='postfach'}))return r;"
    "o.bots=b.concat([Object.assign({},b[0],{id:'81818181-8181-4181-8181-818181818181',handle:'postino',name:'Postino',color:'teal',templateId:'postfach',isDefault:false,leitet:undefined,archivedAt:null,"
    "roleSummary:'Sichtet das Postfach und schreibt Antworten im eigenen Ton.'})]);"
    "return new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json'}})}).catch(function(){return r})})}catch(z){}return echt(e,i)}})()";

// Auftrag 93, -RundgangPilleAlt: die Hülle meldet die Pille nicht (data-native-kopf-mitte), wie jeder Build bis 1.0.12;
// die Seite zeigt dann ihre eigene. Nimmt das Kennzeichen weg, bevor die Seite es liest (Beobachter am html).
static NSString *const kPilleAlt =
    @"(function(){function weg(){var d=document.documentElement;if(d&&d.hasAttribute('data-native-kopf-mitte'))d.removeAttribute('data-native-kopf-mitte')}"
    "new MutationObserver(weg).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-native-kopf-mitte']});weg()})()";

// Auftrag 93, -RundgangHellerInhalt: jede zweite Nachricht steht auf hellem oder farbigem Grund, damit der Kopf über
// hellem und wechselndem Inhalt zu sehen ist; der Faden beginnt dafür ganz oben (in der App erst unter dem Kopf)
static NSString *const kHellerInhalt =
    @"document.addEventListener('DOMContentLoaded',function(){var s=document.createElement('style');"
    "s.textContent=':root{--chat-kopf-kante:0px!important}.chat-messages .chat-message:nth-child(odd){background:#f5f5f2!important}.chat-messages .chat-message:nth-child(odd) *{color:#111!important}'"
    "+'.chat-messages .chat-message:nth-child(4n+2){background:#e0a13a!important}';document.head.appendChild(s)})";

// Auftrag 93, -RundgangLangerName: der erste Bot in der Antwort von GET /api/team heisst lang (erfunden); auf dem Server
// entsteht nichts
static NSString *const kLangerName =
    @"(function(){if(window.__rgLang)return;window.__rgLang=1;var echt=window.fetch.bind(window);window.fetch=function(e,i){try{"
    "var u=typeof e==='string'?e:(e&&e.url)||String(e),x=new URL(u,location.href),m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();"
    "if(m==='GET'&&x.origin===location.origin&&x.pathname==='/api/team')return echt(e,i).then(function(r){if(!r.ok)return r;return r.clone().json().then(function(o){"
    "if(!o||!Array.isArray(o.bots)||!o.bots.length)return r;o.bots[0]=Object.assign({},o.bots[0],{name:'Assistenz f\u00fcr Offerten und Baustellen Nordwest',templateId:null});"
    "return new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json'}})}).catch(function(){return r})})}catch(z){}return echt(e,i)}})()";

// Offene Mail als Schub (Auftrag 28.12.2026, -RundgangSchub): liest in jedem Bild, wie weit rechts die offene Mail steht.
// Je Bewegung in m: von/max/bis (px), Dauer, Bilder, grösste Lücke zwischen zwei Bildern (lu) und Lücken über 34 ms (l),
// grösster Sprung (sp), Finger beteiligt (fg), Ende «steht» oder «zu». er: Lage im ersten Bild nach dem Öffnen (0 =
// stand sofort da). o/z Öffnungen und Schliessungen, po popstate, li/ds Rollstand von Liste und Mail, rm «Bewegung
// reduzieren». Nur Zahlen. Dazu im Postfach ein HTML-Newsletter und eine Mail, die wie ohne Netz scheitert (m-peter).
static NSString *const kSchub =
    @"(function(){if(window.__rgSchub)return;\n"
    "var S=window.__rgSchub={o:0,z:0,po:0,n:0,er:-1,m:[]},akt=null,vis=false,tl=0,finger=0;\n"
    "function tx(e){var t=getComputedStyle(e).transform;if(!t||t==='none')return 0;try{return new DOMMatrixReadOnly(t).m41}catch(x){return 0}}\n"
    "function rolle(w){var r=document.querySelector(w);if(!r)return -1;if(r.__rgR&&r.__rgR.isConnected)return Math.round(r.__rgR.scrollTop);\n"
    "var a=[r].concat([].slice.call(r.querySelectorAll('*')));for(var k=0;k<a.length;k++){if(a[k].scrollHeight>a[k].clientHeight+40&&/auto|scroll/.test(getComputedStyle(a[k]).overflowY)){r.__rgR=a[k];return Math.round(a[k].scrollTop)}}return -1}\n"
    "addEventListener('popstate',function(){S.po++});\n"
    "['touchstart','touchend','touchcancel'].forEach(function(n){addEventListener(n,function(e){finger=e.touches.length},{capture:true,passive:true})});\n"
    "function bild(t){requestAnimationFrame(bild);var lu=tl?t-tl:0;tl=t;var c=document.querySelector('.mail-detail-container');if(!c){vis=false;akt=null;return}\n"
    "var v=c.classList.contains('visible'),x=v?tx(c):0;if(v&&!vis){S.o++;S.er=Math.round(x)}if(!v&&vis)S.z++;\n"
    "if(v&&Math.abs(x)>0.5){if(!akt)akt={von:x,max:x,t:t,n:0,lu:0,l:0,fg:0,sp:0,x:x,li:0,te:1e6};else{akt.n++;akt.lu=Math.max(akt.lu,lu);if(lu>34)akt.l++;akt.sp=Math.max(akt.sp,Math.abs(x-akt.x))}\n"
    "akt.max=Math.max(akt.max,x);akt.x=x;if(finger)akt.fg=1;if(x<innerWidth-2)akt.te=Math.min(akt.te,(c.textContent||'').trim().length);var li=document.querySelector('.mail-list-panel');if(li)akt.li=Math.min(akt.li,tx(li))}\n"
    "else if(akt){S.n++;S.m.push({von:Math.round(akt.von),max:Math.round(akt.max),bis:Math.round(akt.x),ms:Math.round(t-akt.t),n:akt.n,lu:Math.round(akt.lu),l:akt.l,fg:akt.fg,te:akt.te,sp:Math.round(akt.sp),li:Math.round(akt.li),e:v?'steht':'zu'});if(S.m.length>4)S.m.shift();akt=null}\n"
    "vis=v}\n"
    "requestAnimationFrame(bild);\n"
    "function karte(){var k=document.querySelector('.m2-halte__karte');if(!k)return [];var r=k.getBoundingClientRect();return [Math.round(r.top),Math.round(r.bottom)]}\n"
    "function zeilen(){return [].slice.call(document.querySelectorAll('.mail-row')).map(function(z,n){var t=z.getBoundingClientRect().top;return t>-60&&t<innerHeight?n+':'+Math.round(t):''}).filter(Boolean).join(' ')}\n"
    "S.lies=function(){return {ka:karte(),zt:zeilen(),v:vis?1:0,b:akt?1:0,o:S.o,z:S.z,po:S.po,n:S.n,er:S.er,m:S.m,li:rolle('.mail-list-panel'),ds:rolle('.mail-detail-container'),rm:matchMedia('(prefers-reduced-motion: reduce)').matches?1:0,w:innerWidth}}})()\n";

// Rückfall für «Bewegung reduzieren» (-RundgangRuhig), falls der Schalter des Simulators in der Seite nicht ankommt
static NSString *const kRuhig =
    @"(function(){var echt=window.matchMedia.bind(window);window.matchMedia=function(q){var r=echt(q);if(!/prefers-reduced-motion/.test(q))return r;\n"
    "return new Proxy(r,{get:function(z,k){if(k==='matches')return !/no-preference/.test(q);var w=z[k];return typeof w==='function'?w.bind(z):w}})}})()\n";

// Zeilen der Mail-Liste (Auftrag 28.12.2026, -RundgangZeile): Höhe kleinste/grösste, Lücken (ab), Textgrösse (dt), was aus einer
// Zeile herausragt (ue). sp/gr: Sprünge, also Bilder, in denen eine Zeile ihren Platz im Rollinhalt wechselt, und der grösste
static NSString *const kZeile =
    @"(function(){if(window.__rgZeile)return;var Z=window.__rgZeile={sp:0,gr:0,n:0},alt=null;\n"
    "function panel(){return document.querySelector('.mail-list-panel')}\n"
    "function zeilen(p){return [].slice.call(p.querySelectorAll('.mail-list-item')).map(function(z){var r=z.getBoundingClientRect();return {k:z.textContent.slice(0,60),t:r.top,h:r.height,z:z}}).filter(function(z){return z.h>0&&z.t<innerHeight&&z.t>-z.h})}\n"
    "function bild(){requestAnimationFrame(bild);var p=panel();if(!p||document.querySelector('.mail-detail-container.visible')){alt=null;return}\n"
    "var s=p.scrollTop,o=p.getBoundingClientRect().top,neu={w:innerWidth,h:p.scrollHeight,l:{}};zeilen(p).forEach(function(z){neu.l[z.k]=z.t-o+s});\n"
    "if(alt&&alt.w===neu.w){for(var k in neu.l)if(k in alt.l){var d=Math.abs(neu.l[k]-alt.l[k]);if(d>1.5){Z.sp++;if(d>Z.gr)Z.gr=Math.round(d);break}}}alt=neu;Z.n++}\n"
    "requestAnimationFrame(bild);\n"
    "Z.lies=function(){var p=panel(),r={sp:Z.sp,gr:Z.gr,n:Z.n,dt:parseFloat(document.documentElement.style.getPropertyValue('--m2-dt'))||0,w:innerWidth,vh:innerHeight};if(!p)return r;\n"
    "var l=zeilen(p).sort(function(a,b){return a.t-b.t}),h=l.map(function(z){return Math.round(z.h)});r.zn=l.length;r.hmin=Math.min.apply(null,h.concat(999));r.hmax=Math.max.apply(null,h.concat(0));\n"
    "r.ab=0;for(var k=1;k<l.length;k++)r.ab=Math.max(r.ab,Math.round(Math.abs(l[k].t-l[k-1].t-l[k-1].h)));r.st=Math.round(p.scrollTop);\n"
    "r.ue=0;l.forEach(function(z){var a=z.z.getBoundingClientRect();[].forEach.call(z.z.querySelectorAll('.mail-row__inner *'),function(e){var b=e.getBoundingClientRect();if(b.height>0&&b.width>0&&(b.bottom>a.bottom+1||b.top<a.top-1||b.right>a.right+1))r.ue++})});return r}})()\n";

// Mail mit bereiter Antwort (Auftrag 28.12.2026, -RundgangBereit): der Entwurf zu m-laura, dieselbe Mail als einzige Sache auf
// Heute. Was sonst auf Heute wartet, blendet die Antwort aus, auf dem Server ändert sich nichts. «Senden» erreicht den Server
// nie und zählt (sd). Vom Blatt nur Zahlen: Oberkante, Höhe, Stufe, halb (nh), Heute (he), grösste Lage nach rechts [Blatt, Mail]
static NSString *const kBereit =
    @"(function(){if(window.__rgBereit)return;\n"
    "var B=window.__rgBereit={sd:0,mx:0,m:null,text:'Hoi Laura\\n\\nDanke dir. Ich schaue den Vorschlag vor 9 Uhr an und bringe meine Meinung zur Fl\\u00e4che mit.\\n\\nLiebe Gr\\u00fcsse\\nLea',offen:'Nimmst du die gr\\u00f6ssere Fl\\u00e4che?'};\n"
    "function bl(){return document.querySelector('.m2-blatt .m2-blatt__flaeche.fn-blatt')}\n"
    "function x(e){var t=getComputedStyle(e).transform;return !t||t==='none'?0:Math.round(new DOMMatrixReadOnly(t).m41)}\n"
    "function bild(){requestAnimationFrame(bild);var f=bl(),c=document.querySelector('.mail-detail-container.visible');if(!f)return;var a=x(f.closest('.m2-blatt')),b=c?x(c):0;if(b>B.mx||a>B.mx){B.mx=Math.max(a,b);B.m=[a,b]}}\n"
    "requestAnimationFrame(bild);\n"
    "function an(e){var p=e.touches[0],z=e.target,q=[].slice.call(document.querySelectorAll('[aria-label^=\"Zur\u00fcck zu\"]')).map(function(k){var b=k.getBoundingClientRect(),d=b.height?document.elementFromPoint(b.left+b.width/2,b.top+b.height/2):null;return d&&k.contains(d)?1:0}).join('');B.mx=0;B.m=null;B.f={x:p?Math.round(p.clientX):-1,z:(z.tagName+'.'+String(z.className&&z.className.baseVal===undefined?z.className:'').split(' ')[0]).slice(0,40),n:0,e:'',s:z.closest&&z.closest('[data-schub]')?1:0,q:q}}\n"
    "document.addEventListener('touchstart',an,{capture:true,passive:true});document.addEventListener('touchmove',function(){if(B.f)B.f.n++},{capture:true,passive:true});['touchend','touchcancel'].forEach(function(k){document.addEventListener(k,function(){if(B.f)B.f.e=k},{capture:true,passive:true})});\n"
    "B.lies=function(){var f=bl(),r={fi:B.f?B.f.x+' '+B.f.z+' Schub '+B.f.s+' Pfeil '+B.f.q+' '+B.f.n+'x '+B.f.e:'keiner',sd:B.sd,mx:B.mx,m:B.m,da:f?1:0,vh:innerHeight};if(f){var w=f.closest('.m2-blatt'),k=f.getBoundingClientRect();r.o=Math.round(k.top);r.h=Math.round(k.height);r.nh=w.hasAttribute('data-nebenher')?1:0;r.he=w.hasAttribute('data-hell')?1:0;r.st=w.getAttribute('data-stufe')||''}return r};\n"
    "var echt=window.fetch.bind(window);\n"
    "function j(o){return Promise.resolve(new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))}\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=decodeURIComponent(q.pathname),m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();\n"
    "if(q.origin!==location.origin)return echt(e,i);\n"
    "if(/^\\/api\\/mail\\/drafts\\/.+\\/senden$/.test(p)){if(m!=='GET'){B.sd++;return j({error:'Im Rundgang wird nichts gesendet.'})}return j(q.searchParams.has('pruefen')?{direkt:true}:{sendung:null})}\n"
    "if(p.indexOf('/api/mail/sendungen/')===0){B.sd++;return j({sendung:null})}\n"
    "if(m!=='GET')return echt(e,i);\n"
    "if(/^\\/api\\/mail\\/drafts\\/(gmail:)?m-laura$/.test(p))return j({draft:{draft_text:B.text,note:null}});\n"
    "if(p==='/api/arbeitsplatz/prio-inbox'){var l=[{id:'gmail:m-laura',threadId:null,from:'laura.brunner@example.com',fromName:'Laura Brunner',subject:'Messestand Bern 2027',snippet:'',receivedAt:new Date(Date.now()-3600000).toISOString(),isRead:false,grund:'Fragt dich direkt',beantwortet:false,firma:null,frist:null,antworten:true,entwurf:true,offen:null}];return j({gruppen:{braucht:l,kenntnis:[],abgelegt:[]},braucht:l})}\n"
    "if(p==='/api/calendar/events')return j({events:[],connected:true});\n"
    "if(p==='/api/approvals'||p==='/api/m2/team/heute')return echt(e,i).then(function(r){if(!r.ok)return r;return r.clone().json().then(function(o){if(p==='/api/approvals'){o.approvals=[];o.stapel=[];o.runs=[]}else{o.warten=[];o.wartet=0}return new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})}).catch(function(){return r})});\n"
    "}catch(z){}return echt(e,i)}})()\n";

// Blatt «Antworten» (28.12.2026, -RundgangBlatt): Lage der Teile, ob Vorschläge, Name und Hinweis stehen, ob Adresse und Betreff in
// «…» enden, Ring um das Blatt, Unterkante der Zeile mit der Schreibmarke. ab: grösste Bewegung von Postinos Feld seit dem Tipp
static NSString *const kBlatt =
    @"(function(){if(window.__rgBlatt)return;var Q=window.__rgBlatt={vor:null,ab:0,bis:0,n:0,l:null};\n"
    "function s(w){return document.querySelector('.m2-blatt '+w)}\n"
    "function r(e){if(!e)return null;var b=e.getBoundingClientRect(),v=window.visualViewport?visualViewport.offsetTop:0;return b.height>0&&b.width>0?[Math.round(b.top-v),Math.round(b.bottom-v),Math.round(b.left),Math.round(b.right)]:null}\n"
    "function kurz(e){if(!e)return -1;var a=[e].concat([].slice.call(e.querySelectorAll('*')));return a.some(function(x){return x.scrollWidth>x.clientWidth+1&&getComputedStyle(x).textOverflow==='ellipsis'})?1:0}\n"
    "function bild(){requestAnimationFrame(bild);var f=r(s('.mcb-ask'));if(!f){Q.l=null;return}if(Q.vor){Q.ab=Math.max(Q.ab,Math.abs(f[1]-Q.vor[1]));Q.n++}Q.l=f}\n"
    "requestAnimationFrame(bild);\n"
    "document.addEventListener('focusin',function(e){if(e.target&&e.target.classList&&e.target.classList.contains('mcb-input')){Q.vor=Q.l;Q.ab=0;Q.n=0}},true);\n"
    "Q.lies=function(){var t=s('.mc-textarea'),b=s('.mc-input-subject'),f=document.querySelector('.m2-blatt .m2-blatt__flaeche'),o={da:t?1:0,vh:innerHeight,kb:document.documentElement.dataset.kbOpen==='true'?1:0};\n"
    "if(f){var c=getComputedStyle(f);o.ri=c.outlineStyle==='none'||parseFloat(c.outlineWidth)===0?0:1;o.fv=f.matches(':focus-visible')?1:0;o.bl=r(f)}\n"
    "o.ko=r(s('.m2-blatt__zug'));if(!t)return o;\n"
    "o.an=r(s('.mc-field-to .person-chip'));o.cc=r(s('.mc-cc-toggle'));o.be=r(b);o.te=r(t);o.fu=r(s('.m2-blatt__fuss'));o.bo=r(s('.mcb'));o.sa=r(s('.mcb-ask'));o.se=r(s('.mc-send-btn'));\n"
    "o.hi=r(s('.mc-ctx-chip'))?1:0;o.vo=r(s('.mcb-chips'))?1:0;o.wo=r(s('.mcb-who'))?1:0;o.ka=kurz(s('.mc-field-to .person-chip'));o.kb2=kurz(b);\n"
    "var i=s('.m2-blatt__inhalt');o.ro=i?Math.round(i.scrollTop):-1;var a=document.activeElement;o.fo=a===t?'text':a&&a.classList&&a.classList.contains('mcb-input')?'postino':'anderes';\n"
    "o.ze=t.value?t.value.split('\\n').length:0;o.en=t.selectionEnd===t.value.length?1:0;\n"
    "if(o.te){var z=getComputedStyle(t);o.sm=o.te[1]-Math.round(parseFloat(z.paddingBottom)||0);if(!t.value)o.sm=o.te[0]+Math.round((parseFloat(z.paddingTop)||0)+(parseFloat(z.lineHeight)||24))}\n"
    "o.vor=Q.vor;o.ab=Q.ab;o.n=Q.n;return o}})()\n";

// Runde 750 (29.12.2026, -RundgangZug): erfundene frühere Chats, Löschen bleibt hier (lo; ge: echte abgefangen), Mail-Abrufe (in),
// Haptik-Aufrufe (pu) und eine Berührung hin und zurück in der Seite (gf fertig, gp Haptik, gi Abrufe, gw Weg der Zeile)
static NSString *const kZug =
    @"(function(){if(window.__rgZug)return;var Q=window.__rgZug={lo:0,ge:0,in:0,mx:0,gf:0,gp:-1,gi:-1,gw:-1};\n"
    "var echt=window.fetch.bind(window),weg={};\n"
    "function j(o){return Promise.resolve(new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))}\n"
    "function id(n){return '00000000-0000-4000-8000-0000000c0a'+('0'+n).slice(-2)}\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=q.pathname,m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();if(q.origin!==location.origin)return echt(e,i);\n"
    "if(p==='/api/mail/inbox'&&m==='GET')Q.in++;\n"
    "if(window.__rgZugChats){if(p==='/api/conversations'&&m==='GET')return echt(e,i).then(function(r){if(!r.ok)return r;return r.json().then(function(o){var l=(o.conversations||[]).filter(function(c){return c.hauptfaden}),b=l[0]?l[0].bot_id:null,z=[];for(var n=1;n<=14;n++)if(!weg[id(n)])z.push({id:id(n),title:'Test-Chat '+('0'+n).slice(-2)+' (erfunden)',updated_at:new Date(Date.now()-90000000-n*3600000).toISOString(),project_id:null,bot_id:b,hauptfaden:false,vertraulich:false,vorschau:null,vorschau_at:null});o.conversations=l.concat(z);return j(o)})});\n"
    "var t=p.match(/^\\/api\\/conversations\\/([0-9a-f-]+)(\\/.*)?$/);if(t){if(m==='DELETE'){if(t[1].indexOf('00000000-')===0){Q.lo++;weg[t[1]]=1}else Q.ge++;return j({success:true})}if(t[1].indexOf('00000000-')===0)return j({messages:[],hasMore:false,vor:null,stand:null})}}\n"
    "}catch(x){}return echt(e,i)};\n"
    "function spur(){return [].slice.call(document.querySelectorAll('.fc-zeile__spur'))}\n"
    "function bild(){requestAnimationFrame(bild);spur().forEach(function(s){var x=Math.abs(Math.round(s.getBoundingClientRect().left-s.parentElement.getBoundingClientRect().left));if(x>Q.mx)Q.mx=x})}requestAnimationFrame(bild);\n"
    "document.addEventListener('touchstart',function(e){if(e.isTrusted)Q.mx=0},true);\n"
    "function puls(){var h=window.__rgHaptik;return h?h.z.length:0}\n"
    "Q.lies=function(){return {lo:Q.lo,ge:Q.ge,in:Q.in,mx:Q.mx,zn:spur().length,of:document.querySelectorAll('.fc-zeile[data-offen]').length,pu:puls(),gf:Q.gf,gp:Q.gp,gi:Q.gi,gw:Q.gw}};\n"
    "function zug(x,y,punkte,fertig){var el=document.elementFromPoint(x,y);if(!el){Q.gf=-1;return}\n"
    "function sende(art,px,py){var P={start:'pointerdown',move:'pointermove',end:'pointerup'}[art];el.dispatchEvent(new PointerEvent(P,{bubbles:true,cancelable:true,composed:true,pointerId:77,pointerType:'touch',isPrimary:true,clientX:px,clientY:py,button:art==='move'?-1:0,buttons:art==='end'?0:1}));\n"
    "var f=new Touch({identifier:77,target:el,clientX:px,clientY:py,pageX:px+scrollX,pageY:py+scrollY}),l=art==='end'?[]:[f];el.dispatchEvent(new TouchEvent('touch'+art,{bubbles:true,cancelable:true,composed:true,touches:l,targetTouches:l,changedTouches:[f]}))}\n"
    "sende('start',x,y);var n=0,a=[x,y],s=setInterval(function(){try{if(n>=punkte.length){clearInterval(s);sende('end',a[0],a[1]);fertig();return}a=punkte[n++];sende('move',a[0],a[1]);if(Q.messe)Q.messe()}catch(x){clearInterval(s);Q.gf=-1}},40)}\n"
    "function weg2(x,y,dx,dy){var l=[],n;for(n=1;n<=15;n++)l.push([x+dx*n/15,y+dy*n/15]);for(n=1;n<=5;n++)l.push([x+dx,y+dy]);for(n=14;n>=0;n--)l.push([x+dx*n/15+(dx?2:0),y+dy*n/15+(dy?2:0)]);return l}\n"
    "var art=window.__rgZugGeste;if(art)var w=setInterval(function(){var z=null,x,y;if(art==='mail'){if(location.pathname!=='/mail'||(document.body.innerText||'').indexOf('Messestand Bern')<0)return}else{z=document.querySelectorAll('.m2-wisch')[2];if(!z)return}\n"
    "clearInterval(w);setTimeout(function(){try{var h=puls(),n=Q.in;Q.gw=0;function ende(){setTimeout(function(){Q.gp=puls()-h;Q.gi=Q.in-n;Q.gf=1},4000)}\n"
    "if(art==='mail'){zug(innerWidth/2,430,weg2(innerWidth/2,430,0,190),ende)}\n"
    "else{var b=z.getBoundingClientRect(),i=z.querySelector('.m2-wisch__inhalt');x=120;y=b.top+b.height/2;Q.messe=function(){var v=Math.round(i.getBoundingClientRect().left-z.getBoundingClientRect().left);if(v>Q.gw)Q.gw=v};zug(x,y,weg2(x,y,b.width*0.6+50,0),ende)}}catch(e){Q.gf=-1}},5000)},500)})()\n";

// Prüfliste in Conto (29.12.2026, -RundgangConto): Vorschau 8 s zurückgehalten, Schreiben unter /api/finanzen gesperrt (ge zählt);
// Lage der ersten Zeilen der Seite (sa, se, sx) und Höhe des Blatts beim Laden und danach (f_hl, f_hf, f_mx)
static NSString *const kConto =
    @"(function(){if(window.__rgConto)return;var Q=window.__rgConto={ge:0,vo:0},S=null,F=null,nr=0;\n"
    "var echt=window.fetch.bind(window);\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=q.pathname,m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();\n"
    "if(q.origin===location.origin&&p.indexOf('/api/finanzen/')===0&&m!=='GET'){if(p!=='/api/finanzen/pruefliste/vorschau'){Q.ge++;return Promise.resolve(new Response(JSON.stringify({error:'Im Rundgang gesperrt'}),{status:403,headers:{'Content-Type':'application/json'}}))}\n"
    "Q.vo++;return Promise.all([echt(e,i),new Promise(function(f){setTimeout(f,8000)})]).then(function(a){return a[0]})}\n"
    "}catch(x){}return echt(e,i)};\n"
    "function r1(x){return Math.round(x*10)/10}\n"
    "function seite(){var f=document.querySelector('.fpl'),z=f?[].slice.call(f.querySelectorAll('.fpl-seite .fpl-zeile')).slice(0,3):[];if(!z.length||document.querySelector('.fpl-fenster')||(S&&S.zu))return;\n"
    "var o=f.getBoundingClientRect().top,l=z.map(function(n){return n.getBoundingClientRect().top-o}),b=z[0].getBoundingClientRect().top;\n"
    "if(!S)S={t:performance.now(),l:l,b:b,e:b,mx:0};S.e=b;l.forEach(function(v,n){if(S.l[n]===undefined)S.l[n]=v;else S.mx=Math.max(S.mx,Math.abs(v-S.l[n]))});if(performance.now()-S.t>8000)S.zu=1}\n"
    "function blatt(){var w=document.querySelector('.fpl-fenster');if(!w){if(F)F.fo=0;return}if(!F||!F.fo)F={fo:1,nr:++nr,hl:-1,hf:-1,tl:-1,tf:-1,il:-1,if:-1,mx:0,er:0,ta:0};\n"
    "var la=w.querySelector('.fpl-laedt'),i=w.querySelector('.ef-inhalt'),h=w.offsetHeight,t=w.getBoundingClientRect().top,k=i?i.getBoundingClientRect().top:-1;F.la=la?1:0;\n"
    "if(la){if(!F.ta)F.ta=performance.now();if(performance.now()-F.ta>1500){F.hl=h;F.tl=t;F.il=k}}\n"
    "else if(F.ta){F.hf=h;F.tf=t;F.if=k;if(F.hl>=0)F.mx=Math.max(F.mx,Math.abs(h-F.hl));if(w.querySelector('.fpl-inhalt--wartet'))F.er=1}}\n"
    "function bild(){requestAnimationFrame(bild);try{seite();blatt()}catch(x){}}requestAnimationFrame(bild);\n"
    "document.addEventListener('touchstart',function(){if(S)S.zu=1},true);\n"
    "Q.lies=function(){var o={ge:Q.ge,vo:Q.vo,da:document.querySelector('.fpl')?1:0,zn:document.querySelectorAll('.fpl-seite .fpl-zeile').length,fr:document.querySelectorAll('.fpl-seite .fpl-zeile__satz').length,le:document.querySelector('[data-test=fpl-leer]')?1:0,nf:/Diese Seite gibt es nicht|nicht gefunden/.test(document.body?document.body.innerText:'')?1:0};\n"
    "if(S){o.sa=r1(S.b);o.se=r1(S.e);o.sx=r1(S.mx)}if(F)['fo','nr','la','er','hl','hf','tl','tf','il','if','mx'].forEach(function(k){o['f_'+k]=r1(F[k])});return o}})()\n";

// Sammelkopf «Mail am Handy» (29.12.2026, -RundgangWelle:<Fall>): Suche, fertige Antworten, eingeplante Mails, Anhänge und freie
// Zeiten nachgestellt. «Senden» beantwortet die Sonde (se, hi, te zählen), den Server erreicht davon nichts. Gemessen: Feld und
// Marke der Suche, Rollstand, Lage von Kapsel und Knöpfen, Grund des Blatts, Farbe des Felds
static NSString *const kWelle =
    @"(function(){if(window.__rgWelle)return;var F=window.__rgWelleFall||'suche';\n"
    "var W=window.__rgWelle={in:0,su:0,sy:0,ge:0,pu:0,se:0,hi:0,zu:0,te:0,vo:0,sx:0},STUMM={};\n"
    "function hol(k,d){try{var v=sessionStorage.getItem('rgWelle'+k);return v?JSON.parse(v):d}catch(x){return d}}\n"
    "function leg(k,v){try{sessionStorage.setItem('rgWelle'+k,JSON.stringify(v))}catch(x){}}\n"
    "var T=hol('T',{}),WEG=hol('W',{}),LAGE=hol('L',{});\n"
    "var LEA='Lea Muster <lea.muster@example.com>';\n"
    "function tag(d,h,m){var x=new Date();x.setDate(x.getDate()+d);x.setHours(h,m||0,0,0);return x}\n"
    "function j(o,s,ms){var a=new Response(JSON.stringify(o),{status:s||200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});return ms?new Promise(function(f){setTimeout(function(){f(a)},ms)}):Promise.resolve(a)}\n"
    "function roh(id){return String(id).replace(/^gmail:/,'')}\n"
    "var echt=window.fetch.bind(window);\n"
    "function eingang(){return echt('/api/mail/inbox').then(function(r){return r.json()}).then(function(o){(o.emails||[]).forEach(function(m){var id=roh(m.id);\n"
    "if(id==='m-marco'&&F.indexOf('termin')===0)m.terminWunsch=true;\n"
    "if(id==='m-news'||/^m-viel-[0-3]$/.test(id))m.category='newsletter';\n"
    "if(/^m-viel-\\d*[02468]$/.test(id))m.isUnread=true;\n"
    "if(id==='m-projekt')m.hasAttachments=true});return o})}\n"
    "function gesendet(){return ['Offerte Messestand','Termin Mittwoch','Danke für das Treffen','Rechnung bezahlt','Entwurf Startseite','Parkkarten Messe','Rückfrage Teppich','Protokoll Sitzung','Einladung Apéro','Lieferdatum Fenster','Fotos vom Stand','Preisliste geprüft'].map(function(t,n){var p=['Laura Brunner <laura.brunner@example.com>','Marco Keller <marco.keller@example.com>','Peter Graf <peter.graf@example.com>'][n%3];\n"
    "return {id:'gmail:s-'+n,threadId:'t-s-'+n,from:LEA,to:p,subject:t+' (erfunden)',snippet:'Eine erfundene gesendete Mail.',date:tag(-1-n,10,n).toISOString(),isUnread:false,hasAttachments:false,isFromSpaceBot:false,isStarred:false,isForwarded:false,category:'arbeit',triage:'info',classifying:false,konto:'gmail'}})}\n"
    "function treffer(l,q){q=q.toLowerCase().split(/\\s+/).filter(Boolean);return l.filter(function(m){var t=(m.from+' '+m.to+' '+m.subject+' '+m.snippet).toLowerCase();return q.every(function(w){return t.indexOf(w)>=0})})}\n"
    "var KURZ='Hoi Laura\\n\\nDanke dir. Ich schaue den Vorschlag vor 9 Uhr an und bringe meine Meinung zur Fläche mit.\\n\\nLiebe Grüsse\\nLea';\n"
    "var LANG='Guten Tag\\n\\nVielen Dank für das Gut zum Druck. Ich habe es mit unserem Team angeschaut.\\n\\nDrei Punkte sind uns aufgefallen: Auf der Vorderseite fehlt der Akzent im Namen der Strasse. Das Blau wirkt auf unserem Ausdruck dunkler als im Entwurf. Auf der Rückseite steht noch die alte Telefonnummer.\\n\\nKönnen Sie die drei Punkte anpassen und uns das Dokument nochmals schicken? Dann geben wir es am gleichen Tag frei.\\n\\nDie Auflage bleibt bei 2000 Stück, die Lieferung am Montag passt gut. Bitte liefern Sie an den Eingang auf der Rückseite des Gebäudes, vorne wird gebaut.\\n\\nFreundliche Grüsse\\nLea Muster';\n"
    "var NAH='Guten Tag\\n\\nDer zweite Entwurf gefällt uns. Wir nehmen die Variante mit dem grossen Bild.\\n\\nFreundliche Grüsse\\nLea Muster';\n"
    "var ENTWURF={'m-laura':{t:KURZ,n:null},'m-druck':{t:LANG,n:null},'m-projekt':{t:NAH,n:null}};\n"
    "var MIT=F==='postino'||F==='ordner';\n"
    "function text(id){return id in T?T[id]:ENTWURF[id].t}\n"
    "function da(id){return MIT&&ENTWURF[id]&&!WEG[id]}\n"
    "function geplant(){if(F!=='ordner')return [];var g=function(id,lage,an,b,v,am,grund){var o={id:id,lage:LAGE[id]||lage,empfaenger:an,betreff:b,vorschau:v,am:am.toISOString(),faelligAt:am.toISOString()};if(grund)o.grund=grund;return o};\n"
    "return [g('11111111-1111-4111-8111-111111111111','abgelaufen','Peter Graf <peter.graf@example.com>','Rechnung 2026-118','Guten Tag Peter\\n\\nDie Rechnung ist freigegeben, die Zahlung geht am Freitag hinaus.\\n\\nLea',tag(-1,8,0),'Das Postfach war zur geplanten Zeit nicht erreichbar.'),\n"
    "g('22222222-2222-4222-8222-222222222222','geplant','Sandra Meier <sandra.meier@example.com>','Kaffee nächste Woche','Hallo Sandra\\n\\nPasst dir Donnerstag um 10 Uhr?\\n\\nLea',tag(1,8,0)),\n"
    "g('33333333-3333-4333-8333-333333333333','geplant','Marco Keller <marco.keller@example.com>','Unterlagen für Mittwoch','Hallo Marco\\n\\nHier die Unterlagen für unser Treffen.\\n\\nLea',tag(2,7,30))].filter(function(m){return LAGE[m.id]!=='weg'})}\n"
    "function anhang(n){return [['gut-zum-druck-vorderseite.pdf','application/pdf',1240000],['gut-zum-druck-rueckseite.pdf','application/pdf',980000],['farben-und-schriften.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',84000],['kosten-2027.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',46000],['plan-messestand-mit-sehr-langem-dateinamen-version-7.pdf','application/pdf',3400000],['texte.zip','application/zip',5200000]].slice(0,n).map(function(a,k){return {id:'a-w'+k,filename:a[0],mimeType:a[1],size:a[2]}})}\n"
    "var LANGER='Guten Tag';for(var ab=1;ab<=14;ab++)LANGER+='\\n\\nAbsatz '+ab+' (erfunden). Hier der zweite Entwurf der Startseite, mit den Punkten aus der letzten Sitzung. Der Text ist lang, damit er unter Kopf und Leiste durchrollt.';\n"
    "function slots(w){var o=[],t=['So','Mo','Di','Mi','Do','Fr','Sa'],mo=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];for(var k=0,d=2+7*w;k<5;k++,d++){while(tag(d,9).getDay()%6===0)d++;var s=tag(d,[9,14,10,15,11][k],k%2?30:0),e=new Date(s.getTime()+1800000);o.push({start:s.toISOString(),end:e.toISOString(),tag:t[s.getDay()]+' '+s.getDate()+'. '+mo[s.getMonth()],zeit:('0'+s.getHours()).slice(-2)+':'+('0'+s.getMinutes()).slice(-2)})}return o}\n"
    "var FRIST=25000,PLAN={};\n"
    "function warte(sig){return new Promise(function(f,n){if(sig)sig.addEventListener('abort',function(){n(new DOMException('Abgebrochen','AbortError'))})})}\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=decodeURIComponent(q.pathname),m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase(),x;\n"
    "if(q.origin!==location.origin)return echt(e,i);\n"
    "var leib={};try{leib=i&&typeof i.body==='string'?JSON.parse(i.body):{}}catch(z){}\n"
    "if(p==='/api/mail/inbox'&&m==='GET'){W.in++;var c=q.searchParams.get('category'),f=q.searchParams.get('filter');return eingang().then(function(o){var br=(o.postino&&o.postino.braucht)||[];\n"
    "o.emails=o.emails.filter(function(k){return (!c||k.category===c)&&(!f||(f==='unread'?k.isUnread:f==='starred'?k.isStarred:f==='braucht'?br.indexOf(k.id)>=0:false))});return j(o,200,250)})}\n"
    "if(p==='/api/mail/search'){W.su++;var s=q.searchParams.get('q')||'';if(F==='suche-fehler'){if(!STUMM[s]){STUMM[s]=1;return new Promise(function(f,n){var h=setTimeout(function(){W.sx++;n(new TypeError('Load failed'))},12000);if(i&&i.signal)i.signal.addEventListener('abort',function(){clearTimeout(h);n(new DOMException('Abgebrochen','AbortError'))})})}return j({emails:treffer(gesendet().map(function(k,n){return Object.assign({},k,{id:'gmail:a-'+n,from:k.to,to:LEA})}),s),hasMore:false,nextPageToken:null},200,250)}return (q.searchParams.get('folder')==='sent'?Promise.resolve({emails:gesendet()}):eingang()).then(function(o){return j({emails:treffer(o.emails,s),hasMore:false,nextPageToken:null},200,250)})}\n"
    "if(p==='/api/mail/sync'){W.sy++;return j({success:true,neu:0})}\n"
    "if(p==='/api/mail/sent'){W.ge++;return j({emails:gesendet(),hasMore:false,nextPageToken:null})}\n"
    "if(p==='/api/mail/archived')return j({emails:gesendet().slice(0,3).map(function(k,n){return Object.assign({},k,{id:'gmail:a-'+n,from:k.to,to:LEA})}),hasMore:false,nextPageToken:null});\n"
    "if((x=p.match(/^\\/api\\/mail\\/messages\\/(?:gmail:)?(s|a)-(\\d+)$/))){var g=gesendet()[+x[2]],pe=function(z){var t=z.match(/^(.*) <(.*)>$/);return {name:t[1],email:t[2]}};return j({id:x[1]+'-'+x[2],threadId:g.threadId,from:pe(x[1]==='s'?g.from:g.to),to:[pe(x[1]==='s'?g.to:g.from)],subject:g.subject,snippet:g.snippet,date:g.date,isRead:true,hasAttachments:false,labels:[x[1]==='s'?'SENT':'ARCHIVE'],body:'Hallo\\n\\nEine erfundene Mail.\\n\\nLea'})}\n"
    "if((x=p.match(/^\\/api\\/mail\\/messages\\/(?:gmail:)?(m-druck|m-projekt)$/))&&m==='GET')return echt(e,i).then(function(r){return r.json()}).then(function(d){d.hasAttachments=true;d.attachments=anhang(x[1]==='m-druck'?2:6);if(x[1]==='m-projekt')d.body=LANGER;return j(d)});\n"
    "if(p==='/api/arbeitsplatz/prio-inbox'&&!window.__rgBereit)return eingang().then(function(o){var z=o.emails.map(function(k){var a=k.from.match(/^(.*) <(.*)>$/)||['',k.from,k.from];return {id:k.id,threadId:k.threadId,from:a[2],fromName:a[1],subject:k.subject,snippet:k.snippet,receivedAt:k.date,isRead:!k.isUnread,grund:'Fragt dich direkt',beantwortet:false,firma:null,frist:null,antworten:true,entwurf:false,offen:null}}),b=z.slice(0,3),n=z.slice(3);return j({gruppen:{braucht:b,kenntnis:n,abgelegt:[]},braucht:b})});\n"
    "if(p==='/api/mail/drafts'){if(m!=='GET'){if(F==='schreibt')return warte(i&&i.signal);return j({prepared:0,failed:0})}\n"
    "if(F==='schreibt')return j({ownerId:'sonde',emails:[],pending:2});\n"
    "return eingang().then(function(o){return j({ownerId:'sonde',pending:0,emails:o.emails.filter(function(k){return da(roh(k.id))&&text(roh(k.id)).trim()}).map(function(k){return Object.assign({},k,{preparedDraft:{text:text(roh(k.id)),generatedAt:new Date().toISOString(),note:ENTWURF[roh(k.id)].n,offen:null}})})})})}\n"
    "if((x=p.match(/^\\/api\\/mail\\/drafts\\/(?:gmail:)?([^\\/]+)\\/senden$/))){var id=x[1];if(m==='GET')return j(q.searchParams.has('pruefen')?{direkt:true}:{sendung:null});\n"
    "W.se++;var n='w-'+W.se+'-'+Date.now();PLAN[n]={id:id,an:leib.an||'',f:new Date(Date.now()+FRIST).toISOString()};return j({sendung:{id:n,faelligAt:PLAN[n].f,restMs:FRIST}})}\n"
    "if((x=p.match(/^\\/api\\/mail\\/drafts\\/(?:gmail:)?([^\\/]+)$/))){if(m==='PUT'){W.pu++;T[x[1]]=String(leib.draft_text||'');leg('T',T);return j({success:true})}\n"
    "if(m==='GET')return j({draft:da(x[1])?{draft_text:text(x[1]),note:ENTWURF[x[1]].n,generated_at:new Date().toISOString()}:null})}\n"
    "if(p==='/api/mail/sendungen')return j({mails:geplant()});\n"
    "if((x=p.match(/^\\/api\\/mail\\/sendungen\\/([^\\/]+)$/))){var s2=PLAN[x[1]],g2=geplant().filter(function(k){return k.id===x[1]})[0],b2={id:x[1],empfaenger:s2?s2.an:g2?g2.empfaenger:'',betreff:g2?g2.betreff:'',fehler:null,faelligAt:s2?s2.f:g2?g2.faelligAt:null};\n"
    "if(m==='GET')return j(q.searchParams.has('entwurf')&&g2?{sendung:Object.assign(b2,{status:'wartet'}),entwurf:{to:g2.empfaenger,subject:g2.betreff,body:g2.vorschau,art:'neu'}}:{sendung:Object.assign(b2,{status:'wartet',restMs:s2?Math.max(0,new Date(s2.f)-Date.now()):0})});\n"
    "if(leib.aktion==='zuruecknehmen'){W.zu++;if(g2){LAGE[x[1]]='weg';leg('L',LAGE)}return j({sendung:Object.assign(b2,{status:'zurueckgenommen'})})}\n"
    "if(leib.aktion==='ablegen')return j({sendung:Object.assign(b2,{status:'zurueckgenommen'})});\n"
    "W.hi++;if(s2){WEG[s2.id]=1;leg('W',WEG)}if(g2){LAGE[x[1]]='weg';leg('L',LAGE)}return j({sendung:Object.assign(b2,{status:'gesendet'})})}\n"
    "if(p==='/api/mail/termin/vorschlaege'){W.vo++;return F==='termin-ohne'?j({error:'Noch ist kein Kalender verbunden. Verbinde ihn, dann zeigt Postino freie Zeiten.',code:'kalender_fehlt'},409):j({slots:slots(+leib.woche||0).slice(F==='termin-belegt'&&W.te?1:0),dauer:30,vorname:'Marco',hinweis:null},200,300)}\n"
    "if(p==='/api/mail/ai/draft'&&leib.termin){var t2=slots(0).filter(function(k){return k.start===leib.termin.start})[0]||{tag:'dann',zeit:''};return j({draft:'Hallo Marco\\n\\nMittwoch geht leider nicht. Passt dir '+t2.tag+' um '+t2.zeit+' Uhr?\\n\\nGruss\\nLea'},200,700)}\n"
    "if(p==='/api/mail/termin/zusagen'){W.te++;if(F==='termin-belegt')return j({error:'Diese Zeit ist in deinem Kalender inzwischen belegt («Baustelle Nord»). Nichts wurde gesendet. Tippe auf «Andere Zeit».',code:'termin_belegt'},409,500);\n"
    "if(F==='termin-unklar')return j({gesendet:false,unklar:true,versuch:new Date().toISOString(),text:'Ob die Antwort hinausging, ist unklar. Sieh zuerst im Ordner «Gesendet» nach. Fehlt sie dort, tippe auf «Erneut senden».'},200,500);return j({gesendet:true,kalender:true},200,500)}\n"
    "}catch(z){}return echt(e,i)};\n"
    "function re(k){var b=k.getBoundingClientRect();return b.width>0&&b.height>0?[Math.round(b.left),Math.round(b.right),Math.round(b.top),Math.round(b.bottom)]:null}\n"
    "function eins(s,w){return (w||document).querySelector(s)}\n"
    "function deckt(k){for(var n=0;k&&n<12;k=k.parentElement,n++){var c=getComputedStyle(k).backgroundColor,a=c.match(/[\\d.]+/g)||[];if(a.length===3||(a.length===4&&+a[3]>0.02)||/^color/.test(c)&&!/\\/ 0\\)/.test(c))return [String(k.className).split(' ')[0],c]}return null}\n"
    "W.hm=0;W.br=0;W.bp=0;new MutationObserver(function(l){l.forEach(function(x){[].forEach.call(x.addedNodes,function(k){if(k.nodeType===1&&(k.matches('.m2-halte')||k.querySelector('.m2-halte')))W.hm++})})}).observe(document,{childList:true,subtree:true});\n"
    // Fall «langsam»: ab der fertigen Liste hält die Seite alle 145 ms für 130 ms an
    "if(F==='langsam')var bw=setInterval(function(){if(!document.querySelector('.mail-list-item'))return;clearInterval(bw);setTimeout(function(){W.br=1;setInterval(function(){var t=performance.now();while(performance.now()-t<130);},145)},9000)},500);\n"
    "var bz=0;function takt(t){if(bz&&document.visibilityState==='visible'&&document.querySelector('.mail-list-item')&&t-bz>W.bp&&t-bz<3000)W.bp=Math.round(t-bz);bz=t;requestAnimationFrame(takt)}requestAnimationFrame(takt);\n"
    "W.lies=function(){var r={f:F};['in','su','sy','ge','pu','se','hi','zu','te','vo','sx','hm','br','bp'].forEach(function(k){r[k]=W[k]});\n"
    "var a=eins('.bk-suchfeld input');r.sf=a?1:0;if(a){var d=a.getAttribute('aria-describedby'),b=d&&document.getElementById(d);r.fw=a.value;r.fp=a.placeholder;r.fl=a.getAttribute('aria-label');r.fm=b?b.textContent:'';r.fk=document.activeElement===a?1:0}\n"
    "r.kb=document.documentElement.dataset.kbOpen==='true'?1:0;\n"
    "var p=eins('.mail-list-panel--handy-kopf');if(p){r.li=Math.round(p.scrollTop);r.lm=Math.round(p.scrollHeight-p.clientHeight);r.zn=p.querySelectorAll('.mail-list-item').length;r.pz=p.dataset.pull?1:0}\n"
    "r.vo2=[].map.call(document.querySelectorAll('.mail-suchvorschlaege h2'),function(h){return h.textContent.trim()}).join(',');\n"
    "var k=p&&eins('.m2-titelkapsel',p),n=p?[].map.call(p.querySelectorAll('.m2-kopfknopf'),re).filter(Boolean):[];r.kn=n;if(k){r.kp=re(k);r.kd=k.dataset.da?1:0;r.ko=+getComputedStyle(k).opacity;var t=eins('.m2-titelkapsel__name',k);r.kk=t&&t.scrollWidth>t.clientWidth+1?1:0;r.ku=r.kp&&n.some(function(z){return z[0]<r.kp[1]&&z[1]>r.kp[0]&&z[2]<r.kp[3]&&z[3]>r.kp[2]})?1:0}\n"
    "var fl=eins('.m2-blatt .m2-blatt__flaeche');if(fl){var cs=getComputedStyle(fl);r.bf=cs.backgroundColor;r.bb=cs.backdropFilter||cs.webkitBackdropFilter||'';r.bo=Math.round(fl.getBoundingClientRect().top);r.bh=Math.round(fl.getBoundingClientRect().height);r.st=fl.closest('.m2-blatt').getAttribute('data-stufe')||'';var tx=eins('textarea',fl);if(tx){r.tf=deckt(tx);r.tl=tx.value.length;r.tk=tx.scrollHeight>tx.clientHeight+2?1:0}}\n"
    "var mt=fl&&eins('.mbr-text',fl);if(mt){var ih=eins('.m2-blatt__inhalt',fl),fu=eins('.m2-blatt__fuss',fl),mb=mt.getBoundingClientRect(),io=ih?ih.getBoundingClientRect().top:0,iu=Math.min(ih?ih.getBoundingClientRect().bottom:innerHeight,fu?fu.getBoundingClientRect().top:innerHeight);\n"
    "r.bz=Math.round(10*Math.max(0,Math.min(mb.bottom,iu)-Math.max(mb.top,io))/(parseFloat(getComputedStyle(mt).lineHeight)||24))/10;\n"
    "var gr=eins('.fn-grund',fl),be=[].filter.call(fl.querySelectorAll('.mbr *'),function(k){return !k.children.length&&k.textContent.trim()==='Betreff'})[0],a1=gr&&re(gr),b1=be&&be.parentElement&&re(be.parentElement);r.gb=gr?1:0;r.gu=a1&&b1&&a1[2]<b1[3]-1&&a1[3]>b1[2]+1?1:0}\n"
    "var kl=function(s){var h=[].map.call(document.querySelectorAll(s),re).filter(Boolean).map(function(z){return Math.min(z[1]-z[0],z[3]-z[2])});return h.length?Math.min.apply(null,h):-1};r.kz=kl('.fz-zeit');r.kr=kl('.mail-suchkategorien__reihe button');var kb=document.querySelector('.mail-suchkategorien__reihe button');r.kt=-1;if(kb){var kq=kb.getBoundingClientRect(),kn=0;for(var ky=Math.floor(kq.top)-14;ky<kq.bottom+14;ky++){var kp=document.elementFromPoint(kq.left+kq.width/2,ky+.5);if(kp&&kb.contains(kp))kn++}r.kt=kn}\n"
    "var de=eins('.mail-detail-container.visible');if(de){var le=eins('.mo-leiste');r.le=le&&re(le);r.ds=Math.round(de.scrollTop)}\n"
    "r.an=document.querySelectorAll('[data-test=mail-anhang]').length;r.rm=matchMedia('(prefers-reduced-motion: reduce)').matches?1:0;r.w=innerWidth;r.h=innerHeight;return r}})()\n";

// Seite nach «Senden» (31.12.2026, -RundgangSendefigur): lief beim Tipp auf «Senden» in Postinos Karte das Video der Figur, wann danach kamen Finger,
// Rollen und die nächste Mail an, und wie lange stand die Seite am Stück (g Zeitgeber, b Bilder, in ms). Alle Zeiten ab dem Tipp. Am Handy läuft ein
// Clip nur 2 bis 4 s: «halten» stösst ihn bis zum Tipp immer wieder so an, wie es die Karte beim Berühren tut (mouseenter)
static NSString *const kSendefigur =
    @"(function(){if(window.__rgSf)return;var W=window.__rgSf={halt:0,n:0,pl:0},r=null,takt=Date.now(),bild=0,vers=0;\n"
    "function karte(){return document.querySelector('.bk-bot--gross')}\n"
    "function fig(){var k=karte();return k&&k.querySelector('.bot-figure')}\n"
    "function vid(){var f=fig();return f&&f.querySelector('video')}\n"
    "function spielt(){var f=fig(),v=vid();return f&&v&&f.dataset.playing==='true'&&!v.paused&&!v.ended?1:0}\n"
    "function liste(){return document.querySelector('.mail-list-panel--handy-kopf')}\n"
    "function offen(){return document.querySelector('.mail-detail-container.visible')?1:0}\n"
    "function seit(){return Date.now()-r.t}\n"
    "W.halten=function(){W.halt=1};\n"
    "document.addEventListener('click',function(e){var b=e.target&&e.target.closest&&e.target.closest('button');if(!b||b.textContent.trim()!=='Senden'||!b.closest('.bk-bot--gross'))return;\n"
    "var v=vid(),l=liste();W.halt=0;W.n++;takt=Date.now();bild=0;r={t:Date.now(),v:spielt(),vt:v?Math.round(v.currentTime*1000):-1,vd:v&&v.duration?Math.round(v.duration*1000):-1,g:0,b:0,f:-1,lt:-1,s:-1,o:-1,s0:l?l.scrollTop:0,ev:[]}},true);\n"
    "['playing','pause','ended','emptied','error'].forEach(function(n){document.addEventListener(n,function(e){if(!e.target||e.target.tagName!=='VIDEO'||!e.target.closest('.bot-figure'))return;if(n==='playing')W.pl++;if(r&&seit()<12000&&r.ev.length<12)r.ev.push(seit()+' '+n)},true)});\n"
    "addEventListener('touchstart',function(){if(!r)return;var l=liste();if(r.f<0)r.f=seit();r.lt=seit();if(r.s<0&&l)r.s0=l.scrollTop},{capture:true,passive:true});\n"
    "document.addEventListener('scroll',function(e){if(r&&r.f>=0&&r.s<0&&e.target===liste()&&Math.abs(e.target.scrollTop-r.s0)>8)r.s=seit()},{capture:true,passive:true});\n"
    "setInterval(function(){var t=Date.now();if(r&&t-r.t<12000&&t-takt>r.g)r.g=t-takt;takt=t;if(r&&r.o<0&&r.f>=0&&offen())r.o=seit();\n"
    "if(W.halt&&!spielt()&&t-vers>400){vers=t;var k=karte();if(k)k.dispatchEvent(new MouseEvent('mouseenter'))}},50);\n"
    "requestAnimationFrame(function b(){var t=Date.now();if(r&&bild&&t-r.t<12000&&t-bild>r.b)r.b=t-bild;bild=t;requestAnimationFrame(b)});\n"
    "W.lies=function(){return {jz:Date.now(),n:W.n,sp:spielt(),pl:W.pl,ha:W.halt,fi:fig()?1:0,r:r}}})();\n";

// Blatt «Mail schreiben» und Menü bei offener Tastatur (29.12.2026, -RundgangSchreiben:<Fall>): beantwortet Senden, Einplanen,
// Zurücknehmen und den Bot selbst (se, hi, zu, ko zählen), hält Schreiben an To-dos und Freigaben zurück (ge); misst Blatt und Liste
static NSString *const kSchreiben =
    @"(function(){if(window.__rgSchreiben)return;var F=window.__rgSchreibenFall||'senden';\n"
    "var W=window.__rgSchreiben={se:0,hi:0,zu:0,ko:0,ge:0,nf:0,le:null,ti:'',sp:-1,st:-1};\n"
    "var PLAN={},FRIST=25000,VERSUCH=0;\n"
    "try{if(!sessionStorage.getItem('rg-entwurf-leer')){sessionStorage.setItem('rg-entwurf-leer','1');Object.keys(localStorage).forEach(function(k){if(k.indexOf('mail-compose-draft')===0)localStorage.removeItem(k)})}}catch(z){}\n"
    "function j(o,s,ms){var a=new Response(JSON.stringify(o),{status:s||200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});return new Promise(function(f){setTimeout(function(){f(a)},ms||150)})}\n"
    "function zahl(t){return String(t||'').split(',').filter(function(x){return x.trim()}).length}\n"
    "var echt=window.fetch.bind(window),enc=new TextEncoder();\n"
    "function strom(auftrag){var t='BETREFF: Nächste Schritte zum Messestand (erfunden)\\nHINWEIS: Mittwoch 14:00 ist laut Kalender frei.\\n\\nHallo Anna\\n\\nDanke für das gute Gespräch. '+(/deutlich kürzer|kürzer/i.test(auftrag)?'Passt dir Mittwoch um 14 Uhr?':'Ich schicke dir bis Freitag den Plan mit den Massen und den zwei Varianten für die Beschriftung.\\n\\nPasst dir Mittwoch um 14 Uhr für eine kurze Besprechung?')+'\\n\\nLiebe Grüsse\\nLea',w=t.split(/(?<= )/),k=0;\n"
    "return new ReadableStream({pull:function(c){if(k>=w.length){c.close();return}var s=w.slice(k,k+4).join('');k+=4;return new Promise(function(f){setTimeout(function(){c.enqueue(enc.encode(s));f()},110)})}})}\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=decodeURIComponent(q.pathname),m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase(),x;\n"
    "if(q.origin!==location.origin)return echt(e,i);\n"
    "var leib={};try{leib=i&&typeof i.body==='string'?JSON.parse(i.body):{}}catch(z){}\n"
    "if((x=p.match(/^\\/api\\/mail\\/(send|reply|forward)$/))&&m==='POST'){W.se++;\n"
    "W.le={weg:x[1],an:zahl(leib.to),cc:zahl(leib.cc),bcc:zahl(leib.bcc),an1:String(leib.to||'').slice(0,60),be:String(leib.subject||'').slice(0,60),tx:String(leib.body||leib.additionalMessage||'').length,ah:(leib.attachments||[]).length,oa:(leib.originalAnhaenge||leib.originalAttachmentIds||[]).length,von:String(leib.von||''),am:String(leib.sendenAm||''),fe:Object.keys(leib).sort().join(',')};\n"
    "if(F==='ohne-netz'&&!VERSUCH++){return new Promise(function(f,n){setTimeout(function(){W.nf++;n(new TypeError('Load failed'))},700)})}\n"
    "var id=leib.sendungId||'w-'+W.se,am=leib.sendenAm||new Date(Date.now()+FRIST).toISOString();PLAN[id]={an:leib.to,be:leib.subject,tx:leib.body||'',am:leib.sendenAm||null,f:am,st:'geplant'};\n"
    "return j({geplant:true,sendung:{id:id,faelligAt:am,restMs:Math.max(0,new Date(am)-Date.now())}},200,500)}\n"
    "if(p==='/api/mail/sendungen')return j({mails:Object.keys(PLAN).filter(function(k){return PLAN[k].am&&PLAN[k].st==='geplant'}).map(function(k){var o=PLAN[k];return {id:k,lage:'geplant',empfaenger:o.an,betreff:o.be,vorschau:o.tx.slice(0,120),am:o.am,faelligAt:o.f}})});\n"
    "if((x=p.match(/^\\/api\\/mail\\/sendungen\\/([^\\/]+)$/))){var s=PLAN[x[1]];\n"
    "if(!s){if(F==='ohne-netz'&&W.nf&&VERSUCH<2)return Promise.reject(new TypeError('Load failed'));return j({error:'Diese Sendung gibt es nicht.'},404)}\n"
    "if(m==='POST'){if(leib.aktion==='zuruecknehmen'||leib.aktion==='ablegen'){W.zu++;s.st='zurueckgenommen'}else{W.hi++;s.st='gesendet'}}\n"
    "return j({sendung:{id:x[1],status:s.st,empfaenger:s.an,betreff:s.be,fehler:null,faelligAt:s.f,restMs:Math.max(0,new Date(s.f)-Date.now())}})}\n"
    "if(p==='/api/mail/ai/compose'&&m==='POST'){W.ko++;var sig=i&&i.signal,b=strom(String(leib.instruction||'')),kx=btoa(JSON.stringify({bot:{id:'postino',name:'Postino'},quellen:[{art:'kalender',label:'Kalender'}]}));\n"
    "return new Promise(function(f,n){var h=setTimeout(function(){f(new Response(b,{status:200,headers:{'Content-Type':'text/plain; charset=utf-8','X-Mail-Kontext':kx}}))},900);if(sig)sig.addEventListener('abort',function(){clearTimeout(h);n(new DOMException('Abgebrochen','AbortError'))})})}\n"
    "if(/^\\/api\\/mail\\/messages\\/(gmail:)?m-laura$/.test(p)&&m==='GET')return echt(e,i).then(function(r){return r.json()}).then(function(d){d.cc=[{name:'Tina Roth',email:'tina.roth@example.com'}];return j(d)});\n"
    "if(/^\\/api\\/todos(\\/|$)/.test(p)){if(m!=='GET'){W.ge++;var tz=(W.tz||[]).filter(function(t){return t&&'/api/todos/'+t.id===p})[0];return j(m==='PATCH'&&tz?{todo:Object.assign({},tz,leib)}:{success:true})}\n"
    "if(p==='/api/todos')return echt(e,i).then(function(r){if(r.ok)r.clone().json().then(function(o){var l=Array.isArray(o)?o:o.todos||o.items||[],z=l.filter(function(t){return t&&t.id&&!t.completed&&!/:/.test(t.id)})[0];W.tz=l;if(z)W.ti=String(z.id)}).catch(function(){});return r})}\n"
    "if(/^\\/api\\/(approvals|contacts)(\\/|$)/.test(p)&&m!=='GET'){W.ge++;return j({error:'Im Rundgang gesperrt.'},400)}\n"
    "}catch(z){}return echt(e,i)};\n"
    "function re(k){if(!k)return null;var b=k.getBoundingClientRect();return b.width>0&&b.height>0?[Math.round(b.top),Math.round(b.bottom),Math.round(b.left),Math.round(b.right)]:null}\n"
    "function eins(s,w){return (w||document).querySelector(s)}\n"
    "function marke(t){var c=getComputedStyle(t),d=document.createElement('div'),z=document.createElement('span');['fontFamily','fontSize','fontWeight','fontStyle','letterSpacing','lineHeight','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth','borderStyle','boxSizing','textIndent','wordSpacing'].forEach(function(k){d.style[k]=c[k]});\n"
    "d.style.cssText+=';position:absolute;visibility:hidden;left:-9999px;top:0;height:auto;white-space:pre-wrap;overflow-wrap:break-word;width:'+t.getBoundingClientRect().width+'px';d.textContent=t.value.slice(0,t.selectionEnd);z.textContent='|';d.appendChild(z);document.body.appendChild(d);\n"
    "var o=z.offsetTop+z.offsetHeight;d.remove();return Math.round(t.getBoundingClientRect().top+o-t.scrollTop)}\n"
    "function flaeche(){return [].slice.call(document.querySelectorAll('.m2-blatt__flaeche')).filter(function(b){return b.getBoundingClientRect().height>40}).pop()}\n"
    "// Sprung beim Schliessen der Tastatur: wie weit Kopf und erste Zeile über Anfang und Ende hinaus fahren\n"
    "var L=null;function spur(){if(!L)return;var f=flaeche(),h=f&&eins('.m2-blatt__zug',f),t=f&&eins('.mc-brief',f);if(h)L.k.push(h.getBoundingClientRect().top);if(t)L.t.push(t.getBoundingClientRect().top);\n"
    "if(Date.now()-L.b<2200){requestAnimationFrame(spur);return}var a=function(l){if(l.length<3)return -1;var x=l[0],y=l[l.length-1];return Math.round(Math.max(Math.min(x,y)-Math.min.apply(null,l),Math.max.apply(null,l)-Math.max(x,y)))};W.sp=a(L.k);W.st=a(L.t);L=null}\n"
    "document.addEventListener('focusout',function(e){if(e.target&&e.target.classList&&e.target.classList.contains('mc-textarea')&&!L){L={b:Date.now(),k:[],t:[]};requestAnimationFrame(spur)}},true);\n"
    // Bewegt sich das Feld des Bots beim Antippen? bt: Tastatur am Anfang, am Ende, grösste Bewegung hoch, seitlich und in der Breite in Hundertstel px
    "var N=null;function feldspur(){if(!N)return;var b=N.f.getBoundingClientRect();N.y=Math.max(N.y,Math.abs(b.top-N.r.top));N.x=Math.max(N.x,Math.abs(b.left-N.r.left));N.w=Math.max(N.w,Math.abs(b.width-N.r.width));\n"
    "if(Date.now()-N.b<1200){requestAnimationFrame(feldspur);return}W.bt=[N.k,tast(),Math.round(N.y*100),Math.round(N.x*100),Math.round(N.w*100)];N=null}\n"
    "function tast(){return document.documentElement.dataset.kbOpen==='true'?1:0}\n"
    "document.addEventListener('pointerdown',function(e){var f=e.target&&e.target.closest&&e.target.closest('.mc-bot input,.mc-bot textarea');if(!f||N)return;W.bt=null;N={f:f,r:f.getBoundingClientRect(),b:Date.now(),k:tast(),y:0,x:0,w:0};requestAnimationFrame(feldspur)},true);\n"
    // Steht ein Text ganz da? z: Zeilen, tg und uh: Zeilen vor und nach dem letzten Komma, ab: abgeschnitten
    "function ganz(e){if(!e||!re(e))return null;var g=document.createRange(),t=e.textContent,k=t.lastIndexOf(', '),ab=0,p=e;\n"
    "function z(a,b){var w=document.createTreeWalker(e,4),n,o=0,y=[];while((n=w.nextNode())){var s=Math.max(a-o,0),q=Math.min(b-o,n.length);if(q>s){g.setStart(n,s);g.setEnd(n,q);[].forEach.call(g.getClientRects(),function(r){var m=r.top+r.height/2;if(r.width>1&&!y.some(function(v){return Math.abs(v-m)<6}))y.push(m)})}o+=n.length}return y.length}\n"
    "for(var i=0;p&&i<4;i++,p=p.parentElement){if(getComputedStyle(p).overflowX!=='visible'&&p.scrollWidth>p.clientWidth+1)ab=1}\n"
    "return {t:t.slice(0,90),l:re(e),ab:ab,z:z(0,t.length),tg:k>0?z(0,k+1):0,uh:k>0?z(k+2,t.length):0}}\n"
    "W.lies=function(){var r={f:F};['se','hi','zu','ko','ge','nf','le','ti','sp','st','bt'].forEach(function(k){r[k]=W[k]});\n"
    "r.kb=document.documentElement.dataset.kbOpen==='true'?1:0;r.vh=innerHeight;r.dt=Math.round(parseFloat(document.documentElement.style.getPropertyValue('--m2-dt'))||0);\n"
    "var a=document.activeElement,af=a&&a.id||'';r.fo=!a||a===document.body?'':a.classList.contains('mc-textarea')?'text':/-an$/.test(af)?'an':/-cc$/.test(af)?'cc':/-bcc$/.test(af)?'bcc':/-betreff$/.test(af)?'betreff':a.closest('.mc-bot')?'bot':a.tagName.toLowerCase();r.fw=a&&typeof a.value==='string'?a.value.slice(-120):'';\n"
    "var M=[].slice.call(document.querySelectorAll('[role=menu]')).filter(re).pop();if(M){r.me=re(M);r.mn=M.querySelectorAll('[role^=menuitem]').length;r.mr=M.scrollHeight>M.clientHeight+2?1:0}\n"
    "var f=flaeche();if(!f)return r;r.bl=1;r.ti2=(eins('.m2-blatt__titel',f)||{}).textContent||'';r.ko2=re(eins('.m2-blatt__zug',f));\n"
    "var t=eins('.mc-textarea',f);if(!t)return r;r.da=1;r.te=re(t);r.tl=t.value.length;r.tz=t.value?t.value.split('\\n').length:0;r.ta=t.value.slice(0,40);r.tu=t.value.slice(-24);r.sm=marke(t);r.br=t.dataset.botSchreibt==='true'?1:0;\n"
    "var g=eins('.m2-blatt__inhalt',f);r.ro=g?Math.round(g.scrollTop):-1;r.zu2=re(eins('.mc-an',f));r.zt=(eins('.mc-an',f)||{}).textContent||'';r.of=eins('.mc-fields',f)?1:0;\n"
    "r.pe=['-an','-cc','-bcc'].map(function(k){var n=eins('input[id$=\"'+k+'\"]',f);return n?n.closest('.pp-container').querySelectorAll('.person-chip').length:-1});r.fa=re(eins('.mc-field-to',f)||eins('.mc-an',f));r.be=(eins('input[id$=\"-betreff\"]',f)||{}).value||'';\n"
    "r.fu=re(eins('.mc-blatt-fuss',f));r.zk=[].map.call(f.querySelectorAll('.mc-blatt-zeichen button'),re);var s=eins('[data-test=mail-senden],.mc-send-btn',f);r.s=re(s);r.sw=s?s.textContent.trim():'';r.sa=s&&(s.disabled||s.getAttribute('aria-disabled')==='true')?1:0;\n"
    "var h=eins('.mc-blatt-fehler',f);r.fh=re(h);r.ft=h?h.textContent:'';r.an=(eins('.mc-blatt-zahl',f)||{}).textContent||'';r.gs=(eins('.mc-titel-stand,.mc-blatt-gesichert',f)||{}).textContent||'';r.gz=ganz(eins('.mc-titel-stand',f));r.zz=(eins('.mc-zeit-text',f)||{}).textContent||'';r.vo=(eins('.mc-von-auswahl',f)||{}).textContent||'';\n"
    "var pf=eins('.mc-personen-fehler',f);r.pf=pf?pf.textContent:'';r.pl=re(pf);r.ar=(eins('.mc-field-to input',f)||{}).value||'';\n"
    "r.az=ganz(eins('.pp-item-free .pp-item-name'));r.ch=ganz([].slice.call(f.querySelectorAll('.person-chip-name')).pop());r.zg=ganz(eins('.mc-zeit-text',f));\n"
    "r.og=[].some.call(f.querySelectorAll('.mc-original,.mc-orig,[class*=mc-original]'),re)?1:0;\n"
    // Vorschläge: Deckkraft des Grunds in Prozent (va), Verlauf statt Farbe (vi), liegt die getippte Adresse frei (vf); bi: Feld des Bots
    "var vl=[].slice.call(document.querySelectorAll('.pp-dropdown')).filter(re).pop(),vn=eins('.pp-item-free .pp-item-name');r.va=-1;r.vi=0;r.vf=-1;if(vl){var vc=getComputedStyle(vl),vz=vc.backgroundColor.match(/[\\d.]+/g)||[];r.va=vc.backgroundColor==='transparent'?0:vz.length>3?Math.round(vz[3]*100):100;r.vi=vc.backgroundImage==='none'?0:1}\n"
    "if(vn&&re(vn)){var vb=vn.getBoundingClientRect();r.vf=[vb.top+2,(vb.top+vb.bottom)/2,vb.bottom-2].every(function(y){var m=document.elementFromPoint(vb.left+vb.width/2,y);return !!m&&!!m.closest('.pp-dropdown')})?1:0}r.bi=re(eins('.mc-bot input,.mc-bot textarea',f));\n"
    "var ue=0;f.querySelectorAll('button,input,textarea,h2,p,span').forEach(function(k){if(k.closest('.mc-bot__reihe')||k.closest('.sr-only'))return;var b=k.getBoundingClientRect();if(b.width>2&&b.height>2&&(b.right>innerWidth+1||b.left<-1))ue++});r.ue=ue;return r}})()\n";

// Kalender am Handy (29.12.2026, -RundgangTermine): erfundene Termine ab heute; Eintragen, Ändern, Löschen und das Lesen aus der Mail
// beantwortet das Skript selbst und zählt (cr, pu, lo, am), jedes andere Schreiben ist gesperrt (ge); misst Streifen, Termin, Blatt, Formular
static NSString *const kTermin =
    @"(function(){if(window.__rgTermin)return;var W=window.__rgTermin={cr:0,pu:0,lo:0,ge:0,am:0,le:null};\n"
    "var echt=window.fetch.bind(window),G='googlecalendar';\n"
    "function j(o,s,ms){return new Promise(function(f){setTimeout(function(){f(new Response(JSON.stringify(o),{status:s||200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))},ms||150)})}\n"
    "function am(d,h,m){var x=new Date();x.setHours(h,m||0,0,0);x.setDate(x.getDate()+d);return x.toISOString()}\n"
    "function tag(d){var x=new Date();x.setHours(12,0,0,0);x.setDate(x.getDate()+d);return x.getFullYear()+'-'+('0'+(x.getMonth()+1)).slice(-2)+'-'+('0'+x.getDate()).slice(-2)}\n"
    "var LEUTE=[['lea.muster','Lea Muster',null,1],['anna.beispiel','Anna Beispiel','accepted'],['peter.probe','Peter Probe','tentative'],['info','','needsAction'],['mara.test','Mara Test','declined'],['jan.vorlage','Jan Vorlage',null]].map(function(p){var o={email:p[0]+'@example.com'};if(p[1])o.displayName=p[1];if(p[2])o.responseStatus=p[2];if(p[3])o.organizer=true;return o});\n"
    "function ev(id,t,d,h,m,min,mehr){var s=am(d,h,m),o={id:'rg-'+id,title:t+' (erfunden)',start:s,end:new Date(+new Date(s)+min*60000).toISOString(),provider:G,konto:G,attendees:[]};for(var k in mehr||{})o[k]=mehr[k];return o}\n"
    "var L=[ev('h1','Tagesstart',0,8,0,45),ev('h2','Rückruf Offerte',0,11,0,30),ev('h3','Planung Team',0,16,0,60,{location:'Sitzungszimmer'}),\n"
    "ev('m1','Tagesstart',1,8,0,45),ev('m2','Projektgespräch',1,10,0,60,{attendees:LEUTE.slice(0,2)}),ev('m3','Besichtigung Dachstock und Estrich mit Bauleitung, Hauswartung und Versicherung',1,14,0,90,{location:'Musterstrasse 12, 8155 Niederhasli',description:'<p>Leiter und Lampe mitnehmen. Der Schlüssel liegt beim Hauswart.</p>',attendees:LEUTE}),ev('m4','Nachtschicht Lager',1,22,30,60),\n"
    "ev('u1','Messestand Aufbau',2,0,15,1410,{location:'Halle 3'}),ev('u2','Zahnarzt',2,16,15,45,{location:'Praxis'}),\n"
    "{id:'rg-g1',title:'Messewoche (erfunden)',start:tag(0),end:tag(3),isAllDay:true,allDay:true,provider:G,konto:G,attendees:[]}];\n"
    "for(var d=3;d<40;d+=(d%3)+1)L.push(ev('w'+d,['Baustelle Nord','Wochengespräch','Inventar im Lager'][d%3],d,[9,13,17][d%3],30,60,{location:d%2?'Lager':''}));\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=decodeURIComponent(q.pathname),m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase(),x;\n"
    "if(q.origin!==location.origin)return echt(e,i);var leib={};try{leib=i&&typeof i.body==='string'?JSON.parse(i.body):{}}catch(z){}\n"
    "if(p==='/api/mail/termin/aus-mail'){W.am++;return j({termin:{titel:'Besichtigung mit Sandra (erfunden)',start:am(4,14),ende:am(4,15),ganztags:false,ort:'Musterstrasse 12'},abgleich:null},200,900)}\n"
    "if(m==='GET'&&/^\\/api\\/mail\\/messages\\/(gmail:)?m-sandra$/.test(p))return echt(e,i).then(function(r){return r.json()}).then(function(o){o.body='Hallo Lea\\n\\nPasst dir die Besichtigung am 14. Januar 2027 um 14:00 an der Musterstrasse 12?\\n\\nSandra (erfunden)';return j(o,200,1)});\n"
    "if(p==='/api/contacts'&&m!=='GET'){W.ge++;return j({error:'Im Rundgang gesperrt.'},400)}\n"
    "if(p.indexOf('/api/calendar/')!==0)return echt(e,i);\n"
    "if(p==='/api/calendar/events'&&m==='GET')return j({events:L.slice(),connected:true},200,300);\n"
    "if(p==='/api/calendar/konten'&&m==='GET')return j({kalender:[{schluessel:G,provider:G,name:'Kalender (erfunden)',adresse:'lea.muster@example.com',haupt:true,farbe:'#4285f4'}],getrennt:[]});\n"
    "if(p==='/api/calendar/events/create'&&m==='POST'){W.cr++;W.le={ti:String(leib.title||'').slice(0,40),pe:(leib.attendees||[]).length,ad:(leib.attendees||[]).map(function(a){return String(a&&a.email||a).slice(0,60)}).slice(0,6),ga:leib.allDay?1:0};var n={id:'rg-neu'+W.cr,title:leib.title,start:leib.startDateTime,end:leib.endDateTime,location:leib.location||'',isAllDay:!!leib.allDay,allDay:!!leib.allDay,provider:G,konto:G,attendees:[]};L.push(n);return j({event:n},200,1200)}\n"
    "if((x=p.match(/^\\/api\\/calendar\\/events\\/(.+)$/))){var a=L.filter(function(k){return k.id===x[1]})[0];\n"
    "if(m==='PUT'||m==='PATCH'){W.pu++;if(!a)return j({error:'Diesen Termin gibt es nicht.'},404);if(leib.startDateTime)a.start=leib.startDateTime;if(leib.endDateTime)a.end=leib.endDateTime;if(leib.title)a.title=leib.title;return j({event:Object.assign({},a)},200,900)}\n"
    "if(m==='DELETE'){W.lo++;L=L.filter(function(k){return k!==a});return j({success:true})}}\n"
    "if(m==='GET')return echt(e,i);W.ge++;return j({error:'Im Rundgang gesperrt.'},400)\n"
    "}catch(z){W.ge++;W.x=String(z).slice(0,60);return j({error:'Im Rundgang gesperrt.'},400)}};\n"
    "function re(k){if(!k)return null;var b=k.getBoundingClientRect();return b.width>0&&b.height>0?[Math.round(b.top),Math.round(b.bottom),Math.round(b.left),Math.round(b.right)]:null}\n"
    "function eins(s,w){return (w||document).querySelector(s)}\n"
    // Oberkante, an der der Streifen kleben soll (computed top), jede Änderung ab dem ersten Zeichnen mit ihrer Zeit
    "W.tv=[];var tl=null;setInterval(function(){var l=eins('.klh-leiste');if(!l||W.tv.length>9)return;var t=getComputedStyle(l).top;if(t!==tl){tl=t;W.tv.push(Math.round(performance.now())+' ms '+t)}},50);\n"
    "W.lies=function(){var r={};['cr','pu','lo','ge','am','le','x'].forEach(function(k){if(W[k]!==undefined)r[k]=W[k]});r.vh=innerHeight;\n"
    "var t=eins('.klh .m2-grosstitel h1');r.ti=t?t.textContent.trim():'';r.ls=re(eins('.klh-leiste'));r.sh=eins('.klh-leiste[data-steht]')?1:0;var gt=eins('.klh-seite--hier [aria-pressed=true]');r.gt=gt?gt.textContent.trim().slice(0,12):'';r.hb=re(eins('.klh-heute'))?1:0;r.td=[].filter.call(document.querySelectorAll('.klh-tagfeld'),function(k){return !k.closest('[inert]')}).map(function(k){var q=re(k);return q?[k.getAttribute('aria-label')||''].concat(q):null}).filter(Boolean).slice(0,14);r.tv=W.tv.join(', ');r.mo=eins('.klh[data-monat]')?1:0;r.ax=eins('[data-test=kalender-achse]')?1:0;\n"
    "r.zn=document.querySelectorAll('.klh-termin').length;r.bn=document.querySelectorAll('.klh-seite--hier .klh-block').length;\n"
    "r.tm=[].filter.call(document.querySelectorAll('.klh-termin,.klh-block'),function(k){return !k.closest('[inert]')}).map(function(k){var q=re(k);return q?[(k.getAttribute('aria-label')||'').slice(0,60)].concat(q):null}).filter(function(z){return z&&z[4]>0&&z[3]<innerWidth&&z[1]>-1600&&z[1]<innerHeight+1600}).slice(0,40);\n"
    "r.gw=[].filter.call(document.querySelectorAll('.klh-termin[data-gewaehlt],.klh-block[data-gewaehlt]'),function(k){return !k.closest('[inert]')}).map(re).filter(Boolean)[0]||null;\n"
    "var b=[].filter.call(document.querySelectorAll('.klh-seite--hier .klh-block'),function(k){return /Projektgespr/.test(k.textContent)})[0];r.pb=re(b);r.pt=b?b.textContent.trim().slice(0,60):'';\n"
    "var f=[].filter.call(document.querySelectorAll('.m2-blatt__flaeche'),function(k){return k.getBoundingClientRect().height>40}).pop();r.bl=f?1:0;r.fl=re(f);r.at=eins('[data-test=termin-blatt]')?1:0;\n"
    "var o=eins('[data-test=termin-formular]');r.fo=o?1:0;if(o){var s=eins('[data-test=termin-sichern]');r.si=re(s);r.sa=s&&(s.disabled||s.getAttribute('aria-disabled')==='true')?1:0;var tf=eins('[data-test=termin-titel]',o);r.tt=tf?tf.value:'';r.th=tf?[tf.clientHeight,tf.scrollHeight,tf.clientWidth,tf.scrollWidth]:null;\n"
    "['start','end'].forEach(function(k){var z=eins('[data-test=termin-'+k+']',o);r[k+'w']=z?z.value:'';r[k+'t']=z?z.type:'';r[k+'r']=re(z)});\n"
    "var pf=eins('#termin-personen',o);r.pe=re(pf);r.pv=pf?pf.value:'';\n"
    // Personen: Vorschläge mit Ort und ob sie ganz frei liegen, das Feld selbst, «Ort», der Satz am Feld, «Sichern» unverdeckt
    "var frei=function(k){var b=k.getBoundingClientRect();return b.height>0&&[b.top+2,b.top+b.height/2,b.bottom-2].every(function(y){var m=document.elementFromPoint(b.left+b.width/2,y);return !!m&&k.contains(m)})?1:0};\n"
    "var dd=[].filter.call(document.querySelectorAll('.pp-dropdown'),re).pop();r.vs=dd?[].map.call(dd.querySelectorAll('.pp-item'),function(k){var q=re(k);return q?[q[0],q[1],frei(k)]:null}).filter(Boolean).slice(0,8):[];r.vq=re(dd);r.pf=pf?frei(pf):0;\n"
    "var oz=eins('#termin-ort',o);r.oz=re(oz);r.ow=oz?oz.value:'';r.oa=oz&&document.activeElement===oz?1:0;var pz=[].filter.call(o.querySelectorAll('*'),function(k){return !k.children.length&&/keine ganze Mail-Adresse/.test(k.textContent)&&re(k)})[0];r.ps=re(pz);r.pq=pz?frei(pz):0;r.sf=s?(function(){var b=s.getBoundingClientRect(),m=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return m&&s.contains(m)?1:0})():0;\n"
    "r.pn=o.querySelectorAll('.person-chip').length;r.sz=[].map.call(o.querySelectorAll('.klh-satz,[role=status]'),function(k){return k.textContent.trim().slice(0,110)}).filter(Boolean).join(' | ')}\n"
    "var d=[].filter.call(document.querySelectorAll('[role=dialog],[role=alertdialog],dialog'),function(k){return re(k)&&/(verwerfen|verschieben)\\?/.test(k.textContent)}).pop();r.fr=d?d.textContent.trim().slice(0,140):'';\n"
    // Was «Anpassen» für das System verbergen könnte: verborgene Eltern und noch offene Dialoge (k5)
    "var ap=[].filter.call(document.querySelectorAll('button'),function(k){return k.textContent.trim()==='Anpassen'&&re(k)}).pop(),av=[];for(var ae=ap;ae;ae=ae.parentElement)if(ae.hasAttribute('inert')||ae.getAttribute('aria-hidden')==='true')av.push(String(ae.className).split(' ')[0]||ae.tagName);r.av=ap?(av.join(' ')||'nichts'):'';r.am2=[].map.call(document.querySelectorAll('[aria-modal=true]'),function(k){return (re(k)?'':'unsichtbar ')+(k.getAttribute('aria-label')||String(k.className).split(' ')[0])}).join(', ').slice(0,120);\n"
    "var ue=0;document.querySelectorAll('.klh button,.klh h1,.klh h2,.klh p,.m2-blatt__flaeche button,.m2-blatt__flaeche h2,.m2-blatt__flaeche p').forEach(function(k){if(k.closest('[inert],.sr-only,.klh-menueort'))return;var b=k.getBoundingClientRect();if(b.width>2&&b.height>2&&(b.right>innerWidth+1||b.left<-1))ue++});r.ue=ue;return r}})()\n";

// Sprach-Blatt «Dem Team sagen» (29.12.2026, -RundgangSprach:<Fall>): Mikrofon, Live-Worte, Abschrift und Antwort erfunden, der Rest des
// Chats gesperrt (ge); zählt Ticks (ha, hm, hl) und offene Mikrofone (mi), misst jeden Wechsel Bild für Bild (we) und die Figur (be)
static NSString *const kSprach =
    @"(function(){if(window.__rgSprach)return;var F=window.__rgSprachFall||'live';\n"
    "var W=window.__rgSprach={gm:0,mi:[],so:0,to:0,tr:0,ch:0,st:0,ge:0,ha:[],we:[],be:{}};\n"
    "var SATZ='Fasse mir bitte die Offerte für den Messestand in Bern zusammen und sag mir was noch offen ist'.split(' ');\n"
    "var TEXT='Die Offerte für den Messestand (erfunden) kostet 14 200 Franken. Darin sind Aufbau, Beleuchtung und zwei Tische enthalten. Nicht enthalten ist der Teppich, er kostet 480 Franken dazu. Offen sind noch zwei Punkte: Die Beschriftung ist nicht bestätigt, und der Aufbau am Montag braucht eine Zufahrt ab 7 Uhr. Ich würde zuerst die Zufahrt klären, weil die Halle sie bis Freitag vergibt. Danach reicht eine kurze Bestätigung an die Druckerei.';\n"
    "var echt=window.fetch.bind(window),enc=new TextEncoder();\n"
    "function j(o,s,ms,sig){return new Promise(function(f,n){var t=setTimeout(function(){f(new Response(JSON.stringify(o),{status:s||200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))},ms||150);if(sig)sig.addEventListener('abort',function(){clearTimeout(t);n(new DOMException('Abgebrochen','AbortError'))})})}\n"
    "function lage(){var e=document.querySelector('.sgb[data-lage]');return e?e.getAttribute('data-lage'):''}\n"
    "function strom(sig){var L=[],w=TEXT.split(/(?<= )/),k=0;\n"
    "L.push([400,{content:'Ich schaue kurz nach.'}],[900,{narration:{text:'Ich schaue kurz nach.',keep:0}}],[50,{tool_status:'Liest die Offerte'}],[6500,{content:''}]);\n"
    "while(k<w.length){L.push([330,{content:w.slice(k,k+2).join('')}]);k+=2}\n"
    "L.push([300,{nachricht_id:'rg-sprach-n'}]);\n"
    "return new ReadableStream({start:function(c){if(sig)sig.addEventListener('abort',function(){try{c.error(new DOMException('Abgebrochen','AbortError'))}catch(z){}})},\n"
    "pull:function(c){var n=L.shift();if(!n){c.enqueue(enc.encode('data: [DONE]\\n\\n'));c.close();return}return new Promise(function(f){setTimeout(function(){try{c.enqueue(enc.encode('data: '+JSON.stringify(n[1])+'\\n\\n'))}catch(z){}f()},n[0])})}})}\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=q.pathname,m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();\n"
    "if(q.origin!==location.origin)return echt(e,i);\n"
    "if(p==='/api/voice/status')return j({stt:true,realtime:true,diktat:true,tts:false,browserStimme:false,inselLive:false});\n"
    "if(p==='/api/voice/realtime/token'){W.to++;return j({token:'erfunden',languageCode:'de',schweizerSchreibung:true,websocketUrl:'wss://rundgang.elevenlabs.io/v1/speech-to-text/realtime',sessionId:'rg-sprach'},200,250)}\n"
    "if(p==='/api/voice/realtime/finish')return j({ok:true});\n"
    "if(p==='/api/voice/transcribe'){W.tr++;return j({text:SATZ.join(' ')+'.'},200,3500,i&&i.signal)}\n"
    "if(p.indexOf('/api/voice/')===0){W.ge++;return j({error:'Im Rundgang gesperrt.'},400)}\n"
    "if(p==='/api/chat/stop'){W.st++;return j({ok:true})}\n"
    "if(p==='/api/chat'&&m==='POST'){W.ch++;return Promise.resolve(new Response(strom(i&&i.signal),{status:200,headers:{'Content-Type':'text/event-stream'}}))}\n"
    "if(p==='/api/conversations'&&m==='POST')return j({id:'rg-sprach-faden',title:'Rundgang (erfunden)',hauptfaden:true});\n"
    "if(/^\\/api\\/conversations\\/rg-sprach-faden/.test(p))return j(m==='GET'?{messages:[]}:{ok:true,id:'rg-sprach-m'});\n"
    "if(m!=='GET'&&(p.indexOf('/api/conversations')===0||p.indexOf('/api/chat')===0)){W.ge++;return j({error:'Im Rundgang gesperrt.'},400)}\n"
    "}catch(z){}return echt(e,i)};\n"
    "if(F!=='gesperrt'){\n"
    "var md=navigator.mediaDevices||{};\n"
    "var hol=function(){W.gm++;return new Promise(function(f,n){setTimeout(function(){try{var A=window.AudioContext||window.webkitAudioContext,c=new A(),o=c.createOscillator(),g=c.createGain(),l=c.createOscillator(),lg=c.createGain(),z=c.createMediaStreamDestination();\n"
    "o.type='sawtooth';o.frequency.value=170;g.gain.value=.12;l.frequency.value=2.3;lg.gain.value=.1;l.connect(lg);lg.connect(g.gain);o.connect(g);g.connect(z);o.start();l.start();c.resume();\n"
    "z.stream.getTracks().forEach(function(t){W.mi.push(t);var s=t.stop.bind(t);t.stop=function(){s();try{c.close()}catch(y){}}});f(z.stream)}catch(y){n(y)}},700)})};\n"
    "try{md.getUserMedia=hol}catch(z){}if(!navigator.mediaDevices)try{Object.defineProperty(navigator,'mediaDevices',{value:md,configurable:true})}catch(z){}\n"
    "var MR=function(s,o){this.state='inactive';this.mimeType=(o&&o.mimeType)||'audio/mp4';this.stream=s};\n"
    "MR.isTypeSupported=function(t){return /mp4/.test(t)};\n"
    "MR.prototype.start=function(){this.state='recording'};\n"
    "MR.prototype.stop=function(){var t=this;if(t.state==='inactive')return;t.state='inactive';setTimeout(function(){if(t.ondataavailable)t.ondataavailable({data:new Blob([new Uint8Array(6000)],{type:t.mimeType})});if(t.onstop)t.onstop({})},60)};\n"
    "window.MediaRecorder=MR;\n"
    "}else if(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia){var mo=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=function(c){W.gm++;return mo(c).then(function(s){s.getTracks().forEach(function(t){W.mi.push(t)});W.gu='ging auf';return s},function(x){W.gu=String(x&&x.name);throw x})}}\n"
    "if(F==='ersatz')try{Object.defineProperty(window,'AudioWorkletNode',{value:undefined,configurable:true,writable:true})}catch(z){window.AudioWorkletNode=undefined}\n"
    "var O=window.WebSocket,S=function(u,p){if(!/\\.elevenlabs\\.io/.test(String(u)))return p===undefined?new O(u):new O(u,p);\n"
    "var t=this,n=0,sek=0,uhr,zu=0,fest=0;['readyState','bufferedAmount','onopen','onmessage','onclose','onerror','send','close'].forEach(function(k){Object.defineProperty(t,k,{value:null,writable:true,configurable:true})});t.readyState=0;t.bufferedAmount=0;W.so++;\n"
    "function raus(o){if(!zu&&t.onmessage)t.onmessage({data:JSON.stringify(o)})}\n"
    "setTimeout(function(){if(zu)return;t.readyState=1;if(t.onopen)t.onopen({});raus({message_type:'session_started'});\n"
    "uhr=setInterval(function(){if(n<SATZ.length){n++;raus({message_type:'partial_transcript',text:SATZ.slice(0,n).join(' ')})}},380)},300);\n"
    "t.send=function(d){var o={};try{o=JSON.parse(d)}catch(z){}sek+=String(o.audio_base_64||'').length*.75/32000;if(!o.commit)return;clearInterval(uhr);\n"
    "if(fest++){setTimeout(function(){raus({message_type:'committed_transcript_with_timestamps',text:'',words:[]})},100);return}\n"
    "setTimeout(function(){var e=Math.max(0,sek-.35);raus({message_type:'committed_transcript_with_timestamps',text:SATZ.slice(0,Math.max(n,1)).join(' ')+'.',words:[{text:'x',type:'word',start:Math.max(0,e-.2),end:e}]})},3500)};\n"
    "t.close=function(){zu=1;clearInterval(uhr);t.readyState=3}};\n"
    "S.prototype=O.prototype;['CONNECTING','OPEN','CLOSING','CLOSED'].forEach(function(k,i){S[k]=i});window.WebSocket=S;\n"
    "(function wickeln(){var H=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.Haptics;if(!H||typeof H.impact!=='function'){setTimeout(wickeln,150);return}\n"
    "if(H.__rgs)return;H.__rgs=1;['impact','notification','selectionChanged'].forEach(function(k){var o=H[k];if(typeof o==='function')H[k]=function(a){W.ha.push([k==='selectionChanged'?'WAHL':String((a&&(a.style||a.type))||k),Math.round(performance.now()),lage()]);return o.apply(this,arguments)}})})();\n"
    "var TEILE={bl:'',fi:'.sgb-koerper',ri:'.sgb-ring',ze:'.sgb-zeile',wo:'.sgb-worte',tl:'.sgb-taste[data-platz=links]',tm:'.sgb-taste[data-platz=mitte]',tr:'.sgb-taste[data-platz=rechts]'};\n"
    "function masse(el){var b=el.closest('.m2-blatt__flaeche')||document,o={};for(var k in TEILE){var e=k==='bl'?b:b.querySelector(TEILE[k]);if(!e||!e.getBoundingClientRect)continue;var r=e.getBoundingClientRect();o[k]=[r.left+r.width/2,k==='ze'||k==='wo'?r.top:k==='bl'?r.bottom:r.top+r.height/2,r.width,r.height]}return o}\n"
    "var war='',vor=null,akt=null,tz=0;\n"
    "(function bild(){try{var el=document.querySelector('.sgb[data-lage]'),t=performance.now();if(!el){war='';vor=null;akt=null}else{var l=el.getAttribute('data-lage'),m=masse(el);\n"
    "if(war&&l!==war&&vor){akt={v:war,n:l,t:t,b:0,von:vor,mx:{},sp:{}};W.we.push(akt);if(W.we.length>16)W.we.shift()}\n"
    "if(akt){akt.b++;for(var k in m)if(akt.von[k]){var a=akt.mx[k]||(akt.mx[k]=[0,0,0,0]),s=akt.sp[k]||(akt.sp[k]=[0,0,0,0]);for(var i=0;i<4;i++){a[i]=Math.max(a[i],Math.abs(m[k][i]-akt.von[k][i]));if(vor[k])s[i]=Math.max(s[i],Math.abs(m[k][i]-vor[k][i]))}}if(t-akt.t>1200)akt=null}\n"
    "var f=el.querySelector('.bot-figure'),v=f&&f.querySelector('video'),b=W.be[l]||(W.be[l]={n:0,sp:0,z:0,ms:0});b.n++;if(f&&f.getAttribute('data-playing')==='true')b.sp++;if(v&&v.currentTime!==b.ct){b.z++;b.ct=v.currentTime}if(tz)b.ms+=Math.min(t-tz,500);\n"
    "war=l;vor=m;tz=t}}catch(z){W.fx=String(z).slice(0,80)}requestAnimationFrame(bild)})();\n"
    "function r10(a){return a.map(function(x){return Math.round(x*10)})}\n"
    "function RUHE(){return /fertig|bereit/.test(lage())}\n"
    "W.lies=function(){var el=document.querySelector('.sgb[data-lage]'),b=el&&el.closest('.m2-blatt__flaeche'),q=function(s){var e=b&&b.querySelector(s);return e?e.textContent.trim():''},rg=el&&el.querySelector('.stimmring');\n"
    "return {f:F,la:lage(),gm:W.gm,gu:W.gu||'',mi:W.mi.filter(function(t){return t.readyState==='live'}).length,so:W.so,to:W.to,tr:W.tr,ch:W.ch,st:W.st,ge:W.ge,fx:W.fx||'',\n"
    "ha:W.ha.slice(-12).map(function(h){return h[0]+'@'+h[1]+(h[2]?' '+h[2]:'')}),hm:W.ha.filter(function(h){return h[0]==='MEDIUM'}).length,hl:W.ha.filter(function(h){return h[0]==='LIGHT'}).length,\n"
    "ze:q('.sgb-zeile').slice(0,80),wo:q('.sgb-worte').slice(0,140),wn:q('.sgb-worte').split(/\\s+/).filter(Boolean).length,rz:rg?rg.getAttribute('data-zustand'):'',\n"
    "ta:b?[].map.call(b.querySelectorAll('.sgb-taste'),function(k){return k.getAttribute('data-tat')||'-'}).join(' '):'',\n"
    "be:!RUHE()?[]:Object.keys(W.be).map(function(k){var x=W.be[k];return [k,x.n,x.sp,x.z,Math.round(x.ms)]}),\n"
    "we:!RUHE()?[]:W.we.map(function(x){var o={w:x.v+'>'+x.n,b:x.b,mx:{},sp:{}};for(var k in x.mx){o.mx[k]=r10(x.mx[k]);o.sp[k]=r10(x.sp[k])}return o})}};\n"
    "})();\n";

// Offene Wisch-Zeile (29.12.2026, -RundgangOffen): welche Zeile offen steht und wo die Zeilen liegen; mit -RundgangOffenSitzungen
// 14 erfundene Sitzungen, Löschen bleibt hier (lo)
static NSString *const kOffen =
    @"(function(){if(window.__rgOffen)return;var Q=window.__rgOffen={lo:0};\n"
    "var S=[],weg={};function id(n){return '00000000-0000-4000-8000-0000000051'+('0'+n).slice(-2)}\n"
    "for(var n=1;n<=14;n++)S.push({id:id(n),title:'Sitzung '+('0'+n).slice(-2)+' (erfunden)',meeting_date:new Date(Date.now()-86400000*n).toISOString(),dauer_sek:1500+60*n,personen:[],zu_tun:{gruppe:'erledigt',art:'fertig',text:'Fertig'},ist_besitzer:true});\n"
    "function j(o){return Promise.resolve(new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))}\n"
    "var echt=window.fetch.bind(window);\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=q.pathname,m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();\n"
    "if(q.origin===location.origin&&window.__rgOffenSitzungen&&(p==='/api/meetings'||p.indexOf('/api/meetings/')===0)){\n"
    "if(m!=='GET'){Q.lo++;var t=p.split('/')[3];if(t)weg[t]=1;return j({success:true})}\n"
    "if(p==='/api/meetings')return j({meetings:S.filter(function(s){return !weg[s.id]}),nachladen:false,weiter:null})}\n"
    "}catch(x){}return echt(e,i)};\n"
    "function alle(){return [].slice.call(document.querySelectorAll('[data-wisch-zeile]')).filter(function(z){var b=z.getBoundingClientRect();return b.height>0&&b.width>0})}\n"
    "Q.lies=function(){var a=alle(),o=-1,v=window.visualViewport?visualViewport.offsetTop:0;a.forEach(function(z,k){if(z.hasAttribute('data-offen'))o=k});\n"
    "return {zn:a.length,of:a.filter(function(z){return z.hasAttribute('data-offen')}).length,ix:o,lo:Q.lo,bl:document.querySelector('.m2-blatt .m2-blatt__flaeche')?1:0,\n"
    "rw:a.map(function(z,k){var b=z.getBoundingClientRect();return [k,Math.round(b.top-v),Math.round(b.bottom-v)]}).filter(function(r){return r[1]>-200&&r[2]<innerHeight+200}).slice(0,24)}}})();\n";

// Zwei erfundene Dateien auf einmal statt des Auswahlfensters von iOS (-RundgangDateien, Weg 67)
static NSString *const kDateien =
    @"(function(){if(window.__rgDateien)return;window.__rgDateien=1;var klick=HTMLInputElement.prototype.click;HTMLInputElement.prototype.click=function(){if(this.type!=='file')return klick.call(this);var f=this,c=document.createElement('canvas'),x;c.width=600;c.height=400;x=c.getContext('2d');x.fillStyle='#8fb7d8';x.fillRect(0,0,600,400);x.fillStyle='#7a3b2e';x.fillRect(180,160,240,240);\n"
    "c.toBlob(function(b){var d=new DataTransfer();d.items.add(new File([b],'baustelle.jpg',{type:'image/jpeg'}));d.items.add(new File(['%PDF-1.4\\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\\ntrailer<</Root 1 0 R>>\\n%%EOF'],'offerte.pdf',{type:'application/pdf'}));f.files=d.files;f.dispatchEvent(new Event('change',{bubbles:true}))},'image/jpeg',0.9)}})()\n";

// Steno gilt als verfügbar (-RundgangSteno, Weg d3): sonst fehlt der Eintrag zum Einladen. Die echte Antwort steht in sg, Einladen ist gesperrt
static NSString *const kSteno =
    @"(function(){if(window.__rgSteno)return;var W=window.__rgSteno={g:'',ge:0},echt=window.fetch.bind(window);\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();if(q.origin===location.origin&&q.pathname==='/api/meetings/steno'){if(m!=='GET'){W.ge++;return Promise.resolve(new Response(JSON.stringify({error:'Im Rundgang gesperrt.'}),{status:400,headers:{'Content-Type':'application/json'}}))}\n"
    "echt(e,i).then(function(r){return r.ok?r.json():{grund:'Status '+r.status}}).then(function(a){W.g=a.verfuegbar?'verfügbar':String(a.grund||'ohne Grund').slice(0,40)}).catch(function(){W.g='keine Antwort'});return Promise.resolve(new Response(JSON.stringify({verfuegbar:true}),{status:200,headers:{'Content-Type':'application/json'}}))}}catch(z){}return echt(e,i)}})()\n";

// Tastatur beim Öffnen eines Blatts (-RundgangTast, Wege u1 bis u7): Feld mit dem Cursor, Spur von Cursor und Tastatur, Ring der Mail-Suche,
// Karte und Leiste «Wartet auf dich». Die erfundene Sitzung aus kKopf darf neu geschrieben werden, sonst fehlt «Ändern»
static NSString *const kTast =
    @"(function(){if(window.__rgTast)return;var W=window.__rgTast={},ev=[],echt=window.fetch.bind(window),KURZ='00000000-0000-4000-8000-0000000005a1';\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();if(q.origin===location.origin&&m==='GET'&&q.pathname==='/api/meetings/'+KURZ)return Promise.resolve(new Response(JSON.stringify({meeting:{id:KURZ,title:'Abnahme Küche',document_template:'protokoll',capture_mode:'aufnahme',transcription_status:'ready',extraction_status:'ready',rueckfragen:[],duration_minutes:26},attendees:[],topics:[],decisions:[],segments:[],pendenz_refs:[],pendenzen:[],sprecher:[],rueckfragen:[],folge_mail:null,dok_status:'bereit',schritte:[],naechste_schritte:[],darf_neu_schreiben:true}),{status:200,headers:{'Content-Type':'application/json'}}))}catch(z){}return echt(e,i)};\n"
    "function feld(e){return !!e&&!!e.matches&&(e.matches('textarea,[contenteditable=true]')||(e.matches('input')&&!/^(button|submit|checkbox|radio|file|range|color|hidden)$/.test(e.type)))}\n"
    "function merke(a){ev.push([performance.now(),a]);if(ev.length>30)ev.shift()}\n"
    "document.addEventListener('focusin',function(e){if(feld(e.target))merke('F')},true);document.addEventListener('focusout',function(e){if(feld(e.target))merke('f')},true);\n"
    "addEventListener('keyboardWillShow',function(){merke('K+')});addEventListener('keyboardWillHide',function(){merke('K-')});\n"
    "function name(e){var l=e.labels&&e.labels[0];return (e.getAttribute('aria-label')||(l&&l.textContent)||e.getAttribute('placeholder')||'ohne Namen').trim().slice(0,40)}\n"
    "function re(e){if(!e)return null;var b=e.getBoundingClientRect(),v=window.visualViewport?visualViewport.offsetTop:0;return b.width>0&&b.height>0?[Math.round(b.top-v),Math.round(b.bottom-v)]:null}\n"
    "W.lies=function(){var a=document.activeElement,f=feld(a),t=performance.now(),l=ev.filter(function(x){return t-x[0]<7000}),k=[].slice.call(document.querySelectorAll('.apc[data-zustand=offen]')).pop(),s=document.querySelector('.mail-m2-search'),o={ak:f?name(a):'',af:f?re(a):null,ev:l.map(function(x){return x[1]+' '+Math.round(x[0]-l[0][0])}).join(', '),ka:re(k),fe:re(document.querySelector('.chat-main > .chat-input-area .chat-input-container')||document.querySelector('.chat-input-area')),le:re(document.querySelector('.fl-leiste'))};\n"
    // Leiste unter dem Kopf: Unterkante des Kopfs und wie viele von drei Punkten der Leiste (oben, Mitte, unten) frei liegen
    "var kp=[].filter.call(document.querySelectorAll('.m2-kopf'),function(x){return re(x)&&!x.closest('[inert],[data-tab-ruht]')&&getComputedStyle(x).visibility!=='hidden'})[0],li=document.querySelector('.fl-leiste');o.ku=kp?re(kp)[1]:-1;if(o.le){var lb=li.getBoundingClientRect();o.lf=[lb.top+4,lb.top+lb.height/2,lb.bottom-4].filter(function(y){var m=document.elementFromPoint(lb.left+lb.width/2,y);return m&&li.contains(m)}).length}\n"
    "if(s){var c=getComputedStyle(s),n=s.querySelector('input'),b=s.getBoundingClientRect();o.su=[c.outlineStyle==='none'?0:Math.round(parseFloat(c.outlineWidth)*10)/10,parseFloat(c.borderTopLeftRadius)||0,Math.round(b.height),n?parseFloat(getComputedStyle(n).borderTopLeftRadius)||0:0,n&&document.activeElement===n?1:0]}return o}})()\n";

// Köpfe und «Nachrichten» am Handy (29.12.2026, -RundgangKopf, mit Fall -RundgangKopf:ohne-konto): Unterhaltungen, zwei Sitzungen und
// der Kalender ohne Konto sind erfunden, Schreiben wird zurückgehalten (ge). Misst die Mitte des Kopfs, seine Knöpfe und die Blasen
static NSString *const kKopf =
    @"(function(){if(window.__rgKopf)return;var F=window.__rgKopfFall||'',W=window.__rgKopf={ge:0};\n"
    "function j(o){return Promise.resolve(new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))}\n"
    "function ich(){try{var k={};document.cookie.split('; ').forEach(function(c){var i=c.indexOf('='),m=c.slice(0,i).match(/^sb-.+-auth-token(?:\\.(\\d+))?$/);if(m)k[+(m[1]||0)]=decodeURIComponent(c.slice(i+1))});var w=Object.keys(k).sort(function(a,b){return a-b}).map(function(n){return k[n]}).join('');if(w.indexOf('base64-')===0)w=new TextDecoder().decode(Uint8Array.from(atob(w.slice(7).replace(/-/g,'+').replace(/_/g,'/')),function(c){return c.charCodeAt(0)}));return JSON.parse(w).user.id}catch(z){W.x='Person nicht gefunden';return 'ich'}}\n"
    "var ICH=ich(),TAG=new Date(Date.now()-864e5).toISOString().slice(0,10);\n"
    "function person(i,n){return {user_id:i,email:(i===ICH?'lea.muster':i)+'@example.com',nickname:n,avatar_url:null,role:'member',last_read_at:null}}\n"
    "function kanal(i,n,a){return Object.assign({id:i,type:'dm',name:null,avatar_url:null,created_at:TAG+'T08:00:00Z',last_message_at:TAG+'T09:00:00Z',unread_count:0,members:[person(ICH,'Lea Muster'),person('p-'+i,n)],last_message:{content:'Passt, bis morgen. (erfunden)',sender_nickname:null,created_at:TAG+'T09:00:00Z'}},a||{})}\n"
    "var KANAELE=[kanal('rg-anna','Anna Beispiel'),kanal('rg-lang','Alexandra-Magdalena von Hohenstein-Beispielberg'),kanal('rg-gruppe','',{type:'group',name:'Baustelle Seeblick',members:[Object.assign(person(ICH,'Lea Muster'),{role:'owner'}),person('p-a','Anna Beispiel'),person('p-b','Ben Muster')]})];\n"
    "var S=['Die Pläne für das zweite Obergeschoss sind da, ich habe sie im Projekt abgelegt. (erfunden)','Danke. Ich gehe die offenen Punkte heute durch und melde mich am Nachmittag.','Die Fenster kommen laut Lieferant erst in drei Wochen.','Dann ziehen wir die Elektroarbeiten vor.'];\n"
    "function nachrichten(k){var l=[];for(var i=0;i<30;i++){var e=i%2===1,p=e?ICH:'p-a',n=e?'Lea Muster':'Anna Beispiel';l.push({id:'rg-n'+i,channel_id:k,sender_id:p,sender:{email:(e?'lea.muster':'p-a')+'@example.com',nickname:n,avatar_url:null},content:S[i%4],type:'text',metadata:{},edited_at:null,deleted_at:null,created_at:new Date(Date.parse(TAG+'T07:00:00Z')+i*6e4).toISOString()})}return l}\n"
    "var LEUTE=[['p-a','Anna Beispiel'],['p-b','Ben Muster'],['p-c','Carla Probe'],['p-d','David Test'],['p-e','Alexandra-Magdalena von Hohenstein-Beispielberg']].map(function(p){return {id:p[0],email:p[0]+'@example.com',nickname:p[1],avatar_url:null,source:p[0]==='p-e'?'contact':'org'}});\n"
    "var FUNDE=[['s-1','Tom Beispiel',null],['s-2','Eva Beispiel','pending']].map(function(p){return {id:p[0],email:p[0]+'@example.com',nickname:p[1],avatar_url:null,existing_contact_status:p[2]}});\n"
    "var PROFIL={user_id:'p-a',email:'anna.beispiel@example.com',nickname:'Anna Beispiel',avatar_url:null,profession:'Bauleiterin',about:'Ich leite die Baustellen in Luzern. (erfunden)',org_name:'Muster Bau AG',org_role:'admin'};\n"
    "function sitzung(i,t){return {id:i,titel:t,projekt:null,art:'protokoll',modus:'aufnahme',vorlage:{label:'Protokoll',artikel:'das',abschnitte:'Themen',beschluesse:'Beschlüsse'},datum:TAG+'T09:00:00+01:00',ort:null,anwesende:2,firma:null,status:'bereit',steno:null,verarbeitung:{gesichert:true,dauer:1560,teile:1,abhoeren:'ready',schreiben:'ready',woerterbuch:0,fehler:null,unterbrochen:false},rueckfragen:[],zusammenfassung:'Der Ausbau ist abgenommen. (erfunden)',abschnitte:[{titel:'Küche',text:'Die Fronten sitzen.'}],beschluesse:[],pendenzen:[],transkript:[],freigegebenAm:null,verteiltAn:[],verteiltAm:null,verteiler:{quelle:null,empfaenger:[]},pdfName:'abnahme.pdf'}}\n"
    "var KURZ='00000000-0000-4000-8000-0000000005a1',LANG='00000000-0000-4000-8000-0000000005a2',echt=window.fetch.bind(window);\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=q.pathname,m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();if(q.origin!==location.origin)return echt(e,i);\n"
    "if(p.indexOf('/api/messaging/')===0){if(m!=='GET'){W.ge++;return j({success:true})}if(p==='/api/messaging/channels')return j({channels:F==='rot'?KANAELE.map(function(k){return Object.assign({},k,{unread_count:3})}):KANAELE});if(p==='/api/messaging/messages')return j({messages:nachrichten(q.searchParams.get('channelId')||''),hasMore:false});if(/requests|anfragen/.test(p))return j({requests:[]});return echt(e,i)}\n"
    "if(p.indexOf('/api/contacts')===0){if(m!=='GET'){W.ge++;return j({success:true})}if(p==='/api/contacts/people')return j({people:LEUTE});if(p==='/api/contacts/search')return j({results:FUNDE});if(p==='/api/contacts')return j({contacts:[]});return j({})}\n"
    "if(p==='/api/profile/public')return j({profile:PROFIL});\n"
    "if(F==='rot'&&p==='/api/notifications'&&m==='GET')return j({notifications:[],unread_count:4,weiter:null});\n"
    "if(F==='ohne-konto'&&p==='/api/calendar/events'&&m==='GET')return j({connected:false,events:[]});\n"
    "if(p.indexOf(KURZ)>0||p.indexOf(LANG)>0){if(m!=='GET'){W.ge++;return j({success:true})}if(p==='/api/m2/steno/dokument/'+KURZ)return j(sitzung(KURZ,'Abnahme Küche'));if(p==='/api/m2/steno/dokument/'+LANG)return j(sitzung(LANG,'Abnahme Innenausbau Wohnung 3.2 mit Mieterschaft und Hauswartung'));return j({})}\n"
    "}catch(z){W.x=String(z).slice(0,60)}return echt(e,i)};\n"
    "function re(k){if(!k)return null;var b=k.getBoundingClientRect();return b.width>0&&b.height>0?[b.top,b.bottom,b.left,b.right].map(function(n){return Math.round(n*10)/10}):null}\n"
    // Ein ruhender Tab ([data-tab-ruht], m2/TabBuehne.tsx) liegt mit Massen im Baum, ist aber nicht zu sehen: sonst zählt der Kopf von Heute
    "function sicht(k){if(!k||!re(k)||k.closest('[inert],[data-tab-ruht]'))return false;var c=getComputedStyle(k);return c.visibility!=='hidden'&&+c.opacity>0.05}\n"
    "var klick=HTMLInputElement.prototype.click;HTMLInputElement.prototype.click=function(){if(this.type!=='file')return klick.call(this);var f=this,c=document.createElement('canvas'),x;c.width=900;c.height=1200;x=c.getContext('2d');x.fillStyle='#8fb7d8';x.fillRect(0,0,900,1200);x.fillStyle='#c9a06a';x.fillRect(150,520,600,680);x.fillStyle='#7a3b2e';x.beginPath();x.moveTo(90,520);x.lineTo(450,230);x.lineTo(810,520);x.fill();c.toBlob(function(b){var d=new DataTransfer();d.items.add(new File([b],'baustelle.jpg',{type:'image/jpeg'}));f.files=d.files;f.dispatchEvent(new Event('change',{bubbles:true}))},'image/jpeg',0.9)};\n"
    "function taste(b){return [(b.getAttribute('aria-label')||b.textContent||'').trim().slice(0,40),Math.round(b.offsetHeight*10)/10,parseFloat(getComputedStyle(b).fontSize)]}\n"
    "function zeilen(b){var g=document.createRange(),m=[];g.selectNodeContents(b);[].forEach.call(g.getClientRects(),function(q){var y=q.top+q.height/2;if(q.width>1&&q.height>6&&!m.some(function(v){return Math.abs(v-y)<8}))m.push(y)});return m.length}\n"
    "function fenster(){var d=[].filter.call(document.querySelectorAll('.ef-blatt'),sicht).pop();if(!d)return null;var t=d.querySelector('.m2-blatt__titel'),o={ti:t?t.textContent.trim().slice(0,40):'',l:re(d),t:[],fe:[],kl:[],br:[],s:[]},inn=d.querySelector('.m2-blatt__inhalt'),ir=inn&&inn.getBoundingClientRect(),fu=d.querySelector('.ef-fuss')||d.querySelector('.m2-blatt__fuss');o.fu=fu?re(fu):null;o.fk=fu?[].filter.call(fu.querySelectorAll('button'),sicht).map(taste):[];o.fr=fu?[].filter.call(fu.querySelectorAll('.ef-fuss-rechts > .dlg-knopf,.ef-fuss-rechts > .cta-primary'),sicht).map(function(b){return taste(b).concat([zeilen(b),Math.round(b.getBoundingClientRect().top)])}):[];\n"
    "var w=document.createTreeWalker(d,NodeFilter.SHOW_TEXT),s={},n;while((n=w.nextNode())){var e=n.parentElement,x=n.textContent.trim();if(!x||!e.getClientRects().length||e.closest('.person-avatar,.gruppen-bild,.upm-avatar,.sr-only,[inert],style,.m2-blatt__titel'))continue;s[x.slice(0,24)]=parseFloat(getComputedStyle(e).fontSize)}\n"
    "o.s=Object.keys(s).map(function(k){return [k,s[k]]}).sort(function(a,b){return a[1]-b[1]}).slice(0,3);\n"
    "[].forEach.call(d.querySelectorAll('input:not([hidden]):not([type=file]),textarea'),function(f){if(sicht(f))o.fe.push({n:f.getAttribute('aria-label')||'',l:re(f),p:parseFloat(getComputedStyle(f).fontSize),f:document.activeElement===f?1:0,w:f.value.slice(0,30)})});\n"
    "[].forEach.call(d.querySelectorAll('button:not(:disabled),a[href],[role=button],[role=tab],[role=checkbox]'),function(b){if(!sicht(b))return;var q=b.getBoundingClientRect(),kl=b.cloneNode(true);[].forEach.call(kl.querySelectorAll('.person-avatar,.gruppen-bild,[aria-hidden=true],svg'),function(v){v.remove()});var name=(b.getAttribute('aria-label')||kl.textContent||'').trim().slice(0,50);if(inn&&inn.contains(b)&&!(fu&&fu.contains(b))&&(q.top<ir.top||q.bottom>ir.bottom||(fu&&q.bottom>fu.getBoundingClientRect().top-12)))return;var mp=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2);if(mp&&mp!==b&&!b.contains(mp)&&!mp.contains(b))return;o.t.push({n:name,l:re(b),g:b.getAttribute('aria-checked')==='true'||b.getAttribute('aria-pressed')==='true'||b.getAttribute('aria-selected')==='true'?1:0});var x=q.left+q.width/2,y=q.top+q.height/2;if([[-21,0],[21,0],[0,-21],[0,21]].some(function(v){var px=x+v[0],py=y+v[1];if(px<0||py<0||px>=innerWidth||py>=innerHeight)return false;var z=document.elementFromPoint(px,py);return !z||!(b===z||b.contains(z))}))o.kl.push(name)});\n"
    "[].forEach.call(d.querySelectorAll('*'),function(e){if(e.closest('[inert],.sr-only,.gruppen-bild,svg'))return;var q=e.getBoundingClientRect();if(q.width&&getComputedStyle(e).visibility!=='hidden'&&(q.right>innerWidth+1||q.left<-1)&&o.br.length<4)o.br.push(String(e.className).slice(0,40))});return o}\n"
    "W.lies=function(){var r={ge:W.ge,x:W.x||'',iw:innerWidth,ih:innerHeight,ue:document.documentElement.scrollWidth-innerWidth},ks=[].filter.call(document.querySelectorAll('.m2-kopf'),sicht),k=ks[0];r.kz=ks.length;if(k){r.ko=re(k);var mi=['.m2-kopf__titelmenue','.sdk-kapsel','.gck-kapsel','.m2-kopf__titel'].map(function(s){return [].filter.call(k.querySelectorAll(s),sicht)[0]}).filter(Boolean)[0];if(mi){r.mi=re(mi);r.mt=(mi.textContent||'').trim().slice(0,70);r.mk=mi.className.toString().slice(0,60);var gn=mi.querySelector('.gck-name');r.gk=gn&&gn.scrollWidth>gn.clientWidth?1:0}r.kn=[].filter.call(k.querySelectorAll('button,a'),function(b){return sicht(b)&&b!==mi&&!(mi&&mi.contains(b))}).map(function(b){return {n:(b.getAttribute('aria-label')||b.textContent||'').trim().slice(0,40),l:re(b),w:b.dataset.nativ==='1'?1:0}}).slice(0,8)}\n"
    "var g=[].filter.call(document.querySelectorAll('.m2-grosstitel h1,h1'),sicht)[0];r.gt=g?{t:g.textContent.trim().slice(0,40),l:re(g)}:null;\n"
    "r.li=[].map.call(document.querySelectorAll('.dm-channel-item'),function(d){return {n:((d.querySelector('.dm-channel-name-text')||d).textContent||'').trim().slice(0,60),l:re(d)}}).filter(function(d){return d.l});\n"
    "var ms=[].slice.call(document.querySelectorAll('.dm-messages .dm-message'));if(ms.length){r.nz=ms.length;var b=ms.map(function(x){var c=x.querySelector('.dm-message-content'),q=c&&re(c),s=c&&getComputedStyle(c);return q?[x.classList.contains('own')?1:0,q[2],Math.round((innerWidth-q[3])*10)/10,parseFloat(s.fontSize)]:null}).filter(Boolean);var fa=function(e,n){return b.filter(function(x){return x[0]===e}).map(function(x){return x[n]}).filter(function(v,i,a){return a.indexOf(v)===i}).slice(0,6)};r.er=fa(1,2);r.al=fa(0,1);r.sc=fa(1,3).concat(fa(0,3)).filter(function(v,i,a){return a.indexOf(v)===i});r.la=re(ms[ms.length-1]);var v=document.querySelector('.dm-messages');r.rest=Math.round(v.scrollHeight-v.clientHeight-v.scrollTop)}\n"
    "r.fe=re(document.querySelector('.dm-input-container'));var nu=document.querySelector('.chat-scroll-bottom-btn');if(sicht(nu)){var c=getComputedStyle(nu);r.nu=re(nu);r.ng=(c.backdropFilter||c.webkitBackdropFilter||'').slice(0,60);r.nr=c.borderRadius}\n"
    "if(F==='rot'){var pr=document.createElement('i');pr.style.cssText='position:absolute;visibility:hidden;background:var(--abzeichen-bg)';document.body.appendChild(pr);r.rs=getComputedStyle(pr).backgroundColor;pr.remove();\n"
    "r.rz=[].filter.call(document.querySelectorAll('.m2-glocke__zahl,.m2-leiste__badge,.m-tabbar__badge,.m2-botring__zahl,.m2-mehr__zahl,.dm-unread-badge'),sicht).map(function(z){return [z.className.toString().split(' ')[0],z.textContent.trim(),getComputedStyle(z).backgroundColor]}).slice(0,8)}\n"
    "r.fn=fenster();var dl=[].filter.call(document.querySelectorAll('[role=dialog]'),sicht).pop(),hk=dl&&[].filter.call(dl.querySelectorAll('button'),function(b){return sicht(b)&&/^Hinzufügen$/.test((b.textContent||'').trim())})[0];r.hk=hk?taste(hk):null;return r}})()\n";

// «Firma und Team» am Handy (30.12.2026, -RundgangFirma): Firma, Personen, Einladungen und Kontakte sind erfunden, nur die eigene Kennung
// bleibt; jedes Schreiben an Firma, Kontakte, Profil und Abo ist gesperrt und zählt (ge)
static NSString *const kFirma =
    @"(function(){if(window.__rgFirma)return;var W=window.__rgFirma={ge:0,or:0};var echt=window.fetch.bind(window);\n"
    "function j(o,s){return new Promise(function(f){setTimeout(function(){f(new Response(JSON.stringify(o),{status:s||200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))},150)})}\n"
    "var LEUTE=[['Lea Muster','lea.muster','LM'],['Anna Beispiel','anna.beispiel','AB'],['Alexandra-Magdalena von Hohenstein-Beispielberg','alexandra-magdalena.von-hohenstein-beispielberg','AH'],['Ben Muster','ben.muster','BM'],['Carla Probe','carla.probe','CP'],['David Test','david.test','DT'],['Eva Vorlage','eva.vorlage','EV'],['Franco Probe','franco.probe','FP'],['Greta Muster','greta.muster','GM'],['Hans Beispiel','hans.beispiel','HB'],['Ines Test','ines.test','IT']];\n"
    "function person(p,n,id){return {user_id:id||('00000000-0000-4000-8000-0000000fa'+('00'+n).slice(-3)),email:p[1]+'@example.com',nickname:p[0],initialen:p[2],avatar_url:null,role:n===0?'admin':'member',stufe:n%3===1?'pro':'standard',hr:n===4}}\n"
    "function firma(o){var da=o&&o.members||[],l=LEUTE.map(function(p,n){return person(p,n,da[n]&&da[n].user_id)});W.or++;\n"
    "return {id:o&&o.id||'00000000-0000-4000-8000-0000000fa999',name:'Muster Bau AG',members:l,verwalter:true,stufen:null,proAufpreis:null,kostenSatz:null,hrSchalter:true,einladungen:[{id:'rg-e1',email:'neu.probe@example.com',status:'offen',expires_at:new Date(Date.now()+5.5*864e5).toISOString(),stufe:'standard'},{id:'rg-e2',email:'alt.probe@example.com',status:'abgelaufen',expires_at:new Date(Date.now()-864e5).toISOString(),stufe:'standard'}]}}\n"
    "function kontakt(id,name,mail,st){var t=new Date().toISOString();return {id:id,requester_id:'rg',recipient_id:'rg2',status:st,direction:'outgoing',created_at:t,updated_at:t,other_user:{id:'rg-u-'+id,email:mail,nickname:name,initialen:name.split(' ').map(function(w){return w[0]}).join(''),avatar_url:null,gleiche_firma:false}}}\n"
    "window.fetch=function(e,i){try{var q=typeof e==='string'||e instanceof URL?null:e,x=new URL(q?q.url:e,location.href),m=((i&&i.method)||(q&&q.method)||'GET').toUpperCase(),p=x.pathname;\n"
    "if(x.origin===location.origin&&/^\\/api\\/(organization|contacts|profile|billing|access|invit)/.test(p)){\n"
    "if(m!=='GET'){if(p.indexOf('/api/profile'))W.ge++;return j({error:'Im Rundgang gesperrt.'},400)}\n"
    "if(p==='/api/organization')return echt(e,i).then(function(r){return r.ok?r.json().then(function(o){o.organization=firma(o.organization);return j(o)}):r});\n"
    "if(p==='/api/contacts')return j({contacts:[kontakt('rg-k1','Tom Beispiel','tom.beispiel@example.org','accepted'),kontakt('rg-k2','Uta Probe','uta.probe@example.org','pending')]});\n"
    "if(p==='/api/profile/public')return j({profile:{id:x.searchParams.get('userId'),nickname:'Anna Beispiel',email:'anna.beispiel@example.com',avatar_url:null,initialen:'AB',profession:'Bauleiterin',about:'Ich leite die Baustellen in Luzern. (erfunden)',org_name:'Muster Bau AG'}})}\n"
    "}catch(z){}return echt(e,i)};\n"
    "function re(e){if(!e)return null;var b=e.getBoundingClientRect();return b.width>0&&b.height>0?[b.top,b.bottom,b.left,b.right].map(Math.round):null}\n"
    "W.lies=function(){var r={ge:W.ge,or:W.or},f=[].filter.call(document.querySelectorAll('.m2-blatt__flaeche'),function(k){return k.getBoundingClientRect().height>40}).pop();r.bl=f?1:0;if(!f)return r;\n"
    "var t=f.querySelector('.fs-kopf__name')||f.querySelector('.fs h1,.fs h2')||f.querySelector('.m2-blatt__titel');r.ti=t?t.textContent.trim().slice(0,60):'';r.pn=f.querySelector('.fs-kopf__name')?1:0;\n"
    "var g=[f].concat([].slice.call(f.querySelectorAll('*'))).filter(function(k){return k.scrollHeight>k.clientHeight+4&&/(auto|scroll)/.test(getComputedStyle(k).overflowY)})[0];r.st=g?Math.round(g.scrollTop):-1;r.sm=g?g.scrollHeight-g.clientHeight:0;\n"
    "r.zl=LEUTE.filter(function(p,n){return n>0&&f.textContent.indexOf(p[0])>=0}).length;\n"
    "var ue=0,na=[];f.querySelectorAll('button,p,h1,h2,li,span').forEach(function(k){if(k.closest('.sr-only,.m2-nur-sr'))return;var b=k.getBoundingClientRect();if(b.width>2&&b.height>2&&(b.right>innerWidth+1||b.left<-1)){ue++;if(na.length<3)na.push(k.textContent.trim().slice(0,24))}});r.ue=ue;r.un=na.join(', ');return r}})()";

// Rollen mit Schwung (30.12.2026, -RundgangRoll): misst den Roller unter dem Finger (Strecke, Schwung nach dem Loslassen, grösste Lücke zwischen
// zwei Bewegungen, Beginn und Ende) und ob die weiche Kante oben da ist. Die Zusammenfassung einer Mail ist ein langer erfundener Text, kein Modell
static NSString *const kRoll =
    @"(function(){if(window.__rgRoll)return;var W=window.__rgRoll={},a={fi:0,lu:0,n:0};\n"
    "function fl(e){var b=e.getBoundingClientRect();return b.width*b.height}\n"
    "addEventListener('touchstart',function(){a={fi:1,lu:0,n:0}},{capture:true,passive:true});\n"
    "['touchend','touchcancel'].forEach(function(n){addEventListener(n,function(){a.fi=0;if(a.e)a.su=a.sl},{capture:true,passive:true})});\n"
    "document.addEventListener('scroll',function(v){var e=v.target===document?document.scrollingElement:v.target;if(!e||!(e.scrollHeight>e.clientHeight+4))return;\n"
    "if(a.e!==e){if(a.e&&fl(e)<fl(a.e))return;a.e=e;a.s0=e.scrollTop;a.su=null;a.tl=0;a.t1=Date.now();a.n=0;a.lu=0}\n"
    "var t=Date.now(),s=e.scrollTop;if(a.tl&&!a.fi&&Math.abs(s-a.sl)>2&&t-a.tl>a.lu)a.lu=t-a.tl;a.sl=s;a.tl=t;a.t2=t;a.n++},{capture:true,passive:true});\n"
    // Kommt der Finger in der Seite an, worauf, und hält sie ihn auf? Dazu, was hinter der Tastatur liegt (q4)
    "var fg={tn:0,mn:0,dp:0,tg:''};addEventListener('touchstart',function(v){fg={tn:fg.tn+1,mn:0,dp:0,tg:name(v.target)}},{capture:true,passive:true});addEventListener('touchmove',function(v){fg.mn++;if(v.defaultPrevented)fg.dp++},{passive:true});\n"
    "function hinter(){var k=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb-offset-global'))||0;if(k<60)return[];return [].filter.call(document.querySelectorAll('main a,main button,main p,main label,main input'),function(e){var b=e.getBoundingClientRect();return b.height>0&&b.width>0&&b.bottom>innerHeight-k+1}).map(function(e){return e.textContent.trim().slice(0,40)}).filter(Boolean).slice(0,8)}\n"
    "function unter(){var y=innerHeight*0.55,vv=window.visualViewport;if(vv&&vv.height<innerHeight*0.8)y=vv.offsetTop+vv.height*0.5;var l=document.elementsFromPoint(innerWidth/2,y),g=null;\n"
    "l.slice(0,1).forEach(function(e){for(;e;e=e.parentElement)if(e.scrollHeight>e.clientHeight+4&&/(auto|scroll)/.test(getComputedStyle(e).overflowY)&&(!g||e.scrollHeight-e.clientHeight>g.scrollHeight-g.clientHeight))g=e});return g}\n"
    "function name(e){return e?(e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(typeof e.className==='string'&&e.className?'.'+e.className.trim().split(/\\s+/).slice(0,2).join('.'):'')).slice(0,70):''}\n"
    "W.lies=function(){var r={},g=unter(),e=a.e&&a.e.isConnected?a.e:null;r.cs=g?Math.round(g.scrollTop):-1;r.cm=g?g.scrollHeight-g.clientHeight:0;r.ck=name(g);var c=g&&getComputedStyle(g).webkitOverflowScrolling;r.ios=c||'';\n"
    // Anmeldung: wo der Inhalt steht (y1 bis y2 auf dem Bildschirm) und was die Seite nach der Tastatur noch behält
    "var u=document.querySelector('.auth-container');if(u){var vv=window.visualViewport,vo=vv?vv.offsetTop:0,y1=1e9,y2=-1e9,d=document.documentElement;[].forEach.call(u.querySelectorAll('h1,h2,p,a,button,input,label,img,svg'),function(e){var b=e.getBoundingClientRect();if(b.width>4&&b.height>4){y1=Math.min(y1,b.top-vo);y2=Math.max(y2,b.bottom-vo)}});\n"
    "r.au={st:Math.round(u.scrollTop),sm:u.scrollHeight-u.clientHeight,ch:u.clientHeight,y1:Math.round(y1),y2:Math.round(y2),ih:innerHeight,wy:Math.round(scrollY),vo:Math.round(vo),kb:d.getAttribute('data-kb-open')||'nein',pb:Math.round(parseFloat(getComputedStyle(u).paddingBottom)||0),ob:getComputedStyle(d).getPropertyValue('--vv-obstruction-bottom').trim()||'leer'}}\n"
    "if(r.au){var z=function(x){return Math.round(x*10)/10},v=function(n){return getComputedStyle(d).getPropertyValue(n).trim()||'leer'},m=u.querySelector('input[type=email],#email,input[name=email]');r.au.zl='scrollTop '+z(u.scrollTop)+', scrollHeight '+u.scrollHeight+', clientHeight '+u.clientHeight+', style.paddingBottom '+(u.style.paddingBottom||'leer')+' (berechnet '+getComputedStyle(u).paddingBottom+'), Feld email top '+(m?z(m.getBoundingClientRect().top):'fehlt')+', scrollY '+z(scrollY)+', visualViewport offsetTop '+(vv?z(vv.offsetTop):'fehlt')+' height '+(vv?z(vv.height):'fehlt')+', data-kb-open '+(d.getAttribute('data-kb-open')||'fehlt')+', --kb-offset-global '+v('--kb-offset-global')+', --vv-obstruction-bottom '+v('--vv-obstruction-bottom')+', iOS-Roller: '+(window.__rgRollNativ||'fehlt')}\n"
    "r.fg=fg;r.hi=hinter();r.n=a.n;r.lu=a.lu;r.fi=a.fi;if(e){r.kl=name(e);r.st=Math.round(e.scrollTop);r.sm=e.scrollHeight-e.clientHeight;r.px=Math.round(e.scrollTop-a.s0);r.sw=Math.round(e.scrollTop-(a.su==null?a.s0:a.su));r.t1=a.t1;r.t2=a.t2}\n"
    "r.ra=[].some.call(document.querySelectorAll('.seiten-rand--oben'),function(k){var b=k.getBoundingClientRect(),c=getComputedStyle(k);return b.height>0&&c.display!=='none'&&c.visibility!=='hidden'})?1:0;r.rd=document.querySelector('.seiten-rand--oben')?1:0;return r};\n"
    "var echt=window.fetch.bind(window),satz=' Laura leitet den Vorschlag von Tobias für den Messestand weiter und möchte bis morgen um 9 Uhr wissen, welche Fläche wir nehmen (erfunden).',text='';for(var n=1;n<=16;n++)text+=(n>1?'\\n\\n':'')+'Punkt '+n+'.'+satz;\n"
    "window.fetch=function(x,i){try{var u=new URL(typeof x==='string'||x instanceof URL?x:x.url,location.href);if(u.origin===location.origin&&u.pathname==='/api/mail/ai/summary')return new Promise(function(f){setTimeout(function(){f(new Response(JSON.stringify({summary:{inhalt:text,aktion:null,kategorie:'info'}}),{status:200,headers:{'Content-Type':'application/json'}}))},200)})}catch(z){}return echt(x,i)}})()";

// Unschärfe oben und unten im Chat (30.12.2026, -RundgangWhats): der Faden ist lang und erfunden, immer derselbe. «stelle» hält so an, dass eine
// Zeile halb unter dem Kopf (Mitte bei 106 pt) und eine halb unter dem Eingabefeld (743 pt) steht: feste Masse, damit vorher und nachher dieselbe
// Zeile dort steht. «an» und «aus» messen die Bildzeiten beim Rollen in der Seite; daneben misst die App selbst (bildTakt)
static NSString *const kWhats =
    @"(function(){if(window.__rgWhats)return;var W=window.__rgWhats={nr:0},OBEN=106,UNTEN=743,MARKE='Umzug im Einzelnen (erfunden)';\n"
    "var T=[['Termin und Ablauf','Der Umzug passt am besten auf das letzte Wochenende im Februar, weil dann keine Messe ansteht und die meisten am Freitag nur bis Mittag arbeiten. Am Freitag packen alle ihren eigenen Platz, am Samstag fährt die Spedition, und am Sonntag stehen die Rechner schon an ihrem neuen Ort. Am Montag um neun Uhr beginnt der Betrieb wie gewohnt.',['Freitag bis 16 Uhr: Kisten packen und anschreiben','Samstag ab 7 Uhr: Transport in zwei Fahrten','Sonntag: Netzwerk prüfen und Drucker anschliessen']],\n"
    "['Räume und Plätze','Im zweiten Stock liegen vier Büros und ein grosses Sitzungszimmer. Das Team der Gestaltung braucht Licht von Norden und sitzt darum am besten hinten, der Empfang bleibt vorne beim Lift. Wer oft telefoniert, bekommt einen Platz an der Wand, damit die anderen ruhig arbeiten können.',['Büro eins: Empfang und Buchhaltung','Büro zwei: Projektleitung mit drei Plätzen','Büro drei und vier: Gestaltung und Montage']],\n"
    "['Kosten','Die Spedition verlangt einen festen Preis für beide Fahrten und rechnet nur zusätzliche Stunden einzeln ab. Dazu kommen neue Regale, zwei Lampen und die Reinigung der alten Räume. Mit einer Reserve von zehn Prozent bleibt der Betrag unter der Grenze, die ihr im Herbst beschlossen habt.',['Transport und Helfer: der grösste Teil','Regale und Lampen: einmalig','Reinigung der alten Räume: nach der Übergabe']],\n"
    "['Technik','Der neue Anschluss ist bestellt und wird zwei Wochen vor dem Umzug geschaltet. So bleibt genug Zeit, um das Netz in Ruhe zu prüfen, bevor jemand darauf angewiesen ist. Die Telefone laufen über denselben Anschluss, ihre Nummern bleiben gleich, und niemand muss etwas neu einrichten.',['Anschluss: geschaltet ab Mitte Februar','Telefone: gleiche Nummern, neue Geräte','Drucker: einer je Stockwerk genügt']],\n"
    "['Was die Kunden wissen müssen','Die Kunden erfahren die neue Adresse vier Wochen vorher in einem kurzen Schreiben und ein zweites Mal in der Woche des Umzugs. Auf der Webseite, in den Offerten und auf den Rechnungen wechselt die Adresse am selben Tag. Die Post leitet Briefe danach ein ganzes Jahr lang nach.',['Schreiben an alle Kunden: Ende Januar','Webseite und Vorlagen: am Tag des Umzugs','Nachsendung der Post: zwölf Monate']],\n"
    "['Was noch offen ist','Offen sind die Schlüssel für das Lager, der Vertrag für die Parkplätze und die Frage, wer am Samstag die Spedition empfängt. Diese drei Punkte sollten bis zur nächsten Sitzung geklärt sein. Alles andere kann warten, bis die Regale stehen und jeder seinen Platz gefunden hat.',['Schlüssel: beim Verwalter anfragen','Parkplätze: zwei genügen für den Anfang','Empfang am Samstag: jemand aus der Montage']]];\n"
    "function text(l){return l.map(function(n){var t=T[n];return '**'+t[0]+'**\\n\\n'+t[1]+'\\n\\n'+t[2].map(function(z){return '- '+z}).join('\\n')}).join('\\n\\n')}\n"
    "function tabelle(){var o='| Kiste | Inhalt | Raum | Wer |\\n|---|---|---|---|',i=['Ordner','Bildschirme','Lampen','Werkzeug','Muster','Bücher'],w=['Empfang','Gestaltung','Montage'],p=['Anna','Ben','Carla','David'];for(var n=1;n<=20;n++)o+='\\n| '+n+' | '+i[n%6]+' | '+w[n%3]+' | '+p[n%4]+' |';return o}\n"
    "function faden(){var tag=new Date(Date.now()-864e5).toISOString().slice(0,10);return [['user','Wie bereiten wir den Umzug ins neue Büro vor?'],['assistant','Hier ist ein Überblick für den Anfang.\\n\\n'+text([0,2,4])],['user','Schreib mir bitte alles im Einzelnen auf.'],['assistant',MARKE+'\\n\\n'+(window.__rgWhatsFoto?text([0,1])+'\\n\\n'+[1,2,3,4,5].map(function(n){return '![Helle Fläche '+n+' (erfunden)](/rundgang-hell-'+n+'.jpg)'}).join('\\n\\n')+'\\n\\n':'')+(window.__rgWhatsTab?text([0,1])+'\\n\\n'+tabelle()+'\\n\\n':'')+text([0,1,2,3,4,5])+'\\n\\n'+text([3,1])],['user','Und was machen wir danach?'],['assistant','Nach dem Umzug bleiben ein paar Dinge zu tun.\\n\\n'+text([5,2,3,1,0,4])]].map(function(z,n){return {id:'00000000-0000-4000-8000-0000000b0b0'+n,role:z[0],content:z[1],created_at:tag+'T08:0'+n+':00.000Z'}})}\n"
    "var echt=window.fetch.bind(window);\n"
    "window.fetch=function(x,i){try{var u=new URL(typeof x==='string'||x instanceof URL?x:x.url,location.href),m=((i&&i.method)||(x&&x.method)||'GET').toUpperCase();if(u.origin===location.origin&&m==='GET'&&/^\\/api\\/conversations\\/[^\\/]+\\/messages$/.test(u.pathname))return Promise.resolve(new Response(JSON.stringify({messages:u.searchParams.get('before')?[]:faden(),hasMore:false,vor:null}),{status:200,headers:{'Content-Type':'application/json'}}))}catch(z){}return echt(x,i)};\n"
    "function roller(){return document.querySelector('.chat-main > .chat-messages')||document.querySelector('.chat-messages')}\n"
    "function antwort(m){return [].filter.call(m.querySelectorAll('.chat-message.bot'),function(e){return e.textContent.indexOf(MARKE)>=0})[0]}\n"
    "function zeilen(e,wo){var l=[],w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),n;while((n=w.nextNode())){var p=n.parentElement;if(!p||!p.closest(wo||'p,li')||p.closest('button,.sr-only'))continue;var re=/\\S+/g,k;while((k=re.exec(n.data))){var r=document.createRange();r.setStart(n,k.index);r.setEnd(n,k.index+k[0].length);var b=r.getBoundingClientRect();if(b.height<8)continue;var y=(b.top+b.bottom)/2,a=l[l.length-1];if(a&&Math.abs(a.y-y)<5){a.r=b.right;a.t+=' '+k[0]}else l.push({y:y,l:b.left,r:b.right,t:k[0]})}}return l}\n"
    "function paar(e,art){var tab=art==='tab',t=tab&&e.querySelector('table');if(tab&&!t)return null;var z=zeilen(t||e,tab?'td,th':''),b=(t||e).getBoundingClientRect(),g=null,min=tab?0:200;z.forEach(function(o){var h=(o.y-b.top)/b.height;if(h<(tab?0.02:0.12)||h>0.6||o.r-o.l<min)return;z.forEach(function(u){if(u.r-u.l<min)return;var f=Math.abs(u.y-o.y-(UNTEN-OBEN));if(!g||f<g.f-0.2)g={f:f,o:o,u:u}})});return g}\n"
    "function hell(){if(W.bild)return W.bild;var c=document.createElement('canvas'),x,n;c.width=900;c.height=1200;x=c.getContext('2d');var g=x.createLinearGradient(0,0,900,1200);g.addColorStop(0,'#fffdf6');g.addColorStop(0.5,'#f3ead9');g.addColorStop(1,'#ffffff');x.fillStyle=g;x.fillRect(0,0,900,1200);for(n=0;n<12;n++){x.fillStyle=n%2?'rgba(214,196,164,.45)':'rgba(255,255,255,.7)';x.fillRect(0,n*100,900,92);x.strokeStyle='rgba(150,128,96,.5)';x.lineWidth=3;x.beginPath();x.moveTo(0,n*100+96);x.lineTo(900,n*100+96);x.stroke()}for(n=0;n<260;n++){x.strokeStyle='rgba(160,140,110,'+(0.08+(n*7%10)/60)+')';x.lineWidth=1+n%3;x.beginPath();x.moveTo(n*173%900,n*97%1200);x.lineTo(n*173%900+60+n%90,n*97%1200+(n%5)-2);x.stroke()}for(n=0;n<5;n++){x.fillStyle='rgba(255,255,255,.55)';x.beginPath();x.moveTo(n*220-80,0);x.lineTo(n*220+40,0);x.lineTo(n*220+340,1200);x.lineTo(n*220+190,1200);x.fill()}return W.bild=c.toDataURL('image/jpeg',0.9)}\n"
    "if(window.__rgWhatsFoto){var setze=Element.prototype.setAttribute;Element.prototype.setAttribute=function(n,v){if(this.tagName==='IMG'&&String(n).toLowerCase()==='src'&&String(v).indexOf('/rundgang-hell-')>=0)v=hell();return setze.call(this,n,v)};var dq=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');Object.defineProperty(HTMLImageElement.prototype,'src',{configurable:true,enumerable:true,get:dq.get,set:function(v){dq.set.call(this,String(v).indexOf('/rundgang-hell-')>=0?hell():v)}})}\n"
    "function fotos(m){return [].map.call(m.querySelectorAll('img.markdown-image'),function(i){return i.getBoundingClientRect()}).filter(function(b){return b.height>80})}\n"
    "function fotoStelle(){var n=0;(function s(){var m=roller(),f=m?fotos(m):[],g=null,d;n++;if(!f.length){if(n>12){W.ok=-3;return}if(m)m.scrollTop+=(n<7?-1:1)*m.clientHeight*0.5;setTimeout(s,500);return}\n"
    "function deckt(a,b,d){return Math.max.apply(null,[0].concat(f.map(function(q){return Math.min(q.bottom-d,b)-Math.max(q.top-d,a)})))/(b-a)}\n"
    "for(d=-2400;d<=2400;d+=10){var p=[deckt(50,130,d),deckt(735,874,d)],w=p[0]+p[1];if(!g||w>g.w+0.005||(w>g.w-0.005&&Math.abs(d)<Math.abs(g.d)))g={w:w,d:d,p:p}}\n"
    "if(Math.abs(g.d)>5&&n<11){m.scrollTop+=g.d;setTimeout(s,600);return}\n"
    "W.o=['Foto hinter der Pille '+Math.round(g.p[0]*100)+' %',0];W.u=['Foto hinter dem Feld '+Math.round(g.p[1]*100)+' %',0];W.s=Math.round(m.scrollTop);W.ok=g.w>1.8?1:-4})()}\n"
    "W.stelle=function(art){W.ok=0;if(art==='foto'){fotoStelle();return}W.zug=0;var n=0;UNTEN=743;if(art==='tast'){var fe=document.querySelector('.chat-input-container'),vo=window.visualViewport?visualViewport.offsetTop:0;if(fe)UNTEN=Math.round(fe.getBoundingClientRect().top-vo)}\n"
    "if(art==='ende'||art==='anfang'){(function rand(){var m=roller();if(m)m.scrollTop=art==='ende'?m.scrollHeight:0;if(++n<8)setTimeout(rand,300);else{W.s=m?Math.round(m.scrollTop):-1;W.o=W.u=null;W.ok=m?1:-1}})();return}\n"
    "(function schritt(){var m=roller(),e=m&&antwort(m);n++;if(n>25){W.ok=-1;return}if(!m){setTimeout(schritt,300);return}\n"
    "if(!e){m.scrollTop=Math.max(0,m.scrollTop-m.clientHeight*0.7);setTimeout(schritt,300);return}\n"
    "var g=paar(e,art);if(!g){W.ok=-2;return}var d=g.o.y-OBEN+(g.u.y-g.o.y-(UNTEN-OBEN))/2;if(Math.abs(d)>0.6&&W.zug<12){W.zug++;m.scrollTop=m.scrollTop+d;setTimeout(schritt,400);return}\n"
    "W.o=[g.o.t.slice(0,60),Math.round(g.o.y*10)/10];W.u=[g.u.t.slice(0,60),Math.round(g.u.y*10)/10];W.s=Math.round(m.scrollTop);W.ok=1})()};\n"
    "function werte(z,s){var a=[],b=[],i,k=0;for(i=1;i<z.length;i++){var d=z[i]-z[i-1];b.push(d);while(k<s.length&&s[k]<z[i-1]-100)k++;if(k<s.length&&s[k]<=z[i]+100)a.push(d)}var r=s.length>4?a:b;if(!r.length)return null;var q=r.slice().sort(function(x,y){return x-y}),su=r.reduce(function(x,y){return x+y},0);function e(x){return Math.round(x*10)/10}\n"
    "return {n:r.length,mi:e(su/r.length),p:e(q[Math.ceil(q.length*0.95)-1]),mx:e(q[q.length-1]),v:r.filter(function(x){return x>25}).length,ro:s.length>4?1:0}}\n"
    "var lauf=0,z=[],s=[];document.addEventListener('scroll',function(){if(lauf)s.push(performance.now())},{capture:true,passive:true});\n"
    "W.an=function(){z=[];s=[];lauf++;var l=lauf;W.an1=1;(function b(t){if(l!==lauf||!W.an1)return;z.push(t);requestAnimationFrame(b)})(performance.now())};\n"
    "W.aus=function(nativ){W.an1=0;lauf++;var w=werte(z.slice(1),s);W.js=w;W.na=nativ;W.nr++;lauf=0};\n"
    "W.lies=function(){var m=roller(),r={nr:W.nr,tz:Date.now(),zg:W.zug||0,ok:W.ok==null?9:W.ok,o:W.o,u:W.u,js:W.js,na:W.na};if(m){r.da=m.querySelector('.chat-message')?1:0;r.s=Math.round(m.scrollTop);r.m=m.scrollHeight-m.clientHeight}\n"
    "var k=document.querySelector('.gck-kapsel'),f=document.querySelector('.chat-input-container');if(k)r.k=Math.round(k.getBoundingClientRect().bottom*10)/10;if(f)r.f=Math.round(f.getBoundingClientRect().top*10)/10;return r}})()";

// Langer Druck auf eine Antwort (31.12.2026, -RundgangDruck, mit dem erfundenen Faden von -RundgangWhats): misst je Berührung, ob und wann ein
// Blatt aufgeht, was iOS markiert, wie weit der Verlauf rollt und welche Haptik die Seite ruft; auf «Text auswählen» die Oberkante des Blatts.
// Ein grauer Punkt zeigt im Film den Finger. Solange einer liegt, liest die Sonde sonst nichts, damit der Film flüssig bleibt
static NSString *const kDruck =
    @"(function(){if(window.__rgDruck)return;var W=window.__rgDruck={ruhe:0,nr:0,hap:[],kop:'',g:null},bisT=0,punkt=null,takt=0;\n"
    "function blatt(){var l=document.querySelectorAll('.m2-blatt__flaeche,.bk-blatt'),k=l.length?l[l.length-1]:null;return k&&k.getBoundingClientRect().height>60?k:null}\n"
    "function titel(b){var h=b&&b.querySelector('.m2-blatt__titel,h2');return h?h.textContent.trim():''}\n"
    "function roller(){return document.querySelector('.chat-main > .chat-messages')||document.querySelector('.chat-messages')}\n"
    "function jetzt(){return Math.round(performance.now()-W.g.t0)}\n"
    "function finger(x,y){if(!punkt){punkt=document.createElement('div');punkt.style.cssText='position:fixed;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(120,120,128,.45);box-shadow:0 0 0 1.5px rgba(255,255,255,.7);z-index:2147483600;pointer-events:none';document.documentElement.appendChild(punkt)}\n"
    "punkt.style.display=x===null?'none':'block';if(x!==null)punkt.style.transform='translate('+x+'px,'+y+'px)'}\n"
    "// Aufrufe der Haptik mit Stärke; die Sonde zählt sie auch, aber ohne Stärke\n"
    "(function haken(){var H=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.Haptics;if(!H||typeof H.impact!=='function'){setTimeout(haken,300);return}\n"
    "if(H.__rgDruck)return;H.__rgDruck=1;['impact','notification','selectionStart','selectionChanged','vibrate'].forEach(function(n){var o=H[n];if(typeof o!=='function')return;H[n]=function(a){W.hap.push([Math.round(performance.now()),n+(a&&(a.style||a.type)?' '+(a.style||a.type):'')]);if(W.hap.length>60)W.hap.shift();return o.apply(this,arguments)}});W.hh=1})();\n"
    "function bild(){takt=0;var g=W.g;if(!g)return;var b=blatt(),m=roller();\n"
    "if(b){var y=b.getBoundingClientRect().top;if(!g.auf&&!g.war)g.auf=jetzt();if(g.b0==null)g.b0=y;g.bmin=Math.min(g.bmin==null?y:g.bmin,y);g.bmax=Math.max(g.bmax==null?y:g.bmax,y)}else if(g.war&&!g.zu)g.zu=jetzt();\n"
    "if(m){g.smin=Math.min(g.smin==null?m.scrollTop:g.smin,m.scrollTop);g.smax=Math.max(g.smax==null?m.scrollTop:g.smax,m.scrollTop)}\n"
    "var t=performance.now();if(g.vor){g.n++;if(t-g.vor>g.lu)g.lu=Math.round(t-g.vor)}g.vor=t;if(t<bisT)takt=requestAnimationFrame(bild);else W.ruhe=0}\n"
    "function laufe(ms){bisT=Math.max(bisT,performance.now()+ms);W.ruhe=1;if(!takt)takt=requestAnimationFrame(bild)}\n"
    "document.addEventListener('touchstart',function(e){var t=e.touches[0];W.nr++;W.g={t0:performance.now(),war:blatt()?1:0,n:0,lu:0,sel:0,weg:0,x:t.clientX,y:t.clientY};finger(t.clientX,t.clientY);laufe(20000)},{capture:true,passive:true});\n"
    "document.addEventListener('touchmove',function(e){var t=e.touches[0],g=W.g;finger(t.clientX,t.clientY);if(g)g.weg=Math.max(g.weg,Math.round(Math.hypot(t.clientX-g.x,t.clientY-g.y)))},{capture:true,passive:true});\n"
    "['touchend','touchcancel'].forEach(function(n){document.addEventListener(n,function(){if(W.g&&!W.g.ende)W.g.ende=jetzt();finger(null);bisT=performance.now()+1500;laufe(1500)},{capture:true,passive:true})});\n"
    "function wahl(){var s=window.getSelection();return s&&s.rangeCount&&!s.isCollapsed?s:null}\n"
    "document.addEventListener('selectionchange',function(){var s=wahl(),n=s?s.toString().length:0;if(W.g&&n>W.g.sel){W.g.sel=n;W.g.st=s.toString().slice(0,40)}});\n"
    "document.addEventListener('copy',function(){var s=wahl();W.kop=s?s.toString():''},true);\n"
    "// Ein freies Wort im Fliesstext: seine Mitte liegt sichtbar zwischen oben und unten und wird von nichts verdeckt\n"
    "function wort(e,oben,unten){var ps=e.querySelectorAll('p,li');for(var i=0;i<ps.length;i++){var b=ps[i].getBoundingClientRect();if(b.bottom<oben||b.top>unten)continue;var w=document.createTreeWalker(ps[i],NodeFilter.SHOW_TEXT),n;while((n=w.nextNode())){var re=/[A-Za-zÄÖÜäöüé]{5,}/g,k;while((k=re.exec(n.data))){var r=document.createRange();r.setStart(n,k.index);r.setEnd(n,k.index+k[0].length);var q=r.getBoundingClientRect(),x=(q.left+q.right)/2,y=(q.top+q.bottom)/2;\n"
    "if(q.height<8||q.height>40||y<oben||y>unten||x<70||x>innerWidth-110)continue;var z=document.elementFromPoint(x,y);if(z&&ps[i].contains(z)&&!z.closest('a,button,table'))return[Math.round(x),Math.round(y),k[0]]}}}return null}\n"
    "// Seite «Text auswählen»: Oberkante des Blatts, solange sie offen ist. Eigene Messung, denn die Griffe von iOS melden der Seite keine Berührung\n"
    "var te=null;setInterval(function(){var t=document.querySelector('.antwort-text');if(!t){if(te&&te.da){te.da=0;te.zu++}return}if(te&&te.da)return;te=te||{zu:0};te.da=1;te.a=te.i=te.x=null;var ab=performance.now()+900;(function m(){var b=blatt();if(!te.da||!b)return;var y=b.getBoundingClientRect().top;if(performance.now()>ab){if(te.a===null)te.a=te.i=te.x=y;te.i=Math.min(te.i,y);te.x=Math.max(te.x,y)}requestAnimationFrame(m)})()},250);\n"
    "W.kurz=function(){return W.ruhe?1:te&&te.da?2:0};\n"
    "W.lies=function(){if(W.ruhe)return{ruhe:1,nr:W.nr};var r={nr:W.nr,hh:W.hh||0,hz:W.hap.length,kop:W.kop},b=blatt(),g=W.g,i;try{r.hs=localStorage.getItem('haptik')||''}catch(z){}\n"
    "if(g){r.g={auf:g.auf||0,war:g.war,zu:g.zu||0,ende:g.ende||0,weg:g.weg,sel:g.sel,st:g.st||'',n:g.n,lu:g.lu,b:g.b0==null?[]:[g.b0,g.bmin,g.bmax].map(Math.round),s:g.smin==null?0:Math.round(g.smax-g.smin),hap:W.hap.filter(function(h){return h[0]>=g.t0-5}).map(function(h){return [Math.round(h[0]-g.t0),h[1]]})}}\n"
    "if(b){var q=b.getBoundingClientRect();r.ti=titel(b);r.bl=[Math.round(q.top),Math.round(q.bottom)];r.ei=[].map.call(b.querySelectorAll('button,[role^=menuitem]'),function(k){var a=k.getBoundingClientRect();return[(k.getAttribute('aria-label')||k.textContent).trim().slice(0,30),Math.round(a.top),Math.round(a.bottom),Math.round(a.left),Math.round(a.right)]}).filter(function(a){return a[2]>a[1]&&a[4]>a[3]});var t=b.querySelector('.antwort-text');if(t)r.wo=wort(t,Math.max(q.top+70,150),innerHeight-230)}\n"
    "else{var l=document.querySelectorAll('.chat-messages .chat-message.bot');r.an=[];for(i=0;i<l.length;i++){var c=l[i].querySelector('.message-content');if(!c||c.getBoundingClientRect().height<5)continue;var p=wort(c,160,660);r.an.push({l:i===l.length-1?1:0,d:c.hasAttribute('data-druck')?1:0,p:p})}}\n"
    "if(te)r.te=te.a===null?{da:te.da,zu:te.zu}:{da:te.da,zu:te.zu,a:Math.round(te.a),i:Math.round(te.i),x:Math.round(te.x)};var s=wahl();if(s){var R=[].filter.call(s.getRangeAt(0).getClientRects(),function(k){return k.width>0});if(R.length){var a=R[0],e=R[R.length-1];r.si={n:s.toString().length,t:s.toString().slice(0,60),a:[Math.round(a.left),Math.round(a.top)],e:[Math.round(e.right),Math.round(e.bottom)]}}}\n"
    "var f=document.querySelector('.chat-input-container textarea');if(f){var u=f.getBoundingClientRect();r.fe=[Math.round((u.left+u.right)/2),Math.round((u.top+u.bottom)/2)];r.fv=f.value}var m=roller();r.sc=m?Math.round(m.scrollTop):-1;return r}})();\n";

// Clips der Figuren (31.12.2026, -RundgangClips:<fehler|rest>). Eine eigene Bühne über der Seite zeigt die echte Figur der App (BotFigure, aus
// ihren geladenen Bausteinen) in 260 pt; ihr Zustand kommt über die Quelle «test» der App, kein Modell läuft und nichts wird gesendet. Je Clip
// 2,2 s Standbild, Clip, 2,3 s Standbild, zweimal: erst nur für den Film, dann mit Messung jedes Bilds in der Seite. Der Streifen unter der
// Figur trägt die Zeit der Seite, die Nummer des Clips und den Abschnitt; ausgewertet wird er in rundgang-clips.mjs
static NSString *const kClips =
    @"(function(){if(window.__rgClips)return;\n"
    "var W=window.__rgClips={st:'sucht',i:0,n:0,sek:0,tarn:0,ruhe:0,d:[]},teil=window.__rgClipTeil||'fehler',leicht=/-leicht$/.test(teil);teil=teil.replace('-leicht','');\n"
    "var ALLE={fehler:[['archiv','archiv','fehler'],['argus','maengel','fehler'],['bericht','bericht','fehler'],['hr','hr','fehler'],['norma','normen','fehler'],['offerten','offerten','fehler']],\n"
    "gegen:[['postfach','postfach','fehler'],['protokoll','protokoll','fehler'],['space','space','fehler'],['argus','maengel','hoert'],['buchhaltung','finanzen','hoert'],['hr','hr','hoert']],rest:[['archiv','archiv','hoert'],['norma','normen','hoert'],['offerten','offerten','hoert'],['buchhaltung','finanzen','denkt'],['norma','normen','arbeitet']]},L=ALLE[teil]||ALLE.fehler;if(window.__rgClipListe)L=window.__rgClipListe;W.n=L.length;\n"
    "// Bildraten-Probe der App (schleife-erlaubt.ts): bleibt ein Clip auf einem langsamen Simulator deshalb aus, bekommt die Seite im zweiten Versuch gleichmässige Zeiten\n"
    "var echtRaf=window.requestAnimationFrame.bind(window),zeit=0,bildT=-1;\n"
    "window.requestAnimationFrame=function(f){return echtRaf(function(t){if(!W.tarn)return f(t);if(t!==bildT){bildT=t;zeit=Math.max(zeit+1000/60,W.tarn)}f(zeit)})};\n"
    "var schlaf=function(ms){return new Promise(function(f){setTimeout(f,ms)})};\n"
    "var bis=function(ms,b,takt){var e=performance.now()+ms;return new Promise(function(f){(function r(){var w=b();if(w||performance.now()>e)f(!!w);else setTimeout(r,takt||20)})()})};\n"
    "var kern=null;\n"
    "// Der Baustein läuft erst einen Augenblick nach dem Einhängen: beim nächsten Nachsehen ist er da\n"
    "function teile(){if(kern)return kern;var T=window.TURBOPACK;if(!T||Array.isArray(T)||location.pathname==='/login')return null;\n"
    "var name='rundgang-figur-'+Math.round(performance.now())+'.js',id=900000000+Math.round(performance.now());\n"
    "try{T.push([name,id,function(e){kern=e}]);T.push([name,{otherChunks:[],runtimeModuleIds:[id]}])}catch(x){W.x=String(x).slice(0,80);return null}\n"
    "return null}\n"
    "function finde(z){var o={};\n"
    "z.M.forEach(function(f,id){var s=String(f);if(s.indexOf('nurMitEingabe')>=0||s.indexOf('bot-figure__still')>=0||s.indexOf('norma-clip')<0&&s.indexOf('heroSrcSet')>=0&&s.indexOf('normen')>=0){try{z.i(id)}catch(x){}}});\n"
    "z.c.forEach(function(m){var x=m&&(m.namespaceObject||m.exports);if(!x||typeof x!=='object'&&typeof x!=='function')return;\n"
    "if(!o.R&&x.createElement&&x.useState&&x.version)o.R=x;if(!o.D&&x.createRoot&&x.hydrateRoot)o.D=x;\n"
    "var k;try{k=Object.keys(x)}catch(y){return}\n"
    "for(var a=0;a<k.length;a++){var v;try{v=x[k[a]]}catch(y){continue}if(!v)continue;\n"
    "if(!o.S&&typeof v==='function'&&v.length===3&&String(v).indexOf('nurMitEingabe')>=0)o.S=v;\n"
    "if(!o.C&&typeof v==='object'&&v.normen&&v.archiv&&v.normen.hero)o.C=v;\n"
    "if(!o.B&&typeof v==='object'&&typeof v.render==='function'&&v.$$typeof&&/modus/.test(String(v.render)))o.B=v}});return o}\n"
    // Spielt eine Schleife nicht an (Probe 52892926829: ab der achten keine mehr), sagt e.s je Versuch, wie weit die App kam: Datei geholt,
    // play gerufen und abgelehnt, Video leer oder angehalten, andere Figur der Seite am einzigen Platz (schleifen-platz.ts)
    "var prot=[],t00=0,neu=null,rest=null;function merk(w){if(prot.length<14)prot.push(Math.round(performance.now()-t00)+' '+w)}\n"
    "var echtPlay=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){var h=wurzel&&wurzel.contains(this),p=echtPlay.apply(this,arguments);if(h){merk('play');if(p&&p.then)p.then(function(){merk('spielt')},function(x){merk('abgelehnt '+x.name)})}return p};\n"
    "var echtHol=window.fetch;window.fetch=function(x){var u=String(x&&x.url||x),p=echtHol.apply(this,arguments);if(/-clip/.test(u)){merk('holt');p.then(function(r){merk('Datei '+r.status)},function(x){merk('Datei '+x.name)})}return p};\n"
    "function stand(f){var v=wurzel.querySelector('video'),b=f&&f.getBoundingClientRect(),o={p:prot.slice(),kurz:rafs.slice(-60).filter(function(x){return x<25}).length,weg:document.hidden?1:0,cl:f?f.dataset.clip:'',sicht:b?[b.width,b.height].map(Math.round):0};\n"
    "if(v)o.v=[v.paused?1:0,v.ended?1:0,v.readyState,v.networkState,v.error?v.error.code:0,v.hasAttribute('src')?1:0,Math.round(v.currentTime*1000)];\n"
    "o.an=[].filter.call(document.querySelectorAll('.bot-figure'),function(k){return !wurzel.contains(k)}).map(function(k){var i=k.querySelector('img'),q=k.querySelector('video');return ((i&&i.getAttribute('src')||'').split('/').pop().split('?')[0]+' '+Math.round(k.getBoundingClientRect().width)+(k.dataset.playing==='true'?' spielt':'')+(q&&q.hasAttribute('src')?' mit Datei':''))}).slice(0,8);return o}\n"
    "function restWeg(){rest=[].filter.call(document.body.children,function(k){return k!==wurzel&&k.tagName!=='SCRIPT'});rest.forEach(function(k){k.style.setProperty('display','none','important')})}\n"
    "var wurzel,setze,uhr,ctx,lauf=null,phase=0,nr=0,mess=null,klein,kctx,vor=null,rafs=[],letzt=0;\n"
    "function code(t){var w=12,b=[1,0],k,n;for(k=4;k>=0;k--)b.push(nr>>k&1);for(k=2;k>=0;k--)b.push(phase>>k&1);n=Math.floor(t/4)&16383;for(k=13;k>=0;k--)b.push(n>>k&1);\n"
    "b.push(b.slice(2).reduce(function(p,q){return p^q},0));ctx.fillStyle='#808080';ctx.fillRect(0,0,324,36);for(k=0;k<b.length;k++){ctx.fillStyle=b[k]?'#fff':'#000';ctx.fillRect(12+k*w,12,w,w)}}\n"
    "function probe(t){var c=wurzel.querySelector('.bot-figure__still'),v=wurzel.querySelector('video');if(!c||c.width<2)return;\n"
    "kctx.clearRect(0,0,120,120);kctx.drawImage(c,0,0,120,120);var p=kctx.getImageData(0,0,120,120).data,s=0,a=0,i;\n"
    "if(vor)for(i=0;i<p.length;i+=4){var x=p[i+3]/255,y=vor[i+3]/255;s+=Math.abs(p[i]*x-vor[i]*y)+Math.abs(p[i+1]*x-vor[i+1]*y)+Math.abs(p[i+2]*x-vor[i+2]*y)}\n"
    "for(i=3;i<p.length;i+=4)a+=p[i];vor=p;mess.push([Math.round(t),Math.round(s/43200*100),Math.round(a/3672*1),v?Math.round(v.currentTime*1000):0,phase])}\n"
    "function takt(t){if(letzt)rafs.push(t-letzt);if(rafs.length>240)rafs.shift();letzt=t;code(t);if(mess)probe(t);echtRaf(takt)}\n"
    "// Regel der App-Tests (tests/bots/figur-bildfolge.mjs): ein Bild ändert sich um mehr als 1,2 und mehr als das Vierfache seiner je acht Nachbarn;\n"
    "// Bilder nach einer Pause der Seite (über 50 ms) zählen nicht als Sprung, sie stehen als Lücke da\n"
    "W.regel=function(m){var e=m.map(function(x,i){return{i:i,v:x[1]/100,l:i?x[0]-m[i-1][0]:0}}).filter(function(x){return x.i>0&&x.v>.05}),f=[],l=0;\n"
    "e.forEach(function(x,k){var n=e.slice(Math.max(0,k-8),k).concat(e.slice(k+1,k+9)).map(function(y){return y.v});if(n.length<4)return;var h=Math.max.apply(null,n);if(x.v>1.2&&x.v>4*h){if(x.l>50)l++;else f.push([m[x.i][0],Math.round(x.v*100),Math.round(h*100)])}});return{f:f,l:l}};\n"
    "function flackern(m){var f=[];for(var i=3;i<m.length-6;i++){var a=m[i-1][2];if(a<20)continue;for(var k=1;k<=4;k++){var b=m[i+k]&&m[i+k][2];if(Math.abs(b-a)<=a*.03&&Math.abs(m[i][2]-a)>a*.12){f.push([m[i][0],m[i][2],a]);i+=k;break}}}return f}\n"
    "async function einer(k,messen){var c=L[k],e={n:c[0],z:c[2],m:messen?1:0};if(!(W.g[k]>1000)){e.fd=1;W.d.push(e);return}nr=k;phase=0;W.i=k;lauf.S('test','rundgang-clip',null);\n"
    "setze(c[1]);var fig=function(){return wurzel.querySelector('.bot-figure')},spielt=function(){var f=fig();return f&&f.dataset.playing==='true'},vid=function(){return wurzel.querySelector('video')};\n"
    "var steht=function(){return bis(20000,function(){var f=fig(),i=f&&f.querySelector('img');return f&&f.dataset.still==='canvas'&&i.getAttribute('src').indexOf('/'+c[0]+'-hero')>=0&&i.complete})};e.st=await steht()?1:0;\n"
    "if(e.st&&getComputedStyle(fig().querySelector('.bot-figure__still')).position!=='absolute'){e.x='Aussehen der Figur nicht geladen';if(!window.__rgOhneCss){W.d.push(e);return}}\n"
    "await schlaf(1500);if(rest)e.rw=1;for(var v=0;v<4;v++){vor=null;mess=messen?[]:null;phase=1;await schlaf(2200);phase=2;var t0=t00=performance.now();prot=[];lauf.S('test','rundgang-clip',c[2]);\n"
    "e.da=await bis(v?6500:9000,spielt)?1:0;e.v=v;if(e.da)break;var r=rafs.slice(-120).sort(function(a,b){return a-b});e.bt=Math.round(r[r.length>>1]);(e.s=e.s||[]).push(stand(fig()));lauf.S('test','rundgang-clip',null);\n"
    // Je Versuch fällt eine Ursache weg: Bildzeiten, dann die übrige Seite mit ihren Figuren, dann der Zustand dieser einen Figur
    "if(v===0){W.tarn=Math.max(zeit,performance.now());e.ta=1}else if(v===1){if(!rest)restWeg()}else if(v===2&&neu){neu(performance.now());await schlaf(300);await steht()}await schlaf(400)}\n"
    "if(!e.da){phase=4;await schlaf(500);mess=null;phase=0;W.d.push(e);return}\n"
    "e.w=Math.round(performance.now()-t0);phase=3;var q=vid(),c0=0,sprung=0,ta=performance.now();e.du=Math.round(q.duration*1000);e.q=c[2];\n"
    "if(c[2]!=='fehler'){await bis(Math.max(12000,q.duration*2500),function(){var n=q.currentTime;if(n<c0-.2)sprung++;c0=n;return sprung>0||!spielt()});await schlaf(500);e.sp=sprung;lauf.S('test','rundgang-clip',null)}\n"
    "e.en=await bis(20000,function(){return !spielt()})?1:0;e.la=Math.round(performance.now()-ta);phase=4;await schlaf(2300);\n"
    "if(mess){var m=mess,A=m.findIndex(function(x){return x[4]===3}),Z=m.findIndex(function(x){return x[4]===4});mess=null;var u=W.regel(m);e.f=u.f.map(function(x){x[0]-=m[A][0];return x});e.l=u.l;e.fl=flackern(m).map(function(x){x[0]-=m[A][0];return x});e.zz=Z<0?-1:m[Z][0]-m[A][0];\n"
    "var schnitt=function(o,p,q2){if(o<0)return[];var t=m[o][0];return m.filter(function(x){return x[0]>=t-p&&x[0]<=t+q2}).map(function(x){return[x[0]-t,x[1],x[2],x[3]]})};e.a=schnitt(A,350,450);e.e=schnitt(Z,450,350);\n"
    "e.mx=Math.max.apply(null,m.map(function(x){return x[1]}));e.lu=0;for(var g=1;g<m.length;g++)if(m[g][0]-m[g-1][0]>50)e.lu++;e.bi=m.length}\n"
    "phase=0;W.d.push(e)}\n"
    "async function alles(){var z=null,o={};\n"
    "// Erst auf der Seite des Chats, sonst liefe die Wartezeit für den Film schon vor dem Seitenwechsel ab\n"
    "if(!window.__rgLokal)await bis(90000,function(){return location.pathname.indexOf('/chat')===0},300);await bis(90000,function(){z=z||teile();if(!z)return false;o=finde(z);W.w=['R','D','S','C','B'].filter(function(k){return !o[k]}).join('');return o.R&&o.D&&o.S&&o.C&&o.B},600);\n"
    "if(!(o.R&&o.D&&o.S&&o.C&&o.B)){W.st='fehlt';W.w=(z?'':'Laufzeit ')+['R','D','S','C','B'].filter(function(k){return !o[k]}).join('');return}\n"
    "W.w='';lauf=o;var grund=getComputedStyle(document.body).backgroundColor;if(/, 0\\)|transparent/.test(grund))grund=getComputedStyle(document.documentElement).backgroundColor;\n"
    "wurzel=document.createElement('div');wurzel.id='rg-clips';wurzel.style.cssText='position:fixed;inset:0;z-index:2147483000;background:'+(/, 0\\)|transparent/.test(grund)?'Canvas':grund);\n"
    "var b=document.createElement('div');b.style.cssText='position:absolute;left:50%;top:150px;width:260px;height:260px;margin-left:-130px';wurzel.appendChild(b);\n"
    "uhr=document.createElement('canvas');uhr.width=324;uhr.height=36;uhr.style.cssText='position:absolute;left:50%;top:470px;width:324px;height:36px;margin-left:-162px;image-rendering:pixelated';wurzel.appendChild(uhr);ctx=uhr.getContext('2d');\n"
    "var s=document.createElement('p');s.style.cssText='position:absolute;left:0;right:0;top:520px;text-align:center;font:600 17px -apple-system,sans-serif;margin:0';wurzel.appendChild(s);document.body.appendChild(wurzel);\n"
    "klein=document.createElement('canvas');klein.width=klein.height=120;kctx=klein.getContext('2d',{willReadFrequently:true});\n"
    "var h=o.R.createElement;o.D.createRoot(b).render(h(function(){var u=o.R.useState(L[0][1]),y=o.R.useState(0);setze=u[1];neu=y[1];return h(o.B,{key:y[0],character:o.C[u[0]],alt:'',botId:'rundgang-clip',sizes:'260px',priority:true})}));\n"
    "echtRaf(takt);await bis(20000,function(){return !!setze});\n"
    "// Die Clips liegen vor dem Film im Speicher: gemessen wird das Bild, nicht das Netz\n"
    "var sek=0,G=await Promise.all(L.map(function(c){var hh=o.C[c[1]].hero.split('?'),n=c[2]==='fehler'?'-clip-fehler':c[2]==='hoert'?'-clip-hoert-zu':c[2]==='denkt'?'-clip-denkt':'-clip';\n"
    "var a='/images/bots/'+c[0]+n+'-ios.mp4?'+(hh[1]?hh[1]+'&':'')+'ios=2';return fetch(a,{cache:'force-cache'}).then(function(r){return r.ok?r.blob().then(function(x){return x.size}):-r.status}).catch(function(){return 0})}));\n"
    "W.g=G;var fehlend=L.filter(function(c,k){return !(G[k]>1000)}).map(function(c){return c[0]+' '+c[2]});if(fehlend.length){W.w=fehlend.join(', ')}\n"
    "W.sek=Math.round(L.length*2*17);W.gr=grund;W.st='bereit';s.textContent='bereit';await schlaf(window.__rgClipPause||9000);W.st='laeuft';W.ruhe=1;if(leicht)restWeg();\n"
    "for(var p=0;p<2;p++)for(var k=0;k<L.length;k++){W.p=p;s.textContent=L[k][0]+' · '+L[k][2]+(p?' · gemessen':'');try{await einer(k,p===1)}catch(x){W.d.push({n:L[k][0],z:L[k][2],m:p,x:String(x).slice(0,120)})}}\n"
    "if(rest)rest.forEach(function(k){k.style.removeProperty('display')});W.ruhe=0;W.st='fertig';s.textContent='fertig'}\n"
    "// Am Ende zeigt die Sonde die Ergebnisse der Reihe nach, je anderthalb Sekunden eines\n"
    "W.lies=function(){var o={st:W.st,i:W.i,p:W.p||0,n:W.n,sek:W.sek,w:W.w||'',x:W.x||'',ta:W.tarn?1:0,gr:W.gr||'',k:W.d.length};if(W.st==='fertig'){o.nr=Math.floor(performance.now()/1500)%W.d.length;o.d=W.d[o.nr]}return o};\n"
    "alles().catch(function(x){W.st='fehlt';W.w=String(x).slice(0,160)})})();\n";

// Chat mit Karten, frisch geöffnet (31.12.2026, -RundgangKarten). Die Anfrage des Verlaufs geht wirklich hinaus, nur ihr Inhalt wird durch einen
// erfundenen mit zwei Karten ersetzt (wie tests/e2e/verlauf-ohne-sprung.spec.ts der Web-App). Alle Zeiten in ms seit dem Laden der
// Seite: vl Anfrage des Verlaufs, tt erstes Bild mit dem Text, tk erstes Bild mit den Karten. gb/ge Beginn und Ende des Grusses (ein Clip
// der Figur, der keine Schleife eines Zustands ist), gd seine Datei, go wo (kopf oder faden), gz wie weit er lief; cl alle Clips. lb/lh längste
// Lücke zwischen zwei Bildern und längster Halt des Hauptfadens, je [vor, während, nach dem Gruss]. sc Rollen, ti Tipps (Finger, Ankunft
// im Hauptfaden), fz Schreibmarke im Feld. Warum kein Gruss: fs wo die Figur steht, rm «Bewegung reduzieren», ba Abstand der Bilder
static NSString *const kKarten =
    @"(function(){if(window.__rgKarten)return;var W=window.__rgKarten={vl:0,tt:0,tk:0,gb:0,ge:0,gd:'',go:'',gz:0,cl:[],lb:[0,0,0],lh:[0,0,0],sc:[],ti:[],fz:0,nb:0};\n"
    "var A='Am dringendsten: Die Huber AG will bis heute Abend eine Antwort zur Offerte Umbau (erfunden).\\n\\n```openui-lang\\nroot = Stack([huber, meier, liste])\\nhuber = Card([frage, ja, nein], \"Offerte Umbau an die Huber AG\")\\nfrage = Text(\"Sie fragt nach dem Baustart und dem Rabatt.\")\\nja = Button(\"Zusage entwerfen\", @ToAssistant(\"Entwurf\"), \"primary\")\\nnein = Button(\"Mehr Zeit erbitten\", @ToAssistant(\"Entwurf\"))\\nmeier = Card([passt], \"Frau Meier fragt, ob Donnerstag 10 Uhr passt\")\\npasst = Button(\"Passt\", @ToAssistant(\"Entwurf\"))\\nliste = List([abnahme])\\nabnahme = ListItem(\"16:00 Abnahme Lindenweg, neu im Kalender\")\\n```\\n\\nDazu 3 automatische Meldungen.';\n"
    "function zeile(i,r,c){return {id:'44444444-3333-4444-8555-'+('00000000000'+i).slice(-12),role:r,content:c,created_at:new Date(Date.now()-(40-i)*1000).toISOString()}}\n"
    "function faden(){var l=[];for(var i=0;i<20;i++)l.push(zeile(i,i%2?'assistant':'user','Eintrag '+(i+1)+': Der Stand beim Projekt Seeblick (erfunden), nach Datum geordnet.'));l.push(zeile(20,'user','Wie ist der Stand?'),zeile(21,'assistant',A));return l}\n"
    "var echt=window.fetch.bind(window);\n"
    "window.fetch=function(x,i){try{var u=new URL(typeof x==='string'||x instanceof URL?x:x.url,location.href),m=((i&&i.method)||(x&&x.method)||'GET').toUpperCase();if(u.origin===location.origin&&m==='GET'&&/^\\/api\\/conversations\\/[^\\/]+\\/messages$/.test(u.pathname)){if(!W.tt)W.vl=jetzt();return echt(x,i).then(function(){return new Response(JSON.stringify({messages:u.searchParams.get('before')?[]:faden(),hasMore:false,vor:null}),{status:200,headers:{'Content-Type':'application/json'}})})}}catch(e){}return echt(x,i)};\n"
    "function jetzt(){return Math.round(performance.now())}\n"
    "function teil(){return W.ge?2:W.gb?1:0}\n"
    "var gv=null,ab=[],ON={},BQ=new WeakMap(),bl=Response.prototype.blob,cu=URL.createObjectURL;\n"
    "Response.prototype.blob=function(){var n=(this.url||'').split('?')[0].split('/').pop();return bl.call(this).then(function(b){if(n)BQ.set(b,n);return b})};\n"
    "URL.createObjectURL=function(b){var a=cu.call(URL,b),n=b&&typeof b==='object'?BQ.get(b):'';if(n)ON[a.split('/').pop()]=n;return a};\n"
    "function clip(e){var v=e.target;if(!v||v.tagName!=='VIDEO'||!v.closest('.bot-figure'))return;var d=(v.currentSrc||v.src||'').split('?')[0].split('/').pop();d=ON[d]||d;\n"
    "if(e.type==='playing'){if(W.cl.length<8)W.cl.push([jetzt(),d]);if(!W.gb&&!/-clip-(arbeitet|denkt|hoert|fehler)/.test(d)&&!v.loop){W.gb=jetzt();W.gd=d;W.go=v.closest('.kopf-figur')?'kopf':'faden';gv=v}}\n"
    "else if(v===gv&&!W.ge){W.gz=Math.max(W.gz,Math.round(v.currentTime*1000));W.ge=jetzt()}}\n"
    "['playing','pause','ended','error'].forEach(function(a){document.addEventListener(a,clip,true)});\n"
    "var zb=0,zh=0,kanal=new MessageChannel();kanal.port1.onmessage=function(){var t=jetzt();W.nb=t;if(zb){if(W.tt&&t-zb>W.lb[teil()])W.lb[teil()]=t-zb;ab.push(t-zb);if(ab.length>20)ab.shift()}zb=t;if(gv&&!W.ge)W.gz=Math.max(W.gz,Math.round(gv.currentTime*1000));if(W.tk)return;\n"
    "if(!W.tt&&[].some.call(document.querySelectorAll('.chat-messages p'),function(p){return p.textContent.indexOf('Am dringendsten')>=0&&p.getBoundingClientRect().height>0}))W.tt=t;\n"
    "if(W.tt&&document.querySelectorAll('.chat-messages .genui-card').length>=2)W.tk=t};\n"
    "(function bild(){kanal.port2.postMessage(0);requestAnimationFrame(bild)})();\n"
    "setInterval(function(){var t=jetzt();if(W.tt&&zh&&t-zh>W.lh[teil()])W.lh[teil()]=t-zh;zh=t},50);\n"
    "document.addEventListener('scroll',function(e){var k=e.target;if(W.tt&&W.ti.length&&k.closest&&k.closest('.chat-messages')&&W.sc.length<400)W.sc.push([jetzt(),Math.round(k.scrollTop)])},{capture:true,passive:true});\n"
    "document.addEventListener('pointerdown',function(e){if(W.ti.length<12)W.ti.push([Math.round(e.timeStamp),jetzt()])},true);\n"
    "document.addEventListener('focusin',function(e){if(!W.fz&&W.ti.length&&e.target.closest&&e.target.closest('.chat-input-container'))W.fz=jetzt()},true);\n"
    "W.lies=function(){var s=W.sc,r={tz:Date.now(),vl:W.vl,tt:W.tt,tk:W.tk,gb:W.gb,ge:W.ge,gd:W.gd,go:W.go,gz:W.gz,cl:W.cl,lb:W.lb,lh:W.lh,fz:W.fz,nb:W.nb,ti:W.ti,sn:s.length};\n"
    "if(s.length){var y=s.map(function(z){return z[1]});r.sa=s[0][0];r.se=s[s.length-1][0];r.sw=Math.max.apply(null,y)-Math.min.apply(null,y)}\n"
    "var f=document.querySelector('.chat-input-container textarea,.chat-input-container [contenteditable]');if(f){var b=f.getBoundingClientRect();r.fe=[Math.round(b.left+b.width/2),Math.round(b.top+b.height/2)]}\n"
    "var k=document.querySelector('.gck-kapsel .kopf-figur__platz');r.fs=k?k.dataset.figur||'?':'';r.rm=matchMedia('(prefers-reduced-motion: reduce)').matches?1:0;r.ba=ab.length?ab.slice().sort(function(x,y){return x-y})[ab.length>>1]:0;return r}})()";

// Dateien öffnen und messen (Wege o1 bis o3, 31.12.2026, -RundgangOeffnen). Gemessen wird in der Seite: ab dem Loslassen des Fingers
// (pointerup) bis zum ersten gemalten Bild, in dem Seite 1, Tabelle, Bild oder Text steht und Inhalt hat (nicht einfarbig). ms Zeit, wie
// womit, ha längster Halt zwischen zwei Bildern, ws gezeichnet, aber einfarbig, seit; an die Anfrage der Datei (Beginn, Antwort, Ende, KB,
// Status), of offene Anfragen, lg die drei längsten. Pfade ohne Suchteil, Kennungen und Dateinamen darin als «*», fremde Adressen nie
static NSString *const kOeffnen =
    @"(function(){if(window.__rgOeffnen)return;var D=window.__rgOeffnen={},akt=null,nr=0,laufend=[],hoch=0,zb=0;\n"
    "try{performance.setResourceTimingBufferSize(3000)}catch(e){}\n"
    "function jetzt(){return performance.now()}\n"
    "function kurz(u){try{var x=new URL(u,location.href);if(x.protocol==='blob:'||x.protocol==='data:')return x.protocol;if(x.origin!==location.origin)return 'fremde-adresse';return x.pathname.split('/').slice(0,7).map(function(s){return !s||(/^[a-z][a-z_-]{0,30}$/i.test(s))?s:'*'}).join('/')}catch(e){return '?'}}\n"
    // Abrufe einer Datei: Art (ansehen=…), Status, gelesene Bytes, Ende und Server-Timing (nur recht und datei in ms); nie eine Adresse
    "function art(u){try{var x=new URL(u,location.href),a=x.searchParams.get('ansehen');return x.origin===location.origin&&x.pathname==='/api/firmen-ablage'&&a!==null?(/^[a-z0-9]{1,12}$/.test(a)?a:'?'):''}catch(e){return ''}}\n"
    "function dauer(s){return (String(s||'').match(/(recht|datei);dur=\\d+/g)||[]).map(function(k){return k.replace(';dur=',' ')}).join(' ')}\n"
    "function lesen(e,r){e.sv=dauer(r.headers.get('server-timing'));e.so=+(r.headers.get('content-length')||r.headers.get('x-datei-bytes'))||0;e.by=0;if(!r.body){e.fe=jetzt();return}var b=r.body,g=b.getReader;b.getReader=function(){var l=g.apply(b,arguments),n=l.read;l.read=function(){return n.apply(l,arguments).then(function(v){if(v.value)e.by+=v.value.byteLength||0;if(v.done)e.fe=jetzt();return v})};e.rd=1;return l}}\n"
    "function summe(){return laufend.reduce(function(s,e){return e.an&&e.t>=akt.t-5?s+(e.by||0):s},0)}\n"
    "var echt=window.fetch;window.fetch=function(x,i){var e={an:art(typeof x==='string'?x:(x&&x.url)||String(x)),p:kurz(typeof x==='string'?x:(x&&x.url)||String(x)),t:jetzt(),a:0};laufend.push(e);if(laufend.length>200)laufend.shift();var q=D.abl,ab=q&&!q.at&&e.p==='/api/firmen-ablage'&&i&&typeof i.body==='string'&&/\"aktion\":\"ablegen\"/.test(i.body);return echt.apply(this,arguments).then(function(r){e.a=jetzt();e.c=r.status;if(e.an)try{lesen(e,r)}catch(f){}if(ab){q.at=Date.now();q.c=r.status;r.clone().json().then(function(j){var o=(j.angenommen||[])[0];q.ak=o?String(o.aktion):'abgelehnt'}).catch(function(){q.ak='unlesbar'})}return r},function(f){e.weg=1;throw f})};\n"
    "function da(e){if(!e)return false;var b=e.getBoundingClientRect();return b.width>0&&b.height>0&&b.top<innerHeight*0.95&&b.bottom>0}\n"
    "function fenster(){return [].filter.call(document.querySelectorAll('.dv-fenster-inhalt,[role=\"dialog\"]'),da).pop()||null}\n"
    "function inhalt(e){try{var c=document.createElement('canvas');c.width=100;c.height=140;var g=c.getContext('2d',{willReadFrequently:true});g.fillStyle='#fff';g.fillRect(0,0,100,140);g.drawImage(e,0,0,100,140);var p=g.getImageData(0,0,100,140).data,a=255,z=0;for(var i=0;i<p.length;i+=4){var h=(p[i]*3+p[i+1]*6+p[i+2])/10;if(h<a)a=h;if(h>z)z=h}return z-a>16}catch(f){if(akt)akt.un=1;return true}}\n"
    "function fund(){var w=fenster();if(!w)return '';\n"
    "var s=w.querySelector('.dv-leer[data-ausgang]');if(da(s))return 'satz:'+(/^[a-z_]{1,20}$/.test(s.dataset.ausgang)?s.dataset.ausgang:'?');\n"
    "var p=w.querySelector('.dv-seite[data-seite=\"1\"]');if(p){var c=p.querySelector('canvas');return da(c)&&!p.querySelector('.dv-seite-laden')&&c.width>0?(gefuellt(c)?'seite':''):''}\n"
    "var t=w.querySelector('.dv-tabelle tbody');if(t)return da(t)&&t.textContent.trim()?'tabelle':'';\n"
    "var b=w.querySelector('.dv-bild img');if(b)return b.hasAttribute('data-da')&&da(b)&&b.complete&&b.naturalWidth>0&&gefuellt(b)?'bild':'';\n"
    "var x=w.querySelector('.dv-text');if(x)return da(x)&&x.textContent.trim()?'text':'';\n"
    "if(w.querySelector('.dv-leer,[role=\"status\"]'))return '';\n"
    "var g=[].filter.call(w.querySelectorAll('canvas,img'),function(e){var r=e.getBoundingClientRect();return da(e)&&r.width>120&&r.height>80&&(e.tagName==='CANVAS'?e.width>0:e.complete&&e.naturalWidth>0)})[0];if(g)return gefuellt(g)?'anders':'';\n"
    "var y=w.querySelector('td');return da(y)&&y.textContent.trim()?'anders':''}\n"
    "function gefuellt(e){var t=jetzt();if(t<hoch)return false;if(inhalt(e))return true;hoch=t+200;if(akt&&!akt.ws)akt.ws=Math.round(t-akt.t);return false}\n"
    "var kanal=new MessageChannel();kanal.port1.onmessage=function(){var t=jetzt();if(akt&&akt.ms<0){if(zb>=akt.t&&t-zb>akt.ha)akt.ha=Math.round(t-zb);var f=fund();if(f){akt.ms=Math.round(t-akt.t);akt.wie=f;akt.vb=summe();akt.vo=laufend.some(function(e){return e.an&&e.t>=akt.t-5&&e.c===200&&e.rd&&!e.fe})?1:0}}zb=t};\n"
    "(function bild(){kanal.port2.postMessage(0);requestAnimationFrame(bild)})();\n"
    "var los=0;document.addEventListener('pointerup',function(e){los=e.timeStamp},true);\n"
    "document.addEventListener('click',function(e){var k=e.target.closest&&e.target.closest('[aria-label]'),m=k&&/^(probe-[a-z-]+\\.[a-z]+) (\\u00f6ffnen|bearbeiten)$/.exec(k.getAttribute('aria-label'));if(!m)return;var t=jetzt(),a=los>t-1500&&los<=t?los:e.timeStamp>t-5000&&e.timeStamp<=t?e.timeStamp:t;hoch=0;akt={n:++nr,d:m[1],t:a,ms:-1,wie:'',ha:0,ws:0,un:0,tk:Math.round(t-a),na:D.abl&&D.abl.n===m[1]&&D.abl.at?Math.round(Date.now()-(t-a)-D.abl.at):-1}},true);\n"
    // Weg o5: eine Word-Datei frisch ablegen, über dasselbe Feld wie eine Person. Inhalt ist probe-brief.docx mit einem eigenen Vermerk am Ende der
    // Datei, damit sie nie als «unverändert» gilt. at: der Server hat sie, ab da entsteht ihr Druck; te: die Liste ist neu geladen
    "D.ablegen=function(n){var q=D.abl={n:n,st:'holt',at:0,te:0,ak:''};function aus(f){q.st='fehler:'+String(f&&f.name||f).slice(0,40)}\n"
    "echt.call(window,'/api/firmen-ablage?bereich=meine&pfad=probe-brief.docx&herunterladen=1').then(function(r){if(!r.ok)throw 'vorlage-'+r.status;return r.arrayBuffer()}).then(function(b){var a=new Uint8Array(b),e=a.length-22;while(e>=0&&!(a[e]===80&&a[e+1]===75&&a[e+2]===5&&a[e+3]===6))e--;if(e<0)throw 'vorlage-kein-docx';\n"
    "var k='Rundgang '+Date.now()+' '+Math.floor(Math.random()*1e9),o=new Uint8Array(e+22+k.length),i;o.set(a.subarray(0,e+22));o[e+20]=k.length;o[e+21]=0;for(i=0;i<k.length;i++)o[e+22+i]=k.charCodeAt(i);\n"
    "var f=[].filter.call(document.querySelectorAll('input[type=file][multiple]'),function(x){return x.closest('.dt-seite,.dt-ansicht')||location.pathname==='/dateien'})[0];if(!f)throw 'kein-feld';\n"
    "var d=new DataTransfer();d.items.add(new File([o],n,{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));f.files=d.files;if(f.files.length!==1)throw 'feld-leer';q.st='laedt';f.dispatchEvent(new Event('change',{bubbles:true}));\n"
    "var u=setInterval(function(){if(D.abl!==q){clearInterval(u);return}if(f.files.length===0&&(q.ak||!q.at)){clearInterval(u);q.te=Date.now();q.st=q.ak==='neu'||q.ak==='geaendert'?'fertig':'fehler:'+(q.ak||'nicht-abgelegt')}},50)}).catch(aus)};\n"
    "D.lies=function(){var r={n:nr,to:Math.round(performance.timeOrigin),zu:document.querySelector('.dv-fenster-inhalt')&&fenster()?0:1};\n"
    "r.ze=[].map.call(document.querySelectorAll('.dt-ansicht [aria-label]'),function(e){var m=/^(probe-[a-z-]+\\.[a-z]+) (\\u00f6ffnen|bearbeiten)$/.exec(e.getAttribute('aria-label'));return m?m[1]:''}).filter(function(x,i,l){return x&&l.indexOf(x)===i});\n"
    // Wo jede Zeile steht, und ob in der Seite nichts darüber liegt; die Leiste unten ist von iOS und steht hier nicht drin
    "r.zp={};[].forEach.call(document.querySelectorAll('.dt-ansicht [aria-label]'),function(e){var m=/^(probe-[a-z-]+\\.[a-z]+) (\\u00f6ffnen|bearbeiten)$/.exec(e.getAttribute('aria-label')),b=e.getBoundingClientRect();if(!m||r.zp[m[1]]||b.height<4||b.width<4)return;var h=document.elementFromPoint(b.left+b.width*.4,b.top+b.height/2);r.zp[m[1]]=[b.top,b.bottom,b.left,b.right].map(Math.round).concat([h&&(e.contains(h)||h.contains(e))?1:0])});\n"
    "if(D.abl)r.abl={n:D.abl.n,st:D.abl.st,ak:D.abl.ak,s:D.abl.at?Math.round((Date.now()-D.abl.at)/100)/10:-1,li:D.abl.te?D.abl.te-D.abl.at:-1};\n"
    "if(!akt)return r;var t=jetzt(),z=function(x){return Math.round(x-akt.t)};\n"
    "['d','ms','wie','ha','ws','un','tk','na'].forEach(function(k){r[k]=akt[k]});\n"
    "var l=performance.getEntriesByType('resource').filter(function(e){return e.startTime>=akt.t-5});\n"
    "var h=l.filter(function(e){return new URL(e.name,location.href).origin===location.origin&&/^\\/api\\/firmen-ablage/.test(new URL(e.name,location.href).pathname)})[0];\n"
    "if(h)r.an={s:z(h.startTime),a:h.responseStart?z(h.responseStart):-1,e:z(h.responseEnd),kb:Math.round((h.encodedBodySize||h.transferSize||0)/1024),c:h.responseStatus||0};\n"
    // Jede fertige Anfrage zählt nur für einen Aufruf: sonst deckte die erste die noch laufende zweite auf demselben Pfad (Lauf 52899898586, o3 Scan)
    "var weg=[];l.sort(function(a,b){return a.startTime-b.startTime});r.ab=l.filter(function(e){return kurz(e.name)==='/api/firmen-ablage'}).slice(0,4).map(function(e){return z(e.startTime)+'-'+z(e.responseEnd)});\n"
    "r.zl=laufend.filter(function(e){return e.an&&e.t>=akt.t-5}).slice(0,12).map(function(e){return e.an+':'+(e.weg?'abgerissen':e.c||'offen')+' '+(e.rd?e.by:e.c===304?0:e.so||0)+' B'+(e.rd?'':e.c===304?'':' laut Kopf')+' '+z(e.t)+'-'+(e.fe?z(e.fe):e.a?z(e.a)+'+':'')+(e.sv?' '+e.sv:'')});\n"
    "l.forEach(function(e){var k=art(e.name);if(k&&e.initiatorType!=='fetch'&&e.initiatorType!=='xmlhttprequest'&&r.zl.length<12)r.zl.push(k+':'+(e.responseStatus||'?')+' '+(e.encodedBodySize||0)+' B '+z(e.startTime)+'-'+z(e.responseEnd)+' als Bild '+[].map.call(e.serverTiming||[],function(s){return /^(recht|datei)$/.test(s.name)?s.name+' '+Math.round(s.duration):''}).join(' ').trim())});\n"
    "r.vb=akt.vb;r.vo=akt.vo;\n"
    "r.of=laufend.filter(function(e){if(e.t<akt.t-5||e.weg)return false;var k=-1;l.some(function(x,i){if(weg.indexOf(i)<0&&x.startTime>=e.t-5&&x.startTime<=e.t+3000&&kurz(x.name)===e.p){k=i;return true}});if(k>=0)weg.push(k);return k<0}).map(function(e){return e.p+' seit '+Math.round(t-e.t)+' ms'+(e.a?', Antwort begann nach '+Math.round(e.a-e.t)+' ms':', ohne Antwort')});\n"
    "var w=fenster();if(w)[].forEach.call(w.querySelectorAll('img'),function(b){if(!b.complete)r.of.push('Bild '+kurz(b.src)+' ohne Ende')});\n"
    "r.of=r.of.slice(0,6);var q=document.querySelector('.dv-prozent');if(q)r.pz=q.textContent.trim().slice(0,6);\n"
    "r.lg=l.slice().sort(function(a,b){return b.duration-a.duration}).slice(0,3).map(function(e){return kurz(e.name)+' '+z(e.startTime)+' bis '+z(e.responseEnd)+' ms'});return r}})()";

// Schärfe nach dem Vergrössern eines PDF (Weg o4, 31.12.2026, -RundgangSchaerfe). Beginn t: erstes Bild ohne Finger, in dem die Seite ihre
// Grösse für mindestens zwei weitere Bilder behält. Ende ms: die Leinwand hat je Richtung so viele Punkte wie ihr Platz mal
// devicePixelRatio (höchstens 1 daneben), und auf sie wird seit 1,2 s nichts mehr gemalt; gezählt wird bis zum Bild nach dem letzten Strich.
// gw Leinwand gewechselt, ef erster Inhalt darauf (dazwischen leer), al alle sichtbaren Seiten scharf, g über 16,7 Megapixel gedeckelt
static NSString *const kSchaerfe =
    @"(function(){if(window.__rgSchaerfe)return;var D=window.__rgSchaerfe={},ruf=new WeakMap(),akt=null,nr=0,fin=0,vw=0,vs=0,zb=0,GRENZE=16777216;\n"
    "function jetzt(){return performance.now()}\n"
    "['fill','stroke','fillText','strokeText','drawImage','putImageData','fillRect'].forEach(function(n){var P=CanvasRenderingContext2D.prototype,o=P[n];P[n]=function(){var c=this.canvas,e=ruf.get(c);if(!e||e.b!==c.width||e.h!==c.height){e={b:c.width,h:c.height,e:0,l:0};ruf.set(c,e)}e.l=jetzt();if(!e.e&&n!=='fillRect')e.e=e.l;return o.apply(this,arguments)}});\n"
    "['touchstart','touchend','touchcancel'].forEach(function(n){document.addEventListener(n,function(v){fin=v.touches.length},{capture:true,passive:true})});\n"
    "function seiten(f){var r=f.getBoundingClientRect(),l=[];[].forEach.call(f.querySelectorAll('.dv-seite'),function(p){var b=p.getBoundingClientRect(),h=Math.min(b.bottom,r.bottom,innerHeight)-Math.max(b.top,r.top,0),w=Math.min(b.right,r.right)-Math.max(b.left,r.left);if(h>0&&w>0)l.push({p:p,s:+p.dataset.seite,b:b,a:h*w/(r.width*r.height)})});return l.sort(function(x,y){return y.a-x.a})}\n"
    "function mass(q){var c=q.p.querySelector('canvas'),d=devicePixelRatio,pb=q.b.width*d,ph=q.b.height*d,voll=pb*ph>GRENZE,o={c:c,pb:pb,ph:ph,g:voll?1:0};\n"
    "o.ok=!c||c.width<2?false:voll?c.width>=Math.floor(pb*Math.sqrt(GRENZE/(pb*ph)))-2:Math.abs(c.width-pb)<=1&&Math.abs(c.height-ph)<=1;return o}\n"
    "function folge(q,t){var k=akt.k[q.s]||(akt.k[q.s]={pa:-1,le:0,lf:0,gw:-1,ef:-1,c0:akt.c[q.s]}),m=mass(q),e=m.c&&ruf.get(m.c);k.m=m;\n"
    "if(k.gw<0&&m.c&&k.c0!==undefined&&m.c.width!==k.c0)k.gw=t;\n"
    "if(e&&e.b===m.c.width&&e.h===m.c.height){if(e.l>k.le){k.le=e.l;k.lf=t}if(k.ef<0&&k.gw>=0&&e.e)k.ef=t}\n"
    "if(!m.ok)k.pa=-1;else if(k.pa<0)k.pa=t;\n"
    "k.da=m.ok&&e&&e.e&&t-Math.max(k.lf,k.pa)>1200?Math.max(k.lf>=akt.t?k.lf:0,k.pa):-1;return k}\n"
    "function neu(t,l){akt={n:++nr,von:vw,g0:t,t:t,z:0,st:0,ms:-1,al:-1,ha:0,k:{},c:{}};l.forEach(function(q){var c=q.p.querySelector('canvas');akt.c[q.s]=c?c.width:0})}\n"
    "(function bild(){requestAnimationFrame(bild);var t=jetzt(),f=document.querySelector('.dv-flaeche');if(!f){akt=null;vw=0;zb=t;return}\n"
    "var l=seiten(f);if(!l.length){zb=t;return}var q=akt&&!akt.st?l.filter(function(x){return x.s===akt.s})[0]||l[0]:l[0],w=q.b.width;\n"
    "if(vw&&Math.abs(w-vw)>.5&&(!akt||akt.st)){if(akt&&akt.ms<0)akt.ab=1;neu(t,l);akt.s=q.s;akt.w=0}\n"
    "if(akt&&!akt.st){if(fin>0||Math.abs(w-akt.w)>.05){akt.w=w;akt.t=t;akt.z=0}else if(++akt.z>=2){akt.st=1;akt.s=l[0].s;akt.hs=l.filter(function(x){return x.a>.05}).map(function(x){return x.s})}}\n"
    "if(akt&&(akt.ms<0||akt.al<0)){if(akt.z>0&&t-zb>akt.ha&&akt.ms<0)akt.ha=t-zb;l.forEach(function(x){folge(x,t)});\n"
    "if(akt.st){var h=akt.k[akt.s];if(h&&h.da>=0&&akt.ms<0)akt.ms=Math.max(0,h.da-akt.t);var a=akt.hs.map(function(s){return akt.k[s]?akt.k[s].da:-1});if(akt.al<0&&a.every(function(x){return x>=0}))akt.al=Math.max(0,Math.max.apply(null,a)-akt.t)}}\n"
    "vw=w;zb=t})();\n"
    "D.lies=function(){var f=document.querySelector('.dv-flaeche'),r={n:nr,to:Math.round(performance.timeOrigin),sz:0,f:0,fi:fin},R=Math.round;if(!f)return r;var l=seiten(f),p=f.clientWidth-16;r.sz=f.querySelectorAll('.dv-seite').length;if(!l.length)return r;\n"
    "var m=mass(l[0]),e=m.c&&ruf.get(m.c);r.s=l[0].s;r.z=R(l[0].b.width/p*100);r.f=m.ok&&e&&jetzt()-e.l>700&&!fin?1:0;r.kn=[].filter.call(document.querySelectorAll('.dv-zoom button'),function(k){return k.getBoundingClientRect().width>0}).length;\n"
    "if(akt){var k=akt.k[akt.s]||{},g=k.m||{},x=function(v){return v>=0?R(v-akt.t):-1};r.a={n:akt.n,st:akt.st,s:akt.s,ms:R(akt.ms),al:R(akt.al),ab:akt.ab||0,t:R(akt.t),ge:R(akt.t-akt.g0),ha:R(akt.ha),z:R(akt.w/p*100),\n"
    "gw:x(k.gw),ef:x(k.ef),pa:x(k.pa),lf:k.lf>0?x(k.lf):-1,g:g.g||0,cb:g.c?g.c.width:0,ch:g.c?g.c.height:0,pb:R(g.pb||0),ph:R(g.ph||0)}}return r}})()";

// Tabelle und Knöpfe in den Zeilen einer Antwort, dazu Titel und «‹» oben (30.12.2026, -RundgangTabelle)
static NSString *const kTabelle =
    @"(function(){if(window.__rgTabelle)return;var Q=window.__rgTabelle={};\n"
    "function re(e){if(!e)return null;var b=e.getBoundingClientRect();return b.width>0&&b.height>0?[b.top,b.bottom,b.left,b.right].map(Math.round):null}\n"
    "function alle(s,w){return [].filter.call((w||document).querySelectorAll(s),re)}\n"
    "function ring(e){var a=document.activeElement;if(!a||!e||!(a===e||a.contains(e)))return 0;var c=getComputedStyle(a);return a.matches(':focus-visible')&&c.outlineStyle!=='none'&&parseFloat(c.outlineWidth)>0?1:0}\n"
    "function da(e){var b=e.getBoundingClientRect(),c=getComputedStyle(e);return b.top<220&&c.visibility!=='hidden'&&+c.opacity>0.1&&[0.12,0.5,0.88].some(function(x){return [0.2,0.5,0.8].some(function(y){var d=document.elementFromPoint(b.left+b.width*x,b.top+b.height*y);return !!d&&(e.contains(d)||d===e)})})}function wort(e){var r=document.createRange();r.selectNodeContents(e);var b=r.getBoundingClientRect();return b.width>0&&b.height>0?[b.top,b.bottom,b.left,b.right].map(Math.round):null}\n"
    "Q.lies=function(){var r={};\n"
    "r.kn=alle('.genui-item__knopf,.genui-kompakt__knoepfe .genui-btn,.genui-card .genui-btn').map(function(k){var c=getComputedStyle(k),l=re(k);return {t:k.textContent.trim().slice(0,30),l:l,s:parseFloat(c.fontSize),h:c.backgroundColor,f:c.color,g:c.boxShadow!=='none'?1:0,r:ring(k)}}).slice(0,8);\n"
    "var T=alle('.tabelle-mass').pop();if(T){r.ka=T.hasAttribute('data-karten')?1:0;r.ze=T.querySelectorAll('tbody tr').length;r.br=alle('td',T).filter(function(z){var b=z.getBoundingClientRect();return b.right>innerWidth+1||b.left<-1||z.scrollWidth>z.clientWidth+1}).length;var g=alle('.tabelle-ganz,[aria-label=\"Tabelle vergr\\u00f6ssern\"]',T)[0];r.gr=re(g);r.gn=g?(g.getAttribute('aria-label')||g.textContent).trim():'';if(r.gr){var gm=document.elementFromPoint((r.gr[2]+r.gr[3])/2,(r.gr[0]+r.gr[1])/2);r.gf=gm&&g.contains(gm)?1:0}}\n"
    "var B=alle('.chat-table-blatt .m2-blatt__flaeche').pop()||alle('.m2-blatt__flaeche').filter(function(b){return b.querySelector('.chat-table-scroll')}).pop();r.bo=B?1:0;if(B){var s=B.querySelector('.chat-table-scroll');r.bl=re(B);r.sc=re(s);if(s){r.st=Math.round(s.scrollTop);r.sl=Math.round(s.scrollLeft);r.sh=s.scrollHeight-s.clientHeight;r.sw=s.scrollWidth-s.clientWidth;var z=s.querySelectorAll('tr')[1];r.z1=z&&re(z.cells[0]);r.z2=z&&re(z.cells[1])}r.ri=[].some.call(B.querySelectorAll('button'),ring)?1:0;r.bk=alle('button',B).map(function(k){return {n:(k.getAttribute('aria-label')||k.textContent).trim().slice(0,30),l:re(k)}}).slice(0,6);var t=alle('.m2-blatt__titel',B)[0];if(t){var w=wort(t),q=t.getBoundingClientRect(),g=[0.1,0.5,0.9].every(function(x){var d=document.elementFromPoint(w[2]+(w[3]-w[2])*x,(w[0]+w[1])/2);return !!d&&(t.contains(d)||d.contains(t))});r.tt={t:t.textContent.trim().slice(0,40),l:w,g:g?1:0,ab:t.scrollWidth>t.clientWidth+1||w[2]<q.left-1||w[3]>q.right+1?1:0}}}\n"
    "r.ti=alle('h1,h2,.m2-blatt__titel,.m2-kopf__titel,.m2-kopf__titelmenue,.gck-name,.sdk-kapsel').filter(function(e){return !e.closest('.sr-only,[inert]')&&da(e)}).map(function(e){return {t:e.textContent.trim().slice(0,30),l:wort(e)}}).filter(function(e){return e.t&&e.l}).slice(0,6);\n"
    "r.zu=alle('[aria-label^=\"Zur\\u00fcck\"]').filter(da).map(re).slice(0,3);return r}})()";

// Kante neben der Tastatur (29.12.2026, -RundgangKante): letzte Zeile je Ort (Zahl, Unterkante, Rest bis zum Ende), Feld, Tastatur
static NSString *const kKante =
    @"(function(){if(window.__rgKante)return;var Q=window.__rgKante={};\n"
    "function sicht(l){return [].slice.call(document.querySelectorAll(l)).filter(function(e){var b=e.getBoundingClientRect();return b.height>0&&b.width>0})}\n"
    "function rest(e){for(var p=e;p;p=p.parentElement)if(p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(getComputedStyle(p).overflowY))return Math.round(p.scrollHeight-p.clientHeight-p.scrollTop);return -1}\n"
    "function lage(l){var z=sicht(l),e=z[z.length-1];if(!e)return null;var v=window.visualViewport?visualViewport.offsetTop:0;return [z.length,Math.round(e.getBoundingClientRect().bottom-v),rest(e)]}\n"
    "function re(e){if(!e)return null;var b=e.getBoundingClientRect(),v=window.visualViewport?visualViewport.offsetTop:0;return b.width>0&&b.height>0?[b.top-v,b.bottom-v,b.left,b.right].map(Math.round):null}\n"
    "Q.dp=function(){var d=document.querySelector('.dp-dropdown-portal'),g=[].slice.call(document.querySelectorAll('.gla-liste')).filter(re).pop(),s=getComputedStyle(document.documentElement),px=function(n){return Math.round(parseFloat(s.getPropertyValue(n))||0)},o={li:re(g),ra:[px('--safe-top'),innerHeight-Math.max(px('--safe-bottom'),px('--vv-obstruction-bottom'))]};\n"
    "if(!d)return o;var c=getComputedStyle(d),h=new Date().getDate();o.ka=re(d);o.mo=(d.querySelector('.dp-month-label')||{}).textContent||'';\n"
    "var t=[].slice.call(d.querySelectorAll('button.dp-day'));o.ta=[t.length,t.filter(function(b){return b.disabled}).length,t.filter(function(b){return !b.disabled&&+b.textContent<h}).length];\n"
    "o.ze=(d.querySelector('.dp-time-section')||{}).textContent||'';o.na=d.querySelector('input[type=time]')?1:0;o.gr=(c.backgroundColor+' '+(c.backdropFilter||c.webkitBackdropFilter||'')+' '+c.opacity).slice(0,90);o.ro=d.scrollHeight>d.clientHeight+2?1:0;return o};\n"
    "var hz={k:0,t:0};function kbAn(){return document.documentElement.dataset.kbOpen==='true'}\n"
    "new MutationObserver(function(){var d=document.querySelector('.m2-halte');if(d&&!hz.k){hz={k:performance.now(),t:0,o:kbAn()?1:0}}else if(!d&&hz.k&&hz.w){hz={k:0,t:0}}if(hz.k&&!hz.t&&!kbAn())hz.t=performance.now();if(d&&hz.k)hz.w=1}).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-kb-open']});\n"
    "Q.ha=function(){var z=[].slice.call(document.querySelectorAll('.mail-list-panel .mail-row')).map(re).filter(function(r){return r&&r[1]>0&&r[0]<innerHeight}),m=[].slice.call(document.querySelectorAll('[role=menu]')).filter(re).pop(),a=m&&m.contains(document.activeElement)?document.activeElement:null,c=a&&getComputedStyle(a);return {fr:a?(a.textContent||'').trim().slice(0,24)+': '+(a.matches(':focus-visible')?'focus-visible, ':'')+'outline '+c.outlineStyle+' '+c.outlineWidth:'',ri:c&&c.outlineStyle!=='none'&&parseFloat(c.outlineWidth)>0?1:0,zr:z.map(function(r){return r[0]+' '+r[1]}).join(','),ka:re(document.querySelector('.m2-halte__karte')),ko:re(document.querySelector('.mail-halten__oben')),me:re(m),ro:m&&m.scrollHeight>m.clientHeight+2?1:0,of:document.querySelector('.mail-detail-container.visible')?1:0,vo:hz.o||0,ms:hz.k?(hz.t?Math.round(hz.t-hz.k):-1):-2}};\n"
    "Q.lies=function(){var f=document.activeElement,b=f&&f.getBoundingClientRect(),v=window.visualViewport?visualViewport.offsetTop:0,k=document.querySelector('.chat-main > .chat-input-area .chat-input-container')||document.querySelector('.chat-input-area');return {\n"
    "ml:lage('.mail-list-panel .mail-row'),pz:lage('.m2-wisch'),ch:lage('.chat-messages .chat-message'),\n"
    "bl:lage('.m2-blatt .m2-blatt__flaeche'),dp:Q.dp(),ha:Q.ha(),fe:b?[Math.round(b.top-v),Math.round(b.bottom-v)]:null,ce:k?[Math.round(k.getBoundingClientRect().top-v),Math.round(k.getBoundingClientRect().bottom-v)]:null,\n"
    "kb:document.documentElement.dataset.kbOpen==='true'?1:0,ko:Math.round(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb-offset-global'))||0)}}})();\n";

// Seite «Automatisch» (29.12.2026, -RundgangAuto): 15 erfundene Aufträge; Testen, Pausieren, Fortsetzen, Löschen, Lesen und Einrichten
// beantwortet das Skript selbst und zählt (te, pa, fo, lo, li, ei), jedes andere Schreiben ist gesperrt (ge); misst Zeile, Blatt und Pfeil
static NSString *const kAuto =
    @"(function(){if(window.__rgAuto)return;var W=window.__rgAuto={te:0,pa:0,fo:0,lo:0,li:0,ei:0,ge:0,mx:0};\n"
    "var echt=window.fetch.bind(window),H=3600000,T=24*H;\n"
    "function j(o,s,ms){return new Promise(function(f){setTimeout(function(){f(new Response(JSON.stringify(o),{status:s||200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))},ms||150)})}\n"
    "function vor(ms){return new Date(Date.now()-ms).toISOString()}\n"
    "function um(tage,h,m){var d=new Date();d.setDate(d.getDate()+tage);d.setHours(h,m||0,0,0);return d}\n"
    "function id(n){return '00000000-0000-4000-8000-0000000a0a'+('0'+n).slice(-2)}\n"
    "var BERICHT='Drei Rechnungen sind offen, zusammen CHF 4820.\\n\\n- Muster AG, CHF 2100, seit 12 Tagen fällig\\n- Beispiel GmbH, CHF 1770, fällig am Freitag\\n- Garten Nord, CHF 950, fällig nächste Woche\\n\\nMuster AG hat auf die erste Erinnerung nicht geantwortet. (Alles erfunden.)';\n"
    "function lauf(ms,text,status){return {at:vor(ms),status:status||'ok',ausgang:status==='error'?'fehler':status==='skipped'?null:'fertig',summary:text,freigaben:0,notsperre:false}}\n"
    "function auf(n,titel,wann,tage,h,mehr){var a={id:id(n),kind:'auftrag',titel:titel,anweisung:'Stelle zusammen, was dazu ansteht, und berichte in wenigen Sätzen. (Erfunden.)',ausloeser:'zeitplan',wann:wann,frequency:'weekly',hour:h,minute:0,weekday:um(tage,h).getDay(),einmalAm:null,trigger_kind:'schedule',aktiv:true,erledigt:false,webhookBereit:false,naechsterLauf:um(tage,h).toISOString(),letzterLauf:lauf((7-tage)*T,'Nichts Dringendes. (Erfunden.)'),botId:null};for(var k in mehr||{})a[k]=mehr[k];return a}\n"
    "var P={aktiv:false,naechsterLauf:null};function fertig(tage){var d=um(-tage,9);return {aktiv:false,erledigt:true,naechsterLauf:null,frequency:'once',einmalAm:d.toISOString().slice(0,10),letzterLauf:lauf(tage*T,'Erledigt. (Erfunden.)')}}\n"
    "var L=[auf(1,'Offene Rechnungen','donnerstags um 07:00',2,7,{letzterLauf:lauf(2*H,BERICHT)}),\n"
    "auf(2,'Wochenplan','montags um 08:00',3,8),auf(3,'Tagesstart zusammenstellen','täglich um 07:00',1,7,{frequency:'daily',weekday:null}),auf(4,'Offerten nachfassen, die länger als zwei Wochen offen sind','mittwochs um 09:00',4,9),\n"
    "auf(5,'Lagerbestand prüfen','freitags um 16:00',5,16),auf(6,'Newsletter vorbereiten','dienstags um 10:00',6,10),auf(7,'Bewertungen lesen','samstags um 09:00',4,11),\n"
    "auf(8,'Spesen sortieren','freitags um 14:00',5,14,P),auf(9,'Messestand Bern vorbereiten','montags um 09:00',3,9,P),\n"
    "auf(10,'An die Offerte erinnern','einmal',1,9,fertig(3)),auf(11,'Sitzung vorbereiten','einmal',1,9,fertig(5)),auf(12,'Geschenk bestellen','einmal',1,9,fertig(8)),auf(13,'Vertrag prüfen','einmal',1,9,fertig(12)),auf(14,'Reise buchen','einmal',1,9,fertig(15)),auf(15,'Steuern ablegen','einmal',1,9,fertig(20))];\n"
    "function finde(x){return L.filter(function(a){return a.id===x})[0]}\n"
    "function laeufe(a){var l=a.letzterLauf,z=[];if(!l)return z;for(var n=0;n<7;n++){var e=n?lauf(Date.now()-new Date(l.at)+n*7*T,n===2?null:n===4?'Es gab nichts zu tun. (Erfunden.)':'Bericht der Woche '+(52-n)+', erfunden. Zwei Rechnungen waren offen.',n===2?'error':'ok'):Object.assign({},l);e.id=a.id.slice(0,-4)+'b'+n+a.id.slice(-2);e.bis=e.at;e.fehler=n===2?'Die Quelle war nicht erreichbar. (Erfunden.)':null;e.kette=null;z.push(e)}return z}\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=q.pathname,m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase(),x;\n"
    "if(q.origin!==location.origin||p.indexOf('/api/auftraege')!==0)return echt(e,i);\n"
    "var leib={};try{leib=i&&typeof i.body==='string'?JSON.parse(i.body):{}}catch(z){}\n"
    "if(p==='/api/auftraege'&&m==='GET')return echt(e,i).then(function(r){return r.ok?r.json():{}}).catch(function(){return {}}).then(function(o){return j({auftraege:L.map(function(a){return Object.assign({},a)}),bots:o.bots||[],kannAnlegen:true,jetzt:new Date().toISOString()},200,1)});\n"
    "if(p==='/api/auftraege'&&m==='POST'){var s=String(leib.satz||'');if(!leib.kennung){W.li++;return j({art:'gelesen',kennung:new Array(65).join('a'),vorschau:{titel:'Offene Rechnungen melden',wann:'Donnerstags um 07:00',bot:'SPACE Bot',was:'Prüfe, welche Rechnungen offen sind, und melde Kunde, Betrag und Fälligkeit. (Erfunden.)',erstesMal:um(2,7).toISOString(),termin:null,ablage:null,nimmtFirmaOrdnerWeg:null,hindernis:null}},200,2500)}\n"
    "W.ei++;if(!finde(id(20)))L.push(auf(20,'Offene Rechnungen melden','donnerstags um 07:00',2,7,{letzterLauf:null}));return j({art:'eingerichtet',auftragId:id(20)},200,1500)}\n"
    "if((x=p.match(/^\\/api\\/auftraege\\/([0-9a-f-]+)(\\/[a-z]+)?$/))){var a=finde(x[1]);if(!a)return j({error:'Diesen Auftrag gibt es nicht mehr.'},404);\n"
    "if(x[2]==='/laeufe'&&m==='GET')return j({laeufe:laeufe(a)});\n"
    "if(x[2]==='/test'&&m==='POST'){W.te++;a.letzterLauf={at:vor(0),status:'running',ausgang:null,summary:null,freigaben:0,notsperre:false};setTimeout(function(){a.letzterLauf=lauf(0,'Probelauf fertig: zwei Rechnungen sind offen, zusammen CHF 3050. (Erfunden.)');W.tf=1},9000);return j({lauf:{runId:'probe',summary:'Gestartet'}},200,600)}\n"
    "if(!x[2]&&m==='PATCH'){leib.aktiv?W.fo++:W.pa++;a.aktiv=!!leib.aktiv;a.naechsterLauf=a.aktiv?um(3,8).toISOString():null;var k=Object.assign({},a);delete k.letzterLauf;return j({auftrag:k,beendeteLaeufe:0})}\n"
    "if(!x[2]&&m==='DELETE'){W.lo++;L=L.filter(function(b){return b!==a});return j({ok:true})}}\n"
    "if(m==='GET')return echt(e,i);W.ge++;return j({error:'Im Rundgang gesperrt.'},400)\n"
    "}catch(z){W.ge++;W.x=String(z).slice(0,60);return j({error:'Im Rundgang gesperrt.'},400)}};\n"
    "function re(k){if(!k)return null;var b=k.getBoundingClientRect();return b.width>0&&b.height>0?[Math.round(b.top),Math.round(b.bottom),Math.round(b.left),Math.round(b.right)]:null}\n"
    "function eins(s,w){return (w||document).querySelector(s)}\n"
    "W.lies=function(){var r={};for(var k in W)if(typeof W[k]!=='function')r[k]=W[k];\n"
    "var o=[].filter.call(document.querySelectorAll('.auh-tat[aria-hidden=false]'),re)[0];r.of=o?(o.classList.contains('auh-tat--links')?'links ':'rechts ')+o.dataset.art:'';r.ot=re(o);\n"
    "r.zn=document.querySelectorAll('.auh-zeile').length;r.ab=['aktiv','pausiert','erledigt'].filter(function(a){return re(eins('[data-test=automatisch-'+a+']'))}).length;\n"
    "var bu=eins('[data-test=automatisch-buehne]');r.bu=re(bu);r.bt=bu?(bu.textContent||'').slice(0,90):'';\n"
    "var f=[].filter.call(document.querySelectorAll('.m2-blatt__flaeche'),function(b){return b.getBoundingClientRect().height>40}).pop();r.bl=f?1:0;r.vh=innerHeight;\n"
    "if(f){r.fl=re(f);var n=eins('[data-test=automatisch-neu]',f);r.sc=n?n.dataset.schritt:'';r.sf=re(eins('.bk-satz',f));r.sp=re(eins('.bk-satz__los',f));r.sa=eins('[role=switch]',f)?eins('[role=switch]',f).getAttribute('aria-checked'):'';r.wt=eins('textarea',f)?eins('textarea',f).value.length:-1;\n"
    "r.kf=getComputedStyle(f).getPropertyValue('--platte-bg').trim().slice(0,60);r.lae=f.querySelectorAll('[data-test=auftrag-lauf]').length}\n"
    "var ue=0;(f||document).querySelectorAll('.auh h2,.auh h3,.auh p,.auh button,.auh-zeile span,.auh-blatt h2,.auh-blatt h3,.auh-blatt p,.auh-blatt button').forEach(function(k){if(k.closest('.auh-tat')||k.closest('.sr-only'))return;var b=k.getBoundingClientRect();if(b.width>2&&b.height>2&&(b.right>innerWidth+1||b.left<-1))ue++});r.ue=ue;return r}})()\n";

// Grosse Schrift (29.12.2026, -RundgangGross): Freigabe und Dokument erfunden, Schreiben gesperrt (zu zählt); misst Zuschlag,
// seitlich Herausragendes und zu enge Knöpfe im obersten Blatt. Mit -RundgangEntscheid nimmt die Nachstellung ein Ja oder Nein an
// (en), statt es zu sperren; ti: die letzten Fingertipps mit Zeit, Knopf und der Sache, die gerade dasteht (sa)
static NSString *const kGross =
    @"(function(){if(window.__rgGross)return;var Q=window.__rgGross={zu:0,bot:''},E=window.__rgEntscheid,en=[],ti=[];var DOK='00000000-0000-4000-8000-00000000d0c1';\n"
    "function vor(m){return new Date(Date.now()-m*60000).toISOString()}\n"
    "function j(o,s){return Promise.resolve(new Response(JSON.stringify(o),{status:s||200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))}\n"
    "var T='# Offerte Messestand (erfunden)\\n\\nDieser Text ist erfunden und dient nur der Pr\\u00fcfung der Textgr\\u00f6sse.\\n\\n## Leistungen\\n\\n- Aufbau und Abbau des Standes\\n- Beleuchtung und Beschriftung\\n- Betreuung w\\u00e4hrend drei Tagen\\n\\n## Kosten\\n\\n| Position | Betrag |\\n| --- | --- |\\n| Standbau | CHF 4800 |\\n| Beleuchtung | CHF 950 |\\n| Betreuung | CHF 2100 |\\n\\nDie Offerte gilt dreissig Tage. \\u00c4nderungen am Umfang werden vorher besprochen.';\n"
    "function brief(id,name,m){return {id:id,kind:'mail_reply',title:'Antwort an '+name+' (erfunden)',summary:null,created_at:vor(m),expires_at:null,bot_id:'postino',run_id:null,dauerhaft_erlaubbar:true,action_name:'GMAIL_SEND_EMAIL',payload:{to:name.toLowerCase()+'@example.com',subject:'Re: Anfrage zum Messestand in Bern',body:'Guten Tag '+name+'\\n\\nGerne best\\u00e4tige ich den Termin am Donnerstag um 14 Uhr. Die Unterlagen bringe ich mit.\\n\\nFreundliche Gr\\u00fcsse'}}}\n"
    "function sache(){var h=[].slice.call(document.querySelectorAll('[role=dialog] h2')).pop();return h?h.textContent.trim().slice(0,60):''}\n"
    "if(E)document.addEventListener('pointerdown',function(e){var k=e.target.closest&&e.target.closest('button');ti.push({t:Math.round(e.timeStamp),k:k?(k.getAttribute('aria-label')||k.textContent).trim().slice(0,24):'',s:sache()});if(ti.length>6)ti.shift()},true);\n"
    "Q.lies=function(){var b=[].slice.call(document.querySelectorAll('.m2-blatt__flaeche')).filter(function(e){return e.getBoundingClientRect().height>40}),w=b[b.length-1]||document.body,ue=0,ab=0,wo=[];[].slice.call(w.querySelectorAll('h1,h2,h3,p,button,a,span,dt,dd,label,input,textarea')).forEach(function(e){if(e.closest('[inert],.sr-only'))return;var r=e.getBoundingClientRect();if(r.width<2||r.height<2||r.bottom<0||r.top>innerHeight)return;if(r.right>innerWidth+1||r.left<-1){ue++;wo.push('breit '+(e.getAttribute('aria-label')||e.textContent).trim().slice(0,24))}if(e.tagName==='BUTTON'&&e.scrollWidth>e.clientWidth+1){ab++;wo.push('eng '+(e.getAttribute('aria-label')||e.textContent).trim().slice(0,24)+' '+e.scrollWidth+'/'+e.clientWidth)}});\n"
    "return {dt:Math.round(parseFloat(document.documentElement.style.getPropertyValue('--m2-dt'))||0),ue:ue,ab:ab,wo:wo.slice(0,8).join(', '),bl:b.length,bot:Q.bot,zu:Q.zu,ej:E?1:0,en:en,ti:ti,sa:E?sache():''}};\n"
    "var echt=window.fetch.bind(window);\n"
    "if(window.__rgGrossBot)setTimeout(function(){echt('/api/team',{credentials:'same-origin'}).then(function(r){return r.json()}).then(function(o){var l=Array.isArray(o)?o:o.bots||o.team||[];Q.bot=(l[0]&&l[0].id)||''}).catch(function(){})},1500);\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=q.pathname,m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();if(q.origin!==location.origin)return echt(e,i);\n"
    "if(p.indexOf('/api/approvals')===0||p.indexOf('/api/artifacts/'+DOK)===0){if(E&&m==='POST'&&/^\\/api\\/approvals\\/a[12]$/.test(p)){var w={};try{w=JSON.parse((i&&i.body)||'{}')}catch(x){}en.push(p.slice(-2)+' '+w.decision);return j({ok:true,status:w.decision==='reject'?'rejected':'approved',message:'Nachgestellt.'})}if(m!=='GET'){Q.zu++;return j({error:'Im Rundgang gesperrt.'},400)}\n"
    "if(p==='/api/approvals')return j({approvals:[brief('a1','Anna',20),brief('a2','Bruno',40)].filter(function(x){return !en.some(function(e){return e.indexOf(x.id)===0})}),ergebnisse:[],stapel:[],faellig:[],runs:[],bots:{postino:{name:'Postino',figur:'postfach'}}});\n"
    "if(p==='/api/artifacts/'+DOK)return j({artifact:{id:DOK,type:'markdown',title:'Offerte Messestand (erfunden)',content:T,language:null,updated_at:vor(5),created_at:vor(9),meta:{},conversation_id:null,schreibbar:false}})}\n"
    "}catch(x){}return echt(e,i)}})()\n";

// Runde 740 (29.12.2026, -RundgangRunde): 14 erfundene Pendenzen, auf Wunsch ein zweiter Kalender, der später antwortet oder abbricht.
// Erledigen und Löschen bleiben hier und zählen (er, lo); mx: grösste Bewegung einer Zeile zur Seite seit dem Aufsetzen
static NSString *const kRunde =
    @"(function(){if(window.__rgRunde)return;var Q=window.__rgRunde={er:0,lo:0,an:0,mx:0,tx:0};\n"
    "function tag(d,h,m){var x=new Date();x.setDate(x.getDate()+d);x.setHours(h,m||0,0,0);return x}\n"
    "function datum(d){var x=tag(d,12);return x.getFullYear()+'-'+('0'+(x.getMonth()+1)).slice(-2)+'-'+('0'+x.getDate()).slice(-2)}\n"
    "var P=[];for(var n=1;n<=14;n++)P.push({id:'00000000-0000-4000-8000-0000000000'+('0'+n).slice(-2),titel:'Pendenz '+('0'+n).slice(-2)+' (erfunden)',wer:'Ich',aus:null,ausMail:false,faellig:datum(6+n),uhrzeit:null,status:'open',erledigtAm:null,notiz:null,zitat:null,zeitmarke:null,eigen:true,alsTodo:false,amZug:true});\n"
    "var G='googlecalendar',O='outlook';\n"
    "function t(id,titel,d,h,k,auch){var s=tag(d,h),e={id:id,provider:k,konto:k,title:titel+' (erfunden)',start:s.toISOString(),end:new Date(s.getTime()+2700000).toISOString(),isAllDay:false,allDay:false,attendees:[]};if(auch)e.auchIn=auch;return e}\n"
    "var A=[t('ev-a1','Schnell Eins',1,8,G),t('ev-beide','In beiden Kalendern',1,10,G),t('ev-a2','Schnell Zwei',1,12,G)],B=[t('ev-b1','Langsam Eins',1,15,O),t('ev-b2','Langsam Zwei',2,9,O)],weg={};\n"
    "function da(l){return l.filter(function(e){return !weg[e.id]})}\n"
    "function j(o,s){return Promise.resolve(new Response(JSON.stringify(o),{status:s||200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))}\n"
    "function strom(){var k=new TextEncoder(),erst=JSON.stringify({zwischenstand:true,events:da(A),offen:[O]})+'\\n',alle=da(A).map(function(e){return e.id==='ev-beide'?Object.assign({},e,{auchIn:[O]}):e}).concat(da(B)),zwei=JSON.stringify({events:alle,connected:true,metadata:{}})+'\\n',ab=window.__rgRundeAbbruch,ms=window.__rgRundeWarten||9000;\n"
    "Q.an++;return new Promise(function(fertig){setTimeout(function(){fertig(new Response(new ReadableStream({start:function(c){c.enqueue(k.encode(erst));Q.t1=Date.now();setTimeout(function(){Q.t2=Date.now();if(ab){c.error(new TypeError('Load failed'));return}c.enqueue(k.encode(zwei));c.close()},ms)}}),{status:200,headers:{'Content-Type':'application/x-ndjson; charset=utf-8'}}))},1500)})}\n"
    "function zeilen(){return [].slice.call(document.querySelectorAll('.m2-wisch'))}\n"
    "function lage(w){var i=w.querySelector('.m2-wisch__inhalt');return i?Math.round(i.getBoundingClientRect().left-w.getBoundingClientRect().left):0}\n"
    "function bild(){requestAnimationFrame(bild);zeilen().forEach(function(w){var x=Math.abs(lage(w));if(x>Q.mx)Q.mx=x})}requestAnimationFrame(bild);\n"
    "document.addEventListener('touchstart',function(e){Q.mx=0;Q.tx=e.touches[0]?Math.round(e.touches[0].clientX):-1},true);\n"
    "setInterval(function(){var da=(document.body?document.body.innerText||'':'').indexOf('liess sich nicht laden')>=0;if(da){Q.me=(Q.me||0)+1;if(!Q.ms&&Q.t2)Q.ms=Date.now()-Q.t2}},250);\n"
    "Q.lies=function(){return {me:Q.me||0,ms:Q.ms||0,er:Q.er,lo:Q.lo,an:Q.an,mx:Q.mx,tx:Q.tx,zn:zeilen().length,of:document.querySelectorAll('.m2-wisch[data-offen]').length,t1:Q.t1?1:0,t2:Q.t2?1:0,bl:document.querySelector('.m2-blatt .m2-blatt__flaeche')?1:0,off:P.filter(function(p){return p.status==='open'}).length}};\n"
    "var echt=window.fetch.bind(window);\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=decodeURIComponent(q.pathname),m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();if(q.origin!==location.origin)return echt(e,i);\n"
    "if(p==='/api/m2/steno/pendenzen'){var fertig=q.searchParams.get('ansicht')==='erledigt',z=P.filter(function(x){return (x.status==='done')===fertig});return j({zeilen:z,offen:P.filter(function(x){return x.status==='open'}).length})}\n"
    "var r=p.match(/^\\/api\\/(?:pendenzen\\/|todos\\/pendenz:)([0-9a-f-]+)$/);if(r&&m!=='GET'){var b={};try{b=JSON.parse((i&&i.body)||'{}')}catch(x){}P.forEach(function(x){if(x.id===r[1]&&b.status){x.status=b.status==='done'||b.status==='erledigt'?'done':'open';x.erledigtAm=x.status==='done'?new Date().toISOString():null;if(x.status==='done')Q.er++}});return j({success:true})}\n"
    "if(window.__rgRundeKalender){if(p==='/api/calendar/konten')return j({kalender:[{schluessel:G,provider:'google',name:'Kalender eins (erfunden)',adresse:'lea.muster@example.com'},{schluessel:O,provider:O,name:'Kalender zwei (erfunden)',adresse:'lea@verein.example.com'}],getrennt:[]});\n"
    "if(p==='/api/calendar/events'&&m==='GET')return q.searchParams.get('schritte')==='1'?strom():j({events:da(A).concat(da(B)),connected:true});\n"
    "if(p.indexOf('/api/calendar/events/')===0&&m==='DELETE'){Q.lo++;weg[p.split('/').pop()]=1;return j({success:true})}\n"
    "if(p.indexOf('/api/calendar/')===0&&m!=='GET')return j({success:true})}\n"
    "}catch(x){}return echt(e,i)}})()\n";

// Offene Mail im Querformat (28.12.2026, -RundgangQuer): Lage und Deckkraft samt Eltern; Ränder und Glas der Knöpfe auf Wunsch aus
static NSString *const kQuer =
    @"(function(){if(window.__rgQuer)return;var G='.mail-action-btn,.mo-leiste button',Q=window.__rgQuer={t:0,gz:-1,vs:'?'};\n"
    "function stil(id,text){if(document.getElementById(id))return;var e=document.createElement('style');e.id=id;e.textContent=text;(document.head||document.documentElement).appendChild(e)}\n"
    "function knoepfe(){stil('rg-knoepfe','html:not(#a):not(#b):not(#c):not(#d) :is(.mail-action-btn,.mo-leiste button){-webkit-backdrop-filter:none!important;backdrop-filter:none!important}')}\n"
    "function raender(){stil('rg-raender','html:not(#a):not(#b):not(#c):not(#d) .seiten-raender--mail{display:none!important}')}\n"
    "function vorher(){if(window.__rgKnoepfeAus)knoepfe();if(window.__rgRaenderAus)raender()}\n"
    "document.addEventListener('DOMContentLoaded',vorher);\n"
    "fetch('/api/version',{cache:'no-store'}).then(function(r){return r.json()}).then(function(o){Q.vs=String(o&&o.sha||'?').slice(0,9)}).catch(function(){Q.vs='fehlt'});\n"
    "var G0=[];function mass(){G0.push((Q.t?Date.now()-Q.t:0)+':'+innerWidth+'x'+innerHeight);if(G0.length>8)G0.splice(1,1)}mass();\n"
    "window.addEventListener('resize',function(){if(innerWidth>innerHeight&&!Q.t)Q.t=Date.now();mass()});\n"
    "Q.spaeter=function(){if(!window.__rgKnoepfeSpaeter||Q.gz>=0)return;knoepfe();Q.gz=Date.now()-Q.t};\n"
    "function deck(e){var o=1;while(e&&e.nodeType===1){var s=getComputedStyle(e);o*=parseFloat(s.opacity);if(s.visibility!=='visible'||s.display==='none')o=0;e=e.parentElement}return Math.round(o*100)/100}\n"
    "function filter(e){var s=getComputedStyle(e);return (s.webkitBackdropFilter||s.backdropFilter||'none')==='none'?0:1}\n"
    "function r(e){var b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)]}\n"
    "Q.lies=function(){var o={vs:Q.vs,w:innerWidth,h:innerHeight,gz:Q.gz,t0:Q.t,gr:G0.join(' '),na:window.__rgNativ||'?',k:[]},c=document.querySelector('.mail-detail-container.visible');\n"
    "if(!c){[].forEach.call(document.querySelectorAll('button,a'),function(b){var m=r(b),v=b.querySelector('svg');if(!v||m[2]<30||m[3]<30||m[1]<-20||m[1]>90||m[0]<0||m[0]>innerWidth||!deck(b))return;o.k.push({a:'oben',r:m,d:deck(b),s:r(v),sd:deck(v),f:filter(b)})});return o}\n"
    "[].forEach.call(c.querySelectorAll('.mail-detail-close-btn,.mail-action-btn,.mo-leiste button'),function(b){var m=r(b);if(m[2]<8||m[3]<8)return;var v=b.querySelector('svg'),q=v?r(v):null;\n"
    "o.k.push({a:b.closest('.mo-leiste')?'unten':'oben',r:m,d:deck(b),s:q,sd:v?deck(v):-1,f:filter(b)})});\n"
    "var a=document.querySelectorAll('.seiten-raender--mail'),z=0,y=0;[].forEach.call(a,function(e){if(e.getBoundingClientRect().height>0&&getComputedStyle(e).display!=='none'){z++;[e].concat([].slice.call(e.querySelectorAll('*'))).forEach(function(x){y+=filter(x)})}});o.ra=z;o.rf=y;\n"
    "var f=c.querySelector('iframe.mail-email-iframe');if(f){o.t=r(f);o.td=deck(f);try{var d=f.contentDocument.body;o.tl=(d.innerText||'').length}catch(x){o.tl=-1}}\n"
    "var h=c.querySelector('.mail-detail-subject,h1,h2');if(h){o.b=r(h);o.bd=deck(h)}return o}})()\n";

// Gegenprobe «Text der offenen Mail fehlt» (28.12.2026, -RundgangMailtext): Stand der Seite laut /api/version und vom Rahmen
// der Mail nur Zahlen und Stilwerte: Länge des Texts, Höhen, Deckkraft, laufende Übergänge, Eltern bis zum Rollbereich
static NSString *const kMailtext =
    @"(function(){if(window.__rgText)return;var T=window.__rgText={vs:'?'};\n"
    "fetch('/api/version',{cache:'no-store'}).then(function(r){return r.json()}).then(function(o){T.vs=String(o&&o.sha||'?').slice(0,9)}).catch(function(){T.vs='fehlt'});\n"
    "function stil(e){var s=getComputedStyle(e),r=e.getBoundingClientRect(),m=s.maskImage||s.webkitMaskImage||'none';\n"
    "return e.tagName.toLowerCase()+'.'+String(e.className||'').split(' ').slice(0,2).join('.')+' h'+Math.round(r.height)+' o'+s.opacity+(s.visibility!=='visible'?' '+s.visibility:'')+(m!=='none'?' maske':'')+(s.transform!=='none'?' t:'+s.transform.slice(0,40):'')+(s.filter!=='none'?' filter':'')+(s.contentVisibility&&s.contentVisibility!=='visible'?' cv:'+s.contentVisibility:'')+(s.willChange!=='auto'?' wc:'+s.willChange:'')}\n"
    "T.lies=function(){var r={vs:T.vs,ho:location.host.split('.')[0]},f=document.querySelector('.mail-detail-container.visible iframe.mail-email-iframe');if(!f){r.da=0;return r}\n"
    "r.da=1;r.so=f.style.opacity;r.sh=f.style.height;r.an=f.getAnimations?f.getAnimations().map(function(a){return (a.transitionProperty||'?')+' '+a.playState+' '+Math.round(a.currentTime||0)}).join(', '):'?';\n"
    "try{var d=f.contentDocument,b=d&&d.body;r.rs=d?d.readyState:'kein Dokument';r.tl=b?(b.innerText||'').length:-1;r.dh=b?b.scrollHeight:-1;r.fa=b?d.defaultView.getComputedStyle(b).color:'?'}catch(x){r.rs='gesperrt'}\n"
    "var k=[],e=f;while(e&&e!==document.body&&k.length<12){k.push(stil(e));if(e!==f&&/auto|scroll/.test(getComputedStyle(e).overflowY))break;e=e.parentElement}r.k=k.join(' < ');return r}})()\n";

// Verlauf (-RundgangVerlauf, Weg 74): jeder Schritt mit Zeit in 0.1 s. + push, = replace, < zurück, g go, p popstate, k Tipp auf «‹»,
// f Finger auf/ab. Nur Pfade ohne Abfrage.
static NSString *const kVerlauf =
    @"(function(){if(window.__rgVl)return;var V=window.__rgVl=[];\n"
    "function w(a,u){var p='';try{p=u===undefined?location.pathname:new URL(String(u),location.href).pathname}catch(x){}V.push(Math.round(performance.now()/100)+a+p);if(V.length>24)V.shift()}\n"
    "var H=History.prototype;[['pushState','+'],['replaceState','=']].forEach(function(z){var o=H[z[0]];H[z[0]]=function(d,t,u){w(z[1],u==null?undefined:u);return o.apply(this,arguments)}});\n"
    "[['back','<'],['go','g']].forEach(function(z){var o=H[z[0]];H[z[0]]=function(){w(z[1]);return o.apply(this,arguments)}});\n"
    "addEventListener('popstate',function(){w('p')},true);\n"
    "addEventListener('touchstart',function(){w('f1')},true);addEventListener('touchend',function(){w('f0')},true);\n"
    "addEventListener('click',function(e){var b=e.target&&e.target.closest&&e.target.closest('[aria-label^=\"Zurück\"]');w(b?'k':'t')},true)})()\n";

static NSString *const kStart =
    @"(function(){if(window.__rgStart)return;var S=window.__rgStart={of:0,ga:0},echt=window.fetch;\n"
    "window.fetch=function(){S.of++;S.ga++;var w=echt.apply(window,arguments);function zu(){S.of--}w.then(zu,zu);return w};\n"
    "function ort(u){try{var q=new URL(u,location.href);if(q.origin!==location.origin)return 'fremde Adresse';var p=q.pathname;if(p.indexOf('/_next/static/')===0)return '/_next/static/*.'+p.split('.').pop().slice(0,5).replace(/[^a-z0-9]/g,'');if(p.indexOf('/_next/')===0)return '/_next/*';\n"
    "return p.split('/').slice(0,5).map(function(t){return /^[a-z][a-z_-]{0,24}$/.test(t)||t===''?t:'*'}).join('/')}catch(x){return '?'}}\n"
    "S.lies=function(){var n=performance.getEntriesByType('navigation')[0]||{},f=performance.getEntriesByName('first-contentful-paint')[0],l=performance.getEntriesByType('resource'),e=n.loadEventEnd||performance.now(),z=null,g=null;\n"
    "l.forEach(function(r){if(r.responseEnd>0&&r.responseEnd<=e&&(!z||r.responseEnd>z.responseEnd))z=r;if(r.responseEnd>0&&(!g||r.duration>g.duration))g=r});\n"
    "function m(x){return Math.round(x||0)}\n"
    // ol/on: Stylesheets und Skripte des Dokuments, die noch nicht fertig geladen sind (Dateinamen des Baus); ca: Dateien ohne Bytes aus dem Netz
    "var fertig={},ol=[],ca=0;l.forEach(function(r){if(r.responseEnd>0){fertig[r.name]=1;if(r.transferSize===0&&r.decodedBodySize>0)ca++}});\n"
    "[].forEach.call(document.querySelectorAll('link[rel=stylesheet],script[src]'),function(x){var u=x.href||x.src,q;try{q=new URL(u,location.href)}catch(y){return}if(q.origin===location.origin&&!fertig[q.href]&&ol.indexOf(q.pathname)<0)ol.push(q.pathname)});\n"
    "function datei(p){return p.indexOf('/_next/static/')===0?p.split('/').pop().slice(-28):ort(p)}\n"
    "return {ol:ol.slice(0,6).map(datei).join(' '),on:ol.length,ca:ca,gn:g?datei(new URL(g.name,location.href).pathname):'',gt:g?m(g.transferSize):-1,to:m(performance.timeOrigin),p:ort(location.href),rs:document.readyState,ih:innerHeight,q:m(n.requestStart),a:m(n.responseStart),ae:m(n.responseEnd),dc:m(n.domContentLoadedEventEnd),lo:m(n.loadEventEnd),fc:f?m(f.startTime):-1,rz:l.length,of:S.of,ga:S.ga,zw:z?ort(z.name):'',ze:z?m(z.responseEnd):-1,gw:g?ort(g.name):'',gd:g?m(g.duration):-1}}})()\n";

static BOOL mitMailtext = NO;
static BOOL mitBlatt = NO;
static BOOL mitQuer = NO;
static BOOL mitRunde = NO;
static BOOL mitAuto = NO;
static BOOL mitTermin = NO;
static BOOL mitGross = NO;
static BOOL mitEntscheid = NO;
static BOOL mitKarten = NO;
static BOOL mitOeffnen = NO;
static BOOL mitSchaerfe = NO;
static NSString *clipTeil = nil;
static BOOL mitDruck = NO;
static BOOL mitZug = NO;
static BOOL mitOffen = NO;
static BOOL mitKante = NO;
static BOOL mitTabelle = NO;
static BOOL mitFirma = NO;
static BOOL mitRoll = NO;
static BOOL mitWhats = NO;
static BOOL whatsTabelle = NO;
static BOOL whatsFoto = NO;
static BOOL mitDateien = NO;
static BOOL mitSteno = NO;
static BOOL mitTast = NO;
static BOOL offenSitzungen = NO;
static BOOL mitConto = NO;
static NSString *welleFall = nil;
static BOOL mitSendefigur = NO;
static NSString *schreibFall = nil;
static NSString *kopfFall = nil;
static NSString *sprachFall = nil;
static BOOL zugChats = NO;
static BOOL zugMail = NO;
static BOOL zugPendenz = NO;
static BOOL grossBot = NO;
static BOOL rundeKalender = NO;
static BOOL rundeLang = NO;
static BOOL rundeAbbruch = NO;
static BOOL raenderAus = NO;
static BOOL knoepfeAus = NO;
static BOOL knoepfeSpaeter = NO;
static BOOL mitBereit = NO;
static BOOL mitZeile = NO;
static BOOL zweiKonten = NO;
static BOOL mitSchub = NO;
static BOOL mailLangsam = NO;
static BOOL mitRuhig = NO;
static IMP echtesInit = NULL;
static BOOL mitKalender = NO;
static BOOL mitAntwort = NO;
static BOOL mitAnruf = NO;
static BOOL nurLesen = NO;
static BOOL themaAuto = NO;
static BOOL mitStimme = NO;
static BOOL neuLangsam = NO;
static BOOL glasFarbe = NO;
static BOOL mitHinaus = NO;
static BOOL stimmeTakt = NO;
static BOOL mitStore = NO;
static BOOL mitPostino = NO;
static BOOL mitViel = NO;
static BOOL pilleAlt = NO;
static BOOL langerName = NO;
static BOOL mitVerlauf = NO;
// Spur der letzten Tipps und der offenen Blätter (01.01.2027, immer an): sagt, ob ein Tipp die Seite erreichte. Nur Namen von Knöpfen, nie Adressen
static NSString *const kSpur =
    @"(function(){if(window.__rgSpur)return;var S=window.__rgSpur={l:[]},t0=function(){return Math.round(performance.now())};\n"
    "function merk(a,w){S.l.push([t0(),a,String(w||'').slice(0,28)]);if(S.l.length>14)S.l.shift()}\n"
    "function name(e){var k=e.target&&e.target.closest&&e.target.closest('button,a,[role=button]');return k?(k.getAttribute('aria-label')||k.textContent||'').trim().replace(/\\S+@\\S+/g,'***'):'ohne Knopf'}\n"
    "S.bz=function(){return [].filter.call(document.querySelectorAll('.m2-blatt__flaeche,[role=dialog]'),function(e){var b=e.getBoundingClientRect();return b.height>40&&b.width>40&&b.top<innerHeight-4}).length};\n"
    "addEventListener('pointerdown',function(e){merk('finger',name(e))},true);\n"
    "addEventListener('click',function(e){merk('klick',name(e))},true);\n"
    "addEventListener('popstate',function(){merk('zurueck',location.pathname)},true);\n"
    "var alt=0;setInterval(function(){var n=document.body?S.bz():0;if(n!==alt){merk('blaetter',alt+' auf '+n);alt=n}\n"
    "['__nativeKopf','__nativeNavigate'].forEach(function(k){var f=window[k];if(typeof f!=='function'||f.__rg)return;var h=function(x){merk(k==='__nativeKopf'?'kopf':'tab',x);if(S.tab&&k==='__nativeNavigate')S.tab(x);return f.apply(this,arguments)};h.__rg=1;window[k]=h})},100);\n"
    "S.lies=function(){return {j:t0(),bz:document.body?S.bz():0,l:S.l}}})()";

// Mail, Kalender, Kanäle, Übersicht und Blättern (01.01.2027, -RundgangAlle:<Fall>): leere Seiten, Fehler und Listen erfunden, Zeiten gemessen.
// Liegt ganz aussen, beantwortet nur seine eigenen Wege und lässt den Rest durch
static NSString *const kAlle =
    @"(function(){if(window.__rgAlle)return;var F=String(window.__rgAlleFall||''),W=window.__rgAlle={ge:0,an:0,heil:0};\n"
    "var echt=window.fetch.bind(window),G='googlecalendar';\n"
    "function j(o,s,ms){return new Promise(function(f){setTimeout(function(){f(new Response(JSON.stringify(o),{status:s||200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))},ms||150)})}\n"
    "function vor(h){return new Date(Date.now()-h*3600000).toISOString()}\n"
    "var LEA='Lea Muster <lea.muster@example.com>';\n"
    "function post(art){return ['Offerte Messestand Bern','Termin am Donnerstag','Unterlagen für die Sitzung','Rechnung 2026-118','Danke für das Gespräch','Plan für den Aufbau','Fotos vom Lager','Adresse der Halle','Preisliste 2027','Frage zum Strom','Zusage Hotel','Ablauf am Sonntag','Liste der Helfer','Rückfahrt'].map(function(t,n){var wer=['Anna Beispiel','Peter Probe','Mara Test'][n%3],ad=wer+' <'+wer.toLowerCase().replace(' ','.')+'@example.com>';\n"
    "return {id:'gmail:rg-'+art+'-'+n,threadId:'t-rg-'+art+'-'+n,from:art==='sent'?LEA:ad,to:art==='sent'?ad:LEA,subject:t+' (erfunden)',snippet:'Eine erfundene Mail für den Rundgang, damit die Liste rollt.',date:vor(3+n*9),isUnread:false,hasAttachments:n%4===0,isFromSpaceBot:false,isStarred:false,isForwarded:false,category:'arbeit',triage:'info',classifying:false,konto:'gmail'}})}\n"
    "var KA=[{id:'rg-gmail',channel:'gmail',label:'Büro (erfunden)',identityConfirmed:true},{id:'rg-outlook',channel:'outlook',label:'Verein (erfunden)',identityConfirmed:true},{id:'rg-slack',channel:'slack',label:'Werkstatt (erfunden)',identityConfirmed:true}];\n"
    "function gespraech(k,n){var wer=['Anna Beispiel','Peter Probe','Mara Test','Jan Vorlage'][n%4],mid='m'+n,t=['Aufbau am Sonntag','Offerte für den Stand','Schlüssel zur Halle','Fotos vom Lager'][n%4]+' (erfunden)';\n"
    "return {id:JSON.stringify([k.id,mid]),channel:k.channel,contactId:'c'+n,sender:wer,initials:wer.split(' ').map(function(x){return x[0]}).join(''),subject:t,preview:'Passt dir Donnerstag um zehn? Ich bringe die Pläne mit.',body:'Hallo Lea\\n\\nPasst dir Donnerstag um zehn? Ich bringe die Pläne mit.\\n\\n'+wer,draft:'',topic:'Arbeit',priority:n%3===0?'high':'normal',time:['09:12','08:40','Gestern','Montag'][n%4],unread:n%2===0,archived:false,sent:false,accountId:k.id,messageId:mid,date:vor(1+n*5),bodyLoaded:true,replyTo:wer.toLowerCase().replace(' ','.')+'@example.com'}}\n"
    "var SEITEN=KA.map(function(k,i){return {accountId:k.id,messages:[0,1,2,3].map(function(n){return gespraech(k,n*3+i)})}});\n"
    "addEventListener('click',function(e){var k=e.target.closest&&e.target.closest('button');if(k&&/^Erneut laden/.test(k.textContent.trim()))W.heil=1},true);\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),p=q.pathname,m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();\n"
    "if(q.origin!==location.origin)return echt(e,i);\n"
    "if(p==='/api/communication'){if(m!=='GET'){W.ge++;return j({error:'Im Rundgang gesperrt.',outcome:'not_sent'},400)}W.an++;\n"
    "if(F==='kanaele-ohne')return j({accounts:[],pages:[]});\n"
    "var ko=q.searchParams.get('accountId'),mi=q.searchParams.get('messageId'),se=SEITEN.filter(function(s){return s.accountId===ko})[0];\n"
    "if(ko&&mi){var g=se&&se.messages.filter(function(x){return x.messageId===mi})[0];return g?j(g):j({error:'Dieses Gespräch gibt es nicht.'},404)}\n"
    "if(ko)return j(se||{accountId:ko,messages:[]});\n"
    "return j({accounts:KA,pages:q.searchParams.get('view')==='inbox'||!q.searchParams.get('view')?SEITEN:KA.map(function(k){return {accountId:k.id,messages:[]}})})}\n"
    "if(m==='GET'&&p==='/api/mail/sent')return j({emails:post('sent'),hasMore:false,nextPageToken:null});\n"
    "if(m==='GET'&&p==='/api/mail/archived')return j({emails:post('archived'),hasMore:false,nextPageToken:null});\n"
    "if(F==='orte'&&m==='GET'&&p==='/api/mail/inbox')return j({emails:post('inbox').map(function(x,n){x.ablage='Newsletter';return x}),hasMore:false,nextPageToken:null,postino:{braucht:[],abgelegt:post('inbox').map(function(x){return x.id}),unsortiert:0,gruende:{},worum:{}}});\n"
    "if(F==='mail-leer'&&m==='GET'&&p==='/api/mail/inbox'){W.an++;return j({emails:[],hasMore:false,nextPageToken:null,postino:{braucht:[],abgelegt:[],unsortiert:0,gruende:{},worum:{}}})}\n"
    "if(F==='mail-ohne'&&/^\\/api\\/mail\\/(inbox|sent|archived|sync)$/.test(p)){W.an++;return j({connected:false,emails:[],hasMore:false,nextPageToken:null})}\n"
    "if(F==='mail-ohne'&&p==='/api/mail/konten')return j({konten:[]});\n"
    "if((F==='mail-ohne'||F==='kal-ohne'||F==='kal-neu'||F==='kanaele-ohne')&&m==='GET'&&p==='/api/connections/list')return j({apps:[]});\n"
    "if(F.indexOf('kal-')===0&&m==='GET'&&p==='/api/calendar/konten')return j(F==='kal-ohne'||F==='kal-neu'?{konten:[],kalender:[],getrennt:[]}:{kalender:[{schluessel:G,provider:G,name:'Kalender (erfunden)',adresse:'lea.muster@example.com',haupt:true}],getrennt:[]});\n"
    "if(F.indexOf('kal-')===0&&m==='GET'&&p==='/api/calendar/events'){W.an++;\n"
    "if(F==='kal-ohne')return j({events:[],connected:false,needsConnection:true});\n"
    "if(F==='kal-neu')return j({events:[],connected:false,reconnect:true});\n"
    "if(F==='kal-fehler'&&!W.heil)return j({error:'Der Kalender antwortet gerade nicht.'},502);\n"
    "var s=new Date();s.setHours(s.getHours()+1,0,0,0);\n"
    "return j({events:F==='kal-fehler'?[{id:'rg-heil',title:'Besprechung (erfunden)',start:s.toISOString(),end:new Date(+s+3600000).toISOString(),provider:G,konto:G,isAllDay:false,allDay:false,attendees:[]}]:[],connected:true})}\n"
    "}catch(x){W.ge++}return echt(e,i)};\n"
    "function re(k){if(!k)return null;var b=k.getBoundingClientRect();return b.width>0&&b.height>0?[b.top,b.bottom,b.left,b.right].map(Math.round):null}\n"
    "// Tabs, ab dem Ruf der Hülle: se = der Tab ist zu sehen, pf = die Adresse wechselt (der Router, er darf später kommen), ru = letzte Änderung.\n"
    "// Zu sehen: Die Bühne der App trägt data-tab-buehne nur, solange sie dran ist (m2/TabBuehne.tsx); im Baum liegen die Tabs schon vorher, versteckt.\n"
    "// Sie selbst hat am Handy keine Fläche (display: contents), darum zählen ihre Kinder, am Ende des Bildes gemessen wie bei x6.\n"
    "// ar 1 = Bühne, 0 = ohne Bühne die Seite des Routers; la = erst die Ladeanzeige; al = so lange stand der alte Tab noch daneben\n"
    "var T=null,ZIEL={heute:'/heute',chat:'/team',dateien:'/dateien'};W.tabs=[];\n"
    "new MutationObserver(function(){if(T)T.mu=performance.now()}).observe(document,{childList:true,subtree:true});\n"
    "function buehne(p){return [].slice.call(document.querySelectorAll('[data-tab-buehne]')).filter(function(e){return (!p||e.getAttribute('data-tab-buehne')===p)&&!e.closest('[data-tab-ruht]')})[0]||null}\n"
    "function seite(){return [].slice.call(document.querySelectorAll('.seiten-rahmen')).filter(function(e){return !e.querySelector('[data-tab-ansicht],[data-tab-buehne]')}).map(function(e){return e.querySelector('.seiten-rahmen__inhalt')||e})[0]||null}\n"
    "function kisten(e){var l=[];(function geh(x){[].forEach.call(x.children,function(c){if(l.length>11)return;var d=getComputedStyle(c).display;if(d==='contents')geh(c);else if(d!=='none'&&(!c.checkVisibility||c.checkVisibility({opacityProperty:true,visibilityProperty:true})))l.push(c)})})(e);return l}\n"
    "function tabBild(t){var zi=ZIEL[t.id],k=zi?buehne(zi):null,ar=1;if(!k&&location.pathname!==t.von&&(!zi||location.pathname===zi)){k=seite();ar=0}if(!k)return;\n"
    "var kn=kisten(k),ka=t.v&&t.v!==k&&t.v.isConnected?kisten(t.v):[];if(!kn.length)return;\n"
    "var io=new IntersectionObserver(function(l){io.disconnect();if(T!==t)return;function da(m){return l.some(function(x){return m.indexOf(x.target)>=0&&x.isIntersecting&&x.intersectionRect.height>=20&&x.intersectionRect.width>=100})}\n"
    "var z=l[0].time-t.t,n=da(kn),a=da(ka);if(n&&t.se<0){t.se=z;t.ar=ar;t.la=kn.some(function(c){return c.matches('.laden')||c.querySelector('.laden')})?1:0}if(t.se>=0){if(a)t.al=Math.max(16,z-t.se);else t.fe=1}});kn.concat(ka).forEach(function(c){io.observe(c)})}\n"
    "setInterval(function(){if(window.__rgSpur&&!window.__rgSpur.tab)window.__rgSpur.tab=function(x){var t=T={id:String(x),von:location.pathname,v:buehne()||seite(),t:performance.now(),pf:-1,se:-1,ar:0,la:0,al:0,fe:0,mu:0};W.tabs.push(t);if(W.tabs.length>40)W.tabs.shift();\n"
    "(function bild(){if(T!==t)return;var z=performance.now();if(t.pf<0&&location.pathname!==t.von){t.pf=z-t.t;t.nach=location.pathname}if(!t.fe)tabBild(t);if(z-t.t<6000)requestAnimationFrame(bild);else t.v=null})()}},50);\n"
    "// Antwort mit Karten: wann Text und erste Zeile da sind (ms ab Senden), und ob der Block danach in der Nachricht rutscht\n"
    "var A=null;W.antwort=null;\n"
    "(function lauf(){requestAnimationFrame(lauf);var R=window.__rundgangAntwort;if(!R||!/^uebersicht/.test(F))return;\n"
    "if(R.lauf&&(!A||A.n!==R.n))A=W.antwort={n:R.n,t:performance.now(),tx:-1,ka:-1,ob:null,ru:0,zu:-1,l0:document.querySelectorAll('.chat-messages .chat-message').length,m0:[].slice.call(document.querySelectorAll('.chat-messages .chat-message')).pop()};\n"
    "if(!A||A.zu>4000)return;var z=Math.round(performance.now()-A.t),l=document.querySelectorAll('.chat-messages .chat-message'),m=l[l.length-1];if(!m)return;\n"
    "var b=m.querySelector('.genui-item'),o=b&&b.getBoundingClientRect(),w=m.getBoundingClientRect();\n"
    "if(l.length<=A.l0&&m===A.m0)return;if(A.tx<0&&/Heute brauchen|Seit heute Morgen/.test(m.textContent))A.tx=z;\n"
    "if(o&&o.height>0){var y=Math.round(o.top-w.top);if(A.ka<0){A.ka=z;A.ob=y}else if(Math.abs(y-A.ob)>A.ru)A.ru=Math.abs(y-A.ob)}\n"
    "if(!R.lauf&&A.ende===undefined)A.ende=z;if(A.ende!==undefined)A.zu=z-A.ende})();\n"
    "// Nach dem Gespräch: letzte Nachricht gegen das Feld, und jede Bewegung, seit die Leiste weg ist\n"
    "var L=null,war=false;W.ruhe=null;\n"
    "setInterval(function(){if(F!=='gespraech')return;var le=re(document.querySelector('.spm-leiste,.spm'));if(le){war=true;L=null;return}if(!war)return;\n"
    "var l=document.querySelectorAll('.chat-messages .chat-message'),m=l[l.length-1],z=document.querySelector('.chat-input-area'),r=re(m),f=re(z);if(!r||!f)return;var t=performance.now();\n"
    "if(!L)L=W.ruhe={t:t,be:0,sp:[]};else if(L.u!==r[1]){L.be=Math.round(t-L.t);if(L.sp.length<12)L.sp.push(L.be+':'+(r[1]-L.u))}\n"
    "L.u=r[1];L.o=r[0];var bt=re([].slice.call(document.querySelectorAll('.chat-messages .chat-message.bot')).pop());L.bo=bt?bt[0]:-1;L.bu=bt?bt[1]:-1;L.f=f[0];L.tx=(m.textContent||'').trim().length},50);\n"
    "// Start des Gesprächs (x6): letzte Zeile der letzten Antwort gegen die Oberkante des Felds, in jedem Bild ab dem Tipp. Gemessen wird, was gemalt ist:\n"
    "// Ein IntersectionObserver nimmt die Masse am Ende des Bildes, nach jedem ResizeObserver. In requestAnimationFrame stand hier die Lage, bevor\n"
    "// die App sie im selben Bild berichtigt: ein Messwert 153 px hinter dem Feld, den kein Film zeigt (01.01.2027). Die Erkennung\n"
    "// des Simulators schriebe sonst nach rund einer Sekunde «Test» in den Faden: hier hört sie zu und versteht nie etwas\n"
    "if(F==='start'){var SR=function(){this.an=false;this.hoerer={}};SR.prototype={addEventListener:function(n,h){(this.hoerer[n]=this.hoerer[n]||[]).push(h)},removeEventListener:function(){},melde:function(n){var e={type:n,target:this};if(this['on'+n])this['on'+n](e);(this.hoerer[n]||[]).forEach(function(h){h(e)})},start:function(){var t=this;t.an=true;setTimeout(function(){if(t.an){t.melde('start');t.melde('audiostart')}},60)},stop:function(){var t=this;if(t.an){t.an=false;setTimeout(function(){t.melde('end')},20)}},abort:function(){this.stop()}};window.SpeechRecognition=window.webkitSpeechRecognition=SR}\n"
    "function zeile(){var b=[].slice.call(document.querySelectorAll('.chat-messages .chat-message.bot .message-content')).pop();if(!b)return null;var g=document.createTreeWalker(b,NodeFilter.SHOW_TEXT),k,z=null;while(k=g.nextNode())if(k.textContent.trim())z=k;if(!z)return null;var r=document.createRange();r.selectNodeContents(z);var l=r.getClientRects(),e=z.parentElement,u=e.getBoundingClientRect();return l.length?{e:e,o:u.bottom-l[l.length-1].top,u:u.bottom-l[l.length-1].bottom}:null}\n"
    "W.st=null;addEventListener('click',function(e){if(F!=='start'||W.st||!(e.target.closest&&e.target.closest('[aria-label=\"Sprachgespräch starten\"]')))return;\n"
    "var t=performance.now(),g=W.st={n:0,da:-1,v:null,mi:9999,mt:-1,vb:-1,bi:-1,ms:0,lu:0,bl:9999,en:0,sp:[]},a=null,zl=t,hin=0;\n"
    "function werte(jetzt,zo,zu,fo,ku){var z=Math.round(jetzt-t),u=Math.round(zu),o=Math.round(fo),d=o-u,kb=ku===null?-1:Math.round(ku);g.n++;if(ku!==null&&g.da<0)g.da=z;if(!g.v)g.v=[u,o];if(d<g.mi){g.mi=d;g.mt=z}\n"
    "if(hin)g.ms+=Math.round(jetzt-zl);hin=d<0;if(hin){if(g.vb<0)g.vb=z;g.bi=z}if(kb>0)g.bl=Math.min(g.bl,Math.round(zo)-kb);\n"
    "if(!a||a[0]!==u||a[1]!==o||a[2]!==kb){a=[u,o,kb];if(g.sp.length<24)g.sp.push(z+':'+a.join('/'))}g.j=[u,o,kb];if(g.n>1)g.lu=Math.max(g.lu,Math.round(jetzt-zl));zl=jetzt;g.en=z}\n"
    "(function bild(){var q=zeile(),f=document.querySelector('.chat-input-area'),k=document.querySelector('.spm');\n"
    "if(q&&f){var io=new IntersectionObserver(function(l){io.disconnect();var m=new Map();l.forEach(function(x){m.set(x.target,x)});var p=m.get(q.e),h=m.get(f),s=k&&m.get(k);if(p&&h&&p.boundingClientRect.height)werte(p.time,p.boundingClientRect.bottom-q.o,p.boundingClientRect.bottom-q.u,h.boundingClientRect.top,s?s.boundingClientRect.bottom:null)});io.observe(q.e);io.observe(f);if(k)io.observe(k)}\n"
    "if(performance.now()-t<8000)requestAnimationFrame(bild)})()},true);\n"
    "// Blatt per X schliessen: wie lange die Fläche noch steht, nachdem ihr Titel schon weg ist (ms)\n"
    "function sicht(k){var b=k&&k.getBoundingClientRect();return !!k&&b.height>0&&b.width>0&&b.top<innerHeight-60&&(!k.checkVisibility||k.checkVisibility({opacityProperty:true,visibilityProperty:true}))}\n"
    "addEventListener('click',function(e){if(F!=='blatt')return;var k=e.target.closest&&e.target.closest('button'),f=k&&k.closest('.m2-blatt__flaeche');if(!f||!/^(Schliessen|Abbrechen)$/.test((k.getAttribute('aria-label')||k.textContent).trim()))return;\n"
    "var t=performance.now(),l=W.lb={ab:-1,bis:-1,zu:-1};(function bild(){var z=Math.round(performance.now()-t),da=f.isConnected&&sicht(f)&&f.getBoundingClientRect().height>120,ti=[].some.call(f.querySelectorAll('.m2-blatt__titel,h2'),sicht);if(da&&!ti){if(l.ab<0)l.ab=z;l.bis=z}if(!da&&l.zu<0)l.zu=z;if(z<3000&&l.zu<0)requestAnimationFrame(bild)})()},true);\n"
    "W.lies=function(){var r={f:F,ge:W.ge,an:W.an,vh:innerHeight,tx:W.antwort&&{tx:W.antwort.tx,ka:W.antwort.ka,ru:W.antwort.ru},lb:W.lb||null,st:W.st||null,ru:W.ruhe};\n"
    "r.tabs=W.tabs.map(function(t){return [t.id,t.nach||t.von,Math.round(t.se),Math.round(t.pf),t.mu>t.t?Math.round(t.mu-t.t):0,t.ar,t.la,Math.round(t.al)]}).slice(-20);\n"
    "var k=document.querySelector('.bk-leer');r.le=re(k);r.fi=re(k&&k.querySelector('.bk-leer__figur'));r.ti=k&&k.querySelector('.bk-leer__titel')?k.querySelector('.bk-leer__titel').textContent.trim():'';\n"
    "r.kn=k?[].map.call(k.querySelectorAll('button'),function(b){return [(b.getAttribute('aria-label')||b.textContent).trim().slice(0,30)].concat(re(b)||[])}).slice(0,4):[];\n"
    "var bo=[].slice.call(document.querySelectorAll('.chat-messages .chat-message.bot')).pop();r.ze=[].map.call(bo?bo.querySelectorAll('.genui-item'):[],function(b){var l=re(b),x=b.querySelector('.genui-item__knopf');return l?[(b.querySelector('.genui-item__titel')||b).textContent.trim().slice(0,40),x?x.textContent.trim():'',b.tagName==='BUTTON'&&!b.disabled?1:0,x?Math.round(x.getBoundingClientRect().height):0].concat(l):null}).filter(Boolean).slice(-6);\n"
    "var c=document.querySelector('.kopf-figur');r.kf=c?{l:re(c.querySelector('.kopf-figur__platz')),w:(c.querySelector('.kopf-figur__wort')||{}).textContent||'',s:(c.querySelector('.kopf-figur__platz')||{dataset:{}}).dataset.figur||''}:null;r.wo=W.worte;return r};\n"
    "W.worte=[];setInterval(function(){var c=document.querySelector('.kopf-figur__wort'),w=c?c.textContent.trim():'';if(w&&W.worte[W.worte.length-1]!==w&&W.worte.length<20)W.worte.push(w)},100)})()";

// Tastatur im Chat als Film (Item 724, 01.01.2027, -RundgangTastatur:<Fall>, Wege x7 und x8): ein erfundener Verlauf, jede Zeile anders (der Film
// sucht sie wieder), nur im Gerät: GET …/messages antwortet fest, gespeichert wird nichts. Je Meldung der Tastatur die Lage von Feld und Nachrichten
// am Ende jedes Bildes (IntersectionObserver wie x6): ti ms vom Tipp bis zur Meldung, er erste Bewegung, en letzte, ab grösster Abstand neben dem
// gemeinsamen Weg in px, nb Bilder mit mehr als 2, zr Feld läuft zurück, ot und pv: iOS schiebt die Seite. «umkehren» nimmt dem Feld nach 120 ms den Fokus
static NSString *const kTastatur =
    @"(function(){if(window.__rgTaste)return;var F=String(window.__rgTasteFall||''),W=window.__rgTaste={},echt=window.fetch.bind(window);\n"
    "var S=['Mindestens 100 cm hoch, ab 12 m Absturzhöhe 110 cm.','Die Füllung hat keine Öffnung über 12 cm.','Zum Klettern darf sie nicht einladen.','Der Handlauf beginnt eine Stufe früher.','Holz braucht alle drei Jahre eine neue Lasur.','Glas muss aus zwei Scheiben bestehen.','Auf dem Balkon gilt dasselbe wie im Treppenhaus.','Für Kinder hilft ein zweiter, tiefer Griff.','Schrauben aus Stahl rosten draussen schnell.','Eine Rampe steigt höchstens sechs Prozent.','Vor der Türe bleibt ein Meter frei.','Das Podest ist so tief wie die Treppe breit.','Licht schaltet sich am besten selbst ein.','Die Kante jeder Stufe hebt sich farbig ab.','Bei Regen hält ein rauer Belag besser.','Der Plan nennt jedes Mass zweimal.','Die Gemeinde prüft ihn innert vier Wochen.','Ein Nachbar darf ihn ebenfalls ansehen.','Die Abnahme dauert etwa eine Stunde.','Danach gilt die Garantie zwei Jahre.','Offene Punkte stehen im Protokoll.'];\n"
    "var T=['Welche Vorgaben gelten für Geländer?','Und beim Material?','Gilt das auch aussen?','Was ist mit der Rampe?','Brauchen wir Licht?','Wer prüft den Plan?','Wie lange dauert die Abnahme?'];\n"
    "var KARTE={approval:{approvalId:'rundgang-tast-1',toolCallId:'rundgang-tast-2',action:'SPACE_CALENDAR_CREATE',label:'Termin anlegen',prompt:'Soll ich den Termin anlegen?',toolClass:'sensitive',scopes:['once'],preview:{title:'Begehung Treppenhaus (erfunden)'},params:{title:'Begehung Treppenhaus (erfunden)'},decided:null,aussen:true}};\n"
    "function faden(){var alt=F==='vortag'||F==='frei',n=F==='leer'?0:F==='kurz'?2:F==='lang'?60:alt?6:14,l=[],jetzt=Date.now(),mn=new Date();mn.setHours(0,0,1,0);var ab=Math.max(jetzt-1800000,+mn),je=(jetzt-ab)/(n+1);\n"
    "for(var i=0;i<n;i++){var g=new Date();g.setDate(g.getDate()-1);g.setHours(15,30+i,0,0);var k=(i-1)/2*3;\n"
    "l.push({id:'88888888-7777-4777-8777-0000000000'+('0'+i).slice(-2),role:i%2?'assistant':'user',created_at:alt?g.toISOString():new Date(ab+je*i).toISOString(),content:(i%2?'Antwort '+i+': '+S[k%21]+' '+S[(k+1)%21]+' '+S[(k+2)%21]:'Frage '+i+': '+T[(i/2)%7])+(F==='frei'&&i===n-1?'\\n\\n<!--msg_meta:'+btoa(JSON.stringify(KARTE))+'-->':'')})}return l}\n"
    "window.fetch=function(e,i){try{var u=typeof e==='string'?e:(e&&e.url)||String(e),q=new URL(u,location.href),m=String((i&&i.method)||(e&&typeof e==='object'&&e.method)||'GET').toUpperCase();\n"
    "if(q.origin===location.origin&&m==='GET'&&/^\\/api\\/conversations\\/[^\\/]+\\/messages$/.test(q.pathname))return Promise.resolve(new Response(JSON.stringify({messages:q.searchParams.get('before')?[]:faden(),hasMore:false}),{status:200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}))}catch(x){}return echt(e,i)};\n"
    "function da(k){var b=k&&k.getBoundingClientRect();return !!b&&b.width>0&&b.height>0}\n"
    "function re(k){if(!da(k))return null;var b=k.getBoundingClientRect();return [b.top,b.bottom,b.left,b.right].map(Math.round)}\n"
    "function feld(){return document.querySelector('.chat-main .chat-input-container')||document.querySelector('.chat-input-container')}\n"
    "function teile(){var l=[].slice.call(document.querySelectorAll('.chat-messages .chat-message'));if(!l.length||F==='leer')l=[].slice.call(document.querySelectorAll('.glf-frage,.glf-vorschlaege>li'));return l.filter(function(k){if(!da(k))return false;var b=k.getBoundingClientRect();return b.bottom>-300&&b.top<innerHeight+300}).slice(-8)}\n"
    "function pan(){return parseFloat(document.documentElement.style.getPropertyValue('--vv-pan-y'))||0}\n"
    "var zt=-1,L=[],V=null,blurs=0;\n"
    "['touchstart','pointerdown'].forEach(function(n){addEventListener(n,function(){zt=performance.now()},true)});\n"
    "function neu(art,hoehe){var f=feld(),t=performance.now();if(!f)return;if(V)V.un=1;\n"
    "var v=V={a:art,t:t,ti:zt<0?-1:t-zt,h:hoehe||0,b:[],l:teile(),ot:0,pv:0,lu:0};L.push(v);if(L.length>14)L.shift();\n"
    "v.b.push([0,f.getBoundingClientRect().top].concat(v.l.map(function(k){return k.getBoundingClientRect().top})));\n"
    "(function bild(){if(V!==v)return;v.ot=Math.max(v.ot,window.visualViewport?visualViewport.offsetTop:0);v.pv=Math.max(v.pv,pan());\n"
    "var io=new IntersectionObserver(function(l){io.disconnect();if(V!==v)return;var m=new Map();l.forEach(function(x){m.set(x.target,x)});var g=m.get(f);if(!g)return;var z=g.time-t,a=v.b[v.b.length-1];\n"
    "if(z<=a[0])return;v.lu=Math.max(v.lu,z-a[0]);v.b.push([z,g.boundingClientRect.top].concat(v.l.map(function(k){var x=m.get(k);return x&&x.boundingClientRect.height?x.boundingClientRect.top:NaN})))});\n"
    "io.observe(f);v.l.forEach(function(k){io.observe(k)});if(performance.now()-t<900)requestAnimationFrame(bild);else if(V===v)V=null})()}\n"
    "addEventListener('keyboardWillShow',function(e){neu('auf',e.keyboardHeight);if(F==='umkehren'&&blurs<3){blurs++;setTimeout(function(){var k=document.activeElement;if(k&&k.blur)k.blur()},120)}});\n"
    "addEventListener('keyboardWillHide',function(){neu('zu',0)});\n"
    "function satz(v){var b=v.b,x=b[0],y=b[b.length-1],w=y[1]-x[1],r={a:v.a,ti:Math.round(v.ti),h:Math.round(v.h),n:b.length,lu:Math.round(v.lu),we:Math.round(w),ot:Math.round(v.ot),pv:Math.round(v.pv),er:-1,en:0,ab:0,nb:0,zr:0,un:v.un||0},weit=0;\n"
    "b.forEach(function(z,i){if(!i)return;var g=(z[1]-x[1])*(w<0?-1:1);if(r.er<0&&g>1)r.er=Math.round(z[0]);if(Math.abs(z[1]-b[i-1][1])>0.5)r.en=Math.round(z[0]);r.zr=Math.max(r.zr,Math.round(weit-g));weit=Math.max(weit,g);\n"
    "if(Math.abs(w)<8)return;var p=(z[1]-x[1])/w,s=0;for(var k=2;k<z.length;k++){var d=z[k]-x[k]-p*(y[k]-x[k]);if(Math.abs(d)>Math.abs(s))s=d}if(Math.abs(s)>2)r.nb++;if(Math.abs(s)>Math.abs(r.ab))r.ab=Math.round(s*10)/10});return r}\n"
    "W.lies=function(){var l=document.querySelectorAll('.chat-messages .chat-message'),k=document.querySelector('.m2-chatkopf')||document.querySelector('.m2-kopf'),a=document.activeElement,f=feld(),s=document.querySelector('[aria-label=\"Nachricht senden\"]'),g=document.querySelector('.glf-figur');\n"
    "return {f:F,nm:l.length,fo:re(f),ku:da(k)?re(k)[1]:-1,le:re(l[l.length-1]),se:re(s),fi:re(g),vh:innerHeight,vw:innerWidth,ka:[].filter.call(document.querySelectorAll('.apc'),da).length,tx:a&&typeof a.value==='string'?a.value.length:0,th:a&&a.tagName==='TEXTAREA'?Math.round(a.getBoundingClientRect().height):0,ev:L.filter(function(v){return v!==V}).map(satz).slice(-8)}}})()\n";
static NSString *tastaturFall = nil;

static NSString *alleFall = nil;
static BOOL hellerInhalt = NO;
static NSString *themaFest = nil;
static long spaetBilder = 0;
static BOOL kiPruefen = NO;

static void skriptAnhaengen(WKWebViewConfiguration *konfiguration, NSString *quelle) {
    WKUserScript *skript = [[WKUserScript alloc] initWithSource:quelle
                                                  injectionTime:WKUserScriptInjectionTimeAtDocumentStart
                                               forMainFrameOnly:YES];
    [konfiguration.userContentController addUserScript:skript];
}

static UIView *startAnsicht = nil;
static NSMutableDictionary *startWerte = nil;
static NSTimeInterval startBeginn = 0, startZuletzt = 0;

// Startbild beim Kaltstart (Wege g1 und g2, -RundgangStartBild): Zeiten ab dem Start der App in ms. mn erste, mz zweite Meldung auf
// «nativeChrome», ms auf «startBild», ba Startbild der Hülle steht, bw es ist weg. -RundgangOhneMeldung hält «startBild» zurück
static BOOL mitStartBild = NO, ohneMeldung = NO;
static IMP echtesEmpfangen = NULL;

static void startZeit(NSString *name) {
    if (!startWerte[name]) startWerte[name] = @((long)(([NSDate timeIntervalSinceReferenceDate] - startBeginn) * 1000));
}

static void rundgangEmpfangen(id selbst, SEL wahl, WKUserContentController *c, WKScriptMessage *m) {
    if ([m.name isEqualToString:@"nativeChrome"]) startZeit(startWerte[@"mn"] ? @"mz" : @"mn");
    if ([m.name isEqualToString:@"startBild"]) {
        startZeit(@"ms");
        if (ohneMeldung) return;
    }
    ((void (*)(id, SEL, WKUserContentController *, WKScriptMessage *))echtesEmpfangen)(selbst, wahl, c, m);
}

static BOOL startBildDa(UIView *ansicht, CGSize ganz, int tiefe) {
    if ([ansicht isKindOfClass:[UIImageView class]] && CGSizeEqualToSize(ansicht.bounds.size, ganz)) return YES;
    if (tiefe == 0) return NO;
    for (UIView *kind in ansicht.subviews) if (startBildDa(kind, ganz, tiefe - 1)) return YES;
    return NO;
}

static void startBildBeobachten(void) {
    Class huelle = NSClassFromString(@"App.NativeChromeViewController");
    Method m = class_getInstanceMethod(huelle, @selector(userContentController:didReceiveScriptMessage:));
    if (m) echtesEmpfangen = method_setImplementation(m, (IMP)rundgangEmpfangen);
    startWerte[@"mk"] = @(m ? 1 : 0);
    [[NSRunLoop mainRunLoop] addTimer:[NSTimer timerWithTimeInterval:0.016 repeats:YES block:^(NSTimer *t) {
        BOOL da = NO;
        for (UIScene *szene in UIApplication.sharedApplication.connectedScenes) {
            if (![szene isKindOfClass:[UIWindowScene class]]) continue;
            for (UIWindow *w in ((UIWindowScene *)szene).windows) if (startBildDa(w, w.bounds.size, 5)) da = YES;
        }
        if (da) startZeit(@"ba");
        else if (startWerte[@"ba"]) { startZeit(@"bw"); [t invalidate]; }
    }] forMode:NSRunLoopCommonModes];
}

/// initWithFrame:configuration: mit den Skripten der Nachstellung, bevor die Seite das erste Mal lädt
static id rundgangInit(id selbst, SEL wahl, CGRect rahmen, WKWebViewConfiguration *konfiguration) {
    static dispatch_once_t einmal;
    if (mitStartBild) dispatch_once(&einmal, ^{ startBildBeobachten(); });
    if (konfiguration) {
        // Zuerst: alles Spätere (auch die feste Antwort) geht durch die Sperre
        if (mitHinaus) skriptAnhaengen(konfiguration, kHinaus);
        skriptAnhaengen(konfiguration, kStart);
        if (mitVerlauf) skriptAnhaengen(konfiguration, kVerlauf);
        if (nurLesen) skriptAnhaengen(konfiguration, kNurLesen);
        if (themaAuto) skriptAnhaengen(konfiguration, kThemaAuto);
        if (themaFest) skriptAnhaengen(konfiguration, [NSString stringWithFormat:kThemaFest, themaFest]);
        if (stimmeTakt) skriptAnhaengen(konfiguration, kStimmeTakt);
        if (mitStimme) skriptAnhaengen(konfiguration, kStimme);
        if (neuLangsam) skriptAnhaengen(konfiguration, kNeuLangsam);
        if (glasFarbe) skriptAnhaengen(konfiguration, kGlasFarbe);
        if (mitKalender) skriptAnhaengen(konfiguration, kKalender);
        if (mitAntwort) skriptAnhaengen(konfiguration, kAntwort);
        if (mitAnruf) skriptAnhaengen(konfiguration, kAnruf);
        if (mitZeile) skriptAnhaengen(konfiguration, kZeile);
        if (zweiKonten) skriptAnhaengen(konfiguration, @"window.__rgKonten2=1");
        if (mitViel) skriptAnhaengen(konfiguration, @"window.__rgViel=1");
        if (mitRuhig) skriptAnhaengen(konfiguration, kRuhig);
        if (mailLangsam) skriptAnhaengen(konfiguration, @"window.__rgMailLangsam=1;");
        if (mitSchub) skriptAnhaengen(konfiguration, kSchub);
        if (mitMailtext) skriptAnhaengen(konfiguration, kMailtext);
        if (mitBlatt) skriptAnhaengen(konfiguration, kBlatt);
        if (raenderAus) skriptAnhaengen(konfiguration, @"window.__rgRaenderAus=1");
        if (knoepfeAus) skriptAnhaengen(konfiguration, @"window.__rgKnoepfeAus=1");
        if (knoepfeSpaeter) skriptAnhaengen(konfiguration, @"window.__rgKnoepfeSpaeter=1");
        if (mitQuer) skriptAnhaengen(konfiguration, kQuer);
        if (mitStore) skriptAnhaengen(konfiguration, kStore);
        // nach kStore: liegt aussen und beantwortet den Entwurf zuerst
        if (mitBereit) skriptAnhaengen(konfiguration, kBereit);
        if (rundeKalender) skriptAnhaengen(konfiguration, @"window.__rgRundeKalender=1");
        if (rundeLang) skriptAnhaengen(konfiguration, @"window.__rgRundeWarten=45000");
        if (rundeAbbruch) skriptAnhaengen(konfiguration, @"window.__rgRundeAbbruch=1");
        if (mitRunde) skriptAnhaengen(konfiguration, kRunde);
        if (mitAuto) skriptAnhaengen(konfiguration, kAuto);
        if (mitTermin) skriptAnhaengen(konfiguration, kTermin);
        if (grossBot) skriptAnhaengen(konfiguration, @"window.__rgGrossBot=1");
        if (mitEntscheid) skriptAnhaengen(konfiguration, @"window.__rgEntscheid=1");
        if (mitGross) skriptAnhaengen(konfiguration, kGross);
        if (mitKarten) skriptAnhaengen(konfiguration, kKarten);
        if (mitOeffnen || mitSchaerfe) skriptAnhaengen(konfiguration, kOeffnen);
        if (mitSchaerfe) skriptAnhaengen(konfiguration, kSchaerfe);
        if (clipTeil) {
            skriptAnhaengen(konfiguration, [NSString stringWithFormat:@"window.__rgClipTeil='%@';window.__rgClipPause=30000", clipTeil]);
            skriptAnhaengen(konfiguration, kClips);
        }
        if (zugChats) skriptAnhaengen(konfiguration, @"window.__rgZugChats=1");
        if (zugMail) skriptAnhaengen(konfiguration, @"window.__rgZugGeste='mail'");
        if (zugPendenz) skriptAnhaengen(konfiguration, @"window.__rgZugGeste='pendenz'");
        if (mitZug) skriptAnhaengen(konfiguration, kZug);
        if (offenSitzungen) skriptAnhaengen(konfiguration, @"window.__rgOffenSitzungen=1;");
        if (mitOffen) skriptAnhaengen(konfiguration, kOffen);
        if (mitKante) skriptAnhaengen(konfiguration, kKante);
        if (mitTabelle) skriptAnhaengen(konfiguration, kTabelle);
        if (mitFirma) skriptAnhaengen(konfiguration, kFirma);
        if (mitDateien) skriptAnhaengen(konfiguration, kDateien);
        if (mitSteno) skriptAnhaengen(konfiguration, kSteno);
        if (kopfFall) {
            skriptAnhaengen(konfiguration, [NSString stringWithFormat:@"window.__rgKopfFall='%@'", kopfFall]);
            skriptAnhaengen(konfiguration, kKopf);
        }
        if (mitTast) skriptAnhaengen(konfiguration, kTast);
        if (mitConto) skriptAnhaengen(konfiguration, kConto);
        if (welleFall) {
            skriptAnhaengen(konfiguration, [NSString stringWithFormat:@"window.__rgWelleFall='%@'", welleFall]);
            skriptAnhaengen(konfiguration, kWelle);
            if (mitSendefigur) skriptAnhaengen(konfiguration, kSendefigur);
        }
        if (schreibFall) {
            skriptAnhaengen(konfiguration, [NSString stringWithFormat:@"window.__rgSchreibenFall='%@'", schreibFall]);
            skriptAnhaengen(konfiguration, kSchreiben);
        }
        if (sprachFall) {
            skriptAnhaengen(konfiguration, [NSString stringWithFormat:@"window.__rgSprachFall='%@'", sprachFall]);
            skriptAnhaengen(konfiguration, kSprach);
        }
        if (mitRoll) skriptAnhaengen(konfiguration, kRoll);
        if (whatsFoto) skriptAnhaengen(konfiguration, @"window.__rgWhatsFoto=1");
        if (whatsTabelle) skriptAnhaengen(konfiguration, @"window.__rgWhatsTab=1");
        if (mitWhats) skriptAnhaengen(konfiguration, kWhats);
        if (mitDruck) skriptAnhaengen(konfiguration, kDruck);
        if (pilleAlt) skriptAnhaengen(konfiguration, kPilleAlt);
        if (hellerInhalt) skriptAnhaengen(konfiguration, kHellerInhalt);
        if (langerName) skriptAnhaengen(konfiguration, kLangerName);
        if (mitPostino) skriptAnhaengen(konfiguration, kPostino);
        skriptAnhaengen(konfiguration, kSpur);
        if (tastaturFall) {
            skriptAnhaengen(konfiguration, [NSString stringWithFormat:@"window.__rgTasteFall='%@'", tastaturFall]);
            skriptAnhaengen(konfiguration, kTastatur);
        }
        if (alleFall) {
            skriptAnhaengen(konfiguration, [NSString stringWithFormat:@"window.__rgAlleFall='%@'", alleFall]);
            skriptAnhaengen(konfiguration, kAlle);
        }
        if (spaetBilder > 0) skriptAnhaengen(konfiguration, [NSString stringWithFormat:kSpaet, spaetBilder]);
    }
    return ((id (*)(id, SEL, CGRect, WKWebViewConfiguration *))echtesInit)(selbst, wahl, rahmen, konfiguration);
}

static BOOL startStill = NO;
static BOOL jetztOhneGlas = NO;
// Versuch «leere Seite» (Weg 30): Platten- und Speicher-Cache der WebView leeren, sonst nichts. gl = 1, sobald WebKit fertig meldet
static void cacheLeeren(CFNotificationCenterRef z, void *b, CFNotificationName n, const void *o, CFDictionaryRef i) {
    NSSet *arten = [NSSet setWithObjects:WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache, nil];
    [[WKWebsiteDataStore defaultDataStore] removeDataOfTypes:arten modifiedSince:[NSDate dateWithTimeIntervalSince1970:0] completionHandler:^{
        startWerte[@"gl"] = @1;
        NSData *daten = [NSJSONSerialization dataWithJSONObject:startWerte options:0 error:nil];
        if (daten && startAnsicht) startAnsicht.accessibilityValue = [[NSString alloc] initWithData:daten encoding:NSUTF8StringEncoding];
    }];
}
// Leere Seite (Weg 30): dieselbe WebView einmal neu laden
static void neuLaden(CFNotificationCenterRef z, void *b, CFNotificationName n, const void *o, CFDictionaryRef i) {
    for (UIScene *szene in UIApplication.sharedApplication.connectedScenes) {
        if (![szene isKindOfClass:[UIWindowScene class]]) continue;
        for (UIWindow *w in ((UIWindowScene *)szene).windows) {
            WKWebView *web = [RundgangSonde webIn:w];
            if (web) { [web reload]; return; }
        }
    }
}
// Bildzeiten im Chat (Wege w1 bis w3): Takt der App selbst. Solange gemessen wird, fragt die Sonde die Seite nichts
static CADisplayLink *bildLink = nil;
static NSMutableArray<NSNumber *> *bildZeiten = nil, *bildOrte = nil;
static UIScrollView *bildRoller = nil;
static BOOL messPause = NO;
// Wege v1 bis v3: läuft VoiceOver, und welche Art Element hat sein Fokus (nur der Klassenname, nie ein Inhalt)
static BOOL mitVoice = NO;
static WKWebView *seiteJetzt(void) {
    for (UIScene *szene in UIApplication.sharedApplication.connectedScenes) {
        if (![szene isKindOfClass:[UIWindowScene class]]) continue;
        for (UIWindow *w in ((UIWindowScene *)szene).windows) {
            WKWebView *web = [RundgangSonde webIn:w];
            if (web) return web;
        }
    }
    return nil;
}
static void whatsBefehl(CFNotificationCenterRef z, void *b, CFNotificationName n, const void *o, CFDictionaryRef i) {
    NSString *name = (__bridge NSString *)n;
    WKWebView *web = seiteJetzt();
    if (!web) return;
    if (![name hasSuffix:@".an"] && ![name hasSuffix:@".aus"]) {
        [web evaluateJavaScript:[NSString stringWithFormat:@"window.__rgWhats&&window.__rgWhats.stelle('%@')", name.pathExtension] completionHandler:nil];
    } else if ([name hasSuffix:@".an"]) {
        messPause = YES;
        bildZeiten = [NSMutableArray array];
        bildOrte = [NSMutableArray array];
        bildRoller = [RundgangSonde rollerIn:web];
        [bildLink invalidate];
        bildLink = [CADisplayLink displayLinkWithTarget:[RundgangSonde class] selector:@selector(bildTakt:)];
        [bildLink addToRunLoop:[NSRunLoop mainRunLoop] forMode:NSRunLoopCommonModes];
        [web evaluateJavaScript:@"window.__rgWhats&&window.__rgWhats.an()" completionHandler:nil];
    } else {
        [bildLink invalidate];
        bildLink = nil;
        messPause = NO;
        [web evaluateJavaScript:[NSString stringWithFormat:@"window.__rgWhats&&window.__rgWhats.aus(%@)", [RundgangSonde bildWerte]] completionHandler:nil];
    }
}
static void figurHalten(CFNotificationCenterRef z, void *b, CFNotificationName n, const void *o, CFDictionaryRef i) {
    [seiteJetzt() evaluateJavaScript:@"window.__rgSf&&window.__rgSf.halten()" completionHandler:nil];
}
// Weg o5: rundgang.ablegen.<sofort|spaeter>
static void ablegenBefehl(CFNotificationCenterRef z, void *b, CFNotificationName n, const void *o, CFDictionaryRef i) {
    NSString *name = ((__bridge NSString *)n).pathExtension;
    [seiteJetzt() evaluateJavaScript:[NSString stringWithFormat:@"window.__rgOeffnen&&window.__rgOeffnen.ablegen('probe-frisch-%@.docx')", name] completionHandler:nil];
}
static void knoepfeJetzt(CFNotificationCenterRef z, void *b, CFNotificationName n, const void *o, CFDictionaryRef i) { jetztOhneGlas = YES; }

+ (void)load {
    NSDictionary *umgebung = [[NSProcessInfo processInfo] environment];
    if (![umgebung[@"RUNDGANG_SONDE"] isEqualToString:@"1"]) return;
    NSArray *argumente = [[NSProcessInfo processInfo] arguments];
    mitVerlauf = [argumente containsObject:@"-RundgangVerlauf"];
    mitKalender = [argumente containsObject:@"-RundgangKalender"];
    mitAntwort = [argumente containsObject:@"-RundgangAntwort"];
    mitAnruf = [argumente containsObject:@"-RundgangAnruf"];
    nurLesen = [argumente containsObject:@"-RundgangNurLesen"];
    themaAuto = [argumente containsObject:@"-RundgangThemaAuto"];
    mitStartBild = [argumente containsObject:@"-RundgangStartBild"];
    ohneMeldung = [argumente containsObject:@"-RundgangOhneMeldung"];
    mitStimme = [argumente containsObject:@"-RundgangStimme"];
    neuLangsam = [argumente containsObject:@"-RundgangNeuLangsam"];
    glasFarbe = [argumente containsObject:@"-RundgangGlasFarbe"];
    mitHinaus = [argumente containsObject:@"-RundgangHinaus"];
    stimmeTakt = [argumente containsObject:@"-RundgangStimmeTakt"];
    mitStore = [argumente containsObject:@"-RundgangStore"];
    mitPostino = [argumente containsObject:@"-RundgangPostino"];
    mitViel = [argumente containsObject:@"-RundgangViel"];
    mitSendefigur = [argumente containsObject:@"-RundgangSendefigur"];
    mitSchub = [argumente containsObject:@"-RundgangSchub"];
    mailLangsam = [argumente containsObject:@"-RundgangMailLangsam"];
    mitZeile = [argumente containsObject:@"-RundgangZeile"];
    zweiKonten = [argumente containsObject:@"-RundgangZweiKonten"];
    mitBereit = [argumente containsObject:@"-RundgangBereit"];
    mitMailtext = [argumente containsObject:@"-RundgangMailtext"];
    mitBlatt = [argumente containsObject:@"-RundgangBlatt"];
    mitQuer = [argumente containsObject:@"-RundgangQuer"];
    mitRunde = [argumente containsObject:@"-RundgangRunde"];
    mitAuto = [argumente containsObject:@"-RundgangAuto"];
    mitTermin = [argumente containsObject:@"-RundgangTermine"];
    mitGross = [argumente containsObject:@"-RundgangGross"];
    mitZug = [argumente containsObject:@"-RundgangZug"];
    mitOffen = [argumente containsObject:@"-RundgangOffen"];
    mitKante = [argumente containsObject:@"-RundgangKante"];
    mitTabelle = [argumente containsObject:@"-RundgangTabelle"];
    mitFirma = [argumente containsObject:@"-RundgangFirma"];
    mitRoll = [argumente containsObject:@"-RundgangRoll"];
    mitWhats = [argumente containsObject:@"-RundgangWhats"];
    mitVoice = [argumente containsObject:@"-RundgangVoiceOver"];
    mitEntscheid = [argumente containsObject:@"-RundgangEntscheid"];
    mitKarten = [argumente containsObject:@"-RundgangKarten"];
    mitOeffnen = [argumente containsObject:@"-RundgangOeffnen"];
    mitSchaerfe = [argumente containsObject:@"-RundgangSchaerfe"];
    mitDruck = [argumente containsObject:@"-RundgangDruck"];
    for (NSString *argument in argumente) if ([argument hasPrefix:@"-RundgangClips:"]) clipTeil = [argument substringFromIndex:15];
    whatsTabelle = [argumente containsObject:@"-RundgangWhatsTabelle"];
    whatsFoto = [argumente containsObject:@"-RundgangWhatsFoto"];
    mitDateien = [argumente containsObject:@"-RundgangDateien"];
    mitSteno = [argumente containsObject:@"-RundgangSteno"];
    mitTast = [argumente containsObject:@"-RundgangTast"];
    offenSitzungen = [argumente containsObject:@"-RundgangOffenSitzungen"];
    mitConto = [argumente containsObject:@"-RundgangConto"];
    for (NSString *argument in argumente) if ([argument hasPrefix:@"-RundgangTastatur:"]) tastaturFall = [argument substringFromIndex:18];
    for (NSString *argument in argumente) if ([argument hasPrefix:@"-RundgangAlle:"]) alleFall = [argument substringFromIndex:14];
    for (NSString *argument in argumente) if ([argument hasPrefix:@"-RundgangWelle:"]) welleFall = [argument substringFromIndex:15];
    for (NSString *argument in argumente) if ([argument hasPrefix:@"-RundgangKopf"]) kopfFall = argument.length > 14 ? [argument substringFromIndex:14] : @"";
    for (NSString *argument in argumente) if ([argument hasPrefix:@"-RundgangSchreiben:"]) schreibFall = [argument substringFromIndex:19];
    for (NSString *argument in argumente) if ([argument hasPrefix:@"-RundgangSprach:"]) sprachFall = [argument substringFromIndex:16];
    zugChats = [argumente containsObject:@"-RundgangZugChats"];
    zugMail = [argumente containsObject:@"-RundgangZugMail"];
    zugPendenz = [argumente containsObject:@"-RundgangZugPendenz"];
    grossBot = [argumente containsObject:@"-RundgangGrossBot"];
    rundeKalender = [argumente containsObject:@"-RundgangRundeKalender"];
    rundeLang = [argumente containsObject:@"-RundgangRundeLang"];
    rundeAbbruch = [argumente containsObject:@"-RundgangRundeAbbruch"];
    raenderAus = [argumente containsObject:@"-RundgangRaenderAus"];
    knoepfeAus = [argumente containsObject:@"-RundgangKnoepfeAus"];
    knoepfeSpaeter = [argumente containsObject:@"-RundgangKnoepfeSpaeter"];
    mitRuhig = [argumente containsObject:@"-RundgangRuhig"];
    pilleAlt = [argumente containsObject:@"-RundgangPilleAlt"];
    hellerInhalt = [argumente containsObject:@"-RundgangHellerInhalt"];
    langerName = [argumente containsObject:@"-RundgangLangerName"];
    // Frage des Systems nach dem Mikrofon (Auftrag 81 e): nur die Frage, keine Aufnahme
    if ([argumente containsObject:@"-RundgangMikrofonFrage"]) {
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 6 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL erlaubt) { (void)erlaubt; }];
        });
    }
    if ([argumente containsObject:@"-RundgangThemaHell"]) themaFest = @"liquid-glass";
    if ([argumente containsObject:@"-RundgangThemaDunkel"]) themaFest = @"dark";
    spaetBilder = MAX(0, MIN(10, [umgebung[@"RUNDGANG_SCROLL_SPAET"] integerValue]));
    kiPruefen = [umgebung[@"RUNDGANG_KI_PRUEFEN"] isEqualToString:@"1"];
    if (mitKalender || mitAntwort || mitAnruf || nurLesen || themaAuto || mitStimme || neuLangsam || glasFarbe || mitHinaus || stimmeTakt || mitStore || themaFest || spaetBilder > 0) {
        Method m = class_getInstanceMethod([WKWebView class], @selector(initWithFrame:configuration:));
        if (m) echtesInit = method_setImplementation(m, (IMP)rundgangInit);
    }
    if (knoepfeSpaeter) {
        CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), NULL, knoepfeJetzt, CFSTR("rundgang.knoepfe"), NULL, CFNotificationSuspensionBehaviorDeliverImmediately);
    }
    CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), NULL, cacheLeeren, CFSTR("rundgang.cacheleeren"), NULL, CFNotificationSuspensionBehaviorDeliverImmediately);
    CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), NULL, neuLaden, CFSTR("rundgang.neuladen"), NULL, CFNotificationSuspensionBehaviorDeliverImmediately);
    if (mitSendefigur) {
        CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), NULL, figurHalten, CFSTR("rundgang.figur"), NULL, CFNotificationSuspensionBehaviorDeliverImmediately);
    }
    if (mitOeffnen) {
        for (NSString *befehl in @[@"rundgang.ablegen.sofort", @"rundgang.ablegen.spaeter"]) {
            CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), NULL, ablegenBefehl, (__bridge CFStringRef)befehl, NULL, CFNotificationSuspensionBehaviorDeliverImmediately);
        }
    }
    if (mitWhats) {
        for (NSString *befehl in @[@"rundgang.whats.stelle", @"rundgang.whats.tab", @"rundgang.whats.foto", @"rundgang.whats.tast", @"rundgang.whats.ende", @"rundgang.whats.anfang", @"rundgang.whats.an", @"rundgang.whats.aus"]) {
            CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), NULL, whatsBefehl, (__bridge CFStringRef)befehl, NULL, CFNotificationSuspensionBehaviorDeliverImmediately);
        }
    }
    // Stand des Platten-Caches vor dem Start (nur Zahl und Grösse der Dateien)
    long dateien = 0, bytes = 0;
    if ([argumente containsObject:@"-RundgangCacheStand"]) {
        NSURL *ort = [[[NSFileManager defaultManager] URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask] firstObject];
        NSArray *felder = @[NSURLFileSizeKey, NSURLIsRegularFileKey];
        for (NSURL *u in [[NSFileManager defaultManager] enumeratorAtURL:ort includingPropertiesForKeys:felder options:0 errorHandler:nil]) {
            if (![u.path containsString:@"NetworkCache"]) continue;
            NSDictionary *w = [u resourceValuesForKeys:felder error:nil];
            if ([w[NSURLIsRegularFileKey] boolValue]) { dateien++; bytes += [w[NSURLFileSizeKey] longValue]; }
        }
    }
    startBeginn = startZuletzt = [NSDate timeIntervalSinceReferenceDate];
    startWerte = [NSMutableDictionary dictionaryWithObject:@((long long)([[NSDate date] timeIntervalSince1970] * 1000)) forKey:@"t0"];
    startWerte[@"cd"] = @(dateien);
    startWerte[@"cb"] = @(bytes);
    // Leere Seite (Weg 30): -RundgangStill fragt die Seite in den ersten 60 s nichts
    startStill = [argumente containsObject:@"-RundgangStill"];
    // Startbild (g1, g2): erst nach 12 s fragen, damit die Messung den Start nicht bremst
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, startStill ? 60 * NSEC_PER_SEC : mitStartBild ? 12 * NSEC_PER_SEC : 0), dispatch_get_main_queue(), ^{
        startZuletzt = [NSDate timeIntervalSinceReferenceDate];
        [[NSRunLoop mainRunLoop] addTimer:[NSTimer timerWithTimeInterval:0.2 repeats:YES block:^(NSTimer *t) { [RundgangSonde startTakt:t]; }] forMode:NSRunLoopCommonModes];
        NSTimer *zeitgeber = [NSTimer timerWithTimeInterval:0.5 repeats:YES block:^(NSTimer *t) {
            [RundgangSonde messen];
        }];
        [[NSRunLoop mainRunLoop] addTimer:zeitgeber forMode:NSRunLoopCommonModes];
    });
}

// Alle nativen Roller der Seite mit Stand, Inhalt und Höhe: zeigt iOS eine andere Stelle, als die Seite meint? (q4)
+ (void)rollerListe:(UIView *)ansicht in:(NSMutableArray *)liste {
    if (liste.count >= 6) return;
    if ([ansicht isKindOfClass:[UIScrollView class]]) {
        UIScrollView *r = (UIScrollView *)ansicht;
        [liste addObject:[NSString stringWithFormat:@"%@ %.1f von %.0f in %.0f, Rand unten %.0f", NSStringFromClass([r class]), r.contentOffset.y, r.contentSize.height, r.bounds.size.height, r.adjustedContentInset.bottom]];
    }
    for (UIView *kind in ansicht.subviews) [self rollerListe:kind in:liste];
}

+ (UIScrollView *)rollerIn:(UIView *)ansicht {
    UIScrollView *wahl = nil;
    if ([ansicht isKindOfClass:[UIScrollView class]]) {
        UIScrollView *r = (UIScrollView *)ansicht;
        if (r.contentSize.height > r.bounds.size.height * 1.5) wahl = r;
    }
    for (UIView *kind in ansicht.subviews) {
        UIScrollView *r = [self rollerIn:kind];
        if (r && (!wahl || r.contentSize.height > wahl.contentSize.height)) wahl = r;
    }
    return wahl;
}

+ (void)bildTakt:(CADisplayLink *)link {
    [bildZeiten addObject:@(link.timestamp * 1000)];
    [bildOrte addObject:@(bildRoller ? bildRoller.contentOffset.y : 0)];
}

/// Abstände zweier Bilder, solange der Verlauf sich bewegt (bis 100 ms davor und danach); ohne Bewegung alle. Als JSON
+ (NSString *)bildWerte {
    NSUInteger n = bildZeiten.count;
    NSMutableArray<NSNumber *> *bewegt = [NSMutableArray array], *rollt = [NSMutableArray array], *alle = [NSMutableArray array];
    for (NSUInteger k = 1; k < n; k++) if (fabs(bildOrte[k].doubleValue - bildOrte[k - 1].doubleValue) > 0.1) [bewegt addObject:bildZeiten[k]];
    NSUInteger b = 0;
    for (NSUInteger k = 1; k < n; k++) {
        double von = bildZeiten[k - 1].doubleValue, bis = bildZeiten[k].doubleValue;
        [alle addObject:@(bis - von)];
        while (b < bewegt.count && bewegt[b].doubleValue < von - 100) b++;
        if (b < bewegt.count && bewegt[b].doubleValue <= bis + 100) [rollt addObject:@(bis - von)];
    }
    BOOL mit = bewegt.count > 4;
    NSArray<NSNumber *> *w = [(mit ? rollt : alle) sortedArrayUsingSelector:@selector(compare:)];
    if (w.count == 0) return @"null";
    double summe = 0;
    long viele = 0;
    for (NSNumber *x in w) { summe += x.doubleValue; if (x.doubleValue > 25) viele++; }
    NSUInteger rang = (NSUInteger)ceil(w.count * 0.95) - 1;
    return [NSString stringWithFormat:@"{n:%lu,mi:%.1f,p:%.1f,mx:%.1f,v:%ld,ro:%d}", (unsigned long)w.count, summe / w.count, w[rang].doubleValue, w.lastObject.doubleValue, viele, mit ? 1 : 0];
}

+ (WKWebView *)webIn:(UIView *)ansicht {
    if ([ansicht isKindOfClass:[WKWebView class]]) return (WKWebView *)ansicht;
    for (UIView *kind in ansicht.subviews) {
        WKWebView *gefunden = [self webIn:kind];
        if (gefunden) return gefunden;
    }
    return nil;
}

// Neustart messen (29.12.2026): App oder Simulator? Zeiten ab dem Start der App in ms: wd WebView da, pr Web-Prozess läuft, ur Adresse
// gesetzt, pa Anfrage hinaus, pw erste Antwort, js Web-Prozess antwortet, jc Seite steht; vs/ve/vc /api/version ohne WebView; hg längste
// Pause des Hauptthreads. se: Zeiten der Seite selbst. Pfade ohne Suche und ohne Kennungen, nie Inhalte (das Protokoll ist öffentlich).

+ (void)startSetzen:(NSString *)name {
    if (!startWerte[name]) startWerte[name] = @((long)(([NSDate timeIntervalSinceReferenceDate] - startBeginn) * 1000));
}

// Gegenprobe zur leeren Seite: steht nach 20 s nichts, lädt daneben eine zweite WebView (eigener Prozess, ohne Sonde, nicht im Fenster)
// nacheinander: kh eine Zeile HTML ohne Netz, kv /api/version, kl /login der App. ka ihr Beginn. Hängt schon kh, liegt es nicht an der Seite
+ (void)startKontrolle:(WKWebView *)web {
    static WKWebView *zweite;
    if (startWerte[@"kl"]) { [self startKontrolleDaten:web]; return; }
    NSString *ort = [NSString stringWithFormat:@"%@://%@", web.URL.scheme, web.URL.host];
    if (!zweite) {
        WKWebViewConfiguration *k = [[WKWebViewConfiguration alloc] init];
        k.websiteDataStore = [WKWebsiteDataStore nonPersistentDataStore];
        zweite = ((id (*)(id, SEL, CGRect, WKWebViewConfiguration *))echtesInit)([WKWebView alloc], @selector(initWithFrame:configuration:), CGRectMake(0, 0, 390, 800), k);
        [self startSetzen:@"ka"];
        [zweite loadHTMLString:@"<html><body><p id='kh'>ok</p></body></html>" baseURL:nil];
        return;
    }
    [zweite evaluateJavaScript:@"document.readyState==='complete'?(document.getElementById('kh')?'kh':location.pathname):''" completionHandler:^(id wert, NSError *fehler) {
        if (![wert isKindOfClass:[NSString class]]) return;
        if ([wert isEqualToString:@"kh"] && !startWerte[@"kh"]) {
            [RundgangSonde startSetzen:@"kh"];
            [zweite loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:[ort stringByAppendingString:@"/api/version"]]]];
        } else if ([wert isEqualToString:@"/api/version"] && !startWerte[@"kv"]) {
            [RundgangSonde startSetzen:@"kv"];
            [zweite loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:[ort stringByAppendingString:@"/login"]]]];
        } else if ([wert isEqualToString:@"/login"]) {
            [RundgangSonde startSetzen:@"kl"];
        }
    }];
}

// Danach dieselbe Adresse wie die hängende Seite, mit den gespeicherten Daten der App: kd ohne Skripte des Tests, ks mit ihnen.
// Beide ohne die Skripte der Hülle. Lädt kd nicht: gespeicherte Daten oder Seite. Lädt kd, aber ks nicht: die Skripte
// des Tests. Lädt beides: die Skripte der Hülle oder der erste Prozess
+ (void)startKontrolleDaten:(WKWebView *)web {
    static WKWebView *ohne, *mit;
    if (startWerte[@"ks"]) return;
    SEL wahl = @selector(initWithFrame:configuration:);
    CGRect rahmen = CGRectMake(0, 0, 390, 800);
    NSString *da = @"document.readyState==='complete'&&location.protocol==='https:'?1:0";
    if (!ohne) {
        WKWebViewConfiguration *k = [[WKWebViewConfiguration alloc] init];
        ohne = ((id (*)(id, SEL, CGRect, WKWebViewConfiguration *))echtesInit)([WKWebView alloc], wahl, rahmen, k);
        [ohne loadRequest:[NSURLRequest requestWithURL:web.URL]];
        [self startSetzen:@"kb"];
        return;
    }
    long jetzt = (long)(([NSDate timeIntervalSinceReferenceDate] - startBeginn) * 1000);
    if (!mit && (startWerte[@"kd"] || jetzt - [startWerte[@"kb"] longValue] > 30000)) {
        mit = [[WKWebView alloc] initWithFrame:rahmen configuration:[[WKWebViewConfiguration alloc] init]];
        [mit loadRequest:[NSURLRequest requestWithURL:web.URL]];
        [self startSetzen:@"kc"];
        return;
    }
    if (!startWerte[@"kd"]) [ohne evaluateJavaScript:da completionHandler:^(id wert, NSError *fehler) { if ([wert intValue] == 1) [RundgangSonde startSetzen:@"kd"]; }];
    if (mit) [mit evaluateJavaScript:da completionHandler:^(id wert, NSError *fehler) { if ([wert intValue] == 1) [RundgangSonde startSetzen:@"ks"]; }];
}

+ (void)startTakt:(NSTimer *)zeitgeber {
    NSTimeInterval jetzt = [NSDate timeIntervalSinceReferenceDate];
    long pause = (long)((jetzt - startZuletzt) * 1000);
    startZuletzt = jetzt;
    if (pause > [startWerte[@"hg"] longValue]) startWerte[@"hg"] = @(pause);
    if (jetzt - startBeginn > 300) { [zeitgeber invalidate]; return; }
    WKWebView *web = nil;
    UIWindow *fenster = nil;
    for (UIScene *szene in UIApplication.sharedApplication.connectedScenes) {
        if (![szene isKindOfClass:[UIWindowScene class]]) continue;
        for (UIWindow *w in ((UIWindowScene *)szene).windows) {
            WKWebView *gefunden = [self webIn:w];
            if (gefunden) { web = gefunden; fenster = w; break; }
        }
        if (web) break;
    }
    if (!web || !fenster) return;
    [self startSetzen:@"wd"];
    @try { if ([[web valueForKey:@"_webProcessIdentifier"] intValue] > 0) [self startSetzen:@"pr"]; } @catch (NSException *e) { startWerte[@"pr"] = @(-1); }
    startWerte[@"fo"] = @((long)(web.estimatedProgress * 100));
    if (web.URL.host) [self startSetzen:@"ur"];
    if (web.estimatedProgress > 0) [self startSetzen:@"pa"];
    if (web.estimatedProgress > 0.11) [self startSetzen:@"pw"];
    if (web.URL.host && !startWerte[@"vs"]) {
        [self startSetzen:@"vs"];
        NSURL *ziel = [NSURL URLWithString:[NSString stringWithFormat:@"%@://%@/api/version", web.URL.scheme, web.URL.host]];
        [[[NSURLSession sessionWithConfiguration:[NSURLSessionConfiguration ephemeralSessionConfiguration]] dataTaskWithURL:ziel completionHandler:^(NSData *d, NSURLResponse *r, NSError *f) {
            long code = [r isKindOfClass:[NSHTTPURLResponse class]] ? (long)((NSHTTPURLResponse *)r).statusCode : -1;
            dispatch_async(dispatch_get_main_queue(), ^{ [RundgangSonde startSetzen:@"ve"]; startWerte[@"vc"] = @(code); });
        }] resume];
    }
    [web evaluateJavaScript:@"JSON.stringify(window.__rgStart&&location.protocol==='https:'?window.__rgStart.lies():{})" completionHandler:^(id ergebnis, NSError *fehler) {
        if (![ergebnis isKindOfClass:[NSString class]]) return;
        [RundgangSonde startSetzen:@"js"];
        startWerte[@"jz"] = @((long)(([NSDate timeIntervalSinceReferenceDate] - startBeginn) * 1000));
        NSDictionary *seite = [NSJSONSerialization JSONObjectWithData:[(NSString *)ergebnis dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
        if (![seite isKindOfClass:[NSDictionary class]] || !seite[@"to"]) return;
        // Bis die Seite steht und eine Sekunde danach, dann bleibt der Stand
        if (startWerte[@"jc"] && ([NSDate timeIntervalSinceReferenceDate] - startBeginn) * 1000 > [startWerte[@"jc"] doubleValue] + 1000) { startWerte[@"zu"] = @1; return; }
        startWerte[@"se"] = seite;
        if ([seite[@"rs"] isEqual:@"complete"] && [seite[@"ih"] intValue] > 0) [RundgangSonde startSetzen:@"jc"];
    }];
    if (!startWerte[@"jc"] && web.URL.host && jetzt - startBeginn > (startStill ? 90 : 20)) [self startKontrolle:web];
    if (!startAnsicht) {
        startAnsicht = [[UIView alloc] initWithFrame:CGRectMake(0, 0, 2, 2)];
        startAnsicht.userInteractionEnabled = NO;
        startAnsicht.isAccessibilityElement = YES;
        startAnsicht.accessibilityIdentifier = @"rundgang.start";
        startAnsicht.accessibilityLabel = @"rundgang.start";
    }
    if (startAnsicht.superview != fenster) [fenster insertSubview:startAnsicht atIndex:0];
    NSData *daten = [NSJSONSerialization dataWithJSONObject:startWerte options:0 error:nil];
    if (daten) startAnsicht.accessibilityValue = [[NSString alloc] initWithData:daten encoding:NSUTF8StringEncoding];
    if (startWerte[@"zu"] && (!mitStartBild || startWerte[@"bw"])) [zeitgeber invalidate];
}

+ (void)messen {
    if (messPause) return;
    WKWebView *web = nil;
    UIWindow *fenster = nil;
    for (UIScene *szene in UIApplication.sharedApplication.connectedScenes) {
        if (![szene isKindOfClass:[UIWindowScene class]]) continue;
        for (UIWindow *w in ((UIWindowScene *)szene).windows) {
            WKWebView *gefunden = [self webIn:w];
            if (gefunden) { web = gefunden; fenster = w; break; }
        }
        if (web) break;
    }
    if (!web || !fenster) return;
    if (!sondenAnsicht) {
        sondenAnsicht = [[UIView alloc] initWithFrame:CGRectMake(0, 0, 2, 2)];
        sondenAnsicht.backgroundColor = [UIColor clearColor];
        sondenAnsicht.userInteractionEnabled = NO;
        sondenAnsicht.isAccessibilityElement = YES;
        sondenAnsicht.accessibilityIdentifier = @"rundgang.sonde";
        sondenAnsicht.accessibilityLabel = @"rundgang.sonde";
        sondenAnsicht.accessibilityValue = @"{}";
    }
    // Ganz hinten (Index 0): die Abfrage des Tests findet sie als Erstes, ohne den Baum der Seite zu durchlaufen
    if (sondenAnsicht.superview != fenster) [fenster insertSubview:sondenAnsicht atIndex:0];
    else if (fenster.subviews.firstObject != sondenAnsicht) [fenster sendSubviewToBack:sondenAnsicht];
    if (kiPruefen) [web evaluateJavaScript:kKi completionHandler:nil];
    if (jetztOhneGlas) [web evaluateJavaScript:@"window.__rgQuer&&window.__rgQuer.spaeter()" completionHandler:nil];
    if (mitVoice) {
        id fokus = UIAccessibilityFocusedElement(UIAccessibilityNotificationVoiceOverIdentifier);
        [web evaluateJavaScript:[NSString stringWithFormat:@"window.__rgVO={an:%d,fo:'%@'}", UIAccessibilityIsVoiceOverRunning(), fokus ? NSStringFromClass([fokus class]) : @""] completionHandler:nil];
    }
    if (mitQuer) {
        // Rahmen der WebView und des Fensters: folgt die Hülle der Drehung?
        CGSize a = web.bounds.size, b = fenster.bounds.size;
        [web evaluateJavaScript:[NSString stringWithFormat:@"window.__rgNativ='Web %.0fx%.0f Fenster %.0fx%.0f'", a.width, a.height, b.width, b.height] completionHandler:nil];
    }
    if (mitRoll) {
        NSMutableArray *liste = [NSMutableArray array];
        [RundgangSonde rollerListe:web in:liste];
        [web evaluateJavaScript:[NSString stringWithFormat:@"window.__rgRollNativ='%@'", [liste componentsJoinedByString:@"; "]] completionHandler:nil];
    }
    [web evaluateJavaScript:kMessung completionHandler:^(id ergebnis, NSError *fehler) {
        if ([ergebnis isKindOfClass:[NSString class]]) sondenAnsicht.accessibilityValue = ergebnis;
    }];
}

@end
