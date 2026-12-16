// Sonde für den Rundgang im Simulator (Auftrag 40, 16.12.2026).
//
// Nur im Simulator-Build des Rundgangs: ziel-einrichten.rb hängt diese Datei erst im Lauf
// (.github/scripts/rundgang.sh) an das Ziel App. Archiv und TestFlight sehen sie nie.
// Läuft nur, wenn der UI-Test die App mit RUNDGANG_SONDE=1 startet.
//
// Liest jede halbe Sekunde feste Merkmale der Seite (Attribute am html, Pfad, Masse) und legt
// sie als Wert eines unsichtbaren Bedienelements «rundgang.sonde» ab. Nie Inhalte der Seite:
// keine Texte, keine Antworten, keine Felder.
@import UIKit;
@import WebKit;

@interface RundgangSonde : NSObject
@end

@implementation RundgangSonde

static UIView *sondenAnsicht = nil;

static NSString *const kMessung =
    @"(function(){try{var d=document.documentElement,r={};"
    "r.b=d.dataset.baukasten||'';r.t=d.dataset.theme||'';r.k=d.dataset.kbOpen||'';"
    "r.ko=(getComputedStyle(d).getPropertyValue('--kb-offset-global')||'').trim();"
    "r.p=location.pathname;r.rs=document.readyState;"
    "r.vh=Math.round(window.visualViewport?visualViewport.height:0);r.ih=innerHeight;"
    "var m=document.querySelector('.chat-messages');r.e=-1;"
    "if(m){var s=m;while(s&&s!==document.body){var o=getComputedStyle(s).overflowY;"
    "if((o==='auto'||o==='scroll')&&s.scrollHeight>s.clientHeight+2)break;s=s.parentElement}"
    "if(!s||s===document.body)s=document.scrollingElement;"
    "r.e=Math.round(s.scrollHeight-s.scrollTop-s.clientHeight)}"
    "return JSON.stringify(r)}catch(x){return '{\"x\":1}'}})()";

+ (void)load {
    NSDictionary *umgebung = [[NSProcessInfo processInfo] environment];
    if (![umgebung[@"RUNDGANG_SONDE"] isEqualToString:@"1"]) return;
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
