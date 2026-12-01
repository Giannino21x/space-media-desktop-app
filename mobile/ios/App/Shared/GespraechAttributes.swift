import ActivityKit
import AppIntents
import Foundation

/// Live Activity eines Gesprächs mit einem Bot (ab 1.0.9, Auftrag 01.12.2026: «Gespräch läuft bei gesperrtem
/// iPhone weiter», Vorbild Aufbau eines Anrufs). Gehört zu BEIDEN Targets: App (startet, aktualisiert, beendet)
/// und SpaceLiveActivity (zeichnet Dynamic Island und Sperrbildschirm).
///
/// Die Web-App meldet über webkit.messageHandlers.gespraechInsel (GespraechInsel.swift), Gegenstück
/// src/lib/mobile/gespraech-insel.ts im Web-Repo.
@available(iOS 16.2, *)
struct GespraechAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// Ab hier zählt die Uhr; die Uhr läuft nativ (Text(timerInterval:))
        var start: Date
        /// Mikrofon aus
        var stumm: Bool
    }

    /// Name des Bots («Postino»)
    var bot: String
    /// Bildname der Figur (figur-<art>.png im Widget), z. B. «postfach»
    var figur: String
}

enum GespraechLink {
    /// Tipp auf Insel oder Sperrbildschirm: zurück ins Gespräch (die App zeigt es noch)
    static let oeffnen = URL(string: "spacemedia://gespraech")!
}

/// Mitteilungen der Knöpfe an GespraechInsel (gleicher Prozess: LiveActivityIntent läuft in der App)
enum GespraechMitteilung {
    static let stumm = Notification.Name("ch.spacemedia.gespraech.stumm")
    static let beenden = Notification.Name("ch.spacemedia.gespraech.beenden")
}

/// «Stumm» in Insel und Sperrbildschirm: schaltet das Mikrofon um, ohne die App zu öffnen. Läuft im Prozess der
/// App (Hintergrund-Audio hält sie während des Gesprächs wach); GespraechInsel gibt es an die Web-App weiter.
@available(iOS 17.0, *)
struct GespraechStummIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Mikrofon stumm schalten"

    init() {}

    func perform() async throws -> some IntentResult {
        await MainActor.run {
            NotificationCenter.default.post(name: GespraechMitteilung.stumm, object: nil)
        }
        return .result()
    }
}

/// «Beenden» in Insel und Sperrbildschirm: legt auf, ohne die App zu öffnen.
@available(iOS 17.0, *)
struct GespraechBeendenIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Gespräch beenden"

    init() {}

    func perform() async throws -> some IntentResult {
        await MainActor.run {
            NotificationCenter.default.post(name: GespraechMitteilung.beenden, object: nil)
        }
        return .result()
    }
}
