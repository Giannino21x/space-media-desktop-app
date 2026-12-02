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
///                 ABGEBROCHEN (Person hat geschlossen) · LAEUFT · UNGUELTIG · FEHLER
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
            guard self.sitzung == nil else {
                call.reject("Eine Anmeldung läuft schon", "LAEUFT")
                return
            }
            let fertig: ASWebAuthenticationSession.CompletionHandler = { [weak self] rueckkehr, fehler in
                DispatchQueue.main.async {
                    self?.sitzung = nil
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
            self.sitzung = neu
            if !neu.start() {
                self.sitzung = nil
                call.reject("Anmeldung liess sich nicht öffnen", "FEHLER")
            }
        }
    }

    // MARK: - ASWebAuthenticationPresentationContextProviding

    /// Das Fenster der App (iOS ruft das auf dem Hauptthread)
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        if let fenster = bridge?.viewController?.view.window { return fenster }
        let szene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        return szene?.windows.first { $0.isKeyWindow } ?? szene?.windows.first ?? ASPresentationAnchor()
    }
}
