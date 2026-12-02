import ActivityKit
import AppIntents
import SwiftUI
import UIKit
import WidgetKit

/// Gespräch mit einem Bot in Dynamic Island und auf dem Sperrbildschirm (ab 1.0.9). Aufbau wie ein laufender Anruf:
/// kompakt die Figur links und die Zeit rechts; aufgeklappt und auf dem Sperrbildschirm Figur, Name, Zeit, «Stumm»
/// und «Beenden». Gestartet und beendet von der App (GespraechInsel.swift), die Uhr zählt hier selbst.
/// Farben aus Liquid Glass Black / Raven: dunkles Glas, Akzent Blau (#0A84FF), Beenden im Fehlerrot der App.
private let akzent = Color(red: 0.039, green: 0.518, blue: 1.0)
private let beendenRot = Color(red: 1.0, green: 0.271, blue: 0.227)
private let knopfGlas = Color.white.opacity(0.16)

/// Figur aus dem Widget (Ordner Figuren/figur-<art>.png), sonst SPACE Bot
private func figurBild(_ art: String) -> UIImage? {
    func laden(_ name: String) -> UIImage? {
        Bundle.main.path(forResource: "figur-\(name)", ofType: "png", inDirectory: "Figuren")
            .flatMap { UIImage(contentsOfFile: $0) }
    }
    return laden(art) ?? laden("space")
}

@available(iOS 16.2, *)
private struct Figur: View {
    let art: String
    let groesse: CGFloat

    var body: some View {
        Group {
            if let bild = figurBild(art) {
                Image(uiImage: bild).resizable().scaledToFill()
            } else {
                Image(systemName: "person.wave.2.fill").resizable().scaledToFit().padding(groesse * 0.2)
            }
        }
        .frame(width: groesse, height: groesse)
        .clipShape(Circle())
        .accessibilityHidden(true)
    }
}

@available(iOS 16.2, *)
private struct Zeit: View {
    let start: Date

    var body: some View {
        Text(timerInterval: start...Date.distantFuture, countsDown: false)
            .monospacedDigit()
            .multilineTextAlignment(.trailing)
    }
}

/// «Stumm»: ab iOS 17 per App Intent, ohne die App zu öffnen. Darunter gibt es keinen Knopf (ein Link öffnete nur die
/// App und täuschte Stumm vor); der Tipp auf die Insel öffnet das Gespräch.
@available(iOS 16.2, *)
private struct StummKnopf: View {
    let stumm: Bool
    let groesse: CGFloat

    private var kreis: some View {
        Image(systemName: stumm ? "mic.slash.fill" : "mic.fill")
            .font(.system(size: groesse * 0.42, weight: .semibold))
            .foregroundStyle(stumm ? Color.black : Color.white)
            .frame(width: groesse, height: groesse)
            .background(stumm ? Color.white : knopfGlas, in: Circle())
    }

    var body: some View {
        if #available(iOS 17.0, *) {
            Button(intent: GespraechStummIntent()) { kreis }
                .buttonStyle(.plain)
                .accessibilityLabel(stumm ? "Mikrofon einschalten" : "Mikrofon stumm schalten")
        }
    }
}

@available(iOS 16.2, *)
private struct BeendenKnopf: View {
    let groesse: CGFloat

    private var kreis: some View {
        Image(systemName: "phone.down.fill")
            .font(.system(size: groesse * 0.42, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: groesse, height: groesse)
            .background(beendenRot, in: Circle())
    }

    var body: some View {
        if #available(iOS 17.0, *) {
            Button(intent: GespraechBeendenIntent()) { kreis }
                .buttonStyle(.plain)
                .accessibilityLabel("Gespräch beenden")
        }
    }
}

@available(iOS 16.2, *)
private struct Zeile: View {
    let context: ActivityViewContext<GespraechAttributes>

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(context.attributes.bot)
                .font(.headline)
                .foregroundStyle(.white)
                .lineLimit(1)
            HStack(spacing: 6) {
                Zeit(start: context.state.start)
                if context.state.stumm {
                    Text("· Stumm")
                }
            }
            .font(.subheadline)
            .foregroundStyle(.white.opacity(0.7))
            .lineLimit(1)
        }
    }
}

@available(iOS 16.2, *)
struct GespraechLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: GespraechAttributes.self) { context in
            HStack(spacing: 14) {
                Figur(art: context.attributes.figur, groesse: 48)
                Zeile(context: context)
                Spacer(minLength: 8)
                StummKnopf(stumm: context.state.stumm, groesse: 44)
                BeendenKnopf(groesse: 44)
            }
            .padding(.horizontal, 18)
            .padding(.vertical, 14)
            .activityBackgroundTint(Color.black.opacity(0.78))
            .activitySystemActionForegroundColor(.white)
            .widgetURL(GespraechLink.oeffnen)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Figur(art: context.attributes.figur, groesse: 44)
                        .padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.center) {
                    Zeile(context: context)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 16) {
                        Spacer(minLength: 0)
                        StummKnopf(stumm: context.state.stumm, groesse: 44)
                        BeendenKnopf(groesse: 44)
                    }
                    .padding(.horizontal, 6)
                    .padding(.top, 4)
                }
            } compactLeading: {
                Figur(art: context.attributes.figur, groesse: 22)
                    .padding(.leading, 2)
            } compactTrailing: {
                Zeit(start: context.state.start)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(context.state.stumm ? .white.opacity(0.6) : akzent)
                    .frame(maxWidth: 52, alignment: .trailing)
            } minimal: {
                Figur(art: context.attributes.figur, groesse: 20)
            }
            .widgetURL(GespraechLink.oeffnen)
            .keylineTint(akzent)
        }
    }
}
