import UIKit
import CoreHaptics
import AudioToolbox
import Capacitor

/// Haptik Stufe 2 (Plan: Design, Auftrag 24, 16.12.2026; zuerst im TestFlight-Build «Tunnel»).
///
/// Ersetzt in dieser Hülle das Plugin @capacitor/haptics 8.0.2 unter demselben Namen
/// «Haptics»: registerPluginInstance in NativeChromeViewController.capacitorDidLoad läuft
/// nach den Plugins aus dem Paket und überschreibt den Eintrag (CapacitorBridge 8.3.4).
/// So wirkt es ohne Änderung an der Web-App, die window.Capacitor.Plugins.Haptics ruft
/// (src/lib/mobile/haptics.ts im Web-Repo).
///
/// Unterschiede zum Paket, nach dem Muster von Telegram (HapticFeedback.swift):
///   - Generatoren bleiben bestehen und sind vorbereitet (prepare): der Puls kommt ohne
///     die Wartezeit eines neuen Generators. Das Paket baut für jeden Puls einen neuen.
///   - selectionChanged() tippt auch ohne vorheriges selectionStart(). Im Paket blieben
///     diese Aufrufe stumm.
///   - Neu: Stärke 0 bis 1 (`intensity`), die Arten SOFT und RIGID, `prepare` vor einer
///     Geste, drei eigene Muster (`pattern`), `capabilities`.
///
/// Alles läuft über UIFeedbackGenerator und folgt damit dem Schalter «Systemhaptik» des
/// iPhones. Nur vibrate() nutzt wie im Paket Core Haptics.
///
///   Web -> Nativ (wie das Paket):
///     impact({ style: 'LIGHT'|'MEDIUM'|'HEAVY'|'SOFT'|'RIGID', intensity?: 0..1 })
///     notification({ type: 'SUCCESS'|'WARNING'|'ERROR' })
///     selectionStart() · selectionChanged() · selectionEnd() · vibrate({ duration?: ms })
///   Neu:
///     prepare({ style?, type?, selection?: true })  ohne Angabe: LIGHT, MEDIUM, Meldung, Auswahl
///     pattern({ name: 'abhaken'|'zuhoeren'|'erledigt' })
///     capabilities() -> { stufe: 2, styles, patterns, intensity: true }
@objc(HaptikPlugin)
final class HaptikPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "HaptikPlugin"
    let jsName = "Haptics"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "impact", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "notification", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "selectionStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "selectionChanged", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "selectionEnd", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vibrate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pattern", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "capabilities", returnType: CAPPluginReturnPromise),
    ]

    private static let stile: [String: UIImpactFeedbackGenerator.FeedbackStyle] = [
        "LIGHT": .light, "MEDIUM": .medium, "HEAVY": .heavy, "SOFT": .soft, "RIGID": .rigid,
    ]
    private static let arten: [String: UINotificationFeedbackGenerator.FeedbackType] = [
        "SUCCESS": .success, "WARNING": .warning, "ERROR": .error,
    ]
    private static let musterNamen = ["abhaken", "zuhoeren", "erledigt"]

    // Nur auf dem Hauptfaden anfassen
    private var stoss: [Int: UIImpactFeedbackGenerator] = [:]  // Schlüssel: FeedbackStyle.rawValue
    private var meldung: UINotificationFeedbackGenerator?
    private var auswahl: UISelectionFeedbackGenerator?
    private var motor: CHHapticEngine?

    // MARK: - Generatoren

    private func stossGenerator(_ stil: UIImpactFeedbackGenerator.FeedbackStyle) -> UIImpactFeedbackGenerator {
        if let g = stoss[stil.rawValue] { return g }
        let g = UIImpactFeedbackGenerator(style: stil)
        stoss[stil.rawValue] = g
        return g
    }

    private func meldungGenerator() -> UINotificationFeedbackGenerator {
        if let g = meldung { return g }
        let g = UINotificationFeedbackGenerator()
        meldung = g
        return g
    }

    private func auswahlGenerator() -> UISelectionFeedbackGenerator {
        if let g = auswahl { return g }
        let g = UISelectionFeedbackGenerator()
        auswahl = g
        return g
    }

    /// Puls, danach gleich wieder vorbereiten (der nächste kommt ohne Wartezeit)
    private func stossen(_ stil: UIImpactFeedbackGenerator.FeedbackStyle, _ staerke: Double?) {
        let g = stossGenerator(stil)
        if let s = staerke {
            g.impactOccurred(intensity: CGFloat(min(max(s, 0), 1)))
        } else {
            g.impactOccurred()
        }
        g.prepare()
    }

    // MARK: - Wie @capacitor/haptics

    @objc func impact(_ call: CAPPluginCall) {
        // Ohne Angabe HEAVY, wie das Paket
        let stil = Self.stile[call.getString("style") ?? ""] ?? .heavy
        let staerke = call.getDouble("intensity")
        DispatchQueue.main.async { self.stossen(stil, staerke) }
        call.resolve()
    }

    @objc func notification(_ call: CAPPluginCall) {
        let art = Self.arten[call.getString("type") ?? ""] ?? .success
        DispatchQueue.main.async {
            let g = self.meldungGenerator()
            g.notificationOccurred(art)
            g.prepare()
        }
        call.resolve()
    }

    @objc func selectionStart(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.auswahlGenerator().prepare() }
        call.resolve()
    }

    @objc func selectionChanged(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let g = self.auswahlGenerator()
            g.selectionChanged()
            g.prepare()
        }
        call.resolve()
    }

    /// Der Generator bleibt bestehen; ohne neue Vorbereitung schläft er nach ein paar Sekunden ein
    @objc func selectionEnd(_ call: CAPPluginCall) {
        call.resolve()
    }

    @objc func vibrate(_ call: CAPPluginCall) {
        let dauer = call.getDouble("duration", 300) / 1000
        DispatchQueue.main.async { self.vibrieren(dauer) }
        call.resolve()
    }

    private func vibrieren(_ dauer: Double) {
        guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else {
            AudioServicesPlayAlertSound(kSystemSoundID_Vibrate)
            return
        }
        do {
            let motor = try self.motor ?? CHHapticEngine()
            motor.isAutoShutdownEnabled = true
            self.motor = motor
            try motor.start()
            let ereignis = CHHapticEvent(
                eventType: .hapticContinuous,
                parameters: [
                    CHHapticEventParameter(parameterID: .hapticIntensity, value: 1.0),
                    CHHapticEventParameter(parameterID: .hapticSharpness, value: 1.0),
                ],
                relativeTime: 0,
                duration: dauer
            )
            try motor.makePlayer(with: CHHapticPattern(events: [ereignis], parameters: [])).start(atTime: 0)
        } catch {
            AudioServicesPlayAlertSound(kSystemSoundID_Vibrate)
        }
    }

    // MARK: - Neu in Stufe 2

    /// Zu Beginn einer Geste rufen (Finger auf dem runden Knopf, Wischen beginnt):
    /// der Puls an der Schwelle kommt dann ohne Wartezeit.
    @objc func prepare(_ call: CAPPluginCall) {
        let stil = call.getString("style").flatMap { Self.stile[$0] }
        let art = call.getString("type")
        let mitAuswahl = call.getBool("selection") ?? false
        DispatchQueue.main.async {
            if stil == nil && art == nil && !mitAuswahl {
                self.stossGenerator(.light).prepare()
                self.stossGenerator(.medium).prepare()
                self.meldungGenerator().prepare()
                self.auswahlGenerator().prepare()
                return
            }
            if let stil = stil { self.stossGenerator(stil).prepare() }
            if art != nil { self.meldungGenerator().prepare() }
            if mitAuswahl { self.auswahlGenerator().prepare() }
        }
        call.resolve()
    }

    /// Eigene Muster aus Pulsen mit Stärke und Abstand
    ///   abhaken:  harter Klick, weicher Nachklang (To-do abhaken)
    ///   zuhoeren: weich ansteigend, dann ein klarer Puls (runden Knopf halten, Zuhören beginnt)
    ///   erledigt: zwei Stufen aufwärts, dann ein weicher Ausklang (letztes To-do, Freigabe)
    @objc func pattern(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? ""
        let folge: [(Double, UIImpactFeedbackGenerator.FeedbackStyle, Double)]
        switch name {
        case "abhaken":
            folge = [(0, .rigid, 1.0), (0.055, .soft, 0.45)]
        case "zuhoeren":
            folge = [(0, .soft, 0.3), (0.06, .soft, 0.55), (0.12, .medium, 0.9)]
        case "erledigt":
            folge = [(0, .rigid, 0.6), (0.09, .rigid, 1.0), (0.2, .soft, 0.4)]
        default:
            call.reject("Unbekanntes Muster «\(name)». Bekannt: \(Self.musterNamen.joined(separator: ", "))", "UNBEKANNT")
            return
        }
        DispatchQueue.main.async {
            for (_, stil, _) in folge { self.stossGenerator(stil).prepare() }
            for (zeit, stil, staerke) in folge {
                if zeit == 0 {
                    self.stossen(stil, staerke)
                } else {
                    DispatchQueue.main.asyncAfter(deadline: .now() + zeit) { self.stossen(stil, staerke) }
                }
            }
        }
        call.resolve()
    }

    @objc func capabilities(_ call: CAPPluginCall) {
        call.resolve([
            "stufe": 2,
            "styles": Array(Self.stile.keys).sorted(),
            "patterns": Self.musterNamen,
            "intensity": true,
        ])
    }
}
