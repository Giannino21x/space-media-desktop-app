import UIKit
import AuthenticationServices
import Capacitor

/// Anmeldung bei Microsoft, Google und Co. in einem eigenen Fenster über der App
/// (Item 370, ab 1.0.9). Bisher gab Capacitor die Anmeldeadresse an Safari: die
/// Person wechselte die App, iOS fragte «In … öffnen?», und Outlook scheiterte beim
/// ersten Versuch mit AADSTS165000 (Befund Item 368).
///
/// Jetzt öffnet die Web-App die Adresse über dieses Plugin in einer
/// ASWebAuthenticationSession. Sie ist ephemer (keine Safari-Cookies hinein oder
/// hinaus, kein Hinweis «… möchte … zum Anmelden verwenden») und schliesst sich
/// selbst, sobald /verbunden die Adresse spacemedia://… aufruft.
///
///   Web -> Nativ: Capacitor.Plugins.NativeAnmeldung.start({ url, schema: 'spacemedia' })
///                 url: nur https://; schema: nur «spacemedia» (fest, sonst UNGUELTIG)
///   Antwort:      { url: 'spacemedia://…' } oder Fehler mit code
///                 ABGEBROCHEN (Person hat geschlossen) · ERSETZT (neuer Start, z. B. nach
///                 Neuladen der Seite, löst die alte Sitzung ab) · UNGUELTIG · FEHLER
///   Gegenstück:   src/lib/apps/native-anmeldung.ts im Web-Repo (prüft state und Schema).
@objc(NativeAnmeldung)
final class NativeAnmeldung: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    let identifier = "NativeAnmeldung"
    let jsName = "NativeAnmeldung"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
    ]

    /// Rückkehr nur über das eigene Schema (Info.plist CFBundleURLSchemes)
    private static let schema = "spacemedia"

    /// Die laufende Sitzung muss gehalten werden, sonst endet sie sofort
    private var sitzung: ASWebAuthenticationSession?
    /// Ihr Aufruf: wird abgelöst, bevor die Sitzung abbricht (cancel() meldet sich nicht verlässlich zurück)
    private var aufruf: CAPPluginCall?

    @objc func start(_ call: CAPPluginCall) {
        guard let roh = call.getString("url"),
              let url = URL(string: roh),
              url.scheme?.lowercased() == "https",
              url.host?.isEmpty == false else {
            call.reject("Adresse ungültig", "UNGUELTIG")
            return
        }
        if let schema = call.getString("schema"), schema.lowercased() != Self.schema {
            call.reject("Schema nicht erlaubt", "UNGUELTIG")
            return
        }
        DispatchQueue.main.async {
            guard self.fenster() != nil else {
                call.reject("Kein Fenster für die Anmeldung", "FEHLER")
                return
            }
            // A start while one runs (the page reloaded during sign-in, its promise is gone): the new one wins
            self.aufruf?.reject("Abgelöst", "ERSETZT")
            self.aufruf = nil
            self.sitzung?.cancel()
            final class Box { weak var sitzung: ASWebAuthenticationSession? }
            let diese = Box()
            let fertig: ASWebAuthenticationSession.CompletionHandler = { [weak self] rueckkehr, fehler in
                DispatchQueue.main.async {
                    // Abgelöst: der Aufruf ist schon mit ERSETZT beendet
                    guard let self, let eigene = diese.sitzung, self.sitzung === eigene else { return }
                    self.sitzung = nil
                    self.aufruf = nil
                    if let rueckkehr, rueckkehr.scheme?.lowercased() == Self.schema {
                        call.resolve(["url": rueckkehr.absoluteString])
                    } else if let fehler = fehler as? ASWebAuthenticationSessionError, fehler.code == .canceledLogin {
                        call.reject("Abgebrochen", "ABGEBROCHEN")
                    } else {
                        call.reject("Anmeldung nicht abgeschlossen", "FEHLER")
                    }
                }
            }
            let neu: ASWebAuthenticationSession
            if #available(iOS 17.4, *) {
                neu = ASWebAuthenticationSession(url: url, callback: .customScheme(Self.schema), completionHandler: fertig)
            } else {
                neu = ASWebAuthenticationSession(url: url, callbackURLScheme: Self.schema, completionHandler: fertig)
            }
            neu.presentationContextProvider = self
            neu.prefersEphemeralWebBrowserSession = true
            diese.sitzung = neu
            self.sitzung = neu
            self.aufruf = call
            if !neu.start() {
                self.sitzung = nil
                self.aufruf = nil
                call.reject("Anmeldung liess sich nicht öffnen", "FEHLER")
            }
        }
    }

    // MARK: - ASWebAuthenticationPresentationContextProviding

    /// Das Fenster der App (iOS ruft das auf dem Hauptthread)
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        fenster() ?? ASPresentationAnchor()
    }

    /// Fenster der App; start() prüft vorher, dass es eines gibt
    private func fenster() -> UIWindow? {
        if let fenster = bridge?.viewController?.view.window { return fenster }
        let szene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        return szene?.windows.first { $0.isKeyWindow } ?? szene?.windows.first
    }
}
