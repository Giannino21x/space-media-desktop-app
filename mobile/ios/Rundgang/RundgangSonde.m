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
// Liest jede halbe Sekunde feste Merkmale der Seite (Attribute am html, Pfad, Masse) und legt
// sie als Wert eines unsichtbaren Bedienelements «rundgang.sonde» ab. Nie Inhalte der Seite:
// keine Texte, keine Antworten, keine Felder.
@import UIKit;
@import WebKit;
#import <objc/runtime.h>

@interface RundgangSonde : NSObject
@end

@implementation RundgangSonde

static UIView *sondenAnsicht = nil;

static NSString *const kMessung =
    @"(function(){try{var d=document.documentElement,r={};"
    "r.b=d.dataset.baukasten||'';r.t=d.dataset.theme||'';r.k=d.dataset.kbOpen||'';"
    "r.ko=(getComputedStyle(d).getPropertyValue('--kb-offset-global')||'').trim();"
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
    "return JSON.stringify(r)}catch(x){return '{\"x\":1}'}})()";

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

static IMP echtesInit = NULL;

/// initWithFrame:configuration: mit dem Skript der Nachstellung, bevor die Seite das erste Mal lädt
static id rundgangInit(id selbst, SEL wahl, CGRect rahmen, WKWebViewConfiguration *konfiguration) {
    if (konfiguration) {
        WKUserScript *skript = [[WKUserScript alloc] initWithSource:kKalender
                                                      injectionTime:WKUserScriptInjectionTimeAtDocumentStart
                                                   forMainFrameOnly:YES];
        [konfiguration.userContentController addUserScript:skript];
    }
    return ((id (*)(id, SEL, CGRect, WKWebViewConfiguration *))echtesInit)(selbst, wahl, rahmen, konfiguration);
}

+ (void)load {
    NSDictionary *umgebung = [[NSProcessInfo processInfo] environment];
    if (![umgebung[@"RUNDGANG_SONDE"] isEqualToString:@"1"]) return;
    if ([[[NSProcessInfo processInfo] arguments] containsObject:@"-RundgangKalender"]) {
        Method m = class_getInstanceMethod([WKWebView class], @selector(initWithFrame:configuration:));
        if (m) echtesInit = method_setImplementation(m, (IMP)rundgangInit);
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        NSTimer *zeitgeber = [NSTimer timerWithTimeInterval:0.5 repeats:YES block:^(NSTimer *t) {
            [RundgangSonde messen];
        }];
        [[NSRunLoop mainRunLoop] addTimer:zeitgeber forMode:NSRunLoopCommonModes];
    });
}

+ (WKWebView *)webIn:(UIView *)ansicht {
    if ([ansicht isKindOfClass:[WKWebView class]]) return (WKWebView *)ansicht;
    for (UIView *kind in ansicht.subviews) {
        WKWebView *gefunden = [self webIn:kind];
        if (gefunden) return gefunden;
    }
    return nil;
}

+ (void)messen {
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
    [web evaluateJavaScript:kMessung completionHandler:^(id ergebnis, NSError *fehler) {
        if ([ergebnis isKindOfClass:[NSString class]]) sondenAnsicht.accessibilityValue = ergebnis;
    }];
}

@end
