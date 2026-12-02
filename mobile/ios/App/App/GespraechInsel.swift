import ActivityKit
import Foundation
import UIKit
import WebKit

/// Brücke Web-App → Live Activity eines Gesprächs mit einem Bot (ab 1.0.9). Gegenstück:
/// src/lib/mobile/gespraech-insel.ts im Web-Repo.
///
///   Web -> Nativ: webkit.messageHandlers.gespraechInsel.postMessage(
///                 {action: "start", bot, figur, startMs, stumm} | {action: "stand", stumm} | {action: "ende"})
///                 Dazu sendet ein Skript bei JEDEM neuen Dokument {action: "seite"}: ein neu geladenes Dokument hat
///                 kein laufendes Gespräch mehr (Neuladen, Absturz des Web-Prozesses), die Insel endet.
///   Nativ -> Web: window.__nativeGespraech('stumm' | 'laut' | 'beenden') — die Web-App antwortet 'ok', sobald sie
///                 den Befehl genommen hat. Ohne 'ok' im Rückruf von evaluateJavaScript gilt er als nicht angekommen:
///                 «Beenden» beendet die Insel trotzdem, «Stumm» springt zurück.
///   Flag:         html[data-native-gespraech="1"]
///
/// Endet die App (Wegwischen), endet die Insel in applicationWillTerminate; wird der Prozess hart beendet, beim
/// nächsten Start (attach). Unter iOS 16.2 oder mit abgeschalteten Live Activities ein stiller No-Op.
final class GespraechInsel: NSObject, WKScriptMessageHandler {
    private weak var webView: WKWebView?
    /// Activity<GespraechAttributes> — als Any, weil die Klasse auch unter iOS 15 lebt.
    private var aktivitaet: Any?
    private var stumm = false

    func attach(to webView: WKWebView) {
        self.webView = webView
        let inhalt = webView.configuration.userContentController
        inhalt.add(self, name: "gespraechInsel")
        inhalt.addUserScript(WKUserScript(
            source: "document.documentElement.dataset.nativeGespraech = '1';"
                + "try { webkit.messageHandlers.gespraechInsel.postMessage({ action: 'seite' }) } catch (e) {}",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        let zentrale = NotificationCenter.default
        zentrale.addObserver(self, selector: #selector(stummAngetippt), name: GespraechMitteilung.stumm, object: nil)
        zentrale.addObserver(self, selector: #selector(beendenAngetippt), name: GespraechMitteilung.beenden, object: nil)
        zentrale.addObserver(self, selector: #selector(appEndet), name: UIApplication.willTerminateNotification, object: nil)
        // Die App wurde während eines Gesprächs beendet: das Gespräch ist weg, die Insel darf nicht bleiben.
        if #available(iOS 16.2, *) {
            Task { await Self.alleBeenden() }
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        // Nur die App selbst (Hauptrahmen, eigener Host): ein eingebetteter Rahmen schreibt keinen Text auf den
        // Sperrbildschirm und beendet keine laufende Insel
        guard #available(iOS 16.2, *), message.frameInfo.isMainFrame,
              message.frameInfo.securityOrigin.host == webView?.url?.host,
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }
        Task { @MainActor in
            switch action {
            case "start": await self.start(body)
            case "stand": await self.stand(stumm: body["stumm"] as? Bool ?? false)
            case "ende", "seite": await self.ende()
            default: break
            }
        }
    }

    // MARK: - Knöpfe der Insel (App Intents)

    @objc private func stummAngetippt() {
        guard aktivitaet != nil else { return }
        let neu = !stumm
        if #available(iOS 16.2, *) {
            Task { @MainActor in await self.stand(stumm: neu) }
        }
        befehl(neu ? "stumm" : "laut") { [weak self] angekommen in
            // Nicht angekommen: der Knopf zeigt wieder, was wirklich gilt
            guard !angekommen, let self else { return }
            if #available(iOS 16.2, *) {
                Task { @MainActor in await self.stand(stumm: !neu) }
            }
        }
    }

    @objc private func beendenAngetippt() {
        befehl("beenden") { _ in }
        // Auflegen gilt sofort, auch wenn die Web-App nicht antwortet
        if #available(iOS 16.2, *) {
            Task { @MainActor in await self.ende() }
        }
    }

    /// Ruft die Web-App; `fertig(true)` nur, wenn sie 'ok' zurückgibt (der Befehl ist dort angekommen).
    private func befehl(_ wort: String, fertig: @escaping (Bool) -> Void) {
        guard let webView else { fertig(false); return }
        let skript = "window.__nativeGespraech ? window.__nativeGespraech('\(wort)') : 'fehlt'"
        webView.evaluateJavaScript(skript) { ergebnis, fehler in
            let angekommen = fehler == nil && (ergebnis as? String) == "ok"
            if !angekommen {
                NSLog("[GespraechInsel] Befehl \(wort) nicht angekommen: \(fehler?.localizedDescription ?? String(describing: ergebnis))")
            }
            fertig(angekommen)
        }
    }

    @objc private func appEndet() {
        guard #available(iOS 16.2, *) else { return }
        // Wenige Sekunden bleiben; nicht auf dem Hauptfaden warten, den die Aufgabe braucht
        let fertig = DispatchSemaphore(value: 0)
        Task.detached {
            await Self.alleBeenden()
            fertig.signal()
        }
        _ = fertig.wait(timeout: .now() + 1.5)
    }

    // MARK: - ActivityKit

    @available(iOS 16.2, *)
    @MainActor
    private func start(_ body: [String: Any]) async {
        let bot = (body["bot"] as? String).flatMap { $0.isEmpty ? nil : String($0.prefix(40)) } ?? "Bot"
        let figur = (body["figur"] as? String).flatMap { Self.istFigur($0) ? $0 : nil } ?? "space"
        let beginn = (body["startMs"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) } ?? Date()
        let neuStumm = body["stumm"] as? Bool ?? false
        let content = ActivityContent(state: GespraechAttributes.ContentState(start: beginn, stumm: neuStumm), staleDate: nil)

        if let laufend = aktivitaet as? Activity<GespraechAttributes>, laufend.activityState == .active,
           laufend.attributes.bot == bot, laufend.attributes.figur == figur {
            stumm = neuStumm
            await laufend.update(content)
            return
        }
        // Anderer Bot (Name kam später, Wechsel): neue Insel statt einer falschen. Stumm erst nach ende() setzen,
        // das ihn zurücksetzt: sonst glaubt die Brücke «laut», während die neue Insel «stumm» zeigt.
        await ende()
        stumm = neuStumm
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        do {
            aktivitaet = try Activity.request(
                attributes: GespraechAttributes(bot: bot, figur: figur),
                content: content,
                pushType: nil
            )
        } catch {
            NSLog("[GespraechInsel] Start fehlgeschlagen: \(error.localizedDescription)")
        }
    }

    @available(iOS 16.2, *)
    @MainActor
    private func stand(stumm neu: Bool) async {
        stumm = neu
        guard let laufend = aktivitaet as? Activity<GespraechAttributes>, laufend.activityState == .active else { return }
        let state = GespraechAttributes.ContentState(start: laufend.content.state.start, stumm: neu)
        await laufend.update(ActivityContent(state: state, staleDate: nil))
    }

    @available(iOS 16.2, *)
    @MainActor
    private func ende() async {
        aktivitaet = nil
        stumm = false
        await Self.alleBeenden()
    }

    @available(iOS 16.2, *)
    private static func alleBeenden() async {
        for activity in Activity<GespraechAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    /// Nur Bildnamen, wie das Widget sie trägt (figur-<art>.png)
    private static func istFigur(_ wert: String) -> Bool {
        wert.range(of: "^[a-z0-9]{1,30}$", options: .regularExpression) != nil
    }
}
