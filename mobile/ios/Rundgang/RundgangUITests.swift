import UIKit
import XCTest

/// Rundgang durch die echte Hülle im iOS-Simulator (Auftrag 40, 16.12.2026).
///
/// Fährt die festen Wege ab, legt je Weg ein Bild ab und schreibt je Weg eine Zeile
/// bestanden / gescheitert / Hinweis. Ein Weg, der scheitert, bricht den Lauf nicht ab.
/// Der Workflow (.github/scripts/rundgang.sh) startet den Test je Darstellung einmal
/// (hell, dunkel) auf einer frisch installierten App.
///
/// Sicherheit (öffentliches Repo): Dieser Test schreibt nie Zugangsdaten, die Adresse des
/// Kontos oder Text der App in die Ausgabe. Gründe in den Ergebnissen sind feste Sätze aus
/// dieser Datei. Die Bedienelemente landen nur mit RUNDGANG_DIAGNOSE=1 in einer Datei,
/// die der Workflow vor dem Hochladen verschlüsselt.
///
/// Umgebung (xcodebuild reicht TEST_RUNNER_<NAME> als <NAME> durch):
///   RUNDGANG_EMAIL, RUNDGANG_PASSWORT  Testkonto «Rundgang Hülle (erfunden)»
///   RUNDGANG_THEMA                     hell | dunkel (nur für die Dateinamen)
///   RUNDGANG_AUSGABE                   Ordner auf dem Mac für Bilder und Ergebnisse
///   RUNDGANG_CHAT_SENDEN               1 = Modell-Läufe erlaubt: Weg 2 sendet eine echte Nachricht, Weg 10 legt ein
///                                      To-do in der App an (die App ordnet es mit einem Modell ein). Nur mit einem
///                                      Testkonto auf der KI-Option «abo», nie über einen API-Schlüssel (Regel 17.12.2026).
///                                      Sonst (Standard) antwortet die Sonde mit einer festen Antwort (-RundgangAntwort).
///   RUNDGANG_WEGE                      z. B. «02»: nur diese Wege (00 Anmelden und 11 Aufräumen laufen immer)
///   RUNDGANG_SCROLL_SPAET              z. B. «2»: die Sonde gibt die scroll-Ereignisse des Fadens so viele Bilder später
///                                      weiter, wie am iPhone (Auftrag 51); 0 oder leer = aus
///   RUNDGANG_DIAGNOSE                  1 = Bedienelemente gescheiterter Wege ablegen
@MainActor
final class RundgangUITests: XCTestCase {

    // MARK: - Feste Namen (aus der Web-App; ändern sie sich, hier nachziehen)

    private enum Name {
        static let email = "E-Mail"
        static let passwort = "Passwort"
        static let plus = "Optionen"              // Plus im Eingabefeld, auch «Optionen · Modell: …»
        static let modell = "Modell"
        static let eingabe = "Nachricht eingeben"
        static let senden = "Nachricht senden"
        static let stopp = "Antwort stoppen"
        static let mehr = "Mehr"
        static let anrufStarten = "Sprachgespräch starten"
        static let anrufBeenden = "Gespräch beenden"
        static let anrufGeht = "kann kein Sprachgespräch"
        static let tabHeute = "Heute"
        static let runderKnopf = "Fragen"
        static let fotoWaehlen = "Foto wählen"
        static let dateiWaehlen = "Datei wählen"
        static let fotoOderDatei = "Foto oder Datei"
        static let fotoAufnehmen = "Foto aufnehmen"
        static let beleg = "Rundgang-Beleg"
        static let autoWahl = ["Auto", "Automatisch"]
        static let zurueckZuChat = "Zurück zu Chat"
        static let darstellung = "Darstellung"
        static let einstellungen = "Einstellungen"
        static let abmelden = "Abmelden"
        /// Startargument: die Sonde stellt einen verbundenen, leeren Kalender nach (nur im UI-Test-Build)
        static let kalenderArgument = "-RundgangKalender"
        /// Startargument: die Sonde beantwortet das Senden im Chat mit einer festen Antwort, ohne Modell (Auftrag 51)
        static let antwortArgument = "-RundgangAntwort"
        /// Startargument: die Sonde spielt ein Sprachgespräch ohne Sprachdienst und ohne Modell (stilles Mikrofon, Weg 12)
        static let anrufArgument = "-RundgangAnruf"
        static let zumEnde = "Zum Ende der Unterhaltung"
        static let neuerChat = "Neuer Chat"
        static let modelle = ["Auto", "Opus", "Sonnet", "Fable", "Haiku"]
        static let schliessen = ["Schliessen", "Abbrechen", "Zurück"]
        static let fussKnoepfe = ["Erstellen", "Speichern", "Hinzufügen", "Senden", "Fertig", "Anlegen", "Abbrechen"]
    }

    /// Blätter mit Eingabefeld: Seite, Knopf, der es öffnet, und das unterste Feld
    /// (nil = das unterste sichtbare). Liste aus ~/arbeit/design/tastatur/rundgang-wege.md (Auftrag 41).
    private struct Blatt {
        let id: String
        let pfad: String
        /// Knopf, der das Blatt öffnet (nil = die Seite selbst, z. B. der Chat)
        let knopf: String?
        let feld: String?
        /// Knöpfe der Fussleiste, die über der Tastatur stehen müssen (leer = gefundene prüfen)
        var fuss: [String] = []
        /// Knopf in der Leiste der Hülle statt in der Seite
        var tab = false
        /// Zweiter Tipp im Blatt, gefunden am Ende des Labels (z. B. «…: Konto öffnen»)
        var weiterEndet: String? = nil
        /// App mit -RundgangKalender starten: die Sonde spielt einen verbundenen, leeren Kalender nach
        var kalender = false
        /// Fehlt der zweite Knopf oder das Feld, ist das ein Hinweis mit diesem Grund statt ein Fehler
        var fehltHinweis: String? = nil
        /// Das Blatt zeigt die Adresse des Kontos: der Film steht, solange es offen ist (Bilder sind geschwärzt)
        var ohneFilm = false
    }

    /// Erfundene Daten, die der Lauf selbst anlegt und am Ende wieder löscht (Weg 10, Weg 11)
    private enum Testdaten {
        static let projekt = "Rundgang-Projekt (erfunden)"
        static let todo = "Rundgang-To-do (erfunden)"
        /// Weg 06: getippt, nie gesendet, am Ende des Wegs wieder gelöscht
        static let entwurf = "Rundgang-Entwurf (erfunden)"
    }

    private let plusBlaetter = [
        Blatt(id: "neues-todo", pfad: "/aufgaben", knopf: "Neues To-do", feld: nil),
        Blatt(id: "neues-projekt", pfad: "/projekte", knopf: "Neues Projekt", feld: nil),
        Blatt(id: "neue-nachricht", pfad: "/dashboard/chat", knopf: "Neue Nachricht", feld: nil),
    ]

    /// Weg 10: das unterste Feld je Blatt mit festem Namen (Spalte «XCUITest» in rundgang-wege.md, Auftrag 41).
    /// Anweisungen und To-do-Notiz haben eigene Wege (der Lauf legt Projekt und To-do selbst an). Die Sitzung für
    /// Wörterbuch und Steno liegt einmal erfunden im Testkonto auf Staging. Ohne verbundene Mail bleibt
    /// «Neue E-Mail» ein Hinweis (Entscheid Chief 16.12.2026).
    private var tastaturBlaetter: [Blatt] {
        // Immer ausdrücklich (Giannino 16.12.2026, Chief): Kalender, «Neuer Termin», Feld «Teilnehmer hinzufügen…»,
        // Feld und Fussleiste «Abbrechen / Erstellen» über der Tastatur. Der Kalender ist nachgestellt (Sonde).
        [
            Blatt(id: "neuer-termin", pfad: "/calendar", knopf: "Neuer Termin", feld: "Teilnehmer hinzufügen",
                  fuss: ["Abbrechen", "Erstellen"], kalender: true, ohneFilm: true),
            Blatt(id: "neues-projekt", pfad: "/projekte", knopf: "Neues Projekt", feld: "Name"),
            Blatt(id: "neues-todo", pfad: "/aufgaben", knopf: "Neues To-do", feld: "To-do"),
            Blatt(id: "neue-nachricht", pfad: "/dashboard/chat", knopf: "Neue Nachricht", feld: "Person suchen"),
            // Die Hülle öffnet mit dem runden Knopf die Karte «Sag es in einem Satz.» (SagenKarte), nicht das Web-Feld
            // «Nachricht an …» aus rundgang-wege.md: das Feld kommt erst mit «Schreiben» und heisst auch so
            Blatt(id: "runder-knopf", pfad: "/heute", knopf: Name.runderKnopf, feld: "Schreiben", tab: true,
                  weiterEndet: "Schreiben"),
            Blatt(id: "chat", pfad: "/chat", knopf: nil, feld: "Nachricht eingeben"),
            Blatt(id: "einstellungen-konto", pfad: "/heute", knopf: Name.einstellungen, feld: "Über mich",
                  weiterEndet: ": Konto öffnen", ohneFilm: true),
            Blatt(id: "woerterbuch", pfad: "/sitzungen", knopf: "Wörterbuch", feld: "Hinweis"),
            Blatt(id: "steno-einladen", pfad: "/sitzungen", knopf: "Weitere Arten festzuhalten", feld: "Titel (optional)",
                  fuss: ["Abbrechen", "Steno einladen"], weiterEndet: "Steno ins Online-Meeting einladen",
                  fehltHinweis: "Steno ins Online-Meeting ist für das Testkonto nicht verfügbar"),
            Blatt(id: "neue-email", pfad: "/mail?neu=1", knopf: nil, feld: "Auftrag an", fehltHinweis: "keine Mail verbunden"),
        ]
    }

    // MARK: - Zustand

    private var app: XCUIApplication!
    private var springboard: XCUIApplication!
    private var thema = "hell"
    /// Rundgang vor dem Release: «neu» oder «26» im Namen der Bilder, sonst leer
    private var kennung = ""
    private var ausgabe = URL(fileURLWithPath: NSTemporaryDirectory())
    private var diagnose = false
    private var probleme: [String] = []
    /// Prüfkonto auf Produktion (Auftrag 73): die Sonde hält jeden Schreibaufruf der Seite zurück; Systemfragen verneinen
    private var nurLesen = false
    private var inWeg = false
    /// Der Weg, der gerade läuft. Bricht XCTest den Test mitten in einem Weg ab, schreibt tearDown seine Zeile
    /// (Lauf 8 und Lauf 50011714057 hell: Test «passed» ohne eine Zeile, record() hatte die Meldung dem Weg zugeschrieben)
    private var laufenderWeg: (nr: String, name: String, start: Date)?
    /// Die Zugangsdaten stehen gerade im Formular: kein Bild, keine Diagnose, kein Film
    private var zugangSichtbar = false
    /// Adresse und Passwort des Testkontos: in keiner Diagnose lesbar
    private var geheim: [String] = []
    /// RUNDGANG_CHAT_SENDEN: Modell-Läufe erlaubt (nur Konto auf «abo»)
    private var modellErlaubt = false
    /// RUNDGANG_WEGE: nur diese Wege (leer = alle)
    private var nurWege: Set<String> = []
    /// RUNDGANG_SCROLL_SPAET: scroll-Ereignisse des Fadens so viele Bilder später (0 = aus)
    private var scrollSpaet = 0

    private struct Abbruch: Error { let grund: String }
    private struct Hinweis: Error { let grund: String }

    // MARK: - Der Lauf

    func testRundgang() throws {
        continueAfterFailure = true
        let umgebung = ProcessInfo.processInfo.environment
        thema = umgebung["RUNDGANG_THEMA"] ?? "hell"
        if let pfad = umgebung["RUNDGANG_AUSGABE"], !pfad.isEmpty { ausgabe = URL(fileURLWithPath: pfad) }
        try? FileManager.default.createDirectory(at: ausgabe, withIntermediateDirectories: true)
        diagnose = umgebung["RUNDGANG_DIAGNOSE"] == "1"
        let email = umgebung["RUNDGANG_EMAIL"] ?? ""
        let passwort = umgebung["RUNDGANG_PASSWORT"] ?? ""
        let chatSenden = umgebung["RUNDGANG_CHAT_SENDEN"] == "1"
        modellErlaubt = chatSenden
        nurWege = Set((umgebung["RUNDGANG_WEGE"] ?? "").split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty })
        scrollSpaet = max(0, min(10, Int(umgebung["RUNDGANG_SCROLL_SPAET"] ?? "") ?? 0))
        geheim = [email, passwort]

        app = XCUIApplication()
        springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        app.launchEnvironment["RUNDGANG_SONDE"] = "1"
        if scrollSpaet > 0 { app.launchEnvironment["RUNDGANG_SCROLL_SPAET"] = String(scrollSpaet) }
        app.launchArguments += ["-AppleLanguages", "(de-CH)", "-AppleLocale", "de_CH"]
        // Ohne erlaubte Modell-Läufe geht kein Senden an den Server: die Sonde antwortet fest (in jedem Weg)
        if !chatSenden { app.launchArguments.append(Name.antwortArgument) }
        // Vor dem ersten Senden an ein Modell liest die Sonde die KI-Option des Testkontos (Auftrag 53 B)
        if chatSenden { app.launchEnvironment["RUNDGANG_KI_PRUEFEN"] = "1" }
        // Auftrag 73: Prüfkonto von Apple auf Produktion, nur lesen (Sperre, Thema aus dem Simulator, Ersatz-Stimme)
        let produktion = umgebung["RUNDGANG_PRODUKTION"] == "1"
        if produktion {
            nurLesen = true
            app.launchArguments += ["-RundgangNurLesen", "-RundgangThemaAuto", "-RundgangStimme"]
        }
        // Auftrag 77 (Zweig huelle-leiste-a): Leiste A und Tastatur nach «Neuer Chat», hell und dunkel über «auto»
        // «77b»: nur Punkt 2, 5 und 6, die Antwort auf «Neuer Chat» kommt 8 s später (Sonde, -RundgangNeuLangsam)
        // «79» (Nachlauf nach Auftrag 79): aktive Farbe der nativen Leiste und Beschriftung von «Zurück»; die Sonde liest
        // mit, welches glass.activeHex die Seite der Hülle schickt (-RundgangGlasFarbe)
        let nach79 = nurWege == ["79"]
        let leisteA = nurWege == ["77"] || nurWege == ["77b"] || nach79
        let kurz = nurWege == ["77b"]
        // «81» (Paket für den nächsten Hüllen-Build): runder Knopf, Kaltstart, Gesprochenes, geöffnete Mail; «81a» nur der
        // Knopf, «81b» nur der Kaltstart, «81c» nur Gesprochenes, «81d» nur die Mail, «81e» nur der Name
        let paket81 = nurWege.count == 1 && ["81", "81a", "81b", "81c", "81d", "81e"].contains(nurWege.first ?? "")
        // «93»: Pille im Chat-Kopf aus Apples Glas; «93k» dasselbe kurz mit «Transparenz reduzieren» und «Kontrast erhöhen»
        // (rundgang.sh stellt sie am Simulator ein); «93l» Bilder der übrigen Glas-Flächen der Seite
        let pille93 = nurWege.count == 1 && ["93", "93k", "93l"].contains(nurWege.first ?? "")
        if pille93 { app.launchArguments += ["-RundgangThemaAuto", "-RundgangHinaus", "-RundgangPostino"] }
        if leisteA { app.launchArguments.append("-RundgangThemaAuto") }
        if kurz { app.launchArguments.append("-RundgangNeuLangsam") }
        if nach79 { app.launchArguments.append("-RundgangGlasFarbe") }
        if paket81 { app.launchArguments += ["-RundgangThemaAuto", "-RundgangHinaus"] }
        let release = umgebung["RUNDGANG_RELEASE"] == "1"
        if release {
            kennung = umgebung["RUNDGANG_KENNUNG"] ?? ""
            app.launchArguments = app.launchArguments.filter { $0 != Name.antwortArgument } + Self.releaseArgumente
            if nurWege.contains(where: { $0.hasPrefix("3") || $0.hasPrefix("4") || ["51", "52", "53"].contains($0) }) { app.launchArguments.append("-RundgangSchub") }
            if umgebung["RUNDGANG_GEGENPROBE"] != nil { app.launchArguments.append("-RundgangMailtext") }
        }
        // Leere Seite auf iOS 27 (rundgang-release.sh, leer_versuch): dieser Start ist schon der gemessene
        if release, let name = umgebung["RUNDGANG_LEER"], !name.isEmpty { leerStart(name); return }
        app.launch()
        if release {
            guard !chatSenden else { weg("00", "release") { throw Abbruch(grund: "chat_senden ist im Rundgang vor dem Release aus") }; return }
            if let marke = umgebung["RUNDGANG_GEGENPROBE"], !marke.isEmpty { gegenprobe(marke, email: email, passwort: passwort); return }
            releaseLauf(email: email, passwort: passwort)
            return
        }
        if pille93 {
            guard !chatSenden else { weg("00", "pille-93") { throw Abbruch(grund: "chat_senden ist in Auftrag 93 aus") }; return }
            pille93Lauf(email: email, passwort: passwort, teil: String((nurWege.first ?? "").dropFirst(2)))
            return
        }
        if paket81 {
            guard !chatSenden else { weg("00", "paket-81") { throw Abbruch(grund: "chat_senden ist in Auftrag 81 aus") }; return }
            paket81Lauf(email: email, passwort: passwort, teil: String((nurWege.first ?? "").dropFirst(2)))
            return
        }
        if leisteA {
            guard !chatSenden else { weg("00", "leiste-a") { throw Abbruch(grund: "chat_senden ist in Auftrag 77 aus") }; return }
            if nach79 { nach79Lauf(email: email, passwort: passwort) } else { leisteALauf(email: email, passwort: passwort, kurz: kurz) }
            return
        }
        if produktion {
            guard !chatSenden else { weg("00", "produktion") { throw Abbruch(grund: "chat_senden auf Produktion verboten") }; return }
            produktionsLauf(email: email, passwort: passwort)
            return
        }

        weg("00", "anmelden-modell") { try self.weg0(email: email, passwort: passwort) }
        filmFreigeben()
        themaSicherstellen()
        // Regel 17.12.2026: Modell-Läufe nur über ein Abo. Ohne feste Antwort geht jedes Senden an den Server; steht das
        // Testkonto nicht auf «abo», bricht der Lauf hier ab (nur noch Aufräumen, das nichts sendet)
        if chatSenden {
            var aufAbo = false
            weg("00", "ki-option-abo") {
                let ki = self.kiOption()
                guard ki == "abo" else {
                    throw Abbruch(grund: "KI-Option des Testkontos ist nicht «abo» (\(ki)): kein Senden, Lauf abgebrochen")
                }
                aufAbo = true
            }
            if !aufAbo {
                weg("11", "aufraeumen") { try self.aufraeumen() }
                return
            }
        }
        // 13 (Auftrag 66): Neustart in den Faden des SPACE Bot, dann Link auf To-dos; die Leiste muss stehen. Gleich nach
        // dem Anmelden wie im Store-Lauf 50397212630, in dem sie fehlte; dreimal, weil der Fehler nicht jedes Mal kam
        if soll("13") {
            for n in 1...3 { weg("13", "todos-leiste-\(n)") { try self.weg13TodosLeiste(n) } }
        }
        // 14 (Auftrag 66, Diagnose): derselbe Ablauf, der Link einmal über den Test und einmal über das System
        if soll("14") {
            weg("14", "link-test") { try self.weg14Link(system: false) }
            weg("14", "link-system") { try self.weg14Link(system: true) }
        }
        // 15 (Auftrag 67): Heute und darauf jedes Blatt des Baukastens, das man von Heute oder vom Konto aus öffnet
        if soll("15") {
            weg("15", "heute") { try self.weg15Heute() }
            weg("15", "einstellungen") { try self.weg15Konto(nil, id: "einstellungen") }
            // Konto, Firma und Hilfe können die Adresse des Kontos zeigen: ohne Film (Bilder schwärzt bild())
            for s in Self.kontoSeiten {
                weg("15", "konto-\(s.id)", ohneFilm: ["konto", "firma", "hilfe"].contains(s.id)) { try self.weg15Konto(s.zeile, id: s.id) }
            }
            weg("15", "mitteilungen") { try self.weg15Mitteilungen() }
            weg("15", "runder-knopf") { try self.weg15RunderKnopf() }
            weg("15", "freigaben") { try self.weg15Link("freigabe", id: "freigaben") }
            weg("15", "neues-todo") { try self.weg15Link("auftrag", id: "neues-todo") }
            weg("15", "abmelden-frage", ohneFilm: true) { try self.weg15Abmelden() }
        }
        // 16 (Auftrag 67, Lauf 71): nur die Frage «Abmelden?» noch einmal
        if soll("16") {
            weg("16", "profilfoto") { try self.weg16Profilfoto() }
            weg("16", "abmelden-frage", ohneFilm: true) { try self.weg15Abmelden() }
        }
        if soll("01") { weg("01", "heute") { try self.weg1() } }
        if soll("02") {
            if chatSenden { weg("02", "chat") { try self.weg2(senden: true) } } else { fadenWege() }
        }
        if soll("03") { weg("03", "runder-knopf") { try self.weg3() } }
        if soll("04") {
            for blatt in plusBlaetter {
                weg("04", "\(blatt.id)-tastatur") { try self.weg4(blatt) }
            }
        }
        if soll("05") {
            for blatt in plusBlaetter {
                weg("05", "\(blatt.id)-wegwischen") { try self.weg5(blatt) }
            }
        }
        if soll("06") {
            weg("06", "plus-menue-ohne-tastatur") { try self.weg6Menue(mitTastatur: false) }
            weg("06", "plus-menue-mit-tastatur") { try self.weg6Menue(mitTastatur: true) }
            weg("06", "foto-datei") { try self.weg6FotoDatei() }
            weg("06", "modell-ueber-text") { try self.weg6ModellUeberText() }
            weg("06", "neuer-chat") { try self.weg6NeuerChat() }
        }
        if soll("07") { weg("07", "mehr-blatt") { try self.weg7() } }
        if soll("08") { weg("08", "anruf") { try self.weg8() } }
        if soll("09") { weg("09", "einstellungen") { try self.weg9() } }
        if soll("10") {
            for blatt in tastaturBlaetter {
                weg("10", "\(blatt.id)-unterstes-feld", ohneFilm: blatt.ohneFilm) { try self.weg10(blatt) }
            }
            weg("10", "anweisungen-unterstes-feld") { try self.weg10Anweisungen() }
            weg("10", "todo-notiz-unterstes-feld") { try self.weg10TodoNotiz() }
        }
        if soll("12") {
            weg("12", "runder-knopf") { try self.weg12RunderKnopf() }
            weg("12", "anruf-leiste") { try self.weg12AnrufLeiste() }
        }
        weg("11", "aufraeumen") { try self.aufraeumen() }
    }

    // MARK: - Wege

    /// 0: Anmelden über das Formular, ohne Neuladen in den Chat, Plus und «Modell» öffnen.
    /// Erwartung: Menü als Glas (Bild), Haken nur beim gewählten Eintrag, html[data-baukasten].
    /// Steht noch eine Sitzung (die Hülle behält sie über eine Neuinstallation), meldet der Test sich zuerst
    /// über Einstellungen › Abmelden ab; sonst ist die frisch installierte App schon abgemeldet.
    private func weg0(email: String, passwort: String) throws {
        guard !email.isEmpty, !passwort.isEmpty else { throw Abbruch(grund: "Zugangsdaten fehlen") }
        guard warteBis(45, { self.seiteGeladen() }) || ((try? starten()) != nil) else {
            throw Abbruch(grund: "Seite lädt nach dem Start nicht")
        }
        systemDialogeWeg()
        // Abmelden nur, wenn wirklich eine Sitzung steht (Lauf 49943665919: Pfad war nicht /login, Formular aber da)
        if pfad() != "/login" && !feld(Name.email).waitForExistence(timeout: 4) { try abmelden() }
        guard warteAufPfad("/login", 30) else { throw Abbruch(grund: "Anmeldeseite erscheint nicht") }
        bild("weg-00-anmeldeseite")
        var zweiterVersuch: String?
        if try !anmeldeFormular(email: email, passwort: passwort) {
            // Lauf 6, 8, 12, 13: der erste Durchgang auf frischem Simulator blieb auf /login, ohne Fehler und ohne Laden.
            // Ein zweiter Versuch nach Neustart, als Hinweis gemeldet (nicht als bestanden) und mit Bild
            bild("weg-00-anmeldung-bleibt")
            try starten()
            systemDialogeWeg()
            if pfad() != "/login" && !feld(Name.email).waitForExistence(timeout: 4) {
                zweiterVersuch = "Anmeldung blieb 40 s auf /login, nach dem Neustart stand die Sitzung (Weiterleitung fehlte)"
            } else {
                guard warteAufPfad("/login", 30) else { throw Abbruch(grund: "Anmeldeseite erscheint nach dem Neustart nicht") }
                guard try anmeldeFormular(email: email, passwort: passwort) else {
                    throw Abbruch(grund: "Anmeldung führt nicht weiter (zwei Versuche)")
                }
                zweiterVersuch = "Anmeldung blieb beim ersten Versuch 40 s auf /login, der zweite nach Neustart ging"
            }
            beobachtung("anmeldung", zweiterVersuch ?? "")
        }
        zugangSichtbar = false
        filmFreigeben()
        systemDialogeWeg()
        warte(2)
        systemDialogeWeg()
        // Ohne Neuladen in den Faden: der Link geht über __nativeOeffne (Navigation in der Seite)
        try oeffne("/chat")
        try tippe(element(Name.plus, beginnt: true, in: web), "Plus im Eingabefeld", sekunden: 20)
        try tippe(element(Name.modell, beginnt: true, in: web, ausser: Name.plus), "Eintrag Modell")
        warte(0.8)
        bild("weg-00-anmelden-modell")
        var fehler: [String] = []
        if (sonde()["b"] as? String) != "1" { fehler.append("html ohne data-baukasten") }
        let haken = gewaehlteModelle()
        if haken != 1 { fehler.append("Haken bei \(haken) Einträgen statt einem") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ")) }
        if let zweiterVersuch { throw Hinweis(grund: zweiterVersuch) }
    }

    /// Formular ausfüllen und abschicken; true, sobald die Seite /login verlassen hat (höchstens 46 s).
    private func anmeldeFormular(email: String, passwort: String) throws -> Bool {
        let emailFeld = feld(Name.email)
        guard emailFeld.waitForExistence(timeout: 25) else { throw Abbruch(grund: "Feld E-Mail nicht gefunden") }
        warte(1)
        zugangSichtbar = true
        try tippe(emailFeld, "Feld E-Mail", sekunden: 5)
        if !app.keyboards.firstMatch.waitForExistence(timeout: 8) {
            // Lauf 4 (50274802670) und 50296044877, beide hell als erster Durchgang auf frischem Simulator: nach dem Tipp
            // kam keine Tastatur, im Baum stand kein Textfeld mehr. Einmal das Feld neu suchen und antippen, als Zeile
            // gemeldet; kommt sie dann nicht, bricht der Weg wie bisher
            beobachtung("anmeldung", "erste Tastatur kam nicht, Feld E-Mail ein zweites Mal angetippt")
            warte(1)
            try tippe(feld(Name.email), "Feld E-Mail", sekunden: 10)
            guard app.keyboards.firstMatch.waitForExistence(timeout: 12) else {
                throw Abbruch(grund: "keine Tastatur bei Feld E-Mail (zwei Tipps)")
            }
        }
        emailFeld.typeText(email + "\n")
        let passwortFeld = feld(Name.passwort)
        if !passwortFeld.waitForExistence(timeout: 4) {
            // Return hat das Formular nicht abgeschickt: «Weiter» antippen
            rueckfallTipp(element("Weiter", typ: .button, in: web), "Knopf Weiter")
        }
        guard passwortFeld.waitForExistence(timeout: 10) else { throw Abbruch(grund: "Feld Passwort erscheint nicht") }
        try tippe(passwortFeld, "Feld Passwort")
        try? warteAufTastatur("Feld Passwort")
        passwortFeld.typeText(passwort + "\n")
        if !warteBis(6, { self.pfad() != "/login" && !self.pfad().isEmpty }) {
            rueckfallTipp(element("Anmelden", typ: .button, in: web), "Knopf Anmelden")
        }
        return warteBis(40, { self.pfad() != "/login" && !self.pfad().isEmpty })
    }

    /// 1: Heute über die native Leiste.
    private func weg1() throws {
        try neuStarten("/dateien")    // eine Seite mit Leiste (Leiste A: /aufgaben ist eine Seite ohne Leiste); im Faden ist sie weg
        var spaet = false
        if !tabKnopf(Name.tabHeute).waitForExistence(timeout: 12) {
            // Nach dem Anmelden fehlte die Leiste einmal ganz (Lauf 49916325468, dunkel): Bild, neu starten
            bild("weg-01-heute-ohne-leiste")
            spaet = true
            try neuStarten("/dateien")
        }
        try tippe(tabKnopf(Name.tabHeute), "Tab Heute", sekunden: 12)
        guard warteAufPfad("/heute", 15) else { throw Abbruch(grund: "Heute öffnet nicht") }
        warte(1.5)
        bild("weg-01-heute")
        if spaet { throw Hinweis(grund: "native Leiste fehlte nach dem Start, nach erneutem Start da") }
    }

    /// 13 (Auftrag 66): Neustart, die App steht im Faden des SPACE Bot, dann der Link der Hülle auf To-dos (/aufgaben),
    /// derselbe Ablauf wie Heute im Store-Lauf 50397212630, dort fehlte die Leiste zweimal. Verlangt Apples Leiste mit
    /// «Heute» auf dem Bildschirm und antippbar, ohne zweiten Neustart und ohne Umweg. Ein Bild nach dem Link in jedem
    /// Durchgang. Stand die App beim Link nicht im Faden, ist das ein Hinweis: der verlangte Ablauf lief dann nicht.
    private func weg13TodosLeiste(_ n: Int) throws {
        try starten()
        systemDialogeWeg()
        if pfad() == "/login" { throw Abbruch(grund: "nach dem Start abgemeldet") }
        // Wie neuStarten höchstens 1 s bis zum Link; dabei festhalten, ob der Kopf des Fadens steht
        let imFaden = warteBis(1) { self.app.buttons[Name.zurueckZuChat].exists }
        let vorher = pfad()
        let beginn = Date()
        try oeffne("/aufgaben")
        let leiste = app.tabBars.firstMatch
        let heute = leiste.buttons[Name.tabHeute]
        let unten = app.windows.firstMatch.frame.maxY
        let da = warteBis(12) {
            leiste.exists && leiste.isHittable && leiste.frame.minY < unten - 20 && heute.exists && heute.isHittable
        }
        let sekunden = Date().timeIntervalSince(beginn)
        let s = sonde()
        bild("weg-13-todos-leiste-\(n)")
        let marke = (s["ol"] as? Int).map { $0 == 1 ? "gesetzt" : "weg" } ?? "?"
        let hergang = "Start \(vorher.isEmpty ? "?" : vorher) \(imFaden ? "im Faden" : "ohne Kopf des Fadens"), "
            + "Pfad nach dem Link \(pfad()), Marke ohne Leiste \(marke), Ladeart \(s["nt"] as? String ?? "?"), "
            + "Pfade \(s["ph"] as? String ?? "?")"
        guard da else { throw Abbruch(grund: "To-dos ohne Leiste, 12 s nach dem Link gewartet (\(hergang))") }
        let zeit = "Leiste stand \(String(format: "%.1f", sekunden)) s nach dem Link"
        if !imFaden { throw Hinweis(grund: "\(zeit), aber die App stand beim Link nicht im Faden (\(hergang))") }
        throw Bestanden(grund: "\(zeit) (\(hergang))")
    }

    /// 14 (Auftrag 66, Diagnose): In Lauf 50406840293 endete die App nach jedem Link im Faden und startete kalt neu (Film).
    /// Derselbe Ablauf wie Weg 13, der Link einmal über XCUIApplication.open (wie oeffne) und einmal über das System
    /// (XCUIDevice.shared.system.open, wie ein Link aus einer anderen App). Hält fest: Dauer des Aufrufs, Zustände der App
    /// in 6 s danach, ob Prozess (pid) und Dokument (timeOrigin der Sonde) neu sind, Pfad und Leiste; Bild nach dem Link.
    /// Ob die App dabei abstürzt, zeigt rundgang.sh mit den Absturzberichten der Hülle.
    private func weg14Link(system: Bool) throws {
        try starten()
        systemDialogeWeg()
        if pfad() == "/login" { throw Abbruch(grund: "nach dem Start abgemeldet") }
        let imFaden = warteBis(1) { self.app.buttons[Name.zurueckZuChat].exists }
        let pidVorher = prozessNummer()
        let dokVorher = sonde()["to"] as? Int ?? -1
        guard let url = URL(string: "spacemedia://oeffne?pfad=/aufgaben") else { throw Abbruch(grund: "Link ungültig") }
        let beginn = Date()
        if system { XCUIDevice.shared.system.open(url) } else { app.open(url) }
        let aufruf = Date().timeIntervalSince(beginn)
        var abfrage = false
        var zustaende: [String] = []
        let ende = Date().addingTimeInterval(6)
        while Date() < ende {
            let z: String
            switch app.state {
            case .runningForeground: z = "vorn"
            case .runningBackground, .runningBackgroundSuspended: z = "hinten"
            case .notRunning: z = "beendet"
            default: z = "unbekannt"
            }
            if zustaende.last != z { zustaende.append(z) }
            // Fragt das System, ob die App den Link öffnen darf: bestätigen und festhalten
            let dialog = springboard.alerts.firstMatch
            if dialog.exists {
                for label in ["Öffnen", "Open"] where dialog.buttons[label].exists {
                    dialog.buttons[label].tap(); abfrage = true; break
                }
            }
            warte(0.2)
        }
        guard warteAufPfad("/aufgaben", 25) else {
            bild("weg-14-\(system ? "system" : "test")-ohne-aufgaben")
            throw Abbruch(grund: "Pfad /aufgaben kam nicht (Zustände \(zustaende.joined(separator: " > ")))")
        }
        warte(1.2)
        let leiste = app.tabBars.firstMatch
        let heute = leiste.buttons[Name.tabHeute]
        let unten = app.windows.firstMatch.frame.maxY
        let da = warteBis(12) {
            leiste.exists && leiste.isHittable && leiste.frame.minY < unten - 20 && heute.exists && heute.isHittable
        }
        let sekunden = Date().timeIntervalSince(beginn)
        let s = sonde()
        bild("weg-14-link-\(system ? "system" : "test")")
        let pidNachher = prozessNummer()
        let dokNachher = s["to"] as? Int ?? -1
        let prozess = pidVorher < 0 || pidNachher < 0 ? "Prozess ?" : (pidVorher == pidNachher ? "Prozess derselbe" : "Prozess neu")
        let dokument = dokVorher < 0 || dokNachher < 0 ? "Dokument ?" : (dokVorher == dokNachher ? "Dokument dasselbe" : "Dokument neu")
        let hergang = "\(system ? "System-Link" : "Test-Link")\(abfrage ? " mit Abfrage" : ""), Aufruf "
            + "\(String(format: "%.1f", aufruf)) s, Zustände \(zustaende.joined(separator: " > ")), \(prozess), \(dokument), "
            + "Start \(imFaden ? "im Faden" : "ohne Kopf des Fadens"), Pfade \(s["ph"] as? String ?? "?")"
        guard da else { throw Abbruch(grund: "To-dos ohne Leiste (\(hergang))") }
        throw Bestanden(grund: "Leiste stand \(String(format: "%.1f", sekunden)) s nach dem Link (\(hergang))")
    }

    // MARK: - Produktion, nur lesen (Auftrag 73)

    /// Prüfkonto von Apple auf https://app.space-media.ch, nur lesen (Entscheid Design 20.12.2026): nichts löschen, kein
    /// Passwort, keine gespeicherte Einstellung, nichts anlegen, nichts an einen Bot, keine Freigabe. Die Sonde hält jeden
    /// Schreibaufruf der Seite zurück und zählt ihn (-RundgangNurLesen), hell und dunkel kommen aus dem Aussehen des
    /// Simulators über «auto» im lokalen Speicher (-RundgangThemaAuto), das Mikrofon ist die Ersatz-Stimme
    /// (-RundgangStimme). Tippen ja, senden nie; der runde Knopf endet mit «Verwerfen». Am Ende abmelden (nur dieses Gerät).
    private func produktionsLauf(email: String, passwort: String) {
        weg("00", "anmelden") { try self.p73Anmelden(email: email, passwort: passwort) }
        filmFreigeben()
        weg("73", "thema") { try self.p73Thema() }
        weg("73", "1-runder-knopf") { try self.p73RunderKnopf() }
        weg("73", "2-einstellungen") { try self.p73Konto(nil, id: "einstellungen", seite: "start") }
        weg("73", "2-abo") { try self.p73Konto("Abo", id: "abo", seite: "abo") }
        weg("73", "2-darstellung") { try self.p73Konto("Darstellung", id: "darstellung", seite: "darstellung") }
        weg("73", "3-leiste") { try self.p73Leiste() }
        weg("73", "4-tastatur-chat") { try self.p73Tastatur() }
        weg("73", "nur-lesen") { try self.p73NurLesen() }
        weg("73", "abmelden", ohneFilm: true) { try self.p73Abmelden() }
    }

    private static let probeText = "Probe Huelle, nur getippt, nie gesendet (erfunden)"

    /// Anmelden über das Formular, sonst nichts (kein Menü, keine Wahl)
    private func p73Anmelden(email: String, passwort: String) throws {
        guard !email.isEmpty, !passwort.isEmpty else { throw Abbruch(grund: "Zugangsdaten fehlen") }
        guard warteBis(45, { self.seiteGeladen() }) || ((try? starten()) != nil) else {
            throw Abbruch(grund: "Seite lädt nach dem Start nicht")
        }
        systemDialogeWeg()
        if pfad() != "/login" && !feld(Name.email).waitForExistence(timeout: 4) { try abmelden() }
        guard warteAufPfad("/login", 30) else { throw Abbruch(grund: "Anmeldeseite erscheint nicht") }
        if try !anmeldeFormular(email: email, passwort: passwort) {
            try starten()
            systemDialogeWeg()
            if pfad() == "/login" || feld(Name.email).waitForExistence(timeout: 4) {
                guard warteAufPfad("/login", 30), try anmeldeFormular(email: email, passwort: passwort) else {
                    throw Abbruch(grund: "Anmeldung führt nicht weiter (zwei Versuche)")
                }
            }
        }
        zugangSichtbar = false
        systemDialogeWeg()
        warte(2)
        systemDialogeWeg()
        throw Bestanden(grund: "angemeldet")
    }

    /// Willkommen und Karten des Rundgangs der App schliessen (ihr Stand geht über POST /api/rundgang: die Sperre hält
    /// ihn zurück, das Konto bleibt, wie es war); offene Blätter zu
    private func p73Wegraeumen() {
        for _ in 0..<4 {
            if element("Willkommen").exists, let spaeter = treffbar(label("label == %@", "Später")) {
                spaeter.tap(); warte(0.8); continue
            }
            guard let zu = treffbar(NSPredicate(format: "label IN %@", ["Rundgang beenden", "Schliessen"] as NSArray)) else { return }
            zu.tap(); warte(0.8)
        }
    }

    /// Heute ohne Blatt, nach einem Neustart
    private func p73HeuteBereit() throws {
        try neuStarten("/heute")
        _ = warteBis(20) { !self.element("Heute wird geladen").exists }
        warte(1.5)
        p73Wegraeumen()
        warte(0.8)
    }

    private func p73Bild(_ name: String) {
        warte(1.8)
        systemDialogeWeg()
        bild(name)
    }

    /// Hell oder dunkel, wie der Simulator: «auto» im lokalen Speicher, keine Einstellung im Konto
    private func p73Thema() throws {
        let erwartet = thema == "hell" ? "liquid-glass" : "dark"
        _ = warteBis(10) { (self.sonde()["t"] as? String) == erwartet }
        let t = (sonde()["t"] as? String) ?? "?"
        guard t == erwartet else { throw Abbruch(grund: "Seite zeigt \(t) statt \(erwartet)") }
        throw Bestanden(grund: "\(t) aus dem Aussehen des Simulators («auto» im lokalen Speicher, nichts gespeichert)")
    }

    /// 1: Blatt des runden Knopfs, «Sprechen» mit der Ersatz-Stimme bis «Ich höre zu», dann «Verwerfen». Nie «Senden»:
    /// das schickte die Aufnahme an /api/voice/transcribe (bezahlter Dienst) und den Satz danach an den Bot.
    private func p73RunderKnopf() throws {
        try p73HeuteBereit()
        try tippe(tabKnopf(Name.runderKnopf), "Runder Knopf", sekunden: 12)
        warte(1.5)
        p73Bild("1-runder-knopf-blatt")
        guard let sprechen = treffbar(label("label == %@", "Sprechen")) else {
            throw Abbruch(grund: "Knopf «Sprechen» in der Karte fehlt (Bild 1-runder-knopf-blatt)")
        }
        sprechen.tap()
        let hoert = warteBis(10) { self.treffbar(self.label("label BEGINSWITH %@", "Ich höre zu")) != nil }
        warte(2.5)
        let zeile = treffbar(label("label BEGINSWITH %@", "Ich höre zu"))?.label ?? "nicht gesehen"
        bild("1-runder-knopf-hoert-zu")
        guard let verwerfen = treffbar(label("label == %@", "Verwerfen")) else {
            throw Abbruch(grund: "«Verwerfen» fehlt (Zeile: \(zeile))")
        }
        verwerfen.tap()
        warte(2)
        bild("1-runder-knopf-verworfen")
        let um = zahl("um") ?? -1, nm = zahl("nm") ?? -1, sv = zahl("sv") ?? -1
        let p = pfad()
        let messung = "Zeile «\(zeile)», Ersatz-Stimme \(sv)×, /api/voice/transcribe nach «Verwerfen» \(um)×, Modell-Wege hinaus \(nm)×, Pfad danach \(p)"
        if let zu = treffbar(label("label == %@", "Schliessen")) { zu.tap(); warte(0.8) }
        var fehler: [String] = []
        if !hoert { fehler.append("«Ich höre zu» erschien nicht") }
        if um != 0 { fehler.append("Umwandlung angefragt") }
        if nm > 0 { fehler.append("Anfrage an einen Modell-Weg ging hinaus") }
        if p != "/heute" { fehler.append("nach «Verwerfen» nicht mehr auf Heute") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (" + messung + ")") }
        throw Bestanden(grund: messung)
    }

    /// 2: Einstellungen (Profilbild «Einstellungen» auf Heute), erste Ebene oder eine Seite über ihre Zeile. Fehlt die
    /// Zeile, öffnet ?konto=<seite> dieselbe Seite (Hinweis). Nichts darin antippen.
    private func p73Konto(_ zeile: String?, id: String, seite: String) throws {
        try p73HeuteBereit()
        guard let profil = treffbar(label("label == %@", "Einstellungen")) else {
            throw Abbruch(grund: "Knopf «Einstellungen» (Profilbild) fehlt auf Heute")
        }
        profil.tap()
        guard warteBis(12, { self.treffbar(self.label("label BEGINSWITH %@", "Datenschutz und KI"), abY: 140) != nil }) else {
            throw Abbruch(grund: "Blatt «Einstellungen» öffnet nicht")
        }
        guard let zeile else { p73Bild("2-\(id)"); throw Bestanden(grund: "Blatt offen, Bild") }
        if let knopf = treffbar(label("label BEGINSWITH %@", zeile), abY: 140) {
            knopf.tap()
            guard warteBis(10, { self.treffbar(self.label("label BEGINSWITH %@", "Zurück zu")) != nil }) else {
                throw Abbruch(grund: "Seite «\(zeile)» öffnet nicht")
            }
            p73Bild("2-\(id)")
            throw Bestanden(grund: "Seite über ihre Zeile offen, Bild")
        }
        try neuStarten("/heute?konto=\(seite)")
        guard warteBis(12, { self.treffbar(self.label("label BEGINSWITH %@", "Zurück zu")) != nil }) else {
            throw Abbruch(grund: "Zeile «\(zeile)» fehlt, ?konto=\(seite) öffnet die Seite auch nicht")
        }
        p73Bild("2-\(id)")
        throw Hinweis(grund: "Zeile «\(zeile)» fehlt in diesem Konto, Seite über ?konto=\(seite), Bild")
    }

    /// 3: Leiste unten auf Heute und auf To-dos (Tipp auf «To-dos» in der Leiste, nur Wechsel der Seite)
    private func p73Leiste() throws {
        try p73HeuteBereit()
        bild("3-leiste-heute")
        let teile = ["Heute", "Chat", "To-dos", Name.runderKnopf]
        let fehlt = teile.filter { !self.tabKnopf($0).exists }
        let todos = tabKnopf("To-dos")
        var aufTodos = false
        if todos.exists && todos.isHittable {
            todos.tap()
            aufTodos = warteAufPfad("/aufgaben", 12)
            warte(2)
            p73Wegraeumen()
            bild("3-leiste-todos")
        }
        let fehltTodos = teile.filter { !self.tabKnopf($0).exists }
        if !fehlt.isEmpty || !fehltTodos.isEmpty {
            throw Abbruch(grund: "Leiste ohne \((fehlt + fehltTodos).joined(separator: ", ")) (Bilder 3-leiste-…)")
        }
        throw Bestanden(grund: "Heute, Chat, To-dos und runder Knopf auf Heute und \(aufTodos ? "auf To-dos" : "nach dem Tipp (Pfad \(pfad()))")")
    }

    /// 4: Chat-Eingabe mit offener Tastatur. Tippen ja, senden nie (kein Zeilenende), danach das Feld leeren.
    private func p73Tastatur() throws {
        try neuStarten("/chat")
        warte(2)
        p73Wegraeumen()
        let eingabe = feld(Name.eingabe)
        guard eingabe.waitForExistence(timeout: 15) else {
            bild("4-tastatur-chat-ohne-feld")
            throw Abbruch(grund: "Feld «\(Name.eingabe)» fehlt im Chat")
        }
        try tippe(eingabe, "Eingabefeld im Chat")
        try warteAufTastatur("Eingabefeld im Chat")
        eingabe.typeText(Self.probeText)
        warte(1.2)
        bild("4-tastatur-chat")
        let feldUnten = Int(eingabe.frame.maxY), tastaturOben = Int(app.keyboards.firstMatch.frame.minY)
        // Leeren vor jeder Prüfung, die scheitern kann
        eingabe.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: Self.probeText.count + 4))
        warte(1)
        let rest = (eingabe.value as? String) ?? ""
        let geleert = !rest.contains("Probe")
        bild("4-tastatur-chat-geleert")
        let an = zahl("an") ?? -1
        let messung = "Feld unten bei \(feldUnten) pt, Tastatur ab \(tastaturOben) pt, Feld danach \(geleert ? "leer" : "nicht leer"), gesendet \(an)×"
        var fehler: [String] = []
        if feldUnten > tastaturOben + 1 { fehler.append("Feld unter der Tastatur") }
        if !geleert { fehler.append("Feld nicht geleert") }
        if an > 0 { fehler.append("Senden ausgelöst (von der Sonde fest beantwortet)") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (" + messung + ")") }
        throw Bestanden(grund: messung)
    }

    /// Was die Sperre zurückgehalten hat (seit dem Einrichten, über Neustarts): Art und Pfad, keine Inhalte
    private func p73NurLesen() throws {
        let nl = zahl("nl") ?? -1
        let pfade = (sonde()["nlp"] as? String) ?? ""
        guard nl >= 0 else { throw Abbruch(grund: "Sperre der Sonde nicht aktiv") }
        let satz = "zurückgehalten \(nl)×\(pfade.isEmpty ? "" : ": " + pfade)"
        if nl > 0 { throw Hinweis(grund: satz) }
        throw Bestanden(grund: satz)
    }

    /// Abmelden über Einstellungen › Abmelden › «Abmelden» (nur dieses Gerät). Die Frage nennt die Adresse: bild()
    /// schwärzt sie; danach gilt jedes Textfeld als Zugang (die Anmeldeseite kann die Adresse vorschlagen).
    private func p73Abmelden() throws {
        try p73HeuteBereit()
        guard let profil = treffbar(label("label == %@", "Einstellungen")) else {
            throw Abbruch(grund: "Knopf «Einstellungen» (Profilbild) fehlt auf Heute")
        }
        profil.tap()
        guard warteBis(12, { self.treffbar(self.label("label BEGINSWITH %@", "Datenschutz und KI"), abY: 140) != nil }) else {
            throw Abbruch(grund: "Blatt «Einstellungen» öffnet nicht")
        }
        let unten = app.frame.height - 110
        var gefunden = treffbar(label("label == %@", "Abmelden"), abY: 140)
        var schuebe = 0
        while (gefunden == nil || (gefunden?.frame.maxY ?? 0) > unten) && schuebe < 6 {
            app.swipeUp(velocity: .slow)
            warte(0.8)
            schuebe += 1
            gefunden = treffbar(label("label == %@", "Abmelden"), abY: 140)
        }
        guard let zeile = gefunden else { throw Abbruch(grund: "Zeile «Abmelden» nicht gefunden") }
        zeile.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.5)).tap()
        guard warteBis(8, { self.treffbar(self.label("label == %@", "Abbrechen")) != nil }),
              let abbrechen = treffbar(label("label == %@", "Abbrechen")) else {
            throw Abbruch(grund: "Frage «Abmelden?» öffnet nicht")
        }
        bild("abmelden-frage")
        let oben = abbrechen.frame.minY
        let aktion = app.buttons.matching(label("label == %@", "Abmelden")).allElementsBoundByIndex
            .filter { $0.exists && $0.isHittable && $0.frame.maxY <= oben + 4 && $0.frame.minY >= oben - 160 }
            .max { $0.frame.minY < $1.frame.minY }
        guard let aktion else { throw Abbruch(grund: "Knopf «Abmelden» in der Frage nicht gefunden") }
        zugangSichtbar = true
        aktion.tap()
        guard warteAufPfad("/login", 20) else { throw Abbruch(grund: "nach «Abmelden» nicht auf der Anmeldeseite") }
        throw Bestanden(grund: "abgemeldet (nur dieses Gerät)")
    }

    // MARK: - Paket für den nächsten Hüllen-Build (Auftrag 81)

    /// Konto «Rundgang Hülle (erfunden)». Kein Modell: Umschrift, Antwort und alle Modell-Wege beantwortet die Sonde
    /// (-RundgangAntwort, in der Mail -RundgangStore), -RundgangHinaus zählt, was trotzdem den Server erreicht.
    private func paket81Lauf(email: String, passwort: String, teil: String) {
        weg("00", "anmelden") { try self.p73Anmelden(email: email, passwort: passwort) }
        filmFreigeben()
        weg("81", "thema") { try self.p73Thema() }
        let soll = { (t: String) in teil.isEmpty || teil == t }
        if soll("a") {
            weg("81", "a-runder-knopf") { try self.p81Knopf() }
            weg("81", "a-runder-knopf-quer") { try self.p81KnopfQuer() }
        }
        if soll("b") {
            weg("81", "b-kaltstart") { try self.p81Kaltstart(gegenSystem: false) }
            weg("81", "b-kaltstart-eigene-wahl") { try self.p81Kaltstart(gegenSystem: true) }
        }
        if soll("c") { weg("81", "c-gesprochen") { try self.p81Gesprochen() } }
        if soll("d") { weg("81", "d-mail") { try self.p81Mail() } }
        if soll("e") { weg("81", "e-name") { try self.p81Name() } }
        weg("11", "aufraeumen") { throw Hinweis(grund: "kein Aufräumen in Auftrag 81: die erfundenen Daten bleiben auf Staging") }
    }

    // MARK: - Pille im Chat-Kopf (Auftrag 93)

    private func pille93Lauf(email: String, passwort: String, teil: String) {
        weg("00", "anmelden") { try self.p73Anmelden(email: email, passwort: passwort) }
        filmFreigeben()
        weg("93", "thema") { try self.p73Thema() }
        if teil == "l" {
            weg("93", "l-flaechen") { try self.p93Flaechen() }
        } else {
            if teil.isEmpty {
                weg("93", "vorher-kurz") { try self.p93Pille("vorher-kurz", nativ: false, dazu: ["-RundgangPilleAlt"]) }
                weg("93", "vorher-lang") { try self.p93Pille("vorher-lang", nativ: false, dazu: ["-RundgangPilleAlt", "-RundgangLangerName"]) }
            }
            weg("93", "nachher-lang") { try self.p93Pille("nachher-lang\(teil)", nativ: true, dazu: ["-RundgangLangerName"]) }
            weg("93", "nachher-kurz") { try self.p93Pille("nachher-kurz\(teil)", nativ: true, dazu: []) }
            if teil.isEmpty {
                weg("93", "arbeitet") { try self.p93Arbeitet() }
                weg("93", "ueber-inhalt") { try self.p93UeberInhalt() }
                weg("93", "tipp-und-wechsel") { try self.p93TippWechsel() }
            }
        }
        weg("11", "aufraeumen") { throw Bestanden(grund: "nichts angelegt ausser Nachrichten mit fester Antwort auf Staging") }
    }

    /// Die Pille, nativ oder Web: der Knopf, dessen Beschriftung mit «Bot wählen» endet
    private func p93Knopf() -> XCUIElement { p93Pillen().firstMatch }
    /// Die Web-Pille ist für XCTest kein «button» (aria-haspopup), darum jede Art
    private func p93Pillen() -> XCUIElementQuery {
        app.descendants(matching: .any).matching(label("label ENDSWITH %@", "Bot wählen"))
    }

    /// Rahmen und Zahl der Pillen; Fehler, wenn nicht genau eine steht
    private func p93Messung(nativ: Bool) throws -> String {
        guard p93Knopf().waitForExistence(timeout: 20) else { throw Abbruch(grund: "keine Pille im Chat-Kopf (Web-Pille \(zahl("wp") ?? -9))") }
        warte(1)
        let zahlPillen = p93Pillen().count
        let wp = zahl("wp") ?? -9, wn = zahl("wn") ?? -9
        let zurueck = (treffbar(label("label BEGINSWITH %@", "Zurück"))?.frame) ?? .zero
        let neu = app.buttons[Name.neuerChat].firstMatch.frame
        let p = p93Knopf().frame
        let satz = "«\(p93Knopf().label)» \(rahmenText(p)), Zurück \(rahmenText(zurueck)), Neuer Chat \(rahmenText(neu)), "
            + "Luft \(Int(p.minX - zurueck.maxX)) und \(Int(neu.minX - p.maxX)) pt, Pillen \(zahlPillen), Web sichtbar \(wp), Kennzeichen \(wn)"
        var fehler: [String] = []
        if zahlPillen != 1 { fehler.append("nicht genau eine Pille") }
        if wp != (nativ ? 0 : 1) { fehler.append("falsche Pille") }
        if nativ && abs(p.midY - zurueck.midY) > 0.5 { fehler.append("nicht auf einer Linie") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(satz))") }
        return satz
    }

    private func p93Pille(_ name: String, nativ: Bool, dazu: [String]) throws {
        try mitArgumenten(dazu) {
            try neuStarten("/chat")
            warte(3)
            p73Wegraeumen()
            p73Bild(name)
            throw Bestanden(grund: try p93Messung(nativ: nativ))
        }
    }

    /// Feste Antwort der Sonde (14 s): währenddessen steht «Arbeitet …», danach wieder «Bereit»
    private func p93Arbeitet() throws {
        let vorher = zahl("an") ?? 0
        let eingabe = feld(Name.eingabe)
        try tippe(eingabe, "Eingabefeld", sekunden: 15)
        try warteAufTastatur("Eingabefeld")
        eingabe.typeText("Rundgang Fall langsam: Pille")
        try tippe(element(Name.senden, typ: .button, in: web), "Knopf Senden")
        guard warteBis(6, { (self.zahl("an") ?? 0) > vorher }) else { throw Abbruch(grund: "feste Antwort kam nicht") }
        let arbeitet = warteBis(5) { self.p93Knopf().label.contains("Arbeitet") }
        bild("arbeitet")
        let ende = warteBis(45) { self.zahl("al") == 0 }
        let bereit = warteBis(5) { self.p93Knopf().label.contains("Bereit") }
        guard arbeitet, ende, bereit else {
            throw Abbruch(grund: "Arbeitet \(arbeitet), Antwort zu Ende \(ende), danach Bereit \(bereit) («\(p93Knopf().label)»)")
        }
        throw Bestanden(grund: "«Arbeitet …» während der Antwort, danach «Bereit»; an den Server auf Modell-Wegen \(zahl("hm") ?? -1)×")
    }

    /// Der Faden rollt unter dem Kopf durch: Nachrichten auf hellem und farbigem Grund
    private func p93UeberInhalt() throws {
        try mitArgumenten(["-RundgangHellerInhalt"]) {
            try neuStarten("/chat")
            warte(3)
            p73Wegraeumen()
            let faden = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4))
            for n in 1...5 {
                p73Bild("ueber-inhalt-\(n)")
                faden.press(forDuration: 0.05, thenDragTo: faden.withOffset(CGVector(dx: 0, dy: 90)))
            }
            throw Bestanden(grund: try p93Messung(nativ: true))
        }
    }

    private func p93TippWechsel() throws {
        try neuStarten("/chat")
        warte(3)
        p73Wegraeumen()
        let vorher = p93Knopf().label
        p93Knopf().tap()
        guard warteAufElement(8, label("label == %@", "Mit wem sprechen?")) != nil else { throw Abbruch(grund: "Tipp öffnet die Auswahl nicht") }
        p73Bild("tipp-auswahl")
        let unterBlatt = p93Pillen().count
        guard let postino = warteAufTreffer(6, label("label BEGINSWITH %@", "Postino")) else { throw Abbruch(grund: "Postino fehlt in der Auswahl") }
        postino.tap()
        let da = warteBis(8) { self.p93Knopf().exists && self.p93Knopf().label.hasPrefix("Postino") }
        p73Bild("wechsel-postino")
        guard da else { throw Abbruch(grund: "nach dem Wechsel «\(p93Knopf().exists ? p93Knopf().label : "keine Pille")» statt Postino") }
        throw Bestanden(grund: "«\(vorher)» → Tipp öffnet «Mit wem sprechen?» (Pillen hinter dem Blatt \(unterBlatt)) → «\(p93Knopf().label)»")
    }

    /// Bilder der Flächen, die die Seite selbst als Glas zeichnet, neben Apples Glas. Nur ansehen
    private func p93Flaechen() throws {
        var gesehen: [String] = []
        for (pfad, name) in [("/heute", "heute"), ("/team", "chatliste"), ("/mail", "mail"), ("/calendar", "kalender"),
                             ("/sitzungen", "sitzungen"), ("/projekte", "projekte"), ("/aufgaben", "todos")] {
            do { try oeffne(pfad); warte(2); p73Wegraeumen(); p73Bild("l-\(name)"); gesehen.append(name) } catch { gesehen.append("\(name) fehlt") }
        }
        try p73HeuteBereit()
        try tippe(tabKnopf(Name.runderKnopf), "Runder Knopf", sekunden: 12)
        p73Bild("l-runder-knopf")
        try neuStarten("/chat")
        warte(2)
        p73Wegraeumen()
        p73Bild("l-chat")
        if let plus = warteAufTreffer(8, label("label BEGINSWITH %@", Name.plus)) { plus.tap(); p73Bild("l-chat-plus") }
        throw Bestanden(grund: gesehen.joined(separator: ", "))
    }

    /// Startargument nur für einen Weg
    private func mitArgumenten(_ dazu: [String], ohne: [String] = [], _ block: () throws -> Void) rethrows {
        let vorher = app.launchArguments
        app.launchArguments = vorher.filter { !ohne.contains($0) } + dazu
        defer { app.launchArguments = vorher }
        try block()
    }

    /// e: Name unter dem Icon auf dem Startbildschirm und in der Frage des Systems nach dem Mikrofon. Die Frage stellt die
    /// Sonde (-RundgangMikrofonFrage); die App ist dabei vorn, die Antwort lautet «Nicht erlauben»
    private func p81Name() throws {
        let name = "SPACE Engine"
        app.terminate()
        app.resetAuthorizationStatus(for: .microphone)
        try mitArgumenten(["-RundgangMikrofonFrage"]) {
            app.launch()
            let frage = springboard.alerts.firstMatch
            guard frage.waitForExistence(timeout: 40) else { throw Abbruch(grund: "Frage nach dem Mikrofon kam nicht") }
            warte(1.5)
            bild("e-dialog-mikrofon")
            let text = frage.label
            for label in ["Nicht erlauben", "Don’t Allow", "Don't Allow"] where frage.buttons[label].exists {
                frage.buttons[label].tap(); break
            }
            guard text.contains(name) else { throw Abbruch(grund: "Frage nennt den Namen nicht: \(text)") }
        }
        warte(1)
        app.terminate()
        XCUIDevice.shared.press(.home)
        warte(1.5)
        let icon = springboard.icons[name].firstMatch
        for _ in 0..<5 where !(icon.exists && icon.isHittable) { springboard.swipeLeft(); warte(1) }
        guard icon.exists, icon.isHittable else { throw Abbruch(grund: "Icon «\(name)» nicht auf dem Startbildschirm") }
        warte(1)
        let rahmen = rahmenText(icon.frame), titel = icon.label
        // Ohne bild(): das fragt die App nach Adressen, sie läuft hier nicht
        try XCUIScreen.main.screenshot().pngRepresentation.write(to: ausgabe.appendingPathComponent("e-startbildschirm-\(thema).png"))
        // Die App wieder starten: der letzte Eintrag des Laufs macht ein Bild und fragt sie nach Adressen
        app.launch()
        _ = warteBis(45) { self.seiteGeladen() }
        throw Bestanden(grund: "Icon heisst «\(titel)», \(rahmen); gekürzt oder nicht zeigt das Bild")
    }

    /// a: Apples Leiste auf Heute mit dem runden Knopf (Figur wie in 1.0.11)
    private func p81Knopf() throws {
        try p73HeuteBereit()
        p73Bild("a-knopf-heute")
        let knopf = tabKnopf(Name.runderKnopf)
        guard knopf.exists else { throw Abbruch(grund: "runder Knopf fehlt") }
        let bilder = knopf.images.allElementsBoundByIndex.map { rahmenText($0.frame) }.joined(separator: ", ")
        throw Bestanden(grund: "Knopf \(rahmenText(knopf.frame)), Bild darin \(bilder.isEmpty ? "nicht lesbar" : bilder), Leiste \(rahmenText(app.tabBars.firstMatch.frame))")
    }

    /// a: quer ist Apples Leiste flacher
    private func p81KnopfQuer() throws {
        defer { XCUIDevice.shared.orientation = .portrait; warte(2) }
        XCUIDevice.shared.orientation = .landscapeLeft
        warte(2.5)
        p73Bild("a-knopf-quer")
        let knopf = tabKnopf(Name.runderKnopf)
        guard knopf.exists else { throw Hinweis(grund: "quer steht keine Leiste") }
        throw Bestanden(grund: "Knopf quer \(rahmenText(knopf.frame))")
    }

    /// b: App beenden, neu starten, nur filmen (die Fläche zwischen Startbild und erster Seite zeigt nur der Film).
    /// gegenSystem: die Person hat fest das andere Aussehen gewählt als das iPhone; es gilt das zuletzt gezeigte
    private func p81Kaltstart(gegenSystem: Bool) throws {
        let wahl = thema == "hell" ? "-RundgangThemaDunkel" : "-RundgangThemaHell"
        let erwartet = (thema == "hell") != gegenSystem ? "liquid-glass" : "dark"
        try mitArgumenten(gegenSystem ? [wahl] : [], ohne: gegenSystem ? ["-RundgangThemaAuto"] : []) {
            try neuStarten("/heute")
            guard warteBis(10, { (self.sonde()["t"] as? String) == erwartet }) else { throw Abbruch(grund: "Seite zeigt nicht \(erwartet)") }
            warte(2.5)
            app.terminate()
            warte(1)
            neuerFilmTeil()
            app.launch()
            guard warteBis(45, { self.seiteGeladen() }) else { throw Abbruch(grund: "Seite lädt nach dem Kaltstart nicht") }
            warte(3)
            neuerFilmTeil()
        }
        let t = (sonde()["t"] as? String) ?? "?"
        guard t == erwartet else { throw Abbruch(grund: "nach dem Kaltstart \(t) statt \(erwartet)") }
        throw Bestanden(grund: "Seite \(t), Fläche im Film prüfen")
    }

    /// c: Ein früherer Chat war offen; runder Knopf, «Sprechen», Senden. Der Satz steht als eigene Nachricht im Chat, die
    /// feste Antwort darunter. Umschrift und Antwort kommen aus der Sonde
    private func p81Gesprochen() throws {
        try mitArgumenten(["-RundgangStimmeTakt"]) {
            try neuStarten("/chat")
            warte(2)
            p73Wegraeumen()
            var faden = "Hauptfaden mit Inhalt"
            if ((sonde()["lz"] as? Int) ?? 0) > 0 { faden = try p77FruehererFaden() }
            p73Bild("c-1-frueherer-chat")
            guard let zurueck = nativesZurueck() ?? warteAufTreffer(5, label("label BEGINSWITH %@", "Zurück")) else {
                throw Abbruch(grund: "«Zurück» im früheren Chat fehlt")
            }
            zurueck.tap()
            let heute = tabKnopf(Name.tabHeute)
            guard heute.waitForExistence(timeout: 10) else { throw Abbruch(grund: "Leiste fehlt nach dem früheren Chat") }
            warte(1)
            heute.tap()
            guard warteAufPfad("/heute", 12) else { throw Abbruch(grund: "Heute öffnet nicht (Pfad \(pfad()))") }
            _ = warteBis(20) { !self.element("Heute wird geladen").exists }
            warte(1)
            p73Wegraeumen()
            neuerFilmTeil()
            try tippe(tabKnopf(Name.runderKnopf), "Runder Knopf", sekunden: 12)
            warte(1.5)
            guard let sprechen = treffbar(label("label == %@", "Sprechen")) else { throw Abbruch(grund: "Knopf «Sprechen» fehlt") }
            sprechen.tap()
            let hoert = warteBis(10) { self.treffbar(self.label("label BEGINSWITH %@", "Ich höre zu")) != nil }
            warte(1.2)
            bild("c-2-hoert-zu")
            warte(8)   // drei Takte der Ersatz-Stimme für den Film, ohne Abfrage der Seite
            guard let senden = treffbar(label("label == %@", "Senden")) else { throw Abbruch(grund: "«Senden» in der Karte fehlt") }
            senden.tap()
            let imChat = warteAufPfad("/chat", 15)
            let satz = NSPredicate(format: "label CONTAINS %@", "gesprochener Satz (erfunden)")
            let antwort = NSPredicate(format: "label CONTAINS %@", "Das ist ein erfundener Absatz")
            let steht = web.staticTexts.matching(satz).firstMatch.waitForExistence(timeout: 15)
            let da = web.staticTexts.matching(antwort).firstMatch.waitForExistence(timeout: 20)
            warte(3)
            bild("c-3-chat")
            neuerFilmTeil()
            let s = sonde()
            let um = zahl("um") ?? -1, an = zahl("an") ?? -1, sv = zahl("sv") ?? -1, hm = zahl("hm") ?? -1, leer = zahl("lz") ?? -1
            // Der Hauptfaden kann Satz und Antwort eines früheren Laufs zeigen: es gilt je das unterste Vorkommen
            let unterstes = { (p: NSPredicate) in self.web.staticTexts.matching(p).allElementsBoundByIndex.map { $0.frame.minY }.max() ?? 0 }
            let oben = unterstes(satz), unten = unterstes(antwort)
            let messung = "\(faden); Ersatz-Stimme \(sv)×, Umschrift fest \(um)×, Antwort fest \(an)×, an den Server auf Modell-Wegen \(hm)×, "
                + "Schreibaufrufe hinaus: \((s["hl"] as? String) ?? "?")"
            var fehler: [String] = []
            if !hoert { fehler.append("«Ich höre zu» erschien nicht") }
            if !imChat { fehler.append("kein Wechsel in den Chat (Pfad \(pfad()))") }
            if !steht { fehler.append("der Satz steht nicht im Chat") }
            if !da { fehler.append("die Antwort fehlt") }
            if steht && da && oben >= unten { fehler.append("die Antwort steht nicht unter dem Satz") }
            if leer > 0 { fehler.append("leerer Chat") }
            if um != 1 || an != 1 { fehler.append("nicht genau eine Umschrift und eine Antwort") }
            if hm != 0 { fehler.append("Anfragen an Modell-Wege erreichten den Server") }
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(messung))") }
            throw Bestanden(grund: messung)
        }
    }

    /// d: geöffnete Mail mit erfundenem Postfach der Sonde, ohne und mit dem Blatt des Bots
    private func p81Mail() throws {
        try mitArgumenten(["-RundgangStore", "-RundgangPostino"]) {
            try neuStarten("/mail")
            warte(2)
            p73Wegraeumen()
            guard let zeile = warteAufTreffer(20, label("label CONTAINS %@", "Messestand Bern"), abY: 100) else {
                p73Bild("d-ohne-mail")
                throw Abbruch(grund: "erfundene Mail fehlt in der Liste")
            }
            zeile.tap()
            guard let bot = warteAufTreffer(15, label("label ENDSWITH %@", "zu dieser Mail")) else {
                p73Bild("d-ohne-bot")
                throw Abbruch(grund: "runder Knopf des Bots in der geöffneten Mail fehlt")
            }
            let name = bot.label
            warte(1.5)
            p73Bild("d-mail-ohne-blatt")
            bot.tap()
            let offen = warteAufTreffer(8, label("label BEGINSWITH %@", "Zusammenfassen")) != nil
            p73Bild("d-mail-mit-blatt")
            let hm = zahl("hm") ?? -1
            let messung = "Knopf «\(name)», an den Server auf Modell-Wegen \(hm)×, von der Sonde beantwortet \(zahl("snm") ?? -1)×"
            var fehler: [String] = []
            if !name.hasPrefix("Postino") { fehler.append("der Knopf gehört nicht Postino") }
            if !offen { fehler.append("das Blatt des Bots öffnet nicht") }
            if hm != 0 { fehler.append("Anfragen an Modell-Wege erreichten den Server") }
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(messung))") }
            throw Bestanden(grund: messung)
        }
    }

    // MARK: - Leiste A und Tastatur nach «Neuer Chat» (Auftrag 77)

    /// Kandidat mit Leiste A (dev d5c154a8f, enthält 260e79f4e) und dem Staging-Konto «Rundgang Hülle (erfunden)»: fünf
    /// erfundene To-dos (zwei heute fällig, zwei später, eines erledigt) und zwei erfundene Fäden des SPACE Bot (Hauptfaden
    /// und ein früherer). Nichts an einen Bot senden (die Sonde antwortet fest, -RundgangAntwort); tippen ja, senden nie,
    /// das Feld danach leeren. Hell und dunkel über «auto» im lokalen Speicher und das Aussehen des Simulators.
    private func leisteALauf(email: String, passwort: String, kurz: Bool = false) {
        weg("00", "anmelden") { try self.p73Anmelden(email: email, passwort: passwort) }
        filmFreigeben()
        weg("77", "thema") { try self.p73Thema() }
        if kurz {
            weg("77", "2-heute-faellig") { try self.p77HeuteFaellig() }
            weg("77", "5-neuer-chat-tippen") { try self.p77NeuerChatTippen() }
            weg("77", "6-neuer-chat-gegenprobe") { try self.p77Gegenprobe() }
            weg("11", "aufraeumen") { throw Hinweis(grund: "kein Aufräumen in Auftrag 77: die erfundenen Daten bleiben auf Staging") }
            return
        }
        weg("77", "1-leiste-heute") { try self.p77Leiste("Heute", pfad: "/heute", id: "heute") }
        weg("77", "1-leiste-chat") { try self.p77Leiste("Chat", pfad: "/team", id: "chat") }
        weg("77", "1-leiste-dateien") { try self.p77Leiste("Dateien", pfad: "/dateien", id: "dateien") }
        weg("77", "2-heute-faellig") { try self.p77HeuteFaellig() }
        weg("77", "3-bereiche-todos") { try self.p77BereicheTodos() }
        weg("77", "4-kaltstart") { try self.p77Kaltstart(link: false) }
        weg("77", "4-kaltstart-link") { try self.p77Kaltstart(link: true) }
        weg("77", "5-neuer-chat-tippen") { try self.p77NeuerChatTippen() }
        weg("77", "6-neuer-chat-gegenprobe") { try self.p77Gegenprobe() }
        // rundgang.sh erwartet Weg 11 als Ende des Durchgangs; hier räumt er nichts weg (die Daten braucht der Bericht)
        weg("11", "aufraeumen") { throw Hinweis(grund: "kein Aufräumen in Auftrag 77: die erfundenen Daten bleiben auf Staging") }
    }

    /// Nachlauf nach Auftrag 79 (dev 2757144a8): 1 aktiver Tab der nativen Leiste blau wie die Web-Leiste (glass.activeHex),
    /// 2 «Zurück» auf der To-do-Liste heisst nach seinem Ziel (Wert aus der Accessibility der nativen Kopfzeile)
    private func nach79Lauf(email: String, passwort: String) {
        weg("00", "anmelden") { try self.p73Anmelden(email: email, passwort: passwort) }
        filmFreigeben()
        weg("79", "thema") { try self.p73Thema() }
        weg("79", "1-farbe-heute") { try self.p79Farbe("Heute", pfad: "/heute", id: "heute") }
        weg("79", "1-farbe-chat") { try self.p79Farbe("Chat", pfad: "/team", id: "chat") }
        weg("79", "1-farbe-dateien") { try self.p79Farbe("Dateien", pfad: "/dateien", id: "dateien") }
        weg("79", "2-zurueck-aus-chat") { try self.p79Zurueck(ausChat: true) }
        weg("79", "2-zurueck-aus-heute") { try self.p79Zurueck(ausChat: false) }
        weg("11", "aufraeumen") { throw Hinweis(grund: "kein Aufräumen im Nachlauf 79: die erfundenen Daten bleiben auf Staging") }
    }

    private func rahmenText(_ f: CGRect) -> String {
        String(format: "%.0f,%.0f,%.0f,%.0f", f.minX, f.minY, f.width, f.height)
    }

    /// 1 (Nachlauf 79): Tab wählen, Bild, gewählter Tab und Rahmen (pt, für die Farbmessung am Bild), dazu aus der Sonde
    /// das letzte glass.activeHex, das die Seite der Hülle schickte, und die Farbe des aktiven Web-Tabs
    private func p79Farbe(_ tab: String, pfad ziel: String, id: String) throws {
        if tab == "Heute" {
            try p73HeuteBereit()
        } else {
            if pfad().isEmpty { try neuStarten("/heute") }
            p73Wegraeumen()
            let knopf = tabKnopf(tab)
            guard knopf.waitForExistence(timeout: 10) else {
                bild("1-farbe-\(id)-ohne-tab")
                throw Abbruch(grund: "Tab «\(tab)» fehlt (Leiste: \(leisteLesen().titel.joined(separator: " · ")))")
            }
            knopf.tap()
            guard warteAufPfad(ziel, 15) else { throw Abbruch(grund: "Tab «\(tab)» öffnet \(ziel) nicht (Pfad \(pfad()))") }
            warte(1.2)
            p73Wegraeumen()
        }
        p73Bild("1-farbe-\(id)")
        let l = leisteLesen()
        let leiste = app.tabBars.firstMatch
        let gewaehlt = leiste.exists ? leiste.buttons.allElementsBoundByIndex.first(where: { $0.exists && $0.isSelected }) : nil
        let s = sonde()
        let gesendet = ((s["ga"] as? String) ?? "").lowercased()
        let zahl = (s["gn"] as? Int) ?? -1
        let haken = (s["gh"] as? Int) ?? 0
        let webFarbe = (s["wa"] as? String) ?? ""
        let soll = thema == "hell" ? "#003274" : "#b5daff"
        let satz = "gewählt \(l.gewaehlt ?? "nicht lesbar"), activeHex gesendet \(gesendet.isEmpty ? "nicht mitgelesen" : gesendet) "
            + "(\(zahl) Mal, Haken \(haken)), Web-Tab \(webFarbe.isEmpty ? "nicht gelesen" : webFarbe), soll \(soll), "
            + "Tab \(gewaehlt.map { rahmenText($0.frame) } ?? "?"), Leiste \(leiste.exists ? rahmenText(leiste.frame) : "?"), Pfad \(pfad())"
        var fehler: [String] = []
        if !l.sichtbar { fehler.append("Leiste nicht sichtbar") }
        if let g = l.gewaehlt, g != tab { fehler.append("gewählt ist «\(g)» statt «\(tab)»") }
        if !gesendet.isEmpty && gesendet != soll { fehler.append("activeHex \(gesendet) statt \(soll)") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(satz))") }
        if gesendet.isEmpty { throw Hinweis(grund: "activeHex nicht mitgelesen, Farbe nur am Bild (\(satz))") }
        throw Bestanden(grund: satz)
    }

    /// «Zurück» der nativen Kopfzeile (NativeKopfleiste.swift, UIButton «Zurück zu <Ziel>»): ein Knopf mit «Zurück…»,
    /// der nicht in der Seite liegt. Die Seite blendet ihren eigenen unter der nativen Kopfzeile aus (visibility: hidden).
    private func nativesZurueck() -> XCUIElement? {
        let bedingung = label("label BEGINSWITH %@", "Zurück")
        // Nur Knöpfe der Seite: ihr unsichtbarer Link liegt genau unter dem Knopf der Hülle und schlösse ihn sonst aus
        let webRahmen = web.exists
            ? web.descendants(matching: .button).matching(bedingung).allElementsBoundByIndex.filter { $0.exists }.map { $0.frame }
            : []
        return app.buttons.matching(bedingung).allElementsBoundByIndex.first { el in
            el.exists && el.isHittable && !webRahmen.contains(where: { $0.equalTo(el.frame) })
        }
    }

    private func webZurueckZahl() -> Int {
        web.exists ? web.descendants(matching: .any).matching(label("label BEGINSWITH %@", "Zurück")).count : -1
    }

    /// 2 (Nachlauf 79): Chat-Liste › Bereiche › To-dos soll «Zurück zu Chat» heissen und nach /team führen, Heute ›
    /// «Alle To-dos» «Zurück zu Heute» und nach /heute. Gelesen wird die Beschriftung des nativen Knopfs, getippt auch er.
    private func p79Zurueck(ausChat: Bool) throws {
        let name = ausChat ? "aus-chat" : "aus-heute"
        let sollLabel = ausChat ? "Zurück zu Chat" : "Zurück zu Heute"
        let sollPfad = ausChat ? "/team" : "/heute"
        if ausChat {
            try neuStarten("/heute")
            p73Wegraeumen()
            let chat = tabKnopf("Chat")
            guard chat.waitForExistence(timeout: 10) else { throw Abbruch(grund: "Tab «Chat» fehlt") }
            chat.tap()
            guard warteAufPfad("/team", 12) else { throw Abbruch(grund: "Tab «Chat» öffnet die Chat-Liste nicht (Pfad \(pfad()))") }
            warte(1.5)
            p73Wegraeumen()
            guard let zeile = warteAufElement(10, label("label BEGINSWITH %@", "To-dos")) else {
                p73Bild("2-chatliste-ohne-todos")
                throw Abbruch(grund: "Zeile «To-dos» unter «Bereiche» fehlt")
            }
            sichtbarMachen(zeile)
            p73Bild("2-chatliste-bereiche")
            zeile.tap()
        } else {
            try p73HeuteBereit()
            guard let alle = warteAufElement(15, label("label CONTAINS %@", "Alle To-dos")) else {
                p73Bild("2-heute-ohne-alle-todos")
                throw Abbruch(grund: "«Alle To-dos» fehlt auf Heute")
            }
            sichtbarMachen(alle)
            p73Bild("2-heute-alle-todos")
            alle.tap()
        }
        guard warteAufPfad("/aufgaben", 12) else { throw Abbruch(grund: "die Liste öffnet nicht (Pfad \(pfad()))") }
        warte(1.5)
        p73Wegraeumen()
        var nativ: XCUIElement?
        _ = warteBis(8) { nativ = self.nativesZurueck(); return nativ != nil }
        let webZahl = webZurueckZahl()
        let nativLabel = nativ?.label ?? "fehlt"
        let nativRahmen = nativ.map { rahmenText($0.frame) } ?? "?"
        p73Bild("2-todos-\(name)")
        guard let knopf = nativ else {
            throw Abbruch(grund: "kein «Zurück» in der nativen Kopfzeile (in der Seite: \(webZahl))")
        }
        knopf.tap()
        let angekommen = warteAufPfad(sollPfad, 12)
        warte(1.2)
        let danach = pfad()
        let gewaehlt = leisteLesen().gewaehlt ?? "nicht lesbar"
        p73Bild("2-zurueck-\(name)")
        let satz = "native Kopfzeile «\(nativLabel)» (Rahmen \(nativRahmen), «Zurück» in der Seite: \(webZahl)), "
            + "Tipp führt nach \(danach), gewählt \(gewaehlt)"
        var fehler: [String] = []
        if nativLabel != sollLabel { fehler.append("Beschriftung «\(nativLabel)» statt «\(sollLabel)»") }
        if !angekommen { fehler.append("führt nach \(danach) statt \(sollPfad)") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(satz))") }
        throw Bestanden(grund: satz)
    }

    /// Leiste A (src/lib/navigation/mobile-tabs.ts GERUEST_TABS): Heute · Chat · Dateien, rechts der runde Knopf «Fragen»
    private static let leisteA = ["Heute", "Chat", "Dateien"]
    /// Die beiden erfundenen To-dos, die heute fällig sind (Staging, konto-rundgang-daten)
    private static let heuteFaellig = ["Offerte Muster AG prüfen (erfunden)", "Rückruf Treuhand Beispiel (erfunden)"]
    /// Getippt nach «Neuer Chat»: Wörter, die die Autokorrektur nicht ändert, nie ein Zeilenende
    private static let tippTeile = ["Probe ", "nach ", "dem ", "neuen ", "Chat ", "eins ", "zwei ", "drei ", "vier ", "sechs ",
                                    "sieben ", "acht ", "neun ", "zehn ", "elf ", "Ende "]

    /// Apples Leiste: Titel der Knöpfe von links nach rechts, der gewählte und ob sie antippbar steht
    private func leisteLesen() -> (titel: [String], gewaehlt: String?, sichtbar: Bool) {
        let leiste = app.tabBars.firstMatch
        guard leiste.exists else { return ([], nil, false) }
        let knoepfe = leiste.buttons.allElementsBoundByIndex.filter { $0.exists && $0.frame.width > 1 }
            .sorted { $0.frame.minX < $1.frame.minX }
        return (knoepfe.map { $0.label }, knoepfe.first(where: { $0.isSelected })?.label, leiste.isHittable)
    }

    /// Erstes antippbares Element zur Bedingung, höchstens `sekunden` lang gesucht
    private func warteAufTreffer(_ sekunden: TimeInterval, _ bedingung: NSPredicate, abY: CGFloat = 0) -> XCUIElement? {
        var gefunden: XCUIElement?
        _ = warteBis(sekunden) { gefunden = self.treffbar(bedingung, abY: abY); return gefunden != nil }
        return gefunden
    }

    /// Link oder sonst ein Element zur Bedingung (auch unter dem Bildrand), höchstens `sekunden` lang gesucht
    private func warteAufElement(_ sekunden: TimeInterval, _ bedingung: NSPredicate) -> XCUIElement? {
        var gefunden: XCUIElement?
        _ = warteBis(sekunden) {
            let link = self.app.links.matching(bedingung).firstMatch
            let el = link.exists ? link : self.app.descendants(matching: .any).matching(bedingung).firstMatch
            gefunden = el.exists ? el : nil
            return gefunden != nil
        }
        return gefunden
    }

    /// Der Film bekommt hier einen neuen Teil (rundgang.sh beginnt nach der Pause einen neuen), damit ein Weg seinen
    /// eigenen kurzen Film hat
    private func neuerFilmTeil() {
        filmPause(true)
        filmPause(false)
        warte(1.5)
    }

    /// 1: Apples Leiste auf Heute, Chat und Dateien: Titel, Reihenfolge, gewählter Tab, runder Knopf. Das Symbol zeigt nur
    /// das Bild (doc.text für «Dateien», gefüllt, wenn gewählt).
    private func p77Leiste(_ tab: String, pfad ziel: String, id: String) throws {
        if tab == "Heute" {
            try p73HeuteBereit()
        } else {
            if pfad().isEmpty { try neuStarten("/heute") }
            p73Wegraeumen()
            let knopf = tabKnopf(tab)
            guard knopf.waitForExistence(timeout: 10) else {
                bild("1-leiste-\(id)-ohne-tab")
                throw Abbruch(grund: "Tab «\(tab)» fehlt (Leiste: \(leisteLesen().titel.joined(separator: " · ")))")
            }
            knopf.tap()
            guard warteAufPfad(ziel, 15) else { throw Abbruch(grund: "Tab «\(tab)» öffnet \(ziel) nicht (Pfad \(pfad()))") }
            warte(1.2)
            p73Wegraeumen()
        }
        p73Bild("1-leiste-\(id)")
        let l = leisteLesen()
        let fragen = tabKnopf(Name.runderKnopf).exists
        let satz = "Leiste \(l.titel.joined(separator: " · ")), gewählt \(l.gewaehlt ?? "nicht lesbar"), runder Knopf \(fragen ? "da" : "fehlt"), Pfad \(pfad())"
        var fehler: [String] = []
        if !l.sichtbar { fehler.append("Leiste nicht sichtbar") }
        if l.titel.filter({ Self.leisteA.contains($0) }) != Self.leisteA { fehler.append("Titel oder Reihenfolge nicht Heute · Chat · Dateien") }
        if l.titel.contains("To-dos") { fehler.append("alter Tab «To-dos»") }
        if let g = l.gewaehlt, g != tab { fehler.append("gewählt ist «\(g)» statt «\(tab)»") }
        if !fragen { fehler.append("runder Knopf fehlt") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(satz))") }
        if l.gewaehlt == nil { throw Hinweis(grund: "gewählter Tab nicht lesbar, Bild prüfen (\(satz))") }
        throw Bestanden(grund: satz)
    }

    /// 2: Heute › «Heute fällig … Alle To-dos» › Liste als Seite mit «Zurück» (ohne Leiste) › ein To-do abhaken › Zurück nach Heute
    private func p77HeuteFaellig() throws {
        try p73HeuteBereit()
        guard let kopf = warteAufElement(15, label("label BEGINSWITH %@", "Heute fällig")) else {
            p73Bild("2-heute-ohne-faellig")
            throw Abbruch(grund: "«Heute fällig» fehlt auf Heute")
        }
        sichtbarMachen(kopf)
        let kopfLabel = kopf.label
        p73Bild("2-heute-faellig")
        kopf.tap()
        guard warteAufPfad("/aufgaben", 12) else { throw Abbruch(grund: "Tipp auf «\(kopfLabel)» öffnet die Liste nicht (Pfad \(pfad()))") }
        warte(1.5)
        p73Wegraeumen()
        let zurueckLabel = warteAufTreffer(5, label("label BEGINSWITH %@", "Zurück"))?.label ?? "fehlt"
        let leiste = leisteLesen()
        p73Bild("2-todos-seite")
        var abgehakt = "keins"
        for titel in Self.heuteFaellig {
            if let haken = treffbar(label("label == %@", "«\(titel)» erledigen")) { haken.tap(); abgehakt = titel; break }
        }
        warte(2)
        let wirkt = abgehakt != "keins" && treffbar(label("label == %@", "«\(abgehakt)» erledigen")) == nil
        p73Bild("2-todos-abgehakt")
        guard let zurueck = treffbar(label("label BEGINSWITH %@", "Zurück")) else {
            throw Abbruch(grund: "kein «Zurück» auf der Liste (Kopf «\(kopfLabel)»)")
        }
        zurueck.tap()
        let heute = warteAufPfad("/heute", 12)
        warte(1.5)
        let kopfDanach = warteAufElement(6, label("label BEGINSWITH %@", "Heute fällig"))?.label ?? "fehlt"
        p73Bild("2-zurueck-heute")
        let satz = "Kopf «\(kopfLabel)», Liste mit «\(zurueckLabel)», Leiste auf der Liste \(leiste.sichtbar ? "sichtbar" : "weg"), "
            + "abgehakt «\(abgehakt)»\(wirkt ? "" : " ohne Wirkung"), zurück \(heute ? "auf Heute" : "auf \(pfad())"), danach «\(kopfDanach)»"
        var fehler: [String] = []
        if !kopfLabel.contains("Alle To-dos") { fehler.append("kein «Alle To-dos»") }
        if zurueckLabel == "fehlt" { fehler.append("kein «Zurück»") }
        if leiste.sichtbar { fehler.append("Leiste steht auf der Liste") }
        if abgehakt == "keins" { fehler.append("kein fälliges To-do zum Abhaken") } else if !wirkt { fehler.append("Abhaken ohne Wirkung") }
        if !heute { fehler.append("Zurück führt nicht nach Heute") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(satz))") }
        throw Bestanden(grund: satz)
    }

    /// 3: Tab «Chat» (Chat-Liste) › «Bereiche» › «To-dos» › Liste › Zurück führt in die Chat-Liste
    private func p77BereicheTodos() throws {
        try neuStarten("/heute")
        p73Wegraeumen()
        let chat = tabKnopf("Chat")
        guard chat.waitForExistence(timeout: 10) else { throw Abbruch(grund: "Tab «Chat» fehlt") }
        chat.tap()
        guard warteAufPfad("/team", 12) else { throw Abbruch(grund: "Tab «Chat» öffnet die Chat-Liste nicht (Pfad \(pfad()))") }
        warte(1.5)
        p73Wegraeumen()
        guard let zeile = warteAufElement(10, label("label BEGINSWITH %@", "To-dos")) else {
            p73Bild("3-chatliste-ohne-todos")
            throw Abbruch(grund: "Zeile «To-dos» unter «Bereiche» fehlt")
        }
        sichtbarMachen(zeile)
        let bereiche = element("Bereiche").exists
        p73Bild("3-chatliste-bereiche")
        zeile.tap()
        guard warteAufPfad("/aufgaben", 12) else { throw Abbruch(grund: "Zeile «To-dos» öffnet die Liste nicht (Pfad \(pfad()))") }
        warte(1.5)
        p73Wegraeumen()
        let gefunden = warteAufTreffer(5, label("label BEGINSWITH %@", "Zurück"))
        let zurueckLabel = gefunden?.label ?? "fehlt"
        let leiste = leisteLesen()
        p73Bild("3-todos-aus-chat")
        guard let zurueck = gefunden else { throw Abbruch(grund: "kein «Zurück» auf der Liste") }
        zurueck.tap()
        let zurChat = warteAufPfad("/team", 12)
        warte(1.2)
        let danach = leisteLesen()
        p73Bild("3-zurueck-chatliste")
        let satz = "«Bereiche» \(bereiche ? "da" : "nicht gefunden"), Liste mit «\(zurueckLabel)», Leiste auf der Liste "
            + "\(leiste.sichtbar ? "sichtbar" : "weg"), zurück \(zurChat ? "in die Chat-Liste" : "auf \(pfad())"), gewählt \(danach.gewaehlt ?? "nicht lesbar")"
        var fehler: [String] = []
        if leiste.sichtbar { fehler.append("Leiste steht auf der Liste") }
        if !zurChat { fehler.append("Zurück führt nicht in die Chat-Liste") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(satz))") }
        throw Bestanden(grund: satz)
    }

    /// 4: Kaltstart mit zuletzt offener To-do-Liste: App beenden, neu starten (oder über den Link der Hülle auf die Liste,
    /// wie eine Mitteilung). Zeitleiste von Apples Leiste und Pfad, Bilder nach 1 und 2,5 s und am Ende, eigener Filmteil.
    private func p77Kaltstart(link: Bool) throws {
        let name = link ? "4-kaltstart-link" : "4-kaltstart"
        try neuStarten("/aufgaben")
        guard warteAufPfad("/aufgaben", 12) else { throw Abbruch(grund: "Liste öffnet vor dem Kaltstart nicht") }
        warte(2.5)   // die Brücke merkt sich den Stand der Liste (sme-huelle-start)
        if !link { p73Bild("4-vor-kaltstart") }
        neuerFilmTeil()
        app.terminate()
        warte(1)
        let beginn = Date()
        if link {
            guard let url = URL(string: "spacemedia://oeffne?pfad=/aufgaben") else { throw Abbruch(grund: "Link ungültig") }
            app.open(url)
        } else {
            app.launch()
        }
        var zeit: [String] = [], falsch: [String: String] = [:], letzte = ""
        var bilder: [(Double, String)] = [(1.0, "1s"), (2.5, "2s")]
        while Date().timeIntervalSince(beginn) < 12 {
            let t = Date().timeIntervalSince(beginn)
            let l = leisteLesen()
            let p = (sonde()["p"] as? String) ?? ""
            let z = "\(l.sichtbar ? l.titel.joined(separator: "·") + "[" + (l.gewaehlt ?? "?") + "]" : "keine Leiste") \(p.isEmpty ? "(lädt)" : p)"
            if z != letzte { zeit.append(String(format: "%.1f s %@", t, z)); letzte = z }
            if l.sichtbar {
                if l.titel.contains("To-dos") && falsch["alt"] == nil { falsch["alt"] = String(format: "%.1f s alter Tab «To-dos»", t) }
                if !l.titel.isEmpty && l.titel.filter({ Self.leisteA.contains($0) }) != Self.leisteA && falsch["tabs"] == nil {
                    falsch["tabs"] = String(format: "%.1f s Tabs %@", t, l.titel.joined(separator: "·"))
                }
                if p == "/aufgaben" && falsch["liste"] == nil { falsch["liste"] = String(format: "%.1f s Leiste auf der Liste", t) }
            }
            if let erstes = bilder.first, t >= erstes.0 { bilder.removeFirst(); bild("\(name)-\(erstes.1)") }
        }
        if app.state != .runningForeground { throw Abbruch(grund: "App läuft nach dem Kaltstart nicht (\(zeit.joined(separator: " > ")))") }
        let p = pfad()
        let l = leisteLesen()
        let inhalt = app.webViews.firstMatch.staticTexts.count
        p73Bild("\(name)-fertig")
        neuerFilmTeil()
        let satz = "Zeitleiste: \(zeit.joined(separator: " > ")); am Ende \(p), Leiste \(l.sichtbar ? l.titel.joined(separator: " · ") + ", gewählt " + (l.gewaehlt ?? "nicht lesbar") : "weg"), \(inhalt) Texte"
        var fehler = falsch.keys.sorted().compactMap { falsch[$0] }
        if inhalt < 3 { fehler.append("Seite leer") }
        if link && p != "/aufgaben" { fehler.append("Link endet nicht auf der Liste") }
        if !link && l.sichtbar && l.gewaehlt == nil && !p.isEmpty && p != "/aufgaben" { fehler.append("kein Tab gewählt") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(satz))") }
        throw Bestanden(grund: satz)
    }

    /// Öffnet einen früheren erfundenen Faden des SPACE Bot (Kapsel › «Frühere Chats» › Zeile mit «(erfunden)»)
    private func p77FruehererFaden() throws -> String {
        guard let kapsel = warteAufTreffer(8, label("label BEGINSWITH %@", "SPACE Bot")) else { throw Abbruch(grund: "Kapsel «SPACE Bot» fehlt") }
        kapsel.tap()
        guard let frueher = warteAufTreffer(8, label("label BEGINSWITH %@", "Frühere Chats")) else {
            bild("5-ohne-fruehere-chats")
            throw Abbruch(grund: "«Frühere Chats» fehlt im Blatt des Bots")
        }
        frueher.tap()
        guard let zeile = warteAufTreffer(10, label("label CONTAINS %@", "(erfunden)"), abY: 100) else {
            bild("5-fruehere-chats")
            throw Abbruch(grund: "kein früherer erfundener Faden unter «Frühere Chats»")
        }
        let titel = zeile.label
        zeile.tap()
        guard warteBis(12, { self.pfad() == "/chat" && ((self.sonde()["lz"] as? Int) ?? 0) == 0 }) else {
            throw Abbruch(grund: "früherer Faden «\(titel)» öffnet nicht mit Inhalt")
        }
        warte(1.5)
        return "früherer Faden «\(titel)»"
    }

    /// 5: Faden mit Inhalt › «Neuer Chat» › sofort ins Feld › gut zwei Sekunden schreiben. Alle Zeichen müssen im Feld stehen,
    /// die Tastatur offen bleiben (Nachtrag F6, dev 260e79f4e, lib/mobile/tastatur-zu.ts nachNeuemChat). Nie senden, danach leeren.
    private func p77NeuerChatTippen() throws {
        try neuStarten("/chat")
        warte(2)
        p73Wegraeumen()
        let eingabe = feld(Name.eingabe)
        guard eingabe.waitForExistence(timeout: 15) else { throw Abbruch(grund: "Eingabefeld fehlt im Chat") }
        // Ein Faden mit Inhalt, damit «Neuer Chat» wirklich wechselt: der Hauptfaden (hell) oder ein früherer (dunkel, der
        // Hauptfaden ist nach hell leer)
        var faden = "Hauptfaden mit Inhalt"
        if ((sonde()["lz"] as? Int) ?? 0) > 0 { faden = try p77FruehererFaden() }
        p73Bild("5-vorher")
        let neu = knopf(Name.neuerChat)
        guard neu.waitForExistence(timeout: 10), neu.isHittable else { throw Abbruch(grund: "«Neuer Chat» im Kopf fehlt") }
        neuerFilmTeil()
        let beginn = Date()
        neu.tap()
        eingabe.tap()
        guard app.keyboards.firstMatch.waitForExistence(timeout: 4) else {
            throw Abbruch(grund: "nach «Neuer Chat» und Tipp ins Feld keine Tastatur")
        }
        let ab = Date().timeIntervalSince(beginn)
        var getippt = "", zu: String?
        let tippBeginn = Date()
        // Mit -RundgangNeuLangsam (Lauf «77b») kommt der neue Chat erst 8 s nach dem Tipp: weitertippen, bis er da ist und
        // noch drei Wörter danach (höchstens 18 s); ohne die Verzögerung drei Sekunden wie im ersten Lauf
        let langsam = ((sonde()["nn"] as? Int) ?? 0) > 0
        var vorWechsel = -1, nachWechsel = 0, wechselBei = -1.0
        for teil in Self.tippTeile + Self.tippTeile {
            let t = Date().timeIntervalSince(tippBeginn)
            if !langsam && t >= 3.0 { break }
            if langsam && (nachWechsel >= 3 || Date().timeIntervalSince(beginn) >= 18) { break }
            guard app.keyboards.firstMatch.exists else {
                zu = String(format: "%.1f s nach «Neuer Chat»", Date().timeIntervalSince(beginn)); break
            }
            eingabe.typeText(teil)
            getippt += teil
            if langsam {
                let nf = (sonde()["nf"] as? Int) ?? -1
                if nf >= 0 && vorWechsel < 0 {
                    vorWechsel = getippt.count - teil.count
                    wechselBei = Date().timeIntervalSince(beginn) - Double(nf) / 1000
                }
                if vorWechsel >= 0 { nachWechsel += 1 }
            }
        }
        let dauer = Date().timeIntervalSince(tippBeginn)
        warte(1.5)
        let offen = app.keyboards.firstMatch.exists
        let s = sonde()
        let imFeld = (s["tv"] as? String) ?? ((eingabe.value as? String) ?? "")
        let fokus = (s["tf"] as? Int) ?? -1
        let gewechselt = ((s["lz"] as? Int) ?? 0) > 0
        bild("5-neuer-chat-tippen")
        neuerFilmTeil()
        let soll = getippt.trimmingCharacters(in: .whitespaces)
        let ist = imFeld.trimmingCharacters(in: .whitespacesAndNewlines)
        let satz = String(format: "%@; Feld %.1f s nach «Neuer Chat» offen, %.1f s getippt: %ld Zeichen, im Feld %ld, ", faden, ab, dauer, soll.count, ist.count)
            + "\(ist == soll ? "gleich" : "anders («\(ist)»)"), Tastatur \(offen ? "offen" : "zu"), Fokus \(fokus == 1 ? "im Feld" : "weg"), "
            + "\(gewechselt ? "leerer neuer Chat" : "kein Wechsel zu einem leeren Chat")"
            + (langsam ? (vorWechsel >= 0 ? String(format: "; neuer Chat kam %.1f s nach dem Tipp, nach %ld Zeichen, danach %ld Wörter", wechselBei, vorWechsel, nachWechsel) : "; neuer Chat kam beim Tippen nicht") : "")
        // Leeren, bevor eine Prüfung scheitert
        if !offen { eingabe.tap(); _ = app.keyboards.firstMatch.waitForExistence(timeout: 4) }
        eingabe.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: max(ist.count, soll.count) + 4))
        warte(1)
        let rest = ((sonde()["tv"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        bild("5-geleert")
        var fehler: [String] = []
        if let zu { fehler.append("Tastatur ging \(zu) zu") } else if !offen { fehler.append("Tastatur nach dem Tippen zu") }
        if ist != soll { fehler.append("nicht alle Zeichen im Feld") }
        if !rest.isEmpty { fehler.append("Feld nicht geleert") }
        if langsam && (vorWechsel <= 0 || nachWechsel == 0) { fehler.append("der neue Chat kam nicht mitten ins Tippen") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(satz))") }
        if !gewechselt { throw Hinweis(grund: satz) }
        throw Bestanden(grund: satz)
    }

    /// 6: Gegenprobe: Tastatur offen, «Neuer Chat», nicht weitertippen: die Tastatur geht zu und bleibt zu (wie bisher)
    private func p77Gegenprobe() throws {
        if pfad() != "/chat" { try neuStarten("/chat"); warte(2); p73Wegraeumen() }
        let eingabe = feld(Name.eingabe)
        try tippe(eingabe, "Eingabefeld", sekunden: 12)
        try warteAufTastatur("Eingabefeld")
        warte(0.8)
        let neu = knopf(Name.neuerChat)
        guard neu.waitForExistence(timeout: 8), neu.isHittable else { throw Abbruch(grund: "«Neuer Chat» im Kopf fehlt") }
        let beginn = Date()
        neu.tap()
        let zu = warteBis(3) { !self.app.keyboards.firstMatch.exists }
        let nach = Date().timeIntervalSince(beginn)
        // Lauf «77b»: bis der neue Chat da ist (8 s), dann noch 2 s; erst nach einer Sekunde lesen (die Sonde misst alle 0,5 s,
        // vorher stünde noch die Antwort aus Weg 5)
        warte(1)
        let langsam = ((sonde()["nn"] as? Int) ?? 0) > 0
        let da = !langsam || warteBis(14, { ((self.sonde()["nf"] as? Int) ?? -1) >= 0 })
        warte(2)
        let wieder = app.keyboards.firstMatch.exists
        p73Bild("6-gegenprobe")
        let satz = (zu ? String(format: "Tastatur zu nach %.1f s, danach %@", nach, wieder ? "wieder offen" : "zu") : "Tastatur blieb offen")
            + (langsam ? (da ? String(format: ", geprüft %.1f s nach dem Tipp, nach dem neuen Chat", Date().timeIntervalSince(beginn)) : ", der neue Chat kam nicht") : "")
        if !zu || wieder { throw Abbruch(grund: satz) }
        throw Bestanden(grund: satz)
    }

    // MARK: - Weg 15: Blätter über Heute (Auftrag 67)

    /// Seiten des Konto-Blatts (m2/konto/KontoBlatt.tsx) und ihre Zeile auf der ersten Seite: `zeile` ist der Anfang des
    /// Labels, ein führendes «:» das Ende (die Profilzeile «…: Konto öffnen»); `seite` die Seite für ?konto=, falls die
    /// Zeile in diesem Konto fehlt
    private static let kontoSeiten: [(id: String, zeile: String, seite: String)] = [
        ("konto", ": Konto öffnen", "kontoDaten"), ("abo", "Abo", "abo"), ("datenschutz", "Datenschutz und KI", "datenschutz"),
        ("darstellung", "Darstellung", "darstellung"), ("mitteilungen", "Mitteilungen", "mitteilungen"),
        ("verbindungen", "Verbindungen", "verbindungen"), ("bot", "Bot", "bot"), ("firma", "Firma und Team", "firma"),
        ("hilfe", "Hilfe und Feedback", "hilfe"),
    ]

    /// Erstes antippbares Element zu einer Bedingung, mit der Oberkante ab `abY` (unter dem Kopf: im Blatt)
    private func treffbar(_ bedingung: NSPredicate, abY: CGFloat = 0) -> XCUIElement? {
        for menge in [app.buttons, app.descendants(matching: .any)] {
            if let el = menge.matching(bedingung).allElementsBoundByIndex
                .first(where: { $0.exists && $0.isHittable && $0.frame.minY >= abY }) { return el }
        }
        return nil
    }

    private func label(_ format: String, _ wert: String) -> NSPredicate { NSPredicate(format: format, wert) }

    /// Heute ohne offenes Blatt: offene Blätter schliessen; steht die App nicht auf Heute, neu starten
    private func weg15HeuteBereit() throws {
        for _ in 0..<3 {
            guard let zu = treffbar(label("label == %@", "Schliessen")) else { break }
            zu.tap(); warte(0.8)
        }
        if pfad() != "/heute" || treffbar(label("label BEGINSWITH %@", "Zurück zu")) != nil { try neuStarten("/heute") }
        _ = warteBis(20) { !self.element("Heute wird geladen").exists }
        warte(1.5)
    }

    /// Bild, sobald das Blatt steht (Übergänge enden nach 300 ms, Inhalte laden nach)
    private func blattBild(_ id: String) {
        warte(1.8)
        systemDialogeWeg()
        bild("weg-15-\(id)")
    }

    /// 15: Heute ohne Blatt, das Bild dahinter
    private func weg15Heute() throws {
        try neuStarten("/heute")
        _ = warteBis(20) { !self.element("Heute wird geladen").exists }
        warte(2)
        bild("weg-15-heute")
    }

    /// 15: Konto-Blatt (Profilbild «Einstellungen»), erste Seite oder eine Seite über ihre Zeile. Fehlt die Zeile in
    /// diesem Konto, öffnet der Link ?konto=<seite> dieselbe Seite (Hinweis).
    private func weg15Konto(_ zeile: String?, id: String) throws {
        try weg15HeuteBereit()
        guard let profil = treffbar(label("label == %@", "Einstellungen")) else {
            throw Abbruch(grund: "Knopf «Einstellungen» (Profilbild) fehlt auf Heute")
        }
        profil.tap()
        guard warteBis(12, { self.treffbar(self.label("label BEGINSWITH %@", "Datenschutz und KI"), abY: 140) != nil }) else {
            throw Abbruch(grund: "Blatt «Einstellungen» öffnet nicht")
        }
        guard let zeile else { blattBild(id); throw Bestanden(grund: "Blatt offen, Bild") }
        let bedingung = zeile.hasPrefix(":")
            ? label("label ENDSWITH %@", zeile)
            : (zeile == "Bot" ? NSPredicate(format: "label == %@ OR label BEGINSWITH %@", "Bot", "Bot ") : label("label BEGINSWITH %@", zeile))
        if let knopf = treffbar(bedingung, abY: 140) {
            knopf.tap()
            guard warteBis(10, { self.treffbar(self.label("label BEGINSWITH %@", "Zurück zu")) != nil }) else {
                throw Abbruch(grund: "Seite \(id) öffnet nicht")
            }
            blattBild("konto-\(id)")
            throw Bestanden(grund: "Seite über ihre Zeile offen, Bild")
        }
        guard let seite = Self.kontoSeiten.first(where: { $0.id == id })?.seite else { throw Abbruch(grund: "Seite unbekannt") }
        try neuStarten("/heute?konto=\(seite)")
        guard warteBis(12, { self.treffbar(self.label("label BEGINSWITH %@", "Zurück zu")) != nil }) else {
            throw Abbruch(grund: "Seite \(id) fehlt als Zeile und öffnet auch über ?konto= nicht")
        }
        blattBild("konto-\(id)")
        throw Hinweis(grund: "Zeile fehlt in diesem Konto, Seite über ?konto=\(seite) geöffnet, Bild")
    }

    /// 15: Mitteilungen über die Glocke im Kopf von Heute
    private func weg15Mitteilungen() throws {
        try weg15HeuteBereit()
        guard let glocke = treffbar(label("label BEGINSWITH %@", "Mitteilungen")) else {
            throw Abbruch(grund: "Glocke «Mitteilungen» fehlt auf Heute")
        }
        glocke.tap()
        guard warteBis(10, { self.treffbar(self.label("label == %@", "Schliessen")) != nil }) else {
            throw Abbruch(grund: "Blatt «Mitteilungen» öffnet nicht")
        }
        blattBild("mitteilungen")
        throw Bestanden(grund: "Blatt offen, Bild")
    }

    /// 15: Blatt des runden Knopfs («Dem Team sagen»), ohne Tastatur
    private func weg15RunderKnopf() throws {
        try weg15HeuteBereit()
        try tippe(tabKnopf(Name.runderKnopf), "Runder Knopf", sekunden: 12)
        blattBild("runder-knopf")
        throw Bestanden(grund: "Blatt offen, Bild")
    }

    /// 15: Blätter des Teams über ihren Link auf Heute (?blatt=freigabe|auftrag, wie aus Mitteilungen und Kurzbefehlen)
    private func weg15Link(_ blatt: String, id: String) throws {
        try weg15HeuteBereit()
        try neuStarten("/heute?blatt=\(blatt)")
        guard warteBis(12, { self.treffbar(self.label("label == %@", "Schliessen")) != nil }) else {
            throw Abbruch(grund: "Blatt \(id) öffnet über ?blatt=\(blatt) nicht")
        }
        blattBild(id)
        throw Bestanden(grund: "Blatt über ?blatt=\(blatt) offen, Bild")
    }

    /// 16: Blatt «Profilfoto» über den Einstellungen (m2/konto/ProfilbildKnopf, Kamera am Profilbild)
    private func weg16Profilfoto() throws {
        try weg15HeuteBereit()
        guard let profil = treffbar(label("label == %@", "Einstellungen")) else {
            throw Abbruch(grund: "Knopf «Einstellungen» (Profilbild) fehlt auf Heute")
        }
        profil.tap()
        guard warteBis(12, { self.treffbar(self.label("label BEGINSWITH %@", "Datenschutz und KI"), abY: 140) != nil }) else {
            throw Abbruch(grund: "Blatt «Einstellungen» öffnet nicht")
        }
        guard let kamera = treffbar(label("label BEGINSWITH %@", "Profilfoto"), abY: 140) else {
            throw Abbruch(grund: "Knopf «Profilfoto …» am Profilbild fehlt")
        }
        kamera.tap()
        guard warteBis(10, { self.element("Profilfoto").exists }) else { throw Abbruch(grund: "Blatt «Profilfoto» öffnet nicht") }
        blattBild("profilfoto")
        throw Bestanden(grund: "Blatt offen, Bild")
    }

    /// 15: Frage «Abmelden?» aus den Einstellungen (m2/FrageBlatt), dann «Abbrechen»: die Sitzung bleibt. Der Text der
    /// Frage nennt die Adresse des Kontos; bild() schwärzt sie.
    private func weg15Abmelden() throws {
        try weg15HeuteBereit()
        guard let profil = treffbar(label("label == %@", "Einstellungen")) else {
            throw Abbruch(grund: "Knopf «Einstellungen» (Profilbild) fehlt auf Heute")
        }
        profil.tap()
        guard warteBis(12, { self.treffbar(self.label("label BEGINSWITH %@", "Datenschutz und KI"), abY: 140) != nil }) else {
            throw Abbruch(grund: "Blatt «Einstellungen» öffnet nicht")
        }
        // Die Zeile steht zuunterst: so weit schieben, dass sie nicht am Rand des Blatts klebt (Lauf 71: der Tipp
        // traf neben die Zeile, das Blatt ging zu, die Frage kam nie)
        let unten = app.frame.height - 110
        var gefunden = treffbar(label("label == %@", "Abmelden"), abY: 140)
        var schuebe = 0
        while (gefunden == nil || (gefunden?.frame.maxY ?? 0) > unten) && schuebe < 6 {
            app.swipeUp(velocity: .slow)
            warte(0.8)
            schuebe += 1
            gefunden = treffbar(label("label == %@", "Abmelden"), abY: 140)
        }
        guard let zeile = gefunden else { throw Abbruch(grund: "Zeile «Abmelden» nicht gefunden (\(schuebe)× geschoben)") }
        let lage = "Zeile y \(Int(zeile.frame.minY))–\(Int(zeile.frame.maxY)) von \(Int(app.frame.height)), \(schuebe)× geschoben"
        zeile.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.5)).tap()
        guard warteBis(8, { self.treffbar(self.label("label == %@", "Abbrechen")) != nil }) else {
            let offen = treffbar(label("label BEGINSWITH %@", "Datenschutz und KI"), abY: 140) != nil
            throw Abbruch(grund: "Frage «Abmelden?» öffnet nicht (\(lage); Einstellungen \(offen ? "noch offen" : "zu"))")
        }
        blattBild("abmelden-frage")
        guard let abbrechen = treffbar(label("label == %@", "Abbrechen")) else { throw Abbruch(grund: "«Abbrechen» fehlt") }
        abbrechen.tap()
        warte(1.2)
        guard pfad() != "/login" else { throw Abbruch(grund: "nach «Abbrechen» abgemeldet") }
        throw Bestanden(grund: "Frage offen, Bild, abgebrochen")
    }

    /// Nummer des Prozesses der App aus der Beschreibung von XCTest (nur die Zahl, die Beschreibung selbst nie ausgeben:
    /// sie enthält die Labels der Seite)
    private func prozessNummer() -> Int {
        let text = app.debugDescription
        guard let bereich = text.range(of: #"pid: ?\d+"#, options: .regularExpression) else { return -1 }
        return Int(text[bereich].filter(\.isNumber)) ?? -1
    }

    /// 2: Chat. Mit `senden` genau eine kurze Nachricht (echter Modell-Lauf): Arbeitszeile und Stopp
    /// im Eingabefeld, Antwort kommt, Faden steht danach am Ende. Ohne `senden` nur der Faden.
    private func weg2(senden: Bool) throws {
        try neuStarten("/chat")
        warte(1.5)
        guard senden else {
            bild("weg-02-chat-faden")
            try fadenAmEnde()
            return
        }
        let eingabe = feld(Name.eingabe)
        try tippe(eingabe, "Eingabefeld", sekunden: 15)
        try warteAufTastatur("Eingabefeld")
        eingabe.typeText("Rundgang: Antworte bitte nur mit einem kurzen Satz.")
        try tippe(element(Name.senden, typ: .button, in: web), "Knopf Senden")
        let stopp = element(Name.stopp, typ: .button, in: web)
        guard stopp.waitForExistence(timeout: 15) else { throw Abbruch(grund: "Stopp erscheint nicht nach dem Senden") }
        warte(0.6)
        bild("weg-02-chat-arbeitet")
        guard warteBis(150, { !stopp.exists }) else {
            bild("weg-02-chat-antwort")
            throw Abbruch(grund: "Antwort nach 150 s nicht fertig")
        }
        warte(1.5)
        bild("weg-02-chat-antwort")
        try fadenAmEnde()
    }

    /// Weg nur, wenn RUNDGANG_WEGE leer ist oder ihn nennt
    private func soll(_ nr: String) -> Bool { nurWege.isEmpty || nurWege.contains(nr) }

    // MARK: - Weg 02 ohne Modell: Faden mit fester Antwort (Auftrag 51)

    /// Was während einer festen Antwort zusätzlich geschieht
    private enum Dazu { case nichts, tastaturAuf, tastaturAufUndZu, hintergrund, hochrollen }

    /// Zeitpunkt des letzten Sendens (Gianninos Ablauf: die zweite Nachricht rund 20 s nach der ersten)
    private var letztesSenden: Date?

    /// Weg 02 ohne Modell (Auftrag 51): die Fälle der Abnahme, je eine Zeile. Zuerst Gianninos Ablauf vom 17.12.2026:
    /// Kaltstart in den bestehenden Faden, erste Nachricht mit Denkschritt (3 s), rund 20 s später die zweite über die
    /// echte Tastatur ohne Denkschritt, Antwort ab 1,5 s, fertig nach etwa 6 s, mehrere Absätze; die Tastatur geht beim
    /// Senden zu. Die Sonde antwortet fest (-RundgangAntwort); die Antwort eines echten Modells bleibt ungeprüft.
    private func fadenWege() {
        weg("02", "faden-giannino-1-denkschritt") {
            // Kaltstart: die App steht danach im zuletzt offenen Faden
            try self.starten()
            self.systemDialogeWeg()
            if self.pfad() == "/login" { throw Abbruch(grund: "nach dem Start abgemeldet") }
            if !self.pfad().hasPrefix("/chat") { try self.oeffne("/chat") }
            self.warte(2)
            try self.fadenFall("giannino-1-denkschritt", wort: "denken")
        }
        weg("02", "faden-giannino-2-lang") {
            if let vorher = self.letztesSenden { self.warte(max(0, 20 - Date().timeIntervalSince(vorher))) }
            try self.fadenFall("giannino-2-lang", wort: "lang")
        }
        weg("02", "faden-riesig") { try self.fadenFall("riesig", wort: "riesig") }
        weg("02", "faden-karte") { try self.fadenFall("karte", wort: "karte") }
        weg("02", "faden-tastatur-offen") { try self.fadenFall("tastatur-offen", wort: "lang", dazu: .tastaturAuf) }
        weg("02", "faden-tastatur-zu-waehrend") {
            try self.fadenFall("tastatur-zu-waehrend", wort: "langsam", dazu: .tastaturAufUndZu)
        }
        weg("02", "faden-hintergrund") { try self.fadenFall("hintergrund", wort: "langsam", dazu: .hintergrund) }
        // Gegenprobe, bleibt grün: wer während der Antwort selbst hochrollt, bleibt dort, und der Pfeil erscheint
        weg("02", "faden-hochrollen") { try self.fadenFall("hochrollen", wort: "langsam", dazu: .hochrollen) }
    }

    /// Gegenprobe zu den Faden-Fällen: 2,5 s nach dem Senden rollt der Finger den Faden um gut einen Drittel Bildschirm
    /// hoch. Grün, wenn der Faden bis zum Ende der Antwort dort bleibt (höchstens 80 px Unterschied) und der Pfeil «nach
    /// unten» am Ende steht. Der Überstand des Endes ist hier gewollt und zählt nicht.
    private func hochrollenPruefen(_ id: String, notizen: [String]) throws {
        warte(1.5)
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.32))
        start.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72)))
        warte(1)
        bild("weg-02-faden-\(id)-hochgerollt")
        let obenNach = zahl("ft"), abstandNach = zahl("fa") ?? 0
        guard warteBis(45, { self.zahl("al") == 0 }) else {
            bild("weg-02-faden-\(id)-ende")
            throw Abbruch(grund: "feste Antwort endete nicht in 45 s")
        }
        warte(2.8)
        bild("weg-02-faden-\(id)-ende")
        let obenEnde = zahl("ft"), abstandEnde = zahl("fa") ?? 0
        let pfeil = zahl("pf") == 1 || web.buttons[Name.zumEnde].exists
        var alle = notizen
        if let sp = zahl("sp"), sp > 0 { alle.append("scroll-Ereignisse des Fadens \(sp) Bilder später") }
        let messung = "nach dem Hochrollen \(abstandNach) px vom Ende, am Schluss \(abstandEnde) px, Lage \(obenNach.map { String($0) } ?? "?") → "
            + "\(obenEnde.map { String($0) } ?? "?"), Pfeil am Schluss \(pfeil ? "ja" : "nein"), längste Pause \(zahl("st") ?? 0) ms; "
            + alle.joined(separator: ", ")
        var fehler: [String] = []
        if abstandNach < 100 { fehler.append("der Finger rollte den Faden nicht hoch") }
        if let a = obenNach, let b = obenEnde, abs(a - b) > 80 { fehler.append("der Faden lief nach dem Hochrollen von selbst weiter") }
        if abstandEnde <= 12 { fehler.append("der Faden steht am Schluss wieder am Ende") }
        if !pfeil { fehler.append("Pfeil «nach unten» fehlt am Schluss") }
        if (zahl("nm") ?? 0) > 0 { fehler.append("Anfrage an einen Weg mit Modell oder bezahltem Dienst ging hinaus") }
        // Spur der Sonde (nur Zahlen): wann das Ende unter dem Feld lag, mit Sichtbarkeit, Tastatur, erstem Text und Ende
        let spur = (sonde()["sz"] as? String).map { $0.isEmpty ? "" : "; Spur " + $0 } ?? ""
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (" + messung + spur + ")") }
        throw Bestanden(grund: messung)
    }

    /// Eine Nachricht über die echte Tastatur senden; die Sonde antwortet fest (Fall `wort`). Gemessen (Sonde): während
    /// der Antwort und 2,5 s danach der schlimmste Überstand des Endes der neuesten Nachricht unter dem Eingabefeld, der
    /// mindestens 0,5 s hielt, und wie lange der Pfeil «nach unten» am Stück stand; am Ende Überstand und Pfeil.
    /// Ohne aktive Sonde wird nichts gesendet: sonst ginge die Nachricht an ein Modell.
    private func fadenFall(_ id: String, wort: String, dazu: Dazu = .nichts) throws {
        guard let vorher = zahl("an") else {
            bild("weg-02-faden-\(id)-ohne-sonde")
            throw Abbruch(grund: "feste Antwort der Sonde fehlt, nichts gesendet")
        }
        let ladungen = zahl("ld")
        let gespeichertVorher = zahl("gs") ?? 0
        let eingabe = feld(Name.eingabe)
        try tippe(eingabe, "Eingabefeld", sekunden: 15)
        try warteAufTastatur("Eingabefeld")
        warte(0.5)
        eingabe.typeText("Rundgang Fall \(wort): \(id)")
        warte(0.3)
        try tippe(element(Name.senden, typ: .button, in: web), "Knopf Senden")
        let gesendet = Date()
        letztesSenden = gesendet
        guard warteBis(6, { (self.zahl("an") ?? 0) > vorher }) else {
            bild("weg-02-faden-\(id)-ohne-antwort")
            throw Abbruch(grund: "feste Antwort der Sonde kam nicht")
        }
        var notizen: [String] = []
        warte(max(0, 1 - Date().timeIntervalSince(gesendet)))
        notizen.append(app.keyboards.firstMatch.exists ? "Tastatur nach dem Senden offen" : "Tastatur nach dem Senden zu")
        switch dazu {
        case .nichts:
            warte(max(0, 2.5 - Date().timeIntervalSince(gesendet)))
            bild("weg-02-faden-\(id)-laeuft")
        case .tastaturAuf, .tastaturAufUndZu:
            try tippe(feld(Name.eingabe), "Eingabefeld während der Antwort", sekunden: 5)
            if !app.keyboards.firstMatch.waitForExistence(timeout: 4) { notizen.append("Tastatur ging während der Antwort nicht auf") }
            warte(1.5)
            bild("weg-02-faden-\(id)-laeuft")
            if dazu == .tastaturAufUndZu {
                tastaturZuOhneRollen()
                warte(1)
                bild("weg-02-faden-\(id)-tastatur-zu")
                notizen.append(app.keyboards.firstMatch.exists ? "Tastatur liess sich während der Antwort nicht schliessen"
                                                               : "Tastatur während der Antwort geschlossen")
            }
        case .hintergrund:
            warte(1.5)
            bild("weg-02-faden-\(id)-laeuft")
            XCUIDevice.shared.press(.home)
            warte(4)
            app.activate()
            warte(1.5)
            bild("weg-02-faden-\(id)-zurueck")
        case .hochrollen:
            try hochrollenPruefen(id, notizen: notizen)
        }
        guard warteBis(45, { self.zahl("al") == 0 }) else {
            bild("weg-02-faden-\(id)-ende")
            throw Abbruch(grund: "feste Antwort endete nicht in 45 s")
        }
        // Die Knopfzeile unter der Antwort erscheint am Ende; die Sonde misst noch 2,5 s weiter
        warte(2.8)
        bild("weg-02-faden-\(id)-ende")
        if let ladungen, let jetzt = zahl("ld"), jetzt != ladungen { notizen.append("Seite lud während des Falls neu") }
        if let sp = zahl("sp"), sp > 0 { notizen.append("scroll-Ereignisse des Fadens \(sp) Bilder später") }
        // Die Sonde speichert die Antwort wie der Server und meldet antwort_gespeichert; scheitert das, speichert die App
        notizen.append((zahl("gs") ?? 0) > gespeichertVorher ? "Antwort wie vom Server gespeichert" : "Antwort von der App gespeichert")
        if let haptik = haptikNotiz() { notizen.append(haptik) }
        let mw = zahl("mw") ?? 0, mz = zahl("mz") ?? 0, pw = zahl("pw") ?? 0, nm = zahl("nm") ?? 0
        let ende = zahl("ue")
        let pfeilAmEnde = zahl("pf") == 1 || web.buttons[Name.zumEnde].exists
        var fehler: [String] = []
        if mz >= 500 { fehler.append("während der Antwort lag das Ende bis \(mw) px unter dem Eingabefeld (\(mz) ms am Stück)") }
        if pw >= 400 { fehler.append("Pfeil «nach unten» stand während der Antwort (\(pw) ms am Stück)") }
        if let ende {
            if ende > 12 { fehler.append("am Ende liegt das Ende der Antwort \(ende) px unter dem Eingabefeld") }
        } else {
            fehler.append("Ende der Antwort nicht messbar")
        }
        if pfeilAmEnde { fehler.append("Pfeil «nach unten» steht am Ende") }
        if nm > 0 { fehler.append("\(nm) Anfrage(n) an einen Weg mit Modell oder bezahltem Dienst gingen hinaus") }
        // Längste Pause ohne neues Bild bei sichtbarer Seite (XCTest liest die Bedienelemente): zählt nicht zum Überstand
        let pause = zahl("st") ?? 0
        let messung = "Ende \(ende.map { String($0) } ?? "?") px zum Feld, schlimmster Überstand \(mw) px über \(mz) ms "
            + "(gezeichnete Zeit), längste Pause \(pause) ms, Pfeil \(pw) ms; " + notizen.joined(separator: ", ")
        // Spur der Sonde (nur Zahlen): wann das Ende unter dem Feld lag, mit Pausen, Sichtbarkeit, Tastatur, Text und Ende
        let spur = (sonde()["sz"] as? String).map { $0.isEmpty ? "" : "; Spur " + $0 } ?? ""
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (" + messung + spur + ")") }
        throw Bestanden(grund: messung)
    }

    /// Schliesst die Tastatur, ohne den Faden zu rollen: ein Tipp oben in den Faden (ohne Ziehen), wie eine Person ihn
    /// macht, um die Tastatur loszuwerden. Ein Tipp auf das Eingabefeld selbst oder einen Knopf hätte eine Wirkung.
    private func tastaturZuOhneRollen() {
        let fenster = app.windows.firstMatch.frame
        guard !fenster.isEmpty else { return }
        app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: fenster.width * 0.5, dy: fenster.height * 0.22)).tap()
        _ = warteBis(2) { !self.app.keyboards.firstMatch.exists }
    }

    /// Eine Zahl der Sonde (nil, wenn sie fehlt oder null ist)
    private func zahl(_ schluessel: String) -> Int? { (sonde()[schluessel] as? NSNumber)?.intValue }

    /// 3: Runder Knopf der nativen Leiste mit seinem Blatt.
    private func weg3() throws {
        try neuStarten("/heute")
        try tippe(tabKnopf(Name.runderKnopf), "Runder Knopf")
        warte(2)
        systemDialogeWeg()
        bild("weg-03-runder-knopf")
        let karte = element("Sag es in einem Satz", beginnt: true, in: web).exists || knoepfe("Schreiben", in: web).firstMatch.exists
        if !textEingaben().contains(where: { $0.isHittable }) && !karte && !element("Dem Team sagen").exists {
            throw Hinweis(grund: "Blatt des runden Knopfs nicht sicher erkannt (Bild prüfen)")
        }
    }

    /// 12 (Version 0.9, Design 18.12.2026): Blatt des runden Knopfs. Tipp auf die Figur unten rechts (Apples Kreis neben
    /// der Leiste), Bild mit offenem Blatt; dann «Schreiben», Bild mit offener Tastatur, das Feld über der Tastatur.
    private func weg12RunderKnopf() throws {
        try neuStarten("/heute")
        try tippe(tabKnopf(Name.runderKnopf), "Runder Knopf", sekunden: 12)
        warte(2)
        systemDialogeWeg()
        bild("weg-12-runder-knopf-blatt")
        let schreiben = web.descendants(matching: .any).matching(NSPredicate(format: "label ENDSWITH %@", "Schreiben")).firstMatch
        if schreiben.waitForExistence(timeout: 6) {
            try tippe(schreiben, "Zeile «Schreiben»", sekunden: 2)
            warte(1.2)
        }
        if !app.keyboards.firstMatch.exists, let feld = textEingaben().first(where: { $0.isHittable }) {
            try tippe(feld, "Feld im Blatt")
        }
        try warteAufTastatur("Feld im Blatt des runden Knopfs")
        warte(1.2)
        bild("weg-12-runder-knopf-tastatur")
        guard let feld = textEingaben().filter({ $0.isHittable }).max(by: { $0.frame.maxY < $1.frame.maxY }) else {
            throw Abbruch(grund: "kein Feld im Blatt des runden Knopfs")
        }
        try ueberTastatur(feld, "Feld im Blatt des runden Knopfs")
        throw Bestanden(grund: "Feld unten bei \(Int(feld.frame.maxY)) pt, Tastatur ab \(Int(app.keyboards.firstMatch.frame.minY)) pt")
    }

    /// 12 (Version 0.9): Anrufleiste. Ein Sprachgespräch läuft über einen bezahlten Sprachdienst und ein Modell; darum
    /// spielt die Sonde es (-RundgangAnruf, kAnruf): stilles Mikrofon, kein Live-Weg, Vorlesen und Token beantwortet sie
    /// selbst. Geprüft am Bild: die Leiste steht oben unter den Knöpfen der Hülle und verdeckt nichts; dazu ihre Lage aus der
    /// Sonde und die Kante des Kopfs. Ungeprüft bleibt, wie die Leiste aussieht, während der Bot hört, denkt oder spricht.
    private func weg12AnrufLeiste() throws {
        app.launchArguments.append(Name.anrufArgument)
        defer { app.launchArguments.removeAll { $0 == Name.anrufArgument } }
        try neuStarten("/chat")
        warte(1.5)
        let start = element(Name.anrufStarten, typ: .button, in: web)
        guard start.waitForExistence(timeout: 15) else {
            bild("weg-12-anruf-leiste")
            throw Abbruch(grund: "Knopf «Sprachgespräch starten» fehlt")
        }
        try tippe(start, "Sprachgespräch starten")
        warte(1)
        systemDialogeWeg()
        let beenden = element(Name.anrufBeenden, beginnt: true, in: app)
        let steht = beenden.waitForExistence(timeout: 10)
        warte(2)
        bild("weg-12-anruf-leiste")
        let oben = zahl("lt") ?? -1, unten = zahl("lb") ?? -1, mikro = zahl("au") ?? -1, beantwortet = zahl("dv") ?? -1
        let kante = (sonde()["kk"] as? String) ?? "?"
        var fehler: [String] = []
        if !steht { fehler.append("Knopf «Gespräch beenden» erscheint nicht") }
        if oben < 0 { fehler.append("Leiste des Gesprächs nicht gefunden") }
        // 0×: the call did not take the microphone through getUserMedia (e.g. the browser's own recognition when
        // /api/voice/status has no stt); that is no fault of the bar, only a note (run 50324372658)
        if (zahl("nm") ?? 0) > 0 { fehler.append("Anfrage an einen Weg mit Modell oder bezahltem Dienst ging hinaus") }
        let messung = "Leiste \(oben) bis \(unten) pt, Kante des Kopfs \(kante), stilles Mikrofon \(mikro)× (0 = ohne getUserMedia), "
            + "Vorlesen und Token von der Sonde beantwortet \(beantwortet)×"
        if steht {
            try? tippe(beenden, "Gespräch beenden", sekunden: 2)
            warte(1.2)
            bild("weg-12-anruf-beendet")
        }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (" + messung + ")") }
        throw Bestanden(grund: messung)
    }

    /// 4: Plus-Blatt öffnen, erstes Feld antippen, Tastatur da, Feld über der Tastatur.
    private func weg4(_ blatt: Blatt) throws {
        try blattOeffnen(blatt)
        guard let erstes = textEingaben().first(where: { $0.isHittable }) else {
            bild("weg-04-\(blatt.id)-tastatur")
            throw Abbruch(grund: "kein Feld im Blatt")
        }
        try tippe(erstes, "erstes Feld")
        try warteAufTastatur("erstes Feld")
        warte(1)
        bild("weg-04-\(blatt.id)-tastatur")
        try ueberTastatur(erstes, "Feld")
    }

    /// 5: Blatt halb nach unten wischen (bleibt offen), dann ganz (geht zu).
    private func weg5(_ blatt: Blatt) throws {
        try blattOeffnen(blatt)
        guard let anker = blattKopf() else {
            bild("weg-05-\(blatt.id)-halb")
            throw Abbruch(grund: "Kopf des Blatts nicht gefunden")
        }
        let fenster = app.windows.firstMatch.frame
        let y = anker.frame.midY
        // halb = ein Fünftel der Höhe des Blatts (Unterkante: unterstes Feld oder Knopf darin)
        let unten = (textEingaben().map { $0.frame.maxY } + fussKnoepfe().map { $0.frame.maxY })
            .filter { $0 > y && $0 <= fenster.maxY }.max() ?? (y + 240)
        wische(von: y, bis: y + max(36, (unten - anker.frame.minY) * 0.2), schnell: false)
        warte(1.2)
        bild("weg-05-\(blatt.id)-halb")
        let nachHalb = blattKopf()
        wische(von: (nachHalb?.frame.midY ?? y), bis: fenster.height * 0.97, schnell: true)
        warte(1.5)
        bild("weg-05-\(blatt.id)-ganz")
        var fehler: [String] = []
        if nachHalb == nil { fehler.append("halb gewischt geht das Blatt schon zu") }
        if let k = blattKopf(), k.isHittable, k.frame.minY < fenster.height * 0.6 { fehler.append("ganz gewischt bleibt das Blatt offen") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ")) }
    }

    /// 6a/6b: Menü des Plus samt «Modell», ohne Tastatur und aus dem Schreiben heraus.
    /// «mit Tastatur» (Auftrag 50): Text tippen, Plus öffnen. Erwartet: Die Tastatur geht zu, der Text steht noch im
    /// Feld, und unter «Modell» sind Auto, Opus, Sonnet, Fable und Haiku ganz zu sehen. Bis Auftrag 50 auf dem Kandidaten
    /// steht, ist das ein bekannter Befund (Lauf 50095224700: Tastatur blieb offen, nur «Auto» zu sehen).
    /// Die Bildnamen bleiben «mit-tastatur», damit sie sich mit früheren Läufen vergleichen lassen.
    private func weg6Menue(mitTastatur: Bool) throws {
        try neuStarten("/chat")
        let teil = mitTastatur ? "mit-tastatur" : "ohne-tastatur"
        let eingabe = feld(Name.eingabe)
        if mitTastatur {
            try tippe(eingabe, "Eingabefeld", sekunden: 15)
            try warteAufTastatur("Eingabefeld")
            warte(0.6)
            eingabe.typeText(Testdaten.entwurf)
            warte(0.4)
        }
        defer { if mitTastatur { entwurfLoeschen() } }
        try tippe(element(Name.plus, beginnt: true, in: web), "Plus im Eingabefeld", sekunden: 15)
        var fehler: [String] = []
        if mitTastatur {
            // Die Tastatur schliesst mit einer Bewegung; bis 3 s warten, dann gilt sie als offen geblieben
            let zu = warteBis(3) { !self.app.keyboards.firstMatch.exists }
            warte(0.5)
            bild("weg-06-plus-menue-\(teil)")
            if !zu { fehler.append("Tastatur bleibt beim Plus offen (Auftrag 50)") }
            if !entwurfSteht() { fehler.append("getippter Text fehlt nach dem Plus") }
        } else {
            warte(0.8)
            bild("weg-06-plus-menue-\(teil)")
        }
        try tippe(element(Name.modell, beginnt: true, in: web, ausser: Name.plus), "Eintrag Modell")
        warte(0.8)
        bild("weg-06-modell-\(teil)")
        let verdeckt = verdeckteModelle()
        if !verdeckt.isEmpty {
            fehler.append("unter «Modell» nicht ganz zu sehen: \(verdeckt.joined(separator: ", "))\(mitTastatur ? " (Auftrag 50)" : "")")
        }
        if mitTastatur && !fehler.contains(where: { $0.hasPrefix("getippter Text") }) && !entwurfSteht() {
            fehler.append("getippter Text fehlt im Menü «Modell»")
        }
        let haken = gewaehlteModelle()
        if haken != 1 { fehler.append("Haken bei \(haken) Einträgen statt einem") }
        if (sonde()["b"] as? String) != "1" { fehler.append("html ohne data-baukasten") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ")) }
    }

    /// 6, «Modell» über Text (Zusatz Design 17.12.2026, vor «Neuer Chat», der den Faden danach ablegt): eine längere feste
    /// Antwort der Sonde (Fall «lang», mehrere Absätze, Knopfzeile darunter) steht am Ende direkt über dem Feld, dann Plus
    /// und «Modell». Der Titel «Modell» und «Wo die KI rechnet» liegen über dieser Antwort. Bestanden heisst: vom Text
    /// dahinter ist kein Wort lesbar. Das entscheidet das Auge am Bild aus der Hülle (die Unschärfe fehlt nur im WebKit des
    /// Servers), darum meldet der Test einen Hinweis statt grün. Gesendet wird nur an die Sonde, nie an ein Modell.
    private func weg6ModellUeberText() throws {
        try neuStarten("/chat")
        guard let vorher = zahl("an") else { throw Abbruch(grund: "feste Antwort der Sonde fehlt, nichts gesendet") }
        let eingabe = feld(Name.eingabe)
        try tippe(eingabe, "Eingabefeld", sekunden: 15)
        try warteAufTastatur("Eingabefeld")
        warte(0.5)
        eingabe.typeText("Rundgang Fall lang: modell-ueber-text")
        warte(0.3)
        try tippe(element(Name.senden, typ: .button, in: web), "Knopf Senden")
        guard warteBis(6, { (self.zahl("an") ?? 0) > vorher }) else { throw Abbruch(grund: "feste Antwort der Sonde kam nicht") }
        guard warteBis(45, { self.zahl("al") == 0 }) else { throw Abbruch(grund: "feste Antwort endete nicht in 45 s") }
        warte(2.5)
        if app.keyboards.firstMatch.exists {
            tastaturZuOhneRollen()
            warte(0.8)
        }
        // Steht der Faden nicht am Ende, dorthin: dann liegt die Antwort mit ihrer Knopfzeile direkt über dem Feld
        let ende = web.buttons[Name.zumEnde]
        if ende.exists && ende.isHittable {
            ende.tap()
            warte(1.2)
        }
        bild("weg-06-modell-ueber-text-vorher")
        try tippe(element(Name.plus, beginnt: true, in: web), "Plus im Eingabefeld", sekunden: 15)
        warte(0.8)
        try tippe(element(Name.modell, beginnt: true, in: web, ausser: Name.plus), "Eintrag Modell")
        warte(1.0)
        bild("weg-06-modell-ueber-text")
        if (zahl("nm") ?? 0) > 0 { throw Abbruch(grund: "Anfrage an einen Weg mit Modell oder bezahltem Dienst ging hinaus") }
        throw Hinweis(grund: "Bild weg-06-modell-ueber-text: hinter «Modell» und «Wo die KI rechnet» darf kein Wort der Antwort lesbar sein, Prüfung am Bild")
    }

    /// 6, «Neuer Chat» (Auftrag 55): der Stift im Kopf bei offener Tastatur. Danach ist die Tastatur zu und bleibt zu,
    /// der leere Chat steht. Ein Tipp ins Feld öffnet sie wieder: dann steht die Frage mit allen Vorschlägen ganz zwischen
    /// Kopf und Feld, die Figur ist klein (72) oder auf einem kleinen Gerät weg, das Datum weg. Gemessen von der Sonde
    /// (lz, lo, lu, lf, lx), ohne Text der Seite.
    private func weg6NeuerChat() throws {
        try neuStarten("/chat")
        try tippe(feld(Name.eingabe), "Eingabefeld", sekunden: 15)
        try warteAufTastatur("Eingabefeld")
        warte(0.6)
        let neu = knopf(Name.neuerChat)
        guard neu.waitForExistence(timeout: 10) else { throw Abbruch(grund: "«Neuer Chat» im Kopf fehlt") }
        let kopf = neu.frame.maxY
        neu.tap()
        var fehler: [String] = []
        let zu = warteBis(3) { !self.app.keyboards.firstMatch.exists }
        // Bleibt sie zu? Früher kam der Fokus nach dem Anlegen des leeren Fadens zurück ins Feld
        warte(1.5)
        bild("weg-06-neuer-chat")
        if !zu {
            fehler.append("Tastatur nach «Neuer Chat» offen")
        } else if app.keyboards.firstMatch.exists {
            fehler.append("Tastatur nach «Neuer Chat» wieder offen")
        }
        let leer = warteBis(10) { ((self.sonde()["lz"] as? Int) ?? 0) > 0 }
        if !leer { throw Abbruch(grund: (fehler + ["kein leerer Chat nach «Neuer Chat»"]).joined(separator: "; ")) }
        try tippe(feld(Name.eingabe), "Eingabefeld im leeren Chat", sekunden: 10)
        try warteAufTastatur("Eingabefeld im leeren Chat")
        warte(1.0)
        bild("weg-06-neuer-chat-tastatur")
        let s = sonde()
        let teile = (s["lz"] as? Int) ?? 0, unten = (s["lu"] as? Int) ?? 999, oben = (s["lo"] as? Int) ?? -999
        let figur = (s["lf"] as? Int) ?? -1, datum = (s["lx"] as? Int) ?? 1
        let masse = "Teile \(teile), oben \(oben) (Kopf bis \(Int(kopf))), unten \(unten) px zum Feld, Figur \(figur), Datum \(datum == 1 ? "da" : "weg")"
        if teile < 2 { fehler.append("Frage oder Vorschläge fehlen") }
        if unten > 0 { fehler.append("Vorschläge \(unten) px unter dem Feld") }
        if CGFloat(oben) < kopf - 2 { fehler.append("Frage unter dem Kopf") }
        if datum == 1 { fehler.append("Datum steht noch") }
        if figur != 72 && figur != 0 { fehler.append("Figur \(figur) statt 72") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(masse))") }
        throw Bestanden(grund: masse)
    }

    /// Steht der getippte Text aus Weg 06 noch im Eingabefeld? Verglichen wird nur mit dem eigenen, festen Text: zuerst
    /// der Wert des Felds, sonst ein Text der Seite mit genau diesem Inhalt (WebKit meldet ihn je nach Version so).
    private func entwurfSteht() -> Bool {
        let eingabe = feld(Name.eingabe)
        guard eingabe.exists else { return false }
        if let wert = eingabe.value as? String, wert.contains(Testdaten.entwurf) { return true }
        return web.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@", Testdaten.entwurf)).firstMatch.exists
    }

    /// Den getippten Text wieder löschen, ohne den Weg scheitern zu lassen: Tipp rechts ins Feld (die Schreibmarke
    /// steht dann hinter dem kurzen Text, ein offenes Menü geht zu), dann so viele Rückschritte wie Zeichen.
    /// Der nächste Weg startet die App ohnehin neu.
    private func entwurfLoeschen() {
        let eingabe = feld(Name.eingabe)
        for _ in 0..<2 where entwurfSteht() {
            let r = eingabe.frame
            guard !r.isNull, !r.isEmpty, r.maxX.isFinite, r.midY.isFinite else { return }
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: r.maxX - 10, dy: r.midY)).tap()
            guard app.keyboards.firstMatch.waitForExistence(timeout: 3) else { continue }
            warte(0.4)
            eingabe.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: Testdaten.entwurf.count + 2))
            warte(0.4)
        }
    }

    /// Welche Modelle im offenen Menü «Modell» nicht ganz zu sehen sind: nicht da, ausserhalb des Fensters, unter der
    /// Tastatur oder hinter dem Eingabefeld (Lauf 50095224700, offene Tastatur: nur «Auto», die übrigen hinter dem Feld).
    private func verdeckteModelle() -> [String] {
        let typen = [XCUIElement.ElementType.radioButton, .menuItem, .button, .cell].map { NSNumber(value: $0.rawValue) }
        let fenster = app.windows.firstMatch.frame
        var unten = fenster.maxY
        let tastatur = app.keyboards.firstMatch
        if tastatur.exists { unten = min(unten, tastatur.frame.minY) }
        let eingabe = feld(Name.eingabe)
        if eingabe.exists, !eingabe.frame.isEmpty { unten = min(unten, eingabe.frame.minY) }
        return Name.modelle.filter { name in
            let el = web.descendants(matching: .any)
                .matching(NSPredicate(format: "elementType IN %@ AND label BEGINSWITH %@", typen as NSArray, name))
                .firstMatch
            guard el.exists else { return true }
            let r = el.frame
            guard !r.isNull, !r.isEmpty, r.minY.isFinite, r.maxY.isFinite else { return true }
            return r.minY < fenster.minY || r.maxY > unten + 1
        }
    }

    /// 6c: «Foto wählen» und «Datei wählen» öffnen Verschiedenes (oder es gibt nur «Foto oder Datei»).
    private func weg6FotoDatei() throws {
        try neuStarten("/chat")
        try tippe(element(Name.plus, beginnt: true, in: web), "Plus im Eingabefeld", sekunden: 15)
        warte(0.8)
        // Hülle ab 99.0.5 mit nativer Auswahl (html[data-native-auswahl]): drei Einträge, je ein eigenes Fenster
        if (sonde()["na"] as? Int) == 1 { try weg6NativeAuswahl() }
        // Seit dev f0a78f275 (Befund I): unter iOS ohne native Auswahl der Hülle ein Eintrag «Foto oder Datei», der das
        // iOS-Menü öffnet; «Foto wählen» und «Datei wählen» gibt es dann nicht mehr (lib/mobile/foto-datei-auswahl.ts)
        let einer = element(Name.fotoOderDatei, beginnt: true, in: web)
        if einer.waitForExistence(timeout: 2) {
            let zusaetzlich = [Name.fotoWaehlen, Name.dateiWaehlen].filter { element($0, beginnt: true, in: web).exists }
            let nativ = (sonde()["na"] as? Int) == 1
            bild("weg-06-plus-menue-foto-oder-datei")
            try tippe(einer, "Foto oder Datei")
            warte(2.5)
            let art = auswahlArt()
            bild("weg-06-foto-oder-datei")
            auswahlAbbrechen()
            if !zusaetzlich.isEmpty {
                throw Abbruch(grund: "«Foto oder Datei» und dazu \(zusaetzlich.map { "«\($0)»" }.joined(separator: ", "))")
            }
            if nativ { throw Abbruch(grund: "«Foto oder Datei» bei aktiver nativer Auswahl der Hülle") }
            if art == "unbekannt" { throw Hinweis(grund: "ein Eintrag «Foto oder Datei», Auswahl nicht erkannt (Bild)") }
            throw Bestanden(grund: "ein Eintrag «Foto oder Datei» ohne native Auswahl, öffnet: \(art)")
        }
        try tippe(element(Name.fotoWaehlen, beginnt: true, in: web), "Foto wählen")
        warte(2.5)
        let artFoto = auswahlArt()
        bild("weg-06-foto-waehlen")
        auswahlAbbrechen()

        try neuStarten("/chat")
        try tippe(element(Name.plus, beginnt: true, in: web), "Plus im Eingabefeld", sekunden: 15)
        warte(0.8)
        try tippe(element(Name.dateiWaehlen, beginnt: true, in: web), "Datei wählen")
        warte(2.5)
        let artDatei = auswahlArt()
        bild("weg-06-datei-waehlen")
        auswahlAbbrechen()
        let satz = "Foto wählen: \(artFoto) · Datei wählen: \(artDatei)"
        if artFoto == artDatei { throw Abbruch(grund: "beide öffnen dasselbe (\(satz))") }
        if artFoto == "unbekannt" || artDatei == "unbekannt" { throw Hinweis(grund: satz) }
        throw Bestanden(grund: satz)
    }

    /// 6 mit nativer Auswahl der Hülle (99.0.5, PR 19): «Datei wählen», «Foto aufnehmen», «Foto wählen». «Foto wählen»
    /// öffnet die Fotomediathek, «Datei wählen» die Dateien-App; das erfundene Bild und die erfundene PDF aus rundgang.sh
    /// (testmedien) kommen als Anhang ins Eingabefeld. Gesendet wird nichts (kein Modell-Lauf), danach wieder entfernt.
    private func weg6NativeAuswahl() throws {
        warte(0.5)
        let fehlen = [Name.dateiWaehlen, Name.fotoAufnehmen, Name.fotoWaehlen]
            .filter { !element($0, beginnt: true, in: web).exists }
        bild("weg-06-plus-menue-drei-eintraege")
        if !fehlen.isEmpty {
            throw Abbruch(grund: "native Auswahl: es fehlt \(fehlen.map { "«\($0)»" }.joined(separator: ", "))")
        }
        if element(Name.fotoOderDatei, beginnt: true, in: web).exists {
            throw Abbruch(grund: "native Auswahl, trotzdem «Foto oder Datei»")
        }
        // Foto und Datei getrennt: scheitert eins, zeigt das andere trotzdem seinen Beleg
        var fehler: [String] = []
        do { try fotoAlsAnhang() } catch let e as Abbruch { festhalten("weg-06-foto-gescheitert"); fehler.append(e.grund) }
        do { try dateiAlsAnhang() } catch let e as Abbruch { festhalten("weg-06-datei-gescheitert"); fehler.append(e.grund) }
        let anzahl = anhaenge().count

        // Nichts senden: Anhänge wieder weg
        for _ in 0..<6 {
            guard let entfernen = anhaenge().first(where: { $0.isHittable }) else { break }
            entfernen.tap()
            warte(0.6)
        }
        if !fehler.isEmpty { throw Abbruch(grund: "native Auswahl, drei Einträge da; " + fehler.joined(separator: "; ")) }
        throw Bestanden(grund: "native Auswahl: drei Einträge, Foto aus der Fotomediathek und PDF aus Dateien als Anhang (\(anzahl))")
    }

    /// «Foto wählen» → Fotomediathek (PHPicker der Hülle) → das erfundene Bild aus testmedien als Anhang.
    private func fotoAlsAnhang() throws {
        if !element(Name.fotoWaehlen, beginnt: true, in: web).exists {
            try tippe(element(Name.plus, beginnt: true, in: web), "Plus im Eingabefeld", sekunden: 10)
            warte(0.8)
        }
        try tippe(element(Name.fotoWaehlen, beginnt: true, in: web), "Foto wählen")
        // Die Mediathek lädt beim ersten Öffnen lange («Laden …», Lauf 50011714057: nach 10 s noch kein Bild)
        warte(3)
        let foto = neuestesFoto(warten: 40)
        bild("weg-06-foto-waehlen-fotomediathek")
        guard let foto else {
            if diagnose { diagnoseAblegen("weg-06-fotomediathek") }
            auswahlAbbrechen()
            throw Abbruch(grund: "«Foto wählen»: kein Bild in der Fotomediathek gefunden")
        }
        let vorher = anhaenge().count
        guard mitteTippen(foto) else { auswahlAbbrechen(); throw Abbruch(grund: "Bild in der Fotomediathek verschwand vor dem Tippen") }
        warte(1)
        bild("weg-06-foto-gewaehlt")
        tippeFallsDa(["Hinzufügen", "Add", "Fertig", "Done"])
        guard warteBis(20, { self.anhaenge().count > vorher }) else {
            festhalten("weg-06-foto-ohne-anhang")
            auswahlAbbrechen()
            throw Abbruch(grund: "Foto kam nicht als Anhang an")
        }
        warte(1.5)
        bild("weg-06-foto-anhang")
    }

    /// «Datei wählen» → Dateien-App (Dokumentauswahl der Hülle) → die erfundene PDF aus testmedien als Anhang.
    private func dateiAlsAnhang() throws {
        try tippe(element(Name.plus, beginnt: true, in: web), "Plus im Eingabefeld", sekunden: 10)
        warte(0.8)
        try tippe(element(Name.dateiWaehlen, beginnt: true, in: web), "Datei wählen")
        warte(3)
        // Bild erst, wenn der Beleg in der Dateien-App steht: 3 s nach dem Tipp war sie in Lauf 16 und 17 noch nicht
        // offen, das Bild zeigte eine leere Fläche oder den Chat (der Film zeigte die Dateien-App, Lauf 50095224700)
        guard let datei = belegInDateien() else {
            bild("weg-06-datei-waehlen-ohne-beleg")
            if diagnose { diagnoseAblegen("weg-06-dateien") }
            auswahlAbbrechen()
            throw Abbruch(grund: "«Datei wählen»: «\(Name.beleg) (erfunden)» in Dateien nicht gefunden")
        }
        warte(0.8)
        bild("weg-06-datei-waehlen-dateien")
        datei.tap()
        warte(1)
        tippeFallsDa(["Öffnen", "Open"])
        guard warteBis(20, { self.anhaenge().contains { $0.label.contains(Name.beleg) } }) else {
            festhalten("weg-06-datei-ohne-anhang")
            auswahlAbbrechen()
            throw Abbruch(grund: "PDF kam nicht als Anhang an")
        }
        warte(1.5)
        bild("weg-06-datei-anhang")
    }

    /// Entfernen-Knöpfe der Anhänge im Eingabefeld («Anhang <Name> entfernen», ChatInput.tsx)
    private func anhaenge() -> [XCUIElement] {
        web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND label ENDSWITH %@", "Anhang ", " entfernen"))
            .allElementsBoundByIndex.filter { $0.exists }
    }

    /// Das zuletzt hinzugefügte Bild in der Fotomediathek (PHPicker): das erfundene aus testmedien. Unter iOS 26 sind die
    /// Zellen Bilder mit Kennung «PXGGridLayout-Info» und Label «Foto, December 17, 9:40 AM»; sie melden sich nicht als
    /// antippbar (Lauf 50021441969), deshalb zählt nur, dass sie da sind. Bilder aus diesem Jahr tragen keine Jahreszahl;
    /// sonst das erste im Raster (das neueste steht oben links).
    private func neuestesFoto(warten: TimeInterval) -> XCUIElement? {
        let anfaenge = ["foto", "photo", "bild"]
        var kandidaten: [XCUIElement] = []
        _ = warteBis(warten) {
            let zellen = self.app.images.matching(identifier: "PXGGridLayout-Info").allElementsBoundByIndex.filter { $0.exists }
            kandidaten = zellen.isEmpty
                ? self.app.images.allElementsBoundByIndex.filter { el in
                    el.exists && anfaenge.contains { el.label.lowercased().hasPrefix($0) } }
                : zellen
            return !kandidaten.isEmpty
        }
        let diesesJahr = kandidaten.filter { $0.label.range(of: "[0-9]{4}", options: .regularExpression) == nil }
        return diesesJahr.first ?? kandidaten.min {
            ($0.frame.minY, $0.frame.minX) < ($1.frame.minY, $1.frame.minX)
        }
    }

    /// Die erfundene PDF in der Dateien-App: erst so, sonst über «Durchsuchen» › «Auf meinem iPhone».
    private func belegInDateien() -> XCUIElement? {
        let beleg = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", Name.beleg)).firstMatch
        if beleg.waitForExistence(timeout: 4) { return beleg }
        // Auf langsamen Macs lädt die Auswahl erst nach vielen Sekunden: mehrmals nachsehen statt einmal
        for _ in 0..<3 {
            tippeFallsDa(["Durchsuchen", "Browse"])
            if beleg.waitForExistence(timeout: 5) { return beleg }
            tippeFallsDa(["Auf meinem iPhone", "On My iPhone"])
            if beleg.waitForExistence(timeout: 10) { return beleg }
        }
        return nil
    }

    /// Tippt den ersten vorhandenen Knopf mit einem dieser Labels. Knöpfe der Auswahlfenster (PHPicker) melden sich oft
    /// nicht als antippbar: dann über die Mitte ihres Rahmens, solange sie eingeschaltet sind.
    private func tippeFallsDa(_ labels: [String]) {
        for label in labels {
            let alle = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label))
                .allElementsBoundByIndex.filter { $0.exists }
            if let treffer = alle.first(where: { $0.isHittable }) { treffer.tap(); return }
            if let treffer = alle.first(where: { $0.isEnabled }), mitteTippen(treffer) { return }
        }
    }

    /// 7: Blatt «Mehr» unter der letzten Antwort.
    private func weg7() throws {
        try neuStarten("/chat")
        warte(1.5)
        let mehr = knoepfe(Name.mehr, in: web).allElementsBoundByIndex
            .filter { $0.exists && $0.frame.height > 0 }
            .max(by: { $0.frame.minY < $1.frame.minY })
        guard let knopf = mehr else { throw Abbruch(grund: "kein «Mehr» unter einer Antwort") }
        try tippe(knopf, "Mehr")
        warte(1.5)
        bild("weg-07-mehr-blatt")
    }

    /// 8: Anruf. Ein Sprachgespräch läuft über einen bezahlten Sprachdienst (ElevenLabs, lib/ai/voice-realtime.ts) und
    /// das Modell; seit der Regel vom 17.12.2026 startet der Rundgang es nie. Geprüft wird nur, dass der Knopf da ist.
    private func weg8() throws {
        try neuStarten("/chat")
        warte(1)
        let knopf = element(Name.anrufStarten, typ: .button, in: web)
        guard knopf.waitForExistence(timeout: 15) else { throw Abbruch(grund: "Knopf «Sprachgespräch starten» fehlt") }
        bild("weg-08-anruf-knopf")
        throw Hinweis(grund: "Anruf nicht gestartet (bezahlter Sprachdienst und Modell), Start und Ende ungeprüft")
    }

    /// 9: Einstellungen.
    private func weg9() throws {
        try neuStarten("/heute")
        // Erkennungszeichen des Blatts ist die Zeile «Darstellung»: der Titel «Einstellungen» heisst wie das
        // Profilbild und galt in Lauf 49951856997 auch ohne offenes Blatt als gefunden
        let zeile = web.descendants(matching: .any)
            .matching(NSPredicate(format: "label BEGINSWITH %@", Name.darstellung)).firstMatch
        for versuch in 1...2 {
            try tippe(knopf(Name.einstellungen), "Profilbild (Einstellungen)", sekunden: 15)
            if zeile.waitForExistence(timeout: 6) {
                if versuch == 2 { beobachtung("profilbild", "Blatt Einstellungen erst beim zweiten Tipp") }
                break
            }
            if versuch == 2 {
                bild("weg-09-einstellungen")
                throw Abbruch(grund: "Blatt Einstellungen öffnet nicht")
            }
        }
        warte(1.2)
        bild("weg-09-einstellungen")
    }

    /// 10: Unterstes Feld des Blatts antippen: Feld und Fussleiste stehen über der Tastatur.
    private func weg10(_ blatt: Blatt) throws {
        try blattOeffnen(blatt)
        try unterstesFeldPruefen(blatt)
    }

    /// 10: Projekt anlegen (erfunden), «Anweisungen festlegen»: Feld «Anweisungen» und «Abbrechen / Anweisungen
    /// speichern» über der Tastatur. Gespeichert wird nichts; das Projekt löscht Weg 11.
    private func weg10Anweisungen() throws {
        try projektOeffnenOderAnlegen()
        let knopf = web.buttons.matching(NSPredicate(format: "label == %@ OR label == %@",
                                                     "Anweisungen festlegen", "Anweisungen bearbeiten")).firstMatch
        guard knopf.waitForExistence(timeout: 12) else { throw Abbruch(grund: "Knopf «Anweisungen festlegen» nicht gefunden") }
        sichtbarMachen(knopf)
        try tippe(knopf, "Knopf Anweisungen festlegen")
        warte(1.5)
        try unterstesFeldPruefen(Blatt(id: "anweisungen", pfad: "", knopf: nil, feld: "Anweisungen",
                                       fuss: ["Abbrechen", "Anweisungen speichern"]))
    }

    /// 10: To-do anlegen (erfunden), antippen: Feld «Notiz» über der Tastatur. Das To-do löscht Weg 11.
    private func weg10TodoNotiz() throws {
        try neuStarten("/aufgaben")
        warte(1)
        if !todoZeile().waitForExistence(timeout: 4) {
            // Ein neues To-do ordnet die App im Hintergrund mit einem Modell ein (lib/todos/vorschlag-server.ts,
            // todo-einordnen): ohne erlaubte Modell-Läufe legt der Rundgang keins an
            guard modellErlaubt else {
                bild("weg-10-todo-notiz-kein-todo")
                throw Hinweis(grund: "kein erfundenes To-do da; Anlegen ruft ein Modell (Einordnen), Feld Notiz ungeprüft")
            }
            try tippe(element("Neues To-do", in: app), "Knopf Neues To-do", sekunden: 10)
            warte(1.2)
            let eingabe = feld("To-do")
            try tippe(eingabe, "Feld To-do")
            eingabe.typeText(Testdaten.todo + "\n")
            warte(2)
            let hinzu = knopf("Hinzufügen")
            if hinzu.exists && hinzu.isHittable && hinzu.isEnabled { hinzu.tap(); warte(2) }
        }
        let zeile = todoZeile()
        guard zeile.waitForExistence(timeout: 10) else { throw Abbruch(grund: "To-do erscheint nicht in der Liste") }
        try tippe(zeile, "To-do in der Liste")
        warte(1.5)
        try unterstesFeldPruefen(Blatt(id: "todo-notiz", pfad: "", knopf: nil, feld: "Notiz"))
    }

    /// 11: Erfundenes Projekt und To-do löschen, auch Reste früherer Läufe. Beides geht in den Papierkorb.
    private func aufraeumen() throws {
        var fehler: [String] = []
        do {
            try neuStarten("/aufgaben")
            warte(1)
            // Ohne erlaubte Modell-Läufe legt der Rundgang kein To-do an (Weg 10): zwei erfundene stehen dann vorher
            // auf Staging, eins je Thema. Hier geht nur eins weg, das zweite bleibt für den nächsten Durchgang.
            let einzeln = !modellErlaubt
            let vorher = todoZeilen().count
            for _ in 0..<(einzeln ? 1 : 4) {
                let zeile = todoZeile()
                guard zeile.waitForExistence(timeout: 4) else { break }
                try tippe(zeile, "To-do in der Liste")
                warte(1.5)
                let loeschen = knopf("To-do löschen")
                guard loeschen.waitForExistence(timeout: 8) else { throw Abbruch(grund: "«To-do löschen» nicht gefunden") }
                sichtbarMachen(loeschen)
                try tippe(loeschen, "Knopf To-do löschen")
                warte(2.5)
            }
            if einzeln {
                if vorher > 0 && todoZeilen().count >= vorher { festhalten("weg-11-todo-steht-noch"); fehler.append("To-do steht noch") }
            } else if todoZeile().exists { festhalten("weg-11-todo-steht-noch"); fehler.append("To-do steht noch") }
        } catch let e as Abbruch {
            // Bild im Moment des Fehlers: der Weg geht danach mit dem Projekt weiter, sein Schlussbild zeigt nur /projekte
            festhalten("weg-11-todo-gescheitert")
            fehler.append("To-do: \(e.grund)")
        }
        do {
            for _ in 0..<4 {
                try neuStarten("/projekte")
                warte(1)
                let zeile = projektZeile()
                guard zeile.waitForExistence(timeout: 4) else { break }
                try tippe(zeile, "Projekt in der Liste")
                guard warteBis(15, { self.pfad().hasPrefix("/projekte/") }) else { throw Abbruch(grund: "Projekt öffnet nicht") }
                warte(1.5)
                try tippe(knopf("Projekt-Aktionen"), "Knopf Projekt-Aktionen")
                warte(1.2)
                let loeschen = knopf("Projekt löschen")
                guard loeschen.waitForExistence(timeout: 8) else { throw Abbruch(grund: "«Projekt löschen» nicht gefunden") }
                sichtbarMachen(loeschen)
                try tippe(loeschen, "Knopf Projekt löschen")
                _ = warteAufPfad("/projekte", 10)
                warte(2.5)
            }
            try neuStarten("/projekte")
            if projektZeile().waitForExistence(timeout: 4) { festhalten("weg-11-projekt-steht-noch"); fehler.append("Projekt steht noch") }
        } catch let e as Abbruch {
            festhalten("weg-11-projekt-gescheitert")
            fehler.append("Projekt: \(e.grund)")
        }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ")) }
    }

    /// Öffnet das erfundene Projekt; gibt es keins, legt «Neues Projekt» es an (die App öffnet es danach selbst).
    private func projektOeffnenOderAnlegen() throws {
        try neuStarten("/projekte")
        warte(1)
        let vorhanden = projektZeile()
        if vorhanden.waitForExistence(timeout: 4) {
            try tippe(vorhanden, "Projekt in der Liste")
        } else {
            try tippe(element("Neues Projekt", in: app), "Knopf Neues Projekt", sekunden: 10)
            warte(1.2)
            let name = feld("Name")
            try tippe(name, "Feld Name")
            name.typeText(Testdaten.projekt + "\n")
            if !warteBis(4, { self.pfad().hasPrefix("/projekte/") }) {
                let anlegen = knopf("Anlegen")
                if anlegen.exists && anlegen.isEnabled { try tippe(anlegen, "Knopf Anlegen") }
            }
        }
        guard warteBis(15, { self.pfad().hasPrefix("/projekte/") }) else { throw Abbruch(grund: "Projekt öffnet nicht") }
        warte(1.5)
    }

    private func projektZeile() -> XCUIElement {
        web.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", Testdaten.projekt)).firstMatch
    }

    /// Die Zeile des erfundenen To-dos, nie sein Haken («… erledigt», ««…» erledigen»): der würde es abhaken
    private func todoZeile() -> XCUIElement { todoZeilen().firstMatch }

    private func todoZeilen() -> XCUIElementQuery {
        web.descendants(matching: .any)
            .matching(NSPredicate(format: "label BEGINSWITH %@ AND NOT (label CONTAINS %@)", Testdaten.todo, "erledig"))
    }

    /// Knöpfe nach Label. WebKit meldet Knöpfe mit aria-haspopup («Mehr», Profilbild, Zeilen, die ein Blatt
    /// öffnen) nicht als Button, sondern als Other (Diagnose Lauf 49916325468).
    private func knoepfe(_ label: String, in wurzel: XCUIElement) -> XCUIElementQuery {
        let typen = [XCUIElement.ElementType.button, .popUpButton, .menuButton, .other].map { NSNumber(value: $0.rawValue) }
        return wurzel.descendants(matching: .any)
            .matching(NSPredicate(format: "label == %@ AND elementType IN %@", label, typen as NSArray))
    }

    /// Knopf nach Label in der ganzen App (Seite und Leiste der Hülle), bevorzugt der antippbare.
    private func knopf(_ label: String) -> XCUIElement {
        let alle = knoepfe(label, in: app)
        return alle.allElementsBoundByIndex.first(where: { $0.exists && $0.isHittable }) ?? alle.firstMatch
    }

    /// Rollt den Inhalt, bis das Element zwischen Kopf und Tastatur (bzw. Unterkante) steht, `frei` Punkte über der
    /// Unterkante für eine Fussleiste. Wischt nur im freien Bereich, nie auf Tastatur oder Fussleiste.
    private func insBild(_ el: XCUIElement, frei: CGFloat) {
        let fenster = app.windows.firstMatch.frame
        for _ in 0..<6 {
            guard el.exists else { return }
            let tastatur = app.keyboards.firstMatch
            let unten = (tastatur.exists ? tastatur.frame.minY : fenster.maxY) - 20 - frei
            let oben = fenster.minY + fenster.height * 0.14
            let f = el.frame
            if f.minY >= oben && f.maxY <= unten && el.isHittable { return }
            guard unten - oben > 140 else { return }
            if f.maxY > unten {
                wische(von: unten - 30, bis: oben + 30, schnell: false)   // Inhalt nach oben
            } else {
                wische(von: oben + 30, bis: unten - 30, schnell: false)   // Inhalt nach unten
            }
            warte(0.6)
        }
    }

    /// Rollt, bis das Element antippbar ist (höchstens vier Mal).
    private func sichtbarMachen(_ el: XCUIElement) {
        let fenster = app.windows.firstMatch.frame
        var versuche = 0
        while el.exists && !(el.isHittable && el.frame.maxY < fenster.maxY - 20) && versuche < 4 {
            wische(von: fenster.height * 0.7, bis: fenster.height * 0.35, schnell: false)
            warte(0.6); versuche += 1
        }
    }

    /// Tippt das unterste Feld des offenen Blatts an und prüft Feld und Fussleiste über der Tastatur. Steht die Tastatur
    /// schon (Blatt fokussiert ein Feld beim Öffnen, z. B. «Neuer Termin»), geht sie zuerst über einen Tipp auf den
    /// Titel zu; dann rollt der Test das Feld ins Bild, wie eine Person es tun würde.
    private func unterstesFeldPruefen(_ blatt: Blatt) throws {
        let fenster = app.windows.firstMatch.frame
        var ziel: XCUIElement?
        if let name = blatt.feld {
            let finden = { self.textEingaben().first { $0.frame.height > 0 && ($0.label.hasPrefix(name) || ($0.placeholderValue ?? "").hasPrefix(name)) } }
            ziel = finden()
            let tastatur = app.keyboards.firstMatch
            if let z = ziel, tastatur.exists,
               !(z.isHittable && z.frame.maxY <= tastatur.frame.minY - 4 && z.frame.minY >= fenster.height * 0.1),
               let kopf = blattKopf() {
                // Tastatur steht schon, das Feld liegt darunter: Tipp auf den Titel des Blatts schliesst sie
                app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0))
                    .withOffset(CGVector(dx: fenster.midX, dy: kopf.frame.midY)).tap()
                warte(1)
                ziel = finden()
            }
            if let ziel { insBild(ziel, frei: blatt.fuss.isEmpty ? 0 : 90) }
        } else {
            // ohne festen Namen: ans Ende rollen, das unterste sichtbare Feld
            for _ in 0..<2 { wische(von: fenster.height * 0.7, bis: fenster.height * 0.35, schnell: false); warte(0.4) }
            ziel = textEingaben().filter { $0.exists && $0.frame.height > 0 && $0.frame.maxY <= fenster.maxY }
                .max(by: { $0.frame.minY < $1.frame.minY })
        }
        guard let unterstes = ziel else {
            bild("weg-10-\(blatt.id)-unterstes-feld")
            if let hinweis = blatt.fehltHinweis { throw Hinweis(grund: hinweis) }
            throw Abbruch(grund: blatt.feld == nil ? "kein Feld im Blatt" : "Feld «\(blatt.feld!)» nicht gefunden")
        }
        try tippe(unterstes, "unterstes Feld")
        try warteAufTastatur("unterstes Feld")
        warte(1.2)
        bild("weg-10-\(blatt.id)-unterstes-feld")
        try ueberTastatur(unterstes, "Feld")
        let tastatur = app.keyboards.firstMatch.frame
        for name in blatt.fuss {
            let knopf = web.buttons.matching(NSPredicate(format: "label == %@", name)).allElementsBoundByIndex
                .filter { $0.exists }.max(by: { $0.frame.minY < $1.frame.minY })
            guard let knopf else { throw Abbruch(grund: "Knopf «\(name)» der Fussleiste fehlt") }
            if knopf.frame.maxY > tastatur.minY + 1 {
                throw Abbruch(grund: "«\(name)» hinter der Tastatur (unten \(Int(knopf.frame.maxY)), Tastatur oben \(Int(tastatur.minY)))")
            }
        }
        let fuss = web.buttons.matching(NSPredicate(format: "label IN %@", Name.fussKnoepfe as NSArray))
            .allElementsBoundByIndex.filter { $0.exists && $0.frame.minY > unterstes.frame.minY - 4 }
        for knopf in fuss where knopf.frame.maxY > tastatur.minY + 1 {
            throw Abbruch(grund: "Fussleiste hinter der Tastatur (unten \(Int(knopf.frame.maxY)), Tastatur oben \(Int(tastatur.minY)))")
        }
    }

    // MARK: - Bausteine der Wege

    private struct Bestanden: Error { let grund: String }

    /// Führt einen Weg aus; Fehler werden zu einer Zeile, nie zum Abbruch des Laufs.
    private func weg(_ nr: String, _ name: String, ohneFilm: Bool = false, _ block: () throws -> Void) {
        let start = Date()
        probleme = []
        inWeg = true
        laufenderWeg = (nr, name, start)
        var status = "bestanden"
        var grund = ""
        do {
            if ohneFilm && !filmPause(true) {
                throw Hinweis(grund: "Film liess sich nicht anhalten, Weg ausgelassen (Blatt zeigt die Adresse des Kontos)")
            }
            try block()
        } catch let e as Bestanden {
            grund = e.grund
        } catch let e as Hinweis {
            status = "hinweis"; grund = e.grund
        } catch let e as Abbruch {
            status = "gescheitert"; grund = e.grund
        } catch {
            status = "gescheitert"; grund = "unerwarteter Fehler"
        }
        if status == "bestanden" && !probleme.isEmpty {
            status = "gescheitert"; grund = "Bedienung gescheitert (XCTest: \(Self.unterbrechungsArt(probleme)))"
        }
        inWeg = false
        laufenderWeg = nil
        if status != "bestanden" {
            bild("weg-\(nr)-\(name)-\(status)")
            // Mitten im Laden oder bleibt es so? Nur im Rundgang vor dem Release
            if !kennung.isEmpty && status == "gescheitert" {
                let vorher = zahl("ld") ?? -1
                warte(5)
                bild("weg-\(nr)-\(name)-nach-5s")
                grund += " [nach 5 s: Pfad \(pfad()), Ladungen \(vorher) und \(zahl("ld") ?? -1), Faden \(zahl("ft") ?? -1)]"
            }
            if diagnose { diagnoseAblegen("weg-\(nr)-\(name)") }
        }
        if ohneFilm {
            // Das Blatt mit der Adresse darf nicht im Film landen: App zu, dann läuft der Film weiter
            app.terminate()
            filmPause(false)
        }
        zeileSchreiben(nr, name, status, grund, seit: start)
    }

    private func zeileSchreiben(_ nr: String, _ name: String, _ status: String, _ grund: String, seit start: Date) {
        let sekunden = Int(Date().timeIntervalSince(start).rounded())
        let zeile: [String: String] = ["nr": nr, "weg": name, "thema": thema, "status": status, "grund": grund, "sekunden": "\(sekunden)"]
        if let daten = try? JSONSerialization.data(withJSONObject: zeile, options: [.sortedKeys]),
           let text = String(data: daten, encoding: .utf8) {
            anhaengen(text + "\n", an: ausgabe.appendingPathComponent("ergebnis-\(thema).jsonl"))
        }
        ausgeben("RUNDGANG|\(nr)|\(name)|\(thema)|\(status)|\(sekunden)|\(grund)")
    }

    /// Nach dem Test: stand noch ein Weg offen, hat XCTest den Test darin abgebrochen. Zeile «gescheitert» mit einer
    /// festen Art (nie dem Text von XCTest: der kann eingetippte Werte enthalten), Marke für rundgang.sh, Test als Fehler.
    nonisolated override func tearDown() {
        if Thread.isMainThread { MainActor.assumeIsolated { self.unterbrochenMelden() } }
        super.tearDown()
    }

    private func unterbrochenMelden() {
        guard inWeg, let offen = laufenderWeg else { return }
        inWeg = false
        laufenderWeg = nil
        let art = Self.unterbrechungsArt(probleme)
        if diagnose {
            let ordner = ausgabe.appendingPathComponent("diagnose")
            try? FileManager.default.createDirectory(at: ordner, withIntermediateDirectories: true)
            var text = "Unterbrochen in Weg \(offen.nr) \(offen.name)\nProbleme:\n" + probleme.joined(separator: "\n")
            for wert in geheim where !wert.isEmpty { text = text.replacingOccurrences(of: wert, with: "***") }
            try? text.write(to: ordner.appendingPathComponent("weg-\(offen.nr)-\(offen.name)-unterbrochen-\(thema).txt"),
                            atomically: true, encoding: .utf8)
        }
        zeileSchreiben(offen.nr, offen.name, "gescheitert", "Test unterbrochen (XCTest: \(art))", seit: offen.start)
        FileManager.default.createFile(atPath: ausgabe.appendingPathComponent(".unterbrochen-\(thema)").path, contents: Data())
        if zugangSichtbar { app?.terminate() }
        XCTFail("Rundgang in Weg \(offen.nr) \(offen.name) unterbrochen: \(art)")
    }

    private static func unterbrechungsArt(_ probleme: [String]) -> String {
        let alles = probleme.joined(separator: " ").lowercased()
        let arten: [(String, String)] = [("keyboard focus", "Tastatur ohne Fokus"), ("hittable", "nicht antippbar"),
                                         ("crash", "App abgestürzt"), ("not running", "App läuft nicht"),
                                         ("no matches", "Element fehlt"), ("multiple matching", "Element mehrdeutig"),
                                         ("snapshot", "Bildschirmabfrage gescheitert"), ("timed out", "Zeit abgelaufen"),
                                         ("exception", "Ausnahme")]
        if probleme.isEmpty { return "ohne Meldung" }
        return arten.first { alles.contains($0.0) }?.1 ?? "sonstige Meldung"
    }

    /// Bedienfehler von XCTest (z. B. Tippen ins Leere) gehören zum laufenden Weg und brechen ihn nicht ab.
    nonisolated override func record(_ issue: XCTIssue) {
        guard Thread.isMainThread else { super.record(issue); return }
        let erfasst: Bool = MainActor.assumeIsolated {
            // Rückfall-Tipp, dessen Ziel mit der Seite verschwinden darf: nur sammeln (rueckfallTipp)
            if self.geduldet != nil { self.geduldet?.append(issue.compactDescription); return true }
            guard self.inWeg else { return false }
            // Laufzeit-Warnungen des Systems (z. B. «UIScene lifecycle») sind keine Bedienfehler
            if issue.compactDescription.contains("UIScene") { return true }
            self.probleme.append(issue.compactDescription)
            return true
        }
        if !erfasst { super.record(issue) }
    }

    private var web: XCUIElement { app.webViews.firstMatch }

    /// Meldungen von XCTest während eines Rückfall-Tipps (nil = keiner läuft)
    private var geduldet: [String]?

    /// Tipp als Rückfall auf einen Knopf, der verschwinden darf, weil die Seite gerade weitergeht: «Anmelden» oder
    /// «Weiter», während die Weiterleitung schon läuft (Lauf 50306123710 hell: «No matches found» für den Knopf, die
    /// Anmeldung ging durch, der Weg zählte trotzdem rot). Meldungen von XCTest dabei werden eine Zeile «anmeldung»;
    /// ob die Anmeldung gelang, prüft weiter der Aufrufer (Seite verlässt /login).
    private func rueckfallTipp(_ el: XCUIElement, _ was: String) {
        geduldet = []
        try? tippe(el, was)
        let gesammelt = geduldet ?? []
        geduldet = nil
        if !gesammelt.isEmpty { beobachtung("anmeldung", "\(was) verschwand beim Rückfall-Tipp, die Seite ging weiter") }
    }

    /// Zeichen an rundgang.sh, den Film zu starten: erst nach der Anmeldung, denn beim Anmelden steht die Adresse
    /// des Kontos im Feld. Scheiterte die Anmeldung mit Daten im Formular, geht die App vorher zu.
    private func filmFreigeben() {
        if zugangSichtbar { app.terminate(); zugangSichtbar = false }
        let marke = ausgabe.appendingPathComponent(".film-los-\(thema)")
        if !FileManager.default.fileExists(atPath: marke.path) {
            FileManager.default.createFile(atPath: marke.path, contents: Data())
        }
    }

    /// Film anhalten (rundgang.sh beendet den laufenden Teil und legt .film-steht-<thema> hin) oder weiterlaufen
    /// lassen (neuer Teil). Läuft kein Film, wartet der Test nicht.
    @discardableResult
    private func filmPause(_ an: Bool) -> Bool {
        let pause = ausgabe.appendingPathComponent(".film-pause-\(thema)")
        guard an else { try? FileManager.default.removeItem(at: pause); return true }
        FileManager.default.createFile(atPath: pause.path, contents: Data())
        guard FileManager.default.fileExists(atPath: ausgabe.appendingPathComponent(".film-los-\(thema)").path) else { return true }
        let steht = ausgabe.appendingPathComponent(".film-steht-\(thema)")
        // rundgang.sh schreibt den laufenden Teil erst fertig (bis 30 s), dann steht der Film
        return warteBis(45, { FileManager.default.fileExists(atPath: steht.path) })
    }

    /// Echte Seite geladen: nicht about:blank (Pfad «blank», Höhe 0). In Lauf 49972093454 blieb die App nach dem
    /// Start fast vier Minuten auf dem Startbild mit leerer WebView; der Test hielt «blank» für einen Pfad.
    private func seiteGeladen() -> Bool {
        let s = sonde()
        let p = s["p"] as? String ?? ""
        return s["rs"] as? String == "complete" && p.hasPrefix("/") && (s["ih"] as? Int ?? 0) > 0
    }

    /// App neu starten, bis eine Seite steht: 45 s, dann 60 s, dann 120 s. Dauert es länger als 30 s, steht es als
    /// Beobachtung in der Zusammenfassung.
    private func starten() throws {
        let beginn = Date()
        var geladen = false
        for frist in [45.0, 60.0, 120.0] where !geladen {
            app.terminate()
            let uhr = DateFormatter()
            uhr.locale = Locale(identifier: "en_US_POSIX")
            uhr.timeZone = TimeZone(identifier: "UTC")
            uhr.dateFormat = "dd.MM. HH:mm:ss"
            let anfang: String = uhr.string(from: Date())
            app.launch()
            geladen = warteBis(frist, { self.seiteGeladen() })
            if !geladen && !kennung.isEmpty { startBericht("start-leer", anfang, false, frist) }
        }
        let sekunden = Int(Date().timeIntervalSince(beginn).rounded())
        if sekunden > 30 {
            beobachtung("start", geladen ? "Seite stand erst nach \(sekunden) s" : "Seite stand nach \(sekunden) s nicht")
        }
        guard geladen else { throw Abbruch(grund: "Seite lädt nach dem Start nicht (leer)") }
    }

    /// Frisch starten (Sitzung bleibt), optional einen Pfad in der Seite öffnen.
    private func neuStarten(_ ziel: String? = nil) throws {
        try starten()
        systemDialogeWeg()
        if pfad() == "/login" { throw Abbruch(grund: "nach dem Start abgemeldet") }
        warte(1)
        if let ziel { try oeffne(ziel) }
        warteAufZeichnen("start")
    }

    /// Öffnet einen Pfad über den Link der Hülle (spacemedia://oeffne), wie ein Tipp auf eine Mitteilung.
    private func oeffne(_ ziel: String) throws {
        guard let url = URL(string: "spacemedia://oeffne?pfad=\(ziel)") else { throw Abbruch(grund: "Link ungültig") }
        let ohneAbfrage = ziel.components(separatedBy: "?")[0]
        app.open(url)
        if !warteAufPfad(ohneAbfrage, 8) {
            // Die Seite war beim ersten Link noch nicht bereit: noch einmal
            app.open(url)
            if !warteAufPfad(ohneAbfrage, 12) {
                // Im offenen Faden des SPACE Bot kommt der Link nicht an (Befund, Auftrag 44): nicht umgehen, der Weg scheitert
                if fadenBelegen(ohneAbfrage) {
                    throw Abbruch(grund: "Seite \(ohneAbfrage) öffnet nicht: Link kam im offenen Faden nicht an (Auftrag 44)")
                }
                // Ohne Faden war die Seite beim Link noch nicht bereit: neu starten, derselbe Link
                try starten()
                warte(3)
                app.open(url)
                guard warteAufPfad(ohneAbfrage, 15) else { throw Abbruch(grund: "Seite \(ohneAbfrage) öffnet nicht") }
            }
        }
        warte(1.2)
    }

    /// Nach einem Neustart steht die App im Faden des SPACE Bot (native Kopfleiste «Zurück zu Chat»), und ein Link kommt
    /// dort nicht an, obwohl window.__nativeOeffne da ist: kein neues Laden, der Pfad bleibt /chat (Lauf 7 bis 11). Auch
    /// «Zurück» bleibt dort oft ohne Wirkung. Auftrag 44 behebt das in der App; der Rundgang umgeht es nicht (Chief,
    /// 17.12.2026): kein zweiter Weg über «Zurück», Leiste oder Bereiche. Er hält nur den Hergang fest (Bild, ein Tipp auf
    /// «Zurück», Ladeart und Pfade aus der Sonde) und meldet, ob die App im Faden stand.
    private func fadenBelegen(_ ziel: String) -> Bool {
        let zurueck = app.buttons[Name.zurueckZuChat]
        guard zurueck.exists, zurueck.isHittable else { return false }
        let vorher = sonde()
        let empfaenger = (vorher["no"] as? Int).map { $0 == 1 ? "da" : "fehlt" } ?? "?"
        let name = ziel.replacingOccurrences(of: "/", with: "-")
        bild("link-im-faden\(name)")
        zurueck.tap()
        let wirkt = warteBis(5, { !(zurueck.exists && zurueck.isHittable) })
        warte(1)
        bild("link-im-faden-zurueck\(name)")
        let nachher = sonde()
        let laden = nachher["nt"] as? String ?? "?"
        let pfade = nachher["ph"] as? String ?? "?"
        let hergang = wirkt ? "«Zurück» wirkte" : "«Zurück» ohne Wirkung"
        beobachtung("link-im-faden", "\(ziel) kam im Faden nicht an (Empfänger \(empfaenger), Laden \(laden), Pfade \(pfade)), \(hergang)")
        return true
    }

    /// Link für Ziele, die als Blatt über der Seite aufgehen (Einstellungen): kein Warten auf den Pfad.
    private func oeffneOhnePfad(_ ziel: String) throws {
        guard let url = URL(string: "spacemedia://oeffne?pfad=\(ziel)") else { throw Abbruch(grund: "Link ungültig") }
        app.open(url)
        warte(2.5)
        _ = warteBis(20) { self.sonde()["rs"] as? String == "complete" }
        warte(1)
    }

    private func blattOeffnen(_ blatt: Blatt) throws {
        // Nur für dieses Blatt: Startargument für die Nachstellung des Kalenders; der nächste Weg startet ohne
        if blatt.kalender { app.launchArguments.append(Name.kalenderArgument) }
        defer { app.launchArguments.removeAll { $0 == Name.kalenderArgument } }
        try neuStarten(blatt.pfad)
        if blatt.kalender && !warteBis(5, { (self.sonde()["kn"] as? Int) == 1 }) {
            throw Abbruch(grund: "Nachstellung des Kalenders ist nicht aktiv")
        }
        warte(1)
        guard let name = blatt.knopf else { warte(1); return }
        let knopf = blatt.tab ? tabKnopf(name) : element(name, in: app)
        if !knopf.waitForExistence(timeout: 12), blatt.id == "neuer-termin", element("Kalender nicht verbunden").exists {
            throw Abbruch(grund: "Kalender trotz Nachstellung «nicht verbunden»")
        }
        try tippe(knopf, "Knopf \(name)", sekunden: 3)
        warte(1.5)
        if let ende = blatt.weiterEndet {
            let zeile = web.descendants(matching: .any).matching(NSPredicate(format: "label ENDSWITH %@", ende)).firstMatch
            if !zeile.waitForExistence(timeout: 10), let hinweis = blatt.fehltHinweis { throw Hinweis(grund: hinweis) }
            try tippe(zeile, "Zeile «\(ende.trimmingCharacters(in: CharacterSet(charactersIn: ": ")))»", sekunden: 2)
            warte(1.5)
        }
    }

    private func fussKnoepfe() -> [XCUIElement] {
        web.buttons.matching(NSPredicate(format: "label IN %@", Name.fussKnoepfe as NSArray))
            .allElementsBoundByIndex.filter { $0.exists }
    }

    /// Einstellungen › Abmelden › «Abmelden?» bestätigen.
    private func abmelden() throws {
        try oeffneOhnePfad("/settings")
        let zeile = web.buttons.matching(NSPredicate(format: "label == %@", Name.abmelden)).firstMatch
        if !zeile.waitForExistence(timeout: 10) {
            // Rückfall: das Konto-Blatt über das Profilbild
            try? tippe(knopf(Name.einstellungen), "Profilbild", sekunden: 10)
            warte(1.5)
        }
        guard zeile.waitForExistence(timeout: 10) else { throw Abbruch(grund: "Abmelden: Blatt Einstellungen öffnet nicht") }
        let fenster = app.windows.firstMatch.frame
        var versuche = 0
        while !(zeile.isHittable && zeile.frame.maxY < fenster.maxY - 20) && versuche < 5 {
            wische(von: fenster.height * 0.75, bis: fenster.height * 0.3, schnell: false)
            warte(0.6); versuche += 1
        }
        try tippe(zeile, "Zeile Abmelden")
        warte(1.2)
        // Im Frage-Blatt «Abmelden?» steht der Knopf noch einmal; der unterste ist der zum Bestätigen
        let knoepfe = web.buttons.matching(NSPredicate(format: "label == %@", Name.abmelden)).allElementsBoundByIndex
            .filter { $0.exists && $0.isHittable }
        guard let bestaetigen = knoepfe.max(by: { $0.frame.minY < $1.frame.minY }) else {
            throw Abbruch(grund: "Abmelden: Bestätigung fehlt")
        }
        bestaetigen.tap()
        guard warteAufPfad("/login", 20) else { throw Abbruch(grund: "Abmelden führt nicht zur Anmeldeseite") }
    }

    /// Kopf des offenen Blatts: der oberste Schliessen-Knopf in der Seite.
    private func blattKopf() -> XCUIElement? {
        let knoepfe = web.buttons.matching(NSPredicate(format: "label IN %@", Name.schliessen as NSArray))
            .allElementsBoundByIndex.filter { $0.exists && $0.isHittable }
        return knoepfe.min(by: { $0.frame.minY < $1.frame.minY })
    }

    private func wische(von y1: CGFloat, bis y2: CGFloat, schnell: Bool) {
        let fenster = app.windows.firstMatch.frame
        let null = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0))
        let start = null.withOffset(CGVector(dx: fenster.midX, dy: y1))
        let ende = null.withOffset(CGVector(dx: fenster.midX, dy: min(y2, fenster.maxY - 2)))
        start.press(forDuration: 0.08, thenDragTo: ende, withVelocity: schnell ? .fast : .slow,
                    thenHoldForDuration: schnell ? 0 : 0.35)
    }

    private func tabKnopf(_ label: String) -> XCUIElement {
        let inLeiste = app.tabBars.buttons[label]
        if inLeiste.exists { return inLeiste }
        return app.buttons[label]
    }

    private func element(_ label: String, typ: XCUIElement.ElementType = .any, beginnt: Bool = false,
                         in wurzel: XCUIElement, ausser: String? = nil) -> XCUIElement {
        var format = beginnt ? "label BEGINSWITH %@" : "label == %@"
        var argumente: [Any] = [label]
        if let ausser {
            format += " AND NOT (label BEGINSWITH %@)"
            argumente.append(ausser)
        }
        return wurzel.descendants(matching: typ).matching(NSPredicate(format: format, argumentArray: argumente)).firstMatch
    }

    private func element(_ label: String) -> XCUIElement { element(label, in: app) }

    /// Textfeld nach Label oder Platzhalter, in der Seite.
    private func feld(_ name: String) -> XCUIElement {
        let typen = [XCUIElement.ElementType.textField, .secureTextField, .textView, .searchField].map { NSNumber(value: $0.rawValue) }
        return web.descendants(matching: .any)
            .matching(NSPredicate(format: "elementType IN %@ AND (label BEGINSWITH %@ OR placeholderValue BEGINSWITH %@)", typen as NSArray, name, name))
            .firstMatch
    }

    private func textEingaben() -> [XCUIElement] {
        let typen = [XCUIElement.ElementType.textField, .secureTextField, .textView, .searchField].map { NSNumber(value: $0.rawValue) }
        return web.descendants(matching: .any).matching(NSPredicate(format: "elementType IN %@", typen as NSArray))
            .allElementsBoundByIndex.filter { $0.exists }
            .sorted(by: { $0.frame.minY < $1.frame.minY })
    }

    /// Ein Eingabefeld, das halb unter der Uhr oder der Tastatur liegt, vor dem Tipp ins Bild rollen; steht als Zeile in der Übersicht
    private func feldGanzInsBild(_ el: XCUIElement, _ was: String) {
        let arten: [XCUIElement.ElementType] = [.textField, .secureTextField, .textView, .searchField]
        guard el.exists, arten.contains(el.elementType) else { return }
        let fenster: CGRect = app.windows.firstMatch.frame
        let oben: CGFloat = fenster.height > fenster.width ? 54 : 0
        let ganz = { () -> Bool in
            guard el.exists else { return true }
            let f: CGRect = el.frame
            guard !f.isEmpty, f.minY.isFinite, f.maxY.isFinite else { return true }
            let tastatur = self.app.keyboards.firstMatch
            let unten: CGFloat = tastatur.exists ? tastatur.frame.minY : fenster.maxY
            // Höher als der freie Platz: ganz sichtbar geht nicht
            return f.height > unten - oben || (f.minY >= oben - 1 && f.maxY <= unten + 1)
        }
        guard !ganz() else { return }
        let vorher = Int(el.frame.minY.rounded())
        insBild(el, frei: 0)
        beobachtung("feld-im-bild", "\(was) lag bei \(vorher) pt nicht ganz im Bild, \(ganz() ? "nach dem Rollen ganz sichtbar" : "auch nach dem Rollen nicht ganz sichtbar")")
    }

    private func tippe(_ el: XCUIElement, _ was: String, sekunden: TimeInterval = 10) throws {
        guard el.waitForExistence(timeout: sekunden) else { throw Abbruch(grund: "\(was) nicht gefunden") }
        feldGanzInsBild(el, was)
        let tastatur = app.keyboards.firstMatch
        if tastatur.exists, tastatur.frame.contains(CGPoint(x: el.frame.midX, y: el.frame.midY)) {
            throw Abbruch(grund: "\(was) liegt unter der Tastatur")
        }
        if el.isHittable {
            el.tap()
        } else if !mitteTippen(el) {
            throw Abbruch(grund: "\(was) verschwand vor dem Tippen")
        }
    }

    /// Tippt die Mitte eines Elements über die Lage im App-Fenster. Verschwindet das Element zwischen Suche und Tipp
    /// (Knopf «Anmelden» beim Weiterleiten, Lauf 50031530042), warf `el.coordinate(…).tap()` eine Ausnahme mit einem
    /// Punkt im Unendlichen, die den ganzen Test beendete (Lauf 8, 12, 14 hell). Hier: false statt Ausnahme.
    @discardableResult
    private func mitteTippen(_ el: XCUIElement) -> Bool {
        guard el.exists else { return false }
        let rahmen = el.frame
        guard !rahmen.isNull, !rahmen.isEmpty, rahmen.midX.isFinite, rahmen.midY.isFinite else { return false }
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: rahmen.midX, dy: rahmen.midY)).tap()
        return true
    }

    private func warteAufTastatur(_ was: String) throws {
        guard app.keyboards.firstMatch.waitForExistence(timeout: 8) else {
            throw Abbruch(grund: "keine Tastatur bei \(was)")
        }
    }

    private func ueberTastatur(_ el: XCUIElement, _ was: String) throws {
        let tastatur = app.keyboards.firstMatch
        guard tastatur.exists else { throw Abbruch(grund: "Tastatur ging wieder zu") }
        let unten = el.frame.maxY
        let oben = tastatur.frame.minY
        if unten > oben + 1 {
            throw Abbruch(grund: "\(was) hinter der Tastatur (unten \(Int(unten)), Tastatur oben \(Int(oben)))")
        }
    }

    private func fadenAmEnde() throws {
        guard warteBis(6, { (self.sonde()["e"] as? Int).map { $0 >= 0 && $0 <= 80 } ?? false }) else {
            let rest = sonde()["e"] as? Int ?? -1
            throw Abbruch(grund: rest < 0 ? "Faden nicht gefunden" : "Faden steht nicht am Ende (\(rest) px darunter)")
        }
    }

    /// Wie viele Modelle im offenen Menü einen Haken tragen.
    private func gewaehlteModelle() -> Int {
        let format = Name.modelle.map { _ in "label BEGINSWITH %@" }.joined(separator: " OR ")
        let typen = [XCUIElement.ElementType.radioButton, .menuItem, .button, .cell].map { NSNumber(value: $0.rawValue) }
        let alle = web.descendants(matching: .any)
            .matching(NSPredicate(format: "elementType IN %@ AND (\(format))", argumentArray: ([typen] as [Any]) + Name.modelle.map { $0 as Any }))
            .allElementsBoundByIndex.filter { $0.exists }
        return alle.filter { el in
            if el.isSelected { return true }
            if let s = el.value as? String { return s == "1" || s.lowercased() == "true" }
            if let n = el.value as? NSNumber { return n.intValue == 1 }
            return false
        }.count
    }

    /// Was nach «Foto wählen» / «Datei wählen» offen ist: feste Wörter, nie Text der App.
    private func auswahlArt() -> String {
        func da(_ labels: [String]) -> Bool {
            labels.contains { app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", $0)).firstMatch.exists }
        }
        if da(["Fotomediathek", "Photo Library"]) && da(["Datei auswählen", "Choose File", "Choose Files", "Dateien auswählen"]) {
            return "Auswahlmenü (Fotos und Dateien)"
        }
        if da(["Fotomediathek", "Photo Library"]) { return "Auswahlmenü (Fotos)" }
        if da(["Durchsuchen", "Browse", "Zuletzt", "Recents", "Zuletzt verwendet"]) { return "Dateien" }
        if da(["Fotos", "Photos", "Alben", "Albums", "Sammlungen", "Collections"]) { return "Fotomediathek" }
        return "unbekannt"
    }

    private func auswahlAbbrechen() {
        for label in ["Abbrechen", "Cancel", "Schliessen", "Schließen", "Close"] {
            let knopf = app.buttons[label]
            if knopf.exists && knopf.isHittable { knopf.tap(); warte(1); return }
        }
        app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.06)).tap()
        warte(1)
    }

    /// Darstellung der Seite auf «Automatisch», falls sie nicht der des Simulators folgt.
    /// Darstellung «Automatisch» im Konto-Blatt (Profilbild › Darstellung), damit die Seite dem System folgt.
    /// Der Link /settings?tab=darstellung öffnete auf dem Handy kein Blatt (Lauf 49916325468).
    private func themaSicherstellen() {
        let erwartet = thema == "hell" ? "liquid-glass" : "dark"
        if (sonde()["t"] as? String) == erwartet { return }
        var ok = false
        for _ in 0..<2 where !ok {
        do {
            try neuStarten("/heute")
            try tippe(knopf(Name.einstellungen), "Profilbild", sekunden: 15)
            warte(1.5)
            let zeile = web.descendants(matching: .any)
                .matching(NSPredicate(format: "label BEGINSWITH %@", Name.darstellung)).firstMatch
            if zeile.waitForExistence(timeout: 8) {
                sichtbarMachen(zeile)
                try tippe(zeile, "Zeile Darstellung")
                warte(1.5)
            }
            // Die Wahl im Segment «Modus» heisst am Handy «Auto» (m2/konto/DarstellungWahl.tsx); die Zeile
            // «Automatisch» in der Liste führt zu den Aufträgen und zählt nicht
            let auto = (web.radioButtons.matching(NSPredicate(format: "label IN %@", Name.autoWahl as NSArray))
                .allElementsBoundByIndex + web.descendants(matching: .any)
                .matching(NSPredicate(format: "label == %@", Name.autoWahl[0])).allElementsBoundByIndex)
                .first { $0.exists && $0.isHittable }
            if let auto {
                auto.tap()
                ok = warteBis(8) { (self.sonde()["t"] as? String) == erwartet }
            }
            if !ok { bild("darstellung-nicht-angepasst") }
        } catch {}
        }
        beobachtung("darstellung", ok ? "angepasst" : "nicht angepasst")
    }

    private func systemDialogeWeg() {
        // Nur lesen (Auftrag 73): Mitteilungen und Ähnliches verneinen, damit nichts für das Konto eingerichtet wird
        let knoepfe = nurLesen
            ? ["Nicht erlauben", "Don’t Allow", "Don't Allow", "Nicht jetzt", "Not Now", "Jetzt nicht", "OK"]
            : ["Erlauben", "Allow", "OK", "Beim Verwenden der App erlauben", "Allow While Using App",
               "Nicht jetzt", "Not Now", "Jetzt nicht"]
        for quelle in [springboard!, app!] {
            let dialog = quelle.alerts.firstMatch
            guard dialog.exists else { continue }
            for label in knoepfe {
                let knopf = dialog.buttons[label]
                if knopf.exists { knopf.tap(); warte(0.8); break }
            }
        }
    }

    // MARK: - Sonde, Warten, Ausgabe

    /// Feste Merkmale der Seite aus RundgangSonde.m: b (data-baukasten), t (Theme), k (Tastatur offen),
    /// p (Pfad), rs (readyState), e (Abstand des Fadens zum Ende in px, -1 ohne Faden).
    private func sonde() -> [String: Any] {
        let el = app.descendants(matching: .other).matching(identifier: "rundgang.sonde").firstMatch
        guard el.exists, let wert = el.value as? String, let daten = wert.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: daten) as? [String: Any] else { return [:] }
        return json
    }

    private func pfad() -> String { sonde()["p"] as? String ?? "" }

    /// KI-Option des Testkontos aus der Sonde (kKi in RundgangSonde.m): «abo», «kein-abo», «fehlt» (Abfrage
    /// scheiterte zehnmal) oder «unbekannt» (nach 30 s keine Antwort). Nur diese festen Wörter, nie die Antwort der App.
    private func kiOption() -> String {
        var wert = ""
        _ = warteBis(30) {
            wert = self.sonde()["ki"] as? String ?? ""
            return ["abo", "kein-abo", "fehlt"].contains(wert)
        }
        return ["abo", "kein-abo", "fehlt"].contains(wert) ? wert : "unbekannt"
    }

    /// Haptik während der neuesten festen Antwort (Sonde, Auftrag 53 B), als Teil der Messung: Ticken mit Abständen,
    /// dazu die Zahl der übrigen Aufrufe seit dem Laden. Leer, wenn die Sonde die Haptik nicht sieht.
    private func haptikNotiz() -> String? {
        let s = sonde()
        guard let ha = s["ha"] as? Int, let hp = s["hp"] as? Int else { return nil }
        let hg = s["hg"] as? Int ?? -1, hm = s["hm"] as? Int ?? -1, hd = s["hd"] as? Int ?? 0
        let ticken = hp == 1
            ? (ha > 1 ? "Ticken \(ha) (Abstand ab \(hg) ms, Mitte \(hm) ms, über \(hd) ms)" : "Ticken \(ha)")
            : "Hülle ohne playPattern (Ticken still)"
        let sonst = "seit dem Laden playPattern \(s["hk"] as? Int ?? 0), impact \(s["hi"] as? Int ?? 0), "
            + "notification \(s["hn"] as? Int ?? 0), selection \(s["hs"] as? Int ?? 0)"
        return ticken + ", " + sonst
    }

    /// Zeile ausserhalb der Wege (Zusammenfassung «Beobachtungen»): nur feste Texte des Tests, nie Antworten der App.
    /// Die Seite zeichnet: das zuletzt verlangte Bild kam. Lauf 52590959443, k2 iOS 26 hell: der Kalender blieb rund eine Minute grau,
    /// die Seite meldete ihre Termine aber schon. Solange tippt der Test ins Leere; die Zeit steht als Beobachtung im Bericht
    private func warteAufZeichnen(_ wo: String) {
        let beginn: Date = Date()
        let steht = { () -> Bool in ((self.sonde()["bf"] as? NSNumber)?.intValue ?? 0) < 700 }
        warte(0.5)
        if steht() { return }
        _ = warteBis(3, { steht() })
        if steht() { return }
        bild("nicht-gezeichnet-\(wo)")
        let kam: Bool = warteBis(120, { steht() })
        beobachtung("nicht-gezeichnet-\(wo)", "Seite \(pfad()) zeichnet \(Int(Date().timeIntervalSince(beginn).rounded())) s lang kein Bild\(kam ? ", danach schon" : " und bleibt so")")
        warte(1)
    }

    private func beobachtung(_ name: String, _ text: String) {
        let sauber = text.replacingOccurrences(of: "|", with: "/").replacingOccurrences(of: "\n", with: " ")
        ausgeben("RUNDGANG|--|\(name)|\(thema)|\(sauber)|0|")
    }

    /// Zeile sofort und ungepuffert auf stdout (print puffert in eine Pipe; endet der Prozess, wäre sie weg)
    private func ausgeben(_ zeile: String) {
        if let daten = (zeile + "\n").data(using: .utf8) { FileHandle.standardOutput.write(daten) }
    }

    private func warteAufPfad(_ ziel: String, _ sekunden: TimeInterval) -> Bool {
        warteBis(sekunden) { self.pfad() == ziel || self.pfad().hasPrefix(ziel + "/") }
    }

    private func warteBis(_ sekunden: TimeInterval, _ bedingung: () -> Bool) -> Bool {
        let ende = Date().addingTimeInterval(sekunden)
        repeat {
            if bedingung() { return true }
            warte(0.5)
        } while Date() < ende
        return bedingung()
    }

    private func warte(_ sekunden: TimeInterval) {
        RunLoop.current.run(until: Date().addingTimeInterval(sekunden))
    }

    /// Bild des Bildschirms. Stehen die Zugangsdaten im Formular, sind alle Textfelder und jedes Element mit «@» im
    /// Label schwarz überdeckt (die Adresse des Kontos kommt nie ins Artefakt); gelingt das nicht, entsteht kein Bild.
    private func bild(_ name: String) {
        let name = kennung.isEmpty ? name : "\(name)-ios-\(kennung)"
        // Eine Aufnahme kann ablaufen und ist dann 1 × 1 Punkt gross (Lauf 52443017351, 57 iOS 26 hell): bis zu zweimal nochmals.
        // Nur diese Meldung zählt dann nicht; bleibt das Bild leer, gehört sie wie bisher zum Weg
        let davor = probleme.count
        var aufnahme = XCUIScreen.main.screenshot()
        for _ in 0..<2 where aufnahme.image.size.width < 100 {
            warte(2)
            aufnahme = XCUIScreen.main.screenshot()
            if aufnahme.image.size.width >= 100, probleme.count > davor { probleme.removeSubrange(davor...) }
        }
        // Beim Anmelden alle Eingaben; sonst jede Stelle mit der Adresse des Kontos (z. B. Vorschläge unter
        // «Teilnehmer hinzufügen» in «Neuer Termin», Lauf 49951856997)
        let flaechen = zugangSichtbar ? zugangsFlaechen() : adressFlaechen()
        let png = flaechen.isEmpty ? aufnahme.pngRepresentation : geschwaerzt(aufnahme.image, flaechen)
        guard let png else { return }
        try? png.write(to: ausgabe.appendingPathComponent("\(name)-\(thema).png"))
        let anhang = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        anhang.name = "\(name)-\(thema)"
        anhang.lifetime = .keepAlways
        add(anhang)
    }

    private func zugangsFlaechen() -> [CGRect] {
        textEingaben().map { $0.frame } + app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@", "@"))
            .allElementsBoundByIndex.filter { $0.exists }.map { $0.frame }
    }

    private func adressFlaechen() -> [CGRect] {
        let adresse = geheim.first ?? ""
        guard !adresse.isEmpty else { return [] }
        // Auch der Teil vor dem «@»: über zwei Zeilen umbrochen meldet die Seite Rahmen, die nur ein Stück der Adresse decken
        // (Lauf 52387306969, «Firma und Team»). Darum die ganze Breite des Bildschirms und oben und unten je eine Zeile mehr.
        let kern = String(adresse.prefix { $0 != "@" })
        let breite = app.windows.firstMatch.frame.width
        return app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS[c] %@ OR placeholderValue CONTAINS[c] %@ OR label CONTAINS[c] %@",
                                  adresse, adresse, kern))
            .allElementsBoundByIndex.filter { $0.exists }.map { $0.frame }
            .filter { $0.height > 0 }
            .map { CGRect(x: 0, y: $0.minY - 28, width: max(breite, $0.maxX), height: $0.height + 56) }
    }

    private func geschwaerzt(_ bild: UIImage, _ flaechen: [CGRect]) -> Data? {
        let format = UIGraphicsImageRendererFormat()
        format.scale = bild.scale
        let zeichner = UIGraphicsImageRenderer(size: bild.size, format: format)
        return zeichner.image { ctx in
            bild.draw(at: .zero)
            UIColor.black.setFill()
            for f in flaechen where f.width > 0 && f.height > 0 { ctx.fill(f.insetBy(dx: -6, dy: -6)) }
        }.pngData()
    }

    /// Diagnose (Baum der Bedienelemente), Adresse und Passwort durch *** ersetzt; ins Artefakt nur verschlüsselt.
    private func diagnoseAblegen(_ name: String) {
        let ordner = ausgabe.appendingPathComponent("diagnose")
        try? FileManager.default.createDirectory(at: ordner, withIntermediateDirectories: true)
        var text = "Probleme:\n" + probleme.joined(separator: "\n") + "\n\nSonde: \(sonde())\n\n" + app.debugDescription
        for wert in geheim where !wert.isEmpty { text = text.replacingOccurrences(of: wert, with: "***") }
        try? text.write(to: ordner.appendingPathComponent("\(name)-\(thema).txt"), atomically: true, encoding: .utf8)
    }

    /// Bild (und mit Diagnose der Baum) genau im Moment eines Fehlers, wenn der Weg danach weitergeht. Das Schlussbild
    /// des Wegs zeigte sonst einen späteren Stand (Lauf 50063016346, Weg 11: fehlendes Blatt «To-do löschen», Bild
    /// erst auf /projekte; der Beleg kam nur aus dem Film).
    private func festhalten(_ name: String) {
        bild(name)
        if diagnose { diagnoseAblegen(name) }
    }

    private func anhaengen(_ text: String, an datei: URL) {
        guard let daten = text.data(using: .utf8) else { return }
        if let griff = try? FileHandle(forWritingTo: datei) {
            griff.seekToEndOfFile()
            griff.write(daten)
            try? griff.close()
        } else {
            try? daten.write(to: datei)
        }
    }
}

// MARK: - Rundgang vor dem Release (Item 525, 28.12.2026)

/// Die festen Wege vor jedem Release: je Weg feste Bilder, deren Namen in release-wege.json stehen. Eine Sitzung, ohne
/// Neustart je Weg. Mail, Kalender und Gespräch stellt die Sonde nach, der Chat antwortet fest: kein Modell, kein Versand.
/// Start über RUNDGANG_RELEASE=1 (.github/scripts/rundgang-release.sh); RUNDGANG_WEGE wählt einzelne Nummern aus.
extension RundgangUITests {

    static let releaseArgumente = ["-RundgangThemaAuto", "-RundgangHinaus", "-RundgangAntwort", "-RundgangAnruf",
                                   "-RundgangStore", "-RundgangPostino", "-RundgangViel"]

    /// Ein Neustart ohne Abbruch, gemessen in der App (Sonde, rundgang.start). Vor der Anmeldung steht /login da, danach die
    /// Startseite: ist /login genauso langsam, liegt es am Simulator. Nur Zeiten und Pfade ohne Kennungen.
    @discardableResult
    private func neustartMessen(_ name: String, _ frist: TimeInterval) -> String {
        app.terminate()
        let uhr = DateFormatter()
        uhr.locale = Locale(identifier: "en_US_POSIX")
        uhr.timeZone = TimeZone(identifier: "UTC")
        uhr.dateFormat = "dd.MM. HH:mm:ss"
        let beginn: String = uhr.string(from: Date())
        app.launch()
        let ab = Date()
        var gemeldet = false
        let geladen = warteBis(frist) {
            if self.seiteGeladen() { return true }
            // Der Mac hält fest, was hängt (Stapel, Protokoll von WebKit), solange die Seite noch leer ist
            if !gemeldet, self.kennung == "neu", Date().timeIntervalSince(ab) > 25 {
                gemeldet = true
                FileManager.default.createFile(atPath: self.ausgabe.appendingPathComponent(".leer-" + name).path, contents: Data())
            }
            return false
        }
        return startBericht(name, beginn, geladen, frist)
    }

    /// Ein Start wie im Rundgang gleich nach dem Hochfahren. Bleibt er 60 s leer, lädt dieselbe WebView einmal neu
    /// «still»: Sonde und Test fragen 60 s lang nichts, auch nicht über die Bedienungshilfen; dann sagen die Zeiten der Seite, wann sie stand
    private func leerStart(_ name: String) {
        if name.hasPrefix("still") {
            app.launchArguments.append("-RundgangStill")
            let uhr = ISO8601DateFormatter().string(from: Date())
            app.launch()
            warte(30)
            try? XCUIScreen.main.screenshot().pngRepresentation.write(to: ausgabe.appendingPathComponent("30-\(name)-30s-ios-\(kennung)-\(thema).png"))
            warte(33)
            let da = warteBis(12) { self.seiteGeladen() }
            startBericht(name, uhr, da, 75)
            if !da { FileManager.default.createFile(atPath: ausgabe.appendingPathComponent(".leer-" + name).path, contents: Data()) }
        } else {
            neustartMessen(name, 60)
        }
        if !seiteGeladen() {
            let marke = ausgabe.appendingPathComponent(".leer-" + name + ".steht").path
            _ = warteBis(90) { FileManager.default.fileExists(atPath: marke) }
            CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName("rundgang.neuladen" as CFString), nil, nil, true)
            let ab = Date()
            let da = warteBis(60) { self.seiteGeladen() }
            beobachtung(name + "-neu-geladen", da ? "Seite steht \(String(format: "%.1f", Date().timeIntervalSince(ab))) s nach dem Neuladen derselben WebView" : "auch 60 s nach dem Neuladen derselben WebView leer")
        }
        bild("30-" + name)
        app.terminate()
    }

    /// Zeile zu einem Start aus der Messung der App; ist die Seite leer, auch die zweite WebView daneben
    @discardableResult
    private func startBericht(_ name: String, _ beginn: String, _ geladen: Bool, _ frist: TimeInterval) -> String {
        if geladen { warte(2) }
        let el = app.descendants(matching: .other).matching(identifier: "rundgang.start").firstMatch
        var w: [String: Any] = [:]
        if el.exists, let wert = el.value as? String, let daten = wert.data(using: .utf8),
           let json = try? JSONSerialization.jsonObject(with: daten) as? [String: Any] { w = json }
        let s: [String: Any] = w["se"] as? [String: Any] ?? [:]
        let zahl = { (o: [String: Any], k: String) -> Double? in (o[k] as? NSNumber)?.doubleValue }
        let sek = { (ms: Double?) -> String in
            guard let ms, ms >= 0 else { return "nie" }
            return String(format: "%.1f", ms / 1000)
        }
        // Zeiten der Seite zählen ab ihrem eigenen Beginn; `t0` macht daraus Zeiten ab dem Start der App
        let versatz: Double = (zahl(s, "to") ?? 0) - (zahl(w, "t0") ?? 0)
        let ab = { (k: String) -> String in
            guard let v = zahl(s, k), v > 0 else { return "nie" }
            return sek(v + versatz)
        }
        var teile: [String] = ["Start \(beginn) UTC"]
        teile.append(geladen ? "Seite steht nach \(sek(zahl(w, "jc"))) s" : "Seite steht nach \(Int(frist)) s nicht")
        teile.append("Pfad \(s["p"] as? String ?? "keiner")")
        teile.append("WebView \(sek(zahl(w, "wd"))), Web-Prozess \(sek(zahl(w, "pr"))), er antwortet \(sek(zahl(w, "js")))")
        teile.append("Anfrage \(sek(zahl(w, "pa"))), erste Antwort \(sek(zahl(w, "pw")))")
        teile.append("in der Seite: Anfrage \(ab("q")), Antwort \(ab("a")) bis \(ab("ae")), erstes Bild \(ab("fc")), geladen \(ab("lo"))")
        teile.append("\(Int(zahl(s, "rz") ?? 0)) Dateien und Anfragen, davon noch offen \(Int(zahl(s, "of") ?? 0)), zuletzt fertig \(s["zw"] as? String ?? "") bei \(ab("ze")), am längsten \(s["gw"] as? String ?? "") mit \(sek(zahl(s, "gd")))")
        let start: Double? = zahl(w, "vs"), ende: Double? = zahl(w, "ve")
        if let start, let ende { teile.append("/api/version ohne WebView: \(Int(zahl(w, "vc") ?? -1)) nach \(sek(ende - start))") } else { teile.append("/api/version ohne WebView: keine Antwort") }
        teile.append("längste Pause der App \(sek(zahl(w, "hg")))")
        let nichtFertig: Int = Int(zahl(s, "on") ?? -1)
        teile.append("Stylesheets und Skripte nicht fertig: \(nichtFertig) \(s["ol"] as? String ?? "")")
        teile.append("\(Int(zahl(s, "ca") ?? -1)) Dateien ohne Netz, die längste \(s["gn"] as? String ?? "") mit \(Int(zahl(s, "gt") ?? -1)) Bytes aus dem Netz")
        teile.append("Fortschritt \(Int(zahl(w, "fo") ?? -1)) %, Web-Prozess antwortete zuletzt bei \(sek(zahl(w, "jz")))")
        if zahl(w, "ka") != nil { teile.append("zweite WebView ab \(sek(zahl(w, "ka"))): eine Zeile HTML \(sek(zahl(w, "kh"))), /api/version \(sek(zahl(w, "kv"))), /login \(sek(zahl(w, "kl"))); dieselbe Adresse mit gespeicherten Daten ohne Skripte des Tests ab \(sek(zahl(w, "kb"))): \(sek(zahl(w, "kd"))), mit ihnen ab \(sek(zahl(w, "kc"))): \(sek(zahl(w, "ks")))") }
        let anzahl: Int = Int(zahl(w, "cd") ?? 0), groesse: Int = Int((zahl(w, "cb") ?? 0) / 1024)
        if app.launchArguments.contains("-RundgangCacheStand") { teile.append("Platten-Cache vor dem Start: \(anzahl) Dateien, \(groesse) KB") }
        beobachtung(name, teile.joined(separator: "; "))
        if !geladen { bild("00-\(name)-leer") }
        return geladen ? sek(zahl(w, "jc")) + " s" : "leer nach \(Int(frist)) s"
    }

    /// g1, g2: Kaltstart auf Heute mit einem Konto, dessen Leiste schon stand; je Start ein Film und die Zeiten der App.
    /// Wie lange zwischen Startbild und gezeichneter Seite nichts steht, misst der Film (.github/scripts/startbild-messen.py)
    private func sbKaltstart(_ weg: String, _ namen: [String], _ argument: String? = nil) throws {
        let dazu: [String] = ["-RundgangStartBild"] + (argument.map { [$0] } ?? [])
        // Ohne die nachgestellten Inhalte: der Start soll so nah wie möglich am echten sein
        let ohne: [String] = Self.releaseArgumente.filter { $0 != "-RundgangThemaAuto" && $0 != "-RundgangHinaus" }
        try mitArgumenten(dazu, ohne: ohne) {
            var fehler: [String] = [], teile: [String] = []
            for name in namen {
                let film: String = weg + "-" + name
                try neuStarten("/heute")
                guard warteBis(20, { self.app.tabBars.firstMatch.exists }) else { throw Abbruch(grund: "Leiste steht vor dem Kaltstart nicht") }
                // Die Seite merkt sich die Leiste für den nächsten Start
                warte(3)
                guard rrFilmAn(film) else { throw Abbruch(grund: "Film läuft nicht") }
                app.terminate()
                warte(1.5)
                app.launch()
                warte(15)
                let da = warteBis(60) { self.seiteGeladen() }
                warte(2)
                let ort = pfad()
                rrFilmAus(film)
                let el = app.descendants(matching: .other).matching(identifier: "rundgang.start").firstMatch
                var w: [String: Any] = [:]
                if el.exists, let wert = el.value as? String, let daten = wert.data(using: .utf8),
                   let json = try? JSONSerialization.jsonObject(with: daten) as? [String: Any] { w = json }
                let s = w["se"] as? [String: Any] ?? [:]
                let ms = { (k: String) -> Int in (w[k] as? NSNumber)?.intValue ?? -1 }
                // Erstes Bild laut Seite, auf den Start der App umgerechnet
                let fc = (s["fc"] as? NSNumber)?.doubleValue ?? -1
                let versatz = ((s["to"] as? NSNumber)?.doubleValue ?? 0) - ((w["t0"] as? NSNumber)?.doubleValue ?? 0)
                let erstes = fc > 0 ? Int(fc + versatz) : -1
                var zeile: String = "\(name): Startbild \(ms("ba")) bis \(ms("bw")) ms"
                zeile += ", nativeChrome \(ms("mn")), gezeichnet \(ms("ms")), erstes Bild der Seite \(erstes)"
                zeile += ", zweite nativeChrome \(ms("mz")), Pfad \(ort)"
                if !da { fehler.append("\(name): Seite lädt nicht") }
                if ms("mk") != 1 { fehler.append("\(name): Messung der Meldungen hängt nicht") }
                bild(film)
                _ = warteBis(60) { FileManager.default.fileExists(atPath: self.rrFilmMarke(film, "fertig")) }
                // Der Kaltstart endet im Chat, dort steht keine Leiste: erst auf Heute muss sie da und antippbar sein
                try oeffne("/heute")
                let leiste = warteBis(15) { self.tabKnopf(Name.runderKnopf).exists && self.tabKnopf(Name.runderKnopf).isHittable }
                zeile += ", Leiste auf Heute \(leiste ? "da" : "fehlt")"
                teile.append(zeile)
                if !leiste { fehler.append("\(name): Leiste fehlt auf Heute") }
                bild(film + "-heute")
            }
            if !fehler.isEmpty { throw Abbruch(grund: (fehler + teile).joined(separator: "; ")) }
            throw Bestanden(grund: teile.joined(separator: "; "))
        }
    }

    /// Weg 30: der Versuch läuft auf dem Mac (rundgang-release.sh, leer_versuch), hier nur das Bild der angemeldeten App
    private func stLeer() throws {
        try self.neuStarten("/heute")
        self.bild("30-start")
        throw Bestanden(grund: "angemeldet, der Versuch folgt auf dem Mac")
    }

    private func releaseLauf(email: String, passwort: String) {
        if soll("18") { weg("18", "anmeldung-tastatur") { try self.rrAnmeldungTastatur() } }
        if !nurWege.isEmpty, soll("q4") {
            weg("q4", "rollen-anmeldung") { try self.roAnmeldung() }
            // q4 rollt die Anmeldeseite: ohne Neustart lag das Feld danach unter der Uhr (Lauf 52906867114)
            try? starten()
        }
        weg("00", "anmelden") { try self.p73Anmelden(email: email, passwort: passwort) }
        // Auf iOS 27 stand die Seite nach dem ersten Start einmal 272 s nicht (Lauf 52372475041): einmal nochmals anmelden,
        // sonst scheitert jeder Weg an «abgemeldet», ohne etwas über die App zu sagen
        if !seiteGeladen() || pfad() == "/login" {
            _ = warteBis(120) { self.seiteGeladen() }
            if pfad() == "/login" { weg("00", "anmelden-nochmals") { try self.p73Anmelden(email: email, passwort: passwort) } }
        }
        // Die Anmeldung kam nicht durch: App zu, kein weiteres Bild. Die Übersicht zählt die fehlenden Bilder als rot.
        if zugangSichtbar { app.terminate(); return }
        weg("00", "thema") { try self.p73Thema() }
        // Auf iOS 27 bleibt die Seite beim ersten Neustart nach der Anmeldung oft minutenlang leer; vorweg und ohne Abbruch, sonst zahlt
        // der erste Weg dafür (57 iOS neu hell, Läufe 52417464141 und 52443017351). Server und Netz sind es nicht
        neustartMessen("neustart-angemeldet-1", 240)
        // Stand die Seite vorher nie, kam auch keine Anmeldung zustande (Lauf 52532416761, iOS neu dunkel): jetzt nachholen
        if pfad() == "/login" {
            weg("00", "anmelden-nach-leer") { try self.p73Anmelden(email: email, passwort: passwort) }
            if zugangSichtbar { app.terminate(); return }
            weg("00", "thema-nach-leer") { try self.p73Thema() }
        }
        let rundeWege: [(nr: String, name: String, block: () throws -> Void)] = [
            ("24", "auto-seite", { try self.auWegSeite() }),
            ("25", "auto-wischen", { try self.auWegWischen() }),
            ("26", "auto-blatt", { try self.auWegBlatt() }),
            ("27", "auto-neu", { try self.auWegNeu() }),
            ("28", "auto-gross-karte", { try self.auWegGross() }),
            ("28", "auto-gross-zeile", { try self.auWegGrossZeile() }),
            ("29", "helle-blaetter", { try self.auWegBlaetter() }),
            ("k1", "kalender-seite", { try self.kmWegSeite() }),
            ("k2", "kalender-termin", { try self.kmWegTermin() }),
            ("k3", "kalender-neu", { try self.kmWegNeu() }),
            ("k4", "kalender-verschieben", { try self.kmWegVerschieben() }),
            ("k5", "kalender-aus-mail", { try self.kmWegMail() }),
            ("k6", "kalender-gross-seite", { try self.kmWegGross("seite") }),
            ("k6", "kalender-gross-termin", { try self.kmWegGross("termin") }),
            ("k6", "kalender-gross-formular", { try self.kmWegGross("formular") }),
            ("k7", "kalender-rand", { try self.kmWegRand() }),
            ("s1", "sprach-zustaende", { try self.skZustaende() }),
            ("s2", "sprach-ersatz", { try self.skErsatz() }),
            ("s3", "sprach-gesperrt", { try self.skGesperrt() }),
            ("s4", "sprach-schliessen", { try self.skSchliessen() }),
            ("n1", "kopf-kalender", { try self.nkKalender() }), ("n2", "kalender-monat-termin", { try self.nkMonat() }),
            ("n3", "kopf-sitzung", { try self.nkSitzung() }), ("n4", "kopf-heute-todos", { try self.nkHeute() }),
            ("n5", "koepfe-seiten", { try self.nkKoepfe() }), ("n6", "unterhaltung", { try self.nkUnterhaltung() }),
            ("n7", "unterhaltung-gross", { try self.nkGross() }),
            ("n8", "nachrichten-profil", { try self.nfWegProfil() }),
            ("n9", "nachrichten-gruppe", { try self.nfWegGruppe() }),
            ("n10", "nachrichten-neu", { try self.nfWegNeu() }), ("n11", "nachrichten-fenster-gross", { try self.nfGross() }),
            ("n12", "todo-knopf-nach-nachrichten", { try self.nfTodoKnopf() }), ("n13", "rote-zahlen", { try self.nkRot() }),
            ("u1", "tastatur-todo", { try self.tsTodo() }), ("u2", "tastatur-nachrichten", { try self.tsNachrichten() }),
            ("u3", "tastatur-termin", { try self.tsTermin() }), ("u4", "tastatur-steno", { try self.tsSteno() }),
            ("u5", "tastatur-ohne-feld", { try self.tsOhneFeld() }), ("u6", "suche-ring", { try self.tsSuchring() }),
            ("u7", "leiste-wartet", { try self.tsLeiste() }),
            ("h1", "halten-tastatur", { try self.haHalten(true) }), ("h2", "halten-ohne", { try self.haHalten(false) }),
            ("h3", "halten-liste", { try self.haHalten(false, suche: false) }),
            ("m3", "daneben-gruppe", { try self.daGruppe() }), ("m3", "daneben-postfaecher", { try self.daPostfaecher() }),
            ("m4", "schreiben-ganz", { try self.daGanz("normal") }), ("m4", "schreiben-ganz-gross", { try self.daGanz("gross") }),
            ("m5", "von-mehrere", { try self.snVon() }), ("m6", "mail-mehr-menue", { try self.daMailMenue() }),
            ("m7", "schreiben-rest", { try self.daRest() }), ("m8", "schreiben-quer", { try self.daQuer() }),
            ("w1", "chat-unschaerfe", { try self.whBild() }), ("w2", "chat-unschaerfe-film", { try self.whFilm() }),
            ("w3", "chat-unschaerfe-zeiten", { try self.whZeiten() }), ("w4", "chat-unschaerfe-lagen", { try self.whLagen() }),
            ("f1", "firma-team", { try self.fmFirma() }),
            ("v1", "voiceover-anpassen", { try self.voAnpassen() }), ("v2", "voiceover-ein-tipp", { try self.voEinTipp() }),
            ("v3", "voiceover-freigaben", { try self.voFreigaben() }), ("l1", "karten-langsames-netz", { try self.neKarten() }),
            ("c1", "figuren-fehler", { try self.clFiguren("fehler") }), ("c1", "figuren-rest", { try self.clFiguren("rest") }),
            // c2 und c3: dieselben Clips auf dem alten und dem neuen Stand; «leicht» ohne Film und ohne die übrige Seite
            ("c2", "figuren-gegen", { try self.clFiguren("gegen") }), ("c2", "figuren-gegen-leicht", { try self.clFiguren("gegen-leicht") }),
            ("c3", "figuren-fehler-leicht", { try self.clFiguren("fehler-leicht") }),
            ("o1", "dateien-kalt-warm", { try self.oeKaltWarm() }), ("o2", "dateien-hintergrund", { try self.oeHintergrund() }),
            ("o3", "dateien-netz", { try self.oeSchlechtesNetz() }), ("o5", "dateien-word-frisch", { try self.oeFrisch() }),
            ("o4", "dateien-schaerfe", { try self.saSchaerfe() }),
            ("a1", "antwort-druck", { try self.ldMenue() }), ("a2", "antwort-text", { try self.ldText() }),
            ("z1", "tempo-tabwechsel", { try self.zeTempo() }),
            ("e1", "mail-gesendet", { try self.alOrt("Gesendet", "gesendet") }), ("e1", "mail-abgelegt", { try self.alOrt("Abgelegt", "abgelegt") }),
            ("e2", "kanaele", { try self.alKanaele() }),
            ("e2", "kanaele-ohne-konto", { try self.alLeerWeg("kanaele-ohne", "/mail/kommunikation", "e2-ohne-konto", "Alle Nachrichten an einem Ort", "Outlook verbinden") }),
            ("e3", "mail-leer", { try self.alMailLeer() }),
            ("e3", "mail-ohne-postfach", { try self.alLeerWeg("mail-ohne", "/mail", "e3-ohne-postfach", "Dein Postfach, schon sortiert", "Outlook verbinden") }),
            ("i1", "kalender-leer", { try self.alLeerWeg("kal-leer", "/calendar", "i1-kalender-leer", "Sag mir, was ansteht", "Termin sagen") }),
            ("i2", "kalender-ohne-konto", { try self.alLeerWeg("kal-ohne", "/calendar", "i2-ohne-konto", "Ein Satz genügt, und der Termin steht", "Outlook verbinden") }),
            ("i2", "kalender-neu-verbinden", { try self.alLeerWeg("kal-neu", "/calendar", "i2-neu-verbinden", "Kalender neu verbinden", "Outlook verbinden") }),
            ("i3", "kalender-fehler", { try self.alKalenderFehler() }),
            ("j1", "uebersicht-zeilen", { try self.alUebersicht() }), ("j2", "uebersicht-neues", { try self.alNeues() }),
            ("j3", "tabelle-vier-spalten", { try self.alVierSpalten() }),
            ("x1", "tabs-tippen", { try self.alTabs() }), ("x2", "dateien-einmal", { try self.alDateien() }), ("x3", "figur-im-kopf", { try self.alFigur() }),
            ("x4", "blatt-zu-todo", { try self.alBlattTodo() }), ("x4", "blatt-zu-termin", { try self.alBlattTermin() }), ("x4", "blatt-zu-nachricht", { try self.alBlattNachricht() }),
            ("x5", "nach-gespraech-ruhig", { try self.alNachGespraech() }),
            ("x6", "gespraech-start-ende", { try self.alGespraechStart() }),
            ("x7", "tastatur-ende", { try self.taGespraech("x7-ende", "ende") }), ("x7", "tastatur-oben", { try self.taGespraech("x7-oben", "ende", hinauf: true) }),
            ("x7", "tastatur-kurz", { try self.taGespraech("x7-kurz", "kurz") }),
            ("x8", "tastatur-leer", { try self.taLeer() }), ("x8", "tastatur-vortag", { try self.taWeitere("vortag", starr: false) }),
            ("x8", "tastatur-freigabe", { try self.taWeitere("frei", starr: false) }), ("x8", "tastatur-lang", { try self.taWeitere("lang", starr: true) }),
            ("x8", "tastatur-umkehren", { try self.taUmkehren() }), ("x8", "tastatur-schliessen", { try self.taSchliessen() }),
            ("x8", "tastatur-schreibt", { try self.taSchreibt() }), ("x8", "tastatur-gross", { try self.taGross() }), ("x8", "tastatur-quer", { try self.taQuer() }),
            ("p1", "senden-dann-rollen", { try self.pzSendenRollen() }),
            ("q1", "rollen-seiten", { try self.roSeiten() }), ("q2", "rollen-einstellungen", { try self.roEinstellungen() }),
            ("q2", "rollen-blaetter", { try self.roBlaetter() }), ("q3", "rollen-mail", { try self.roMail() }),
            ("b1", "antwort-knoepfe", { try self.tbKnoepfe() }), ("b2", "antwort-tabelle", { try self.tbTabelle(gross: false) }),
            ("b2", "antwort-tabelle-gross", { try self.tbTabelle(gross: true) }),
            ("b3", "zurueck-und-titel", { try self.tbTitel() }),
            ("d1", "datum-mail-hoch", { try self.dpMail(false) }), ("d2", "datum-mail-tief", { try self.dpMail(true) }),
            ("d3", "datum-steno", { try self.dpSteno() }),
            ("t1", "kante-chat", { try self.ktChat() }), ("t2", "kante-mail", { try self.ktMail() }),
            ("t3", "kante-todo", { try self.ktTodo() }), ("t4", "kante-pendenzen", { try self.ktPendenzen() }),
            ("r1", "zurueck-ohne-verlauf", { try self.ozOhneVerlauf() }),
            ("r2", "zurueck-mit-verlauf", { try self.ozMitVerlauf() }),
            ("r3", "offen-pendenzen", { try self.ozPendenzen() }),
            ("r4", "offen-sitzungen", { try self.ozSitzungen() }),
            ("r5", "offen-chats", { try self.ozChats() }),
            ("m1", "kopf-linie", { try self.m1KopfLinie() }),
            ("m2", "senden-mehrmals", { try self.m2SendenMehrmals() }),
            ("30", "leere-seite", { try self.stLeer() }),
            ("g1", "startbild-kaltstart", { try self.sbKaltstart("g1", ["start-1", "start-2", "start-3"]) }),
            ("g2", "startbild-ohne-meldung", { try self.sbKaltstart("g2", ["ohne-meldung"], "-RundgangOhneMeldung") }),
            ("70", "zurueck-mail", { try self.ruZurueckMail() }),
            ("71", "zurueck-blatt", { try self.ruZurueckBlatt() }),
            ("72", "mail-mitte", { try self.ruMailMitte() }),
            ("73", "zurueck-kalender", { try self.ruZurueckKalender() }),
            ("74", "zurueck-seiten", { try self.mitArgumenten(["-RundgangVerlauf"]) { try self.neuStarten(); try self.ruZurueckSeiten() } }),
            ("75", "kalender-zwei", { try self.ruKalenderZwei() }),
            ("76", "kalender-loeschen", { try self.ruKalenderLoeschen() }),
            ("77", "kalender-abbruch", { try self.ruKalenderAbbruch() }),
            ("78", "pendenzen", { try self.ruPendenzen() }),
            ("80", "gross-dokument", { try self.grDokument() }),
            ("81", "gross-freigabe", { try self.grFreigabe() }),
            ("82", "gross-mail-kopf", { try self.grMailKopf() }),
            ("83", "gross-bot", { try self.grBot() }),
            ("84", "gross-verschieben", { try self.grVerschieben() }),
            ("85", "gross-projekt", { try self.grProjekt() }),
            ("86", "mail-ziehen", { try self.zgMailZiehen() }),
            ("87", "fruehere-chats", { try self.zgChats() }),
            ("88", "pendenz-zurueck", { try self.zgPendenzZurueck() }),
            ("89", "pruefliste", { try self.coPruefliste() }),
            ("60", "mail-anhaenge", { try self.weAnhaenge() }),
            ("61", "termin-frei", { try self.weTerminFrei() }),
            ("61", "termin-belegt", { try self.weTerminBelegt() }),
            ("61", "termin-unklar", { try self.weTerminUnklar() }),
            ("61", "termin-ohne-kalender", { try self.weTerminOhne() }),
            ("62", "mail-gerollt", { try self.weGerollt() }), ("62", "mail-wisch", { try self.weWisch(false) }),
            ("62", "mail-wisch-langsam", { try self.weWisch(true) }),
            ("90", "suche-beginn", { try self.weSucheBeginn() }),
            ("91", "suche-treffer", { try self.weSucheTreffer() }),
            ("92", "suche-auswahl", { try self.weSucheAuswahl() }),
            ("92", "suche-quer", { try self.weSucheQuer() }),
            ("94", "suche-zurueck", { try self.weSucheZurueck() }),
            ("95", "suche-kopf", { try self.weSucheKopf() }),
            ("96", "postino-oben", { try self.wePostinoOben() }),
            ("97", "postino-blatt", { try self.wePostinoBlatt() }),
            ("98", "postino-ordner", { try self.wePostinoOrdner() }),
            ("99", "suche-fehler", { try self.weSucheFehler() }),
            // Blatt «Mail schreiben» und Menü des Baukastens bei offener Tastatur
            ("38", "menue-mail-suche", { try self.snMenueMail() }), ("38", "menue-chat", { try self.snMenueChat() }),
            ("39", "menue-freigabe", { try self.snMenueFreigabe() }), ("39", "menue-todo", { try self.snMenueTodo() }),
            ("40", "schreiben-senden", { try self.snSendenWeg(false) }), ("40", "schreiben-ohne-netz", { try self.snSendenWeg(true) }),
            ("50", "schreiben-gross", { try self.snGross() }), ("64", "schreiben-neu", { try self.snNeueMail() }),
            ("65", "schreiben-antworten", { try self.snAntwort() }), ("66", "schreiben-spaeter", { try self.snSpaeter() }),
            ("66", "schreiben-entwurf", { try self.snEntwurf() }), ("67", "schreiben-anhang", { try self.snAnhang() }),
            ("67", "schreiben-zwei-dateien", { try self.snZweiDateien() }),
            ("68", "schreiben-bot", { try self.snBot() }), ("69", "schreiben-weiterleiten", { try self.snWeiterleiten() }),
            ("69", "schreiben-von", { try self.snVon() }),
        ]
        // Nur auf Wunsch: vier Fälle im Wechsel, dreimal
        var querWege: [(nr: String, name: String, block: () throws -> Void)] = []
        for mal in 1...3 {
            for (n, fall) in Self.querFaelle.enumerated() { querWege.append(("63", "quer-\(fall.name)-\(mal)", { try self.rrQuerFall(n, mal) })) }
        }
        let wege: [(nr: String, name: String, block: () throws -> Void)] = [
            // zuerst die vier Seiten, an denen die Unschärfe der Ränder zu sehen ist
            ("01", "heute", { try self.rrHeute() }), ("02", "chat", { try self.rrChat() }), ("06", "mail-liste", { try self.rrMailListe() }), ("13", "kalender", { try self.rrKalender() }),
            ("03", "chat-tastatur", { try self.rrChatTastatur() }), ("19", "neue-mail-tastatur", { try self.rrNeueMailTastatur() }),
            ("04", "chat-nach-gespraech", { try self.rrGespraech() }), ("05", "todos-aus-chat", { try self.rrTodos() }),
            ("05", "todos-aus-gespraech", { try self.rrTodosAusGespraech() }),
            // Nur auf Wunsch (05,55 = dreimal hintereinander): beide Fehler kommen nicht jedes Mal
            ("55", "todos-aus-chat-2", { try self.rrTodos("-2") }), ("55", "todos-aus-chat-3", { try self.rrTodos("-3") }),
            ("55", "todos-aus-gespraech-2", { try self.rrTodosAusGespraech("-2") }), ("55", "todos-aus-gespraech-3", { try self.rrTodosAusGespraech("-3") }),
            ("07", "mail-offen", { try self.rrMailOffen() }), ("22", "mail-quer", { try self.rrMailQuer() }), ("23", "mail-lang", { try self.rrMailLang() }), ("08", "mail-antwort", { try self.rrMailAntwort() }), ("09", "dateien", { try self.rrDateien() }),
            ("10", "sprach-blatt", { try self.rrSprachBlatt() }), ("11", "modell", { try self.rrModell() }), ("12", "einstellungen", { try self.rrEinstellungen() }),
            ("14", "sitzung", { try self.rrSitzung() }), ("15", "auftraege", { try self.rrAuftraege() }), ("16", "neues-todo", { try self.rrNeuesTodo() }),
            ("21", "woerterbuch", { try self.rrWoerterbuch() }), ("20", "neuer-chat", { try self.rrNeuerChat() }),
            // Nur auf Wunsch: offene Mail als Schub
            ("31", "schub-tippen", { try self.rrSchubTippen() }), ("31", "schub-langsam", { try self.rrSchubLangsam() }), ("32", "schub-ziehen", { try self.rrSchubZiehen() }),
            ("33", "schub-newsletter", { try self.rrSchubNewsletter() }), ("34", "schub-ein-schritt", { try self.rrSchubEinSchritt() }),
            ("35", "schub-blatt", { try self.rrSchubBlatt() }), ("36", "schub-ohne-netz", { try self.rrSchubOhneNetz() }),
            ("37", "schub-ruhig", { try self.rrSchubRuhig() }),
            ("41", "mail-archivieren", { try self.rrMailArchivieren() }), ("42", "mail-link-links", { try self.rrMailLink() }),
            ("43", "mail-halten", { try self.rrMailHalten() }), ("44", "mail-halten-taten", { try self.rrMailHalteTaten() }),
            ("45", "mail-auswahl", { try self.rrMailAuswahl() }), ("46", "mail-auswahl-filter", { try self.rrMailAuswahlFilter() }),
            ("47", "antwort-halb", { try self.rrAntwortHalb() }), ("48", "antwort-halb-wisch", { try self.rrAntwortHalbWisch() }),
            ("49", "heute-antwort-halb", { try self.rrHeuteAntwortHalb() }),
            ("51", "postfaecher-wahl", { try self.rrPostfachWahl() }), ("52", "postfaecher-verwalten", { try self.rrPostfachVerwalten() }),
            ("53", "postfaecher-auswahl", { try self.rrPostfachAuswahl() }),
            ("54", "zeile-textgroesse", { try self.rrZeileTextgroesse() }),
            ("56", "mail-dreimal-1", { try self.rrMailDreimal(1) }), ("56", "mail-dreimal-2", { try self.rrMailDreimal(2) }),
            ("56", "mail-dreimal-3", { try self.rrMailDreimal(3) }),
            ("57", "antworten-blatt", { try self.rrAntwortBlatt() }), ("58", "antworten-lang", { try self.rrAntwortLang() }),
            ("59", "todo-ohne-ring", { try self.rrTodoOhneRing() }),
        ] + querWege + rundeWege
        for w in wege where soll(w.nr) && (!nurWege.isEmpty || (!["3", "4", "5", "6", "7", "8", "9", "k", "m", "s", "r", "t", "d", "h", "n", "u", "q", "w", "v", "l", "c", "a", "p", "g", "z", "e", "i", "j", "x"].contains(w.nr.prefix(1)) && !["24", "25", "26", "27", "28", "29"].contains(w.nr))) { weg(w.nr, w.name) { try w.block() } }
        weg("17", "nichts-gesendet") { try self.rrNichtsGesendet() }
    }

    /// Seite öffnen, ohne die App neu zu starten; kommt der Link nicht an, einmal neu starten
    private func rrGehe(_ ziel: String) throws {
        rrTastaturZu()
        for _ in 0..<3 {
            guard let zu = treffbar(NSPredicate(format: "label IN %@", ["Schliessen", "Abbrechen", "Verwerfen"] as NSArray)) else { break }
            zu.tap(); warte(0.8)
        }
        do { try oeffne(ziel) } catch { try neuStarten(ziel) }
        systemDialogeWeg()
        p73Wegraeumen()
    }

    private func rrTastaturZu() {
        guard app.keyboards.firstMatch.exists else { return }
        tastaturZuOhneRollen()
        warte(0.8)
    }

    /// Inhalt um `punkte` nach oben schieben und stehen lassen (ohne Nachlauf), damit etwas unter Kopf und Leiste liegt.
    /// `anker`: ein Element des Inhalts; bewegt es sich nicht, ist das Bild kein Beleg und der Weg ein Hinweis.
    private func rrRolle(_ punkte: CGFloat, anker: XCUIElement) -> Bool {
        let vorher = anker.exists ? anker.frame.minY : nil
        let fenster = app.windows.firstMatch.frame
        let start = app.windows.firstMatch.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: fenster.midX, dy: fenster.height * (punkte > 0 ? 0.68 : 0.35)))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -punkte)), withVelocity: .default,
                    thenHoldForDuration: 0.3)
        warte(1.2)
        guard let vorher else { return false }
        return !anker.exists || abs(anker.frame.minY - vorher) > 20
    }

    private func rrFilmMarke(_ name: String, _ art: String) -> String { ausgabe.appendingPathComponent(".film-\(name).\(art)").path }

    /// Film beginnen (helfer in rundgang-release.sh nimmt auf); true, sobald die Aufnahme läuft. Steht die Adresse des
    /// Kontos im Bild, wird nicht gefilmt.
    private func rrFilmAn(_ name: String) -> Bool {
        guard adressFlaechen().isEmpty else { return false }
        FileManager.default.createFile(atPath: rrFilmMarke(name, "an"), contents: Data())
        let da = warteBis(60) { FileManager.default.fileExists(atPath: self.rrFilmMarke(name, "laeuft")) }
        warte(1)
        return da
    }

    /// Film beenden. Freigegeben nur, wenn auch am Ende keine Adresse im Bild steht
    private func rrFilmAus(_ name: String) {
        guard FileManager.default.fileExists(atPath: rrFilmMarke(name, "an")) else { return }
        if adressFlaechen().isEmpty { FileManager.default.createFile(atPath: rrFilmMarke(name, "ok"), contents: Data()) }
        FileManager.default.createFile(atPath: rrFilmMarke(name, "aus"), contents: Data())
    }

    private func rrText(_ format: String, _ wert: String) -> XCUIElement {
        app.descendants(matching: .any).matching(label(format, wert)).firstMatch
    }

    // MARK: Bildpunkte

    /// Helligkeit (0 bis 255) aller Bildpunkte in einem Rechteck in Punkten
    private func rrHelligkeit(_ bild: UIImage, _ rechteck: CGRect) -> [Int] {
        guard let ganz = bild.cgImage, bild.size.width > 0 else { return [] }
        let f = CGFloat(ganz.width) / bild.size.width
        let r = CGRect(x: rechteck.minX * f, y: rechteck.minY * f, width: rechteck.width * f, height: rechteck.height * f).integral
        guard let teil = ganz.cropping(to: r), teil.width > 0, teil.height > 0 else { return [] }
        let b = teil.width, h = teil.height
        var puffer = [UInt8](repeating: 0, count: b * h * 4)
        let gezeichnet: Bool = puffer.withUnsafeMutableBytes { speicher in
            guard let raum = CGColorSpace(name: CGColorSpace.sRGB),
                  let ctx = CGContext(data: speicher.baseAddress, width: b, height: h, bitsPerComponent: 8, bytesPerRow: b * 4,
                                      space: raum, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            ctx.draw(teil, in: CGRect(x: 0, y: 0, width: b, height: h))
            return true
        }
        guard gezeichnet else { return [] }
        return stride(from: 0, to: puffer.count, by: 4).map {
            (Int(puffer[$0]) * 299 + Int(puffer[$0 + 1]) * 587 + Int(puffer[$0 + 2]) * 114) / 1000
        }
    }

    /// Wie deutlich sich das Symbol eines Knopfs von seinem Grund abhebt. Geeicht am 28.12.2026: sichtbare Symbole 192 bis
    /// 243 (hell und dunkel), die dunklen Flecken in Mail und Kalender 4 bis 17. Unter 80 gilt es als unsichtbar.
    private func rrKontrast(_ aufnahme: UIImage, _ rahmen: CGRect) -> Int {
        let p = rrHelligkeit(aufnahme, rahmen.insetBy(dx: rahmen.width / 4, dy: rahmen.height / 4)).sorted()
        guard p.count > 100 else { return -1 }
        let mitte = p[p.count / 2]
        return max(p[p.count * 99 / 100] - mitte, mitte - p[p.count / 100])
    }

    /// Knöpfe im Kopf (Mitte oberhalb von 120 pt), von links nach rechts, jeder Rahmen einmal
    private func rrKopfKnoepfe() -> [XCUIElement] {
        var gesehen: [CGRect] = []
        let fenster = app.windows.firstMatch.frame
        let zone: ClosedRange<CGFloat> = fenster.width > fenster.height ? 10...80 : 50...120
        // «Zurück» der Seite ist ein Link
        return (app.buttons.allElementsBoundByIndex + app.links.allElementsBoundByIndex)
            .filter { $0.exists && zone.contains($0.frame.midY) && $0.frame.width >= 20 && $0.frame.width < 260 && $0.frame.height < 60 }
            .sorted { $0.frame.minX < $1.frame.minX }
            .filter { el in
                if gesehen.contains(where: { abs($0.midX - el.frame.midX) < 4 && abs($0.midY - el.frame.midY) < 8 }) { return false }
                gesehen.append(el.frame)
                return true
            }
    }

    /// Knöpfe im Kopf: da, bedienbar, Symbol sichtbar. Scheitert mit der Messung, sonst die Messung als Satz.
    /// Im Querformat steckt die Drehung nur im Kennzeichen des Bilds: aufrecht zeichnen, sonst misst es daneben
    private func rrAufrecht(_ roh: UIImage) -> UIImage {
        guard roh.imageOrientation != .up else { return roh }
        let format = UIGraphicsImageRendererFormat()
        format.scale = roh.scale
        return UIGraphicsImageRenderer(size: roh.size, format: format).image { _ in roh.draw(at: .zero) }
    }

    /// Sekunden, bis eines der Elemente wirklich im Bild steht (am Bild gemessen, unterhalb des Kopfs), sonst nil
    private func rrImBild(_ sekunden: TimeInterval, _ bedingung: NSPredicate) -> Double? {
        let beginn = Date()
        let treffer = app.descendants(matching: .any).matching(bedingung)
        let da = warteBis(sekunden) {
            let hoehe: CGFloat = self.app.windows.firstMatch.frame.height
            var rahmen: [CGRect] = []
            for element in treffer.allElementsBoundByIndex.prefix(8) {
                let f: CGRect = element.frame
                if f.width > 40, f.height > 10, f.minY > 100, f.maxY < hoehe { rahmen.append(f) }
            }
            guard !rahmen.isEmpty else { return false }
            let aufnahme: UIImage = XCUIScreen.main.screenshot().image
            for f in rahmen where self.rrKontrast(aufnahme, f) >= 60 { return true }
            return false
        }
        return da ? Date().timeIntervalSince(beginn) : nil
    }

    private func rrKopfPruefen(_ wo: String) throws -> String {
        var knoepfe: [XCUIElement] = []
        guard warteBis(8, { knoepfe = self.rrKopfKnoepfe(); return knoepfe.count >= 2 }) || !knoepfe.isEmpty else {
            throw Abbruch(grund: "keine Knöpfe im Kopf \(wo)")
        }
        let aufnahme = rrAufrecht(XCUIScreen.main.screenshot().image)
        var fehler: [String] = [], teile: [String] = []
        for k in knoepfe {
            // Beschriftungen mit einer Adresse kommen nie ins Log
            let verdeckt = k.label == "Neue Mail" && wo.hasPrefix("der offenen Mail")
            let name = verdeckt ? "Knopf rechts" : k.label.contains("@") ? "(Adresse)" : String(k.label.prefix(40))
            let kontrast = rrKontrast(aufnahme, k.frame)
            teile.append("«\(name)» \(rahmenText(k.frame)) Kontrast \(kontrast)")
            if !verdeckt && !k.isHittable { fehler.append("«\(name)» nicht bedienbar") }
            if kontrast < 80 { fehler.append("«\(name)» unsichtbar") }
        }
        let satz = "Kopf: " + teile.joined(separator: ", ")
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
        return satz
    }

    // MARK: Wege

    private func rrHeute() throws {
        try rrGehe("/heute")
        _ = warteBis(20) { !self.element("Heute wird geladen").exists }
        warte(1.5)
        p73Wegraeumen()
        bild("01-heute")
        let gerollt = rrRolle(260, anker: rrText("label == %@", "Dein Tag"))
        bild("01-heute-gescrollt")
        if !gerollt { throw Hinweis(grund: "Heute liess sich nicht nachweislich rollen, Bild 01-heute-gescrollt ansehen") }
    }

    private func rrChat() throws {
        try rrGehe("/chat")
        guard warteBis(20, { (self.zahl("ft") ?? -1) >= 0 }) else { throw Abbruch(grund: "Faden erscheint nicht") }
        warte(2)
        _ = rrFadenFuellen()
        // Der Faden ist da, bevor er gezeichnet ist: 02-chat war einmal ganz dunkel (Lauf 52366383679, iOS 26 dunkel)
        let erste = rrErsteNachricht(40)
        bild("02-chat")
        let wartezeit = erste.map { "erste Nachricht nach \(String(format: "%.1f", $0)) s sichtbar" } ?? "nach 40 s keine Nachricht sichtbar"
        let vorher = zahl("ft") ?? -1
        _ = rrRolle(-230, anker: web)
        bild("02-chat-gescrollt")
        let nachher = zahl("ft") ?? -1
        if abs(nachher - vorher) < 20 { throw Hinweis(grund: "Faden rollte nicht (\(vorher) auf \(nachher) px), Bild 02-chat-gescrollt ansehen; \(wartezeit)") }
        if erste == nil { throw Hinweis(grund: wartezeit) }
        throw Bestanden(grund: "\(wartezeit); Faden um \(abs(nachher - vorher)) px gerollt")
    }

    /// Sekunden, bis im Faden (zwischen Kopf und Eingabe) ein Text wirklich im Bild steht, sonst nil. Gemessen am Bild: im
    /// Baum der Elemente steht die Nachricht auch dann, wenn die Seite noch leer aussieht
    private func rrErsteNachricht(_ sekunden: TimeInterval) -> Double? {
        let beginn = Date()
        let fenster = app.windows.firstMatch.frame
        let zone = CGRect(x: 0, y: 125, width: fenster.width, height: fenster.height - 125 - 150)
        let texte = web.staticTexts.matching(NSPredicate(format: "label MATCHES %@", "(?s).{12,}"))
        let da = warteBis(sekunden) {
            let rahmen = texte.allElementsBoundByIndex.prefix(40).map { $0.frame.intersection(zone) }.filter { !$0.isNull && $0.height > 12 && $0.width > 60 }
            guard !rahmen.isEmpty else { return false }
            let aufnahme = XCUIScreen.main.screenshot().image
            return rahmen.prefix(6).contains { self.rrKontrast(aufnahme, $0) >= 60 }
        }
        return da ? Date().timeIntervalSince(beginn) : nil
    }

    /// Harte Kante neben der Tastatur: an beiden Rändern springt der Verlauf der Seite auf derselben Höhe auf eine einzige
    /// Farbe, links und rechts dieselbe (dunkel 11,11,15, hell 241,240,237). Gleiche Regel hell und dunkel, geeicht am
    /// 29.12.2026 an 23 Bildern (iOS 26.5 und 27.2). Nur ein Hinweis (Betrieb, 29.12.2026). Ist die Seite dort selbst
    /// einfarbig (Anmeldung), gibt es keine Kante zu sehen
    private func rrTastaturRand(_ feld: XCUIElement) throws -> String {
        let tastatur = app.keyboards.firstMatch.frame
        let breite = app.windows.firstMatch.frame.width
        let aufnahme = XCUIScreen.main.screenshot().image
        let oben: CGFloat = tastatur.minY - 70
        let links: [[Int]] = (0..<70).map { self.rrFarbe(aufnahme, CGPoint(x: 1.5, y: oben + CGFloat($0) + 0.5)) }
        let rechts: [[Int]] = (0..<70).map { self.rrFarbe(aufnahme, CGPoint(x: breite - 3, y: oben + CGFloat($0) + 0.5)) }
        let satz = "Feld unten \(Int(feld.frame.maxY)) pt, Tastatur ab \(Int(tastatur.minY)) pt"
        for y in 3..<63 {
            let grund: [Int] = links[y]
            let flach: Bool = (y..<(y + 6)).allSatisfy { self.farbAbstand(links[$0], grund) <= 4 && self.farbAbstand(rechts[$0], grund) <= 4 }
            guard flach, !grund.isEmpty else { continue }
            let sprung: Int = min(farbAbstand(links[y - 3], grund), farbAbstand(rechts[y - 3], grund))
            guard sprung >= 10, farbAbstand(links[y - 3], rechts[y - 3]) >= 10 else { continue }
            let farbe: String = grund.map { String($0) }.joined(separator: ",")
            throw Hinweis(grund: "harte Kante neben der Tastatur ab \(Int(oben) + y) pt, darunter einfarbig \(farbe) (\(satz))")
        }
        return satz + ", keine harte Kante"
    }
    /// Farbe eines Punkts als Rot, Grün, Blau; leer ausserhalb des Bilds
    private func rrFarbe(_ bild: UIImage, _ punkt: CGPoint) -> [Int] {
        guard let ganz = bild.cgImage, bild.size.width > 0, let raum = CGColorSpace(name: CGColorSpace.sRGB) else { return [] }
        let f: CGFloat = CGFloat(ganz.width) / bild.size.width
        let r = CGRect(x: (punkt.x * f).rounded(.down), y: (punkt.y * f).rounded(.down), width: 1, height: 1)
        guard let teil = ganz.cropping(to: r) else { return [] }
        var puffer = [UInt8](repeating: 0, count: 4)
        let gezeichnet: Bool = puffer.withUnsafeMutableBytes { speicher in
            guard let ctx = CGContext(data: speicher.baseAddress, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: raum,
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            ctx.draw(teil, in: CGRect(x: 0, y: 0, width: 1, height: 1))
            return true
        }
        return gezeichnet ? [Int(puffer[0]), Int(puffer[1]), Int(puffer[2])] : []
    }
    /// Grösster Unterschied in einem der drei Farbwerte; 999, wenn eine Farbe fehlt
    private func farbAbstand(_ a: [Int], _ b: [Int]) -> Int {
        guard a.count == 3, b.count == 3 else { return 999 }
        return max(abs(a[0] - b[0]), abs(a[1] - b[1]), abs(a[2] - b[2]))
    }

    /// Bild der Anmeldeseite, bevor etwas getippt ist. Ohne Schwärzung nur, wenn das Feld nachweislich leer ist und weder
    /// Seite noch Tastatur eine Adresse zeigt (erlaubt sind der Platzhalter und die Taste «@»). Sonst werden Felder und
    /// Adressen schwarz, die Tastatur bleibt frei. Gibt zurück, was für die Übersicht gilt.
    private func rrAnmeldeBild(_ name: String, _ eingabe: XCUIElement) throws -> String {
        let platzhalter = eingabe.placeholderValue ?? ""
        let wert = (eingabe.value as? String) ?? "?"
        let adresse = (geheim.first ?? "").lowercased()
        let mitAt = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", "@", "@")).allElementsBoundByIndex
        let fremd = mitAt.contains { el in
            guard el.exists else { return false }
            return [el.label, (el.value as? String) ?? ""].contains { t in
                t.contains("@") && t != "@" && (t != platzhalter || (!adresse.isEmpty && t.lowercased().contains(adresse)))
            }
        }
        let leer = wert.isEmpty || (!platzhalter.isEmpty && wert == platzhalter)
        let aufnahme = XCUIScreen.main.screenshot()
        var png: Data? = aufnahme.pngRepresentation
        if !leer || fremd {
            let oben = app.keyboards.firstMatch.exists ? app.keyboards.firstMatch.frame.minY : CGFloat.greatestFiniteMagnitude
            let flaechen = zugangsFlaechen().filter { $0.midY < oben }
            png = flaechen.isEmpty ? nil : geschwaerzt(aufnahme.image, flaechen)
        }
        guard let png else { throw Abbruch(grund: "Felder nicht geschwärzt, kein Bild \(name)") }
        try? png.write(to: ausgabe.appendingPathComponent("\(name)-ios-\(kennung)-\(thema).png"))
        return !leer || fremd ? "Bild \(name): Feld vom Test geschwärzt, kein Fehler der App" : "Bild \(name): Feld leer, nicht geschwärzt"
    }

    private func rrAnmeldungTastatur() throws {
        guard warteBis(45, { self.seiteGeladen() }) || ((try? starten()) != nil) else { throw Abbruch(grund: "Seite lädt nach dem Start nicht") }
        systemDialogeWeg()
        let eingabe = feld(Name.email)
        guard pfad() == "/login", eingabe.waitForExistence(timeout: 25) else { throw Abbruch(grund: "Anmeldeseite erscheint nicht") }
        warte(1.5)
        rrTastaturZu()
        let ohne = try rrAnmeldeBild("18-anmeldung", eingabe)
        try tippe(eingabe, "Feld E-Mail")
        if !app.keyboards.firstMatch.waitForExistence(timeout: 8) { try tippe(feld(Name.email), "Feld E-Mail") }
        try warteAufTastatur("Feld E-Mail")
        warte(1.5)
        let mit = try rrAnmeldeBild("18-anmeldung-tastatur", eingabe)
        throw Bestanden(grund: "\(ohne). \(mit). \(try rrTastaturRand(eingabe))")
    }

    /// Blatt «Neue E-Mail» (Postfach nachgestellt) mit offener Tastatur. Nichts wird getippt, nichts gesendet.
    private func rrNeueMailTastatur() throws {
        try rrGehe("/mail")
        try tippe(element("Neue Mail", in: app), "Knopf «Neue Mail»", sekunden: 20)
        // Das Suchfeld der Liste ist auch ein Textfeld: es zählt nicht, und «Senden» gibt es nur im Blatt
        let imBlatt = { self.textEingaben().first { $0.isHittable && !$0.label.hasPrefix("In Mail suchen") && !($0.placeholderValue ?? "").hasPrefix("In Mail suchen") } }
        guard warteBis(12, { self.knopf("Senden").exists && imBlatt() != nil }), let erstes = imBlatt() else {
            bild("19-neue-mail-tastatur")
            throw Abbruch(grund: "Blatt «Neue E-Mail» öffnet nicht")
        }
        if !app.keyboards.firstMatch.exists { try tippe(erstes, "erstes Feld in «Neue E-Mail»") }
        try warteAufTastatur("Neue E-Mail")
        warte(1.5)
        bild("19-neue-mail-tastatur")
        throw Bestanden(grund: try rrTastaturRand(erstes))
    }

    private func rrChatTastatur() throws {
        try rrGehe("/chat")
        let eingabe = feld(Name.eingabe)
        try tippe(eingabe, "Eingabefeld im Chat", sekunden: 20)
        try warteAufTastatur("Eingabefeld im Chat")
        // Zwei Bilder: gleich nach der Tastatur schiebt die Seite ihr Feld manchmal erst noch hoch (langsamer Mac)
        bild("03-chat-tastatur")
        warte(5)
        bild("03-chat-tastatur-5s")
        try ueberTastatur(eingabe, "Eingabefeld im Chat")
        throw Bestanden(grund: try rrTastaturRand(eingabe))
    }

    private func rrGespraech() throws {
        try rrGehe("/chat")
        try tippe(element(Name.anrufStarten, typ: .button, in: web), "Sprachgespräch starten", sekunden: 20)
        warte(1)
        systemDialogeWeg()
        let beenden = element(Name.anrufBeenden, beginnt: true, in: app)
        guard beenden.waitForExistence(timeout: 12) else { throw Abbruch(grund: "nachgestelltes Gespräch beginnt nicht") }
        warte(3)
        try tippe(beenden, "Gespräch beenden")
        let weg = warteBis(10) { !beenden.exists }
        warte(1.5)
        bild("04-chat-nach-gespraech")
        guard weg else { throw Abbruch(grund: "Leiste des Gesprächs steht nach dem Beenden noch") }
    }

    /// «Zurück», «+» und Apples Leiste auf To-dos, je einzeln (bedienbar und zu sehen). Die Übersicht liest diesen Satz.
    /// Die Leiste zählt nicht als Fehler: Die Seite selbst meldet mit data-m2-ohne-leiste (Sonde «ol»), dass sie weg soll.
    private func rrTodosKopf() -> (satz: String, fehler: [String]) {
        _ = warteBis(6) { self.treffbar(self.label("label BEGINSWITH %@", "Zurück")) != nil }
        let aufnahme = XCUIScreen.main.screenshot().image
        let da = { (el: XCUIElement?) -> Bool in el.map { self.rrKontrast(aufnahme, $0.frame) >= 80 } ?? false }
        let zurueck = da(treffbar(label("label BEGINSWITH %@", "Zurück")))
        let plus = da(treffbar(label("label BEGINSWITH %@", "Neues To-do")))
        let leiste = leisteLesen().sichtbar
        let wort = { (b: Bool) in b ? "da" : "fehlt" }
        return ("To-dos: Zurück \(wort(zurueck)), Plus \(wort(plus)), Leiste \(wort(leiste))\(zahl("ol") == 1 ? " (von der Seite so verlangt)" : "")",
                (zurueck ? [] : ["«Zurück» fehlt"]) + (plus ? [] : ["«+» fehlt"]))
    }

    /// Fehler vom 28.12.2026: auf To-dos, aus dem Chat geöffnet, fehlte «Zurück»
    private func rrTodos(_ mal: String = "") throws {
        try rrGehe("/heute")
        let chat = tabKnopf("Chat")
        try tippe(chat, "Tab Chat", sekunden: 15)
        guard warteAufPfad("/team", 12) else { throw Abbruch(grund: "Tab «Chat» öffnet die Chat-Liste nicht (Pfad \(pfad()))") }
        warte(1.5)
        p73Wegraeumen()
        // Ab 0.9.61 steht «To-dos» nicht mehr in der Chat-Liste, sondern als Kachel auf Heute
        let ausChat = warteAufElement(6, label("label BEGINSWITH %@", "To-dos"))
        if ausChat == nil { try rrGehe("/heute"); warte(1.5) }
        guard let zeile = ausChat ?? warteAufElement(12, label("label BEGINSWITH %@", "To-dos")) else {
            throw Abbruch(grund: "«To-dos» fehlt in der Chat-Liste und auf Heute")
        }
        sichtbarMachen(zeile)
        try tippe(zeile, "«To-dos»")
        // Lauf 52361371178: nach dem Tipp blieb die App auf /heute, die Kachel war unsichtbar. Ein zweiter Tipp trennt
        // einen verlorenen Tipp von einer hängenden App.
        if !warteAufPfad("/aufgaben", 12) {
            bild("05-todos-haengt\(mal)")
            let stand = "nach dem Tipp 12 s auf \(pfad())"
            guard zeile.exists else { throw Abbruch(grund: "To-dos öffnen nicht (\(stand), «To-dos» ist weg)") }
            zeile.tap()
            let zweiter = warteAufPfad("/aufgaben", 12)
            throw Abbruch(grund: "To-dos öffnen nicht (\(stand), zweiter Tipp \(zweiter ? "öffnet" : "öffnet auch nicht"))")
        }
        warte(2)
        p73Wegraeumen()
        bild("05-todos-aus-chat\(mal)")
        let kopf = rrTodosKopf()
        guard let zurueck = warteAufTreffer(8, label("label BEGINSWITH %@", "Zurück")) else {
            throw Abbruch(grund: "kein bedienbares «Zurück» auf To-dos (\(kopf.satz))")
        }
        let name = zurueck.label, rahmen = rahmenText(zurueck.frame)
        zurueck.tap()
        let ziele = ausChat == nil ? ["/heute"] : ["/team", "/chat"]
        let da = warteBis(12) { ziele.contains(self.pfad()) }
        warte(1.5)
        bild("05-todos-zurueck\(mal)")
        guard da else { throw Abbruch(grund: "«\(name)» führt nach \(pfad()) statt nach \(ziele[0]) (\(kopf.satz))") }
        let satz = "«\(name)» (\(rahmen)) führt nach \(pfad()). \(kopf.satz)"
        if !kopf.fehler.isEmpty { throw Abbruch(grund: kopf.fehler.joined(separator: ", ") + " (\(satz))") }
        if ausChat == nil { throw Hinweis(grund: "«To-dos» steht nicht in der Chat-Liste, über die Kachel auf Heute geöffnet; \(satz)") }
        throw Bestanden(grund: satz)
    }

    /// Derselbe Fehler auf dem Weg, der ihn auslöste: aus dem offenen Gespräch über /dashboard/todo, eine Weiterleitung in
    /// der Seite ohne Neuladen. Ihr Platzhalter löschte beim Abbau den nativen Kopf von /aufgaben, «Zurück» fehlte.
    private func rrTodosAusGespraech(_ mal: String = "") throws {
        try rrGehe("/chat")
        guard warteBis(20, { (self.zahl("ft") ?? -1) >= 0 }) else { throw Abbruch(grund: "Faden erscheint nicht") }
        warte(2)
        guard let url = URL(string: "spacemedia://oeffne?pfad=/dashboard/todo") else { throw Abbruch(grund: "Link ungültig") }
        let ladung = zahl("ld") ?? -1
        app.open(url)
        guard warteAufPfad("/aufgaben", 15) else { throw Abbruch(grund: "/dashboard/todo führt nicht auf To-dos (Pfad \(pfad()))") }
        warte(3)
        bild("05-todos-aus-gespraech\(mal)")
        let kopf = rrTodosKopf()
        let neuGeladen = (zahl("ld") ?? -2) != ladung
        let gefunden = warteAufTreffer(8, label("label BEGINSWITH %@", "Zurück"))
        let art = (neuGeladen ? "Seite neu geladen, der Fehler zeigt sich so nicht" : "ohne Neuladen") + ". " + kopf.satz
        guard let zurueck = gefunden else { throw Abbruch(grund: "kein bedienbares «Zurück» auf To-dos (\(art))") }
        let name = zurueck.label
        zurueck.tap()
        guard warteBis(12, { ["/team", "/chat"].contains(self.pfad()) }) else {
            throw Abbruch(grund: "«\(name)» führt nach \(pfad()) statt in den Chat (\(art))")
        }
        if !kopf.fehler.isEmpty { throw Abbruch(grund: kopf.fehler.joined(separator: ", ") + " (\(art))") }
        if neuGeladen { throw Hinweis(grund: "«\(name)» führt nach \(pfad()), aber \(art)") }
        throw Bestanden(grund: "«\(name)» führt nach \(pfad()) (\(art))")
    }

    /// Fehler vom 28.12.2026: dunkle Flecken statt Knöpfen im Kopf der Mail
    private func rrMailListe() throws {
        try rrGehe("/mail")
        let anker = rrText("label CONTAINS %@", "Messestand Bern")
        guard anker.waitForExistence(timeout: 25) else { throw Abbruch(grund: "nachgestellte Mail fehlt in der Liste") }
        warte(1.5)
        bild("06-mail-liste")
        // erst beide Bilder, dann das Urteil
        let kopf = Result { try self.rrKopfPruefen("der Mail-Liste") }
        let gerollt = rrRolle(300, anker: anker)
        bild("06-mail-liste-gescrollt")
        let satz = try kopf.get()
        if !gerollt { throw Hinweis(grund: "Liste rollte nicht nachweislich; \(satz)") }
        throw Bestanden(grund: satz)
    }

    /// `film`: das Öffnen als Film, eine Bildfolge verpasst den Übergang (Lauf 52369031214)
    private func rrMailOeffnen(_ betreff: String = "Messestand Bern", film: String? = nil) throws {
        try rrGehe("/mail")
        guard let zeile = warteAufTreffer(25, label("label CONTAINS %@", betreff), abY: 100) else {
            throw Abbruch(grund: "nachgestellte Mail fehlt in der Liste")
        }
        if let film { _ = rrFilmAn(film) }
        defer { if let film { rrFilmAus(film) } }
        zeile.tap()
        guard warteAufTreffer(15, label("label ENDSWITH %@", "zu dieser Mail")) != nil else { throw Abbruch(grund: "die Mail öffnet nicht") }
        warte(2)
    }

    /// nil, wenn der Text der Mail gezeichnet ist. Lauf 52369031214, iOS neu hell: im Baum stand er, im Bild fehlte er
    private func rrMailTextDa(_ anfang: String) -> String? {
        let el = rrText("label BEGINSWITH %@", anfang)
        guard el.waitForExistence(timeout: 6) else { return Self.textUnlesbar }
        let kontrast = rrKontrast(XCUIScreen.main.screenshot().image, el.frame)
        return kontrast >= 0 && kontrast < 60 ? "Text der Mail fehlt im Bild (Kontrast \(kontrast))" : nil
    }

    private func rrMailOffen() throws {
        try rrMailOeffnen(film: "07-mail-oeffnet")
        bild("07-mail-offen")
        let text = rrMailTextDa("Hoi Lea")
        let satz = try rrKopfPruefen("der offenen Mail")
        // Auf iOS 27 fehlt der Text der Mail manchmal in der Bedienungshilfe, im Bild steht er (Lauf 52393615724): das Bild entscheidet
        if text == Self.textUnlesbar { throw Hinweis(grund: "\(Self.textUnlesbar), Bild 07-mail-offen ansehen (\(satz))") }
        if let text { throw Abbruch(grund: "\(text) (\(satz))") }
        throw Bestanden(grund: satz)
    }

    /// Lange Mail: der Text rollt unter Kopf und Leiste durch
    private func rrMailLang() throws {
        try rrMailOeffnen("Sandra Meier")
        bild("23-mail-lang")
        let text = rrMailTextDa("Hallo Lea")
        let gerollt = rrRolle(330, anker: rrText("label BEGINSWITH %@", "Absatz 5 (erfunden)"))
        bild("23-mail-lang-gescrollt")
        let satz = try rrKopfPruefen("der offenen Mail, gerollt")
        if text == Self.textUnlesbar { throw Hinweis(grund: "\(Self.textUnlesbar), Bild 23-mail-lang ansehen (\(satz))") }
        if let text { throw Abbruch(grund: "\(text) (\(satz))") }
        if !gerollt { throw Hinweis(grund: "Mail rollte nicht nachweislich; \(satz)") }
        throw Bestanden(grund: satz)
    }

    /// Offene Mail im Querformat, danach wieder hoch: steht die Seite dann richtig?
    private func rrMailQuer() throws {
        if treffbar(label("label ENDSWITH %@", "zu dieser Mail")) == nil { try rrMailOeffnen() }
        _ = rrRolle(-300, anker: app)
        defer { XCUIDevice.shared.orientation = .portrait }
        // Nach dem Drehen drei Bilder ohne jede Berührung und ohne Abfrage dazwischen: auf iOS 26 hell stand die Seite im ersten
        // Bild fast leer (Lauf 52387306969). Kommt der Inhalt von selbst?
        let drehen = Date()
        XCUIDevice.shared.orientation = .landscapeLeft
        var quer: [(soll: Int, zeit: TimeInterval, bild: XCUIScreenshot)] = []
        for s in [1, 3, 6] {
            let rest = Double(s) - Date().timeIntervalSince(drehen)
            if rest > 0 { Thread.sleep(forTimeInterval: rest) }
            let zeit = Date().timeIntervalSince(drehen)
            quer.append((s, zeit, XCUIScreen.main.screenshot()))
        }
        let flaechen = adressFlaechen()
        for q in quer {
            let png = flaechen.isEmpty ? q.bild.pngRepresentation : geschwaerzt(q.bild.image, flaechen)
            try? png?.write(to: ausgabe.appendingPathComponent("22-mail-quer-\(q.soll)s-ios-\(kennung)-\(thema).png"))
        }
        guard warteBis(10, { let f = self.app.windows.firstMatch.frame; return f.width > f.height }) else {
            throw Abbruch(grund: "App dreht nicht ins Querformat")
        }
        let zweiKnoepfe: [CGRect] = rrKopfKnoepfe().map { $0.frame }
        var stationen: [String] = []
        var querLeer = !zweiKnoepfe.isEmpty
        for q in quer {
            let b: UIImage = rrAufrecht(q.bild.image)
            let kontraste: [String] = zweiKnoepfe.map { String(self.rrKontrast(b, $0)) }
            if (kontraste.compactMap { Int($0) }.max() ?? 0) >= 60 { querLeer = false }
            let zeit = String(format: "%.1f", q.zeit)
            stationen.append("\(zeit) s Kontrast \(kontraste.joined(separator: " und "))")
        }
        let verlauf = "nach dem Drehen ohne Berührung: " + stationen.joined(separator: ", ")
        let kopf = Result { try self.rrKopfPruefen("der offenen Mail im Querformat") }
        _ = rrRolle(110, anker: app)
        bild("22-mail-quer-gescrollt")
        XCUIDevice.shared.orientation = .portrait
        _ = warteBis(10) { let f = self.app.windows.firstMatch.frame; return f.height > f.width }
        // Die Bilder entscheiden: im Lauf 52392316445 waren alle drei falsch, die spätere Abfrage aber wieder richtig
        var zurueck: [UIImage] = []
        for (pause, name) in [(2.0, "22-mail-quer-zurueck"), (2.0, "22-mail-quer-zurueck-2s"), (3.0, "22-mail-quer-zurueck-5s")] {
            warte(pause)
            zurueck.append(XCUIScreen.main.screenshot().image)
            bild(name)
        }
        let breite = app.windows.firstMatch.frame.width
        let knopf = treffbar(label("label == %@", "Antworten"))?.frame ?? .zero
        let hochkant: [Int] = knopf.width > 0 ? zurueck.map { self.rrKontrast($0, knopf) } : []
        let hochkantSatz: String = hochkant.map { String($0) }.joined(separator: ", ")
        var satz: String
        do { satz = try kopf.get() + "; " + verlauf } catch let a as Abbruch { throw Abbruch(grund: a.grund + "; " + verlauf) }
        satz += "; nach dem Zurückdrehen Kontrast von «Antworten» an seinem Platz: " + hochkantSatz
        guard knopf.width > 0, knopf.minX >= 0, knopf.maxX <= breite else {
            throw Abbruch(grund: "nach dem Zurückdrehen steht die Seite nach 7 s falsch («Antworten» \(rahmenText(knopf)); \(satz))")
        }
        if let letzter = hochkant.last, letzter < 60 { throw Abbruch(grund: "nach dem Zurückdrehen zeigt auch das letzte Bild die Seite falsch (\(satz))") }
        if querLeer { throw Hinweis(grund: "im Querformat fehlen die Kopf-Knöpfe in allen drei Bildern ohne Berührung (\(satz))") }
        throw Bestanden(grund: "nach dem Zurückdrehen richtig; \(satz)")
    }

    /// Ein Durchgang der Gegenprobe «Text der offenen Mail fehlt»: App neu starten, Mail antippen, Bild nach 2 und nach 7 s.
    /// Dazwischen keine Abfrage, sie könnte ein neues Zeichnen auslösen. Welche Adresse, bestimmt rundgang-release.sh.
    private func gegenprobe(_ marke: String, email: String, passwort: String) {
        _ = warteBis(60) { self.seiteGeladen() }
        warte(3)
        if pfad() == "/login" || !seiteGeladen() {
            weg("00", "anmelden-\(marke)") { try self.p73Anmelden(email: email, passwort: passwort) }
            if zugangSichtbar { app.terminate(); return }
        } else {
            zugangSichtbar = false
        }
        weg("61", "mailtext-\(marke)") { try self.rrMailtextDurchgang("61-\(marke)") }
        app.terminate()
    }

    /// Auf Wunsch: dieselbe Mail dreimal öffnen, jedes Mal nach einem Neustart der App
    private func rrMailDreimal(_ mal: Int) throws {
        try mitArgumenten(["-RundgangMailtext"]) { try self.rrMailtextDurchgang("56-mail-\(mal)") }
    }

    private func rrMailtextDurchgang(_ name: String) throws {
        do {
            try self.neuStarten("/mail")
            self.systemDialogeWeg()
            self.p73Wegraeumen()
            guard let zeile = self.warteAufTreffer(30, self.label("label CONTAINS %@", "Messestand Bern"), abY: 100) else {
                throw Abbruch(grund: "nachgestellte Mail fehlt in der Liste")
            }
            self.warte(1)
            zeile.tap()
            let tipp = Date()
            self.warte(2)
            let frueh = XCUIScreen.main.screenshot(), t1 = Date().timeIntervalSince(tipp)
            self.warte(max(0.1, 7 - Date().timeIntervalSince(tipp)))
            let spaet = XCUIScreen.main.screenshot(), t2 = Date().timeIntervalSince(tipp)
            let wert = self.sonde()["mt"] as? [String: Any] ?? [:]
            let flaechen = self.adressFlaechen()
            let ablegen = { (a: XCUIScreenshot, datei: String) in
                let png = flaechen.isEmpty ? a.pngRepresentation : self.geschwaerzt(a.image, flaechen)
                try? png?.write(to: self.ausgabe.appendingPathComponent("\(datei)-ios-\(self.kennung)-\(self.thema).png"))
            }
            ablegen(frueh, "\(name)-2s")
            ablegen(spaet, "\(name)-7s")
            let el = self.rrText("label BEGINSWITH %@", "Hoi Lea")
            let rahmen = el.waitForExistence(timeout: 5) ? el.frame : .zero
            let da = { (a: XCUIScreenshot) -> Int in rahmen.width > 0 ? self.rrKontrast(a.image, rahmen) : -1 }
            let k1 = da(frueh), k2 = da(spaet)
            let wort = { (k: Int) in k < 0 ? "nicht messbar" : k >= 60 ? "ja" : "nein" }
            var satz = "Stand \(wert["vs"] ?? "?") auf \(wert["ho"] ?? "?"); Text sichtbar nach \(String(format: "%.1f", t1)) s \(wort(k1)) (Kontrast \(k1)), "
                + "nach \(String(format: "%.1f", t2)) s \(wort(k2)) (Kontrast \(k2))"
            if k1 < 60 || k2 < 60 {
                _ = self.rrRolle(150, anker: self.app)
                self.bild("\(name)-gerollt")
            }
            let namen = ["da", "tl", "dh", "sh", "so", "an", "rs", "fa", "k"]
            satz += "; " + namen.map { "\($0)=\(wert[$0] ?? "-")" }.joined(separator: "; ")
            if k1 < 60 || k2 < 60 { throw Hinweis(grund: satz) }
            throw Bestanden(grund: satz)
        }
    }

    private func rrMailAntwort() throws {
        if treffbar(label("label ENDSWITH %@", "zu dieser Mail")) == nil { try rrMailOeffnen() }
        guard let antworten = warteAufTreffer(8, label("label BEGINSWITH %@", "Antwort")) else { throw Abbruch(grund: "Knopf «Antworten» fehlt") }
        let name = antworten.label
        // Ein Suchfeld der Liste hinter der Mail zählt nicht: gesucht ist ein Feld, das vorher nicht da war
        let vorher = textEingaben().filter { $0.isHittable }.map { $0.frame }
        antworten.tap()
        let tipp = Date()
        // Erst das Blatt, dann das Bild: auf einem langsamen Mac zeigte es sonst noch die Mail (Lauf 52355612146)
        let offen = warteBis(20) { self.textEingaben().contains { $0.isHittable && !vorher.contains($0.frame) } }
        let dauer = String(format: "%.1f", Date().timeIntervalSince(tipp))
        warte(2.5)
        bild("08-mail-antwort")
        guard offen else { throw Hinweis(grund: "«\(name.prefix(30))»: nach 20 s kein Blatt mit Textfeld sichtbar, Bild 08-mail-antwort ansehen") }
        throw Bestanden(grund: "über «\(name.prefix(30))», Textfeld nach \(dauer) s sichtbar")
    }

    private func rrDateien() throws {
        try rrGehe("/dateien")
        warte(3)
        bild("09-dateien")
    }

    /// Blatt des runden Knopfs, «Sprechen» mit stillem Mikrofon; danach «Verwerfen», nie «Senden»
    private func rrSprachBlatt() throws {
        try rrGehe("/heute")
        try tippe(tabKnopf(Name.runderKnopf), "Runder Knopf", sekunden: 15)
        guard let sprechen = warteAufTreffer(8, label("label == %@", "Sprechen")) else {
            bild("10-sprach-blatt")
            throw Abbruch(grund: "«Sprechen» fehlt im Blatt des runden Knopfs")
        }
        sprechen.tap()
        let hoert = warteBis(10) { self.treffbar(self.label("label BEGINSWITH %@", "Ich höre zu")) != nil }
        warte(1.5)
        bild("10-sprach-blatt")
        treffbar(label("label == %@", "Verwerfen"))?.tap()
        warte(1)
        guard hoert else { throw Abbruch(grund: "«Ich höre zu» erschien nicht") }
    }

    private func rrModell() throws {
        try rrGehe("/chat")
        try tippe(element(Name.plus, beginnt: true, in: web), "Plus im Eingabefeld", sekunden: 20)
        warte(0.8)
        try tippe(element(Name.modell, beginnt: true, in: web, ausser: Name.plus), "Eintrag Modell")
        warte(1.5)
        bild("11-modell")
        guard gewaehlteModelle() == 1 else { throw Hinweis(grund: "Haken bei \(gewaehlteModelle()) Modellen statt einem") }
    }

    private func rrKonto() throws {
        try rrGehe("/heute")
        try spEinstellungen()
        warte(1.5)
    }

    private func rrEinstellungen() throws {
        try rrKonto()
        bild("12-einstellungen")
    }

    private func rrKalender() throws {
        try rrGehe("/calendar")
        let anker = rrText("label CONTAINS %@", "(erfunden)")
        guard anker.waitForExistence(timeout: 25) else {
            bild("13-kalender")
            throw Abbruch(grund: "nachgestellte Termine fehlen im Kalender")
        }
        warte(1.5)
        bild("13-kalender")
        let kopf = Result { try self.rrKopfPruefen("des Kalenders") }
        let gerollt = rrRolle(280, anker: anker)
        bild("13-kalender-gescrollt")
        let satz = try kopf.get()
        if !gerollt { throw Hinweis(grund: "Kalender rollte nicht nachweislich; \(satz)") }
        throw Bestanden(grund: satz)
    }

    private func rrSitzung() throws {
        try rrGehe("/sitzungen")
        warte(3)
        bild("14-sitzung")
    }

    /// Seite der Aufträge: Einstellungen, Zeile «Automatisch»
    private func rrAuftraege() throws {
        try rrKonto()
        guard let zeile = warteAufElement(8, label("label BEGINSWITH %@", "Automatisch")) else { throw Abbruch(grund: "Zeile «Automatisch» in den Einstellungen fehlt") }
        sichtbarMachen(zeile)
        try tippe(zeile, "Zeile Automatisch")
        // Der Pfad wechselt vor dem Inhalt: warten, bis Heute wirklich weg ist
        let gewechselt = warteAufPfad("/auftraege", 15) && warteBis(20) { !self.rrText("label == %@", "Dein Tag").exists }
        // Im Lauf 52366383679 zeigte das Bild noch das Konto-Blatt: warten, bis Text der Seite im Bild steht und das Blatt weg ist
        let weg = warteBis(20) { !self.rrText("label BEGINSWITH %@", "Datenschutz und KI").exists }
        let inhalt = rrImBild(30, NSPredicate(format: "label BEGINSWITH %@ OR label BEGINSWITH %@", "Was soll regelmässig", "Oder mit einer Vorlage"))
        warte(1)
        bild("15-auftraege")
        guard gewechselt else { throw Abbruch(grund: "Seite der Aufträge erscheint nicht (Pfad \(pfad()))") }
        guard weg, let inhalt else { throw Hinweis(grund: "Inhalt der Aufträge nach 30 s nicht im Bild oder das Konto-Blatt steht noch, Bild 15-auftraege ansehen") }
        throw Bestanden(grund: "Pfad \(pfad()), Inhalt nach \(String(format: "%.1f", inhalt)) s sichtbar")
    }

    /// Blatt «Neues To-do» auf und zu, als Film (rundgang-release.sh nimmt auf). Nichts wird angelegt.
    private func rrNeuesTodo() throws {
        try rrGehe("/aufgaben")
        warte(1.5)
        let film = rrFilmAn("16-neues-todo")
        defer { rrFilmAus("16-neues-todo") }
        let offen = { self.textEingaben().contains { $0.isHittable } }
        try tippe(element("Neues To-do", in: app), "Knopf Neues To-do", sekunden: 12)
        guard warteBis(8, offen) else { throw Abbruch(grund: "Blatt «Neues To-do» öffnet nicht") }
        _ = warteBis(8) { self.app.keyboards.firstMatch.exists }
        // Das Textfeld ist bedienbar, bevor das Blatt gezeichnet ist (Lauf 52366383679, iOS 26 hell: leerer Rahmen)
        let inhalt = rrImBild(20, NSPredicate(format: "label == %@ OR label == %@", "An einen Bot geben", "Hinzufügen"))
        warte(1)
        bild("16-neues-todo")
        guard let zu = blattKopf() ?? treffbar(NSPredicate(format: "label IN %@", Name.schliessen as NSArray)) else {
            throw Abbruch(grund: "kein Schliessen am Blatt «Neues To-do»")
        }
        zu.tap()
        let geschlossen = warteBis(8) { !offen() }
        warte(1.5)
        guard geschlossen else { throw Abbruch(grund: "Blatt «Neues To-do» geht nicht zu") }
        guard let inhalt else { throw Hinweis(grund: "Inhalt des Blatts nach 20 s nicht im Bild, Bild 16-neues-todo ansehen") }
        guard film else { throw Hinweis(grund: "Film lief nicht an") }
        throw Bestanden(grund: "Inhalt nach \(String(format: "%.1f", inhalt)) s sichtbar")
    }

    /// Wörterbuch: am Handy im Konto-Blatt unter «Firma und Team», zweite Zeile. Nichts wird eingetragen.
    private func rrWoerterbuch() throws {
        try rrKonto()
        guard let firma = warteAufTreffer(8, label("label BEGINSWITH %@", "Firma und Team"), abY: 140) else {
            throw Abbruch(grund: "Zeile «Firma und Team» in den Einstellungen fehlt")
        }
        firma.tap()
        let zeile = warteAufTreffer(15, label("label BEGINSWITH %@", "Wörterbuch"), abY: 100)
        warte(1.5)
        bild("21-woerterbuch-menue")
        guard let zeile else { throw Abbruch(grund: "«Wörterbuch» fehlt unter «Firma und Team»") }
        zeile.tap()
        // «Firmenformat» steht nur in der Liste darüber: ist es weg, steht das Wörterbuch
        let offen = warteBis(15) { self.treffbar(self.label("label BEGINSWITH %@", "Firmenformat")) == nil }
        warte(2)
        bild("21-woerterbuch")
        guard offen, element("Wörterbuch", beginnt: true, in: app).exists else { throw Abbruch(grund: "«Wörterbuch» öffnet nicht") }
    }

    /// «Neuer Chat» im Blatt hinter dem Namen des Bots. Leert den Faden des Testkontos, darum der letzte Weg: danach füllt
    /// die feste Antwort der Sonde ihn wieder, damit andere Läufe und der nächste Lauf einen Faden mit Inhalt finden.
    private func rrNeuerChat() throws {
        try rrGehe("/chat")
        guard p93Knopf().waitForExistence(timeout: 20) else { throw Abbruch(grund: "Name des Bots im Kopf fehlt") }
        p93Knopf().tap()
        let neu = warteAufTreffer(8, label("label BEGINSWITH %@", Name.neuerChat))
        warte(1)
        bild("20-neuer-chat-blatt")
        guard let neu else { throw Abbruch(grund: "«Neuer Chat» fehlt im Blatt hinter dem Namen des Bots") }
        neu.tap()
        let leer = warteBis(12) { (self.zahl("lz") ?? 0) > 0 }
        warte(1.5)
        bild("20-neuer-chat")
        let gefuellt = rrFadenFuellen()
        guard leer else { throw Abbruch(grund: "nach «Neuer Chat» steht kein leerer Chat") }
        guard gefuellt else { throw Hinweis(grund: "Faden danach nicht wieder gefüllt, der nächste Lauf füllt ihn selbst") }
    }

    /// Leerer Chat: eine Nachricht mit fester, langer Antwort der Sonde (kein Modell), dann ist wieder etwas zu rollen
    private func rrFadenFuellen() -> Bool {
        guard (zahl("lz") ?? 0) > 0, let vorher = zahl("an") else { return true }
        do {
            let eingabe = feld(Name.eingabe)
            try tippe(eingabe, "Eingabefeld")
            try warteAufTastatur("Eingabefeld")
            eingabe.typeText("Rundgang Fall lang: neuer Chat")
            try tippe(element(Name.senden, typ: .button, in: web), "Knopf Senden")
        } catch { return false }
        let fertig = warteBis(6) { (self.zahl("an") ?? 0) > vorher } && warteBis(45) { self.zahl("al") == 0 }
        warte(1.5)
        rrTastaturZu()
        return fertig
    }

    /// Gegenprobe der Grenze «kein Modell-Lauf, nichts gesendet»: Aufrufe, die den Server wirklich erreichten
    private func rrNichtsGesendet() throws {
        let hm = zahl("hm") ?? -1
        let hinaus = (sonde()["hl"] as? String) ?? "?"
        guard hm == 0 else { throw Abbruch(grund: "an Modell-Wege hinaus: \(hm)×; Aufrufe: \(hinaus)") }
        throw Bestanden(grund: "Modell-Wege hinaus 0×; Schreibaufrufe: \(hinaus.isEmpty ? "keine" : hinaus)")
    }
}

// MARK: - Offene Mail als Schub (Auftrag 28.12.2026, Zweig handy-mail-schub der Web-App)

/// Wege 31 bis 37, nur auf Wunsch (RUNDGANG_WEGE). Gemessen wird in der Seite, Bild für Bild (Sonde, -RundgangSchub).
extension RundgangUITests {

    private func sb() -> [String: Any] { sonde()["sb"] as? [String: Any] ?? [:] }
    private func sbZahl(_ k: String) -> Int { (sb()[k] as? NSNumber)?.intValue ?? -1 }

    /// Die letzte Bewegung der Mail, als Zahlen und als Satz
    private func sbLetzte() -> (von: Int, max: Int, ende: String, satz: String) {
        guard let m = (sb()["m"] as? [[String: Any]])?.last else { return (-1, -1, "keine", "keine Bewegung gemessen") }
        let z = { (k: String) in (m[k] as? NSNumber)?.intValue ?? -1 }
        let ende = m["e"] as? String ?? "?"
        return (z("von"), z("max"), ende, "von \(z("von")) über \(z("max")) px, \(ende), \(z("ms")) ms, \(z("n")) Bilder, grösste Lücke \(z("lu")) ms, "
            + "über 34 ms \(z("l"))x, grösster Sprung \(z("sp")) px, Liste \(z("li")) px")
    }

    /// Mail offen oder zu, und nichts bewegt sich mehr. Zweimal gelesen: die Sonde misst nur alle 0,5 s
    private func sbSteht(_ offen: Bool, _ sekunden: TimeInterval = 10) -> Bool {
        let ruhe = { self.sbZahl("v") == (offen ? 1 : 0) && self.sbZahl("b") == 0 }
        guard warteBis(sekunden, ruhe) else { return false }
        warte(1.2)
        return ruhe()
    }

    private func rrMailListeBereit() throws {
        try rrGehe("/mail")
        if sbZahl("v") == 1, let zu = treffbar(label("label == %@", "Zurück zur Liste")) { zu.tap() }
        guard rrText("label CONTAINS %@", "Messestand Bern").waitForExistence(timeout: 25) else { throw Abbruch(grund: "nachgestellte Mail fehlt in der Liste") }
        guard warteBis(8, { self.sbZahl("v") == 0 }) else { throw Abbruch(grund: "Messung des Schubs fehlt oder die Mail bleibt offen (\(sb()))") }
        warte(1)
    }

    private func rrSchubAuf(_ betreff: String) throws {
        guard let zeile = warteAufTreffer(15, label("label CONTAINS %@", betreff), abY: 125) else { throw Abbruch(grund: "Zeile «\(betreff)» fehlt in der Liste") }
        zeile.tap()
        guard sbSteht(true, 15) else { throw Abbruch(grund: "«\(betreff)» öffnet nicht") }
        warte(1)
    }

    /// Finger vom linken Rand (6 pt) nach rechts, auf halber Höhe; `anteil` der Breite, `tempo` in pt/s
    private func rrVomRand(_ anteil: CGFloat, tempo: CGFloat, halten: TimeInterval) {
        let fenster = app.windows.firstMatch
        let f = fenster.frame
        let start = fenster.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 6, dy: f.height * 0.5))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: f.width * anteil, dy: 0)),
                    withVelocity: XCUIGestureVelocity(rawValue: tempo), thenHoldForDuration: halten)
    }

    /// Einmal vom Rand ziehen und prüfen, ob die Mail danach steht oder zu ist und die Seite in Mail bleibt
    private func rrZug(_ was: String, _ anteil: CGFloat, tempo: CGFloat, halten: TimeInterval, zu: Bool, bild name: String) -> (satz: String, fehler: String?) {
        let vorher = sbZahl("n")
        rrVomRand(anteil, tempo: tempo, halten: halten)
        let richtig = sbSteht(!zu, 6)
        bild(name)
        let m = sbLetzte()
        var fehler: [String] = []
        if sbZahl("n") <= vorher { fehler.append("die Mail folgte dem Finger nicht") }
        if !richtig { fehler.append(zu ? "schliesst nicht" : "bleibt nicht offen") }
        if pfad() != "/mail" { fehler.append("Seite danach \(pfad())") }
        return ("\(was): \(m.satz)", fehler.isEmpty ? nil : "\(was): " + fehler.joined(separator: ", "))
    }

    private func rrDreiZuege(_ vorsatz: String, _ betreff: String) throws -> String {
        var alle = [rrZug("langsam unter der Hälfte", 0.38, tempo: 220, halten: 0.4, zu: false, bild: "\(vorsatz)-unter-haelfte")]
        if sbZahl("v") != 1 { try rrSchubAuf(betreff) }
        alle.append(rrZug("langsam über der Hälfte", 0.75, tempo: 220, halten: 0.4, zu: true, bild: "\(vorsatz)-ueber-haelfte"))
        if sbZahl("v") != 1 { try rrSchubAuf(betreff) }
        alle.append(rrZug("kurzer schneller Wisch", 0.3, tempo: 1500, halten: 0, zu: true, bild: "\(vorsatz)-wisch"))
        let satz = alle.map { $0.satz }.joined(separator: "; ")
        let fehler = alle.compactMap { $0.fehler }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(satz))") }
        return satz
    }

    /// 1: antippen und «‹», die Liste steht danach an derselben Stelle
    private func rrSchubTippen() throws {
        try rrMailListeBereit()
        _ = rrRolle(260, anker: rrText("label CONTAINS %@", "Messestand Bern"))
        warte(1)
        // Ein Zug kann ins Leere gehen (iOS 26 hell, 29.12.2026): dann nochmals
        if treffbar(label("label CONTAINS %@", "Lieferschein 4410"), abY: 125) == nil { _ = rrRolle(260, anker: app); warte(1) }
        let liste = sbZahl("li"), breite = sbZahl("w"), pop = sbZahl("po")
        let film = rrFilmAn("31-schub-tippen")
        defer { rrFilmAus("31-schub-tippen") }
        try rrSchubAuf("Lieferschein 4410")
        let hinein = sbLetzte(), erstes = sbZahl("er"), hineinText = sbText()
        bild("31-schub-offen")
        try tippe(element("Zurück zur Liste", in: app), "«‹» der offenen Mail", sekunden: 8)
        let zu = sbSteht(false, 8)
        let hinaus = sbLetzte(), danach = sbZahl("li")
        bild("31-schub-zurueck")
        var fehler: [String] = []
        if hinein.ende != "steht" || hinein.von < breite / 2 { fehler.append("Mail kommt nicht von rechts") }
        if erstes == 0 { fehler.append("Mail stand im ersten Bild schon da") }
        if hineinText < 20 { fehler.append("die Mail gleitet leer herein (\(hineinText) Zeichen)") }
        if !zu { fehler.append("«‹» schliesst nicht") }
        if hinaus.ende != "zu" || hinaus.max < breite * 9 / 10 { fehler.append("Mail geht nicht ganz nach rechts") }
        if liste < 20 { fehler.append("Liste war nicht gerollt (\(liste))") }
        if abs(danach - liste) > 2 { fehler.append("Liste steht auf \(danach) statt \(liste) px") }
        if pfad() != "/mail" { fehler.append("Seite danach \(pfad())") }
        let satz = "hinein \(hinein.satz), mindestens \(hineinText) Zeichen; hinaus \(hinaus.satz); Liste \(liste) und \(danach) px; popstate \(sbZahl("po") - pop)x"
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
        if !film { throw Hinweis(grund: "Film lief nicht an; \(satz)") }
        throw Bestanden(grund: satz)
    }

    /// Wenigste Zeichen der Mail, während sie sich zuletzt bewegte; 0 heisst leere Seite
    private func sbText() -> Int { (((sb()["m"] as? [[String: Any]])?.last)?["te"] as? NSNumber)?.intValue ?? -1 }

    /// 1 mit langsamem Netz: der Abruf der Mail dauert 4 s (Sonde), Kopf und Betreff kommen aus der Zeile
    private func rrSchubLangsam() throws {
        try mitArgumenten(["-RundgangMailLangsam"]) {
            try self.neuStarten()
            try self.rrMailListeBereit()
            let film = self.rrFilmAn("31-schub-langsam")
            defer { self.rrFilmAus("31-schub-langsam") }
            guard let zeile = self.warteAufTreffer(15, self.label("label CONTAINS %@", "Termin nächste Woche"), abY: 125) else { throw Abbruch(grund: "die Zeile fehlt") }
            zeile.tap()
            let offen = self.warteBis(6) { self.sbZahl("v") == 1 && self.sbZahl("b") == 0 }
            self.bild("31-langsam-laedt")
            let hinein = self.sbLetzte(), zeichen: Int = self.sbText()
            self.warte(5)
            self.bild("31-langsam-da")
            var fehler: [String] = []
            if !offen { fehler.append("die Mail öffnet nicht, solange sie lädt") }
            if hinein.von < self.sbZahl("w") / 2 { fehler.append("die Mail kommt nicht von rechts") }
            if zeichen < 20 { fehler.append("die Mail gleitet leer herein (\(zeichen) Zeichen)") }
            try self.ruUrteil(fehler, ["Abruf 4 s verzögert (nachgestellt); hinein \(hinein.satz), mindestens \(zeichen) Zeichen\(film ? "" : "; Film lief nicht an")"])
        }
    }

    /// 2: vom linken Rand ziehen
    private func rrSchubZiehen() throws {
        try rrMailListeBereit()
        let film = rrFilmAn("32-schub-ziehen")
        defer { rrFilmAus("32-schub-ziehen") }
        try rrSchubAuf("Termin nächste Woche")
        let satz = try rrDreiZuege("32-schub", "Termin nächste Woche")
        if !film { throw Hinweis(grund: "Film lief nicht an; \(satz)") }
        throw Bestanden(grund: satz)
    }

    /// 3: dasselbe im HTML-Newsletter, dazu mit dem Finger am linken Rand rollen
    private func rrSchubNewsletter() throws {
        try rrMailListeBereit()
        let film = rrFilmAn("33-schub-newsletter")
        defer { rrFilmAus("33-schub-newsletter") }
        try rrSchubAuf("Newsletter Januar")
        warte(1.5)
        bild("33-news-offen")
        let vorher = sbZahl("ds")
        let fenster = app.windows.firstMatch
        let start = fenster.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 10, dy: fenster.frame.height * 0.7))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -260)), withVelocity: .default, thenHoldForDuration: 0.3)
        warte(1.5)
        let nachher = sbZahl("ds")
        bild("33-news-rand-gerollt")
        let rolle = "am linken Rand gerollt von \(vorher) auf \(nachher) px"
        let zuege = Result { try self.rrDreiZuege("33-news", "Newsletter Januar") }
        guard nachher - vorher > 60 else { throw Abbruch(grund: "am linken Rand rollt der Newsletter nicht (\(vorher) und \(nachher) px)") }
        let satz = "\(rolle); " + (try zuege.get())
        if !film { throw Hinweis(grund: "Film lief nicht an; \(satz)") }
        throw Bestanden(grund: satz)
    }

    /// 4: dreimal auf und zu (Finger, «‹», Wisch), jedes Mal bleibt Mail stehen; danach führt «Zurück» in einem Schritt auf Heute
    private func rrSchubEinSchritt() throws {
        try rrMailListeBereit()
        var fehler: [String] = []
        for art in ["langsam gezogen", "«‹»", "schneller Wisch"] {
            try rrSchubAuf("Termin nächste Woche")
            let zu = sbZahl("z")
            switch art {
            case "«‹»": try tippe(element("Zurück zur Liste", in: app), "«‹» der offenen Mail", sekunden: 8)
            case "schneller Wisch": rrVomRand(0.3, tempo: 1500, halten: 0)
            default: rrVomRand(0.75, tempo: 220, halten: 0.4)
            }
            let geschlossen = sbSteht(false, 6)
            warte(2)
            if !geschlossen { fehler.append("\(art): Mail bleibt offen") }
            if sbZahl("z") - zu != 1 { fehler.append("\(art): \(sbZahl("z") - zu)x geschlossen") }
            if pfad() != "/mail" { fehler.append("\(art): Seite danach \(pfad())"); try rrMailListeBereit() }
        }
        bild("34-schub-liste")
        // Der Knopf nennt die Seite davor, nach einem Kaltstart ist das die Startseite (Heute oder Chat): Name und Ziel müssen zusammenpassen
        guard let weg = warteAufTreffer(8, label("label BEGINSWITH %@", "Zurück")), weg.frame.midY < 130 else { throw Abbruch(grund: "«‹» im Kopf der Liste fehlt") }
        let name: String = weg.label
        weg.tap()
        _ = warteBis(10) { self.pfad() != "/mail" }
        warte(1.5)
        bild("34-schub-heute")
        let ziel: String = pfad()
        let passt: Bool = name.contains("Heute") ? ziel == "/heute" : name.contains("Chat") ? (ziel.hasPrefix("/chat") || ziel == "/team") : ziel != "/mail"
        if !passt { fehler.append("«\(name)» führt nach \(ziel)") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ")) }
        throw Bestanden(grund: "dreimal geschlossen, jedes Mal genau ein Schritt, danach «\(name)» auf \(ziel)")
    }

    /// 5: ein Blatt über der Mail offen, vom Rand wischen: die Mail bleibt. Nichts wird geschrieben oder gesendet
    private func rrSchubBlatt() throws {
        try rrMailListeBereit()
        try rrSchubAuf("Messestand Bern")
        var teile: [String] = [], fehler: [String] = []
        for (knopfName, bildName) in [("Antworten", "35-antwort-nach-wisch"), ("zu dieser Mail", "35-blatt-nach-wisch")] {
            guard let knopf = warteAufTreffer(8, label("label ENDSWITH %@", knopfName), abY: 300) else { fehler.append("Knopf «\(knopfName)» fehlt"); continue }
            knopf.tap()
            let blattDa = { knopfName == "Antworten" ? self.textEingaben().contains { $0.isHittable } : self.treffbar(self.label("label BEGINSWITH %@", "Zusammenfassen")) != nil }
            guard warteBis(15, blattDa) else { fehler.append("«\(knopfName)» öffnet kein Blatt"); continue }
            warte(2)
            rrTastaturZu()
            let bewegt = sbZahl("n")
            bild(bildName.replacingOccurrences(of: "nach", with: "vor"))
            rrVomRand(0.75, tempo: 300, halten: 0.3)
            warte(1.5)
            let bleibt = sbZahl("v") == 1, blatt = blattDa()
            bild(bildName)
            // Genau eine Ebene: der zweite Wisch schliesst die Mail und bleibt in der Liste
            if bleibt && !blatt {
                rrVomRand(0.75, tempo: 300, halten: 0.3)
                let zu = sbSteht(false, 8)
                bild(bildName + "-zweiter")
                teile.append("«\(knopfName)»: zweiter Wisch, Mail \(zu ? "ist zu" : "bleibt"), Seite \(pfad())")
                if !zu { fehler.append("«\(knopfName)»: der zweite Wisch schliesst die Mail nicht") }
                if pfad() != "/mail" { fehler.append("«\(knopfName)»: der zweite Wisch führt auf \(pfad())") }
            } else if blatt { fehler.append("«\(knopfName)»: das Blatt bleibt offen") }
            teile.append("«\(knopfName)»: Mail \(bleibt ? "bleibt" : "ist zu"), Blatt \(blatt ? "bleibt" : "ist zu"), Mail bewegt \(sbZahl("n") - bewegt)x")
            if !bleibt { fehler.append("«\(knopfName)»: die Mail ging mit zu") }
            for _ in 0..<3 {
                guard let zu = treffbar(NSPredicate(format: "label IN %@", ["Schliessen", "Abbrechen", "Verwerfen"] as NSArray)) else { break }
                zu.tap(); warte(1)
            }
            if sbZahl("v") != 1 { try rrMailListeBereit(); try rrSchubAuf("Messestand Bern") }
        }
        let satz = teile.joined(separator: "; ")
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
        throw Bestanden(grund: satz)
    }

    /// 6: der Abruf der Mail scheitert wie ohne Netz (Sonde): Fehler mit «‹», Wisch und «‹» schliessen
    private func rrSchubOhneNetz() throws {
        try rrMailListeBereit()
        try rrSchubAuf("Rechnung 2026-118")
        let satzDa = warteAufElement(20, label("label == %@", "Nochmals laden")) != nil
        warte(1)
        bild("36-schub-fehler")
        guard satzDa else { throw Abbruch(grund: "Fehler mit «Nochmals laden» erscheint nicht") }
        var fehler: [String] = []
        if treffbar(label("label == %@", "Zurück zur Liste")) == nil { fehler.append("«‹» fehlt oder ist nicht bedienbar") }
        let zug = rrZug("Wisch über der Fehlerseite", 0.3, tempo: 1500, halten: 0, zu: true, bild: "36-schub-fehler-zu")
        if let f = zug.fehler { fehler.append(f) }
        if sbZahl("v") != 1 { try rrSchubAuf("Rechnung 2026-118") }
        if let pfeil = warteAufTreffer(8, label("label == %@", "Zurück zur Liste")) {
            pfeil.tap()
            if !sbSteht(false, 8) { fehler.append("«‹» schliesst die Fehlerseite nicht") }
        }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(zug.satz))") }
        throw Bestanden(grund: "Fehler nachgestellt (Abruf scheitert, kein Flugmodus); \(zug.satz)")
    }

    /// 7: «Bewegung reduzieren» am Simulator; kommt der Schalter in der Seite nicht an, stellt ihn die Sonde nach
    private func rrSchubRuhig() throws {
        let marke = { (name: String) in self.ausgabe.appendingPathComponent(name).path }
        FileManager.default.createFile(atPath: marke(".ruhig-an"), contents: Data())
        defer { FileManager.default.createFile(atPath: marke(".ruhig-aus"), contents: Data()) }
        _ = warteBis(20) { FileManager.default.fileExists(atPath: marke(".ruhig-an.steht")) }
        try neuStarten()
        warte(1)
        var art = "Schalter des Simulators"
        if sbZahl("rm") == 1 { try rrRuhigPruefen(art); return }
        art = "von der Sonde nachgestellt, der Schalter des Simulators kam in der Seite nicht an"
        try mitArgumenten(["-RundgangRuhig"]) {
            try self.neuStarten()
            self.warte(1)
            guard self.sbZahl("rm") == 1 else { throw Abbruch(grund: "«Bewegung reduzieren» liess sich nicht einschalten") }
            try self.rrRuhigPruefen(art)
        }
    }

    private func rrRuhigPruefen(_ art: String) throws {
        try rrMailListeBereit()
        let film = rrFilmAn("37-schub-ruhig")
        defer { rrFilmAus("37-schub-ruhig") }
        let vorher = sbZahl("n")
        try rrSchubAuf("Termin nächste Woche")
        bild("37-schub-ruhig-offen")
        let auf = sbZahl("n") - vorher, erstes = sbZahl("er")
        try tippe(element("Zurück zur Liste", in: app), "«‹» der offenen Mail", sekunden: 8)
        let geschlossen = sbSteht(false, 8)
        bild("37-schub-ruhig-zu")
        let zu = sbZahl("n") - vorher - auf
        let satz = "\(art); Bewegungen beim Öffnen \(auf), beim Schliessen \(zu), Lage im ersten Bild \(erstes) px"
        guard geschlossen, auf == 0, zu == 0, erstes == 0 else { throw Abbruch(grund: "die Mail steht nicht sofort (\(satz))") }
        if !film { throw Hinweis(grund: "Film lief nicht an; \(satz)") }
        throw Bestanden(grund: satz)
    }
}

// MARK: - Mail: archivieren, halten, mehrere auswählen (Auftrag 28.12.2026, Zweig handy-mail-halten der Web-App)

/// Wege 41 bis 46, nur auf Wunsch. Archivieren beantwortet die Sonde: auf Staging ändert sich keine Mail. Nichts wird
/// gesendet, gelöscht oder angelegt.
extension RundgangUITests {

    private static let halteEintraege = ["Antworten", "Anpinnen", "To-do daraus machen", "Mehrere auswählen", "Archivieren"]

    private func sbZeilen() -> String { sb()["zt"] as? String ?? "" }

    /// Zeilen der Liste, die ganz zwischen Kopf und Leiste stehen, von oben nach unten
    private func rrMailZeilen() -> [XCUIElement] {
        let h = app.windows.firstMatch.frame.height
        return app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@", "Von ", ", ")).allElementsBoundByIndex
            .filter { $0.exists && $0.frame.minY > 125 && $0.frame.maxY < h - 85 && $0.isHittable }
            .sorted { $0.frame.minY < $1.frame.minY }
    }

    /// Daneben tippen schliesst das Menü: über der Karte, wenn dort Platz ist, sonst ganz unten
    private func rrHalteZu() {
        let fenster = app.windows.firstMatch
        let oben = ((sb()["ka"] as? [NSNumber])?.first?.doubleValue ?? 0) > 150
        fenster.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: fenster.frame.width / 2, dy: oben ? 90 : fenster.frame.height - 24)).tap()
        _ = warteBis(6) { (self.sb()["ka"] as? [NSNumber] ?? []).isEmpty }
        warte(0.8)
    }

    private func rrHalte(_ zeile: XCUIElement) throws {
        zeile.press(forDuration: 1.0)
        guard warteBis(6, { !(self.sb()["ka"] as? [NSNumber] ?? []).isEmpty }) else { throw Abbruch(grund: "Halten öffnet keine Karte") }
        warte(1)
    }

    /// 8: offene Mail archivieren, sie geht nach rechts; «Rückgängig» holt sie zurück
    private func rrMailArchivieren() throws {
        try rrMailListeBereit()
        try rrSchubAuf("Termin nächste Woche")
        let film = rrFilmAn("41-mail-archivieren")
        defer { rrFilmAus("41-mail-archivieren") }
        guard let knopf = warteAufTreffer(8, label("label == %@", "Archivieren"), abY: 300) else { throw Abbruch(grund: "«Archivieren» fehlt unten an der offenen Mail") }
        let zu = sbZahl("z")
        knopf.tap()
        // «Rückgängig» steht nur 5 s da: zuerst tippen, dann messen
        let zurueck = warteAufTreffer(5, label("label == %@", "Rückgängig"))
        zurueck?.tap()
        warte(2)
        let bewegungen = (sb()["m"] as? [[String: Any]])?.compactMap { $0["e"] as? String } ?? []
        let satz = "Bewegungen zuletzt: \(bewegungen.joined(separator: ", ")); letzte \(sbLetzte().satz)"
        let geschlossen = sbZahl("z") > zu
        if zurueck != nil, sbZahl("v") == 1 { try tippe(element("Zurück zur Liste", in: app), "«‹» der offenen Mail", sekunden: 8); _ = sbSteht(false, 8) }
        warte(1)
        let wiederDa = rrText("label CONTAINS %@", "Termin nächste Woche").exists
        bild("41-archiviert-zurueck")
        guard geschlossen else { throw Abbruch(grund: "die Mail ging beim Archivieren nicht zu (\(satz))") }
        guard zurueck != nil else { throw Hinweis(grund: "«Rückgängig» in 5 s nicht erwischt, archiviert ist nichts (Antwort der Sonde); \(satz)") }
        guard bewegungen.contains("zu") else { throw Abbruch(grund: "die Mail verschwand ohne Bewegung (\(satz))") }
        guard wiederDa else { throw Abbruch(grund: "nach «Rückgängig» fehlt die Mail in der Liste (\(satz))") }
        if !film { throw Hinweis(grund: "Film lief nicht an; \(satz)") }
        throw Bestanden(grund: "«Rückgängig» brachte die Mail zurück; \(satz)")
    }

    /// 9: Link ganz links in einer HTML-Mail: Zug schliesst die Mail, Tipp öffnet den Link (example.com, in Safari)
    private func rrMailLink() throws {
        try rrMailListeBereit()
        try rrSchubAuf("Newsletter Januar")
        warte(1.5)
        bild("42-link-vorher")
        let link = rrText("label BEGINSWITH %@", "Link am linken Rand")
        guard link.waitForExistence(timeout: 10) else { throw Abbruch(grund: "Link im Newsletter nicht gefunden") }
        let r = link.frame
        // Zuerst der Zug, er beginnt auf dem Link
        let start = app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: min(max(r.minX + 3, 6), 22), dy: r.midY))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: app.windows.firstMatch.frame.width * 0.72, dy: 0)),
                    withVelocity: XCUIGestureVelocity(rawValue: 300), thenHoldForDuration: 0.3)
        let geschlossen = sbSteht(false, 6)
        bild("42-link-zug")
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        let zugOeffnet = safari.state == .runningForeground
        if zugOeffnet { app.activate(); warte(2) }
        if sbZahl("v") != 1 { try rrSchubAuf("Newsletter Januar"); warte(1.5) }
        start.tap()
        let offen = warteBis(12) { safari.state == .runningForeground || self.app.state != .runningForeground || self.app.buttons["Fertig"].exists }
        warte(2)
        bild("42-link-geoeffnet")
        let wo = safari.state == .runningForeground ? "in Safari" : "in der App"
        app.activate()
        warte(2)
        var fehler: [String] = []
        if r.minX + 3 > 22 { fehler.append("Link beginnt erst bei \(Int(r.minX)) pt, ausserhalb des Streifens") }
        if !geschlossen { fehler.append("Zug auf dem Link schliesst die Mail nicht") }
        if zugOeffnet { fehler.append("der Zug öffnete den Link") }
        if !offen { fehler.append("Tipp öffnet den Link nicht") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ")) }
        throw Bestanden(grund: "Link ab \(Int(r.minX)) pt: Zug schliesst, Tipp öffnet ihn \(wo)")
    }

    /// 10: oberste und unterste Zeile halten: Karte und ganzes Menü im Bild, Loslassen öffnet nichts, die Liste steht
    private func rrMailHalten() throws {
        try rrMailListeBereit()
        let film = rrFilmAn("43-mail-halten")
        defer { rrFilmAus("43-mail-halten") }
        let h = Double(app.windows.firstMatch.frame.height)
        var fehler: [String] = [], teile: [String] = []
        for unten in [false, true] {
            let ort = unten ? "unten" : "oben"
            let zeilen = rrMailZeilen()
            guard let zeile = unten ? zeilen.last : zeilen.first else { throw Abbruch(grund: "keine Zeile in der Liste gefunden") }
            let roll = sbZahl("li"), offen = sbZahl("o")
            do { try rrHalte(zeile) } catch let e as Abbruch { bild("43-halten-\(ort)"); fehler.append("\(ort): \(e.grund)"); continue }
            bild("43-halten-\(ort)")
            let karte = (sb()["ka"] as? [NSNumber])?.map { $0.doubleValue } ?? []
            if let o = karte.first, let u = karte.last, o < 47 || u > h { fehler.append("\(ort): Karte ragt hinaus (\(Int(o)) bis \(Int(u)))") }
            var fehlt: [String] = []
            for name in Self.halteEintraege {
                guard let el = treffbar(label("label == %@", name)), el.frame.minY >= 47, Double(el.frame.maxY) <= h - 8 else { fehlt.append(name); continue }
            }
            if !fehlt.isEmpty { fehler.append("\(ort): nicht ganz sichtbar \(fehlt.joined(separator: ", "))") }
            if sbZahl("v") == 1 || sbZahl("o") != offen { fehler.append("\(ort): Loslassen öffnet die Mail") }
            if abs(sbZahl("li") - roll) > 1 { fehler.append("\(ort): Liste rollte von \(roll) auf \(sbZahl("li"))") }
            teile.append("\(ort): Karte \(karte.map { String(Int($0)) }.joined(separator: " bis ")) pt")
            rrHalteZu()
            // Halten und dann schieben: die Liste darf unter dem Menü nicht rollen
            guard unten, let nochmals = rrMailZeilen().last else { continue }
            let start = nochmals.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            start.press(forDuration: 1.0, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -200)), withVelocity: .default, thenHoldForDuration: 0.2)
            warte(1.2)
            if abs(sbZahl("li") - roll) > 1 { fehler.append("beim Schieben nach dem Halten rollt die Liste (\(roll) auf \(sbZahl("li")))") }
            rrHalteZu()
        }
        let satz = teile.joined(separator: "; ")
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: "; ") + " (\(satz))") }
        if !film { throw Hinweis(grund: "Film lief nicht an; \(satz)") }
        throw Bestanden(grund: satz)
    }

    /// 11: Halten, dann «Antworten» (Fenster) und «To-do daraus machen» (Blatt). Nichts wird gesendet oder angelegt
    private func rrMailHalteTaten() throws {
        var fehler: [String] = []
        for (tat, name) in [("Antworten", "44-halten-antworten"), ("To-do daraus machen", "44-halten-todo")] {
            try rrMailListeBereit()
            guard let zeile = warteAufTreffer(10, label("label CONTAINS %@", "Termin nächste Woche"), abY: 125) else { throw Abbruch(grund: "Zeile «Termin nächste Woche» fehlt") }
            try rrHalte(zeile)
            guard let eintrag = treffbar(label("label == %@", tat)) else { bild(name); fehler.append("«\(tat)» fehlt im Menü"); rrHalteZu(); continue }
            eintrag.tap()
            let offen = warteBis(20) {
                tat == "Antworten" ? self.textEingaben().contains { $0.isHittable } : self.treffbar(self.label("label == %@", "To-do")) != nil
            }
            warte(2.5)
            bild(name)
            if !offen { fehler.append("«\(tat)» öffnet \(tat == "Antworten" ? "kein Fenster mit Textfeld" : "kein Blatt «To-do»")") }
        }
        try rrMailListeBereit()
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ")) }
        throw Bestanden(grund: "beides öffnet nach dem Halten")
    }

    /// 12: «Mehrere auswählen» mitten in der Liste: keine Zeile springt, die Tab-Leiste geht und kommt mit «Fertig» zurück
    private func rrMailAuswahl() throws {
        try rrMailListeBereit()
        _ = rrRolle(260, anker: rrText("label CONTAINS %@", "Messestand Bern"))
        warte(1.2)
        let film = rrFilmAn("45-mail-auswahl")
        defer { rrFilmAus("45-mail-auswahl") }
        bild("45-auswahl-vorher")
        let vorher = sbZeilen(), leisteVorher = leisteLesen().sichtbar
        let zeilen = rrMailZeilen()
        guard zeilen.count >= 3 else { throw Abbruch(grund: "zu wenige Zeilen im Bild (\(zeilen.count))") }
        try rrHalte(zeilen[zeilen.count / 2])
        try tippe(element("Mehrere auswählen", in: app), "«Mehrere auswählen»", sekunden: 6)
        let an = warteAufElement(8, label("label CONTAINS %@", "archivieren")) != nil
        warte(1.5)
        bild("45-auswahl-an")
        let waehrend = sbZeilen(), leisteWaehrend = leisteLesen().sichtbar
        var fertig = treffbar(label("label == %@", "Auswahl beenden"))
        let gerollt = fertig == nil
        if gerollt { _ = rrRolle(-400, anker: app); fertig = warteAufTreffer(6, label("label == %@", "Auswahl beenden")) }
        fertig?.tap()
        let zurueck = warteBis(8) { self.leisteLesen().sichtbar }
        warte(1.2)
        bild("45-auswahl-fertig")
        let nachher = sbZeilen()
        var fehler: [String] = []
        if !leisteVorher { fehler.append("Tab-Leiste stand schon vorher nicht") }
        if !an { fehler.append("Auswahl beginnt nicht") }
        if vorher.isEmpty || vorher != waehrend { fehler.append("Zeilen springen beim Beginn (\(vorher) wird \(waehrend))") }
        if leisteWaehrend { fehler.append("Tab-Leiste bleibt stehen") }
        if fertig == nil { fehler.append("«Fertig» fehlt") }
        if !zurueck { fehler.append("Tab-Leiste kommt nach «Fertig» nicht zurück") }
        if !gerollt, vorher != nachher { fehler.append("Zeilen springen am Ende (\(vorher) wird \(nachher))") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ")) }
        let satz = "keine Zeile verschoben, Leiste weg und wieder da" + (gerollt ? "; «Fertig» war mitten in der Liste nicht im Bild, erst nach dem Hochrollen" : "")
        if gerollt || !film { throw Hinweis(grund: satz + (film ? "" : "; Film lief nicht an")) }
        throw Bestanden(grund: satz)
    }

    /// 13: Blatt «Postfächer», «Mehrere auswählen»; der Wisch vom Rand beendet nur die Auswahl
    private func rrMailAuswahlFilter() throws {
        try rrMailListeBereit()
        try pfAuf("Posteingang")
        let zeile = warteAufTreffer(10, label("label == %@", "Mehrere auswählen"))
        warte(1.2)
        bild("46-filter-blatt")
        guard let zeile else { throw Abbruch(grund: "«Mehrere auswählen» fehlt im Blatt «Postfächer»") }
        zeile.tap()
        let an = warteAufTreffer(8, label("label == %@", "Auswahl beenden")) != nil
        warte(1.2)
        bild("46-filter-auswahl")
        guard an else { throw Abbruch(grund: "Auswahl beginnt nicht") }
        rrVomRand(0.4, tempo: 900, halten: 0)
        let aus = warteBis(8) { self.treffbar(self.label("label == %@", "Auswahl beenden")) == nil }
        warte(2)
        bild("46-filter-nach-wisch")
        var fehler: [String] = []
        if !aus { fehler.append("der Wisch vom Rand beendet die Auswahl nicht") }
        if pfad() != "/mail" { fehler.append("der Wisch verlässt Mail (\(pfad()))") }
        if !leisteLesen().sichtbar { fehler.append("Tab-Leiste kommt nicht zurück") }
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ")) }
        throw Bestanden(grund: "Auswahl beendet, Mail bleibt offen, Leiste wieder da")
    }
}

// MARK: - Bereite Antwort im halben Blatt (Auftrag 28.12.2026, Zweig handy-mail-welle1 der Web-App)

/// Wege 47 bis 49, nur auf Wunsch. Entwurf und Heute stellt die Sonde nach (-RundgangBereit). «Senden» wird nie getippt; ginge
/// doch etwas an diesen Weg, bliebe es in der Sonde, zählte (sd) und machte den Weg rot.
extension RundgangUITests {

    private func br() -> [String: Any] { sonde()["br"] as? [String: Any] ?? [:] }
    private func brZahl(_ k: String) -> Int { (br()[k] as? NSNumber)?.intValue ?? -1 }
    private func brLage() -> String {
        brZahl("da") == 1 ? "Oberkante \(brZahl("o")) von \(brZahl("vh")) px, Höhe \(brZahl("h")), Stufe \(br()["st"] ?? "?")" : "Blatt zu"
    }
    /// Das halbe Blatt steht: Oberkante im mittleren Drittel, zweimal gelesen (die Sonde misst nur alle 0,5 s)
    private func brHalb(_ marke: String, _ sekunden: TimeInterval = 12) -> Bool {
        let halb = { self.brZahl("da") == 1 && self.brZahl(marke) == 1 && self.brZahl("o") * 3 > self.brZahl("vh") && self.brZahl("o") * 3 < 2 * self.brZahl("vh") }
        guard warteBis(sekunden, halb) else { return false }
        warte(1.2)
        return halb()
    }
    private func brNichtsGesendet() throws {
        guard brZahl("sd") <= 0 else { throw Abbruch(grund: "ein Aufruf zum Senden ging los (von der Sonde aufgehalten)") }
    }
    /// Ziehen in der oberen Hälfte, über dem halben Blatt
    private func brZiehen(von: CGVector, um: CGVector, tempo: CGFloat, halten: TimeInterval) {
        let start = app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(von)
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(um), withVelocity: XCUIGestureVelocity(rawValue: tempo), thenHoldForDuration: halten)
    }
    private func brBereit(_ block: () throws -> Void) throws {
        try mitArgumenten(["-RundgangBereit"]) {
            // Der Einschub der Sonde gilt erst nach einem Neustart
            if self.brZahl("vh") < 0 { try self.neuStarten() }
            try block()
        }
        try brNichtsGesendet()
    }
    private func brAntworten() throws {
        guard let knopf = warteAufTreffer(10, label("label == %@", "Antworten"), abY: 300) else { throw Abbruch(grund: "Knopf «Antworten» fehlt") }
        knopf.tap()
        guard brHalb("nh") else { bild("47-kein-halbes-blatt"); throw Abbruch(grund: "«Antworten» öffnet kein halbes Blatt (\(brLage()))") }
    }

    /// 14: «Antworten» und der Hinweis öffnen das halbe Blatt, die Mail darüber bleibt lesbar und rollbar, ein Tipp in den Text
    /// zieht es auf volle Höhe
    private func rrAntwortHalb() throws {
        try brBereit {
            try self.rrMailListeBereit()
            try self.rrSchubAuf("Messestand Bern")
            var fehler: [String] = []
            try self.brAntworten()
            let halbLage = self.brLage()
            self.bild("47-antwort-halb")
            if let fehlt = self.rrMailTextDa("Hoi Lea") { fehler.append("Mail über dem Blatt: \(fehlt)") }
            let f = self.app.windows.firstMatch.frame
            let vorher = self.sbZahl("ds")
            self.brZiehen(von: CGVector(dx: f.midX, dy: f.height * 0.42), um: CGVector(dx: 0, dy: -f.height * 0.22), tempo: 500, halten: 0.3)
            self.warte(1.2)
            let gerollt = self.sbZahl("ds") - vorher
            self.bild("47-antwort-halb-gerollt")
            if gerollt < 40 { fehler.append("die Mail über dem Blatt rollt nicht (\(gerollt) px)") }
            if !self.brHalb("nh", 3) { fehler.append("nach dem Rollen steht das halbe Blatt nicht mehr (\(self.brLage()))") }
            // Text der Antwort: nie der Fuss, dort liegt «Senden»
            guard let feld = self.textEingaben().first(where: { $0.isHittable && $0.frame.minY > f.height * 0.4 }) else { throw Abbruch(grund: "Textfeld der Antwort fehlt im halben Blatt") }
            feld.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0)).withOffset(CGVector(dx: 0, dy: 14)).tap()
            let voll = self.warteBis(8) { self.brZahl("da") == 1 && self.brZahl("nh") == 0 && self.brZahl("o") * 4 < self.brZahl("vh") }
            self.warte(1.5)
            let vollLage = self.brLage()
            self.bild("47-antwort-voll")
            if !voll { fehler.append("ein Tipp in den Text zieht das Blatt nicht auf volle Höhe (\(vollLage))") }
            self.rrTastaturZu()
            try self.tippe(self.element("Schliessen", in: self.app), "«Schliessen» im Blatt", sekunden: 8)
            if !self.warteBis(8, { self.brZahl("da") == 0 }) { fehler.append("«Schliessen» schliesst das Blatt nicht") }
            if !self.sbSteht(true, 5) { fehler.append("mit dem Blatt ging die Mail zu") }
            if let hinweis = self.warteAufTreffer(8, self.label("label == %@", "Antwort liegt bereit")) {
                self.bild("47-hinweis")
                hinweis.tap()
                if !self.brHalb("nh") { fehler.append("der Hinweis öffnet das halbe Blatt nicht (\(self.brLage()))") }
                self.bild("47-hinweis-halb")
            } else { self.bild("47-hinweis"); fehler.append("Hinweis «Antwort liegt bereit» fehlt oder ist nicht bedienbar") }
            let satz = "halb: \(halbLage); Mail gerollt \(gerollt) px; voll: \(vollLage)"
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
            throw Bestanden(grund: satz)
        }
    }

    /// 15: vom linken Rand wischen, das halbe Blatt steht. Über der Mail: abgebrochen bleibt beides, ganz geht beides hinaus. Dazu der
    /// ganze Wisch ganz oben am Titel und über dem Blatt. Je Wisch ein Bild davor, danach und nach 2 s
    private func rrAntwortHalbWisch() throws {
        // Sechs Streifen von der Mitte bis über die Leiste: in wie vielen steht keine Schrift?
        let leer = { () -> Int in
            let b: UIImage = XCUIScreen.main.screenshot().image
            let g: CGSize = b.size
            var n: Int = 0
            for i in 0..<6 {
                let p: [Int] = self.rrHelligkeit(b, CGRect(x: 60, y: g.height * (0.45 + 0.065 * CGFloat(i)), width: g.width - 120, height: g.height * 0.065))
                var kanten: Int = 0
                for k in stride(from: 1, to: p.count, by: 1) where abs(p[k] - p[k - 1]) > 25 { kanten += 1 }
                if kanten < 400 { n += 1 }
            }
            return n
        }
        try brBereit {
            try self.rrMailListeBereit()
            try self.rrSchubAuf("Messestand Bern")
            try self.brAntworten()
            let film = self.rrFilmAn("48-antwort-halb-wisch")
            defer { self.rrFilmAus("48-antwort-halb-wisch") }
            let f = self.app.windows.firstMatch.frame
            var fehler: [String] = [], teile: [String] = []
            let paar = { () -> [Int] in (self.br()["m"] as? [NSNumber])?.map { $0.intValue } ?? [] }
            let wisch = { (name: String, y: CGFloat, dx: CGFloat, tempo: CGFloat, halten: TimeInterval) -> Void in
                self.bild("48-\(name)-vorher")
                self.brZiehen(von: CGVector(dx: 6, dy: y), um: CGVector(dx: dx, dy: 0), tempo: tempo, halten: halten)
                let gleich: Int = leer()
                self.bild("48-\(name)-danach")
                self.warte(2)
                self.bild("48-\(name)-nach-2s")
                let spaeter: Int = leer()
                teile.append("\(name): \(gleich) von 6 Streifen sofort leer, nach 2 s \(spaeter)")
                if self.sbZahl("v") != 1, gleich > spaeter { fehler.append("\(name): die Liste dahinter steht nicht sofort bis unten da (\(gleich) von 6 Streifen leer, nach 2 s \(spaeter))") }
                let m: [Int] = paar()
                let bewegt: String = m.count == 2 ? "Blatt \(m[0]) px, Mail \(m[1]) px" : "nichts bewegt"
                let finger: String = self.br()["fi"] as? String ?? "?"
                let blatt: String = self.brZahl("da") == 1 ? "Blatt offen" : "Blatt zu"
                let mail: String = self.sbZahl("v") == 1 ? "Mail offen" : "Mail zu"
                teile.append("\(name): \(bewegt), Finger «\(finger)», \(blatt), \(mail), \(self.pfad())")
            }
            let hoehe: CGFloat = f.height * 0.3
            wisch("wisch-drittel", hoehe, f.width * 0.35, 220, 0.4)
            if self.brZahl("mx") < 40 { fehler.append("Drittel: Mail und Blatt folgten dem Finger nicht") }
            if !self.sbSteht(true, 6) { fehler.append("Drittel: die Mail bleibt nicht offen") }
            if !self.brHalb("nh", 3) { fehler.append("Drittel: das halbe Blatt steht nicht mehr (\(self.brLage()))") }
            let ganze: [(name: String, y: CGFloat, ueberMail: Bool)] = [("wisch-ganz", hoehe, true), ("wisch-titel", 150, true), ("wisch-blatt", f.height * 0.72, false)]
            for (name, y, ueberMail) in ganze {
                // Nach einem ganzen Wisch von vorn: Mail und halbes Blatt wieder öffnen
                if self.sbZahl("v") != 1 || !self.brHalb("nh", 2) {
                    do {
                        try self.rrMailListeBereit()
                        try self.rrSchubAuf("Messestand Bern")
                        try self.brAntworten()
                    } catch let a as Abbruch { fehler.append("\(name): \(a.grund)"); continue }
                }
                wisch(name, y, f.width - 12, 400, 0.2)
                guard ueberMail else { continue }
                if !self.sbSteht(false, 6) { fehler.append("\(name): die Mail geht nicht hinaus"); continue }
                if self.brZahl("da") != 0 { fehler.append("\(name): das Blatt bleibt stehen (\(self.brLage()))") }
                if self.pfad() != "/mail" { fehler.append("\(name): Seite danach \(self.pfad()) statt der Liste") }
                let m: [Int] = paar()
                if m.count == 2, abs(m[0] - m[1]) > 24 { fehler.append("\(name): Blatt und Mail laufen auseinander") }
            }
            let satz: String = teile.joined(separator: "; ")
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
            if !film { throw Hinweis(grund: "Film lief nicht an; \(satz)") }
            throw Bestanden(grund: satz)
        }
    }

    /// 16: Heute, halbes Blatt der bereiten Antwort; ein Tipp daneben schliesst nur das Blatt
    private func rrHeuteAntwortHalb() throws {
        try brBereit {
            try self.rrGehe("/heute")
            let wahl = NSPredicate(format: "label IN %@", ["Ändern", "Ganz lesen"] as NSArray)
            let knopf = self.warteAufTreffer(30, wahl, abY: 100)
            self.warte(1)
            self.bild("49-heute-vorher")
            guard let knopf else { throw Abbruch(grund: "die bereite Antwort steht nicht auf der Karte von Heute («Ändern» oder «Ganz lesen» fehlt)") }
            let knopfRahmen = knopf.frame
            let senden = self.app.buttons.matching(self.label("label == %@", "Senden")).allElementsBoundByIndex.map { $0.frame.insetBy(dx: -16, dy: -16) }
            // Was hinter dem Blatt auf einen Tipp hören würde
            let hoert = self.app.buttons.allElementsBoundByIndex.filter { $0.exists && $0.isHittable }.map { ($0.label, $0.frame) }
            knopf.tap()
            guard self.brHalb("he") else { self.bild("49-heute-halb"); throw Abbruch(grund: "«\(knopf.label)» öffnet kein halbes Blatt (\(self.brLage()))") }
            self.bild("49-heute-halb")
            let lage = self.brLage(), oben = CGFloat(self.brZahl("o")) - 12
            let frei = { (r: CGRect) in r.maxY < oben && r.minY > 60 && !senden.contains { $0.intersects(r) } }
            let ziel = frei(knopfRahmen) ? (knopf.label, knopfRahmen) : hoert.first { frei($0.1) }
            let punkt = ziel.map { CGPoint(x: $0.1.midX, y: $0.1.midY) } ?? CGPoint(x: 24, y: oben - 40)
            guard !senden.contains(where: { $0.contains(punkt) }) else { throw Hinweis(grund: "kein Punkt neben dem Blatt ohne «Senden», nicht getippt") }
            self.app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: punkt.x, dy: punkt.y)).tap()
            let zu = self.warteBis(6) { self.brZahl("da") == 0 }
            self.warte(2)
            self.bild("49-heute-nach-tipp")
            var fehler: [String] = []
            if !zu || self.brZahl("da") != 0 { fehler.append("das Blatt ist nach dem Tipp daneben nicht zu (\(self.brLage()))") }
            if self.pfad() != "/heute" { fehler.append("der Tipp führte nach \(self.pfad())") }
            if self.treffbar(wahl) == nil { fehler.append("die Karte ist danach nicht mehr bedienbar") }
            let satz = "\(lage); getippt auf \(ziel.map { "«\($0.0.prefix(24))»" } ?? "freie Fläche") hinter dem Blatt"
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
            if ziel == nil { throw Hinweis(grund: "nichts Tippbares über dem Blatt, der Beleg «löst nichts aus» fehlt; \(satz)") }
            throw Bestanden(grund: satz)
        }
    }
}

// MARK: - Mail: Blatt «Postfächer» und neue Zeile (Auftrag 28.12.2026, Zweige handy-mail-postfaecher und handy-mail-zeile)

/// Wege 51 bis 54, nur auf Wunsch. Postfächer, Mails und Antworten sind nachgestellt: an Konten und Mails ändert sich nichts.
extension RundgangUITests {

    private func pfTitel(_ name: String) -> XCUIElement? { warteAufTreffer(12, label("label BEGINSWITH %@", "\(name), Postfach wählen")) }
    private var pfOffen: Bool { treffbar(label("label BEGINSWITH %@", "Entwürfe")) != nil && treffbar(label("label == %@", "Schliessen")) != nil }

    private func pfAuf(_ titel: String) throws {
        guard let knopf = pfTitel(titel) else { throw Abbruch(grund: "Titel «\(titel)» ist nicht tippbar") }
        knopf.tap()
        guard warteBis(10, { self.pfOffen }) else { throw Abbruch(grund: "der Titel öffnet das Blatt «Postfächer» nicht") }
        warte(1.2)
    }

    private func pfBeginn(_ block: () throws -> Void) throws {
        try mitArgumenten(["-RundgangZweiKonten"]) {
            try self.neuStarten("/mail")
            self.systemDialogeWeg()
            self.p73Wegraeumen()
            guard self.rrText("label CONTAINS %@", "Messestand Bern").waitForExistence(timeout: 30) else { throw Abbruch(grund: "nachgestellte Mail fehlt in der Liste") }
            self.warte(1)
            try block()
        }
    }

    /// Titel öffnet «Postfächer»; ein Konto, dann «Alle», dann der Ort «Entwürfe» und zurück
    private func rrPostfachWahl() throws {
        try pfBeginn {
            var fehler: [String] = []
            self.bild("51-liste")
            let reiter = self.treffbar(self.label("label == %@", "Kanäle"))
            if reiter != nil { fehler.append("die Reiter stehen noch über der Liste") }
            try self.pfAuf("Posteingang")
            self.bild("51-postfaecher")
            guard let konto = self.warteAufTreffer(5, self.label("label BEGINSWITH %@", "Verein")) else { throw Abbruch(grund: "zweites Konto fehlt im Blatt") }
            konto.tap()
            let nurZweites = self.warteBis(12) { !self.pfOffen && self.rrText("label CONTAINS %@", "Zweites Postfach").exists && !self.rrText("label CONTAINS %@", "Messestand Bern").exists }
            self.warte(1)
            self.bild("51-konto")
            if !nurZweites { fehler.append("nach der Wahl des Kontos zeigt die Liste nicht nur dieses Konto") }
            try self.pfAuf("Posteingang")
            guard let alle = self.warteAufTreffer(5, self.label("label BEGINSWITH %@", "Alle")) else { throw Abbruch(grund: "«Alle» fehlt im Blatt") }
            alle.tap()
            if !self.warteBis(12, { !self.pfOffen && self.rrText("label CONTAINS %@", "Messestand Bern").exists }) { fehler.append("«Alle» bringt die Liste nicht zurück") }
            self.warte(1)
            try self.pfAuf("Posteingang")
            try self.tippe(self.app.descendants(matching: .any).matching(self.label("label BEGINSWITH %@", "Entwürfe")).firstMatch, "Ort «Entwürfe»", sekunden: 5)
            let ort = self.pfTitel("Entwürfe") != nil
            self.warte(1)
            self.bild("51-ort")
            if !ort { fehler.append("der Titel wechselt nicht auf «Entwürfe»") } else {
                try self.pfAuf("Entwürfe")
                try self.tippe(self.app.descendants(matching: .any).matching(self.label("label BEGINSWITH %@", "Posteingang")).allElementsBoundByIndex.last { $0.isHittable } ?? self.element("Posteingang"), "Ort «Posteingang»", sekunden: 5)
                if self.pfTitel("Posteingang") == nil { fehler.append("zurück in den Posteingang geht nicht") }
            }
            self.warte(1)
            // Weggerollt: dieselbe Kapsel in der Mitte des Kopfs
            _ = self.rrRolle(320, anker: self.rrText("label CONTAINS %@", "Messestand Bern"))
            self.bild("51-kapsel")
            let kapsel = self.warteAufTreffer(5, self.label("label CONTAINS %@", "Posteingang"))
            if let kapsel, kapsel.frame.midY < 130 {
                kapsel.tap()
                if !self.warteBis(8, { self.pfOffen }) { fehler.append("die Kapsel im Kopf öffnet das Blatt nicht") }
                self.warte(1)
                self.bild("51-kapsel-blatt")
            } else { self.bild("51-kapsel-blatt"); fehler.append("weggerollt fehlt die Kapsel im Kopf") }
            if self.pfad() != "/mail" { fehler.append("Seite danach \(self.pfad())") }
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ")) }
            throw Bestanden(grund: "Konto, «Alle», Ort und Kapsel gehen")
        }
    }

    /// «Konten verwalten» und zurück. Dort wird nichts getippt: Trennen und Hinzufügen würden etwas ändern
    private func rrPostfachVerwalten() throws {
        try pfBeginn {
            try self.pfAuf("Posteingang")
            let eintrag = self.element("Konten verwalten", in: self.app)
            // Neuer Stand (Zweig handy-mail-konten): der Eintrag steht unten im Blatt, bei zwei Konten unter dem Rand
            for _ in 0..<2 where eintrag.exists && !eintrag.isHittable { self.ruZug(x: 200, y: 640, dx: 0, dy: -220, tempo: 600, halten: 0.2) }
            try self.tippe(eintrag, "«Konten verwalten»", sekunden: 6)
            let zurueck = self.warteAufTreffer(10, self.label("label == %@", "Zurück zu Postfächer"))
            self.warte(1.5)
            self.bild("52-konten-verwalten")
            guard let zurueck else { throw Abbruch(grund: "«Konten verwalten» öffnet keine Seite mit «Zurück»") }
            zurueck.tap()
            let wieder = self.warteBis(8) { self.pfOffen }
            self.warte(1)
            self.bild("52-zurueck")
            var fehler: [String] = []
            if !wieder { fehler.append("«Zurück» führt nicht auf «Postfächer»") }
            self.treffbar(self.label("label == %@", "Schliessen"))?.tap()
            if !self.warteBis(8, { !self.pfOffen }) { fehler.append("das Blatt schliesst nicht") }
            self.warte(1)
            self.bild("52-zu")
            if self.pfTitel("Posteingang") == nil || self.pfad() != "/mail" { fehler.append("danach steht nicht der Posteingang (\(self.pfad()))") }
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ")) }
            throw Bestanden(grund: "Seite im Blatt, zurück und zu")
        }
    }

    /// Auswahl «Alle» und «Fertig» im Kopf, danach eine Mail öffnen und zurück. Archivieren wird nicht getippt
    private func rrPostfachAuswahl() throws {
        try pfBeginn {
            try self.pfAuf("Posteingang")
            try self.tippe(self.element("Mehrere auswählen", in: self.app), "«Mehrere auswählen»", sekunden: 8)
            guard let alle = self.warteAufTreffer(8, self.label("label == %@", "Alle auswählen")) else { self.bild("53-auswahl"); throw Abbruch(grund: "«Alle» fehlt im Kopf der Auswahl") }
            self.warte(1)
            self.bild("53-auswahl")
            var fehler: [String] = []
            alle.tap()
            if !self.warteBis(6, { self.treffbar(self.label("label == %@", "Keine auswählen")) != nil }) { fehler.append("«Alle» wechselt nicht auf «Keine»") }
            let anzahl = self.warteAufElement(5, self.label("label MATCHES %@", "[0-9]+ ausgewählt"))?.label ?? ""
            self.warte(1)
            self.bild("53-alle")
            if anzahl.isEmpty { fehler.append("der Titel zählt nicht") }
            try self.tippe(self.element("Auswahl beenden", in: self.app), "«Fertig»", sekunden: 6)
            if self.pfTitel("Posteingang") == nil { fehler.append("nach «Fertig» fehlt der Titel als Menü") }
            self.warte(1)
            self.bild("53-fertig")
            try self.rrSchubAuf("Messestand Bern")
            self.bild("53-mail")
            try self.tippe(self.element("Zurück zur Liste", in: self.app), "«‹» der offenen Mail", sekunden: 8)
            if !self.sbSteht(false, 8) { fehler.append("die Mail geht nicht zu") }
            self.bild("53-zurueck")
            if self.pfTitel("Posteingang") == nil || self.pfad() != "/mail" { fehler.append("nach der Mail steht nicht der Posteingang (\(self.pfad()))") }
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ")) }
            throw Bestanden(grund: "«\(anzahl)», «Fertig», Mail auf und zu")
        }
    }

    private func zeZahl(_ k: String) -> Int { ((sonde()["ze"] as? [String: Any])?[k] as? NSNumber)?.intValue ?? -99 }

    /// Liste bei kleinster und grösster Textgrösse des iPhones, hoch und quer; erwartet 88 bzw. 68 px plus drei Zeilen Zuschlag.
    /// Die Textgrösse stellt das Skript am Simulator um (helfer in rundgang-release.sh)
    private func rrZeileTextgroesse() throws {
        let stelle = { (wert: String) -> Bool in self.grStelle(wert) }
        defer { XCUIDevice.shared.orientation = .portrait; _ = stelle("large") }
        var fehler: [String] = [], teile: [String] = []
        try mitArgumenten(["-RundgangZeile"]) {
            for (wert, name) in [("large", "normal"), ("extra-small", "klein"), ("accessibility-extra-extra-extra-large", "gross")] {
                guard stelle(wert) else { fehler.append("\(name): Textgrösse liess sich nicht stellen"); continue }
                try self.neuStarten("/mail")
                self.systemDialogeWeg()
                self.p73Wegraeumen()
                guard self.rrText("label CONTAINS %@", "Messestand Bern").waitForExistence(timeout: 30) else { fehler.append("\(name): Liste fehlt"); continue }
                self.warte(1.5)
                for quer in [false, true] {
                    XCUIDevice.shared.orientation = quer ? .landscapeLeft : .portrait
                    _ = self.warteBis(10) { let f = self.app.windows.firstMatch.frame; return (f.width > f.height) == quer }
                    self.warte(2.5)
                    let lage = "\(name) \(quer ? "quer" : "hoch")", datei = "54-\(name)-\(quer ? "quer" : "hoch")"
                    self.bild(datei)
                    let dt = self.zeZahl("dt"), soll = (quer ? 68 : 88) + 3 * dt
                    let vorher = self.zeZahl("sp"), st = self.zeZahl("st")
                    let hoehen = (self.zeZahl("hmin"), self.zeZahl("hmax"))
                    _ = self.rrRolle(quer ? 120 : 300, anker: self.app)
                    _ = self.rrRolle(quer ? 120 : 300, anker: self.app)
                    self.bild("\(datei)-gerollt")
                    let gerollt = self.zeZahl("st") - st, runter = self.zeZahl("sp") - vorher
                    _ = self.rrRolle(quer ? -110 : -300, anker: self.app)
                    self.warte(1)
                    let spruenge = self.zeZahl("sp") - vorher
                    teile.append("\(lage): Zuschlag \(dt), Zeile \(hoehen.0) bis \(hoehen.1) px (erwartet \(soll)), Lücke \(self.zeZahl("ab")), gerollt \(gerollt) px, Sprünge \(runter) hinunter und \(spruenge - runter) hinauf (grösster \(self.zeZahl("gr")) px), ragt heraus \(self.zeZahl("ue"))")
                    if hoehen.0 != soll || hoehen.1 != soll { fehler.append("\(lage): Zeile \(hoehen.0) bis \(hoehen.1) statt \(soll) px") }
                    if spruenge > 0 { fehler.append("\(lage): \(spruenge) Sprünge beim Rollen") }
                    if gerollt < 40 { fehler.append("\(lage): Liste rollt nicht") }
                    if self.zeZahl("ab") > 1 { fehler.append("\(lage): Lücke zwischen den Zeilen") }
                    if wert == "extra-small", dt >= 0 { fehler.append("\(lage): kleinste Textgrösse kommt in der Seite nicht an") }
                    if wert.hasPrefix("accessibility"), dt <= 0 { fehler.append("\(lage): grösste Textgrösse kommt in der Seite nicht an") }
                }
                XCUIDevice.shared.orientation = .portrait
                self.warte(1)
            }
        }
        let satz = teile.joined(separator: "; ")
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
        throw Bestanden(grund: satz)
    }
}

// MARK: - Blatt «Antworten» mit offener Tastatur (Auftrag 28.12.2026, Zweig mail-antworten-blatt-leer der Web-App)

/// Wege 57 bis 59, nur auf Wunsch. Gemessen wird in der Seite (Sonde, -RundgangBlatt), dazu die Tastatur des Systems.
/// «Senden» wird nie getippt, der Knopf in Postinos Feld auch nicht.
extension RundgangUITests {

    private func wb() -> [String: Any] { sonde()["wb"] as? [String: Any] ?? [:] }
    private func wbZahl(_ k: String) -> Int { (wb()[k] as? NSNumber)?.intValue ?? -1 }
    /// Lage eines Teils des Blatts: oben, unten, links, rechts in Punkten
    private func wbLage(_ stand: [String: Any], _ k: String) -> [Int]? {
        guard let a = stand[k] as? [NSNumber], a.count == 4 else { return nil }
        return a.map { $0.intValue }
    }
    private func wbTastaturOben() -> Int {
        let t = app.keyboards.firstMatch
        return t.exists ? Int(t.frame.minY) : Int(app.windows.firstMatch.frame.height)
    }
    private func wbSatz(_ stand: [String: Any]) -> String {
        var teile: [String] = []
        for (k, name) in [("ko", "Kopf"), ("an", "An"), ("be", "Betreff"), ("te", "Text"), ("bo", "Postino"), ("sa", "Satzfeld"), ("se", "Senden")] {
            if let l = wbLage(stand, k) { teile.append("\(name) \(l[0])–\(l[1])") } else { teile.append("\(name) fehlt") }
        }
        teile.append("Tastatur ab \(wbTastaturOben())")
        return teile.joined(separator: ", ")
    }
    /// Alles, was über der Tastatur stehen muss; leer, wenn es stimmt
    private func wbFehler(_ stand: [String: Any]) -> [String] {
        var fehler: [String] = []
        let oben: Int = (wbLage(stand, "ko")?[1] ?? 0) - 6
        let tastatur: Int = wbTastaturOben()
        let fuss: Int = wbLage(stand, "fu")?[0] ?? tastatur
        for (k, name) in [("an", "An"), ("be", "Betreff")] {
            guard let l = wbLage(stand, k) else { fehler.append("\(name) fehlt"); continue }
            if l[0] < oben || l[1] > fuss + 1 { fehler.append("\(name) nicht ganz sichtbar") }
        }
        let marke: Int = (stand["sm"] as? NSNumber)?.intValue ?? -1
        if marke <= oben || marke > fuss + 1 { fehler.append("Zeile mit der Schreibmarke nicht sichtbar (unten \(marke), Fuss ab \(fuss))") }
        for (k, name) in [("bo", "Postino"), ("se", "«Senden»")] {
            guard let l = wbLage(stand, k) else { fehler.append("\(name) fehlt"); continue }
            if l[1] > tastatur + 1 { fehler.append("\(name) unter der Tastatur") }
        }
        return fehler
    }
    private func wbOeffnen(_ betreff: String) throws {
        try neuStarten()
        try rrMailOeffnen(betreff)
        guard let knopf = warteAufTreffer(10, label("label == %@", "Antworten"), abY: 300) else { throw Abbruch(grund: "Knopf «Antworten» fehlt") }
        knopf.tap()
        guard warteBis(20, { self.wbZahl("da") == 1 }) else { throw Abbruch(grund: "«Antworten» öffnet kein Blatt mit Textfeld") }
        _ = warteBis(10) { self.app.keyboards.firstMatch.exists && self.wbZahl("kb") == 1 }
        warte(2)
    }
    private func wbTastatur(_ wo: String) throws {
        guard app.keyboards.firstMatch.exists, wbZahl("kb") == 1 else { throw Abbruch(grund: "\(wo): keine offene Tastatur") }
    }

    /// 1 bis 4: öffnen, Postinos Feld, zwölf Zeilen, Tastatur zu
    private func rrAntwortBlatt() throws {
        try mitArgumenten(["-RundgangBlatt"]) {
            try self.wbOeffnen("Messestand Bern")
            self.bild("57-antworten-offen")
            try self.wbTastatur("nach «Antworten»")
            var fehler: [String] = []
            var stand: [String: Any] = self.wb()
            var saetze: [String] = ["offen: " + self.wbSatz(stand)]
            fehler += self.wbFehler(stand)
            if stand["fo"] as? String != "text" { fehler.append("die Schreibmarke steht nicht im Text") }
            if self.wbZahl("vo") != 0 { fehler.append("Postinos Vorschläge stehen noch da") }
            if self.wbZahl("wo") != 0 { fehler.append("Postinos Name steht noch da") }
            if self.wbZahl("hi") != 0 { fehler.append("«Antwort an …» steht noch da") }

            // 2: Postinos Feld. Die Sonde misst Bild für Bild, wie weit sich seine Unterkante bewegt
            let postino = self.feld("Auftrag an")
            try self.tippe(postino, "Postinos Feld", sekunden: 8)
            let kommen = self.warteBis(8) { self.wbZahl("vo") == 1 && (self.wb()["fo"] as? String) == "postino" }
            self.warte(1.5)
            self.bild("57-postino-feld")
            stand = self.wb()
            let vorher: Int = self.wbLage(stand, "vor")?[1] ?? -1
            let nachher: Int = self.wbLage(stand, "sa")?[1] ?? -1
            let unterwegs: Int = self.wbZahl("ab")
            saetze.append("Postinos Feld: Unterkante vorher \(vorher), nachher \(nachher), unterwegs höchstens \(unterwegs) px daneben, Tastatur ab \(self.wbTastaturOben())")
            if !kommen { fehler.append("ein Tipp in Postinos Feld holt die Vorschläge nicht") }
            if vorher < 0 || nachher < 0 { fehler.append("Lage von Postinos Feld nicht messbar") } else if abs(nachher - vorher) > 4 || unterwegs > 4 { fehler.append("Postinos Feld springt") }

            // 3: zwölf Zeilen
            let text = self.feld("Nachricht")
            guard text.exists, let lage = self.wbLage(stand, "te") else { throw Abbruch(grund: "Textfeld «Nachricht» fehlt (\(saetze.joined(separator: "; ")))") }
            self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: CGFloat(lage[2]) + 60, dy: CGFloat(lage[0]) + 22)).tap()
            let imText = self.warteBis(6) { (self.wb()["fo"] as? String) == "text" }
            if imText {
                for n in 1...12 { self.app.typeText("Zeile \(n)" + (n < 12 ? "\n" : "")) }
                self.warte(1.5)
                self.bild("57-zwoelf-zeilen")
                stand = self.wb()
                let marke: Int = self.wbZahl("sm")
                let zeilen: Int = self.wbZahl("ze")
                let fuss: Int = self.wbLage(stand, "fu")?[0] ?? -1
                let kopf: Int = self.wbLage(stand, "ko")?[1] ?? 0
                saetze.append("zwölf Zeilen: \(zeilen) geschrieben, Schreibmarke unten \(marke), Postino ab \(fuss)")
                if zeilen != 12 || self.wbZahl("en") != 1 { fehler.append("es stehen \(zeilen) statt 12 Zeilen, oder die Schreibmarke ist nicht am Ende") }
                if marke > fuss || marke < kopf { fehler.append("die Schreibmarke liegt nicht über Postino") }
            } else {
                self.bild("57-zwoelf-zeilen")
                fehler.append("ein Tipp in den Text setzt die Schreibmarke nicht")
            }

            // 4: Tastatur zu
            if !self.wbTastaturZu() { fehler.append("die Tastatur liess sich nicht schliessen") }
            let ganz = self.warteBis(6) { self.wbZahl("vo") == 1 && self.wbZahl("wo") == 1 && self.wbZahl("kb") == 0 }
            self.warte(1)
            self.bild("57-tastatur-zu")
            saetze.append("Tastatur zu: " + self.wbSatz(self.wb()))
            if !ganz { fehler.append("ohne Tastatur steht nicht die volle Karte von Postino da") }
            let satz = saetze.joined(separator: "; ")
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
            throw Bestanden(grund: satz)
        }
    }

    /// Tipp auf den Titel des Blatts. rrTastaturZu tippt auf 22 % der Höhe, dort liegt hier «Betreff»: die Tastatur blieb offen
    private func wbTastaturZu() -> Bool {
        let tastatur = app.keyboards.firstMatch
        guard tastatur.exists else { return true }
        let kopf: [Int] = wbLage(wb(), "ko") ?? [70, 132]
        let mitte = CGVector(dx: app.windows.firstMatch.frame.width * 0.5, dy: CGFloat(kopf[0] + kopf[1]) / 2)
        app.coordinate(withNormalizedOffset: .zero).withOffset(mitte).tap()
        return warteBis(12) { !tastatur.exists }
    }

    /// 5: lange Adresse und langer Betreff enden in «…»
    private func rrAntwortLang() throws {
        try mitArgumenten(["-RundgangBlatt"]) {
            try self.wbOeffnen("Einladung zur Besichtigung")
            self.bild("58-antworten-lang")
            try self.wbTastatur("nach «Antworten»")
            let stand: [String: Any] = self.wb()
            var fehler: [String] = self.wbFehler(stand)
            if self.wbZahl("ka") != 1 { fehler.append("die Adresse endet nicht in «…»") }
            if self.wbZahl("kb2") != 1 { fehler.append("der Betreff endet nicht in «…»") }
            if let an = self.wbLage(stand, "an"), let cc = self.wbLage(stand, "cc"), an[3] > cc[2] + 1 { fehler.append("die Adresse liegt unter «CC/BCC»") }
            if !self.wbTastaturZu() { fehler.append("die Tastatur liess sich nicht schliessen") }
            self.warte(1)
            self.bild("58-antworten-lang-zu")
            let satz = self.wbSatz(stand)
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
            throw Bestanden(grund: satz)
        }
    }

    /// 6: kein Ring um das Blatt «Neues To-do»
    private func rrTodoOhneRing() throws {
        try mitArgumenten(["-RundgangBlatt"]) {
            try self.neuStarten()
            try self.rrGehe("/aufgaben")
            self.warte(1.5)
            try self.tippe(self.element("Neues To-do", in: self.app), "Knopf Neues To-do", sekunden: 12)
            guard self.warteBis(10, { self.wbZahl("ri") >= 0 }) else { throw Abbruch(grund: "Blatt «Neues To-do» öffnet nicht") }
            var ring = false
            _ = self.warteBis(3) { if self.wbZahl("ri") == 1 { ring = true }; return false }
            let inhalt: Double? = self.rrImBild(20, NSPredicate(format: "label == %@ OR label == %@", "An einen Bot geben", "Hinzufügen"))
            self.warte(1)
            self.bild("59-neues-todo")
            if self.wbZahl("ri") == 1 { ring = true }
            let fokus: Int = self.wbZahl("fv")
            if ring { throw Abbruch(grund: "um das Blatt «Neues To-do» steht ein Ring") }
            if inhalt == nil { throw Hinweis(grund: "kein Ring, aber der Inhalt des Blatts stand nach 20 s nicht im Bild") }
            throw Bestanden(grund: "kein Ring in der Seite (Blatt mit sichtbarem Fokus: \(fokus == 1 ? "ja" : "nein")), Bild 59-neues-todo ansehen")
        }
    }

    // MARK: Leeres Bild der offenen Mail im Querformat

    static let textUnlesbar = "Text der Mail für den Test nicht lesbar"
    /// Vier Fälle, im Wechsel dreimal gefahren; jeder beginnt mit einem Neustart der App
    static let querFaelle: [(name: String, wort: String, argumente: [String])] = [
        ("unveraendert", "unverändert", ["-RundgangKnoepfeSpaeter"]),
        ("raender-aus", "Ränder aus", ["-RundgangRaenderAus"]),
        ("knoepfe-aus", "Knöpfe ohne backdrop-filter", ["-RundgangKnoepfeAus"]),
        ("beides-aus", "Ränder aus und Knöpfe ohne backdrop-filter", ["-RundgangRaenderAus", "-RundgangKnoepfeAus"]),
        // Zum Vergleich eine Seite ohne Mail: dasselbe Fehlbild dort heisst, es liegt am Drehen oder an der Hülle
        ("todos", "To-dos statt Mail", []),
    ]

    private func rrQuerFall(_ fall: Int, _ mal: Int) throws {
        let f = Self.querFaelle[fall]
        try mitArgumenten(["-RundgangQuer"] + f.argumente) {
            defer { XCUIDevice.shared.orientation = .portrait }
            try self.neuStarten()
            if f.name == "todos" {
                try self.rrGehe("/aufgaben")
                _ = self.warteBis(15) { self.element("Neues To-do", in: self.app).exists }
                self.warte(2)
            } else {
                try self.rrMailOeffnen()
            }
            // Ab hier keine Berührung und keine Abfrage bis zum letzten Bild. Die Sonde liest die Seite von selbst alle 0,5 s
            let drehen = Date()
            XCUIDevice.shared.orientation = .landscapeLeft
            var bilder: [(soll: Int, zeit: TimeInterval, bild: XCUIScreenshot)] = []
            for s in [1, 3, 6, 8, 10] {
                let rest: Double = Double(s) - Date().timeIntervalSince(drehen)
                if rest > 0 { Thread.sleep(forTimeInterval: rest) }
                let bild = XCUIScreen.main.screenshot()
                // Zeitpunkt nach dem Bild, gleiche Uhr wie die Seite: auf langsamen Macs dauern Drehen und Bild je bis eine Minute
                bilder.append((s, Date().timeIntervalSince1970, bild))
                // Nur «unverändert»: die Sonde nimmt den Knöpfen jetzt das Glas, ohne Berührung (Nachricht des Systems an die App)
                if s == 6 { CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName("rundgang.knoepfe" as CFString), nil, nil, true) }
            }
            self.warte(1)
            let w: [String: Any] = self.sonde()["qu"] as? [String: Any] ?? [:]
            let flaechen: [CGRect] = self.adressFlaechen()
            let gedreht: Double = ((w["t0"] as? NSNumber)?.doubleValue ?? 0) / 1000
            let groessen: String = self.querWert(w, "gr")
            for b in bilder {
                let seit: Double = gedreht > 0 ? b.zeit - gedreht : -1
                let breiteDann: String = self.querBreite(groessen, seit)
                let text: String = "\(f.wort), Durchgang \(mal): \(String(format: "%.1f", seit)) s seit dem Drehen, innerWidth \(breiteDann)"
                let png: Data? = self.querBeschriftet(self.rrAufrecht(b.bild.image), flaechen, text)
                try? png?.write(to: self.ausgabe.appendingPathComponent("63-\(f.name)-\(mal)-\(b.soll)s-ios-\(self.kennung)-\(self.thema).png"))
            }
            let breit: Int = (w["w"] as? NSNumber)?.intValue ?? 0
            let hoch: Int = (w["h"] as? NSNumber)?.intValue ?? 0
            guard breit > hoch, let knoepfe = w["k"] as? [[String: Any]], !knoepfe.isEmpty else {
                throw Abbruch(grund: "Fall «\(f.wort)»: die Seite steht nicht im Querformat oder die Mail ist nicht offen")
            }
            let schirm = CGRect(x: 0, y: 0, width: breit, height: hoch)
            var rahmen: [(ort: String, r: CGRect)] = []
            var teile: [String] = []
            var domFehlt = 0
            for k in knoepfe {
                let r: CGRect = self.querRahmen(k["r"])
                let ort: String = k["a"] as? String ?? "?"
                rahmen.append((ort, r))
                let d: Double = (k["d"] as? NSNumber)?.doubleValue ?? -1
                let sd: Double = (k["sd"] as? NSNumber)?.doubleValue ?? -1
                let glas: Int = (k["f"] as? NSNumber)?.intValue ?? -1
                let drin: Bool = schirm.contains(r)
                if d < 1 || (sd >= 0 && sd < 1) || !drin { domFehlt += 1 }
                teile.append("\(ort) \(self.rahmenText(r)) Deckkraft \(d)/\(sd) Glas \(glas)")
            }
            let textRahmen: CGRect = self.querRahmen(w["t"])
            let betreffRahmen: CGRect = self.querRahmen(w["b"])
            var verlauf: [String] = []
            var leer: [Int] = []
            for b in bilder {
                let aufrecht: UIImage = self.rrAufrecht(b.bild.image)
                let oben: [Int] = rahmen.filter { $0.ort == "oben" }.map { self.rrKontrast(aufrecht, $0.r) }
                let unten: [Int] = rahmen.filter { $0.ort == "unten" }.map { self.rrKontrast(aufrecht, $0.r) }
                let betreff: Int = betreffRahmen.isEmpty ? -1 : self.rrKontrast(aufrecht, betreffRahmen)
                // Nur der Teil des Texts zwischen Kopf und Leiste
                let mitte = CGRect(x: 0, y: 60, width: breit, height: max(1, hoch - 130))
                let sicht: CGRect = textRahmen.intersection(mitte)
                let text: Int = (!sicht.isNull && sicht.height > 20) ? self.rrKontrast(aufrecht, sicht) : -1
                let zeit = String(format: "%.1f", b.zeit - gedreht)
                verlauf.append("\(zeit) s: oben \(oben), unten \(unten), Betreff \(betreff), Text \(text)")
                if (oben.max() ?? 0) < 60 { leer.append(b.soll) }
            }
            let nachgesetzt: Int = (w["gz"] as? NSNumber)?.intValue ?? -1
            var satz: String = "Fall «\(f.wort)», Durchgang \(mal), Stand \(self.querWert(w, "vs"))"
            satz += "; Kontrast ohne Berührung, Zeit seit die Seite quer steht: " + verlauf.joined(separator: "; ")
            satz += "; Ränder sichtbar \(self.querWert(w, "ra")) mit \(self.querWert(w, "rf")) Unschärfen"
            if nachgesetzt >= 0 { satz += "; Knöpfe ohne Glas gesetzt nach \(nachgesetzt) ms" }
            satz += "; Seite: Text \(self.querWert(w, "tl")) Zeichen, \(self.rahmenText(textRahmen)) Deckkraft \(self.querWert(w, "td"))"
            satz += ", Betreff \(self.rahmenText(betreffRahmen)) Deckkraft \(self.querWert(w, "bd")), "
            satz += teile.joined(separator: " | ")
            satz += "; Grössen im Verlauf \(self.querWert(w, "gr")), Hülle \(self.querWert(w, "na"))"
            if domFehlt > 0 { satz += "; \(domFehlt) Knöpfe in der Seite nicht mit Deckkraft 1 im Bild" }
            if !leer.isEmpty {
                let wann: String = leer.map { String($0) }.joined(separator: ", ")
                throw Hinweis(grund: "Kopf leer nach \(wann) s. " + satz)
            }
            throw Bestanden(grund: "Kopf in allen fünf Bildern da. " + satz)
        }
    }

    /// Fensterbreite der Seite zu einem Zeitpunkt, aus dem Verlauf der Sonde («Millisekunden:BreitexHöhe», mit Leerzeichen getrennt)
    private func querBreite(_ verlauf: String, _ seit: Double) -> String {
        var letzte = "?"
        for (n, teil) in verlauf.split(separator: " ").enumerated() {
            let paar = teil.split(separator: ":")
            guard paar.count == 2, let ms = Double(paar[0]) else { continue }
            if n == 0 || (seit >= 0 && ms / 1000 <= seit) { letzte = String(paar[1].prefix { $0 != "x" }) }
        }
        return letzte
    }
    /// Bild aufrecht, Adressen geschwärzt, darunter ein Streifen mit der Beschriftung (verdeckt nichts von der Seite)
    private func querBeschriftet(_ bild: UIImage, _ flaechen: [CGRect], _ text: String) -> Data? {
        let format = UIGraphicsImageRendererFormat()
        format.scale = bild.scale
        let ganz = CGSize(width: bild.size.width, height: bild.size.height + 26)
        return UIGraphicsImageRenderer(size: ganz, format: format).image { ctx in
            UIColor.white.setFill()
            ctx.fill(CGRect(origin: .zero, size: ganz))
            bild.draw(at: .zero)
            UIColor.black.setFill()
            for f in flaechen where f.width > 0 && f.height > 0 { ctx.fill(f.insetBy(dx: -6, dy: -6)) }
            let art: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: 14, weight: .semibold), .foregroundColor: UIColor.black]
            (text as NSString).draw(at: CGPoint(x: 10, y: bild.size.height + 4), withAttributes: art)
        }.pngData()
    }
    private func querWert(_ w: [String: Any], _ k: String) -> String {
        if let z = w[k] as? NSNumber { return z.stringValue }
        return w[k] as? String ?? "?"
    }
    private func querRahmen(_ wert: Any?) -> CGRect {
        guard let a = wert as? [NSNumber], a.count == 4 else { return .zero }
        return CGRect(x: a[0].doubleValue, y: a[1].doubleValue, width: a[2].doubleValue, height: a[3].doubleValue)
    }
}

// MARK: - Runde 740: Zurückwischen, Kalender je Konto, Pendenzen (Auftrag 29.12.2026, dev 334b32ffe)

/// Wege 70 bis 78, nur auf Wunsch. Pendenzen und der zweite Kalender sind nachgestellt (Sonde, -RundgangRunde), auf dem Server
/// ändert sich nichts. Die Haptik belegt der Simulator nicht.
extension RundgangUITests {

    private func ru(_ k: String) -> Int { ((sonde()["ru"] as? [String: Any])?[k] as? NSNumber)?.intValue ?? -1 }
    /// Ein Zug mit dem Finger, in Punkten des Bildschirms
    private func ruZug(x: CGFloat, y: CGFloat, dx: CGFloat, dy: CGFloat = 0, tempo: CGFloat = 500, halten: TimeInterval = 0.2) {
        let start = app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: dx, dy: dy)), withVelocity: XCUIGestureVelocity(rawValue: tempo), thenHoldForDuration: halten)
        warte(1.5)
    }
    private func ruZurueck(y: CGFloat? = nil) { ruZug(x: 6, y: y ?? app.windows.firstMatch.frame.height * 0.5, dx: 220) }
    private func ruRunde(_ dazu: [String] = [], _ block: () throws -> Void) throws {
        try mitArgumenten(["-RundgangRunde"] + dazu) {
            try self.neuStarten()
            try block()
        }
    }
    private func ruUrteil(_ fehler: [String], _ teile: [String]) throws {
        let satz: String = teile.joined(separator: "; ")
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
        throw Bestanden(grund: satz)
    }

    /// Zurückwischen 1, 2: Mail, auf einer ungelesenen Zeile begonnen; offene Mail
    private func ruZurueckMail() throws {
        let film = rrFilmAn("70-zurueck-mail")
        defer { rrFilmAus("70-zurueck-mail") }
        var fehler: [String] = [], teile: [String] = []
        try rrGehe("/heute")
        if !ruLink("/mail") { throw Abbruch(grund: "/mail öffnet nicht in der laufenden App") }
        guard let zeile = warteAufTreffer(25, label("label CONTAINS %@", "Marco Keller"), abY: 125) else { throw Abbruch(grund: "nachgestellte Mail fehlt in der Liste") }
        let vorher: String = zeile.label
        ruZurueck(y: zeile.frame.midY)
        bild("70-mail-zu-heute")
        teile.append("aus der Liste nach \(pfad())")
        if !warteAufPfad("/heute", 4) { fehler.append("Wisch in der Liste führt nicht zu Heute") }
        try rrGehe("/mail")
        if let danach = warteAufTreffer(25, label("label CONTAINS %@", "Marco Keller"), abY: 125) {
            if danach.label != vorher { fehler.append("die ungelesene Zeile hat sich geändert") }
            danach.tap()
        }
        guard warteAufTreffer(15, label("label ENDSWITH %@", "zu dieser Mail")) != nil else { throw Abbruch(grund: "die Mail öffnet nicht") }
        warte(1)
        ruZurueck()
        bild("70-offen-zu-liste")
        let liste = warteAufTreffer(5, label("label CONTAINS %@", "Marco Keller"), abY: 125) != nil
        teile.append("aus der offenen Mail nach \(pfad()), Liste \(liste ? "da" : "fehlt")")
        if !liste || pfad() != "/mail" { fehler.append("Wisch in der offenen Mail führt nicht zur Liste") }
        ruZurueck()
        bild("70-liste-zu-heute")
        if !warteAufPfad("/heute", 4) { fehler.append("der zweite Wisch führt nicht zu Heute") }
        if !film { teile.append("Film lief nicht an") }
        try ruUrteil(fehler, teile)
    }

    /// Zurückwischen 3: über der offenen Mail steht Postis Blatt oder ein Entwurf
    private func ruZurueckBlatt() throws {
        var fehler: [String] = [], teile: [String] = []
        try rrMailOeffnen()
        try tippe(element("Antworten", in: app), "Knopf Antworten")
        guard warteBis(15, { self.textEingaben().contains { $0.isHittable } }) else { throw Abbruch(grund: "Blatt «Antworten» öffnet nicht") }
        warte(1.5)
        let text = feld("Nachricht")
        if app.keyboards.firstMatch.exists { app.typeText("Bleibt stehen") }
        warte(1)
        ruZurueck(y: 160)
        bild("71-entwurf-nach-wisch")
        let steht = text.exists && (text.value as? String ?? "").contains("Bleibt stehen")
        teile.append("Entwurf: Pfad \(pfad()), Text \(steht ? "steht" : "fehlt")")
        if !steht || pfad() != "/mail" { fehler.append("der Entwurf übersteht den Wisch nicht") }
        try neuStarten()
        try rrMailOeffnen()
        guard let bot = warteAufTreffer(8, label("label ENDSWITH %@", "zu dieser Mail")) else { throw Abbruch(grund: "Knopf des Bots fehlt") }
        bot.tap()
        warte(2.5)
        ruZurueck(y: app.windows.firstMatch.frame.height * 0.7)
        bild("71-posti-nach-wisch")
        teile.append("Blatt des Bots: Pfad \(pfad())")
        if pfad() != "/mail" { fehler.append("der Wisch über dem Blatt des Bots verlässt Mail") }
        try ruUrteil(fehler, teile)
    }

    /// Zurückwischen 4 und Gegenprobe Mail: aus der Mitte nach rechts und nach links
    private func ruMailMitte() throws {
        try rrGehe("/mail")
        guard let zeile = warteAufTreffer(25, label("label CONTAINS %@", "Marco Keller"), abY: 125) else { throw Abbruch(grund: "nachgestellte Mail fehlt in der Liste") }
        let y: CGFloat = zeile.frame.midY
        let sicht = { (woerter: [String]) -> String? in self.treffbar(NSPredicate(format: "label IN %@", woerter as NSArray))?.label }
        var fehler: [String] = [], teile: [String] = []
        ruZug(x: 190, y: y, dx: 100)
        bild("72-mitte-rechts")
        let rechts: String? = sicht(["Gelesen", "Ungelesen", "Als gelesen markieren", "Als ungelesen markieren"])
        teile.append("nach rechts: \(rechts ?? "kein Knopf")")
        if pfad() != "/mail" { fehler.append("ein Zug aus der Mitte verlässt Mail") }
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 200, dy: 100)).tap()
        warte(1.5)
        ruZug(x: 260, y: y, dx: -110)
        bild("72-mitte-links")
        let links: String? = sicht(["Archivieren", "Mehr", "Archiv"])
        teile.append("nach links: \(links ?? "kein Knopf")")
        if fehler.isEmpty && (rechts == nil || links == nil) { throw Hinweis(grund: teile.joined(separator: "; ") + ", Bilder 72 ansehen") }
        try ruUrteil(fehler, teile)
    }

    /// Zurückwischen 5: Kalender, und mit offenem Termin-Blatt
    private func ruZurueckKalender() throws {
        var fehler: [String] = [], teile: [String] = []
        try rrGehe("/heute")
        if !ruLink("/calendar") { throw Abbruch(grund: "/calendar öffnet nicht in der laufenden App") }
        guard let termin = warteAufTreffer(25, label("label CONTAINS %@", "Tagesstart"), abY: 125) else { throw Abbruch(grund: "nachgestellte Termine fehlen") }
        termin.tap()
        warte(2.5)
        bild("73-termin-blatt")
        ruZurueck(y: app.windows.firstMatch.frame.height * 0.75)
        bild("73-termin-nach-wisch")
        teile.append("mit Blatt: Pfad \(pfad())")
        if pfad() != "/calendar" { fehler.append("mit offenem Termin-Blatt verlässt der Wisch den Kalender") }
        try rrGehe("/heute")
        if !ruLink("/calendar") { throw Abbruch(grund: "/calendar öffnet nicht in der laufenden App") }
        warte(1.5)
        ruZurueck()
        bild("73-kalender-zurueck")
        teile.append("ohne Blatt: Pfad \(pfad())")
        if !warteAufPfad("/heute", 4) { fehler.append("der Wisch im Kalender führt nicht zurück") }
        try ruUrteil(fehler, teile)
    }

    /// Ein Link in die laufende App: `app.open` startet sie jedes Mal neu (Film 70, 29.12.2026), dann fehlt der Verlauf
    private func ruLink(_ ziel: String) -> Bool {
        guard let url = URL(string: "spacemedia://oeffne?pfad=\(ziel)") else { return false }
        XCUIDevice.shared.system.open(url)
        let da: Bool = warteAufPfad(ziel, 12)
        warte(1.5)
        return da
    }

    /// Zurückwischen 6, 7: je Seite genau ein Schritt. Zuerst in der laufenden App: von Heute über To-dos auf die Seite, der Wisch
    /// muss auf To-dos enden. Danach je Seite ein Kaltstart über den Link: ohne Vorgeschichte gilt die Regel der App, «Heute»
    private func ruZurueckSeiten() throws {
        var fehler: [String] = [], teile: [String] = []
        let ladung = { () -> Int in (self.sonde()["ld"] as? NSNumber)?.intValue ?? -1 }
        let beginn: Int = ladung()
        let seiten: [(ziel: String, vor: String)] = [("/aufgaben", "/heute"), ("/dashboard/chat", "/aufgaben"), ("/projekte", "/aufgaben"), ("/papierkorb", "/aufgaben"),
                                                    ("/finanzen", "/aufgaben"), ("/auftraege", "/aufgaben")]
        for s in seiten {
            let name = String(s.ziel.dropFirst()).replacingOccurrences(of: "/", with: "-")
            var offen: String? = nil
            // Ein Link über einer unberührten Seite zählt seit bea2cf18c nicht als Herkunft: zuerst die Seite anfassen
            ruZug(x: 200, y: 500, dx: 0, dy: -60, tempo: 400, halten: 0.1)
            for schritt in ["/heute", s.vor, s.ziel] where offen == nil && pfad() != schritt {
                if !ruLink(schritt) { offen = schritt }
            }
            if let offen { teile.append("\(name): \(offen) öffnet nicht in der laufenden App, Pfad \(pfad())"); bild("74-\(name)"); continue }
            bild("74-\(name)-vor")
            ruZurueck()
            _ = warteAufPfad(s.vor, 4)
            warte(1)
            let ende: String = pfad()
            bild("74-\(name)")
            let verlauf: String = sonde()["vl"] as? String ?? "?"
            teile.append("\(name): nach \(ende)")
            if ende == s.ziel { fehler.append("\(name): der Wisch tut nichts [\(verlauf)]") } else if ende != s.vor { fehler.append("\(name): endet auf \(ende) statt \(s.vor) [\(verlauf)]") }
        }
        teile.append("neu geladen \(ladung() - beginn)×")
        for s in seiten {
            let name = String(s.ziel.dropFirst()).replacingOccurrences(of: "/", with: "-")
            do { try rrGehe(s.ziel) } catch let a as Abbruch { teile.append("\(name) kalt: öffnet nicht (\(a.grund))"); continue }
            warte(1.5)
            ruZurueck()
            _ = warteAufPfad("/heute", 4)
            let ende: String = pfad()
            bild("74-\(name)-kalt")
            teile.append("\(name) kalt: nach \(ende)")
            let verlauf: String = sonde()["vl"] as? String ?? "?"
            if ende != "/heute" { fehler.append("\(name) nach Kaltstart über den Link: endet auf \(ende) statt /heute [\(verlauf)]") }
        }
        try rrGehe("/projekte")
        warte(2)
        let karte = app.links.matching(NSPredicate(format: "label CONTAINS[c] %@", "Projekt")).allElementsBoundByIndex.first { $0.isHittable && $0.frame.minY > 125 }
        if let karte {
            karte.tap()
            if warteBis(10, { self.pfad().hasPrefix("/projekte/") }) {
                warte(1.5)
                ruZurueck()
                let ok = warteBis(5) { self.pfad() == "/projekte" }
                teile.append("ein Projekt: nach \(pfad())")
                if !ok { fehler.append("ein Projekt: der Wisch führt nicht zur Liste") }
            } else { teile.append("ein Projekt: Karte öffnet kein Projekt") }
        } else { teile.append("ein Projekt: das Testkonto zeigt keines, nicht geprüft") }
        bild("74-projekt")
        try ruUrteil(fehler, teile)
    }

    /// Kalender je Konto 1, 2: Kaltstart, der zweite kommt dazu
    private func ruKalenderZwei() throws {
        try ruRunde(["-RundgangRundeKalender", "-RundgangRundeLang"]) {
            try self.rrGehe("/calendar")
            let eins = self.rrText("label CONTAINS %@", "Schnell Eins"), langsam = self.rrText("label CONTAINS %@", "Langsam Eins")
            guard eins.waitForExistence(timeout: 20) else { self.bild("75-erster"); throw Abbruch(grund: "der schnelle Kalender erscheint nicht") }
            let schonDa = langsam.exists
            let lage: CGFloat = eins.frame.minY
            self.bild("75-erster")
            let doppelt = { () -> Int in
                let alle: [XCUIElement] = self.app.descendants(matching: .any).matching(self.label("label BEGINSWITH %@", "In beiden Kalendern")).allElementsBoundByIndex
                var hoehen: Set<Int> = []
                for e in alle where e.exists && e.frame.height > 0 { hoehen.insert(Int(e.frame.midY / 40)) }
                return hoehen.count
            }
            let frueh: Int = doppelt()
            let kam = langsam.waitForExistence(timeout: 70)
            self.warte(1)
            self.bild("75-beide")
            let sprung: Int = Int(abs(eins.frame.minY - lage).rounded())
            let spaet: Int = doppelt()
            var fehler: [String] = []
            if schonDa { fehler.append("beide standen schon beim ersten Bild, der Zwischenstand ist nicht belegt") }
            if !kam { fehler.append("der langsame Kalender kommt nicht dazu") }
            if sprung > 2 { fehler.append("der erste Termin springt um \(sprung) Punkte") }
            if frueh > 1 || spaet > 1 { fehler.append("der Termin in beiden Kalendern steht mehrfach") }
            try self.ruUrteil(fehler, ["erster Termin bewegt sich um \(sprung) Punkte", "Termin in beiden: \(frueh) mal beim Laden, \(spaet) mal danach"])
        }
    }

    /// Kalender je Konto 3: während des Ladens löschen. Der Termin ist erfunden, das Löschen bleibt in der Sonde
    private func ruKalenderLoeschen() throws {
        try ruRunde(["-RundgangRundeKalender", "-RundgangRundeLang"]) {
            try self.rrGehe("/calendar")
            guard let zwei = self.warteAufTreffer(20, self.label("label CONTAINS %@", "Schnell Zwei"), abY: 125) else { throw Abbruch(grund: "der schnelle Kalender erscheint nicht") }
            zwei.tap()
            self.warte(2)
            self.bild("76-blatt")
            if let mehr = self.warteAufTreffer(5, NSPredicate(format: "label BEGINSWITH %@", "Mehr")) { mehr.tap(); self.warte(1) }
            try self.tippe(self.element("Termin löschen", in: self.app), "«Termin löschen»", sekunden: 6)
            self.warte(1)
            if self.ru("lo") == 0, let ja = self.treffbar(NSPredicate(format: "label IN %@", ["Löschen", "Termin löschen", "Ja, löschen"] as NSArray)) { ja.tap() }
            let gemeldet = self.warteBis(12) { self.ru("lo") > 0 }
            let nochLaden = self.ru("t2") == 0
            self.bild("76-geloescht")
            _ = self.rrText("label CONTAINS %@", "Langsam Eins").waitForExistence(timeout: 60)
            self.warte(3)
            self.bild("76-fertig")
            let wieder = self.rrText("label CONTAINS %@", "Schnell Zwei").exists
            var fehler: [String] = []
            if !gemeldet { fehler.append("das Löschen ging nicht hinaus") }
            if wieder { fehler.append("der gelöschte Termin steht wieder da") }
            if !nochLaden { throw Hinweis(grund: "gelöscht erst nach dem Laden, nicht der verlangte Fall; Termin danach \(wieder ? "da" : "weg")") }
            try self.ruUrteil(fehler, ["gelöscht während des Ladens, danach \(wieder ? "da" : "weg")"])
        }
    }

    /// Kalender je Konto 4: die Verbindung bricht während des Ladens ab (nachgestellt, der Simulator kennt keinen Flugmodus)
    private func ruKalenderAbbruch() throws {
        try ruRunde(["-RundgangRundeKalender", "-RundgangRundeAbbruch"]) {
            try self.rrGehe("/calendar")
            guard self.rrText("label CONTAINS %@", "Schnell Eins").waitForExistence(timeout: 20) else { throw Abbruch(grund: "der schnelle Kalender erscheint nicht") }
            let meldung = self.rrText("label CONTAINS %@", "liess sich nicht laden").waitForExistence(timeout: 25)
            self.bild("77-abbruch")
            _ = self.warteBis(12) { self.ru("t2") == 1 }
            let inSeite: String = "in der Seite \(self.ru("me")) mal gesehen (alle 0.25 s), \(self.ru("ms")) ms nach dem Abbruch"
            let bleibt = self.rrText("label CONTAINS %@", "Schnell Eins").exists
            var fehler: [String] = []
            if !meldung { fehler.append("keine Meldung nach dem Abbruch") }
            if !bleibt { fehler.append("das Geladene ist weg") }
            try self.ruUrteil(fehler, ["Meldung \(meldung ? "da" : "fehlt"), Geladenes \(bleibt ? "da" : "weg")", inSeite, "Kalender \(self.ru("an")) mal abgefragt"])
        }
    }

    /// Wischen bei den Pendenzen, sechs Schritte ohne die Gegenprobe (Weg 72)
    private func ruPendenzen() throws {
        try ruRunde {
            let film = self.rrFilmAn("78-pendenzen")
            defer { self.rrFilmAus("78-pendenzen") }
            var fehler: [String] = [], teile: [String] = []
            let auf = { () throws -> CGRect in
                if self.pfad() != "/sitzungen/pendenzen" {
                    for z in ["/sitzungen", "/sitzungen/pendenzen"] where !self.ruLink(z) { throw Abbruch(grund: "\(z) öffnet nicht in der laufenden App") }
                }
                guard self.rrText("label CONTAINS %@", "(erfunden)").waitForExistence(timeout: 20), self.warteBis(5, { self.ru("zn") > 0 }) else { throw Abbruch(grund: "nachgestellte Pendenzen fehlen (Pfad \(self.pfad()))") }
                self.warte(1)
                let knoepfe: [XCUIElement] = self.app.buttons.matching(self.label("label CONTAINS %@", "(erfunden)")).allElementsBoundByIndex
                guard let zeile = knoepfe.first(where: { $0.isHittable && $0.frame.minY > 160 && $0.frame.width > 120 }) else { throw Abbruch(grund: "keine Pendenz bedienbar") }
                return zeile.frame
            }
            // 3 und 4 rechnen mit der Grenze: 60 Prozent der Zeile
            let weit: CGFloat = self.app.windows.firstMatch.frame.width * 0.6 + 60
            var f: CGRect = try auf()
            let offen: Int = self.ru("off")

            self.ruZug(x: 6, y: f.midY, dx: weit)
            self.bild("78-rand")
            teile.append("vom Rand: Pfad \(self.pfad()), erledigt \(self.ru("er"))")
            if self.ru("er") != 0 { fehler.append("ein Zug vom linken Rand erledigt die Pendenz") }
            if self.pfad() == "/sitzungen/pendenzen" { fehler.append("ein Zug vom linken Rand führt nicht zurück") } else if self.pfad() != "/sitzungen" { fehler.append("ein Zug vom linken Rand endet auf \(self.pfad()) statt /sitzungen") }

            f = try auf()
            self.ruZug(x: 120, y: f.midY, dx: 90, tempo: 250)
            self.bild("78-kurz")
            teile.append("kurz: \(self.ru("of")) Zeile offen")
            if self.ru("of") != 1 || self.ru("er") != 0 { fehler.append("nach einem kurzen Zug bleibt «Erledigt» nicht stehen") }
            self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 200, dy: f.midY + 150)).tap()
            self.warte(1.2)
            if self.ru("of") != 0 || self.ru("bl") == 1 { self.bild("78-daneben"); fehler.append(self.ru("bl") == 1 ? "ein Tipp daneben schliesst die Zeile und öffnet zugleich die andere Pendenz" : "ein Tipp daneben schliesst die Zeile nicht") }
            if self.ru("bl") == 1 { try self.neuStarten(); f = try auf() }
            self.ruZug(x: 120, y: f.midY, dx: 90, tempo: 250)
            if let knopf = self.treffbar(self.label("label == %@", "Erledigt"), abY: f.minY - 10) { knopf.tap() }
            // Mit «Rückgängig» geht die Meldung an den Server erst später hinaus
            if !self.warteBis(12, { self.ru("er") == 1 }) { fehler.append("ein Tipp auf «Erledigt» erledigt nicht") }
            self.bild("78-tipp")

            f = try auf()
            self.ruZug(x: 110, y: f.midY, dx: weit, tempo: 600)
            if !self.warteBis(12, { self.ru("er") == 2 }) { fehler.append("ein weiter Zug erledigt nicht") }
            self.bild("78-weit")
            teile.append("erledigt \(self.ru("er")) von 2, offen \(self.ru("off")) statt \(offen - 2)")

            // 5: senkrecht rollen, die Zeilen bleiben
            f = try auf()
            self.ruZug(x: 200, y: 560, dx: 60, dy: -260, tempo: 500)
            let seitlich: Int = self.ru("mx")
            self.bild("78-schraeg")
            teile.append("schräg gerollt: grösste Bewegung zur Seite \(seitlich) px")
            if seitlich > 1 { fehler.append("beim schrägen Rollen bewegt sich eine Zeile") }
            teile.append("über die Grenze und zurück: Weg 88; der Puls an der Grenze ist nicht geprüft")
            if !film { teile.append("Film lief nicht an") }
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - Grosse Schrift (Auftrag 29.12.2026, dev a8b7aadc5)

/// Wege 80 bis 85, nur auf Wunsch: jedes Blatt bei normaler und bei grösster Textgrösse des iPhones. Nur öffnen und
/// fotografieren; Freigabe, Dokument und Pendenz sind nachgestellt (Sonde, -RundgangGross, -RundgangRunde).
extension RundgangUITests {

    /// Textgrösse des Simulators; umgestellt wird sie vom Skript (helfer in rundgang-release.sh)
    private func grStelle(_ wert: String) -> Bool {
        let datei: String = ausgabe.appendingPathComponent(".gross-\(wert)").path
        try? FileManager.default.removeItem(atPath: datei + ".steht")
        FileManager.default.createFile(atPath: datei, contents: Data())
        return warteBis(20) { FileManager.default.fileExists(atPath: datei + ".steht") }
    }
    private func gr(_ k: String) -> Int { ((sonde()["gr"] as? [String: Any])?[k] as? NSNumber)?.intValue ?? -1 }

    private func grPaar(_ name: String, _ dazu: [String] = [], _ auf: () throws -> Void) throws {
        defer { _ = grStelle("large") }
        var fehler: [String] = [], teile: [String] = [], hinweise: [String] = []
        try mitArgumenten(["-RundgangGross"] + dazu) {
            for (wert, stufe) in [("large", "normal"), ("accessibility-extra-extra-extra-large", "gross")] {
                guard self.grStelle(wert) else { fehler.append("\(stufe): Textgrösse liess sich nicht stellen"); continue }
                do {
                    try self.neuStarten()
                    try auf()
                    self.warte(2)
                } catch let a as Abbruch { fehler.append("\(stufe): \(a.grund)"); self.bild("\(name)-\(stufe)"); continue }
                self.bild("\(name)-\(stufe)")
                let dt: Int = self.gr("dt"), ragt: Int = self.gr("ue"), eng: Int = self.gr("ab")
                teile.append("\(stufe): Zuschlag \(dt) px")
                if stufe == "gross" && dt < 6 { fehler.append("die grösste Textgrösse kommt in der Seite nicht an (Zuschlag \(dt))") }
                if stufe == "normal" && dt != 0 { fehler.append("normal: Zuschlag \(dt) statt 0") }
                if ragt > 0 { hinweise.append("\(stufe): \(ragt) Teile ragen seitlich hinaus") }
                if eng > 0 { hinweise.append("\(stufe): \(eng) Knöpfe zu eng für ihren Text") }
                if ragt + eng > 0 { hinweise.append("\(stufe): \(((self.sonde()["gr"] as? [String: Any])?["wo"] as? String) ?? "")") }
            }
        }
        let satz: String = (teile + hinweise).joined(separator: "; ")
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
        if !hinweise.isEmpty { throw Hinweis(grund: satz) }
        throw Bestanden(grund: satz)
    }

    private func grDokument() throws {
        try grPaar("80-dokument") {
            try self.rrGehe("/chat?dokument=00000000-0000-4000-8000-00000000d0c1")
            guard self.rrText("label CONTAINS %@", "Aufbau und Abbau").waitForExistence(timeout: 25) else { throw Abbruch(grund: "das nachgestellte Dokument öffnet nicht") }
        }
    }

    private func grFreigabe() throws {
        try grPaar("81-freigabe") {
            try self.blattFreigabe()
        }
    }

    /// Blatt der nachgestellten Freigabe über den Link. Ohne rrGehe: dessen Aufräumen tippt «Schliessen» und schloss das Blatt
    /// gleich wieder. Der Text allein beweist nichts, er steht auch auf der Karte von «Heute»; «Mehr dazu» gibt es nur im Blatt
    private func blattFreigabe() throws {
        try oeffne("/heute?blatt=freigabe")
        guard warteAufTreffer(30, label("label == %@", "Ablehnen")) != nil else { throw Abbruch(grund: "das Blatt der nachgestellten Freigabe öffnet nicht") }
        // «…» steht nur, wenn die Sache einen Eintrag dafür hat (nicht mehr fragen, Chat, To-do dahinter)
        guard warteAufTreffer(5, label("label == %@", "Mehr dazu")) != nil else { bild("freigabe-ohne-mehr"); throw Abbruch(grund: "das Blatt der Freigabe ist offen, «…» («Mehr dazu») fehlt darin") }
        warte(1)
    }

    private func grMailKopf() throws {
        try grPaar("82-mail-kopf") {
            try self.rrMailOeffnen()
            guard let zeile = self.warteAufTreffer(10, self.label("label ENDSWITH %@", "Adressen zeigen")) else { throw Abbruch(grund: "Zeile mit den Adressen fehlt im Kopf der Mail") }
            zeile.tap()
        }
    }

    private func grBot() throws {
        try grPaar("83-bot", ["-RundgangGrossBot"]) {
            var id = ""
            _ = self.warteBis(20) {
                id = (self.sonde()["gr"] as? [String: Any])?["bot"] as? String ?? ""
                return !id.isEmpty
            }
            guard !id.isEmpty else { throw Abbruch(grund: "das Testkonto meldet keinen Bot") }
            try self.rrGehe("/team/\(id)")
            guard self.warteBis(15, { self.gr("bl") > 0 }) else { throw Abbruch(grund: "das Blatt des Bots öffnet nicht") }
        }
    }

    private func grVerschieben() throws {
        try grPaar("84-verschieben", ["-RundgangRunde"]) {
            try self.rrGehe("/sitzungen/pendenzen")
            guard let zeile = self.warteAufTreffer(25, self.label("label CONTAINS %@", "(erfunden)"), abY: 160) else { throw Abbruch(grund: "nachgestellte Pendenzen fehlen") }
            zeile.tap()
            self.warte(1.5)
            try self.tippe(self.element("Verschieben", in: self.app), "Knopf «Verschieben»")
        }
    }

    private func grProjekt() throws {
        try grPaar("85-projekt") {
            try self.rrGehe("/projekte")
            let zeile = self.projektZeile()
            guard zeile.waitForExistence(timeout: 12) else { throw Abbruch(grund: "das Testkonto hat kein Projekt, angelegt wird keines") }
            try self.tippe(zeile, "Projekt in der Liste")
            guard self.warteBis(15, { self.pfad().hasPrefix("/projekte/") }) else { throw Abbruch(grund: "das Projekt öffnet nicht") }
            self.warte(1.5)
            guard let mehr = self.warteAufTreffer(10, self.label("label BEGINSWITH %@", "Mehr zu «")) else { throw Abbruch(grund: "Menü des Projekts fehlt") }
            mehr.tap()
            self.warte(1)
            try self.tippe(self.element("Bearbeiten", in: self.app), "Eintrag «Bearbeiten»")
            guard self.rrText("label == %@", "Projekt bearbeiten").waitForExistence(timeout: 8) else { throw Abbruch(grund: "«Projekt bearbeiten» öffnet nicht") }
        }
    }
}

// MARK: - Runde 750: Ziehen in Mail, Frühere Chats (Auftrag 29.12.2026, dev 219401438)

/// Wege 86 bis 88, nur auf Wunsch. Die Chats sind erfunden, Löschen bleibt in der Sonde (-RundgangZug, -RundgangZugChats).
/// Hin und zurück in einem Zug kann XCTest nicht: diese Berührung löst die Sonde in der Seite aus (-RundgangZugMail,
/// -RundgangZugPendenz). Gezählt wird der Aufruf der Haptik, spüren lässt sie der Simulator nicht.
extension RundgangUITests {

    private func zg(_ k: String) -> Int { ((sonde()["zg"] as? [String: Any])?[k] as? NSNumber)?.intValue ?? -1 }
    private func zgZug(x: CGFloat, y: CGFloat, dx: CGFloat, dy: CGFloat = 0, tempo: CGFloat, halten: TimeInterval = 0.2) {
        let start = app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: dx, dy: dy)), withVelocity: XCUIGestureVelocity(rawValue: tempo), thenHoldForDuration: halten)
        warte(1.5)
    }
    private func zgUrteil(_ fehler: [String], _ teile: [String]) throws {
        let satz: String = teile.joined(separator: "; ")
        if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
        throw Bestanden(grund: satz)
    }

    /// Mail ganz oben: langsam ziehen und loslassen, dann (nach Neustart, in der Seite) hin und zurück
    private func zgMailZiehen() throws {
        var fehler: [String] = [], teile: [String] = []
        try mitArgumenten(["-RundgangZug"]) {
            try self.neuStarten()
            try self.rrGehe("/mail")
            guard self.warteAufTreffer(25, self.label("label CONTAINS %@", "Marco Keller"), abY: 125) != nil else { throw Abbruch(grund: "nachgestellte Mails fehlen") }
            self.warte(3)
            let film = self.rrFilmAn("86-mail-ziehen")
            let vorher: Int = self.zg("in"), puls: Int = self.zg("pu")
            self.zgZug(x: self.app.windows.firstMatch.frame.width / 2, y: 430, dx: 0, dy: 200, tempo: 120, halten: 1)
            let geladen = self.warteBis(10) { self.zg("in") > vorher }
            self.bild("86-mail-losgelassen")
            self.rrFilmAus("86-mail-ziehen")
            let pulse: Int = self.zg("pu") - puls
            teile.append("gezogen: \(geladen ? "lädt neu" : "lädt nicht"), Haptik \(pulse) mal aufgerufen")
            if !geladen { fehler.append("Loslassen aktualisiert nicht") }
            if pulse < 1 { fehler.append("kein Aufruf der Haptik an der Schwelle") }
            if !film { teile.append("Film lief nicht an") }
        }
        try mitArgumenten(["-RundgangZug", "-RundgangZugMail"]) {
            try self.neuStarten()
            try self.rrGehe("/mail")
            guard self.warteBis(60, { self.zg("gf") != 0 }), self.zg("gf") == 1 else { throw Abbruch(grund: "die nachgestellte Berührung lief nicht (\(teile.joined(separator: "; ")))") }
            self.bild("86-mail-zurueckgeschoben")
            teile.append("zurückgeschoben (Berührung in der Seite nachgestellt): \(self.zg("gi")) mal geladen, Haptik \(self.zg("gp")) mal")
            if self.zg("gi") != 0 { fehler.append("nach dem Zurückschieben lädt die Liste trotzdem") }
            if self.zg("gp") < 1 { teile.append("die Schwelle ist beim Zurückschieben nicht belegt") }
        }
        try zgUrteil(fehler, teile)
    }

    /// Frühere Chats: rollen, kurz, weit mit «Rückgängig», weit ohne
    private func zgChats() throws {
        try mitArgumenten(["-RundgangZug", "-RundgangZugChats"]) {
            try self.neuStarten()
            try self.rrGehe("/chat")
            guard let kapsel = self.warteAufTreffer(20, self.label("label BEGINSWITH %@", "SPACE Bot")) else { throw Abbruch(grund: "Kapsel «SPACE Bot» fehlt") }
            kapsel.tap()
            guard let frueher = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "Frühere Chats")) else { self.bild("87-kurz"); throw Abbruch(grund: "«Frühere Chats» fehlt im Blatt des Bots") }
            frueher.tap()
            let zeile = { (name: String) -> CGRect? in self.warteAufTreffer(10, self.label("label BEGINSWITH %@", name), abY: 150)?.frame }
            guard let erste = zeile("Test-Chat 02"), self.warteBis(5, { self.zg("zn") > 0 }) else { self.bild("87-kurz"); throw Abbruch(grund: "die nachgestellten Chats fehlen") }
            self.warte(1)
            var fehler: [String] = [], teile: [String] = []
            let breite: CGFloat = self.app.windows.firstMatch.frame.width
            let weit: CGFloat = -(breite * 0.6 + 60)

            self.zgZug(x: breite * 0.7, y: erste.midY, dx: -110, tempo: 250)
            self.bild("87-kurz")
            teile.append("kurz: \(self.zg("of")) Zeile offen")
            if self.zg("of") != 1 || self.zg("lo") != 0 { fehler.append("nach kurzem Wischen steht «Löschen» nicht da") }
            self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 80, dy: erste.midY)).tap()
            self.warte(1.2)
            if self.zg("of") != 0 { fehler.append("ein Tipp auf die offene Zeile schliesst sie nicht") }

            self.zgZug(x: breite - 50, y: erste.midY, dx: weit, tempo: 600)
            let weg = self.warteBis(5) { !self.rrText("label BEGINSWITH %@", "Test-Chat 02").exists }
            self.bild("87-weit")
            if !weg { fehler.append("weites Wischen löscht nicht") }
            if let zurueck = self.warteAufTreffer(3, self.label("label BEGINSWITH %@", "Rückgängig")) {
                zurueck.tap()
                let da = self.rrText("label BEGINSWITH %@", "Test-Chat 02").waitForExistence(timeout: 5)
                self.warte(8)
                if !da { fehler.append("«Rückgängig» bringt den Chat nicht zurück") }
                if self.zg("lo") != 0 { fehler.append("trotz «Rückgängig» wurde gelöscht") }
                teile.append("weit: weg, mit «Rückgängig» \(da ? "wieder da" : "nicht zurück")")
            } else { fehler.append("«Rückgängig» fehlt nach dem Löschen") }
            self.bild("87-rueckgaengig")

            if let dritte = zeile("Test-Chat 03") {
                self.zgZug(x: breite - 50, y: dritte.midY, dx: weit, tempo: 600)
                let hinaus = self.warteBis(20) { self.zg("lo") == 1 }
                teile.append("ohne «Rückgängig» \(hinaus ? "gelöscht" : "nicht gelöscht")")
                if !hinaus { fehler.append("ohne «Rückgängig» geht das Löschen nicht hinaus") }
            }
            self.zgZug(x: breite * 0.6, y: 640, dx: 50, dy: -260, tempo: 500)
            let seitlich: Int = self.zg("mx")
            self.bild("87-gerollt")
            teile.append("schräg gerollt: \(seitlich) px zur Seite")
            if seitlich > 1 { fehler.append("beim Rollen bewegt sich eine Zeile") }
            if self.zg("ge") > 0 { fehler.append("\(self.zg("ge")) Löschen eines echten Chats abgefangen") }
            try self.zgUrteil(fehler, teile)
        }
    }

    /// Pendenzen, Schritt 4: über die Grenze und zurück, dann loslassen
    private func zgPendenzZurueck() throws {
        try mitArgumenten(["-RundgangRunde", "-RundgangZug", "-RundgangZugPendenz"]) {
            try self.neuStarten()
            try self.rrGehe("/sitzungen/pendenzen")
            guard self.warteBis(60, { self.zg("gf") != 0 }), self.zg("gf") == 1 else { self.bild("88-pendenz-zurueck"); throw Abbruch(grund: "die nachgestellte Berührung lief nicht") }
            self.bild("88-pendenz-zurueck")
            let stand = self.sonde()["ru"] as? [String: Any]
            let erledigt: Int = (stand?["er"] as? NSNumber)?.intValue ?? -1
            let offen: Int = (stand?["of"] as? NSNumber)?.intValue ?? -1
            let weg: Int = self.zg("gw")
            var fehler: [String] = []
            if erledigt != 0 { fehler.append("die Pendenz ist erledigt") }
            if offen != 0 { fehler.append("die Zeile bleibt offen") }
            let grenze: Int = 170 // WischZeile.tsx: ab hier erledigt Loslassen
            if weg < grenze { throw Hinweis(grund: "die Zeile ging nur \(weg) px weit, die Grenze ist nicht belegt") }
            try self.zgUrteil(fehler, ["Berührung in der Seite nachgestellt: \(weg) px hinaus und zurück, Haptik \(self.zg("gp")) mal, erledigt \(erledigt)"])
        }
    }
}

// MARK: - Prüfliste in Conto: springt beim Laden etwas? (Auftrag 29.12.2026, Fix 3787e6348)

/// Weg 89, nur auf Wunsch. Misst die Lage der ersten Zeilen der Seite und die Höhe des Blatts einer Buchung, bevor und nachdem
/// die Vorschau da ist (Sonde, -RundgangConto, hält die Vorschau 8 s zurück). Nur öffnen und schliessen: jedes Schreiben unter
/// /api/finanzen ist in der Sonde gesperrt.
extension RundgangUITests {

    private func co(_ k: String) -> Double { ((sonde()["co"] as? [String: Any])?[k] as? NSNumber)?.doubleValue ?? -1 }

    /// Die Zeile einer Buchung, ins Bild geholt; der Name für VoiceOver trägt Betrag, Konto und die Rückfrage des Bots
    private func coZeile(frage: Bool) -> XCUIElement? {
        let art: String = frage ? "label CONTAINS '?'" : "NOT (label CONTAINS '?')"
        let regel = NSPredicate(format: "label CONTAINS ' Franken, ' AND NOT (label CONTAINS ' zeigen, ') AND NOT (label ENDSWITH 'wählen') AND " + art)
        let el = app.descendants(matching: .any).matching(regel).firstMatch
        guard el.waitForExistence(timeout: 5) else { return nil }
        let hoehe: CGFloat = app.windows.firstMatch.frame.height
        for _ in 0..<12 {
            let mitte: CGFloat = el.frame.midY
            if mitte > 190 && mitte < hoehe - 170 && el.isHittable { return el }
            let schub: CGFloat = min(260, max(-260, hoehe * 0.45 - mitte))
            ruZug(x: app.windows.firstMatch.frame.width / 2, y: hoehe * 0.5, dx: 0, dy: schub, tempo: 400)
        }
        return nil
    }

    private func coBlatt(_ name: String, frage: Bool, _ fehler: inout [String], _ teile: inout [String]) {
        let was: String = frage ? "mit Rückfrage" : "ohne Rückfrage"
        guard let zeile = coZeile(frage: frage) else {
            bild("89-\(name)-laedt")
            fehler.append("Blatt \(was) nicht geprüft: das Testkonto zeigt keine solche Buchung")
            return
        }
        let vorher: Double = co("f_nr")
        zeile.tap()
        guard warteBis(10, { self.co("f_nr") > max(0, vorher) && self.co("f_hl") > 0 }) else {
            bild("89-\(name)-laedt")
            fehler.append("Blatt \(was) geht nicht auf oder zeigt keinen Ladekreis")
            return
        }
        bild("89-\(name)-laedt")
        if co("f_la") != 1 { teile.append("Bild \(name)-laedt kam erst nach dem Laden") }
        let fertig = warteBis(30) { self.co("f_la") == 0 && self.co("f_hf") > 0 }
        warte(1.5)
        bild("89-\(name)-da")
        let hoeheVor: Double = co("f_hl"), hoeheNach: Double = co("f_hf"), sprung: Double = co("f_mx")
        let obenVor: Double = co("f_il"), obenNach: Double = co("f_if")
        teile.append("Blatt \(was): \(hoeheVor) px beim Laden, \(hoeheNach) px danach, Inhalt beginnt bei \(obenVor) und \(obenNach) px")
        if !fertig { fehler.append("Blatt \(was): die Vorschau kommt nicht") }
        else if co("f_er") == 1 { fehler.append("Blatt \(was): die Vorschau meldet einen Fehler, nicht geprüft") }
        else if sprung > 1 || abs(obenNach - obenVor) > 1 { fehler.append("Blatt \(was) springt um \(max(sprung, abs(obenNach - obenVor))) px") }
        if let zu = warteAufTreffer(5, label("label == %@", "Schliessen")) { zu.tap() }
        _ = warteBis(6) { self.co("f_fo") == 0 }
        warte(1)
    }

    private func coPruefliste() throws {
        try mitArgumenten(["-RundgangConto"]) {
            try self.neuStarten()
            do { try self.rrGehe("/finanzen/pruefliste") } catch let a as Abbruch {
                self.bild("89-seite-sofort")
                throw Abbruch(grund: "Prüfliste öffnet nicht, vielleicht fehlt dem Testkonto der Zugang zu Conto (\(a.grund))")
            }
            self.bild("89-seite-sofort")
            guard self.warteBis(25, { self.co("da") == 1 || self.co("nf") == 1 }), self.co("da") == 1 else {
                self.bild("89-seite-fertig")
                throw Abbruch(grund: self.co("nf") == 1 ? "das Testkonto hat keinen Zugang zu Conto («Diese Seite gibt es nicht»)" : "die Prüfliste erscheint nicht")
            }
            self.warte(6)
            self.bild("89-seite-fertig")
            let zeilen: Int = Int(self.co("zn")), fragen: Int = Int(self.co("fr"))
            guard zeilen > 0 else { throw Abbruch(grund: "nicht prüfbar: in der Prüfliste des Testkontos wartet keine Buchung") }
            var fehler: [String] = [], teile: [String] = []
            let anfang: Double = self.co("sa"), ende: Double = self.co("se"), sprung: Double = self.co("sx")
            teile.append("Seite: \(zeilen) Zeilen, \(fragen) mit Satz darunter, erste Zeile bei \(anfang) px, danach \(ende) px, Verschiebung \(sprung) px")
            if sprung > 1 { fehler.append("die Zeilen der Seite springen um \(sprung) px") }
            self.coBlatt("frage", frage: true, &fehler, &teile)
            self.coBlatt("ohne", frage: false, &fehler, &teile)
            if self.co("ge") > 0 { fehler.append("\(Int(self.co("ge"))) Schreiben unter Finanzen abgefangen") }
            let satz: String = teile.joined(separator: "; ")
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " (\(satz))") }
            throw Bestanden(grund: satz)
        }
    }
}

// MARK: - Sammelkopf «Mail am Handy» (Auftrag 29.12.2026, Zweig handy-mail-welle2 der Web-App)

/// Wege 60 bis 62, 90 bis 92 und 94 bis 98, nur auf Wunsch. Listen, Entwürfe, Zeiten und jede Antwort auf «Senden» stellt die
/// Sonde nach (-RundgangWelle:<Fall>): getippt wird «Senden» nur, wenn sie nachweislich läuft, den Server erreicht davon nichts.
extension RundgangUITests {

    private func we() -> [String: Any] { sonde()["we"] as? [String: Any] ?? [:] }
    private func weZahl(_ k: String) -> Int { (we()[k] as? NSNumber)?.intValue ?? -1 }
    private func weText(_ k: String) -> String { we()[k] as? String ?? "" }

    /// App mit dem Fall der Nachstellung neu starten und die Mail-Liste abwarten
    private func weStart(_ fall: String, _ dazu: [String] = [], ziel: String = "/mail", _ block: () throws -> Void) throws {
        var argumente: [String] = ["-RundgangWelle:\(fall)"] + dazu
        if !app.launchArguments.contains("-RundgangSchub") { argumente.append("-RundgangSchub") }
        try mitArgumenten(argumente) {
            try self.neuStarten(ziel)
            self.systemDialogeWeg()
            self.p73Wegraeumen()
            guard self.warteBis(40, { self.weText("f") == fall }) else { throw Abbruch(grund: "die Nachstellung «\(fall)» läuft nicht") }
            if ziel == "/mail" {
                guard self.rrText("label CONTAINS %@", "Messestand Bern").waitForExistence(timeout: 40) else { throw Abbruch(grund: "nachgestellte Mail fehlt in der Liste") }
            }
            self.warte(1.5)
            try block()
        }
    }

    private func weKnopf(_ name: String, _ sekunden: TimeInterval = 10) throws -> XCUIElement {
        guard let el = warteAufTreffer(sekunden, label("label == %@", name)) else { throw Abbruch(grund: "«\(name)» fehlt oder ist nicht tippbar") }
        return el
    }

    /// «Senden» nur, solange die Nachstellung antwortet
    private func weSenden(_ fall: String) throws {
        guard weText("f") == fall else { throw Abbruch(grund: "Nachstellung läuft nicht, «Senden» nicht getippt") }
        try weKnopf("Senden").tap()
    }

    private func weSucheAuf() throws {
        try weKnopf("Mail durchsuchen").tap()
        guard warteBis(10, { self.weZahl("sf") == 1 }) else { throw Abbruch(grund: "die Lupe öffnet kein Suchfeld") }
    }

    private func weSuchfeld() throws -> XCUIElement {
        let felder = textEingaben().filter { $0.frame.midY < 130 && $0.frame.width > 60 }
        guard let el = felder.first else { throw Abbruch(grund: "Suchfeld im Kopf nicht gefunden") }
        return el
    }

    private func weTippen(_ wort: String) throws {
        let el = try weSuchfeld()
        if weZahl("fk") != 1 || !app.keyboards.firstMatch.exists { el.tap() }
        guard app.keyboards.firstMatch.waitForExistence(timeout: 10) else { throw Abbruch(grund: "keine Tastatur im Suchfeld") }
        el.typeText(wort)
        guard warteBis(10, { self.weText("fw").hasSuffix(wort) }) else { throw Abbruch(grund: "im Suchfeld steht nicht «\(wort)»") }
        warte(1.5)
    }

    /// × leert, nochmals × schliesst
    private func weSucheZu() throws {
        if let leeren = warteAufTreffer(3, label("label == %@", "Suche leeren")) {
            leeren.tap()
            guard warteBis(8, { self.weText("fw").isEmpty && self.weText("fm").isEmpty }) else { throw Abbruch(grund: "× leert das Feld nicht") }
        }
        try weKnopf("Suche schliessen").tap()
        guard warteBis(10, { self.weZahl("sf") == 0 }) else { throw Abbruch(grund: "das zweite × schliesst die Suche nicht") }
        warte(1.5)
    }

    /// Rollt in kleinen Zügen, bis das Element über der Leiste im Bild steht
    private func weRolleZu(_ bedingung: NSPredicate, _ male: Int = 8) -> XCUIElement? {
        let f: CGRect = app.windows.firstMatch.frame
        for _ in 0..<male {
            if let el = treffbar(bedingung, abY: 120), el.frame.maxY < f.height - 90 { return el }
            ruZug(x: f.width - 30, y: f.height * 0.6, dx: 0, dy: -f.height * 0.35, tempo: 700)
        }
        return treffbar(bedingung, abY: 120)
    }

    private func weNachOben() {
        let f: CGRect = app.windows.firstMatch.frame
        for _ in 0..<8 where weZahl("li") > 0 { ruZug(x: f.width - 30, y: f.height * 0.35, dx: 0, dy: f.height * 0.45, tempo: 1200, halten: 0) }
    }

    private func weOrt(_ von: String, _ nach: String) throws {
        try pfAuf(von)
        let zeilen = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@ AND NOT (label CONTAINS %@)", nach, "Postfach wählen"))
        guard let zeile = zeilen.allElementsBoundByIndex.last(where: { $0.exists && $0.isHittable }) else {
            treffbar(label("label == %@", "Schliessen"))?.tap()
            warte(1)
            throw Hinweis(grund: "«\(nach)» fehlt im Blatt «Postfächer»")
        }
        zeile.tap()
        guard pfTitel(nach) != nil else { throw Abbruch(grund: "der Titel wechselt nicht auf «\(nach)»") }
        warte(2)
    }

    private func weQuer(_ an: Bool) throws {
        XCUIDevice.shared.orientation = an ? .landscapeLeft : .portrait
        let da = warteBis(12) { let f = self.app.windows.firstMatch.frame; return an ? f.width > f.height : f.height > f.width }
        guard da else { throw Abbruch(grund: an ? "App dreht nicht ins Querformat" : "App dreht nicht zurück") }
        warte(3)
    }

    // MARK: Suche

    /// Suche 1, 2, 3, 11: Lupe mit Tastatur, Vorschläge rollen, «News» wird Kategorie, Reihe «Kategorien», Marke im Baum
    private func weSucheBeginn() throws {
        try weStart("suche") {
            var fehler: [String] = [], teile: [String] = []
            self.bild("90-liste")
            try self.weSucheAuf()
            let beginn = Date()
            let tastatur = self.app.keyboards.firstMatch.waitForExistence(timeout: 8)
            teile.append(String(format: "Tastatur %.1f s nach dem Feld", Date().timeIntervalSince(beginn)))
            if !tastatur || self.weZahl("fk") != 1 { fehler.append("nach der Lupe keine Tastatur im Feld") }
            self.warte(1)
            self.bild("90-suche-leer")
            let gruppen = self.weText("vo2")
            let kapsel = self.weZahl("kr")
            let flaeche: Int = self.weZahl("kt")
            teile.append("Gruppen: \(gruppen), Kapseln der Reihe \(kapsel) px sichtbar, \(flaeche) px tippbar")
            if flaeche < 44 { fehler.append("die Kapseln in «Kategorien» sind zu klein zum Tippen (\(flaeche) statt 44 px)") }
            for g in ["Ansichten", "Kategorien", "Personen"] where !gruppen.contains(g) { fehler.append("Gruppe «\(g)» fehlt") }
            let f: CGRect = self.app.windows.firstMatch.frame
            let vorher = self.weZahl("li")
            self.ruZug(x: f.width - 30, y: f.height * 0.5, dx: 0, dy: -f.height * 0.28)
            let gerollt = self.weZahl("li") - vorher
            teile.append("mit Tastatur gerollt \(gerollt) von \(self.weZahl("lm")) px, Tastatur danach \(self.app.keyboards.firstMatch.exists ? "offen" : "zu")")
            self.bild("90-vorschlaege-gerollt")
            if gerollt < 30 { fehler.append("die Vorschläge rollen bei offener Tastatur nicht") }
            self.ruZug(x: f.width - 30, y: f.height * 0.25, dx: 0, dy: f.height * 0.3)
            try self.weTippen("News")
            let angebot = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "Newsletter & Werbung"))
            self.bild("90-news-getippt")
            guard let vorschlag = angebot else { throw Abbruch(grund: "«News» bietet die Kategorie nicht an (\(teile.joined(separator: "; ")))") }
            vorschlag.tap()
            let zu = self.warteBis(12) { !self.app.keyboards.firstMatch.exists }
            let marke = self.warteBis(8) { self.weText("fm") == "Nur Newsletter" }
            self.warte(1.5)
            self.bild("90-kategorie")
            if !zu { fehler.append("die Tastatur bleibt nach der Wahl offen") }
            if !marke { fehler.append("die Marke «Newsletter» fehlt (\(self.weText("fm")))") }
            if self.weZahl("zn") < 1 { fehler.append("die Kategorie zeigt keine Mail") }
            // VoiceOver: die Marke steht als Text im Baum und hängt am Feld (aria-describedby)
            let imBaum = self.rrText("label CONTAINS %@", "Nur").exists || self.rrText("label == %@", "Newsletter").exists
            teile.append("Marke am Feld «\(self.weText("fm"))», im Baum \(imBaum ? "ja" : "nein"), \(self.weZahl("zn")) Mails")
            if !imBaum { fehler.append("die Marke fehlt im Baum der Bedienungshilfe") }
            try self.weKnopf("Suche leeren").tap()
            let wieder = self.warteBis(8) { self.weText("vo2").contains("Kategorien") }
            self.warte(1)
            self.bild("90-wieder-leer")
            if !wieder { fehler.append("nach × fehlen die Vorschläge") }
            if let reihe = self.warteAufTreffer(5, self.label("label == %@", "Persönlich")) {
                reihe.tap()
                if !self.warteBis(8, { self.weText("fm") == "Nur Persönlich" }) { fehler.append("ein Tipp in der Reihe «Kategorien» setzt keine Marke") }
                self.warte(1.5)
            } else { fehler.append("«Persönlich» in der Reihe ist nicht tippbar") }
            self.bild("90-reihe-gewaehlt")
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Suche 4, 5: Ungelesen und ein Wort, Treffer öffnen, «‹», die Suche steht noch
    private func weSucheTreffer() throws {
        try weStart("suche") {
            var fehler: [String] = [], teile: [String] = []
            try self.weSucheAuf()
            try self.weKnopf("Ungelesen").tap()
            guard self.warteBis(10, { self.weText("fm") == "Nur Ungelesen" }) else { throw Abbruch(grund: "«Ungelesen» wird nicht zur Marke") }
            self.warte(1.5)
            let alle = self.weZahl("zn")
            self.bild("91-ungelesen")
            try self.weTippen("Protokoll")
            let gefunden = self.warteAufTreffer(10, self.label("label CONTAINS %@", "Protokoll Baustelle"), abY: 100)
            teile.append("ungelesen \(alle), mit Wort \(self.weZahl("zn"))")
            self.bild("91-ungelesen-wort")
            if self.weText("fm") != "Nur Ungelesen" { fehler.append("beim Tippen geht die Marke verloren") }
            if self.weZahl("zn") >= alle { fehler.append("das Wort grenzt die Liste nicht ein") }
            guard let zeile = gefunden else { throw Abbruch(grund: "der Treffer fehlt (\(teile.joined(separator: "; ")))") }
            zeile.tap()
            guard self.sbSteht(true, 15) else { throw Abbruch(grund: "der Treffer öffnet nicht") }
            self.bild("91-treffer-offen")
            if self.app.keyboards.firstMatch.exists { fehler.append("die Tastatur bleibt über der offenen Mail") }
            if self.treffbar(self.label("label == %@", "Antworten"), abY: 300) == nil { fehler.append("«Antworten» ist nicht frei") }
            try self.weKnopf("Zurück zur Liste").tap()
            if !self.sbSteht(false, 10) { fehler.append("«‹» schliesst die Mail nicht") }
            self.bild("91-zurueck")
            teile.append("danach Feld «\(self.weText("fw"))», Marke «\(self.weText("fm"))», Tastatur \(self.app.keyboards.firstMatch.exists ? "offen" : "zu")")
            if self.weText("fw") != "Protokoll" || self.weText("fm") != "Nur Ungelesen" { fehler.append("nach «‹» steht die Suche nicht mehr") }
            if self.treffbar(self.label("label CONTAINS %@", "Protokoll Baustelle"), abY: 100) == nil { fehler.append("die gelesene Mail ist nach «‹» aus den Treffern weg") }
            // Die Suche endet: danach ist die gelesene Mail unter «Ungelesen» weg
            try self.weSucheZu()
            try self.weSucheAuf()
            try self.weKnopf("Ungelesen").tap()
            _ = self.warteBis(10) { self.weText("fm") == "Nur Ungelesen" }
            try self.weTippen("Protokoll")
            self.bild("91-neue-suche")
            let nochDa: Bool = self.treffbar(self.label("label CONTAINS %@", "Protokoll Baustelle"), abY: 100) != nil
            teile.append("nach neuer Suche \(nochDa ? "noch da" : "weg")")
            if nochDa { fehler.append("die gelesene Mail steht auch in einer neuen Suche unter «Ungelesen»") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Suche 6, 8: Auswählen in der Suche und «Fertig»; Ziehen zum Aktualisieren in Treffern und Liste
    private func weSucheAuswahl() throws {
        try weStart("suche") {
            var fehler: [String] = [], teile: [String] = []
            try self.weSucheAuf()
            try self.weTippen("erfunden")
            self.bild("92-treffer")
            // «Suchen» der Tastatur schliesst sie; ein Tipp in die Fläche träfe eine Mail (Lauf 52460724494)
            self.app.typeText("\n")
            _ = self.warteBis(5) { !self.app.keyboards.firstMatch.exists }
            self.warte(1)
            guard let waehlen = self.weRolleZu(self.label("label == %@", "Auswählen")) else { self.bild("92-treffer-ende"); throw Abbruch(grund: "«Auswählen» fehlt unter den Treffern") }
            self.bild("92-treffer-ende")
            waehlen.tap()
            let fertig = self.warteAufTreffer(8, self.label("label == %@", "Auswahl beenden"))
            self.warte(1.5)
            self.bild("92-auswahl")
            guard let ende = fertig else { throw Abbruch(grund: "die Auswahl beginnt nicht") }
            ende.tap()
            self.warte(1.5)
            self.bild("92-fertig")
            if self.weText("fw") != "erfunden" { fehler.append("nach «Fertig» steht die Suche nicht mehr") }
            let film = self.rrFilmAn("92-ziehen")
            defer { self.rrFilmAus("92-ziehen") }
            let f: CGRect = self.app.windows.firstMatch.frame
            let abrufe = { () -> Int in self.weZahl("in") + self.weZahl("su") + self.weZahl("sy") }
            for wo in ["treffer", "liste"] {
                if wo == "liste" { try self.weSucheZu() }
                self.weNachOben()
                let vorher = abrufe()
                self.ruZug(x: f.midX, y: f.height * 0.4, dx: 0, dy: f.height * 0.35, tempo: 450, halten: 0.3)
                let geladen = self.warteBis(6) { abrufe() > vorher }
                self.bild("92-gezogen-\(wo)")
                teile.append("\(wo): \(abrufe() - vorher) Abrufe")
                if !geladen { fehler.append("Ziehen lädt nicht neu (\(wo))") }
                self.warte(2)
                if self.weZahl("pz") == 1 { fehler.append("die Anzeige bleibt nach dem Ziehen offen (\(wo))") }
            }
            if !film { teile.append("Film lief nicht an") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Oberkante eines Knopfs unter dem Kopf; der weiche Rand reicht 60 pt unter die sichere Kante
    private func weUnterRand(_ name: [String], _ wo: String, quer: Bool, _ teile: inout [String]) -> String? {
        guard let el = warteAufTreffer(6, NSPredicate(format: "label IN %@", name as NSArray), abY: 40) else { return "\(wo): «\(name[0])» fehlt oder ist nicht tippbar" }
        let oben: Int = Int(el.frame.minY.rounded()), rand: Int = quer ? 60 : 119
        teile.append("\(wo): «\(el.label)» ab \(oben) pt, Rand bis etwa \(rand)")
        return oben < rand ? "\(wo): «\(el.label)» beginnt \(rand - oben) pt im weichen Rand" : nil
    }

    /// «Nochmals» und «Auswählen» unter dem weichen Rand, hoch und quer. Der erste Abruf der Suche scheitert in der Sonde
    private func weSucheQuer() throws {
        defer { XCUIDevice.shared.orientation = .portrait }
        var fehler: [String] = [], teile: [String] = []
        for quer in [false, true] {
            let wo: String = quer ? "quer" : "hoch"
            try weStart("suche-fehler") {
                try self.weSucheAuf()
                try self.weTippen("Parkkarten")
                self.rrTastaturZu()
                if quer { try self.weQuer(true) }
                guard self.warteBis(40, { self.weZahl("sx") > 0 }) else { throw Abbruch(grund: "\(wo): die Suche fragte den Server nicht") }
                self.warte(2)
                self.bild("92-\(wo)-nochmals")
                let namen: [String] = ["Nochmals", "Suche nochmals versuchen", "Nochmals versuchen", "Erneut versuchen"]
                if let f = self.weUnterRand(namen, wo, quer: quer, &teile) { fehler.append(f) }
                self.treffbar(NSPredicate(format: "label IN %@", namen as NSArray), abY: 40)?.tap()
                _ = self.warteAufElement(10, self.label("label CONTAINS %@", "Parkkarten Messe"))
                self.warte(1.5)
                self.bild("92-\(wo)-auswaehlen")
                if let f = self.weUnterRand(["Auswählen"], wo, quer: quer, &teile) { fehler.append(f) }
                if quer { try self.weQuer(false) }
            }
        }
        try ruUrteil(fehler, teile)
    }

    /// Suche 7: × und nochmals × führen an die alte Stelle zurück, aus vier Orten
    private func weSucheZurueck() throws {
        try weStart("ordner") {
            var fehler: [String] = [], teile: [String] = [], fehlt: [String] = []
            var hier = "Posteingang"
            for (ort, name) in [("Posteingang", "posteingang"), ("Braucht dich", "prio"), ("Gesendet", "gesendet"), ("Entwürfe", "entwuerfe")] {
                do {
                    if ort != hier { try self.weOrt(hier, ort); hier = ort }
                } catch let h as Hinweis { fehlt.append(h.grund); self.bild("94-\(name)-zurueck"); continue }
                _ = self.rrRolle(300, anker: self.app)
                let vorher = self.weZahl("li")
                try self.weSucheAuf()
                try self.weTippen("er")
                if ort == "Gesendet" { self.bild("94-gesendet-suche") }
                try self.weSucheZu()
                let da = self.warteBis(8) { abs(self.weZahl("li") - vorher) <= 4 }
                self.bild("94-\(name)-zurueck")
                teile.append("\(ort): \(vorher) px, danach \(self.weZahl("li"))")
                if !da { fehler.append("\(ort): nicht an der alten Stelle") }
                if self.pfTitel(ort) == nil { fehler.append("\(ort): der Titel stimmt danach nicht") }
            }
            if fehler.isEmpty, !fehlt.isEmpty { throw Hinweis(grund: (fehlt + teile).joined(separator: "; ")) }
            try self.ruUrteil(fehler, teile + fehlt)
        }
    }

    /// Lage der Kapsel und der Knöpfe im Kopf; Fehler, wenn sie sich überdecken
    private func weKapsel(_ wo: String) -> (satz: String, fehler: String?) {
        guard let kapsel = treffbar(label("label CONTAINS %@", "Postfach wählen")), kapsel.frame.midY < 130 else { return ("\(wo): keine Kapsel", "\(wo): die Kapsel fehlt im Kopf") }
        let k: CGRect = kapsel.frame
        var knoepfe: [CGRect] = []
        for name in ["Mail durchsuchen", "Neue Mail"] { if let el = treffbar(label("label == %@", name)) { knoepfe.append(el.frame) } }
        let satz = "\(wo): Kapsel \(rahmenText(k)), Knöpfe \(knoepfe.map { self.rahmenText($0) }.joined(separator: " und "))"
        if knoepfe.count < 2 { return (satz, "\(wo): nicht beide Knöpfe tippbar") }
        return (satz, knoepfe.contains { $0.intersects(k) } ? "\(wo): Kapsel und Knopf überdecken sich" : nil)
    }

    /// Suche 9, 10, 12 und Blatt «Postfächer»: Kapsel beim Rollen, quer, Bewegung reduzieren
    private func weSucheKopf() throws {
        defer { XCUIDevice.shared.orientation = .portrait }
        var fehler: [String] = [], teile: [String] = []
        try weStart("suche") {
            for n in 1...3 {
                _ = self.rrRolle(150, anker: self.app)
                if n == 1 { self.bild("95-kapsel") }
                let k = self.weKapsel("hoch \(n)")
                if n == 1 { teile.append(k.satz) }
                if let f = k.fehler { fehler.append(f) }
            }
            self.bild("95-kapsel-weiter")
            try self.pfAuf("Posteingang")
            self.bild("95-postfaecher")
            teile.append("Blatt «Postfächer»: Grund \(self.weText("bf")), Filter \(self.weText("bb").isEmpty ? "keiner" : self.weText("bb"))")
            try self.weKnopf("Schliessen").tap()
            self.warte(2)
            try self.weQuer(true)
            self.bild("95-quer")
            _ = self.rrRolle(110, anker: self.app)
            self.bild("95-quer-gerollt")
            let q = self.weKapsel("quer")
            teile.append(q.satz)
            if let f = q.fehler { fehler.append(f) }
            try self.weSucheAuf()
            self.warte(2)
            self.bild("95-quer-suche")
            try self.weSucheZu()
            try self.weQuer(false)
        }
        try weStart("suche", ["-RundgangRuhig"]) {
            teile.append("Bewegung reduziert: \(self.weZahl("rm") == 1 ? "ja" : "nein")")
            try self.weSucheAuf()
            if !self.app.keyboards.firstMatch.waitForExistence(timeout: 8) { fehler.append("mit «Bewegung reduzieren» keine Tastatur") }
            self.warte(1)
            self.bild("95-ruhig-suche")
            try self.weSucheZu()
            self.bild("95-ruhig-zurueck")
        }
        try ruUrteil(fehler, teile)
    }

    /// Suche im Fehlerfall: der Server antwortet 12 s nicht, dann bricht die Verbindung ab; nochmals versuchen geht
    private func weSucheFehler() throws {
        try weStart("suche-fehler") {
            var fehler: [String] = [], teile: [String] = []
            try self.weSucheAuf()
            // Kommt in den geladenen Mails nicht vor: der Treffer kann nur vom Server kommen
            try self.weTippen("Parkkarten")
            self.bild("99-sucht")
            let sucht = self.rrText("label CONTAINS %@", "Suche im ganzen Postfach").exists
            teile.append("während der Server schweigt: \(sucht ? "«Suche im ganzen Postfach …»" : "kein Satz")")
            if self.rrText("label BEGINSWITH %@", "Keine").exists { fehler.append("während der Suche steht schon «Keine …» da") }
            let gescheitert = self.warteBis(40) { self.weZahl("sx") > 0 }
            self.warte(2)
            self.bild("99-fehler")
            guard gescheitert else { throw Abbruch(grund: "die Suche fragte den Server nicht (\(self.weZahl("su")) Abrufe)") }
            let satz = NSPredicate(format: "label CONTAINS[c] %@ OR label CONTAINS[c] %@ OR label CONTAINS[c] %@ OR label CONTAINS[c] %@", "fehlgeschlagen", "nur geladene Mails", "nochmals", "antwortet nicht")
            if !self.app.descendants(matching: .any).matching(satz).firstMatch.exists { fehler.append("nach dem Fehler steht kein Satz dazu da") }
            self.rrTastaturZu()
            let nochmals = self.warteAufTreffer(4, NSPredicate(format: "label IN %@", ["Suche nochmals versuchen", "Nochmals", "Nochmals versuchen", "Erneut versuchen"] as NSArray), abY: 100)
            if let nochmals {
                nochmals.tap()
                let da = self.warteAufElement(10, self.label("label CONTAINS %@", "Parkkarten Messe")) != nil
                self.warte(1)
                self.bild("99-nochmals")
                if !da { fehler.append("nochmals versuchen bringt den Treffer nicht") }
            } else {
                self.bild("99-nochmals")
                fehler.append("kein Knopf, um es nochmals zu versuchen")
            }
            if self.weText("fw") != "Parkkarten" { fehler.append("das Wort steht nicht mehr im Feld") }
            try self.ruUrteil(fehler, teile)
        }
    }

    // MARK: Postino

    /// Postino 1 bis 3: kurz, «Senden», die nächste mit «Rückgängig», zurückgeholt, lang, nichts fertig
    private func wePostinoOben() throws {
        var fehler: [String] = [], teile: [String] = []
        try weStart("postino") {
            let laura = self.label("label BEGINSWITH %@", "Antwort an Laura Brunner"), druck = self.label("label BEGINSWITH %@", "Antwort an Druckerei Aare")
            let da = self.warteAufElement(15, laura) != nil
            self.warte(1.5)
            self.bild("96-kurz")
            guard da else { throw Abbruch(grund: "die fertige Antwort steht nicht über der Liste") }
            try self.weSenden("postino")
            let zurueck = self.warteAufTreffer(12, self.label("label == %@", "Rückgängig"))
            let naechste = self.warteAufElement(5, druck) != nil
            self.bild("96-naechste-rueckgaengig")
            if !naechste { fehler.append("nach «Senden» folgt nicht die nächste Antwort") }
            if let zurueck {
                zurueck.tap()
                if !self.warteBis(10, { self.weZahl("zu") == 1 }) { fehler.append("«Rückgängig» nimmt nichts zurück") }
                if self.warteAufElement(6, laura) == nil { fehler.append("nach «Rückgängig» steht die Antwort nicht wieder da") }
            } else {
                let alle: [XCUIElement] = self.app.descendants(matching: .any).matching(self.label("label CONTAINS %@", "Rückgängig")).allElementsBoundByIndex
                let lagen: [String] = alle.prefix(4).map { (el: XCUIElement) -> String in "«\(el.label.prefix(30))» Art \(el.elementType.rawValue) \(Int(el.frame.minX)),\(Int(el.frame.minY)) \(Int(el.frame.width))×\(Int(el.frame.height)) tippbar \(el.isHittable ? "ja" : "nein")" }
                fehler.append("«Rückgängig» nicht tippbar (\(alle.count) im Baum: \(lagen.joined(separator: "; ")))")
                if let el = alle.last, el.frame.width > 0 {
                    el.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
                    teile.append(self.warteBis(8, { self.weZahl("zu") == 1 }) ? "ein Tipp auf die Stelle nimmt zurück" : "auch ein Tipp auf die Stelle nimmt nichts zurück")
                }
            }
            self.warte(1.5)
            self.bild("96-zurueckgeholt")
            try self.weSenden("postino")
            if !self.warteBis(50, { self.weZahl("hi") == 1 }) { fehler.append("nach der Frist geht die Antwort nicht hinaus") }
            self.warte(4)
            self.bild("96-lang")
            if self.warteAufElement(6, druck) == nil { fehler.append("die lange Antwort steht danach nicht oben") }
            teile.append("«Senden» \(self.weZahl("se"))x, zurückgenommen \(self.weZahl("zu"))x, nach der Frist hinaus \(self.weZahl("hi"))x, alles nur in der Nachstellung")
        }
        try weStart("leer") {
            self.warte(2)
            self.bild("96-nichts-fertig")
            if self.rrText("label BEGINSWITH %@", "Antwort an").exists { fehler.append("ohne fertige Antwort steht trotzdem eine Karte da") }
        }
        try ruUrteil(fehler, teile)
    }

    /// Postino 4, 5: Blatt halb und ganz; dieselbe Antwort auf Heute vor und nach der Änderung in der Mail
    private func wePostinoBlatt() throws {
        try weStart("postino", ["-RundgangBereit"], ziel: "/heute") {
            var fehler: [String] = [], teile: [String] = []
            let aendern = NSPredicate(format: "label IN %@", ["Ändern", "Ganz lesen"] as NSArray)
            let karte = self.warteAufTreffer(40, aendern, abY: 100) != nil
            self.warte(1.5)
            self.bild("97-heute-vorher")
            if !karte { fehler.append("die Antwort steht nicht auf Heute") }
            try self.rrGehe("/mail")
            guard let knopf = self.warteAufTreffer(30, aendern, abY: 100) else { throw Abbruch(grund: "«Ändern» fehlt an Postinos Karte über der Liste") }
            knopf.tap()
            let halb = self.brHalb("he")
            self.bild("97-blatt-halb")
            teile.append("halb: \(self.brLage())")
            if !halb { fehler.append("das Blatt steht nicht auf halber Höhe") }
            if let f = self.weBrief("halbes Blatt", &teile) { fehler.append(f) }
            let h: CGFloat = self.app.windows.firstMatch.frame.height
            guard let feld = self.textEingaben().first(where: { $0.isHittable && $0.frame.minY > h * 0.3 }) else { throw Abbruch(grund: "Textfeld der Antwort fehlt im Blatt") }
            feld.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0)).withOffset(CGVector(dx: 0, dy: 62)).tap()
            let voll = self.warteBis(10) { self.brZahl("da") == 1 && self.brZahl("o") * 4 < self.brZahl("vh") }
            guard self.app.keyboards.firstMatch.waitForExistence(timeout: 8) else { throw Abbruch(grund: "keine Tastatur im Brief") }
            feld.typeText("Probewort ")
            self.warte(2)
            self.bild("97-blatt-ganz")
            teile.append("ganz: \(self.brLage())")
            if !voll { fehler.append("ein Tipp in den Text zieht das Blatt nicht auf volle Höhe") }
            self.rrTastaturZu()
            try self.weKnopf("Schliessen").tap()
            if !self.warteBis(8, { self.weZahl("pu") > 0 }) { fehler.append("die Änderung wird nicht gespeichert") }
            self.warte(1.5)
            self.bild("97-karte-geaendert")
            if !self.rrText("label CONTAINS %@", "Probewort").exists { fehler.append("die Karte über der Liste zeigt die Änderung nicht") }
            _ = self.ruLink("/heute")
            _ = self.warteAufTreffer(30, aendern, abY: 100)
            let gleich = self.rrText("label CONTAINS %@", "Probewort").waitForExistence(timeout: 8)
            self.bild("97-heute-nachher")
            if !gleich { fehler.append("Heute zeigt die Änderung aus der Mail nicht") }
            if self.brZahl("sd") > 0 || self.weZahl("se") > 0 { fehler.append("ein Aufruf zum Senden ging los (von der Sonde aufgehalten)") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Wie viele Zeilen des Briefs im Blatt zu lesen sind, ohne zu rollen
    private func weBrief(_ wo: String, _ teile: inout [String], mindestens: Double = 2.9) -> String? {
        let zeilen: Double = (we()["bz"] as? NSNumber)?.doubleValue ?? -1
        teile.append("\(wo): \(zeilen) Zeilen des Briefs im Bild")
        return zeilen < mindestens ? "\(wo): vom Brief sind nur \(zeilen) Zeilen zu lesen" : nil
    }

    private func weSache(_ name: String, _ titel: String, _ bildName: String, _ knoepfe: [String]) throws -> [String] {
        guard let zeile = weRolleZu(label("label CONTAINS %@", name), 4) else { bild(bildName); return ["Zeile «\(name)» fehlt"] }
        zeile.tap()
        let da = warteBis(10) { self.weZahl("bo") > 0 && self.rrText("label CONTAINS %@", titel).exists }
        warte(1.5)
        bild(bildName)
        var masse: [String] = []
        let brief: String? = da ? weBrief(titel, &masse) : nil
        beobachtung(bildName, masse.joined())
        var fehler: [String] = da ? (brief.map { [$0] } ?? []) : ["das Blatt «\(titel)» öffnet nicht"]
        for k in knoepfe where treffbar(label("label == %@", k)) == nil { fehler.append("«\(k)» fehlt im Blatt «\(titel)»") }
        if let zu = treffbar(label("label == %@", "Schliessen")) { zu.tap() }
        warte(2)
        return fehler
    }

    /// Postino 6 bis 9: Entwürfe mit drei Gruppen, die Blätter, leer während Postino schreibt
    private func wePostinoOrdner() throws {
        var fehler: [String] = [], teile: [String] = []
        try weStart("ordner") {
            try self.weOrt("Posteingang", "Entwürfe")
            self.bild("98-ordner")
            let gruppen: [String] = ["Nicht gesendet", "Bereit zum Senden", "Eingeplant"].filter { self.rrText("label BEGINSWITH %@", $0).exists }
            teile.append("Gruppen: \(gruppen.joined(separator: ", "))")
            if gruppen.count < 3 { fehler.append("nicht alle drei Gruppen stehen da") }
            fehler += try self.weSache("Peter Graf", "ging nicht hinaus", "98-ging-nicht-hinaus", ["Jetzt senden", "Zurücknehmen"])
            fehler += try self.weSache("Laura Brunner", "Antwort an Laura Brunner", "98-bereit", ["Senden"])
            fehler += try self.weSache("Sandra Meier", "Mail an Sandra Meier", "98-eingeplant", ["Zurücknehmen"])
            self.bild("98-ordner-unten")
        }
        try weStart("schreibt") {
            try self.weOrt("Posteingang", "Entwürfe")
            let da = self.rrText("label CONTAINS %@", "schreibt gerade").waitForExistence(timeout: 10)
            self.bild("98-schreibt")
            if !da { fehler.append("während Postino schreibt, steht das nicht da") }
        }
        try ruUrteil(fehler, teile)
    }

    // MARK: Offene Mail

    /// Offene Mail 1, 2: zwei und sechs Anhänge, «…»
    private func weAnhaenge() throws {
        try weStart("suche") {
            var fehler: [String] = [], teile: [String] = []
            try self.rrSchubAuf("Gut zum Druck: Flyer")
            _ = self.warteBis(10) { self.weZahl("an") > 0 }
            self.bild("60-zwei")
            teile.append("zwei: \(self.weZahl("an")) Zeilen")
            if self.weZahl("an") != 2 { fehler.append("bei zwei Anhängen stehen \(self.weZahl("an")) Zeilen") }
            try self.weKnopf("Zurück zur Liste").tap()
            _ = self.sbSteht(false, 10)
            try self.rrSchubAuf("zweiter Entwurf")
            _ = self.warteBis(10) { self.weZahl("an") > 0 }
            self.bild("60-sechs-zu")
            teile.append("sechs, zu: \(self.weZahl("an"))")
            if self.weZahl("an") != 3 { fehler.append("bei sechs Anhängen stehen zu \(self.weZahl("an")) Zeilen statt drei") }
            try self.weKnopf("3 weitere Anhänge").tap()
            let offen = self.warteBis(8) { self.weZahl("an") == 6 }
            self.warte(1)
            self.bild("60-sechs-offen")
            if !offen { fehler.append("«3 weitere Anhänge» zeigt nicht alle sechs") }
            try self.weKnopf("Weitere Aktionen").tap()
            let menue = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "Weiterleiten")) != nil
            self.warte(1.2)
            self.bild("60-menue")
            if !menue { fehler.append("«…» öffnet kein Menü") }
            for name in ["Als ungelesen markieren", "Anpinnen", "Löschen"] where self.treffbar(self.label("label BEGINSWITH %@", name)) == nil { fehler.append("«\(name)» fehlt im Menü oder liegt ausserhalb") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Bis zum Brief für die erste freie Zeit
    private func weTerminBrief(_ name: String) throws {
        try rrSchubAuf("Termin nächste Woche")
        guard let zeit = weRolleZu(label("label ENDSWITH %@", "vorschlagen")) else { bild("61-zeiten"); throw Abbruch(grund: "keine freien Zeiten unter der Mail") }
        if name == "frei" { bild("61-zeiten") }
        let kapsel = weZahl("kz")
        beobachtung("61-kapseln-\(name)", "kleinste Kapsel \(kapsel) px")
        guard kapsel >= 44 else { throw Abbruch(grund: "die Kapseln der freien Zeiten sind zu klein (\(kapsel) statt 44 px)") }
        zeit.tap()
        guard warteBis(15, { self.weZahl("bo") > 0 && self.weZahl("tl") > 20 }) else { bild("61-\(name)"); throw Abbruch(grund: "das Blatt mit dem Brief öffnet nicht") }
        warte(1.5)
        if name == "frei" {
            bild("61-brief")
            var masse: [String] = []
            if let f = weBrief("Blatt mit der Zeit", &masse) { throw Abbruch(grund: f) }
        }
        try weSenden("termin-\(name)")
    }

    /// Offene Mail 3, 4, 7: Zeiten, Brief, gesendet
    private func weTerminFrei() throws {
        try weStart("termin-frei") {
            try self.weTerminBrief("frei")
            let da = self.rrText("label CONTAINS %@", "steht im Kalender").waitForExistence(timeout: 12)
            self.warte(1.5)
            self.bild("61-gesendet")
            if !da { throw Abbruch(grund: "nach «Senden» steht der Satz «steht im Kalender» nicht da") }
            throw Bestanden(grund: "Zeiten, Brief, gesendet (Antwort des Servers nachgestellt)")
        }
    }

    /// Offene Mail 5: die Zeit ist inzwischen belegt
    private func weTerminBelegt() throws {
        try weStart("termin-belegt") {
            try self.weTerminBrief("belegt")
            let da = self.rrText("label CONTAINS %@", "inzwischen belegt").waitForExistence(timeout: 12)
            self.warte(1.5)
            self.bild("61-belegt")
            if !da { throw Abbruch(grund: "der Satz «inzwischen belegt» fehlt") }
            var fehler: [String] = [], teile: [String] = ["Antwort des Servers nachgestellt"]
            if self.weZahl("gu") == 1 { fehler.append("der Satz überdeckt «Betreff»") }
            let zeilen: Double = (self.we()["bz"] as? NSNumber)?.doubleValue ?? 0
            teile.append("\(zeilen) Zeilen des Briefs im Bild")
            if zeilen > 0 { fehler.append("der Brief steht bei belegter Zeit noch angeschnitten da") }
            let andere: [XCUIElement] = self.app.buttons.matching(self.label("label == %@", "Andere Zeit")).allElementsBoundByIndex.filter { $0.exists && $0.isHittable }
            if andere.count != 1 { fehler.append("«Andere Zeit» steht \(andere.count) mal da") }
            if self.treffbar(self.label("label == %@", "Ändern")) != nil { fehler.append("«Ändern» steht noch da") }
            if self.treffbar(self.label("label == %@", "Senden")) != nil { fehler.append("«Senden» steht bei belegter Zeit noch da") }
            try self.weKnopf("Andere Zeit").tap()
            let wieder = self.warteBis(12) { self.weZahl("vo") >= 2 && self.weZahl("kz") > 0 }
            self.warte(2)
            self.bild("61-belegt-andere")
            if !wieder { fehler.append("«Andere Zeit» bringt keine neuen Zeiten") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Offene Mail 6: niemand weiss, ob sie hinausging
    private func weTerminUnklar() throws {
        try weStart("termin-unklar") {
            try self.weTerminBrief("unklar")
            let da = self.rrText("label CONTAINS %@", "ist unklar").waitForExistence(timeout: 12)
            self.warte(1.5)
            self.bild("61-unklar")
            var fehler: [String] = []
            if !da { fehler.append("der Satz «ist unklar» fehlt") }
            if self.weZahl("gu") == 1 { fehler.append("der Satz überdeckt «Betreff»") }
            if self.treffbar(self.label("label == %@", "Senden")) != nil { fehler.append("«Senden» steht noch da") }
            if self.treffbar(self.label("label == %@", "Erneut senden")) == nil { fehler.append("«Erneut senden» fehlt") }
            if let z = (self.we()["bz"] as? NSNumber)?.doubleValue, z > 0 { fehler.append("der Brief steht noch angeschnitten da (\(z) Zeilen)") }
            self.treffbar(self.label("label == %@", "Schliessen"))?.tap()
            self.warte(2)
            self.bild("61-unklar-seite")
            if self.weZahl("te") != 1 { fehler.append("statt einem gingen \(self.weZahl("te")) Aufrufe los") }
            try self.ruUrteil(fehler, ["ein Aufruf, Antwort des Servers nachgestellt"])
        }
    }

    /// Offene Mail 8: kein Kalender verbunden. Die Knöpfe zum Verbinden werden nicht getippt
    private func weTerminOhne() throws {
        try weStart("termin-ohne") {
            try self.rrSchubAuf("Termin nächste Woche")
            let da = self.weRolleZu(self.label("label CONTAINS[c] %@", "Kalender"), 3) != nil || self.rrText("label CONTAINS %@", "Kalender verbinden").exists
            self.warte(1)
            self.bild("61-ohne-kalender")
            if !da { throw Abbruch(grund: "der Hinweis zum Verbinden fehlt") }
            // Nur das Blatt öffnen, kein Anbieter wird gewählt
            guard let zeile = self.treffbar(self.label("label BEGINSWITH %@", "Kalender verbinden"), abY: 120) else { throw Abbruch(grund: "«Kalender verbinden» ist keine Zeile zum Antippen") }
            let hoch: Int = Int(zeile.frame.height)
            zeile.tap()
            let blatt = self.warteAufTreffer(10, self.label("label == %@", "Schliessen")) != nil
            self.warte(2.5)
            self.bild("61-kalender-blatt")
            if !blatt { throw Abbruch(grund: "die Zeile öffnet kein Blatt") }
            throw Bestanden(grund: "Zeile \(hoch) pt hoch, Blatt offen, nichts verbunden (Zustand nachgestellt)")
        }
    }

    /// Ein kurzer Wisch auf einer Zeile öffnet nie das Halte-Menü. `langsam`: die Seite zeichnet nur etwa siebenmal pro Sekunde,
    /// wie ein Gerät unter Last; die Bremse sitzt in der Sonde
    private func weWisch(_ langsam: Bool) throws {
        let fall = langsam ? "langsam" : "suche"
        let kurz = langsam ? "62-wisch-langsam" : "62-wisch"
        try weStart(fall) {
            if langsam, !self.warteBis(20, { self.weZahl("br") == 1 }) { throw Abbruch(grund: "die Bremse läuft nicht") }
            let film = self.rrFilmAn(kurz)
            defer { self.rrFilmAus(kurz) }
            let f: CGRect = self.app.windows.firstMatch.frame
            var auf: [String] = [], gerollt = 0
            let zeit = DateFormatter()
            zeit.locale = Locale(identifier: "en_US_POSIX")
            zeit.timeZone = TimeZone(identifier: "UTC")
            zeit.dateFormat = "HH:mm:ss"
            let zuege: [(name: String, dx: CGFloat, dy: CGFloat, tempo: CGFloat)] = [
                ("hoch 60 schnell", 0, -60, 900), ("hoch 60 langsam", 0, -60, 200), ("runter 40 schnell", 0, 40, 900), ("hoch 25", 0, -25, 300),
                ("links 45", -45, 0, 600), ("hoch 120", 0, -120, 1500), ("runter 60 langsam", 0, 60, 200), ("links 30 langsam", -30, 0, 200),
            ]
            for zug in zuege {
                let vorher: Int = self.weZahl("hm"), stand: Int = self.weZahl("li")
                self.ruZug(x: f.width * 0.55, y: f.height * 0.5, dx: zug.dx, dy: zug.dy, tempo: zug.tempo, halten: 0)
                _ = self.warteBis(2) { self.weZahl("hm") > vorher }
                if abs(self.weZahl("li") - stand) > 5 { gerollt += 1 }
                if self.weZahl("hm") > vorher {
                    auf.append("\(zug.name) um \(zeit.string(from: Date())) UTC")
                    self.bild("\(kurz)-menue")
                    self.rrHalteZu()
                }
                // Ein Wisch zur Seite kann die Aktionen der Zeile stehen lassen
                if zug.dx != 0 { self.ruZug(x: f.width * 0.4, y: f.height * 0.5, dx: 60, dy: 0, tempo: 600, halten: 0) }
                self.warte(0.6)
            }
            self.bild(kurz)
            let satz = "\(zuege.count) kurze Wische, Liste rollte \(gerollt)×, grösster Abstand zwischen zwei Bildern \(self.weZahl("bp")) ms\(film ? "" : ", Film lief nicht an")"
            if !auf.isEmpty { throw Abbruch(grund: "das Halte-Menü ging bei einem Wisch auf: \(auf.joined(separator: ", ")) (\(satz))") }
            throw Bestanden(grund: "kein Menü; \(satz)")
        }
    }

    /// Offene Mail 9, 10: gerollt hoch und quer, Kopf und Leiste scharf; Farbe des Felds im Blatt «Antworten»
    private func weGerollt() throws {
        defer { XCUIDevice.shared.orientation = .portrait }
        try weStart("suche") {
            var fehler: [String] = [], teile: [String] = []
            try self.rrSchubAuf("zweiter Entwurf")
            for quer in [false, true] {
                let wo = quer ? "quer" : "hoch"
                if quer { try self.weQuer(true) }
                _ = self.rrRolle(quer ? 110 : 330, anker: self.app)
                self.bild("62-gerollt-\(wo)")
                do {
                    let kopf: String = try self.rrKopfPruefen("der offenen Mail, \(wo)")
                    teile.append("\(wo): \(kopf)")
                } catch let a as Abbruch { fehler.append("\(wo): \(a.grund)") }
                let aufnahme: UIImage = self.rrAufrecht(XCUIScreen.main.screenshot().image)
                for name in ["Archivieren", "Antworten"] {
                    guard let el = self.treffbar(self.label("label == %@", name)) else { fehler.append("\(wo): «\(name)» nicht tippbar"); continue }
                    let k = self.rrKontrast(aufnahme, el.frame)
                    teile.append("\(wo): «\(name)» Kontrast \(k)")
                    if k < 60 { fehler.append("\(wo): «\(name)» unscharf oder unsichtbar") }
                }
            }
            try self.weQuer(false)
            try self.weKnopf("Antworten").tap()
            guard self.warteBis(20, { self.weZahl("bo") >= 0 && self.we()["tf"] != nil }) else { self.bild("62-antworten"); throw Abbruch(grund: "«Antworten» öffnet kein Blatt mit Textfeld") }
            self.warte(3)
            self.bild("62-antworten")
            let grund: [String] = self.we()["tf"] as? [String] ?? []
            teile.append("Feld: \(grund.joined(separator: " ")), Blatt \(self.weText("bf"))")
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - Blatt «Mail schreiben» und Menü des Baukastens (Auftrag 29.12.2026, Zweig handy-mail-schreiben der Web-App)

/// Wege 38 bis 40, 50 und 64 bis 69, nur auf Wunsch. Mails, Entwürfe, Zeiten, die Texte des Bots und jede Antwort auf «Senden» und
/// «Einplanen» stellt die Sonde nach (-RundgangSchreiben:<Fall>): den Server erreicht davon nichts, ein Modell läuft nicht.
extension RundgangUITests {

    private func sn() -> [String: Any] { sonde()["sn"] as? [String: Any] ?? [:] }
    private func snZahl(_ k: String) -> Int { (sn()[k] as? NSNumber)?.intValue ?? -1 }
    private func snText(_ k: String) -> String { sn()[k] as? String ?? "" }
    private func snLage(_ k: String) -> [Int]? {
        guard let l = sn()[k] as? [NSNumber], l.count == 4 else { return nil }
        return l.map { $0.intValue }
    }
    /// Was die Seite zuletzt senden wollte (die Nachstellung hat es angenommen)
    private func snLetzte(_ k: String) -> Int { ((sn()["le"] as? [String: Any])?[k] as? NSNumber)?.intValue ?? -1 }
    private func snPersonen() -> [Int] { (sn()["pe"] as? [NSNumber])?.map { $0.intValue } ?? [] }
    private func snTastatur() -> Int {
        let t = app.keyboards.firstMatch
        return t.exists ? Int(t.frame.minY) : Int(app.windows.firstMatch.frame.height)
    }

    private func snStart(_ fall: String, _ dazu: [String] = [], ziel: String = "/mail", _ block: () throws -> Void) throws {
        var argumente: [String] = ["-RundgangSchreiben:\(fall)"] + dazu
        if !app.launchArguments.contains("-RundgangSchub") { argumente.append("-RundgangSchub") }
        try mitArgumenten(argumente) {
            try self.neuStarten(ziel)
            self.systemDialogeWeg()
            self.p73Wegraeumen()
            guard self.warteBis(40, { self.snText("f") == fall }) else { throw Abbruch(grund: "die Nachstellung «\(fall)» läuft nicht") }
            if ziel == "/mail" {
                guard self.rrText("label CONTAINS %@", "Messestand Bern").waitForExistence(timeout: 40) else { throw Abbruch(grund: "nachgestellte Mail fehlt in der Liste") }
            }
            self.warte(1.5)
            try block()
        }
    }

    private func snKnopf(_ name: String, _ sekunden: TimeInterval = 10) throws -> XCUIElement {
        guard let el = warteAufTreffer(sekunden, label("label == %@", name)) else { throw Abbruch(grund: "«\(name)» fehlt oder ist nicht tippbar") }
        return el
    }

    private func snBlatt(_ was: String) throws {
        guard warteBis(20, { self.snZahl("da") == 1 }) else { throw Abbruch(grund: "\(was) öffnet kein Blatt mit Textfeld") }
        _ = warteBis(10) { self.app.keyboards.firstMatch.exists && self.snZahl("kb") == 1 }
        warte(1.5)
    }

    private func snNeu() throws {
        try snKnopf("Neue Mail", 20).tap()
        try snBlatt("«Neue Mail»")
    }

    /// Offene Mail, dann «Antworten», «Allen antworten» oder «Weiterleiten» (die beiden stehen je nach Breite hinter «…»)
    private func snAus(_ betreff: String, _ tat: String) throws {
        try rrMailOeffnen(betreff)
        if treffbar(label("label == %@", tat), abY: 120) == nil {
            try snKnopf("Weitere Aktionen").tap()
            warte(1.2)
        }
        guard let eintrag = warteAufTreffer(8, label("label BEGINSWITH %@", tat)) else { throw Abbruch(grund: "«\(tat)» fehlt an der offenen Mail und hinter «…»") }
        eintrag.tap()
        try snBlatt("«\(tat)»")
    }

    /// Ein Feld nach seinem Namen antippen, bis die Schreibmarke darin steht
    private func snInsFeld(_ name: String, _ kurz: String) throws -> XCUIElement {
        let el = feld(name)
        guard el.waitForExistence(timeout: 8) else { throw Abbruch(grund: "Feld «\(name)» fehlt") }
        if snText("fo") != kurz { try tippe(el, "Feld «\(name)»") }
        guard warteBis(8, { self.snText("fo") == kurz && self.app.keyboards.firstMatch.exists }) else { throw Abbruch(grund: snText("fo") == kurz ? "die Schreibmarke steht im Feld «\(name)», aber die Tastatur fehlt" : "die Schreibmarke steht nicht im Feld «\(name)» (sondern «\(snText("fo"))»)") }
        return el
    }

    /// Vorschlag für eine Adresse, die niemandem gehört; ab Runde 1040 heisst er «Hinzufügen: …»
    private static let neueAdresse = NSPredicate(format: "label CONTAINS %@ OR label BEGINSWITH %@", "E-Mail hinzufügen", "Hinzufügen: ")

    /// Adresse tippen und den Vorschlag darunter antippen; wie viele danach im Feld stehen, sagt die Sonde
    private func snAdresse(_ adresse: String, _ name: String, _ kurz: String, _ stelle: Int) throws {
        let vorher: Int = snPersonen().count > stelle ? snPersonen()[stelle] : 0
        _ = try snInsFeld(name, kurz)
        app.typeText(adresse)
        // Immer über den Vorschlag, nie mit der Eingabetaste: sie liess «bruno.test@…» im Feld stehen (Lauf 52571909730)
        let dazu = { () -> Bool in self.snPersonen().count > stelle && self.snPersonen()[stelle] == vorher + 1 }
        for _ in 0..<4 where !dazu() {
            let vorschlag: XCUIElement = app.descendants(matching: .any).matching(Self.neueAdresse).firstMatch
            guard vorschlag.waitForExistence(timeout: 8) else { break }
            warte(0.4)
            if vorschlag.exists { vorschlag.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
            _ = warteBis(3) { dazu() }
        }
        guard warteBis(4, { dazu() }) else { throw Abbruch(grund: "«\(adresse)» kommt nicht ins Feld «\(name)»") }
        warte(0.8)
    }

    private func snSchreibe(_ text: String) throws {
        // Jedes Mal neu gemessen: mit CC, BCC und Tastatur liegt der Text erst unter Postinos Feld, der Tipp traf daneben (Lauf 52603283882)
        for versuch in 1...3 where snText("fo") != "text" {
            guard var lage = snLage("te") else { throw Abbruch(grund: "Textfeld «Nachricht» fehlt") }
            // Quer liegt der Text unter der Kante des Blatts (Probe 52862329218: der Tipp traf «Blindkopie»): zuerst rollen, wie eine Person
            let rand: CGRect = app.windows.firstMatch.frame
            let grenze: Int = snTastatur() - (rand.width > rand.height ? 64 : 120)
            for _ in 0..<4 where lage[0] + 14 > grenze {
                let weit: Int = min(lage[0] + 40 - grenze, rand.width > rand.height ? 70 : 200)
                ruZug(x: CGFloat(lage[2]) + 200, y: CGFloat(grenze - 8), dx: 0, dy: -CGFloat(max(weit, 30)), tempo: 300, halten: 0.3)
                guard let neu = snLage("te") else { break }
                lage = neu
            }
            let y: Int = min(lage[0] + 22, grenze)
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: CGFloat(lage[2]) + 60, dy: CGFloat(y))).tap()
            if warteBis(4, { self.snText("fo") == "text" }) { break }
            bild("text-tipp-\(versuch)-daneben")
            beobachtung("text-tipp-\(versuch)", "Tipp bei \(y) in den Text (\(lage[0]) bis \(lage[1])) setzt keine Schreibmarke, Tastatur \(app.keyboards.firstMatch.exists ? "offen" : "zu")")
            warte(1)
        }
        guard warteBis(8, { self.snText("fo") == "text" }) else { throw Abbruch(grund: "ein Tipp in den Text setzt die Schreibmarke nicht") }
        app.typeText(text)
        warte(1)
    }

    /// «Senden» steht ganz im Bild und direkt über der Tastatur (höchstens 28 pt Luft; die Vorschlagsleiste, 44 pt, zählt XCUITest nicht zur Tastatur)
    private func snSendenLage(_ wo: String, _ teile: inout [String]) -> String? {
        let oben: Int = snTastatur()
        guard let s = snLage("s") else { return "\(wo): «Senden» fehlt" }
        let roh: Int = oben - s[1]
        let luft: Int = roh > 44 ? roh - 44 : roh
        teile.append("\(wo): «\(snText("sw"))» bis \(s[1]), Tastatur ab \(oben)")
        if luft < 0 { return "\(wo): «Senden» liegt \(-luft) pt unter der Tastatur" }
        return app.keyboards.firstMatch.exists && luft > 28 ? "\(wo): zwischen «Senden» und Tastatur sind \(luft) pt leer" : nil
    }

    /// Die Schreibmarke steht zwischen Kopf und Fuss des Blatts
    private func snMarke(_ wo: String, _ teile: inout [String]) -> String? {
        let marke: Int = snZahl("sm"), kopf: Int = snLage("ko2")?[1] ?? 0
        // Quer stehen die Knöpfe im Kopf, einen Fuss gibt es nicht: dann endet das Blatt an der Vorschlagsleiste der Tastatur
        let fuss: Int = snLage("fu").map { $0[0] }.flatMap { $0 > kopf ? $0 : nil } ?? snTastatur() - 44
        teile.append("\(wo): Schreibmarke bis \(marke), Fuss ab \(fuss)")
        return marke > fuss + 1 || marke < kopf ? "\(wo): die Schreibmarke ist nicht zu sehen (\(marke), Blatt zeigt \(kopf) bis \(fuss))" : nil
    }

    private func snTastaturZu() -> Bool {
        let tastatur = app.keyboards.firstMatch
        guard tastatur.exists else { return true }
        let kopf: [Int] = snLage("ko2") ?? [70, 132, 0, 390]
        let punkt = CGVector(dx: app.windows.firstMatch.frame.width * 0.5, dy: CGFloat(kopf[0] + kopf[1]) / 2)
        app.coordinate(withNormalizedOffset: .zero).withOffset(punkt).tap()
        return warteBis(12) { !tastatur.exists }
    }

    /// «Senden» nur, solange die Nachstellung antwortet
    private func snSenden(_ fall: String, _ wort: String = "Senden") throws {
        guard snText("f") == fall else { throw Abbruch(grund: "Nachstellung läuft nicht, «\(wort)» nicht getippt") }
        try snKnopf(wort).tap()
    }

    private func snMehr(_ eintrag: String) throws {
        // Seit den Karten stehen Uhr und Papierkorb gleich im Fuss, ohne «…»
        if let direkt = treffbar(NSPredicate(format: "label IN %@", [eintrag, "Entwurf " + eintrag.lowercased()] as NSArray)) {
            direkt.tap()
            warte(1)
            return
        }
        try snKnopf("Mehr zu dieser Mail").tap()
        warte(1)
        try snKnopf(eintrag).tap()
        warte(1)
    }

    /// Das offene Menü liegt ganz im Bild und ganz über der offenen Tastatur
    private func snMenue(_ wo: String, _ teile: inout [String]) -> [String] {
        guard warteBis(6, { self.snLage("me") != nil }), let m = snLage("me") else { return ["\(wo): die Liste öffnet nicht"] }
        warte(0.8)
        var fehler: [String] = []
        let oben: Int = snTastatur(), offen: Bool = app.keyboards.firstMatch.exists
        teile.append("\(wo): Liste \(m[0]) bis \(m[1]), \(snZahl("mn")) Einträge, Tastatur \(offen ? "ab \(oben)" : "zu")")
        if !offen { fehler.append("\(wo): die Tastatur geht beim Öffnen zu") }
        if m[1] > oben { fehler.append("\(wo): die Liste liegt \(m[1] - oben) pt unter der Tastatur") }
        if m[0] < 40 || m[2] < 0 || m[3] > Int(app.windows.firstMatch.frame.width) { fehler.append("\(wo): die Liste ragt aus dem Bild") }
        return fehler
    }

    /// Menü ohne Wahl schliessen: Tipp auf eine freie Stelle, dann weiter tippen
    private func snMenueZuUndWeiter(_ wo: String, _ punkt: CGVector, _ wort: String, nach davor: String? = nil) -> String? {
        app.coordinate(withNormalizedOffset: .zero).withOffset(punkt).tap()
        guard warteBis(6, { self.snLage("me") == nil }) else { return "\(wo): ein Tipp daneben schliesst die Liste nicht" }
        warte(0.5)
        guard warteBis(4, { self.app.keyboards.firstMatch.exists }) else { return "\(wo): nach dem Schliessen kommt die Tastatur nicht zurück" }
        app.typeText(wort)
        // Mit «nach»: das Getippte steht gleich hinter dem, was sie vorher schrieb, auch wenn danach noch Text folgt
        return warteBis(6, { davor.map { self.snText("fw").contains($0 + wort) } ?? self.snText("fw").hasSuffix(wort) }) ? nil : "\(wo): weiter tippen geht nicht, im Feld steht «\(snText("fw"))»"
    }

    // MARK: Neue Mail

    /// 1 bis 3: Tastatur und «Senden», zwei Adressen, eine weg mit ×, «Kopie, Blindkopie» bei offener Tastatur
    private func snNeueMail() throws {
        try snStart("senden") {
            var fehler: [String] = [], teile: [String] = []
            let film = self.rrFilmAn("64-neue-mail")
            defer { self.rrFilmAus("64-neue-mail") }
            try self.snNeu()
            self.bild("64-neu")
            if !self.app.keyboards.firstMatch.exists { fehler.append("nach «Neue Mail» kommt keine Tastatur") }
            if self.snText("fo") != "an" { fehler.append("die Schreibmarke steht nicht in «An», sondern in «\(self.snText("fo"))»") }
            if let f = self.snSendenLage("neu", &teile) { fehler.append(f) }
            do { teile.append(try self.rrTastaturRand(self.feld("An"))) } catch let h as Hinweis { fehler.append(h.grund) }
            try self.snAdresse("anna.muster@example.com", "An", "an", 0)
            try self.snAdresse("bruno.test@example.com", "An", "an", 0)
            self.bild("64-zwei-adressen")
            if !self.app.keyboards.firstMatch.exists { fehler.append("nach der zweiten Adresse ist die Tastatur weg") }
            try self.snKnopf("anna.muster@example.com entfernen").tap()
            if !self.warteBis(6, { self.snPersonen().first == 1 }) { fehler.append("× entfernt die Adresse nicht") }
            self.warte(1)
            self.bild("64-eine-entfernt")
            _ = try self.snInsFeld("An", "an")
            let vorher: Int = self.snTastatur()
            try self.snKnopf("Kopie, Blindkopie").tap()
            let felder = self.warteBis(6) { self.snPersonen().count == 3 && self.snPersonen()[1] >= 0 && self.snPersonen()[2] >= 0 }
            self.warte(1)
            self.bild("64-kopie-offen")
            if !felder { fehler.append("«Kopie, Blindkopie» öffnet die Felder nicht") }
            teile.append("Tastatur vor dem Tipp ab \(vorher), danach ab \(self.snTastatur())")
            if !self.app.keyboards.firstMatch.exists { fehler.append("«Kopie, Blindkopie» schliesst die Tastatur") }
            try self.snAdresse("carla.probe@example.com", "Kopie", "cc", 1)
            self.bild("64-kopie-gefuellt")
            if let f = self.snSendenLage("mit Kopie", &teile) { fehler.append(f) }
            if !film { teile.append("Film lief nicht an") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// 4 und 5: zwölf Zeilen, Tastatur zu ohne Sprung und mit ganzem Kopf, sehr langer Text
    private func snAntwort() throws {
        try snStart("senden") {
            var fehler: [String] = [], teile: [String] = []
            try self.snAus("Messestand Bern", "Antworten")
            self.bild("65-antworten")
            if self.snText("fo") != "text" { fehler.append("die Schreibmarke steht nicht im Text") }
            if let f = self.snSendenLage("offen", &teile) { fehler.append(f) }
            let film = self.rrFilmAn("65-tastatur-zu")
            for n in 1...12 { self.app.typeText("Zeile \(n)" + (n < 12 ? "\n" : "")) }
            self.warte(1.5)
            self.bild("65-zwoelf-zeilen")
            if self.snZahl("tz") != 12 { fehler.append("es stehen \(self.snZahl("tz")) statt 12 Zeilen") }
            if let f = self.snMarke("zwölf Zeilen", &teile) { fehler.append(f) }
            if !self.snTastaturZu() { fehler.append("die Tastatur liess sich nicht schliessen") }
            self.warte(3)
            self.rrFilmAus("65-tastatur-zu")
            self.bild("65-tastatur-zu")
            let kopf: Int = self.snLage("ko2")?[1] ?? 0
            if let a = self.snLage("fa") {
                teile.append("Tastatur zu: «An» ab \(a[0]), Kopf des Blatts bis \(kopf)")
                if a[0] < kopf - 2 { fehler.append("ohne Tastatur ist «An» nicht ganz zu sehen (\(a[0]) statt ab \(kopf))") }
            } else { fehler.append("ohne Tastatur fehlt die Zeile «An»") }
            let sprung: Int = max(self.snZahl("sp"), self.snZahl("st"))
            teile.append("Bewegung über Anfang und Ende hinaus: Kopf \(self.snZahl("sp")), Brief \(self.snZahl("st")) px")
            if sprung > 4 { fehler.append("beim Schliessen der Tastatur springt das Blatt um \(sprung) px") }
            // Sehr langer Text: ein Tipp ans Ende, dann weiter schreiben
            try self.snSchreibe("")
            let satz = "Dieser erfundene Satz macht den Brief lang, damit er unter Kopf und Fuss durchrollt. "
            for n in 1...6 { self.app.typeText("\nAbsatz \(n): " + satz + satz) }
            self.warte(1.5)
            self.bild("65-langer-text")
            teile.append("\(self.snZahl("tl")) Zeichen")
            if let f = self.snMarke("langer Text", &teile) { fehler.append(f) }
            if let f = self.snSendenLage("langer Text", &teile) { fehler.append(f) }
            if !film { teile.append("Film lief nicht an") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// 6: «…» bei offener Tastatur, «Später senden», Tag wählen, «Einplanen», zurücknehmen
    private func snSpaeter() throws {
        try snStart("senden") {
            var fehler: [String] = [], teile: [String] = []
            try self.snNeu()
            try self.snAdresse("anna.muster@example.com", "An", "an", 0)
            _ = try self.snInsFeld("Betreff", "betreff")
            self.app.typeText("Rundgang (erfunden)")
            try self.snSchreibe("Hallo Anna")
            try self.snKnopf("Mehr zu dieser Mail").tap()
            fehler += self.snMenue("«…»", &teile)
            self.bild("66-mehr")
            try self.snKnopf("Später senden").tap()
            let zeile = self.warteBis(8) { !self.snText("zz").isEmpty && self.snText("sw") == "Einplanen" }
            self.warte(1)
            self.bild("66-spaeter")
            if !zeile { fehler.append("nach «Später senden» fehlt die Zeile «Senden am» oder der Knopf «Einplanen»") }
            let vorschlag: String = self.snText("zz")
            guard let wahl = self.warteAufTreffer(8, self.label("label ENDSWITH %@", "Zeitpunkt ändern")) else { throw Abbruch(grund: "«Zeitpunkt ändern» ist nicht tippbar (\(teile.joined(separator: "; ")))") }
            wahl.tap()
            try self.snKnopf("Nächster Monat").tap()
            self.warte(0.6)
            self.bild("66-kalender")
            let kalender: [XCUIElement] = ["Nächster Monat", "15"].compactMap { self.treffbar(self.label("label == %@", $0)) }
            let fenster: CGRect = self.app.windows.firstMatch.frame
            for el in kalender where !fenster.contains(el.frame) { fehler.append("der Kalender ragt aus dem Bild") }
            // Unter der Statusleiste nimmt das iPhone der Seite den Tipp weg: dann bleibt der Monat, und der letzte Tag muss reichen
            let kopfzeile: CGFloat = kalender.first?.frame.midY ?? 0
            teile.append("Pfeile des Kalenders bei \(Int(kopfzeile)) pt")
            if kopfzeile < 62 { fehler.append("der Kopf des Kalenders liegt unter der Statusleiste (Pfeile bei \(Int(kopfzeile)) pt)") }
            let monat: Int = Calendar.current.component(.month, from: Date())
            let namen: [String] = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"]
            let geblieben: Bool = self.warteAufElement(2, self.label("label BEGINSWITH %@", namen[monat - 1] + " 2")) != nil
            if geblieben { fehler.append("«Nächster Monat» blättert nicht") }
            let letzter: Int = Calendar.current.range(of: .day, in: .month, for: Date())?.count ?? 28
            try self.snKnopf(geblieben ? "\(letzter)" : "15").tap()
            self.warte(1)
            self.bild("66-zeit-gewaehlt")
            if self.treffbar(self.label("label == %@", "Nächster Monat")) != nil {
                // Unter dem Kalender, im leeren Brief: ein Tipp auf den Kopf träfe einen Tag
                self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: fenster.midX, dy: fenster.height * 0.7)).tap()
                self.warte(1)
            }
            teile.append("Vorschlag «\(vorschlag)», gewählt «\(self.snText("zz"))»")
            if self.snText("zz") == vorschlag { fehler.append("der gewählte Tag steht nicht in der Zeile") }
            try self.snSenden("senden", "Einplanen")
            let zurueck = self.warteAufTreffer(10, self.label("label == %@", "Zurücknehmen"))
            self.bild("66-eingeplant")
            guard let zurueck else { throw Abbruch(grund: "nach «Einplanen» fehlt die Meldung mit «Zurücknehmen» (\(teile.joined(separator: "; ")))") }
            zurueck.tap()
            let wieder = self.warteBis(12) { self.snZahl("da") == 1 && self.snText("ta").hasPrefix("Hallo Anna") }
            self.warte(1.5)
            self.bild("66-zurueckgenommen")
            teile.append("Antwort des Servers nachgestellt, zurückgenommen \(self.snZahl("zu"))×, Zeile danach «\(self.snText("zz"))»")
            if !wieder { fehler.append("nach «Zurücknehmen» steht der Entwurf nicht wieder da") }
            if self.snZahl("zu") != 1 || self.snZahl("hi") != 0 { fehler.append("die eingeplante Mail wurde nicht genau einmal zurückgenommen") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// 7: Schliessen mit Text sichert den Entwurf, «Verwerfen» leert ihn; neue Mail und Antwort
    private func snEntwurf() throws {
        try snStart("senden") {
            var fehler: [String] = [], teile: [String] = []
            let schliessen = { () throws -> Void in
                try self.snKnopf("Schliessen").tap()
                if !self.warteBis(8, { self.snZahl("da") != 1 }) { throw Abbruch(grund: "«Schliessen» schliesst das Blatt nicht") }
            }
            try self.snNeu()
            try self.snAdresse("anna.muster@example.com", "An", "an", 0)
            try self.snSchreibe("Entwurf eins")
            if self.warteBis(8, { self.snText("gs").contains("Entwurf gesichert") }) { teile.append("«Entwurf gesichert» steht im Blatt") } else { teile.append("«Entwurf gesichert» in 8 s nicht gesehen") }
            self.bild("66-gesichert")
            try schliessen()
            self.warte(1)
            self.bild("66-geschlossen")
            try self.snNeu()
            self.bild("66-wieder-da")
            if self.snText("ta") != "Entwurf eins" || self.snPersonen().first ?? 1 == 0 { fehler.append("der Entwurf der neuen Mail ist nicht wieder da («\(self.snText("ta"))»)") }
            try self.snMehr("Verwerfen")
            if !self.warteBis(8, { self.snZahl("da") != 1 }) { fehler.append("«Verwerfen» schliesst das Blatt nicht") }
            self.warte(1)
            try self.snNeu()
            self.bild("66-verworfen")
            if self.snZahl("tl") != 0 || (self.snPersonen().first ?? 0) > 0 { fehler.append("nach «Verwerfen» ist das Blatt nicht leer («\(self.snText("ta"))»)") }
            try schliessen()
            try self.snAus("Termin nächste Woche", "Antworten")
            try self.snSchreibe("Entwurf zwei")
            try schliessen()
            let meldung = self.rrText("label CONTAINS %@", "Entwurf gesichert").waitForExistence(timeout: 5)
            self.bild("66-antwort-gesichert")
            if !meldung { fehler.append("beim Schliessen der Antwort fehlt «Entwurf gesichert»") }
            try self.snKnopf("Antworten").tap()
            try self.snBlatt("«Antworten»")
            self.bild("66-antwort-wieder-da")
            if !self.snText("ta").hasPrefix("Entwurf zwei") { fehler.append("der Entwurf der Antwort ist nicht wieder da («\(self.snText("ta"))»)") }
            try self.snMehr("Verwerfen")
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Auswahl des Systems hinter der Büroklammer: «Fotomediathek» oder «Datei auswählen»
    private func snAuswahl(_ namen: [String]) throws {
        guard let klammer = warteAufTreffer(8, label("label BEGINSWITH %@", "Datei anhängen")) else { throw Abbruch(grund: "die Büroklammer fehlt") }
        klammer.tap()
        guard let eintrag = warteAufTreffer(10, NSPredicate(format: "label IN %@", namen as NSArray)) else { throw Abbruch(grund: "in der Auswahl des Systems fehlt «\(namen[0])»") }
        warte(0.6)
        bild("67-auswahl")
        eintrag.tap()
        warte(2)
    }

    /// 8: zwei Dateien auf einmal. Die Sonde liefert Foto und PDF an Stelle des Auswahlfensters von iOS; dieses prüft der Weg davor
    private func snZweiDateien() throws {
        try snStart("senden", ["-RundgangDateien"]) {
            var fehler: [String] = [], teile: [String] = ["beide Dateien von der Sonde, ohne das Auswahlfenster von iOS"]
            try self.snNeu()
            try self.snAdresse("anna.muster@example.com", "An", "an", 0)
            try self.snSchreibe("Mit zwei Anhängen")
            guard let klammer = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "Datei anhängen")) else { throw Abbruch(grund: "die Büroklammer fehlt") }
            klammer.tap()
            if !self.warteBis(20, { self.snText("an") == "2" }) { fehler.append("es hängen \(self.snText("an")) statt 2 Dateien an") }
            self.warte(1)
            self.bild("67-zwei-tastatur")
            _ = self.snTastaturZu()
            self.warte(1)
            self.bild("67-zwei")
            let name: XCUIElement? = self.treffbar(self.label("label == %@", "Datei anhängen, 2 angehängt"))
            teile.append("Name der Büroklammer \(name == nil ? "nennt die Zahl nicht" : "nennt 2 Dateien")")
            if name == nil { fehler.append("die Büroklammer nennt nicht 2 Dateien") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// 8: Foto und Datei anhängen und entfernen, Zahl an der Büroklammer
    private func snAnhang() throws {
        try snStart("senden") {
            var fehler: [String] = [], teile: [String] = []
            try self.snNeu()
            try self.snAdresse("anna.muster@example.com", "An", "an", 0)
            try self.snSchreibe("Mit Anhang")
            do {
                try self.snAuswahl(["Fotomediathek", "Photo Library"])
                guard let foto = self.neuestesFoto(warten: 40), self.mitteTippen(foto) else { self.bild("67-foto"); self.auswahlAbbrechen(); throw Abbruch(grund: "kein Bild in der Fotomediathek gefunden") }
                self.warte(1)
                self.tippeFallsDa(["Hinzufügen", "Add", "Fertig", "Done"])
                guard self.warteBis(25, { self.snText("an") == "1" }) else { self.bild("67-foto"); throw Abbruch(grund: "das Foto kommt nicht als Anhang an") }
            } catch let a as Abbruch { fehler.append(a.grund) }
            self.warte(1)
            self.bild("67-foto")
            let mitFoto: Int = Int(self.snText("an")) ?? 0
            do {
                try self.snAuswahl(["Dateien auswählen", "Datei auswählen", "Choose Files", "Choose File"])
                guard let datei = self.belegInDateien() else { self.bild("67-dateiauswahl"); self.auswahlAbbrechen(); throw Abbruch(grund: "die erfundene PDF fehlt in «Dateien»") }
                datei.tap()
                self.warte(1)
                self.tippeFallsDa(["Öffnen", "Open"])
                guard self.warteBis(25, { self.snText("an") == "\(mitFoto + 1)" }) else { self.bild("67-datei"); throw Abbruch(grund: "die Datei kommt nicht als Anhang an") }
            } catch let a as Abbruch { fehler.append(a.grund) }
            _ = self.snTastaturZu()
            self.warte(1)
            self.bild("67-datei")
            let anzahl: Int = Int(self.snText("an")) ?? 0
            let name = self.treffbar(self.label("label == %@", "Datei anhängen, \(anzahl) angehängt"))
            teile.append("Büroklammer zeigt \(self.snText("an")), Name für VoiceOver \(name == nil ? "fehlt" : "stimmt")")
            if anzahl > 0, name == nil { fehler.append("die Büroklammer nennt die Zahl nicht") }
            for rest in stride(from: anzahl - 1, through: 0, by: -1) {
                guard let weg = self.weRolleZu(NSPredicate(format: "label ENDSWITH %@ AND NOT (label CONTAINS %@)", " entfernen", "@"), 4) else { fehler.append("× am Anhang ist nicht tippbar"); break }
                weg.tap()
                if !self.warteBis(6, { (Int(self.snText("an")) ?? 0) == rest }) { fehler.append("× entfernt den Anhang nicht"); break }
                self.warte(0.6)
            }
            self.bild("67-entfernt")
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Grösste Bewegung des Felds des Bots in 1.2 s nach dem Tipp. Geht dabei die Tastatur auf oder zu, zählt nur der Wert, nicht das Urteil
    private func snFeldRuhig(_ wo: String, _ teile: inout [String]) -> String? {
        var w: [Int] = []
        warte(1.3)
        _ = warteBis(6) { w = (self.sn()["bt"] as? [NSNumber])?.map { $0.intValue } ?? []; return w.count == 5 }
        guard w.count == 5 else { return "\(wo): Bewegung des Felds nicht gemessen" }
        let hoch = String(format: "%.2f", Double(w[2]) / 100), seitlich = String(format: "%.2f", Double(w[3]) / 100), breit = String(format: "%.2f", Double(w[4]) / 100)
        let von: String = w[0] == 1 ? "offen" : "zu", bis: String = w[1] == 1 ? "offen" : "zu"
        teile.append("Feld des Bots, Tipp \(wo): \(hoch) px hoch, \(seitlich) seitlich, \(breit) in der Breite, Tastatur \(von), danach \(bis)")
        let bewegt: Bool = max(w[2], w[3], w[4]) > 100
        return w[0] == 1 && w[1] == 1 && bewegt ? "\(wo): das Feld des Bots bewegt sich beim Antippen" : nil
    }

    /// 9: Bot öffnen, Vorschlag antippen, eigenen Wunsch schreiben (die Texte stellt die Sonde nach, kein Modell)
    private func snBot() throws {
        try snStart("senden") {
            var fehler: [String] = [], teile: [String] = ["Text des Bots nachgestellt"]
            try self.snNeu()
            try self.snAdresse("anna.muster@example.com", "An", "an", 0)
            guard let bot = self.warteAufTreffer(8, self.label("label ENDSWITH %@", "schreibt mit")) else { throw Abbruch(grund: "das Zeichen des Bots fehlt") }
            bot.tap()
            let auf = self.warteBis(8) { self.snText("fo") == "bot" && self.app.keyboards.firstMatch.exists }
            self.warte(1.5)
            self.bild("68-bot-offen")
            if !auf { fehler.append("nach dem Tipp auf den Bot steht die Schreibmarke nicht in seinem Feld") }
            if let f = self.snSendenLage("Bot offen", &teile) { fehler.append(f) }
            // Tastatur steht schon: weder ein zweiter Tipp noch der Wechsel aus dem Text darf das Feld bewegen (dev: 4.49 px)
            try self.tippe(self.feld("Auftrag an"), "Feld des Bots")
            if let f = self.snFeldRuhig("im Feld", &teile) { fehler.append(f) }
            try self.snSchreibe("")
            try self.tippe(self.feld("Auftrag an"), "Feld des Bots")
            if let f = self.snFeldRuhig("aus dem Text", &teile) { fehler.append(f) }
            self.bild("68-bot-getippt")
            let film = self.rrFilmAn("68-bot-schreibt")
            guard let reihe = self.warteAufTreffer(8, NSPredicate(format: "label IN %@", ["Nachfassen", "Termin vorschlagen"] as NSArray)) else { self.rrFilmAus("68-bot-schreibt"); throw Abbruch(grund: "kein Vorschlag des Bots tippbar") }
            teile.append("Vorschlag «\(reihe.label)»")
            reihe.tap()
            let schreibt = self.warteBis(6) { self.snZahl("ko") == 1 }
            self.warte(1.4)
            self.bild("68-bot-schreibt")
            let fertig = self.warteBis(25) { self.snText("tu").hasSuffix("Lea") && self.snZahl("br") == 0 }
            self.warte(1.5)
            self.rrFilmAus("68-bot-schreibt")
            self.bild("68-bot-fertig")
            if !schreibt { fehler.append("der Vorschlag löst nichts aus") }
            if !fertig { fehler.append("der Text des Bots steht nicht ganz im Brief") }
            if self.snText("be").isEmpty { fehler.append("der Betreff des Bots fehlt") }
            let feldBot = self.feld("Auftrag an")
            try self.tippe(feldBot, "Feld des Bots")
            if let f = self.snFeldRuhig("nach dem Brief", &teile) { fehler.append(f) }
            _ = self.warteBis(6) { self.snText("fo") == "bot" }
            self.app.typeText("Bitte kürzer")
            self.warte(1)
            self.bild("68-wunsch")
            if let f = self.snSendenLage("Wunsch", &teile) { fehler.append(f) }
            let lang: Int = self.snZahl("tl")
            try self.snKnopf("Auftrag senden").tap()
            let neu = self.warteBis(25) { self.snZahl("ko") == 2 && self.snZahl("br") == 0 && self.snText("tu").hasSuffix("Lea") && self.snZahl("tl") < lang }
            self.warte(1.5)
            self.bild("68-wunsch-fertig")
            teile.append("Brief \(lang) Zeichen, nach dem Wunsch \(self.snZahl("tl"))")
            if !neu { fehler.append("der eigene Wunsch ändert den Brief nicht") }
            try self.snKnopf("Rückgängig").tap()
            let alt = self.warteBis(8) { self.snZahl("tl") == lang }
            self.warte(1)
            self.bild("68-rueckgaengig")
            if !alt { fehler.append("«Rückgängig» holt den Text davor nicht zurück") }
            if !film { teile.append("Film lief nicht an") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// 10: Weiterleiten mit Original und Anhang, Allen antworten mit Kopie
    private func snWeiterleiten() throws {
        try snStart("senden") {
            var fehler: [String] = [], teile: [String] = []
            try self.snAus("Gut zum Druck", "Weiterleiten")
            self.bild("69-weiterleiten")
            if self.snText("ti2") != "Weiterleiten" { fehler.append("der Titel heisst «\(self.snText("ti2"))»") }
            if self.snText("an") != "1" { fehler.append("der Anhang der Originalmail fehlt (Zahl «\(self.snText("an"))»)") }
            if !self.snText("be").hasPrefix("Fwd:") { fehler.append("im Betreff fehlt «Fwd:»") }
            try self.snAdresse("anna.muster@example.com", "An", "an", 0)
            _ = self.snTastaturZu()
            self.warte(1)
            guard let original = self.weRolleZu(self.label("label BEGINSWITH %@", "Original anzeigen"), 5) else { self.bild("69-original"); throw Abbruch(grund: "«Original anzeigen» fehlt (\((fehler + teile).joined(separator: "; ")))") }
            original.tap()
            self.warte(1.2)
            self.bild("69-original")
            if !self.rrText("label CONTAINS %@", "Gut zum Druck für die Flyer").exists { fehler.append("das Original zeigt den Text nicht") }
            try self.snSenden("senden")
            let hin = self.warteBis(10) { self.snZahl("se") == 1 }
            teile.append("Weiterleitung: \(self.snLetzte("an")) Empfänger, Anhänge der Originalmail \(self.snLetzte("oa"))")
            if !hin || self.snLetzte("oa") < 1 { fehler.append("die Weiterleitung nimmt den Anhang nicht mit") }
            if let zurueck = self.warteAufTreffer(8, self.label("label == %@", "Rückgängig")) { zurueck.tap() }
            _ = self.warteBis(10) { self.snZahl("da") == 1 }
            self.warte(1.5)
            self.bild("69-weiterleiten-zurueck")
            if self.snText("ti2") != "Weiterleiten" { fehler.append("nach «Rückgängig» ist es keine Weiterleitung mehr («\(self.snText("ti2"))»)") }
            try self.snMehr("Verwerfen")
            _ = self.warteBis(8) { self.snZahl("da") != 1 }
            try self.snAus("Messestand Bern", "Allen antworten")
            self.bild("69-allen")
            let zeile: String = self.snText("zt")
            teile.append("Allen antworten: «\(zeile)»")
            if !zeile.contains("laura.brunner@example.com") || !zeile.contains("jan.moser@example.com") { fehler.append("unter «An» stehen nicht alle") }
            if !zeile.contains("Kopie: tina.roth@example.com") { fehler.append("die Kopie fehlt in der Zeile") }
            guard let l = self.snLage("zu2") else { throw Abbruch(grund: "die Zeile «An» mit Betreff fehlt (\((fehler + teile).joined(separator: "; ")))") }
            self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: CGFloat(l[2] + l[3]) / 2, dy: CGFloat(l[0]) + 20)).tap()
            let offen = self.warteBis(8) { self.snZahl("of") == 1 }
            self.warte(1)
            self.bild("69-allen-felder")
            if !offen || self.snPersonen() != [2, 1, 0] { fehler.append("die offenen Felder zeigen \(self.snPersonen()) statt zwei, eine und keine Person") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// 11: zwei Postfächer, «Von» wählen (die Konten stellt die Sonde nach)
    private func snVon() throws {
        try snStart("senden", ["-RundgangZweiKonten"]) {
            var fehler: [String] = [], teile: [String] = ["zweites Postfach nachgestellt"]
            try self.snNeu()
            self.bild("69-von-zu")
            // Neuer Aufbau: «Von» steckt hinter «Kopie, Blindkopie, Von»; davor steht das Feld gleich da
            if let zeile = self.warteAufTreffer(4, self.label("label BEGINSWITH %@", "Kopie, Blindkopie, Von:")) {
                teile.append("Zeile «\(zeile.label)»")
                zeile.tap()
            }
            self.warte(1)
            let vorher: String = self.snText("vo")
            guard !vorher.isEmpty, let von = self.warteAufTreffer(8, NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@ AND NOT (label CONTAINS %@)", "Von", "@", "Kopie")) else { self.bild("69-von-felder"); throw Abbruch(grund: "das Feld «Von» fehlt oder ist nicht tippbar") }
            self.bild("69-von-felder")
            if !self.rrFilmAn("m5-von") { teile.append("Film lief nicht an") }
            defer { self.rrFilmAus("m5-von") }
            von.tap()
            var verein: XCUIElement? = self.warteAufTreffer(3, self.label("label CONTAINS %@", "Verein"))
            self.bild("69-von-liste")
            if verein == nil, let nochmals = self.treffbar(NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@ AND NOT (label CONTAINS %@)", "Von", "@", "Kopie")) {
                fehler.append("der erste Tipp auf «Von» bei offener Tastatur zeigt keine Liste")
                nochmals.tap()
                verein = self.warteAufTreffer(5, self.label("label CONTAINS %@", "Verein"))
                self.bild("69-von-liste-zweiter-tipp")
            }
            guard let verein else { throw Abbruch(grund: "in der Liste «Von» fehlt das zweite Postfach") }
            self.warte(2)
            teile.append("Tastatur bei offener Liste \(self.app.keyboards.firstMatch.exists ? "offen" : "zu"), Liste nach 2 s \(verein.exists ? "noch da" : "weg")")
            if !verein.exists { fehler.append("die Liste «Von» geht von selbst wieder zu") }
            let zeilen: [CGRect] = self.app.descendants(matching: .any).matching(self.label("label CONTAINS %@", "Verein")).allElementsBoundByIndex
                .filter { $0.exists && $0.isHittable }.map { $0.frame }.filter { $0.height >= 10 && $0.width >= 20 }
            guard let ziel = zeilen.min(by: { $0.width * $0.height < $1.width * $1.height }) else { throw Abbruch(grund: "«Verein» ist nicht tippbar") }
            teile.append("Tipp auf «Verein» bei \(Int(ziel.midX)), \(Int(ziel.midY))")
            self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: ziel.midX, dy: ziel.midY)).tap()
            let gewaehlt = self.warteBis(8) { self.snText("vo").contains("Verein") }
            self.warte(1)
            self.bild("69-von-gewaehlt")
            teile.append("vorher «\(vorher)», danach «\(self.snText("vo"))»")
            if !gewaehlt { fehler.append("die Wahl steht nicht im Feld «Von»") }
            try self.snAdresse("anna.muster@example.com", "An", "an", 0)
            try self.snSchreibe("Aus dem Verein")
            try self.snSenden("senden")
            _ = self.warteBis(10) { self.snZahl("se") == 1 }
            let mit: String = (self.sn()["le"] as? [String: Any])?["von"] as? String ?? ""
            if !mit.hasPrefix("outlook") { fehler.append("die Mail nennt das gewählte Postfach nicht («\(mit)»)") }
            if let zurueck = self.warteAufTreffer(8, self.label("label == %@", "Rückgängig")) { zurueck.tap() }
            _ = self.warteBis(10) { self.snZahl("da") == 1 }
            try self.snMehr("Verwerfen")
            try self.ruUrteil(fehler, teile)
        }
    }

    /// 12: grösste Schrift, «Senden» unter den drei Zeichen und erreichbar
    private func snGross() throws {
        defer { _ = grStelle("large") }
        guard grStelle("accessibility-extra-extra-extra-large") else { throw Abbruch(grund: "Textgrösse liess sich nicht stellen") }
        try snStart("senden") {
            var fehler: [String] = [], teile: [String] = []
            try self.snNeu()
            teile.append("Zuschlag \(self.snZahl("dt")) px")
            if self.snZahl("dt") < 6 { fehler.append("die grösste Schrift kommt in der Seite nicht an") }
            self.bild("50-gross-neu")
            let pruefe = { (wo: String) -> Void in
                if let f = self.snSendenLage(wo, &teile) { fehler.append(f) }
                let zeichen: [[NSNumber]] = (self.sn()["zk"] as? [[NSNumber]]) ?? []
                let unten: Int = zeichen.compactMap { $0.count == 4 ? $0[1].intValue : nil }.max() ?? 0
                if let s = self.snLage("s"), zeichen.count == 3, s[0] < unten - 1 { fehler.append("\(wo): «Senden» steht nicht unter den drei Zeichen") }
                if zeichen.count != 3 { fehler.append("\(wo): es stehen \(zeichen.count) statt drei Zeichen da") }
                if self.snZahl("ue") > 0 { fehler.append("\(wo): \(self.snZahl("ue")) Teile ragen seitlich hinaus") }
            }
            pruefe("mit Tastatur")
            try self.snAdresse("anna.muster@example.com", "An", "an", 0)
            try self.snSchreibe("Hallo Anna\nEin kurzer Satz in grosser Schrift.")
            self.bild("50-gross-text")
            if let f = self.snMarke("Text", &teile) { fehler.append(f) }
            _ = self.snTastaturZu()
            self.warte(1.5)
            self.bild("50-gross-ohne-tastatur")
            pruefe("ohne Tastatur")
            if self.treffbar(self.label("label == %@", "Senden")) == nil { fehler.append("«Senden» ist nicht tippbar") }
            try self.snKnopf("Mehr zu dieser Mail").tap()
            _ = self.warteBis(6) { self.snLage("me") != nil }
            self.warte(1)
            self.bild("50-gross-mehr")
            if let m = self.snLage("me"), m[0] < 40 || m[1] > Int(self.app.windows.firstMatch.frame.height) { fehler.append("die Liste hinter «…» ragt aus dem Bild") }
            try self.snKnopf("Später senden").tap()
            self.warte(1)
            self.bild("50-gross-einplanen")
            pruefe("«Einplanen»")
            try self.ruUrteil(fehler, teile)
        }
    }

    /// 13: Senden und «Rückgängig»; danach dieselbe Mail ohne Netz, der Fehler steht über den Knöpfen
    private func snSendenWeg(_ ohneNetz: Bool) throws {
        let fall = ohneNetz ? "ohne-netz" : "senden"
        try snStart(fall) {
            var fehler: [String] = [], teile: [String] = ["Antwort des Servers nachgestellt, nichts ging hinaus"]
            try self.snNeu()
            try self.snAdresse("lea.muster@example.com", "An", "an", 0)
            _ = try self.snInsFeld("Betreff", "betreff")
            self.app.typeText("Rundgang (erfunden)")
            try self.snSchreibe("Hallo Lea")
            try self.snSenden(fall)
            if ohneNetz {
                let da = self.warteBis(15) { !self.snText("ft").isEmpty }
                self.warte(1)
                self.bild("40-ohne-netz")
                guard da, let f = self.snLage("fh") else { throw Abbruch(grund: "ohne Netz erscheint kein Fehler im Blatt") }
                teile.append("Satz «\(self.snText("ft"))», bis \(f[1])")
                if let z = (self.sn()["zk"] as? [[NSNumber]])?.first, z.count == 4, f[1] > z[0].intValue + 1 { fehler.append("der Fehler steht nicht über den Knöpfen") }
                if f[1] > self.snTastatur() { fehler.append("der Fehler liegt unter der Tastatur") }
                if self.snText("ta") != "Hallo Lea" { fehler.append("der Text ist nach dem Fehler weg") }
                try self.snSenden(fall)
                let hin = self.warteBis(12) { self.snZahl("se") == 2 }
                if !hin { fehler.append("nochmals «Senden» geht nicht") }
            }
            let zurueck = self.warteAufTreffer(10, self.label("label == %@", "Rückgängig"))
            self.bild(ohneNetz ? "40-nochmals" : "40-gesendet")
            guard let zurueck else { throw Abbruch(grund: "nach «Senden» fehlt «Rückgängig» (\((fehler + teile).joined(separator: "; ")))") }
            zurueck.tap()
            let wieder = self.warteBis(12) { self.snZahl("da") == 1 && self.snText("ta") == "Hallo Lea" }
            self.warte(1.5)
            if !ohneNetz { self.bild("40-rueckgaengig") }
            if !wieder { fehler.append("nach «Rückgängig» steht die Mail nicht wieder da") }
            if self.snText("be") != "Rundgang (erfunden)", !self.snText("zt").contains("Rundgang (erfunden)") { fehler.append("nach «Rückgängig» fehlt der Betreff") }
            teile.append("zurückgenommen \(self.snZahl("zu"))×, hinaus \(self.snZahl("hi"))×")
            if self.snZahl("hi") != 0 || self.snZahl("zu") != 1 { fehler.append("«Rückgängig» nahm die Mail nicht genau einmal zurück") }
            try self.snMehr("Verwerfen")
            try self.ruUrteil(fehler, teile)
        }
    }

    // MARK: Menü des Baukastens bei offener Tastatur

    /// a: in der Suche der Mail-Liste tippen und eine Zeile halten
    private func snMenueMail() throws {
        try snStart("menue") {
            var fehler: [String] = [], teile: [String] = []
            try self.snKnopf("Mail durchsuchen").tap()
            guard self.app.keyboards.firstMatch.waitForExistence(timeout: 10) else { throw Abbruch(grund: "keine Tastatur im Suchfeld") }
            self.app.typeText("Termin")
            guard let zeile = self.warteAufTreffer(12, self.label("label CONTAINS %@", "Termin nächste Woche"), abY: 100) else { throw Abbruch(grund: "der Treffer fehlt") }
            self.warte(1.5)
            self.bild("38-suche")
            zeile.press(forDuration: 1.0)
            fehler += self.snMenue("Zeile halten", &teile)
            self.bild("38-suche-menue")
            if let f = self.snMenueZuUndWeiter("Zeile halten", self.snNebenListe(), "e") { fehler.append(f) }
            self.warte(1)
            self.bild("38-suche-weiter")
            try self.ruUrteil(fehler, teile)
        }
    }

    /// b: im Eingabefeld des Chats tippen und «…» an einer Freigabe-Karte (die Karte stellt die Sonde nach)
    private func snMenueChat() throws {
        try snStart("menue", ziel: "/chat") {
            var fehler: [String] = [], teile: [String] = ["Karte nachgestellt, nichts freigegeben"]
            let eingabe = self.feld(Name.eingabe)
            try self.tippe(eingabe, "Eingabefeld im Chat", sekunden: 20)
            try self.warteAufTastatur("Eingabefeld im Chat")
            eingabe.typeText("Rundgang Fall freigabe")
            try self.tippe(self.element(Name.senden, typ: .button, in: self.web), "Knopf Senden")
            guard self.warteAufTreffer(25, self.label("label BEGINSWITH %@", "Mehr zu «Termin eintragen")) != nil else { self.bild("38-chat"); throw Abbruch(grund: "die nachgestellte Freigabe-Karte mit «…» erscheint nicht") }
            _ = self.warteBis(15) { self.zahl("al") == 0 }
            try self.tippe(self.feld(Name.eingabe), "Eingabefeld im Chat")
            try self.warteAufTastatur("Eingabefeld im Chat")
            self.app.typeText("Dazu noch")
            self.warte(1.5)
            // Die Karte ist höher als der Platz über der Tastatur: ihren Kopf mit «…» ins Bild ziehen
            for _ in 0..<4 where self.treffbar(self.label("label BEGINSWITH %@", "Mehr zu «Termin eintragen"), abY: 125) == nil {
                self.ruZug(x: self.app.windows.firstMatch.frame.width - 12, y: 180, dx: 0, dy: 120, tempo: 400)
            }
            if !self.app.keyboards.firstMatch.exists { teile.append("beim Rollen ging die Tastatur zu") }
            self.bild("38-chat")
            guard let mehr = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "Mehr zu «Termin eintragen"), abY: 90) else { throw Abbruch(grund: "«…» der Karte ist bei offener Tastatur nicht zu sehen") }
            mehr.tap()
            fehler += self.snMenue("Freigabe-Karte", &teile)
            self.bild("38-chat-menue")
            let breite: CGFloat = self.app.windows.firstMatch.frame.width
            if let f = self.snMenueZuUndWeiter("Freigabe-Karte", CGVector(dx: breite / 2, dy: 120), " das") { fehler.append(f) }
            self.warte(1)
            self.bild("38-chat-weiter")
            try self.ruUrteil(fehler, teile)
        }
    }

    /// c: im Wunschfeld des Freigabe-Blatts tippen und «…» oben rechts (zwei Freigaben nachgestellt, Schreiben gesperrt)
    private func snMenueFreigabe() throws {
        try snStart("menue", ["-RundgangGross"], ziel: "/heute") {
            var fehler: [String] = [], teile: [String] = ["Freigaben nachgestellt, nichts freigegeben"]
            try self.blattFreigabe()
            guard self.rrText("label CONTAINS %@", "Gerne bestätige ich").waitForExistence(timeout: 25) else { throw Abbruch(grund: "das Blatt der nachgestellten Freigabe öffnet nicht") }
            self.warte(1)
            guard let wunsch = self.textEingaben().last(where: { $0.frame.width > 100 }) else { self.bild("39-freigabe"); throw Abbruch(grund: "das Wunschfeld fehlt") }
            try self.tippe(wunsch, "Wunschfeld")
            try self.warteAufTastatur("Wunschfeld")
            self.app.typeText("Bitte kürzer")
            self.warte(1.5)
            self.bild("39-freigabe")
            try self.snKnopf("Mehr dazu").tap()
            fehler += self.snMenue("Freigabe-Blatt", &teile)
            self.bild("39-freigabe-menue")
            if let f = self.snMenueZuUndWeiter("Freigabe-Blatt", self.snNebenListe(), " bitte") { fehler.append(f) }
            self.warte(1)
            self.bild("39-freigabe-weiter")
            try self.ruUrteil(fehler, teile)
        }
    }

    /// d: im Titel eines To-dos tippen und «…» (Änderungen am To-do nimmt die Sonde an, der Server sieht sie nicht)
    private func snMenueTodo() throws {
        try snStart("menue", ziel: "/aufgaben") {
            var fehler: [String] = [], teile: [String] = ["Änderung am To-do bleibt auf dem Gerät"]
            guard self.warteBis(25, { !self.snText("ti").isEmpty }) else { throw Hinweis(grund: "das Testkonto hat kein offenes To-do, nicht prüfbar") }
            // Ohne rrGehe: dessen Aufräumen tippt «Schliessen» und schloss das Blatt gleich wieder
            try self.oeffne("/aufgaben?todo=\(self.snText("ti"))")
            guard let mehr = self.warteAufTreffer(15, self.label("label == %@", "Mehr zu diesem To-do")) else { self.bild("39-todo"); throw Abbruch(grund: "das To-do öffnet nicht oder «…» fehlt") }
            let titel = self.feld("Titel")
            try self.tippe(titel, "Titel des To-dos")
            try self.warteAufTastatur("Titel des To-dos")
            self.app.typeText(" neu")
            self.warte(1.5)
            self.bild("39-todo")
            guard mehr.exists, mehr.isHittable else { throw Abbruch(grund: "«…» ist bei offener Tastatur nicht tippbar") }
            mehr.tap()
            fehler += self.snMenue("To-do", &teile)
            self.bild("39-todo-menue")
            if let f = self.snMenueZuUndWeiter("To-do", self.snNebenListe(), "er", nach: " neu") { fehler.append(f) }
            self.warte(1)
            self.bild("39-todo-weiter")
            // Tipp mitten in den Titel, in dem sie schreibt: nur die Liste geht zu, die Schreibmarke bleibt hinter dem Getippten
            if fehler.isEmpty, mehr.exists, mehr.isHittable {
                mehr.tap()
                guard self.warteBis(6, { self.snLage("me") != nil }), let m = self.snLage("me") else { throw Abbruch(grund: "«…» öffnet die Liste kein zweites Mal") }
                self.warte(0.6)
                let r: CGRect = titel.frame
                let verboten: CGRect = CGRect(x: m[2] - 12, y: m[0] - 12, width: m[3] - m[2] + 24, height: m[1] - m[0] + 24)
                let stellen: [CGPoint] = [0.4, 0.3, 0.2, 0.1].flatMap { (a: CGFloat) -> [CGPoint] in [CGPoint(x: r.minX + r.width * a, y: r.minY + 16), CGPoint(x: r.minX + r.width * a, y: r.midY)] }
                if let p = stellen.first(where: { !verboten.contains($0) }) {
                    self.bild("39-todo-titel-vorher")
                    self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: p.x, dy: p.y)).tap()
                    if !self.warteBis(6, { self.snLage("me") == nil }) { fehler.append("To-do: ein Tipp in den Titel schliesst die Liste nicht") }
                    self.warte(0.8)
                    if self.app.keyboards.firstMatch.exists {
                        self.app.typeText("es")
                        let hinten: Bool = self.warteBis(6) { self.snText("fw").contains(" neueres") }
                        teile.append("Tipp in den Titel bei \(Int(p.x)), \(Int(p.y)), danach steht «\(self.snText("fw"))»")
                        if !hinten { fehler.append("To-do: nach dem Tipp in den Titel landet das Weitergetippte nicht am Ende («\(self.snText("fw"))»)") }
                    } else { fehler.append("To-do: nach dem Tipp in den Titel ist die Tastatur zu") }
                    self.warte(0.8)
                    self.bild("39-todo-titel-nachher")
                } else { fehler.append("To-do: die Liste deckt den ganzen Titel, Tipp in den Titel nicht möglich") }
            }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Freie Stelle links neben oder unter der offenen Liste, über der Tastatur
    private func snNebenListe() -> CGVector {
        let m: [Int] = snLage("me") ?? [100, 200, 100, 300]
        if m[2] > 60 { return CGVector(dx: CGFloat(m[2]) / 2, dy: CGFloat(m[0] + m[1]) / 2) }
        return CGVector(dx: app.windows.firstMatch.frame.width / 2, dy: CGFloat(m[1] + max(12, (snTastatur() - m[1]) / 2)))
    }
}

// MARK: - Seite «Automatisch» (Auftrag 29.12.2026, Zweig handy-automatisch-seite)

/// Wege 24 bis 29, nur auf Wunsch. Aufträge, Läufe und alle Antworten sind erfunden (Sonde, -RundgangAuto): kein Auftrag läuft, kein
/// Modell startet, am Konto ändert sich nichts.
extension RundgangUITests {

    private func au() -> [String: Any] { sonde()["au"] as? [String: Any] ?? [:] }
    private func auZahl(_ k: String) -> Int { (au()[k] as? NSNumber)?.intValue ?? -1 }
    private func auText(_ k: String) -> String { au()[k] as? String ?? "" }
    private func auLage(_ k: String) -> [Int]? {
        guard let l = au()[k] as? [NSNumber], l.count == 4 else { return nil }
        return l.map { $0.intValue }
    }

    private func auSeite() throws {
        try rrGehe("/auftraege")
        guard warteBis(30, { self.auZahl("zn") > 5 }) else { throw Abbruch(grund: "die nachgestellten Aufträge fehlen (\(auZahl("zn")) Zeilen, Pfad \(pfad()))") }
        warte(1.5)
    }

    private func auStart(_ block: () throws -> Void) throws {
        try mitArgumenten(["-RundgangAuto"]) {
            try self.neuStarten()
            try self.auSeite()
            try block()
        }
    }

    private func auUrteil(_ fehler: [String], _ teile: [String]) throws {
        let gesperrt: Int = auZahl("ge")
        try ruUrteil(fehler, gesperrt > 0 ? teile + ["\(gesperrt) unerwartete Anfragen gesperrt"] : teile)
    }

    /// Zeile der Liste mit diesem Titel, ins Bild gerollt und nicht unter Kopf oder Leiste
    private func auZeile(_ titel: String) throws -> XCUIElement {
        let hoehe: CGFloat = app.windows.firstMatch.frame.height
        for _ in 0..<7 {
            let knoepfe: [XCUIElement] = app.buttons.matching(label("label CONTAINS %@", titel)).allElementsBoundByIndex
            if let z = knoepfe.first(where: { $0.exists && $0.isHittable && !$0.label.hasPrefix("Mehr zu") && $0.frame.width > 150 && $0.frame.minY > 130 && $0.frame.maxY < hoehe - 110 }) { return z }
            ruZug(x: 200, y: hoehe * 0.65, dx: 0, dy: -hoehe * 0.25, tempo: 400, halten: 0.3)
        }
        throw Abbruch(grund: "Zeile «\(titel)» ist nicht bedienbar")
    }

    /// Punkt 1: Karte oben, drei Abschnitte, Rollen unter dem Kopf
    private func auWegSeite() throws {
        try auStart {
            let film: Bool = self.rrFilmAn("24-auto-seite")
            defer { self.rrFilmAus("24-auto-seite") }
            var fehler: [String] = [], teile: [String] = []
            self.bild("24-seite")
            let buehne: String = self.auText("bt")
            teile.append("Karte oben «\(buehne.prefix(60))»")
            if self.auLage("bu") == nil { fehler.append("die Karte oben fehlt") }
            teile.append("\(self.auZahl("ab")) von 3 Abschnitten, \(self.auZahl("zn")) Zeilen")
            if self.auZahl("ab") != 3 { fehler.append("nicht alle drei Abschnitte stehen da") }
            if self.auZahl("ue") > 0 { teile.append("\(self.auZahl("ue")) Teile ragen seitlich hinaus") }
            let hoehe: CGFloat = self.app.windows.firstMatch.frame.height
            for mal in 1...4 {
                self.ruZug(x: 200, y: hoehe * 0.7, dx: 0, dy: mal == 4 ? -hoehe * 0.5 : -110, tempo: 300, halten: 0.3)
                self.bild("24-gerollt-\(mal)")
            }
            do { teile.append(try self.rrKopfPruefen("beim Rollen")) } catch let a as Abbruch { fehler.append(a.grund) }
            if !film { teile.append("Film lief nicht an") }
            try self.auUrteil(fehler, teile)
        }
    }

    /// Punkt 2: Wischen nach links und rechts, Tipp auf eine andere Zeile, «Jetzt testen» im Halte-Menü
    private func auWegWischen() throws {
        try auStart {
            let film: Bool = self.rrFilmAn("25-auto-wischen")
            defer { self.rrFilmAus("25-auto-wischen") }
            var fehler: [String] = [], teile: [String] = []
            let breite: CGFloat = self.app.windows.firstMatch.frame.width
            let zeilen: Int = self.auZahl("zn")

            var f: CGRect = try self.auZeile("Tagesstart").frame
            self.ruZug(x: breite - 60, y: f.midY, dx: -100, tempo: 250)
            self.bild("25-links")
            teile.append("nach links: «\(self.auText("of"))»")
            if !self.auText("of").contains("loeschen") { fehler.append("nach dem Zug nach links steht «Löschen» nicht offen") }
            let andere: CGRect = try self.auZeile("Wochenplan").frame
            self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: andere.minX + 90, dy: andere.midY)).tap()
            self.warte(1.5)
            self.bild("25-tipp-andere")
            if !self.auText("of").isEmpty { fehler.append("ein Tipp auf eine andere Zeile schliesst die offene nicht") }
            if self.auZahl("bl") == 1 {
                fehler.append("ein Tipp auf eine andere Zeile öffnet zugleich deren Blatt")
                try self.auSeite()
            }

            f = try self.auZeile("Tagesstart").frame
            self.ruZug(x: 120, y: f.midY, dx: 110, tempo: 250)
            self.bild("25-rechts-pausieren")
            teile.append("nach rechts, aktiv: «\(self.auText("of"))»")
            if self.auText("of").contains("pausieren"), let l = self.auLage("ot") {
                self.auTippe(l)
                if !self.warteBis(8, { self.auZahl("pa") == 1 }) { fehler.append("«Pausieren» wirkt nicht") }
            } else { fehler.append("nach dem Zug nach rechts steht «Pausieren» nicht offen") }
            self.warte(1.5)
            self.bild("25-pausiert")

            f = try self.auZeile("Spesen sortieren").frame
            self.ruZug(x: 120, y: f.midY, dx: 110, tempo: 250)
            self.bild("25-rechts-fortsetzen")
            teile.append("nach rechts, pausiert: «\(self.auText("of"))»")
            if self.auText("of").contains("fortsetzen"), let l = self.auLage("ot") {
                self.auTippe(l)
                if !self.warteBis(8, { self.auZahl("fo") == 1 }) { fehler.append("«Fortsetzen» wirkt nicht") }
            } else { fehler.append("nach dem Zug nach rechts steht «Fortsetzen» nicht offen") }
            self.warte(1.5)

            try self.auSeite()
            f = try self.auZeile("Offerten nachfassen").frame
            self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.minX + 90, dy: f.midY)).press(forDuration: 0.9)
            self.warte(1.2)
            self.bild("25-halten")
            if let testen = self.treffbar(self.label("label == %@", "Jetzt testen")) {
                testen.tap()
                if !self.warteBis(8, { self.auZahl("te") == 1 }) { fehler.append("«Jetzt testen» im Halte-Menü wirkt nicht") }
                self.warte(1)
                self.bild("25-testet")
            } else { fehler.append("im Halte-Menü fehlt «Jetzt testen»") }

            // Löschen: zuerst mit «Rückgängig», dann ein weiter Zug bis zum Ende der Bedenkzeit
            f = try self.auZeile("Lagerbestand").frame
            self.ruZug(x: breite - 60, y: f.midY, dx: -100, tempo: 250)
            if self.auText("of").contains("loeschen"), let l = self.auLage("ot") { self.auTippe(l) }
            if let zurueck = self.warteAufTreffer(4, self.label("label == %@", "Rückgängig")) {
                self.bild("25-geloescht")
                zurueck.tap()
                self.warte(1.5)
                if !self.rrText("label CONTAINS %@", "Lagerbestand").exists { fehler.append("«Rückgängig» bringt den Auftrag nicht zurück") }
            } else { self.bild("25-geloescht"); fehler.append("nach «Löschen» fehlt «Rückgängig»") }
            if self.auZahl("lo") > 0 { fehler.append("trotz «Rückgängig» ging das Löschen an den Server") }
            f = try self.auZeile("Lagerbestand").frame
            self.ruZug(x: breite - 60, y: f.midY, dx: -(breite * 0.75), tempo: 600)
            self.bild("25-weit")
            if !self.warteBis(20, { self.auZahl("lo") == 1 }) { fehler.append("ein weiter Zug nach links löscht nicht") }
            teile.append("\(zeilen) Zeilen am Anfang, \(self.auZahl("zn")) am Ende")
            if !film { teile.append("Film lief nicht an") }
            try self.auUrteil(fehler, teile)
        }
    }

    private func auTippe(_ l: [Int]) {
        let punkt = CGVector(dx: CGFloat(l[2] + l[3]) / 2, dy: CGFloat(l[0] + l[1]) / 2)
        app.coordinate(withNormalizedOffset: .zero).withOffset(punkt).tap()
    }

    /// Punkt 3: Blatt eines Auftrags mit Schalter, Bericht und «Jetzt testen»
    private func auWegBlatt() throws {
        try auStart {
            var fehler: [String] = [], teile: [String] = []
            try self.auZeile("Wochenplan").tap()
            guard self.warteBis(10, { self.auZahl("bl") == 1 }) else { throw Abbruch(grund: "das Blatt des Auftrags öffnet nicht") }
            self.warte(2)
            self.bild("26-blatt")
            teile.append("Schalter \(self.auText("sa")), \(self.auZahl("lae")) Läufe im Verlauf")
            let schalter = self.label("label ENDSWITH %@", "läuft von selbst")
            if let s = self.warteAufTreffer(5, schalter) {
                s.tap()
                if !self.warteBis(8, { self.auText("sa") == "false" && self.auZahl("pa") == 1 }) { fehler.append("der Schalter pausiert nicht") }
                self.warte(1)
                self.bild("26-aus")
                self.treffbar(schalter)?.tap()
                if !self.warteBis(8, { self.auText("sa") == "true" && self.auZahl("fo") == 1 }) { fehler.append("der Schalter setzt nicht fort") }
                self.warte(1)
            } else { fehler.append("der Schalter fehlt") }
            if let testen = self.warteAufTreffer(8, self.label("label == %@", "Jetzt testen")) {
                testen.tap()
                self.warte(2)
                self.bild("26-testet")
                if self.auZahl("te") != 1 { fehler.append("«Jetzt testen» wirkt nicht") }
                let da: Bool = self.rrText("label CONTAINS %@", "zusammen CHF 3050").waitForExistence(timeout: 30)
                self.warte(1)
                if !da { fehler.append("der Bericht des Probelaufs erscheint nicht") }
            } else { fehler.append("«Jetzt testen» fehlt im Blatt") }
            self.bild("26-bericht")
            let hoehe: CGFloat = self.app.windows.firstMatch.frame.height
            self.ruZug(x: 200, y: hoehe * 0.75, dx: 0, dy: -hoehe * 0.4, tempo: 500)
            self.bild("26-verlauf")
            try self.auUrteil(fehler, teile)
        }
    }

    /// Lage des Pfeils und der Streifen über der Tastatur. Schwarze Punkte sagen nur im hellen Thema etwas
    private func auTastaturPruefen(_ wo: String, _ teile: inout [String]) -> String? {
        let oben: Int = snTastatur()
        guard let pfeil = auLage("sp") else { return "\(wo): der Pfeil «Weiter» fehlt" }
        let breite: CGFloat = app.windows.firstMatch.frame.width
        let streifen: [Int] = rrHelligkeit(rrAufrecht(XCUIScreen.main.screenshot().image), CGRect(x: 0, y: CGFloat(oben - 24), width: breite, height: 24))
        let schwarz: Int = streifen.isEmpty ? -1 : streifen.filter { $0 < 12 }.count * 100 / streifen.count
        teile.append("\(wo): Pfeil bis \(pfeil[1]), Tastatur ab \(oben), \(schwarz) % schwarz im Streifen darüber")
        if pfeil[1] > oben { return "\(wo): der Pfeil liegt hinter der Tastatur" }
        if schwarz > 20, thema == "hell" { return "\(wo): schwarzer Balken über der Tastatur" }
        return nil
    }

    /// Punkt 4: «Neuer Auftrag» mit Tastatur, Beispiele, Bestätigung, «Ändern», «Einrichten» (Antworten nachgestellt)
    private func auWegNeu() throws {
        try auStart {
            let film: Bool = self.rrFilmAn("27-auto-neu")
            defer { self.rrFilmAus("27-auto-neu") }
            var fehler: [String] = [], teile: [String] = []
            try self.tippe(self.element("Neuer Auftrag", in: self.app), "Knopf «Neuer Auftrag»", sekunden: 12)
            guard self.warteBis(10, { self.auText("sc") == "satz" }) else { throw Abbruch(grund: "das Blatt «Neuer Auftrag» öffnet nicht") }
            if !self.app.keyboards.firstMatch.waitForExistence(timeout: 6) {
                teile.append("die Tastatur kommt nicht von selbst")
                try self.tippe(self.feld("Was soll regelmässig erledigt werden?"), "Feld des Auftrags")
                try self.warteAufTastatur("«Neuer Auftrag»")
            }
            self.warte(1.5)
            self.bild("27-leer")
            if let f = self.auTastaturPruefen("leer", &teile) { fehler.append(f) }
            if !self.rrText("label == %@", "Oder eines davon").exists { fehler.append("die Beispiele fehlen") }
            self.app.typeText("Sag mir jeden Donnerstag um 7 Uhr, welche Rechnungen offen sind und wer schon gemahnt wurde")
            self.warte(1.5)
            self.bild("27-text")
            if let f = self.auTastaturPruefen("mit Text", &teile) { fehler.append(f) }
            let laenge: Int = self.auZahl("wt")
            guard let l = self.auLage("sp") else { throw Abbruch(grund: "der Pfeil «Weiter» fehlt") }
            self.auTippe(l)
            self.warte(0.8)
            self.bild("27-liest")
            guard self.warteBis(12, { self.auText("sc") == "karte" }) else { throw Abbruch(grund: "die Bestätigung erscheint nicht (Schritt \(self.auText("sc")))") }
            self.warte(1.5)
            self.bild("27-karte")
            try self.tippe(self.element("Ändern", in: self.app), "«Ändern»")
            if !self.warteBis(8, { self.auText("sc") == "satz" }) { fehler.append("«Ändern» führt nicht zurück zum Satz") }
            self.warte(1.5)
            self.bild("27-aendern")
            if self.auZahl("wt") != laenge { fehler.append("nach «Ändern» fehlt Text (\(self.auZahl("wt")) statt \(laenge) Zeichen)") }
            if let p = self.auLage("sp") { self.auTippe(p) }
            guard self.warteBis(12, { self.auText("sc") == "karte" }) else { throw Abbruch(grund: "die zweite Bestätigung erscheint nicht") }
            self.warte(1)
            try self.tippe(self.element("Einrichten", in: self.app), "«Einrichten»")
            if !self.warteBis(12, { self.auZahl("ei") == 1 && self.auZahl("bl") == 0 }) { fehler.append("nach «Einrichten» geht das Blatt nicht zu") }
            self.warte(2)
            self.bild("27-eingerichtet")
            teile.append("danach oben «\(self.auText("bt").prefix(50))»")

            // Ein Beispiel antippen: sein Satz steht im Feld
            try self.tippe(self.element("Neuer Auftrag", in: self.app), "Knopf «Neuer Auftrag»", sekunden: 12)
            guard self.warteBis(10, { self.auText("sc") == "satz" }) else { throw Abbruch(grund: "das Blatt öffnet kein zweites Mal") }
            self.warte(2)
            let kopf = self.rrText("label == %@", "Oder eines davon")
            if kopf.exists {
                self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: kopf.frame.minX + 90, dy: kopf.frame.maxY + 34)).tap()
                self.warte(1.5)
                self.bild("27-beispiel")
                if self.auZahl("wt") < 5 { fehler.append("ein Tipp auf ein Beispiel füllt das Feld nicht") }
            }
            if !film { teile.append("Film lief nicht an") }
            try self.auUrteil(fehler, teile)
        }
    }

    /// Punkt 5: grösste Schrift, Karte oben und eine Zeile der Liste. Danach die Zeile im Bild
    private func auWegGross() throws {
        try grPaar("28-auto-karte", ["-RundgangAuto"]) { try self.auSeite() }
    }
    private func auWegGrossZeile() throws {
        try grPaar("28-auto-zeile", ["-RundgangAuto"]) {
            try self.auSeite()
            _ = try self.auZeile("Offerten nachfassen")
        }
    }

    /// Punkt 6: drei Blätter ausserhalb von «Automatisch», nur geöffnet
    private func auWegBlaetter() throws {
        var fehler: [String] = [], teile: [String] = []
        let sicher = { (name: String, block: () throws -> Void) -> Void in
            do { try block(); teile.append("\(name) offen") } catch let a as Abbruch { fehler.append("\(name): \(a.grund)") } catch { teile.append("\(name) offen") }
            self.warte(1.5)
            self.bild("29-\(name)")
        }
        try neuStarten()
        do {
            sicher("modell") { try self.rrModell() }
            sicher("mail-blatt") { try self.rrGehe("/mail"); try self.pfAuf("Posteingang") }
            sicher("todo-blatt") {
                try self.rrGehe("/aufgaben")
                try self.tippe(self.element("Neues To-do", in: self.app), "Knopf Neues To-do", sekunden: 12)
                guard self.rrImBild(20, NSPredicate(format: "label == %@ OR label == %@", "An einen Bot geben", "Hinzufügen")) != nil else { throw Abbruch(grund: "der Inhalt steht nach 20 s nicht im Bild") }
            }
        }
        try ruUrteil(fehler, teile)
    }
}

// MARK: - Kalender am Handy (Auftrag 29.12.2026, Zweig handy-kalender-ganz)

/// Wege k1 bis k7, nur auf Wunsch. Termine, Personen und alle Antworten sind erfunden (Sonde, -RundgangTermine): Einladen, Sichern und
/// Verschieben beantwortet die Seite selbst, nichts geht hinaus. «Vorbereiten» öffnet nur den Chat, gesendet wird nichts.
extension RundgangUITests {

    private func km() -> [String: Any] { sonde()["km"] as? [String: Any] ?? [:] }
    private func kmZahl(_ k: String) -> Int { (km()[k] as? NSNumber)?.intValue ?? -1 }
    private func kmText(_ k: String) -> String { km()[k] as? String ?? "" }
    private func kmLage(_ k: String) -> [Int]? {
        guard let l = km()[k] as? [NSNumber], l.count == 4 else { return nil }
        return l.map { $0.intValue }
    }
    private func kmTippe(_ l: [Int]) {
        let punkt = CGVector(dx: CGFloat(l[2] + l[3]) / 2, dy: CGFloat(l[0] + l[1]) / 2)
        app.coordinate(withNormalizedOffset: .zero).withOffset(punkt).tap()
    }
    private func kmPunkt(_ x: CGFloat, _ y: CGFloat) { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)).tap() }
    private var kmHoehe: CGFloat { app.windows.firstMatch.frame.height }
    private var kmBreite: CGFloat { app.windows.firstMatch.frame.width }

    private func kmSeite() throws {
        try rrGehe("/calendar")
        // Die Seite merkt sich «Tag» auf dem Gerät, auch über einen Neustart: jeder Weg beginnt in der Woche
        if warteBis(12, { self.kmZahl("ax") == 1 || self.kmZahl("zn") > 3 }), kmZahl("ax") == 1 { try kmAnsicht("Woche") }
        guard warteBis(30, { self.kmZahl("zn") > 3 }) else { throw Abbruch(grund: "die nachgestellten Termine fehlen (\(kmZahl("zn")) Zeilen, Pfad \(pfad()))") }
        warteAufZeichnen("kalender")
        warte(1.5)
    }
    private func kmStart(_ film: String? = nil, _ dazu: [String] = [], _ block: () throws -> Void) throws {
        try mitArgumenten(["-RundgangTermine"] + dazu) {
            try self.neuStarten()
            try self.kmSeite()
            if let film { _ = self.rrFilmAn(film) }
            defer { if let film { self.rrFilmAus(film) } }
            try block()
        }
    }
    private func kmUrteil(_ fehler: [String], _ teile: [String]) throws {
        let gesperrt: Int = kmZahl("ge")
        try ruUrteil(fehler, gesperrt > 0 ? teile + ["\(gesperrt) unerwartete Anfragen gesperrt"] : teile)
    }

    /// Im Streifen den Tag in `tage` Tagen antippen; steht er in der nächsten Woche, zuerst blättern
    private func kmTag(_ tage: Int) throws {
        let f = DateFormatter()
        f.locale = Locale(identifier: "de_CH")
        f.timeZone = TimeZone.current
        f.dateFormat = "EEEE, d. MMMM"
        let name: String = tage == 0 ? "Heute" : tage == 1 ? "Morgen" : f.string(from: Date().addingTimeInterval(Double(tage) * 86400))
        let streifen: [Int] = kmLage("ls") ?? [110, 200, 0, 390]
        // Orte aus der Seite: gedrückte Tasten (aria-pressed) meldet WebKit nicht als «button»
        let suche = { () -> [Int]? in
            for t in (self.km()["td"] as? [[Any]]) ?? [] where t.count == 5 {
                guard let w = t[0] as? String, w == name || w.hasPrefix(name + ",") || w.hasPrefix(name + " ") else { continue }
                return t[1...].compactMap { ($0 as? NSNumber)?.intValue }
            }
            return nil
        }
        var ort: [Int]? = suche()
        if ort == nil {
            ruZug(x: kmBreite - 60, y: CGFloat(streifen[0] + streifen[1]) / 2, dx: -(kmBreite * 0.6), tempo: 700, halten: 0)
            _ = warteBis(3) { suche() != nil }
            ort = suche()
        }
        guard let ort, ort.count == 4 else { throw Abbruch(grund: "«\(name)» fehlt im Wochenstreifen") }
        kmTippe(ort)
        warte(1.5)
    }

    private func kmAnsicht(_ name: String) throws {
        try tippe(element("Ansicht und Kalender", in: app), "Knopf «Ansicht und Kalender»", sekunden: 10)
        warte(1)
        guard let eintrag = warteAufTreffer(6, label("label == %@", name)) else { throw Abbruch(grund: "«\(name)» fehlt im Menü der Ansicht") }
        eintrag.tap()
        guard warteBis(8, { self.kmZahl("ax") == (name == "Tag" ? 1 : 0) }) else { throw Abbruch(grund: "die Ansicht «\(name)» kommt nicht") }
        warte(1.5)
    }

    /// Termin der Liste oder Achse mit diesem Titel, bedienbar unter dem Streifen und über der Leiste
    /// Termine der Seite mit Ort. Aus der Seite, weil WebKit eine Taste mit aria-haspopup nicht als «button» meldet
    private func kmTermine() -> [(name: String, ort: [Int])] {
        ((km()["tm"] as? [[Any]]) ?? []).compactMap { (z: [Any]) -> (name: String, ort: [Int])? in
            guard z.count == 5, let n = z[0] as? String else { return nil }
            let l: [Int] = z[1...].compactMap { ($0 as? NSNumber)?.intValue }
            // Getippt wird links im Termin: in der Mitte unten liegt die Pille «Heute»
            return l.count == 4 ? (name: n, ort: [l[0], l[1], l[2], min(l[3], l[2] + 130)]) : nil
        }
    }
    private func kmTermin(_ titel: String) throws -> [Int] {
        let oben: Int = (kmLage("ls") ?? [0, 200, 0, 0])[1], unten: Int = Int(kmHoehe) - 120
        for _ in 0..<9 {
            let alle: [[Int]] = kmTermine().filter { $0.name.hasPrefix(titel) }.map { $0.ort }
            if let z = alle.first(where: { $0[0] > oben && $0[1] < unten }) { return z }
            let naechster: [Int]? = alle.min { (a: [Int], b: [Int]) -> Bool in abs(a[0] - oben) < abs(b[0] - oben) }
            let ziel: Int = naechster?[0] ?? (oben + 300)
            let weg: CGFloat = CGFloat(ziel - oben - 60)
            let zug: CGFloat = max(-kmHoehe * 0.3, min(kmHoehe * 0.3, weg))
            ruZug(x: 200, y: kmHoehe * (zug > 0 ? 0.7 : 0.4), dx: 0, dy: -zug, tempo: 400, halten: 0.3)
            warte(0.6)
        }
        throw Abbruch(grund: "Termin «\(titel)» kommt nicht frei zwischen Streifen und Leiste zu stehen")
    }

    /// Der gewählte Termin steht zwischen Streifen und Blatt
    private func kmFrei(_ wo: String, _ teile: inout [String]) -> String? {
        guard warteBis(8, { self.kmZahl("at") == 1 }) else { return "\(wo): das Blatt öffnet nicht" }
        warte(1.5)
        guard let t = kmLage("gw"), let s = kmLage("ls"), let b = kmLage("fl") else { return "\(wo): der gewählte Termin ist nicht markiert" }
        teile.append("\(wo): Termin \(t[0]) bis \(t[1]), Streifen bis \(s[1]), Blatt ab \(b[0])")
        return t[0] >= s[1] && t[1] <= b[0] ? nil : "\(wo): der Termin steht nicht frei"
    }
    private func kmBlattZu() {
        treffbar(NSPredicate(format: "label IN %@", Name.schliessen as NSArray))?.tap()
        _ = warteBis(6) { self.kmZahl("bl") == 0 }
        warte(1)
    }

    /// 1: Seite, Rollen unter dem Kopf, Monat auf und zu, Stundenachse
    private func kmWegSeite() throws {
        try kmStart("k1-kalender-seite") {
            var fehler: [String] = [], teile: [String] = ["Titel «\(self.kmText("ti"))»", "\(self.kmZahl("zn")) Zeilen"]
            self.bild("k1-seite")
            if self.kmText("ti").isEmpty { fehler.append("der Monatstitel fehlt") }
            teile.append("top des Streifens nach dem Start: \(self.kmText("tv"))")
            // 5 und 6: weiter, bis «Morgen» ganz unter dem Streifen liegt
            for mal in 1...6 {
                self.ruZug(x: 200, y: self.kmHoehe * 0.7, dx: 0, dy: mal == 4 ? -self.kmHoehe * 0.45 : (mal > 4 ? -160 : -60), tempo: 300, halten: 0.3)
                self.bild("k1-gerollt-\(mal)")
                teile.append("gerollt \(mal): Streifen \(self.kmZahl("sh") == 1 ? "deckt" : "deckt nicht"), gewählt \(self.kmText("gt")), «Heute» \(self.kmZahl("hb") == 1 ? "da" : "fehlt")")
            }
            teile.append("top des Streifens nach dem Rollen: \(self.kmText("tv"))")
            do { teile.append(try self.rrKopfPruefen("beim Rollen")) } catch let a as Abbruch { fehler.append(a.grund) }
            try self.kmSeite()
            if let griff = self.warteAufTreffer(6, self.label("label ENDSWITH[c] %@", "ganzen Monat zeigen")) {
                griff.tap()
                if !self.warteBis(6, { self.kmZahl("mo") == 1 }) { fehler.append("der Monat geht nicht auf") }
                self.warte(1)
                self.bild("k1-monat")
                self.warteAufTreffer(6, self.label("label ENDSWITH[c] %@", "nur die Woche zeigen"))?.tap()
                if !self.warteBis(6, { self.kmZahl("mo") == 0 }) { fehler.append("der Monat geht nicht zu") }
                self.warte(1)
                self.bild("k1-monat-zu")
            } else { fehler.append("«Ganzen Monat zeigen» fehlt") }
            try self.kmAnsicht("Tag")
            self.bild("k1-achse-heute")
            self.ruZug(x: 200, y: self.kmHoehe * 0.65, dx: 0, dy: -150, tempo: 400, halten: 0.3)
            self.bild("k1-achse-gerollt")
            self.ruZug(x: self.kmBreite - 60, y: self.kmHoehe * 0.55, dx: -(self.kmBreite * 0.6), tempo: 700, halten: 0)
            self.warte(1)
            self.bild("k1-achse-morgen")
            if self.kmLage("pb") == nil { fehler.append("ein Wisch auf der Achse blättert nicht zu morgen") }
            try? self.kmAnsicht("Woche")
            if self.kmZahl("ue") > 0 { teile.append("\(self.kmZahl("ue")) Teile ragen seitlich hinaus") }
            try self.kmUrteil(fehler, teile)
        }
    }

    /// 2: Termin antippen, auch weit unten und am Abend; Blatt halb und ganz, Menü, «Bearbeiten», «Vorbereiten»
    private func kmWegTermin() throws {
        try kmStart("k2-termin", ["-RundgangTast"]) {
            var fehler: [String] = [], teile: [String] = []
            let streifen: Int = (self.kmLage("ls") ?? [0, 200, 0, 0])[1]
            let sichtbar: [[Int]] = self.kmTermine().map { $0.ort }.filter { $0[0] > streifen && $0[1] < Int(self.kmHoehe) - 90 }
            guard let unten = sichtbar.max(by: { $0[1] < $1[1] }) else { throw Abbruch(grund: "kein Termin bedienbar") }
            self.bild("k2-vorher")
            teile.append("getippt bei \((unten[0] + unten[1]) / 2)")
            self.kmTippe(unten)
            if let f = self.kmFrei("weit unten", &teile) { fehler.append(f) }
            self.bild("k2-unten")
            self.kmBlattZu()
            try self.kmTag(1)
            self.kmTippe(try self.kmTermin("Besichtigung Dachstock"))
            if let f = self.kmFrei("Besichtigung", &teile) { fehler.append(f) }
            self.bild("k2-halb")
            if let b = self.kmLage("fl") {
                self.ruZug(x: self.kmBreite / 2, y: CGFloat(b[0] + 14), dx: 0, dy: -(self.kmHoehe * 0.4), tempo: 700, halten: 0)
                self.warte(1)
                let danach: Int = (self.kmLage("fl") ?? b)[0]
                teile.append("Blatt oben halb \(b[0]), ganz \(danach)")
                if danach > 120 { fehler.append("das Blatt geht nicht ganz auf") }
            }
            self.bild("k2-ganz")
            if let mehr = self.warteAufTreffer(5, self.label("label == %@", "Mehr zu diesem Termin")) {
                mehr.tap()
                self.warte(1)
                self.bild("k2-menue")
                if self.treffbar(self.label("label BEGINSWITH %@", "Termin löschen")) == nil { fehler.append("im Menü fehlt «Termin löschen»") }
                self.kmPunkt(40, self.kmHoehe * 0.6)
                self.warte(1)
            } else { fehler.append("«…» fehlt am Termin") }
            if self.kmZahl("lo") > 0 { fehler.append("der Termin wurde gelöscht") }
            try self.tippe(self.element("Bearbeiten", in: self.app), "«Bearbeiten»")
            if !self.warteBis(8, { self.kmZahl("fo") == 1 && self.kmText("tt").hasPrefix("Besichtigung") }) { fehler.append("«Bearbeiten» öffnet das Formular nicht mit dem Termin") }
            self.warte(1.5)
            self.bild("k2-bearbeiten")
            if let f = self.kmTitelGanz(&teile) { fehler.append(f) }

            // Am Abend auf der Achse
            try self.kmSeite()
            try self.kmTag(1)
            try self.kmAnsicht("Tag")
            for _ in 0..<5 { self.ruZug(x: 200, y: self.kmHoehe * 0.75, dx: 0, dy: -self.kmHoehe * 0.4, tempo: 1200, halten: 0) }
            self.kmTippe(try self.kmTermin("Nachtschicht"))
            if let f = self.kmFrei("am Abend", &teile) { fehler.append(f) }
            self.bild("k2-abend")
            self.kmBlattZu()
            try self.kmAnsicht("Woche")
            try self.kmTag(1)
            self.kmTippe(try self.kmTermin("Besichtigung Dachstock"))
            if let vor = self.warteAufTreffer(8, self.label("label == %@", "Vorbereiten")) {
                vor.tap()
                let da: Bool = self.warteBis(12) { self.pfad().hasPrefix("/chat") || self.pfad().hasPrefix("/team") }
                self.warte(2)
                self.bild("k2-vorbereiten")
                teile.append("«Vorbereiten» führt auf \(self.pfad()), nichts gesendet")
                if !da { fehler.append("«Vorbereiten» öffnet den Chat nicht") } else { fehler += self.kmLeisteFrei(&teile) }
            } else { self.bild("k2-vorbereiten"); fehler.append("«Vorbereiten» fehlt am Termin") }
            try self.kmUrteil(fehler, teile)
        }
    }

    /// Chat nach «Vorbereiten», langer Entwurf mit Anhang und Tastatur: «Wartet auf dich» steht ganz unter dem Kopf und über dem Feld oder gar
    /// nicht (Fund 29.12.2026, behoben in Runde 1010). Zweites Mass ohne Tastatur: zeigt, ob überhaupt etwas wartet. Gesendet wird nichts
    private func kmLeisteFrei(_ teile: inout [String]) -> [String] {
        var fehler: [String] = [], wartet: Bool = false
        if !app.keyboards.firstMatch.waitForExistence(timeout: 5) {
            teile.append("Chat: die Tastatur kommt nicht von selbst")
            textEingaben().first { $0.isHittable }?.tap()
            _ = app.keyboards.firstMatch.waitForExistence(timeout: 6)
        }
        for tastatur in [true, false] {
            if !tastatur { rrTastaturZu() }
            warte(2.5)
            let steht: Bool = app.keyboards.firstMatch.exists
            let wo: String = "Chat \(steht ? "mit" : "ohne") Tastatur"
            bild(tastatur ? "k2-leiste-tastatur" : "k2-leiste-ohne")
            if tastatur && !steht { fehler.append("Leiste nicht geprüft: im Chat kommt keine Tastatur") }
            let kopf: Int = (ts()["ku"] as? NSNumber)?.intValue ?? -1, frei: Int = (ts()["lf"] as? NSNumber)?.intValue ?? 0
            if tsLage("ka") != nil { wartet = true }
            guard let l = tsLage("le"), l.count == 2 else { teile.append("\(wo): keine Leiste"); continue }
            wartet = true
            let feld: Int = tsLage("fe")?.first ?? Int(kmHoehe)
            teile.append("\(wo): Leiste \(l[0]) bis \(l[1]), Kopf bis \(kopf), Feld ab \(feld), \(frei) von 3 Punkten frei")
            if kopf < 0 { fehler.append("\(wo): der Kopf des Chats ist nicht messbar") }
            if l[0] < kopf || frei < 3 { fehler.append("\(wo): die Leiste «Wartet auf dich» ist verdeckt") }
            if l[1] > feld { fehler.append("\(wo): die Leiste liegt hinter dem Feld") }
        }
        if !wartet { fehler.append("Leiste nicht geprüft: im Chat wartet nichts") }
        return fehler
    }

    /// Ein langer Titel steht im Formular ganz da, auf mehreren Zeilen
    private func kmTitelGanz(_ teile: inout [String]) -> String? {
        guard let h = kmLage("th") else { return "das Titelfeld fehlt" }
        teile.append("langer Titel: Feld \(h[0]) hoch, Text \(h[1]) hoch")
        if h[1] > h[0] + 1 || h[3] > h[2] + 1 { return "der lange Titel ist im Formular abgeschnitten" }
        return h[0] < 60 ? "der lange Titel bricht im Formular nicht um" : nil
    }

    /// Vom linken Rand zurück bei offenem Formular mit Titel (Fix ca97fcf39): Frage, «Weiter bearbeiten» lässt alles stehen, noch einmal
    /// wischen, «Verwerfen» schliesst nur das Formular; danach steht `ziel` da
    private func kmWischFragt(_ wo: String, _ name: String, _ ziel: String, _ teile: inout [String]) -> [String] {
        var fehler: [String] = []
        let titel: String = kmText("tt")
        teile.append("\(wo): Tastatur \(app.keyboards.firstMatch.exists ? "offen" : "zu"), Titel «\(titel)»")
        if titel.isEmpty { fehler.append("\(wo): vor dem Wisch steht kein Titel da") }
        for mal in 1...2 {
            ruZurueck(y: kmHoehe * 0.4)
            _ = warteBis(4) { self.kmText("fr").contains("verwerfen?") || self.kmZahl("fo") != 1 }
            warte(1)
            bild(mal == 1 ? name : "\(name)-zwei")
            guard kmText("fr").contains("verwerfen?") else {
                return fehler + ["\(wo): \(mal). Wisch fragt nicht nach (Pfad \(pfad()), Formular \(kmZahl("fo") == 1 ? "noch offen" : "zu"))"]
            }
            if mal == 1 {
                warteAufTreffer(5, label("label == %@", "Weiter bearbeiten"))?.tap()
                if !warteBis(5, { !self.kmText("fr").contains("verwerfen?") }) { fehler.append("\(wo): «Weiter bearbeiten» schliesst die Frage nicht") }
                warte(1)
                if kmZahl("fo") != 1 || kmText("tt") != titel { fehler.append("\(wo): nach «Weiter bearbeiten» steht der Titel nicht mehr da") }
                if kmZahl("fo") != 1 { return fehler }
            } else {
                warteAufTreffer(5, label("label == %@", "Verwerfen"))?.tap()
                if !warteBis(6, { self.kmZahl("fo") == 0 }) { fehler.append("\(wo): «Verwerfen» schliesst nicht") }
            }
        }
        warte(2)
        bild("\(name)-danach")
        teile.append("\(wo): zweimal gefragt, danach \(pfad())")
        if pfad() != ziel { fehler.append("\(wo): nach «Verwerfen» steht \(pfad()) statt \(ziel)") }
        if kmZahl("cr") > 0 { fehler.append("\(wo): ohne «Sichern» ging ein Termin an den Server") }
        return fehler
    }

    /// «+» antippen und sagen, wessen Knopf es war: der von iOS liegt neben der WebView, der der Seite in ihr. Dann den Titel tippen
    private func kmFormularNeu(_ wo: String, _ titel: String, _ teile: inout [String]) throws {
        let plus: NSPredicate = label("label == %@", "Neuer Termin")
        guard warteAufTreffer(10, plus) != nil else { throw Abbruch(grund: "\(wo): Knopf «Neuer Termin» fehlt") }
        let inSeite: Int = web.descendants(matching: .any).matching(plus).allElementsBoundByIndex.filter { $0.exists && $0.isHittable }.count
        teile.append("\(wo): «+» ist der Knopf \(inSeite == 0 ? "von iOS" : "der Seite")")
        try tippe(element("Neuer Termin", in: app), "Knopf «Neuer Termin»", sekunden: 10)
        guard warteBis(10, { self.kmZahl("fo") == 1 }) else { throw Abbruch(grund: "\(wo): das Formular öffnet nicht") }
        guard app.keyboards.firstMatch.waitForExistence(timeout: 8) else { throw Abbruch(grund: "\(wo): die Tastatur kommt nicht") }
        app.typeText(titel)
        _ = warteBis(5) { self.kmText("tt") == titel }
        warte(0.8)
    }

    /// Titel fertig, dann ins Feld «Personen»
    private func kmPersonenFeld(_ wo: String) throws {
        if app.keyboards.firstMatch.exists, kmLage("oz") != nil { app.typeText("\n") }
        _ = warteBis(6) { !self.app.keyboards.firstMatch.exists }
        warte(0.8)
        guard let p = kmLage("pe") else { throw Abbruch(grund: "\(wo): Feld «Personen» fehlt") }
        kmTippe(p)
        guard app.keyboards.firstMatch.waitForExistence(timeout: 8) else { throw Abbruch(grund: "\(wo): im Feld «Personen» kommt keine Tastatur") }
        warte(1.5)
    }

    /// Vorschläge unter oder über dem Feld: wie viele ganz frei und über der Tastatur stehen, dazu das Feld selbst
    private func kmVorschlaege(_ wo: String, mindestens: Int, _ teile: inout [String]) -> [String] {
        let grenze: Int = snTastatur() - (app.keyboards.firstMatch.exists ? 44 : 0)
        let zeilen: [[Int]] = ((km()["vs"] as? [[NSNumber]]) ?? []).map { $0.map { $0.intValue } }.filter { $0.count == 3 }
        let ganz: Int = zeilen.filter { $0[2] == 1 && $0[1] <= grenze && $0[0] > 50 }.count
        var fehler: [String] = []
        teile.append("\(wo): \(zeilen.count) Vorschläge, \(ganz) ganz frei, Feld \(kmLage("pe")?[0] ?? -1) bis \(kmLage("pe")?[1] ?? -1), Tastatur ab \(grenze)")
        if ganz < min(mindestens, max(zeilen.count, 1)) { fehler.append("\(wo): nur \(ganz) von \(zeilen.count) Vorschlägen sind ganz zu sehen") }
        if kmZahl("pf") != 1 || (kmLage("pe")?[1] ?? 9999) > grenze { fehler.append("\(wo): das Feld «Personen» ist nicht ganz zu sehen") }
        if let q = kmLage("vq"), q[2] < 8 || q[3] > Int(kmBreite) - 8 { fehler.append("\(wo): die Liste reicht an den Rand (\(q[2]) bis \(q[3]))") }
        return fehler
    }

    /// Liegt die Liste der Vorschläge über «Sichern», ist das ein Fund. Danach die Liste schliessen, damit das Sichern selbst doch geprüft wird
    private func kmListeWeg(_ wo: String, _ fehler: inout [String]) {
        guard kmZahl("sf") != 1, let q = kmLage("vq"), let s = kmLage("si") else { return }
        if q[1] > s[0] { fehler.append("\(wo): die Liste der Vorschläge (\(q[0]) bis \(q[1])) liegt über «Sichern» (\(s[0]) bis \(s[1]))"); bild("k3-liste-\(wo.lowercased())") }
        for _ in 0..<2 where kmZahl("sf") != 1 {
            kmPunkt(kmBreite / 2, 107)
            _ = warteBis(4) { self.kmZahl("sf") == 1 }
        }
        warte(0.8)
    }

    /// «Sichern» nur im nachgestellten Kalender und nur, wenn nichts darüber liegt
    private func kmSichern(_ wo: String) -> String? {
        guard kmZahl("cr") >= 0 else { return "\(wo): nicht gesichert, der Kalender ist hier nicht nachgestellt" }
        guard let s = kmLage("si") else { return "\(wo): «Sichern» fehlt" }
        guard kmZahl("sf") == 1 else { return "\(wo): «Sichern» ist verdeckt und wurde nicht getippt" }
        kmTippe(s)
        return nil
    }

    /// «✕» am Formular, dann «Verwerfen»
    private func kmVerwerfen(_ name: String?) -> [String] {
        guard kmZahl("fo") == 1 else { return [] }
        var fehler: [String] = []
        treffbar(NSPredicate(format: "label IN %@", Name.schliessen as NSArray))?.tap()
        warte(1.2)
        if let name { bild(name) }
        if let weg = warteAufTreffer(5, label("label == %@", "Verwerfen")) { weg.tap() } else { fehler.append("«✕» fragt nicht nach") }
        if !warteBis(6, { self.kmZahl("fo") == 0 }) { fehler.append("«Verwerfen» schliesst nicht") }
        warte(1)
        return fehler
    }

    /// Tastatur im Formular zu, mit einem Tipp auf den Kopf des Blatts: weiter unten träfe er das Feld und öffnete das Menü von iOS.
    /// Ist eine Liste offen, gilt der erste Tipp nur ihr
    private func kmTastaturZu(_ wo: String) -> [String] {
        for _ in 0..<3 where app.keyboards.firstMatch.exists {
            kmPunkt(kmBreite / 2, 107)
            _ = warteBis(3) { !self.app.keyboards.firstMatch.exists }
        }
        warte(0.8)
        return app.keyboards.firstMatch.exists ? ["\(wo): die Tastatur geht mit Tipps auf den Kopf nicht zu"] : []
    }

    /// «Sichern» über der Tastatur und der Streifen darüber
    private func kmTastatur(_ wo: String, _ teile: inout [String]) -> String? {
        // Der Rahmen der Tastatur zählt die Vorschlagsleiste nicht mit (44 pt, am Bild gemessen)
        let oben: Int = snTastatur() - (app.keyboards.firstMatch.exists ? 44 : 0)
        guard let s = kmLage("si") else { return "\(wo): «Sichern» fehlt" }
        let punkte: [Int] = rrHelligkeit(rrAufrecht(XCUIScreen.main.screenshot().image), CGRect(x: 0, y: CGFloat(oben - 14), width: kmBreite, height: 14))
        let schwarz: Int = punkte.isEmpty ? -1 : punkte.filter { $0 < 12 }.count * 100 / punkte.count
        teile.append("\(wo): «Sichern» bis \(s[1]), Tastatur ab \(oben), \(schwarz) % schwarz im Streifen darüber")
        if s[1] > oben { return "\(wo): «Sichern» liegt hinter der Tastatur" }
        if oben - s[1] > 36 { return "\(wo): \(oben - s[1]) pt Luft zwischen «Sichern» und Tastatur" }
        return schwarz > 20 && thema == "hell" ? "\(wo): schwarzer Balken über der Tastatur" : nil
    }

    /// Ein Zeitfeld antippen, das Rad fotografieren, wenn möglich verstellen und wieder schliessen
    private func kmRad(_ feld: String, _ name: String, _ teile: inout [String]) -> String? {
        guard let l = kmLage(feld + "r") else { return "\(name): Zeitfeld fehlt" }
        let vorher: String = kmText(feld + "w"), art: String = kmText(feld + "t")
        kmTippe(l)
        warte(2)
        bild("k3-\(name)")
        let raeder: Int = app.pickerWheels.count, waehler: Int = app.datePickers.count
        teile.append("\(name) (\(art)): \(raeder) Räder, \(waehler) Auswahlfelder des Systems")
        if raeder > 0 {
            app.pickerWheels.element(boundBy: raeder - 1).swipeUp(velocity: .slow)
        } else if waehler > 0 {
            let tage: [XCUIElement] = app.datePickers.firstMatch.buttons.allElementsBoundByIndex.filter { $0.exists && $0.isHittable && $0.frame.width < 70 && $0.frame.minY > 0 }
            // Nicht der letzte: der ist am Monatsende schon gewählt
            tage.dropLast().last?.tap()
        }
        warte(1.2)
        bild("k3-\(name)-gewaehlt")
        // Neben das Auswahlfeld tippen schliesst es
        if let b = kmLage("fl") { kmPunkt(kmBreite / 2, CGFloat(b[0] + 30)) }
        warte(1.2)
        let danach: String = kmText(feld + "w")
        teile.append("\(name): \(vorher) → \(danach)")
        if raeder == 0 && waehler == 0 { return "\(name): kein Auswahlfeld des Systems gefunden, Bild k3-\(name) ansehen" }
        return nil
    }

    /// 3: «Neuer Termin»: Tastatur, Überschneidung, Zeitfelder, Person, Zurück mit Rückfrage, Sichern (nachgestellt)
    private func kmWegNeu() throws {
        // Personen aus der Sonde: sonst steht das Konto selbst in den Vorschlägen, und die Schwärzung deckt das Feld zu
        try kmStart("k3-neuer-termin", ["-RundgangKopf"]) {
            var fehler: [String] = [], teile: [String] = []
            try self.kmTag(2)
            try self.tippe(self.element("Neuer Termin", in: self.app), "Knopf «Neuer Termin»", sekunden: 10)
            guard self.warteBis(10, { self.kmZahl("fo") == 1 }) else { throw Abbruch(grund: "das Formular öffnet nicht") }
            if !self.app.keyboards.firstMatch.waitForExistence(timeout: 6) {
                teile.append("die Tastatur kommt nicht von selbst")
                try self.tippe(self.feld("Titel"), "Feld «Titel»")
                try self.warteAufTastatur("«Neuer Termin»")
            }
            self.warte(1.5)
            self.bild("k3-tastatur")
            if let f = self.kmTastatur("leer", &teile) { fehler.append(f) }
            self.app.typeText("Probetermin (erfunden)")
            self.warte(1)
            self.bild("k3-titel")
            if let f = self.kmTastatur("mit Titel", &teile) { fehler.append(f) }
            self.app.typeText("\n")
            _ = self.warteBis(5) { !self.app.keyboards.firstMatch.exists }
            self.warte(1)
            self.bild("k3-belegt")
            teile.append("Hinweis: \(self.kmText("sz").prefix(120))")
            if !self.kmText("sz").contains("In dieser Zeit ste") { fehler.append("der Hinweis bei Überschneidung fehlt") }
            // Seit Runde 970 zählen ganztägige Termine nicht: «Messewoche» darf weder genannt noch mitgezählt sein
            if self.kmText("sz").contains("Messewoche") || self.kmText("sz").contains("3 Termine") { fehler.append("die ganztägige «Messewoche» zählt noch als Überschneidung") }
            if !self.kmText("sz").contains("«Messestand") { fehler.append("der Hinweis nennt «Messestand Aufbau» nicht") }
            if let f = self.kmRad("start", "zeit", &teile) { fehler.append(f) }
            let ganz: XCUIElement = self.app.switches.matching(self.label("label == %@", "Ganztägig")).firstMatch
            if ganz.waitForExistence(timeout: 5), ganz.isHittable {
                ganz.tap()
                if !self.warteBis(5, { self.kmText("startt") == "date" }) { fehler.append("«Ganztägig» schaltet nicht um") }
                self.warte(1)
                if let f = self.kmRad("start", "tag", &teile) { fehler.append(f) }
                ganz.tap()
                self.warte(1)
            } else { fehler.append("Schalter «Ganztägig» fehlt") }

            // Personen (d): die Vorschläge stehen ganz da; (b) Adresse tippen und in «Ort» tippen: sie wird zur Person
            try self.kmPersonenFeld("Personen")
            // Über dem leeren Feld steht seit dem 30.12.2026 keine Liste mehr (PeoplePicker, Wunsch von Giannino): erst nach dem Tippen
            let leer: Int = (self.km()["vs"] as? [Any])?.count ?? 0
            if leer > 0 { fehler.append("über dem leeren Feld «Personen» steht eine Liste mit \(leer) Vorschlägen") } else { teile.append("leeres Feld ohne Liste") }
            self.app.typeText("anna")
            if !self.warteBis(6, { !((self.km()["vs"] as? [Any])?.isEmpty ?? true) }) { fehler.append("nach «anna» erscheint kein Vorschlag") }
            self.warte(1.2)
            self.bild("k3-vorschlaege")
            fehler += self.kmVorschlaege("Vorschläge", mindestens: 1, &teile)
            self.app.typeText(".beispiel@example.com")
            _ = self.warteBis(5) { self.kmText("pv") == "anna.beispiel@example.com" }
            self.warte(1)
            self.bild("k3-adresse")
            fehler += self.kmVorschlaege("Adresse getippt", mindestens: 1, &teile)
            if let ort = self.kmLage("oz") {
                self.kmTippe(ort)
                if !self.warteBis(5, { self.kmZahl("pn") == 1 && self.kmText("pv").isEmpty }) { fehler.append("nach dem Tipp in «Ort» ist die Adresse keine Person (\(self.kmZahl("pn")) Personen, im Feld \(self.kmText("pv").isEmpty ? "nichts" : "der Text"))") }
                self.warte(1)
                self.bild("k3-person")
                teile.append("nach «Ort»: \(self.kmZahl("pn")) Person, Cursor \(self.kmZahl("oa") == 1 ? "in «Ort»" : "nicht in «Ort»")")
                // Bei offener Liste schliesst der erste Tipp vielleicht nur sie: festhalten, ob der zweite den Cursor setzt
                if self.kmZahl("oa") != 1, let nochmals = self.kmLage("oz") {
                    self.kmTippe(nochmals)
                    let da: Bool = self.warteBis(4) { self.kmZahl("oa") == 1 }
                    fehler.append("der erste Tipp setzt den Cursor nicht in «Ort»; nach dem zweiten steht er \(da ? "in «Ort»" : "nicht in «Ort»")")
                }
                // Weiter tippen ohne neuen Tipp: es landet in «Ort»
                if self.kmZahl("oa") == 1 {
                    self.app.typeText("Halle 3")
                    let steht: Bool = self.warteBis(5) { self.kmText("ow") == "Halle 3" }
                    self.warte(0.8)
                    self.bild("k3-ort")
                    teile.append("weiter getippt: in «Ort» steht «\(self.kmText("ow"))»")
                    if !steht { fehler.append("nach dem Tipp in «Ort» kommt der getippte Text nicht dort an") }
                }
            } else { fehler.append("Feld «Ort» fehlt") }
            if self.kmZahl("pn") == 1 {
                if self.app.keyboards.firstMatch.exists, let f = self.kmTastatur("Personen", &teile) { fehler.append(f) }
                teile.append("mit Person: \(self.kmText("sz").suffix(110))")
                if !self.kmText("sz").contains("Einladung an") { fehler.append("der Satz zur Einladung fehlt") }
                // Probe 52862329218: der Tipp auf «×» schloss nur die Tastatur, die Person blieb. Ein zweiter zeigt, ob sie überhaupt weggeht
                let offen: Bool = self.app.keyboards.firstMatch.exists
                if let kreuz = self.treffbar(self.label("label ENDSWITH %@", " entfernen")) {
                    kreuz.tap()
                    if !self.warteBis(5, { self.kmZahl("pn") == 0 }) {
                        self.bild("k3-person-bleibt")
                        let zu: Bool = !self.app.keyboards.firstMatch.exists
                        self.treffbar(self.label("label ENDSWITH %@", " entfernen"))?.tap()
                        let weg: Bool = self.warteBis(5) { self.kmZahl("pn") == 0 }
                        fehler.append("der erste Tipp auf «×» entfernt die Person nicht (Tastatur vorher \(offen ? "offen" : "zu"), danach \(zu ? "zu" : "offen")), der zweite \(weg ? "schon" : "auch nicht")")
                    } else { teile.append("«×» entfernt die Person, Tastatur vorher \(offen ? "offen" : "zu")") }
                } else { fehler.append("«×» an der Person fehlt oder ist nicht tippbar") }
                self.warte(1)
                self.bild("k3-person-weg")
            }
            fehler += self.kmTastaturZu("k3")

            // Zurückwischen, Kalender über die Adresse: zuerst dieses Formular ohne Tastatur, dann ein neues mit Tastatur
            fehler += self.kmWischFragt("Adresse, ohne Tastatur", "k3-wisch-adresse", "/calendar", &teile)
            if self.pfad() != "/calendar" || self.kmZahl("fo") == 1 { try self.kmSeite() }
            do {
                try self.kmFormularNeu("Adresse, mit Tastatur", "Probetermin zwei", &teile)
                fehler += self.kmWischFragt("Adresse, mit Tastatur", "k3-wisch-tastatur", "/calendar", &teile)
            } catch let a as Abbruch { fehler.append(a.grund) }
            // Dasselbe, Kalender mit der Kachel auf Heute geöffnet
            try self.rrGehe("/heute")
            if let kachel = self.warteAufTreffer(20, self.label("label BEGINSWITH %@", "Kalender"), abY: 200) {
                self.warte(1)
                kachel.tap()
                if self.warteAufPfad("/calendar", 12), self.warteBis(20, { self.kmZahl("zn") > 3 }) {
                    self.warteAufZeichnen("kalender-kachel")
                    self.warte(1.5)
                    do {
                        try self.kmFormularNeu("Kachel", "Probetermin drei", &teile)
                        fehler += self.kmWischFragt("Kachel", "k3-wisch-kachel", "/calendar", &teile)
                    } catch let a as Abbruch { fehler.append(a.grund) }
                } else { fehler.append("Kachel: der Kalender öffnet nicht (Pfad \(self.pfad()))") }
            } else { fehler.append("auf Heute fehlt die Kachel «Kalender»") }
            if self.pfad() != "/calendar" || self.kmZahl("fo") == 1 { try self.kmSeite() }

            // Personen (c): «lena@muster» ist keine Adresse, «Sichern» sagt es am Feld und sendet nichts
            do {
                try self.kmFormularNeu("Rest", "Probetermin (erfunden)", &teile)
                try self.kmPersonenFeld("Rest")
                self.app.typeText("lena@muster")
                _ = self.warteBis(5) { self.kmText("pv") == "lena@muster" }
                self.warte(1)
                let vorher: Int = self.kmZahl("cr")
                self.kmListeWeg("Rest", &fehler)
                if let f = self.kmSichern("Rest") { self.bild("k3-satz"); fehler.append(f) } else {
                    _ = self.warteBis(5) { self.kmLage("ps") != nil || self.kmZahl("fo") == 0 }
                    self.warte(1.5)
                    self.bild("k3-satz")
                    let grenze: Int = min(self.snTastatur() - (self.app.keyboards.firstMatch.exists ? 44 : 0), self.kmLage("si")?[0] ?? 9999)
                    if let satz = self.kmLage("ps") {
                        teile.append("Rest: Satz \(satz[0]) bis \(satz[1]), Tastatur \(self.app.keyboards.firstMatch.exists ? "offen" : "zu"), frei bis \(grenze)")
                        if satz[0] < 132 || satz[1] > grenze { fehler.append("Rest: der Satz am Feld ist nicht ganz zu sehen") }
                    } else { fehler.append("Rest: am Feld steht kein Satz") }
                    if self.kmZahl("cr") != vorher { fehler.append("Rest: der Termin ging trotz halber Adresse hinaus (an die Nachstellung)") }
                    if self.kmZahl("fo") == 1, self.kmText("pv") != "lena@muster" { fehler.append("Rest: der getippte Text ist weg") }
                }
                fehler += self.kmTastaturZu("k3")
                fehler += self.kmVerwerfen("k3-frage")
            } catch let a as Abbruch { fehler.append(a.grund) }
            if self.pfad() != "/calendar" || self.kmZahl("fo") == 1 { try self.kmSeite() }

            // Personen (a): Adresse tippen und nur «Sichern». Die Antwort kommt aus der Sonde; sie liest im Aufruf mit, ob die Adresse dabei ist
            try self.kmFormularNeu("Sichern", "Probetermin (erfunden)", &teile)
            try self.kmPersonenFeld("Sichern")
            self.app.typeText("lena@muster.test")
            _ = self.warteBis(5) { self.kmText("pv") == "lena@muster.test" }
            self.warte(1)
            let vorher: Int = self.kmZahl("cr")
            self.kmListeWeg("Sichern", &fehler)
            if let f = self.kmSichern("Sichern") { fehler.append(f) } else {
                if !self.warteBis(8, { self.kmZahl("cr") == vorher + 1 && self.kmZahl("fo") == 0 }) { fehler.append("«Sichern» schliesst nicht oder sendet nicht") }
                let mit: [String] = (self.km()["le"] as? [String: Any])?["ad"] as? [String] ?? []
                teile.append("Sichern: \(mit.count) Person im Aufruf, die getippte Adresse \(mit == ["lena@muster.test"] ? "ist dabei" : "fehlt"); der Aufruf blieb in der Seite")
                if self.kmZahl("cr") == vorher + 1, mit != ["lena@muster.test"] { fehler.append("beim Sichern geht die getippte Adresse nicht mit") }
            }
            self.warte(2)
            self.bild("k3-gesichert")
            if !self.rrText("label BEGINSWITH %@", "Probetermin").exists { fehler.append("der gesicherte Termin steht nicht in der Liste") }
            try self.kmUrteil(fehler, teile)
        }
    }

    /// 4: Verschieben auf der Achse: die Rückfrage kommt vor dem Verschieben
    private func kmWegVerschieben() throws {
        try kmStart("k4-verschieben") {
            var fehler: [String] = [], teile: [String] = []
            try self.kmTag(1)
            try self.kmAnsicht("Tag")
            _ = try self.kmTermin("Projektgespräch")
            let ziehe = { () throws -> [Int] in
                guard let b = self.kmLage("pb") else { throw Abbruch(grund: "«Projektgespräch» steht nicht auf der Achse") }
                let start = self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: CGFloat(b[2] + b[3]) / 2, dy: CGFloat(b[0] + b[1]) / 2))
                start.press(forDuration: 0.9, thenDragTo: start.withOffset(CGVector(dx: 0, dy: 96)), withVelocity: XCUIGestureVelocity(rawValue: 150), thenHoldForDuration: 0.5)
                return b
            }
            self.bild("k4-vorher")
            let vorher: [Int] = try ziehe()
            let fragt: Bool = self.warteBis(6) { self.kmText("fr").contains("verschieben?") }
            self.warte(1)
            self.bild("k4-frage")
            teile.append("Frage: \(self.kmText("fr").prefix(120))")
            if !fragt { fehler.append("keine Rückfrage beim Verschieben") }
            if self.kmZahl("pu") > 0 { fehler.append("der Termin wurde schon vor der Antwort verschoben") }
            if let nein = self.warteAufTreffer(5, self.label("label == %@", "Nicht verschieben")) { nein.tap() }
            self.warte(1.5)
            self.bild("k4-nicht")
            let jetzt: [Int] = self.kmLage("pb") ?? [0, 0, 0, 0]
            if abs(jetzt[0] - vorher[0]) > 2 { fehler.append("nach «Nicht verschieben» steht der Termin woanders (\(vorher[0]) → \(jetzt[0]))") }
            if self.kmZahl("pu") > 0 { fehler.append("«Nicht verschieben» meldete trotzdem an den Server") }
            _ = try ziehe()
            if let ja = self.warteAufTreffer(6, self.label("label == %@", "Verschieben")) {
                ja.tap()
                if !self.warteBis(8, { self.kmZahl("pu") == 1 }) { fehler.append("«Verschieben» meldet nichts") }
                self.warte(1.5)
                let neu: [Int] = self.kmLage("pb") ?? [0, 0, 0, 0]
                teile.append("verschoben um \(neu[0] - vorher[0]) pt")
                if neu[0] - vorher[0] < 40 { fehler.append("der Termin steht danach nicht später") }
            } else if fragt { fehler.append("beim zweiten Mal keine Rückfrage") }
            self.bild("k4-verschoben")
            try self.kmUrteil(fehler, teile)
        }
    }

    /// 5: «Anpassen» am Termin aus einer Mail öffnet dasselbe Formular
    private func kmWegMail() throws {
        try mitArgumenten(["-RundgangTermine"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = ["Mail und gelesener Termin nachgestellt"]
            try self.rrMailOeffnen("Sandra Meier")
            guard let bot = self.warteAufTreffer(8, self.label("label ENDSWITH %@", "zu dieser Mail")) else { throw Abbruch(grund: "Knopf des Bots fehlt") }
            bot.tap()
            self.warte(1.5)
            self.bild("k5-posti")
            guard let kalender = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "In den Kalender")) else { throw Abbruch(grund: "«In den Kalender» fehlt im Blatt des Bots") }
            kalender.tap()
            guard let anpassen = self.warteAufTreffer(12, self.label("label == %@", "Anpassen")) else { self.bild("k5-karte"); throw Abbruch(grund: "«Anpassen» fehlt an der Karte") }
            self.warte(1)
            self.bild("k5-karte")
            // «✕» der Karte steht oben rechts im Blatt
            let blattOben: CGFloat = CGFloat(self.kmLage("fl")?[0] ?? 540)
            let kreuzWahl = NSPredicate(format: "label IN %@", Name.schliessen as NSArray)
            let gemessen: CGRect = self.treffbar(kreuzWahl)?.frame ?? .zero
            let kreuz: CGRect = gemessen.minY >= blattOben ? gemessen : CGRect(x: self.kmBreite - 60, y: blattOben + 12, width: 44, height: 44)
            anpassen.tap()
            let da: Bool = self.warteBis(10) { self.kmZahl("fo") == 1 }
            self.warte(1.5)
            self.bild("k5-formular")
            if !da { fehler.append("«Anpassen» öffnet nicht das Formular des Kalenders") }
            teile.append("Titel «\(self.kmText("tt"))», Beginn \(self.kmText("startw"))")
            if da && !self.kmText("tt").hasPrefix("Besichtigung mit Sandra") { fehler.append("der Titel aus der Mail fehlt") }
            if self.kmZahl("cr") > 0 { fehler.append("der Termin wurde ohne «Sichern» eingetragen") }
            // Zurückwischen wie in k3; nach «Verwerfen» steht die Mail noch da
            if da {
                try self.tippe(self.feld("Titel"), "Feld «Titel»")
                try self.warteAufTastatur("Feld «Titel»")
                let alt: String = self.kmText("tt")
                self.app.typeText(" neu")
                if !self.warteBis(5, { self.kmText("tt").count == alt.count + 4 }) { fehler.append("im Titel kommt der getippte Text nicht an") }
                self.warte(1)
                fehler += self.kmWischFragt("aus der Mail", "k5-wisch", "/mail", &teile)
                // Auf dem Bild stehen Karte und Mail noch da, das System findet sie auf iOS 26 nicht (Lauf 52679425049): wann kommen sie
                // wieder, und kommen sie nach Schliessen und Öffnen des Blatts?
                let ab: Date = Date()
                let wieder = NSPredicate(format: "label == %@", "Anpassen")
                let findet = { (frist: TimeInterval) -> Bool in self.app.descendants(matching: .any).matching(wieder).firstMatch.waitForExistence(timeout: frist) }
                if !findet(6) {
                    let namen: [String] = self.web.descendants(matching: .button).allElementsBoundByIndex.prefix(8).map { $0.label }
                    let liste: String = namen.isEmpty ? "keine" : namen.joined(separator: ", ")
                    let seite: String = "in der Seite verborgen durch \(self.kmText("av")), offene Dialoge: \(self.kmText("am2"))"
                    let spaeter: Bool = findet(24)
                    let satz: String = spaeter ? "nach \(Int(Date().timeIntervalSince(ab))) s findet es ihn wieder" : "auch nach 30 s nicht"
                    self.bild("k5-spaeter")
                    var folge: String = ""
                    if !spaeter {
                        self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: kreuz.midX, dy: kreuz.midY)).tap()
                        self.warte(2)
                        self.bild("k5-blatt-zu")
                        let nochmals: Bool = self.warteAufTreffer(10, self.label("label ENDSWITH %@", "zu dieser Mail")) != nil
                        folge = nochmals ? "; mit geschlossenem Blatt findet es die Mail wieder" : "; auch mit geschlossenem Blatt findet es nichts in der Seite"
                        if nochmals {
                            self.warteAufTreffer(5, self.label("label ENDSWITH %@", "zu dieser Mail"))?.tap()
                            self.warte(1.5)
                            self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "In den Kalender"))?.tap()
                            folge += findet(12) ? ", und «Anpassen» nach dem Öffnen auch" : ", «Anpassen» nach dem Öffnen nicht"
                            self.bild("k5-blatt-wieder-auf")
                        }
                    }
                    fehler.append("nach «Verwerfen» findet das System «Anpassen» nicht mehr (Knöpfe: \(liste)); \(satz)\(folge); \(seite)")
                }
            }
            try self.kmUrteil(fehler, teile)
        }
    }

    /// 6: grösste Schrift: Seite, «Termin ansehen», «Neuer Termin»
    private func kmWegGross(_ teil: String) throws {
        try grPaar("k6-\(teil)", ["-RundgangTermine"]) {
            try self.kmSeite()
            if teil == "termin" {
                try self.kmTag(1)
                self.kmTippe(try self.kmTermin("Besichtigung Dachstock"))
                guard self.warteBis(8, { self.kmZahl("at") == 1 }) else { throw Abbruch(grund: "das Blatt des Termins öffnet nicht") }
            }
            if teil == "formular" {
                try self.tippe(self.element("Neuer Termin", in: self.app), "Knopf «Neuer Termin»", sekunden: 10)
                guard self.warteBis(10, { self.kmZahl("fo") == 1 }) else { throw Abbruch(grund: "das Formular öffnet nicht") }
                _ = self.app.keyboards.firstMatch.waitForExistence(timeout: 6)
            }
        }
    }

    /// 7: Blätter ausserhalb des Kalenders (Rand aller Blätter: saum.css, blatt-tief.css), nur geöffnet
    private func kmWegRand() throws {
        // Schreiben am To-do hält die Sonde zurück: in Lauf 52522113991 traf der Tipp den Kreis und hakte im Testkonto ab
        try mitArgumenten(["-RundgangSchreiben:menue"]) {
            try self.neuStarten()
            try self.rrGehe("/aufgaben")
            try self.tippe(self.element("Neues To-do", in: self.app), "Knopf Neues To-do", sekunden: 12)
            _ = self.rrImBild(20, NSPredicate(format: "label == %@ OR label == %@", "An einen Bot geben", "Hinzufügen"))
            self.warte(1)
            self.bild("k7-todo-neu")
            try self.rrGehe("/aufgaben")
            guard let zeile = self.warteAufTreffer(12, self.label("label CONTAINS %@", "(erfund"), abY: 130) else { throw Hinweis(grund: "Blatt «Neues To-do» fotografiert, das Testkonto zeigt kein offenes To-do") }
            // rechts vom Kreis, auf den Titel
            self.kmPunkt(max(zeile.frame.midX, 190), zeile.frame.midY)
            self.warte(2.5)
            self.bild("k7-todo-blatt")
        }
        throw Bestanden(grund: "zwei Blätter geöffnet, nichts geändert, Bilder k7 ansehen")
    }
}

// MARK: - Fünf Punkte zu 63955632d (Auftrag 29.12.2026): Kopf auf einer Linie, mehrmals senden

/// Wege m1 und m2, nur auf Wunsch. Gemessen werden die Rahmen, die das System für Kapsel und Knöpfe meldet
extension RundgangUITests {

    /// Alle bedienbaren Knöpfe der Kopfzeile: ihre Mitten liegen auf einer Linie (höchstens 1,5 Punkte auseinander)
    private func m1Linie(_ wo: String, quer: Bool, kapsel: Bool, _ teile: inout [String]) -> [String] {
        let grenze: CGFloat = quer ? 66 : 124
        let alle: [XCUIElement] = app.buttons.allElementsBoundByIndex.filter { (el: XCUIElement) -> Bool in
            guard el.exists else { return false }
            let f: CGRect = el.frame
            return f.midY > 0 && f.midY < grenze && f.height >= 20 && f.width >= 20 && el.isHittable
        }
        var fehler: [String] = [], mitten: [CGFloat] = [], namen: [String] = []
        for el in alle {
            let f: CGRect = el.frame
            mitten.append(f.midY)
            namen.append("«\(el.label.prefix(24))» \(rahmenText(f)) Mitte \(String(format: "%.1f", Double(f.midY)))")
        }
        teile.append("\(wo): " + (namen.isEmpty ? "keine Knöpfe" : namen.joined(separator: ", ")))
        if alle.count < 2 { fehler.append("\(wo): weniger als zwei Knöpfe im Kopf gefunden") }
        if let a = mitten.min(), let b = mitten.max(), b - a > 1.5 { fehler.append("\(wo): Kopf nicht auf einer Linie, \(String(format: "%.1f", Double(b - a))) Punkte auseinander") }
        if kapsel {
            let k = weKapsel(wo)
            if let f = k.fehler { fehler.append(f) }
            if weZahl("kk") == 1 { fehler.append("\(wo): der Name in der Kapsel ist gekürzt") }
        }
        return fehler
    }

    /// Punkte 3 bis 5: Kapsel «Posteingang» bei normaler und grösster Schrift, hoch und quer; dazu Auswahl und Pendenzen
    private func m1KopfLinie() throws {
        defer { XCUIDevice.shared.orientation = .portrait; _ = grStelle("large") }
        var fehler: [String] = [], teile: [String] = []
        for (wert, name) in [("large", "normal"), ("accessibility-extra-extra-extra-large", "gross")] {
            guard grStelle(wert) || grStelle(wert) else { fehler.append("\(name): Textgrösse liess sich nicht stellen"); continue }
            try weStart("suche") {
                for quer in [false, true] {
                    try self.weQuer(quer)
                    let lage: String = quer ? "quer" : "hoch"
                    _ = self.rrRolle(quer ? 120 : 260, anker: self.app)
                    self.warte(1.5)
                    self.bild("m1-\(name)-\(lage)")
                    fehler += self.m1Linie("\(name) \(lage)", quer: quer, kapsel: true, &teile)
                }
                try self.weQuer(false)
                if wert == "large" {
                    try self.pfAuf("Posteingang")
                    try self.tippe(self.element("Mehrere auswählen", in: self.app), "«Mehrere auswählen»", sekunden: 8)
                    self.warte(1.5)
                    self.bild("m1-auswahl")
                    fehler += self.m1Linie("Auswahl", quer: false, kapsel: false, &teile)
                }
            }
            try mitArgumenten(["-RundgangRunde"]) {
                try self.neuStarten()
                try self.rrGehe("/sitzungen/pendenzen")
                guard self.rrText("label CONTAINS %@", "(erfunden)").waitForExistence(timeout: 30) else { fehler.append("\(name): nachgestellte Pendenzen fehlen"); return }
                self.warte(1.5)
                self.bild("m1-pendenzen-\(name)")
                fehler += self.m1Linie("Pendenzen \(name)", quer: false, kapsel: false, &teile)
                _ = self.rrRolle(200, anker: self.app)
                self.warte(1.5)
                self.bild("m1-pendenzen-\(name)-gerollt")
                fehler += self.m1Linie("Pendenzen \(name), gerollt", quer: false, kapsel: false, &teile)
            }
        }
        try ruUrteil(fehler, teile)
    }

    /// Punkt 2: dreimal neu gestartet, je drei Antworten von Postinos Karte gesendet (nachgestellt). Ob die Vorschau doppelt steht, zeigt nur das Bild
    private func m2SendenMehrmals() throws {
        var fehler: [String] = [], teile: [String] = []
        for runde in 1...3 {
            try weStart("postino") {
                for n in 1...3 {
                    guard self.warteAufElement(12, self.label("label BEGINSWITH %@", "Antwort an")) != nil else { fehler.append("Runde \(runde): vor dem \(n). «Senden» steht keine Karte da"); break }
                    self.warte(1)
                    try self.weSenden("postino")
                    if !self.warteBis(8, { self.weZahl("se") >= n }) { fehler.append("Runde \(runde): das \(n). «Senden» kommt nicht an") }
                    self.warte(1.5)
                    self.bild("m2-runde\(runde)-gesendet\(n)")
                }
                self.warte(3)
                self.bild("m2-runde\(runde)-danach")
                teile.append("Runde \(runde): «Senden» \(self.weZahl("se"))x")
            }
        }
        try ruUrteil(fehler, teile + ["nur in der Nachstellung, nichts ging hinaus; doppelte Vorschau am Bild prüfen"])
    }
}

// MARK: - Sprach-Blatt «Dem Team sagen» (Auftrag 29.12.2026, Zweig sprachblatt-figur)

/// Wege s1 bis s4, nur auf Wunsch. Mikrofon, Live-Worte, Abschrift und Antwort des Bots sind nachgestellt (Sonde, -RundgangSprach:<Fall>):
/// keine bezahlte Abschrift, kein Modell, kein Eintrag im Chat. Echt ist in s3 die Frage nach dem Mikrofon und der Weg in die Einstellungen.
extension RundgangUITests {

    private func sk() -> [String: Any] { sonde()["sk"] as? [String: Any] ?? [:] }
    private func skZahl(_ k: String) -> Int { (sk()[k] as? NSNumber)?.intValue ?? -1 }
    private func skText(_ k: String) -> String { sk()[k] as? String ?? "" }

    /// Freigabe des Mikrofons am Simulator (helfer in rundgang-release.sh); das System beendet dabei die App
    private func skMikrofon(_ wie: String) -> Bool {
        let datei: String = ausgabe.appendingPathComponent(".mikro-\(wie)").path
        try? FileManager.default.removeItem(atPath: datei + ".steht")
        FileManager.default.createFile(atPath: datei, contents: Data())
        return warteBis(20) { FileManager.default.fileExists(atPath: datei + ".steht") }
    }

    private func skAuf() throws {
        try tippe(tabKnopf(Name.runderKnopf), "Runder Knopf", sekunden: 15)
        guard warteBis(12, { !self.skText("la").isEmpty }) else { throw Abbruch(grund: "das Sprach-Blatt öffnet nicht (kein .sgb auf der Seite)") }
        warte(2)
    }
    private func skStart(_ fall: String, film: String? = nil, _ block: () throws -> Void) throws {
        try mitArgumenten(["-RundgangSprach:\(fall)"]) {
            try self.neuStarten()
            try self.rrGehe("/heute")
            guard self.warteBis(20, { self.skText("f") == fall }) else { throw Abbruch(grund: "die Nachstellung «\(fall)» läuft nicht") }
            self.warte(1.5)
            if let film { _ = self.rrFilmAn(film) }
            defer { if let film { self.rrFilmAus(film) } }
            try self.skAuf()
            try block()
        }
    }
    private func skTippe(_ name: String) throws {
        guard let el = warteAufTreffer(8, label("label == %@", name), abY: 200) else { throw Abbruch(grund: "Taste «\(name)» fehlt oder ist nicht tippbar (Zustand «\(skText("la"))», Tasten \(skText("ta")))") }
        el.tap()
    }
    private func skLage(_ l: String, _ sekunden: TimeInterval) -> Bool { warteBis(sekunden) { self.skText("la") == l } }

    /// Zustand abwarten, Bild, Zeile und Tasten festhalten; `nil`, wenn alles da war
    private func skZustand(_ l: String, _ name: String, _ sekunden: TimeInterval, zeile: String?, _ teile: inout [String]) -> String? {
        guard skLage(l, sekunden) else { bild(name); return "der Zustand «\(l)» kommt nicht (steht auf «\(skText("la"))»)" }
        let s: [String: Any] = sk()
        let ze: String = s["ze"] as? String ?? "", ta: String = s["ta"] as? String ?? "", rz: String = s["rz"] as? String ?? ""
        bild(name)
        teile.append("\(l): Zeile «\(ze)», Tasten \(ta), Ring \(rz)")
        if let zeile, !ze.hasPrefix(zeile) { return "in «\(l)» steht «\(ze)» statt «\(zeile)»" }
        return nil
    }

    private func skWeg(_ x: Any?) -> String {
        guard let l = x as? [NSNumber], l.count == 4 else { return "?" }
        let t: [String] = l.map { (n: NSNumber) -> String in String(format: "%.1f", n.doubleValue / 10) }
        return t.joined(separator: "/")
    }
    /// Jeder Wechsel: grösste Abweichung zur Lage davor und grösster Schritt von Bild zu Bild (seitlich/hoch/Breite/Höhe, Punkte)
    private func skWechsel(_ teile: inout [String]) -> [String] {
        let namen: [(String, String)] = [("fi", "Figur"), ("ri", "Ring"), ("ze", "Zeile"), ("wo", "Worte"), ("tl", "Taste links"), ("tm", "Taste Mitte"), ("tr", "Taste rechts"), ("bl", "Blatt")]
        var fehler: [String] = []
        for w in sk()["we"] as? [[String: Any]] ?? [] {
            let wo: String = w["w"] as? String ?? "?"
            let mx: [String: Any] = w["mx"] as? [String: Any] ?? [:], sp: [String: Any] = w["sp"] as? [String: Any] ?? [:]
            var satz: [String] = []
            for (k, name) in namen where mx[k] != nil {
                satz.append("\(name) \(skWeg(mx[k])), Schritt \(skWeg(sp[k]))")
                let z: [Double] = (mx[k] as? [NSNumber])?.map { $0.doubleValue / 10 } ?? []
                // Der Platz der drei Tasten steht fest; Figur, Zeile und Worte dürfen nur mit der Kante des Blatts gleiten
                if k.hasPrefix("t"), z.count == 4, max(z[0], z[1]) > 1 { fehler.append("\(wo): \(name) verlässt den Platz um \(String(format: "%.1f", max(z[0], z[1]))) pt") }
            }
            teile.append("\(wo) (\((w["b"] as? NSNumber)?.intValue ?? 0) Bilder): " + satz.joined(separator: " | "))
        }
        return fehler
    }
    /// Wie oft die Figur in jedem Zustand wirklich lief: Anteil der Bilder mit laufendem Clip, neue Clip-Bilder
    private func skFigur(_ teile: inout [String]) {
        for b in sk()["be"] as? [[Any]] ?? [] where b.count == 5 {
            let z: [Int] = b.dropFirst().map { (x: Any) -> Int in (x as? NSNumber)?.intValue ?? 0 }
            guard z[0] > 0 else { continue }
            teile.append("Figur in «\(b[0] as? String ?? "?")»: in \(z[1] * 100 / z[0]) % der Bilder in Bewegung, \(z[2]) neue Clip-Bilder in \(z[3]) ms")
        }
    }
    private func skTicks(_ wo: String, start: Int, ende: Int, _ teile: inout [String]) -> [String] {
        let s: [String: Any] = sk()
        let hm: Int = (s["hm"] as? NSNumber)?.intValue ?? -1, hl: Int = (s["hl"] as? NSNumber)?.intValue ?? -1
        let ha: [String] = s["ha"] as? [String] ?? []
        teile.append("\(wo): Tick Start \(hm)×, leichter Tick \(hl)× (\(ha.joined(separator: ", ")))")
        var fehler: [String] = []
        if hm != start { fehler.append("\(wo): der Tick beim Start kam \(hm)× statt \(start)×") }
        if hl != ende { fehler.append("\(wo): der leichte Tick kam \(hl)× statt \(ende)×") }
        return fehler
    }

    /// 1 bis 3: alle Zustände mit Live-Worten, jeder Wechsel gemessen, Ticks gezählt
    private func skZustaende() throws {
        try skStart("live", film: "s1-zustaende") {
            var fehler: [String] = [], teile: [String] = ["Mikrofon, Worte und Antwort nachgestellt"]
            if let f = self.skZustand("bereit", "s1-bereit", 5, zeile: nil, &teile) { fehler.append(f) }
            fehler += self.skTicks("vor «Sprechen»", start: 0, ende: self.skZahl("hl"), &teile)
            let leise: Int = max(self.skZahl("hl"), 0)
            try self.skTippe("Sprechen")
            if let f = self.skZustand("hoert", "s1-hoert", 12, zeile: "Ich höre zu", &teile) { fehler.append(f) }
            let erste: Int = self.skZahl("wn")
            let waechst = self.warteBis(12) { self.skZahl("wn") >= max(erste, 5) + 6 }
            self.bild("s1-hoert-mehr")
            teile.append("Worte \(erste), später \(self.skZahl("wn"))")
            if !waechst { fehler.append("ihre Worte wachsen nicht") }
            fehler += self.skTicks("hört", start: 1, ende: leise, &teile)
            try self.skTippe("Senden")
            if let f = self.skZustand("versteht", "s1-versteht", 5, zeile: "Einen Moment", &teile) { fehler.append(f) }
            fehler += self.skTicks("nach «Senden»", start: 1, ende: leise + 1, &teile)
            if let f = self.skZustand("arbeitet", "s1-arbeitet", 10, zeile: nil, &teile) { fehler.append(f) }
            if let f = self.skZustand("antwortet", "s1-antwortet", 25, zeile: nil, &teile) { fehler.append(f) }
            self.warte(3)
            self.bild("s1-antwortet-mehr")
            if let f = self.skZustand("fertig", "s1-fertig", 40, zeile: nil, &teile) { fehler.append(f) }
            self.warte(3)
            self.bild("s1-fertig-ruhe")
            fehler += self.skTicks("am Ende", start: 1, ende: leise + 1, &teile)
            fehler += self.skWechsel(&teile)
            self.skFigur(&teile)
            if self.skZahl("mi") != 0 { fehler.append("das Mikrofon ist am Ende noch offen") }
            if self.skZahl("ge") > 0 { teile.append("\(self.skZahl("ge")) unerwartete Anfragen gesperrt") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// 3: die Live-Worte gehen nicht, die Aufnahme übernimmt: weiter genau ein Tick beim Start und einer beim Ende
    private func skErsatz() throws {
        try skStart("ersatz", film: "s2-ersatz") {
            var fehler: [String] = [], teile: [String] = ["Live-Weg fällt aus, Aufnahme und Abschrift nachgestellt"]
            let leise: Int = max(self.skZahl("hl"), 0)
            try self.skTippe("Sprechen")
            if let f = self.skZustand("hoert", "s2-hoert", 12, zeile: nil, &teile) { fehler.append(f) }
            self.warte(2)
            if self.skZahl("so") != 0 { fehler.append("trotz Ausfall lief eine Live-Verbindung") }
            fehler += self.skTicks("Aufnahme läuft", start: 1, ende: leise, &teile)
            try self.skTippe("Senden")
            if let f = self.skZustand("versteht", "s2-versteht", 5, zeile: "Einen Moment", &teile) { fehler.append(f) }
            if let f = self.skZustand("arbeitet", "s2-arbeitet", 12, zeile: nil, &teile) { fehler.append(f) }
            if let f = self.skZustand("fertig", "s2-fertig", 60, zeile: nil, &teile) { fehler.append(f) }
            fehler += self.skTicks("am Ende", start: 1, ende: leise + 1, &teile)
            fehler += self.skWechsel(&teile)
            teile.append("Mikrofon \(self.skZahl("gm"))× geöffnet, Abschrift \(self.skZahl("tr"))×")
            if self.skZahl("tr") != 1 || self.skZahl("mi") != 0 { fehler.append("Abschrift \(self.skZahl("tr"))×, offene Mikrofone \(self.skZahl("mi"))") }
            try self.ruUrteil(fehler, teile)
        }
    }

    private func skSystemBild(_ name: String) {
        let datei: String = "\(name)\(kennung.isEmpty ? "" : "-ios-\(kennung)")-\(thema).png"
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: ausgabe.appendingPathComponent(datei))
    }

    /// 4: Mikrofon entzogen (echt), «Sprechen», «Einstellungen», was sich öffnet, und zurück in die App
    private func skGesperrt() throws {
        defer { app.terminate(); if !skMikrofon("grant") { _ = skMikrofon("grant") } }
        app.terminate()
        guard skMikrofon("revoke") else { throw Abbruch(grund: "die Freigabe des Mikrofons liess sich nicht entziehen") }
        try skStart("gesperrt") {
            var fehler: [String] = [], teile: [String] = ["Freigabe am Simulator entzogen, Absage des Mikrofons echt"]
            try self.skTippe("Sprechen")
            guard self.skLage("fehler", 20) else { self.bild("s3-gesperrt"); throw Abbruch(grund: "ohne Freigabe kommt kein Fehler (Zustand «\(self.skText("la"))», getUserMedia «\(self.skText("gu"))»)") }
            self.warte(1.5)
            self.bild("s3-gesperrt")
            teile.append("getUserMedia sagt «\(self.skText("gu"))», Satz «\(self.skText("wo"))», Tasten \(self.skText("ta"))")
            if !self.skText("wo").contains("nicht freigegeben") { fehler.append("der Satz zur Freigabe fehlt") }
            if !self.skText("ta").contains(" einstellungen ") { fehler.append("in der Mitte steht nicht «Einstellungen»") }
            guard let knopf = self.warteAufTreffer(6, self.label("label == %@", "Einstellungen des iPhones öffnen")) else { throw Abbruch(grund: "«Einstellungen» ist nicht tippbar (\((fehler + teile).joined(separator: "; ")))") }
            knopf.tap()
            let system = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
            let auf: Bool = system.wait(for: .runningForeground, timeout: 15)
            self.warte(3)
            self.skSystemBild("s3-einstellungen")
            if auf {
                let titel: [String] = system.navigationBars.allElementsBoundByIndex.map { $0.identifier }.filter { !$0.isEmpty }
                let mikrofon: Bool = system.descendants(matching: .any).matching(NSPredicate(format: "label IN %@", ["Mikrofon", "Microphone"] as NSArray)).firstMatch.exists
                teile.append("Einstellungen offen, Seite «\(titel.joined(separator: ", "))», Schalter «Mikrofon» \(mikrofon ? "da" : "fehlt")")
                if !mikrofon { fehler.append("die Einstellungen öffnen auf einer Seite ohne «Mikrofon»") }
            } else { fehler.append("die Einstellungen des iPhones öffnen sich nicht") }
            self.app.activate()
            _ = self.app.wait(for: .runningForeground, timeout: 10)
            self.warte(2.5)
            self.bild("s3-zurueck")
            teile.append("nach der Rückkehr «\(self.skText("la"))», Tasten \(self.skText("ta"))")
            if self.skText("la") != "bereit" { fehler.append("nach der Rückkehr ist das Blatt nicht bereit") }
            try self.ruUrteil(fehler, teile)
        }
    }

    private func skZu() throws {
        try skTippeKopf("Schliessen")
        if !warteBis(8, { self.skText("la").isEmpty }) { throw Abbruch(grund: "«Schliessen» schliesst das Blatt nicht") }
        warte(1.5)
    }
    private func skTippeKopf(_ name: String) throws {
        guard let el = warteAufTreffer(8, label("label == %@", name)) else { throw Abbruch(grund: "«\(name)» fehlt oder ist nicht tippbar") }
        el.tap()
    }

    /// 5: schliessen, während es zuhört und während der Bot antwortet; neu öffnen zeigt den richtigen Stand, das Mikrofon ist aus
    private func skSchliessen() throws {
        try skStart("live", film: "s4-schliessen") {
            var fehler: [String] = [], teile: [String] = []
            try self.skTippe("Sprechen")
            guard self.skLage("hoert", 12) else { throw Abbruch(grund: "es hört nicht zu («\(self.skText("la"))»)") }
            _ = self.warteBis(8) { self.skZahl("wn") >= 4 }
            let offen: Int = self.skZahl("mi")
            self.bild("s4-hoert")
            try self.skZu()
            self.bild("s4-hoert-zu")
            teile.append("Mikrofone beim Zuhören \(offen), nach dem Schliessen \(self.skZahl("mi"))")
            if self.skZahl("mi") != 0 { fehler.append("nach dem Schliessen beim Zuhören ist das Mikrofon noch an") }
            try self.skAuf()
            self.bild("s4-hoert-neu")
            teile.append("neu geöffnet: «\(self.skText("la"))», «\(self.skText("wo"))»")
            if self.skText("la") != "bereit" { fehler.append("neu geöffnet ist das Blatt nicht bereit") }
            if self.skZahl("ch") != 0 { fehler.append("das Verworfene ging an den Bot") }
            try self.skTippe("Sprechen")
            _ = self.skLage("hoert", 12)
            _ = self.warteBis(8) { self.skZahl("wn") >= 4 }
            try self.skTippe("Senden")
            guard self.skLage("antwortet", 40) else { throw Abbruch(grund: "der Bot antwortet nicht («\(self.skText("la"))»)") }
            self.bild("s4-antwortet")
            try self.skZu()
            if self.skZahl("mi") != 0 { fehler.append("nach dem Schliessen bei der Antwort ist das Mikrofon an") }
            try self.skAuf()
            let danach: String = self.skText("la")
            self.bild("s4-antwortet-neu")
            teile.append("während der Antwort neu geöffnet: «\(danach)», \(self.skZahl("wn")) Worte")
            if !["antwortet", "fertig"].contains(danach) { fehler.append("neu geöffnet zeigt das Blatt die laufende Antwort nicht («\(danach)»)") }
            if self.skZahl("st") != 0 { fehler.append("Schliessen hat den Bot gestoppt") }
            if !self.skLage("fertig", 60) { fehler.append("die Antwort kommt nicht zu Ende («\(self.skText("la"))»)") }
            self.warte(1.5)
            self.bild("s4-fertig")
            if self.skZahl("mi") != 0 { fehler.append("am Ende ist das Mikrofon noch an") }
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - Runde 830: Zurück ohne Verlauf, offene Wisch-Zeile (Auftrag 29.12.2026, dev 2078521eb)

/// Wege r1 bis r5, nur auf Wunsch. Pendenzen, Sitzungen und frühere Chats sind erfunden, Erledigen und Löschen bleiben in der Sonde.
extension RundgangUITests {

    private func oz(_ k: String) -> Int { ((sonde()["oz"] as? [String: Any])?[k] as? NSNumber)?.intValue ?? -1 }

    /// Bedienbare Zeilen: Nummer in der Liste, Oberkante, Unterkante
    private func ozZeilen() -> [[Int]] {
        let hoehe: Int = Int(app.windows.firstMatch.frame.height)
        let roh: [[NSNumber]] = (sonde()["oz"] as? [String: Any])?["rw"] as? [[NSNumber]] ?? []
        let alle: [[Int]] = roh.map { $0.map { $0.intValue } }
        return alle.filter { $0.count == 3 && $0[1] > 170 && $0[2] < hoehe - 130 }
    }

    private func ozTipp(x: CGFloat, y: CGFloat) {
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)).tap()
        warte(1.2)
    }

    private func ozMitte(_ zeile: [Int]) -> CGFloat { CGFloat(zeile[1] + zeile[2]) / 2 }

    /// Ein Schritt zurück, mit dem Wisch vom linken Rand oder mit «‹»
    private func ozZurueck(_ taste: Bool) throws -> String {
        guard taste else { ruZurueck(); return "Wisch" }
        guard let knopf = warteAufTreffer(8, label("label BEGINSWITH %@", "Zurück")) else { throw Abbruch(grund: "die Taste «‹» fehlt auf \(pfad())") }
        let name: String = knopf.label
        knopf.tap()
        warte(1.5)
        return "Taste «\(name)»"
    }

    /// Ohne Verlauf: Kaltstart über den Link auf die Seite, ein Schritt zurück führt zu «Heute»
    private func ozOhneVerlauf() throws {
        try mitArgumenten(["-RundgangGross", "-RundgangGrossBot"]) {
            try self.neuStarten()
            var bot = ""
            _ = self.warteBis(20) {
                bot = (self.sonde()["gr"] as? [String: Any])?["bot"] as? String ?? ""
                return !bot.isEmpty
            }
            var fehler: [String] = [], teile: [String] = []
            // Die laufende App steht noch unberührt auf ihrer Startseite, dem Chat; der Link kommt von aussen
            let start: String = self.pfad()
            if self.ruLink("/aufgaben") {
                let wie: String = try self.ozZurueck(false)
                _ = self.warteAufPfad("/heute", 5)
                self.bild("r1-todos-laufend")
                teile.append("To-dos über \(start), unberührt, \(wie): nach \(self.pfad())")
                if self.pfad() != "/heute" { fehler.append("To-dos über den unberührten Chat: der Wisch endet auf \(self.pfad()) statt /heute") }
            } else { fehler.append("To-dos: der Link kommt in der laufenden App nicht an") }
            var faelle: [(name: String, ziel: String)] = [("todos", "/aufgaben")]
            if bot.isEmpty { fehler.append("das Testkonto meldet keinen Bot, die Seite des Bots ist nicht geprüft") } else { faelle.append(("bot", "/team/\(bot)")) }
            faelle.append(("pendenzen", "/sitzungen/pendenzen"))
            for fall in faelle {
                for taste in [false, true] {
                    let bildName: String = "r1-\(fall.name)-\(taste ? "taste" : "wisch")"
                    do {
                        try self.oeffne(fall.ziel)
                        self.systemDialogeWeg()
                        self.warte(2)
                        if !taste { self.bild("r1-\(fall.name)") }
                        let wie: String = try self.ozZurueck(taste)
                        _ = self.warteAufPfad("/heute", 5)
                        self.warte(0.8)
                        let ende: String = self.pfad()
                        self.bild(bildName)
                        teile.append("\(fall.name) kalt, \(wie): nach \(ende.hasPrefix("/team/") ? "/team/<Bot>" : ende)")
                        if ende != "/heute" { fehler.append("\(fall.name) nach Kaltstart, \(taste ? "Taste" : "Wisch"): nicht auf Heute") }
                    } catch let a as Abbruch { self.bild(bildName); fehler.append("\(fall.name) \(taste ? "Taste" : "Wisch"): \(a.grund)") }
                }
            }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Mit Verlauf: genau eine Seite zurück. Heute, To-dos, Finanzen; Heute, Nachrichten, Faden; Chat-Liste, Faden des Bots
    private func ozMitVerlauf() throws {
        try neuStarten("/heute")
        systemDialogeWeg()
        p73Wegraeumen()
        warte(1)
        var fehler: [String] = [], teile: [String] = []
        let schritt = { (wo: String, taste: Bool, soll: String) throws -> Void in
            let wie: String = try self.ozZurueck(taste)
            _ = self.warteAufPfad(soll, 5)
            self.warte(0.8)
            teile.append("\(wo), \(wie): nach \(self.pfad())")
            if self.pfad() != soll { fehler.append("\(wo), \(taste ? "Taste" : "Wisch"): endet auf \(self.pfad()) statt \(soll)") }
        }
        guard let todos = warteAufTreffer(15, label("label BEGINSWITH %@", "To-dos"), abY: 300) else { bild("r2-heute"); throw Abbruch(grund: "die Kachel «To-dos» fehlt auf Heute") }
        let reihe: CGFloat = todos.frame.midY
        todos.tap()
        guard warteAufPfad("/aufgaben", 10) else { throw Abbruch(grund: "«To-dos» öffnet nicht") }
        warte(1.5)
        if ruLink("/finanzen") {
            try schritt("Finanzen aus To-dos", false, "/aufgaben")
            bild("r2-todos")
        } else { fehler.append("/finanzen öffnet nicht in der laufenden App") }
        if pfad() != "/aufgaben" { try neuStarten("/aufgaben") } else { try schritt("To-dos aus Heute", true, "/heute"); bild("r2-heute") }
        if pfad() != "/heute" { try neuStarten("/heute"); p73Wegraeumen(); warte(1) }

        // Heute, Nachrichten, Faden: die Kachel liegt rechts ausserhalb der Reihe
        ruZug(x: 330, y: reihe, dx: -260, tempo: 500)
        if let kachel = treffbar(label("label BEGINSWITH %@", "Nachrichten"), abY: 300) {
            kachel.tap()
            if warteAufPfad("/dashboard/chat", 10) {
                warte(2)
                bild("r2-nachrichten")
                let hoehe: CGFloat = app.windows.firstMatch.frame.height
                let kandidaten: [XCUIElement] = app.buttons.allElementsBoundByIndex + app.links.allElementsBoundByIndex
                let faden = kandidaten.first(where: { $0.exists && $0.isHittable && $0.frame.width > 250 && $0.frame.minY > 150 && $0.frame.maxY < hoehe - 110 })
                if let faden {
                    let name: String = faden.label
                    faden.tap()
                    warte(2.5)
                    bild("r2-faden")
                    ruZurueck()
                    warte(1)
                    bild("r2-faden-zurueck")
                    let wieder: Bool = treffbar(label("label == %@", name)) != nil
                    teile.append("Faden in Nachrichten, Wisch: nach \(pfad()), Liste \(wieder ? "wieder da" : "nicht gefunden")")
                    if pfad() != "/dashboard/chat" { fehler.append("aus dem Faden führt der Wisch nach \(pfad()) statt zur Liste der Nachrichten") }
                } else { teile.append("Nachrichten: das Testkonto zeigt keinen Faden, nicht geprüft") }
                if pfad() == "/dashboard/chat" { try schritt("Nachrichten aus Heute", true, "/heute") }
            } else { fehler.append("«Nachrichten» öffnet nicht (Pfad \(pfad()))") }
        } else { bild("r2-nachrichten"); teile.append("die Kachel «Nachrichten» ist nicht zu sehen, nicht geprüft") }

        if pfad() != "/heute" { try neuStarten("/heute"); p73Wegraeumen(); warte(1) }
        let chat = tabKnopf("Chat")
        if chat.waitForExistence(timeout: 10) {
            chat.tap()
            _ = warteAufPfad("/team", 10)
            warte(1.5)
            for taste in [true, false] where pfad() == "/team" {
                guard let zeile = warteAufTreffer(10, label("label BEGINSWITH %@", "SPACE Bot"), abY: 110) else { fehler.append("«SPACE Bot» fehlt in der Chat-Liste"); break }
                zeile.tap()
                guard warteAufPfad("/chat", 10) else { fehler.append("der Faden des SPACE Bot öffnet nicht"); break }
                warte(2)
                try schritt("Faden des Bots", taste, "/team")
                bild(taste ? "r2-bot-taste" : "r2-bot-wisch")
            }
        } else { fehler.append("Tab «Chat» fehlt") }
        try ruUrteil(fehler, teile)
    }

    /// Eine Liste mit Wisch-Zeilen: andere Zeile wischen, rollen, Taste, danach Tipp auf eine andere Zeile (erster schliesst, zweiter öffnet)
    private func ozListe(_ nr: String, nachRechts: Bool, taste: () -> Bool, geoeffnet: () -> Bool) throws {
        let breite: CGFloat = app.windows.firstMatch.frame.width
        guard warteBis(20, { self.ozZeilen().count >= 4 }) else { bild("\(nr)-offen"); throw Abbruch(grund: "die nachgestellten Zeilen fehlen (\(ozZeilen().count) bedienbar, \(oz("zn")) im Ganzen, Pfad \(pfad()))") }
        warte(1)
        let film = rrFilmAn("\(nr)-wisch")
        defer { rrFilmAus("\(nr)-wisch") }
        var fehler: [String] = [], teile: [String] = []
        let wische = { (zeile: [Int]) -> Void in
            self.ruZug(x: nachRechts ? 120 : breite * 0.7, y: self.ozMitte(zeile), dx: nachRechts ? 90 : -110, tempo: 250)
        }
        // Eine zweite Zeile wischen: die erste schliesst
        var z: [[Int]] = ozZeilen()
        wische(z[0])
        bild("\(nr)-offen")
        if oz("of") != 1 || oz("ix") != z[0][0] { throw Abbruch(grund: "nach kurzem Wischen steht die Zeile nicht offen (\(oz("of")) offen)") }
        wische(z[1])
        bild("\(nr)-zweite")
        teile.append("zweite Zeile gewischt: \(oz("of")) offen, Nummer \(oz("ix") + 1)")
        if oz("of") != 1 || oz("ix") != z[1][0] { fehler.append("nach dem Wischen einer anderen Zeile stehen \(oz("of")) offen statt nur der zweiten") }
        // Rollen schliesst
        if oz("of") == 0 { wische(z[1]) }
        ruZug(x: breite / 2, y: ozMitte(z[3]), dx: 0, dy: -120, tempo: 400)
        bild("\(nr)-gerollt")
        teile.append("gerollt: \(oz("of")) offen")
        if oz("of") != 0 { fehler.append("Rollen schliesst die offene Zeile nicht") }
        if geoeffnet() { fehler.append("Rollen öffnet eine Zeile") }
        // Die Taste unter der offenen Zeile
        z = ozZeilen()
        guard z.count >= 4 else { throw Abbruch(grund: "nach dem Rollen sind nur \(z.count) Zeilen bedienbar (\((fehler + teile).joined(separator: "; ")))") }
        wische(z[0])
        ozTipp(x: nachRechts ? 45 : breite - 60, y: ozMitte(z[0]))
        let getan: Bool = taste()
        bild("\(nr)-taste")
        teile.append("Taste unter der Zeile: \(getan ? "wirkt" : "wirkt nicht")")
        if !getan { fehler.append("die Taste unter der offenen Zeile wirkt nicht") }
        // Tipp auf eine andere Zeile
        warte(1.5)
        z = ozZeilen()
        guard z.count >= 3 else { throw Abbruch(grund: "nach der Taste sind nur \(z.count) Zeilen bedienbar (\((fehler + teile).joined(separator: "; ")))") }
        wische(z[0])
        if oz("of") != 1 { fehler.append("vor dem Tipp steht keine Zeile offen") }
        ozTipp(x: 110, y: ozMitte(z[1]))
        let frueh: Bool = geoeffnet()
        bild("\(nr)-tipp-eins")
        teile.append("erster Tipp auf die andere: \(oz("of")) offen, \(frueh ? "geöffnet" : "nichts geöffnet")")
        if frueh { fehler.append("der erste Tipp öffnet die andere Zeile") } else {
            if oz("of") != 0 { fehler.append("der erste Tipp schliesst die offene Zeile nicht") }
            ozTipp(x: 110, y: ozMitte(z[1]))
            let auf: Bool = warteBis(8) { geoeffnet() }
            warte(1)
            bild("\(nr)-tipp-zwei")
            teile.append("zweiter Tipp: \(auf ? "geöffnet" : "nicht geöffnet")")
            if !auf { fehler.append("der zweite Tipp öffnet die Zeile nicht") }
        }
        if !film { teile.append("Film lief nicht an") }
        try ruUrteil(fehler, teile)
    }

    private func ozPendenzen() throws {
        try mitArgumenten(["-RundgangRunde", "-RundgangOffen"]) {
            try self.neuStarten()
            try self.rrGehe("/sitzungen/pendenzen")
            try self.ozListe("r3", nachRechts: true, taste: { self.warteBis(12) { self.ru("er") == 1 } }, geoeffnet: { self.oz("bl") == 1 })
        }
    }

    private func ozSitzungen() throws {
        try mitArgumenten(["-RundgangOffen", "-RundgangOffenSitzungen"]) {
            try self.neuStarten()
            try self.rrGehe("/sitzungen")
            let taste = { () -> Bool in self.warteBis(8) { self.oz("zn") == 13 } }
            try self.ozListe("r4", nachRechts: false, taste: taste, geoeffnet: { self.pfad().hasPrefix("/sitzungen/") })
        }
    }

    private func ozChats() throws {
        try mitArgumenten(["-RundgangZug", "-RundgangZugChats", "-RundgangOffen"]) {
            try self.neuStarten()
            try self.rrGehe("/chat")
            guard let kapsel = self.warteAufTreffer(20, self.label("label BEGINSWITH %@", "SPACE Bot")) else { throw Abbruch(grund: "Kapsel «SPACE Bot» fehlt") }
            kapsel.tap()
            guard let frueher = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "Frühere Chats")) else { self.bild("r5-offen"); throw Abbruch(grund: "«Frühere Chats» fehlt im Blatt des Bots") }
            frueher.tap()
            let taste = { () -> Bool in self.warteBis(8) { self.oz("zn") == 13 } }
            try self.ozListe("r5", nachRechts: false, taste: taste, geoeffnet: { self.oz("zn") == 0 })
        }
    }
}

// MARK: - Knöpfe und Tabelle in einer Antwort, «‹» und Titel (Auftrag 30.12.2026, ab dev ef4dd0d3e)

/// Wege b1 bis b3, nur auf Wunsch. Die Antworten gibt die Sonde fest («Fall taten», «Fall tabelle»), kein Modell läuft.
extension RundgangUITests {

    private func tb() -> [String: Any] { sonde()["tb"] as? [String: Any] ?? [:] }
    private func tbZahl(_ k: String) -> Int { (tb()[k] as? NSNumber)?.intValue ?? -1 }
    private func tbLage(_ k: String) -> [Int]? {
        let l: [Int] = (tb()[k] as? [NSNumber])?.map { $0.intValue } ?? []
        return l.count == 4 ? l : nil
    }

    /// Im Chat die feste Antwort holen
    private func tbAntwort(_ fall: String) throws {
        try neuStarten("/chat")
        warte(2)
        p73Wegraeumen()
        let vorher: Int = zahl("an") ?? 0
        let eingabe = feld(Name.eingabe)
        try tippe(eingabe, "Eingabefeld im Chat", sekunden: 20)
        try warteAufTastatur("Eingabefeld im Chat")
        eingabe.typeText("Rundgang Fall \(fall)")
        try tippe(element(Name.senden, typ: .button, in: web), "Knopf Senden")
        guard warteBis(8, { (self.zahl("an") ?? 0) > vorher }) else { throw Abbruch(grund: "die feste Antwort kam nicht") }
        _ = warteBis(20) { self.zahl("al") == 0 }
        // Am linken Rand tippen: weiter innen träfe es vielleicht einen Knopf der Antwort
        if app.keyboards.firstMatch.exists { kmPunkt(4, 190); _ = warteBis(3) { !self.app.keyboards.firstMatch.exists } }
        warte(1.5)
    }

    private func tbKnoepfe() throws {
        try mitArgumenten(["-RundgangTabelle"]) {
            try self.tbAntwort("taten")
            var fehler: [String] = [], teile: [String] = ["Antwort nachgestellt"]
            let knoepfe = { () -> [[String: Any]] in self.tb()["kn"] as? [[String: Any]] ?? [] }
            guard self.warteBis(10, { knoepfe().count >= 5 }) else { self.bild("b1-knoepfe"); throw Abbruch(grund: "\(knoepfe().count) statt fünf Knöpfe in der Antwort") }
            self.warte(1)
            self.bild("b1-knoepfe")
            for k in knoepfe() {
                let name: String = k["t"] as? String ?? "?"
                let l: [Int] = (k["l"] as? [NSNumber])?.map { $0.intValue } ?? []
                guard l.count == 4 else { continue }
                let schrift: Double = (k["s"] as? NSNumber)?.doubleValue ?? 0
                teile.append("«\(name)» \(l[3] - l[2]) mal \(l[1] - l[0]), Schrift \(schrift), Text \(k["f"] as? String ?? "?") auf \(k["h"] as? String ?? "?")")
                if l[1] - l[0] < 44 { fehler.append("«\(name)» ist nur \(l[1] - l[0]) hoch") }
                if l[2] < 0 || l[3] > Int(self.app.windows.firstMatch.frame.width) { fehler.append("«\(name)» ragt aus dem Bild") }
                if (k["g"] as? NSNumber)?.intValue != 1 { fehler.append("«\(name)» hat keine Kante und keinen Schatten") }
            }
            // Ein Tipp: die Sonde beantwortet ihn leer, kein Modell läuft. Danach darf kein Ring stehen
            let sichtbar: [Int]? = knoepfe().compactMap { (k: [String: Any]) -> [Int]? in
                let l: [Int] = (k["l"] as? [NSNumber])?.map { $0.intValue } ?? []
                return l.count == 4 && l[0] > 130 && l[1] < 700 && (k["t"] as? String) == "Termin prüfen" ? l : nil
            }.first
            if let l = sichtbar {
                self.kmTippe(l)
                self.warte(0.3)
                self.bild("b1-nach-tipp")
                self.warte(1.5)
                self.bild("b1-nach-tipp-2s")
                let ringe: [String] = knoepfe().filter { ($0["r"] as? NSNumber)?.intValue == 1 }.map { $0["t"] as? String ?? "?" }
                if !ringe.isEmpty { fehler.append("nach dem Tippen steht ein Ring um «\(ringe.joined(separator: "», «"))»") }
            } else { fehler.append("«Termin prüfen» steht nicht frei im Bild, nicht getippt"); self.bild("b1-nach-tipp"); self.bild("b1-nach-tipp-2s") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Kopf des Tabellen-Blatts: kein Knopf auf dem Titel, der Titel ganz und frei (im alten Vollbild lag der runde Knopf darauf)
    private func tbKopf(_ teile: inout [String]) -> [String] {
        let titel: [String: Any] = tb()["tt"] as? [String: Any] ?? [:]
        let l: [Int] = (titel["l"] as? [NSNumber])?.map { $0.intValue } ?? []
        guard l.count == 4 else { return ["der Titel des Blatts fehlt"] }
        teile.append("Titel «\(titel["t"] as? String ?? "?")» \(l[0]) bis \(l[1]), \(l[2]) bis \(l[3]) breit")
        var fehler: [String] = []
        for k in tb()["bk"] as? [[String: Any]] ?? [] {
            let b: [Int] = (k["l"] as? [NSNumber])?.map { $0.intValue } ?? []
            guard b.count == 4 else { continue }
            let name: String = k["n"] as? String ?? "?"
            teile.append("«\(name)» \(b[2]) bis \(b[3])")
            if b[2] < l[3] - 1, b[3] > l[2] + 1, b[0] < l[1] - 1, b[1] > l[0] + 1 { fehler.append("«\(name)» liegt auf dem Titel") }
        }
        if (titel["ab"] as? NSNumber)?.intValue != 0 { fehler.append("der Titel ist abgeschnitten") }
        if (titel["g"] as? NSNumber)?.intValue != 1 { fehler.append("der Titel ist verdeckt") }
        return fehler
    }

    private func tbTabelle(gross: Bool) throws {
        let bilder: String = gross ? "b2-gross" : "b2"
        defer { if gross { _ = grStelle("large") } }
        if gross { guard grStelle("accessibility-extra-extra-extra-large") else { throw Abbruch(grund: "Textgrösse liess sich nicht stellen") } }
        try mitArgumenten(["-RundgangTabelle"]) {
            try self.tbAntwort("tabelle")
            var fehler: [String] = [], teile: [String] = ["Antwort nachgestellt"]
            guard self.warteBis(10, { self.tbZahl("ze") >= 18 }) else { self.bild("\(bilder)-karten"); throw Abbruch(grund: "die Tabelle steht nicht in der Antwort (\(self.tbZahl("ze")) Zeilen)") }
            if self.tbZahl("ka") != 1 { fehler.append("keine Karte je Zeile") }
            if self.tbZahl("br") != 0 { fehler.append("\(self.tbZahl("br")) Felder sind abgeschnitten oder ragen aus dem Bild") }
            // Am Handy steht seit 44f88c0f2 (30.12.2026) «Als Tabelle ansehen» unter einer Tabelle mit mehr als drei Spalten, vorher «Tabelle vergrössern» darüber
            guard self.warteBis(6, { self.tbLage("gr") != nil }) else { self.bild("\(bilder)-karten"); throw Abbruch(grund: "weder «Als Tabelle ansehen» noch «Tabelle vergrössern» steht an der Tabelle (\(self.tbZahl("ze")) Zeilen, 5 Spalten)") }
            let frei = { () -> Bool in self.tbZahl("gf") == 1 && (self.tbLage("gr").map { $0[0] > 130 } ?? false) }
            for _ in 0..<(gross ? 45 : 25) where !frei() {
                guard let oben: Int = self.tbLage("gr")?[0] else { break }
                let weg: CGFloat = CGFloat(max(-330, min(330, 400 - oben)))
                self.ruZug(x: 200, y: weg > 0 ? 240 : 580, dx: 0, dy: abs(weg) < 60 ? (weg < 0 ? -60 : 60) : weg, tempo: 900, halten: 0.25)
            }
            self.warte(1)
            self.bild("\(bilder)-karten")
            let knopf: String = self.tb()["gn"] as? String ?? "?"
            guard frei(), let g = self.tbLage("gr") else { throw Abbruch(grund: "«\(knopf)» kommt nicht frei ins Bild (zuletzt \(self.tbLage("gr").map { "bei \($0[0])" } ?? "nicht in der Seite"))") }
            teile.append("Knopf «\(knopf)» bei \(g[0]) bis \(g[1])")
            let film: Bool = gross || self.rrFilmAn("b2-tabelle")
            defer { if !gross { self.rrFilmAus("b2-tabelle") } }
            if !film { teile.append("Film lief nicht an") }
            self.kmTippe(g)
            let offen = { () -> Bool in self.tbZahl("bo") == 1 }
            guard self.warteBis(8, offen) else { self.bild("\(bilder)-blatt"); throw Abbruch(grund: "ein Tipp öffnet kein Blatt") }
            self.warte(1.5)
            self.bild("\(bilder)-blatt")
            guard let blatt = self.tbLage("bl"), let feld = self.tbLage("sc") else { throw Abbruch(grund: "das Blatt ist nicht messbar") }
            teile.append("Blatt \(blatt[0]) bis \(blatt[1]), Inhalt rollt \(self.tbZahl("sh")) nach unten und \(self.tbZahl("sw")) zur Seite")
            fehler += self.tbKopf(&teile)
            if blatt[0] < 54 { fehler.append("das Blatt ragt unter die Statusleiste (\(blatt[0]))") }
            if self.tbZahl("ri") == 1 { fehler.append("im Blatt steht ein Ring um einen Knopf") }
            // Bei grösster Schrift zählen Karten und Kopf; das Rollen prüft der andere Weg
            if gross { try self.ruUrteil(fehler, teile) }
            let mitte: CGFloat = CGFloat(feld[0] + feld[1]) / 2
            // Seitwärts: die erste Spalte steht
            if self.tbZahl("sw") > 20, let erste = self.tbLage("z1") {
                self.ruZug(x: 300, y: mitte, dx: -200, tempo: 500)
                self.bild("b2-seitwaerts")
                teile.append("seitwärts gerollt \(self.tbZahl("sl"))")
                if self.tbZahl("sl") < 20 { fehler.append("die Tabelle rollt nicht seitwärts") }
                if let jetzt = self.tbLage("z1"), abs(jetzt[2] - erste[2]) > 2 { fehler.append("die erste Spalte rollt mit") }
            } else { teile.append("nichts zum seitwärts Rollen"); self.bild("b2-seitwaerts") }
            // Hinunter, ein Stück zurück, dann mit einem Schwung bis zum Anfang: das Blatt bleibt offen
            if self.tbZahl("sh") > 60 {
                let zuege: [(name: String, dy: CGFloat, tempo: CGFloat)] = [("hinunter", -260, 500), ("zurück", 60, 300), ("Schwung zum Anfang", 280, 1800)]
                for (name, dy, tempo) in zuege where offen() {
                    self.ruZug(x: 200, y: dy < 0 ? mitte + 130 : mitte - 130, dx: 0, dy: dy, tempo: tempo, halten: 0)
                    teile.append("\(name): Stand \(self.tbZahl("st"))")
                    if name == "hinunter" {
                        self.bild("b2-gerollt")
                        if self.tbZahl("st") < 40 { fehler.append("die Tabelle rollt nicht nach unten") }
                    }
                    if !offen() { fehler.append("«\(name)» schliesst das Blatt") }
                }
            } else { fehler.append("die Tabelle ist im Blatt nicht höher als ihr Platz, Rollen nicht geprüft"); self.bild("b2-gerollt") }
            self.bild("b2-nach-rollen")
            // Am Anfang nach unten ziehen darf es schliessen: nur festhalten
            if offen() {
                for _ in 0..<4 where self.tbZahl("st") > 0 { self.ruZug(x: 200, y: mitte - 60, dx: 0, dy: 90, tempo: 300) }
                if offen(), self.tbZahl("st") <= 0 {
                    self.ruZug(x: 200, y: CGFloat(feld[0]) + 60, dx: 0, dy: 400, tempo: 900, halten: 0)
                    let zu: Bool = self.warteBis(4) { !offen() }
                    teile.append("am Anfang nach unten gezogen: Blatt \(zu ? "zu" : "bleibt offen")")
                } else { teile.append("Anfang nicht erreicht oder Blatt schon zu (Stand \(self.tbZahl("st")))") }
            }
            self.warte(1)
            self.bild("b2-nach-zug")
            if offen(), let zu = self.treffbar(self.label("label == %@", "Schliessen")) {
                zu.tap()
                if !self.warteBis(6, { !offen() }) { fehler.append("«✕» schliesst das Blatt nicht") }
            }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// «‹» oben links, ob von iOS oder der Seite, über keinem Titel
    private func tbTitel() throws {
        try mitArgumenten(["-RundgangTabelle"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = []
            for (pfad, name) in [("/chat", "chat"), ("/projekte", "projekte"), ("/papierkorb", "papierkorb"), ("/calendar", "kalender"), ("/mail", "mail"), ("/aufgaben", "todos"), ("/dashboard/chat", "nachrichten")] {
                try self.rrGehe(pfad)
                self.warte(3)
                self.bild("b3-\(name)")
                let system: [[Int]] = self.app.buttons.matching(self.label("label BEGINSWITH %@", "Zurück")).allElementsBoundByIndex
                    .filter { $0.exists && $0.isHittable && $0.frame.minY < 220 }
                    .map { [Int($0.frame.minY), Int($0.frame.maxY), Int($0.frame.minX), Int($0.frame.maxX)] }
                let seite: [[Int]] = ((self.tb()["zu"] as? [[NSNumber]]) ?? []).map { $0.map { $0.intValue } }
                let pfeile: [[Int]] = (system + seite).filter { $0.count == 4 }
                let titel: [[String: Any]] = self.tb()["ti"] as? [[String: Any]] ?? []
                teile.append("\(name): \(pfeile.isEmpty ? "kein «‹»" : "«‹»"), Titel \(titel.compactMap { $0["t"] as? String }.joined(separator: ", "))")
                for t in titel {
                    let l: [Int] = (t["l"] as? [NSNumber])?.map { $0.intValue } ?? []
                    guard l.count == 4 else { continue }
                    if pfeile.contains(where: { $0[2] < l[3] - 1 && $0[3] > l[2] + 1 && $0[0] < l[1] - 1 && $0[1] > l[0] + 1 }) { fehler.append("\(name): «‹» liegt auf «\(t["t"] as? String ?? "?")»") }
                }
            }
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - Kante neben der Tastatur (Auftrag 29.12.2026, Zweig handy-tastatur-kante)

/// Wege t1 bis t4, nur auf Wunsch: Seite hinter der offenen Tastatur, letzte Zeile darüber, Film vom Öffnen und Schliessen.
/// Die Ecken der Tastatur werden aus den Bildern in voller Auflösung ausgeschnitten. Mails und Pendenzen sind erfunden.
extension RundgangUITests {

    private func kt(_ k: String) -> [Int]? {
        guard let l = (sonde()["kt"] as? [String: Any])?[k] as? [NSNumber] else { return nil }
        return l.map { $0.intValue }
    }

    /// Oberkante der Tastatur mit der Vorschlagsleiste; XCUITest nennt nur den Teil darunter (44 pt)
    private func ktTastatur() -> Int { Int(app.keyboards.firstMatch.frame.minY.rounded()) - 44 }

    /// Bis ans Ende rollen und den Abstand der letzten Zeile zu `bis` (Tastatur oder Feld) nennen
    private func ktEnde(_ wo: String, _ was: String, bis: () -> Int, _ teile: inout [String]) -> String? {
        let breite: CGFloat = app.windows.firstMatch.frame.width
        guard let anfang = kt(was) else { return "\(wo): keine Zeile gemessen" }
        var stand: [Int] = anfang
        for _ in 0..<16 where stand.count == 3 && stand[2] > 1 {
            ruZug(x: breite - 40, y: CGFloat(bis() - 60), dx: 0, dy: -230, tempo: 900, halten: 0.1)
            stand = kt(was) ?? stand
            if !app.keyboards.firstMatch.exists { return "\(wo): beim Rollen geht die Tastatur zu" }
        }
        warte(1)
        stand = kt(was) ?? stand
        let luft: Int = bis() - stand[1]
        teile.append("\(wo): \(stand[0]) Zeilen, Rest \(stand[2]) px, letzte Zeile bis \(stand[1]), Abstand \(luft) pt")
        if stand[2] > 1 { return "\(wo): das Ende ist nach 16 Zügen nicht erreicht" }
        return luft < 0 ? "\(wo): die letzte Zeile liegt \(-luft) pt zu tief" : nil
    }

    /// Film: Feld antippen, Tastatur steht, Tastatur zu
    private func ktFilm(_ name: String, auf: () throws -> Void, zu: () -> Void, _ teile: inout [String]) throws {
        let film = rrFilmAn(name)
        defer { rrFilmAus(name) }
        warte(0.8)
        try auf()
        guard app.keyboards.firstMatch.waitForExistence(timeout: 12) else { throw Abbruch(grund: "\(name): die Tastatur kommt nicht") }
        warte(2.5)
        zu()
        _ = warteBis(6) { !self.app.keyboards.firstMatch.exists }
        warte(1.5)
        if app.keyboards.firstMatch.exists { teile.append("die Tastatur ging im Film nicht zu") }
        if !film { teile.append("Film lief nicht an") }
    }

    private func ktChat() throws {
        try mitArgumenten(["-RundgangKante"]) {
            try self.neuStarten()
            try self.rrGehe("/chat")
            var fehler: [String] = [], teile: [String] = []
            guard self.warteBis(25, { (self.kt("ch")?.first ?? 0) > 1 }) else { throw Abbruch(grund: "der Faden zeigt keine Nachrichten") }
            let eingabe = self.feld(Name.eingabe)
            try self.ktFilm("t1-chat", auf: { try self.tippe(eingabe, "Eingabefeld im Chat", sekunden: 20) }, zu: { self.tastaturZuOhneRollen() }, &teile)
            try self.tippe(eingabe, "Eingabefeld im Chat")
            try self.warteAufTastatur("Eingabefeld im Chat")
            self.warte(3)
            self.bild("t1-chat-leer")
            if let f = self.ktEnde("Chat, Abstand zum Feld", "ch", bis: { self.kt("ce")?.first ?? -1 }, &teile) { fehler.append(f) }
            self.app.typeText("Eine Zeile zur Probe")
            self.warte(1.5)
            self.bild("t1-chat-eine-zeile")
            self.app.typeText(" und noch mehr Text" + String(repeating: ", damit das Feld weiter waechst", count: 9))
            self.warte(2)
            self.bild("t1-chat-acht-zeilen")
            if let feld = self.kt("ce"), feld.count == 2 {
                teile.append("Feld mit langem Text \(feld[1] - feld[0]) pt hoch, Unterkante \(self.ktTastatur() - feld[1]) pt über der Tastatur")
                if feld[1] > self.ktTastatur() + 1 { fehler.append("das Feld liegt unter der Tastatur") }
            }
            // Der Text im Feld bleibt nicht stehen: der nächste Weg beginnt leer
            let wert: String = eingabe.value as? String ?? ""
            self.app.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: wert.count))
            self.ruZug(x: self.app.windows.firstMatch.frame.width - 40, y: 260, dx: 0, dy: 130, tempo: 500)
            self.bild("t1-chat-gerollt")
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Die Mail-Suche öffnen: Lupe im Kopf (Mail-Welle) oder Feld «In Mail suchen» in der Seite (Stände davor), auch wenn sie schon offen ist
    private func ktMailSuche() throws {
        if let lupe = warteAufTreffer(3, label("label == %@", "Mail durchsuchen")) { lupe.tap(); return }
        if let el = textEingaben().first(where: { $0.frame.midY < 230 && $0.frame.width > 60 && $0.isHittable }) { el.tap(); return }
        guard let zeile = warteAufTreffer(6, label("label BEGINSWITH %@", "In Mail suchen")) else { throw Abbruch(grund: "die Suche der Mail-Liste fehlt") }
        zeile.tap()
    }

    private func ktMail() throws {
        try weStart("suche", ["-RundgangKante"]) {
            var fehler: [String] = [], teile: [String] = []
            let auf = { () throws -> Void in try self.ktMailSuche() }
            try self.ktFilm("t2-mail", auf: auf, zu: { self.app.typeText("\n") }, &teile)
            if !self.app.keyboards.firstMatch.exists { try auf() }
            try self.warteAufTastatur("Mail-Suche")
            self.app.typeText("erfunden")
            self.warte(1.5)
            self.bild("t2-mail-suche")
            if let f = self.ktEnde("Mail-Suche", "ml", bis: { self.ktTastatur() }, &teile) { fehler.append(f) }
            self.bild("t2-mail-ende")
            try self.ruUrteil(fehler, teile)
        }
    }

    private func ktTodo() throws {
        try mitArgumenten(["-RundgangKante"]) {
            try self.neuStarten()
            try self.rrGehe("/aufgaben")
            self.warte(1.5)
            var fehler: [String] = [], teile: [String] = []
            var mitBild: Bool = false
            let auf = { () throws -> Void in
                try self.tippe(self.element("Neues To-do", in: self.app), "Knopf Neues To-do", sekunden: 12)
                // iOS 26: die Tastatur blitzt auf und geht wieder zu. Drei Sekunden zusehen, ob sie von selbst kommt und bleibt
                var kam: Bool = false
                let ende: Date = Date().addingTimeInterval(3)
                while Date() < ende { if self.app.keyboards.firstMatch.exists { kam = true }; self.warte(0.15) }
                let steht: Bool = self.app.keyboards.firstMatch.exists
                teile.append("Tastatur von selbst: " + (steht ? "ja, sie steht" : kam ? "kam kurz und ging wieder zu" : "nein"))
                if mitBild { self.bild("t3-todo-von-selbst") }
                // Das Blatt öffnet ohne Tastatur: ins Feld tippen
                if !self.app.keyboards.firstMatch.exists, let el = self.textEingaben().first(where: { $0.frame.width > 100 && $0.isHittable }) { el.tap() }
            }
            let zu = { () -> Void in
                if let el = self.blattKopf() ?? self.treffbar(NSPredicate(format: "label IN %@", Name.schliessen as NSArray)) { el.tap() }
            }
            var filmTeile: [String] = []
            try self.ktFilm("t3-todo", auf: auf, zu: zu, &filmTeile)
            teile += filmTeile
            mitBild = true
            try auf()
            try self.warteAufTastatur("«Neues To-do»")
            self.warte(2.5)
            self.bild("t3-todo")
            if let blatt = self.kt("bl"), blatt.count == 3 {
                let luft: Int = self.ktTastatur() - blatt[1]
                teile.append("Unterkante des Blatts \(luft) pt über der Tastatur")
            }
            if let feld = self.kt("fe"), feld.count == 2 {
                teile.append("Feld bis \(feld[1]), Tastatur ab \(self.ktTastatur())")
                if feld[1] > self.ktTastatur() { fehler.append("das Feld liegt unter der Tastatur") }
            }
            zu()
            try self.ruUrteil(fehler, teile)
        }
    }

    private func ktPendenzen() throws {
        try ruRunde(["-RundgangKante"]) {
            try self.rrGehe("/sitzungen/pendenzen")
            guard self.warteBis(25, { (self.kt("pz")?.first ?? 0) > 5 }) else { throw Abbruch(grund: "die nachgestellten Pendenzen fehlen") }
            self.warte(1)
            var fehler: [String] = [], teile: [String] = []
            let auf = { () throws -> Void in try self.tippe(self.feld("Pendenzen suchen"), "Suchfeld der Pendenzen") }
            try self.ktFilm("t4-pendenzen", auf: auf, zu: { self.app.typeText("\n"); self.rrTastaturZu() }, &teile)
            if !self.app.keyboards.firstMatch.exists { try auf() }
            try self.warteAufTastatur("Suchfeld der Pendenzen")
            self.app.typeText("erfunden")
            self.warte(2)
            self.bild("t4-pendenzen")
            if let f = self.ktEnde("Pendenzen", "pz", bis: { self.ktTastatur() }, &teile) { fehler.append(f) }
            self.bild("t4-pendenzen-ende")
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - Datumswähler am Handy (Auftrag 29.12.2026, Zweig datepicker-handy)

/// Wege d1 bis d3, nur auf Wunsch: Kalender von «Senden am» in zwei Lagen und im Steno-Blatt, je mit offener und geschlossener
/// Tastatur. Nichts wird gesendet, eingeplant oder eingeladen.
extension RundgangUITests {

    private func dp() -> [String: Any] { (sonde()["kt"] as? [String: Any])?["dp"] as? [String: Any] ?? [:] }
    private func dpText(_ k: String) -> String { dp()[k] as? String ?? "" }
    private func dpZahlen(_ k: String) -> [Int]? {
        guard let l = dp()[k] as? [NSNumber] else { return nil }
        return l.map { $0.intValue }
    }

    /// Lage eines schwebenden Fensters zwischen Statusleiste und Tastatur (oder unterem Rand)
    private func dpLage(_ wo: String, _ k: String, _ teile: inout [String]) -> [String] {
        guard let f = dpZahlen(k), f.count == 4 else { return ["\(wo): nicht offen"] }
        let raum: [Int] = dpZahlen("ra") ?? [0, 874]
        let offen: Bool = app.keyboards.firstMatch.exists
        let unten: Int = offen ? ktTastatur() : raum[1]
        let oben: Int = max(raum[0], 54)
        teile.append("\(wo): \(f[0]) bis \(f[1]) pt, \(f[0] - oben) unter der Statusleiste, \(unten - f[1]) über \(offen ? "der Tastatur" : "dem unteren Rand")")
        var fehler: [String] = []
        if f[0] < oben { fehler.append("\(wo): ragt \(oben - f[0]) pt unter die Statusleiste") }
        if f[1] > unten { fehler.append("\(wo): ragt \(f[1] - unten) pt unter \(offen ? "die Tastatur" : "den unteren Rand")") }
        if f[2] < 0 || f[3] > Int(app.windows.firstMatch.frame.width) { fehler.append("\(wo): ragt seitlich hinaus") }
        return fehler
    }

    /// Auf eine freie Stelle neben dem Kalender tippen
    private func dpZu() {
        guard let f = dpZahlen("ka"), f.count == 4 else { return }
        let y: Int = f[0] > 150 ? f[0] - 14 : f[1] + 14
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 60, dy: CGFloat(y))).tap()
        _ = warteBis(4) { self.dpZahlen("ka") == nil }
        warte(0.6)
    }

    /// Kalender öffnen, messen, blättern; `name` für die Bilder
    private func dpPruefe(_ name: String, _ wo: String, _ ausloeser: NSPredicate, blaettern: Bool, _ teile: inout [String]) -> [String] {
        guard let el = warteAufTreffer(6, ausloeser) else { return ["\(wo): das Datumsfeld ist nicht zu sehen oder nicht tippbar"] }
        let tastatur: Bool = app.keyboards.firstMatch.exists
        teile.append("\(wo): Feld bei \(Int(el.frame.midY)) pt, Tastatur vorher \(tastatur ? "offen" : "zu")")
        el.tap()
        guard warteBis(6, { self.dpZahlen("ka") != nil }) else { return ["\(wo): der Kalender öffnet nicht"] }
        warte(1.2)
        bild(name)
        var fehler: [String] = dpLage(wo, "ka", &teile)
        if (dp()["ro"] as? NSNumber)?.intValue == 1 { teile.append("\(wo): der Kalender rollt in sich") }
        if let t = dpZahlen("ta"), t.count == 3 {
            teile.append("\(wo): \(t[1]) von \(t[0]) Tagen gesperrt")
            if t[2] > 0 { fehler.append("\(wo): \(t[2]) vergangene Tage sind wählbar") }
        }
        guard blaettern else { return fehler }
        let erst: String = dpText("mo")
        if let vor = treffbar(label("label == %@", "Nächster Monat")) { vor.tap(); warte(0.8) } else { fehler.append("\(wo): «Nächster Monat» ist nicht tippbar") }
        let zweit: String = dpText("mo")
        bild(name + "-naechster")
        fehler += dpLage(wo + ", nächster Monat", "ka", &teile)
        if let rueck = treffbar(label("label == %@", "Vorheriger Monat")) { rueck.tap(); warte(0.8) } else { fehler.append("\(wo): «Vorheriger Monat» ist nicht tippbar") }
        let dritt: String = dpText("mo")
        teile.append("\(wo): \(erst), \(zweit), \(dritt)")
        if erst == zweit { fehler.append("\(wo): «Nächster Monat» blättert nicht") }
        if dritt != erst { fehler.append("\(wo): zurück blättern geht nicht") }
        return fehler
    }

    /// Stundenliste öffnen, messen, zweite sichtbare Zeile wählen
    private func dpStunde(_ name: String, _ wo: String, _ teile: inout [String]) -> [String] {
        let vorher: String = dpText("ze")
        teile.append("\(wo): Zeit «\(vorher)», Grund \(dpText("gr"))")
        if (dp()["na"] as? NSNumber)?.intValue == 1 || vorher.contains("AM") || vorher.contains("PM") { return ["\(wo): die Zeit steht nicht in 24 Stunden"] }
        guard let el = warteAufTreffer(5, label("label BEGINSWITH %@", "Stunde")) else { return ["\(wo): die Stunde ist nicht tippbar"] }
        el.tap()
        guard warteBis(5, { self.dpZahlen("li") != nil }) else { return ["\(wo): die Stundenliste öffnet nicht"] }
        warte(1.2)
        bild(name)
        var fehler: [String] = dpLage(wo + ", Stundenliste", "li", &teile)
        if let l = dpZahlen("li"), l.count == 4 {
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: CGFloat(l[2] + l[3]) / 2, dy: CGFloat(l[0] + 70))).tap()
            if !warteBis(4, { self.dpZahlen("li") == nil }) { fehler.append("\(wo): die Wahl schliesst die Stundenliste nicht") }
            warte(0.6)
            teile.append("\(wo): nach der Wahl «\(dpText("ze"))»")
            if dpZahlen("ka") == nil { fehler.append("\(wo): die Wahl der Stunde schliesst auch den Kalender") }
        }
        return fehler
    }

    private func dpMail(_ tief: Bool) throws {
        let kurz: String = tief ? "d2-tief" : "d1-hoch"
        try snStart("senden", ["-RundgangKante"]) {
            var fehler: [String] = [], teile: [String] = []
            try self.snNeu()
            if tief, let kopie = self.warteAufTreffer(6, NSPredicate(format: "label == %@ OR label BEGINSWITH %@", "CC/BCC", "Kopie, Blindkopie")) {
                kopie.tap()
                self.warte(1)
            }
            try self.snAdresse("anna.muster@example.com", "An", "an", 0)
            if tief { try self.snAdresse("bruno.test@example.com", "An", "an", 0) }
            try self.snSchreibe("Hallo Anna")
            if let uhr = self.treffbar(self.label("label == %@", "Später senden")) { uhr.tap() } else { try self.snMehr("Später senden") }
            guard self.warteBis(8, { !self.snText("zz").isEmpty }) else { throw Abbruch(grund: "nach «Später senden» fehlt «Senden am»") }
            self.warte(1)
            let feld: NSPredicate = self.label("label ENDSWITH %@", "Zeitpunkt ändern")
            if !self.app.keyboards.firstMatch.exists { try self.snSchreibe(".") }
            self.warte(0.8)
            self.bild(kurz + "-feld")
            fehler += self.dpPruefe(kurz + "-tastatur-offen", "Tastatur offen", feld, blaettern: false, &teile)
            self.dpZu()
            _ = self.snTastaturZu()
            self.warte(1)
            fehler += self.dpPruefe(kurz + "-tastatur-zu", "Tastatur zu", feld, blaettern: true, &teile)
            fehler += self.dpStunde(kurz + "-stunde", "Tastatur zu", &teile)
            self.dpZu()
            teile.append("Zeile danach «\(self.snText("zz"))»")
            try self.ruUrteil(fehler, teile)
        }
    }

    private func dpSteno() throws {
        try mitArgumenten(["-RundgangKante", "-RundgangSteno"]) {
            try self.neuStarten()
            try self.rrGehe("/sitzungen")
            var fehler: [String] = [], teile: [String] = ["Steno wird nicht eingeladen"]
            try self.snKnopf("Weitere Arten festzuhalten", 25).tap()
            teile.append("Steno als verfügbar nachgestellt, der Server sagt: \(self.sonde()["sg"] as? String ?? "nichts")")
            self.warte(1)
            guard let punkt = self.warteAufTreffer(8, self.label("label ENDSWITH %@", "Steno ins Online-Meeting einladen")) else { throw Abbruch(grund: "«Steno ins Online-Meeting einladen» fehlt im Menü") }
            punkt.tap()
            _ = self.app.keyboards.firstMatch.waitForExistence(timeout: 10)
            self.warte(1.2)
            try self.snKnopf("Später", 8).tap()
            self.warte(1)
            let feld: NSPredicate = self.label("label == %@", "Datum wählen")
            if !self.app.keyboards.firstMatch.exists { teile.append("beim Tipp auf «Später» ging die Tastatur zu"); try self.tippe(self.feld("Link zum Meeting"), "Link zum Meeting"); self.warte(1) }
            self.bild("d3-steno-feld")
            fehler += self.dpPruefe("d3-steno-tastatur-offen", "Tastatur offen", feld, blaettern: false, &teile)
            self.dpZu()
            self.rrTastaturZu()
            self.warte(1)
            fehler += self.dpPruefe("d3-steno-tastatur-zu", "Tastatur zu", feld, blaettern: true, &teile)
            self.dpZu()
            if let zeit = self.warteAufTreffer(6, self.label("label BEGINSWITH %@", "Uhrzeit")) {
                teile.append("«\(zeit.label)»")
                zeit.tap()
                _ = self.warteBis(5) { self.dpZahlen("li") != nil }
                self.warte(1.2)
                self.bild("d3-steno-zeit")
                fehler += self.dpLage("Zeitliste", "li", &teile)
            } else { fehler.append("die Uhrzeit ist nicht tippbar") }
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - Halte-Menü in der Mail-Suche (Auftrag 29.12.2026, Zweig datepicker-handy-halten)

/// Wege h1 (Tastatur offen) und h2 (Tastatur zu), nur auf Wunsch: eine Zeile oben, in der Mitte und unten halten. Die Mails sind
/// erfunden, kein Eintrag des Menüs wird getippt.
extension RundgangUITests {

    private func ha() -> [String: Any] { (sonde()["kt"] as? [String: Any])?["ha"] as? [String: Any] ?? [:] }
    private func haLage(_ k: String) -> [Int]? {
        guard let l = ha()[k] as? [NSNumber], l.count == 4 else { return nil }
        return l.map { $0.intValue }
    }
    private func haZahl(_ k: String) -> Int { (ha()[k] as? NSNumber)?.intValue ?? -9 }
    private func haZeilen(_ oben: Int, _ unten: Int) -> [[Int]] {
        let alle: [[Int]] = (ha()["zr"] as? String ?? "").split(separator: ",").map { $0.split(separator: " ").compactMap { Int($0) } }
        return alle.filter { $0.count == 2 && $0[0] >= oben && $0[1] <= unten }.sorted { $0[0] < $1[0] }
    }

    /// Eine andere Mail, frei neben Karte und Menü (Mitte der Zeile)
    private func haAndere(_ karte: [Int], _ menue: [Int], bis: Int) -> [Int]? {
        let oben: Int = min(karte[0], menue[0]) - 8, unten: Int = max(karte[1], menue[1]) + 8
        return haZeilen(110, bis).last { (z: [Int]) -> Bool in
            let mitte: Int = (z[0] + z[1]) / 2
            return mitte > 130 && (mitte < oben || mitte > unten)
        }
    }

    private func haHalten(_ mitTastatur: Bool, suche: Bool = true) throws {
        let kurz: String = !suche ? "h3" : (mitTastatur ? "h1" : "h2")
        try snStart("menue", ["-RundgangKante"]) {
            var fehler: [String] = [], teile: [String] = []
            if suche {
                try self.ktMailSuche()
                guard self.app.keyboards.firstMatch.waitForExistence(timeout: 10) else { throw Abbruch(grund: "keine Tastatur im Suchfeld") }
                self.app.typeText("erfunden")
            }
            guard self.warteBis(12, { self.haZeilen(110, 800).count > (suche ? 3 : 1) }) else { throw Abbruch(grund: suche ? "zu wenig Treffer in der Suche" : "zu wenig Mails in der Liste") }
            self.warte(1.5)
            let film = self.rrFilmAn(kurz + "-halten")
            defer { self.rrFilmAus(kurz + "-halten") }
            if !film { teile.append("Film lief nicht an") }
            for (nr, ort) in ["oben", "mitte", "unten"].enumerated() {
                if mitTastatur, !self.app.keyboards.firstMatch.exists {
                    // Nach dem Menü ist sie zu: wieder ins Suchfeld
                    if let el = self.textEingaben().first(where: { $0.frame.midY < 230 && $0.frame.width > 60 }) { el.tap() }
                    _ = self.app.keyboards.firstMatch.waitForExistence(timeout: 8)
                    self.warte(1.2)
                }
                // Ohne Tastatur: ein kurzer Zug an der Liste schliesst sie, die Eingabetaste tat es nicht
                for zug in [-70, 70, -140] where !mitTastatur && self.app.keyboards.firstMatch.exists {
                    self.ruZug(x: 200, y: 380, dx: 0, dy: CGFloat(zug), tempo: 300, halten: 0.2)
                    self.warte(1.2)
                }
                // Hält sie sich: ein Menü öffnen und mit einem Tipp daneben schliessen, das nimmt sie sicher weg
                if !mitTastatur, self.app.keyboards.firstMatch.exists, let hier = self.haZeilen(120, self.ktTastatur()).first {
                    self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 200, dy: CGFloat(hier[0] + hier[1]) / 2)).press(forDuration: 1.0)
                    if self.warteBis(6, { self.haLage("me") != nil }), let m = self.haLage("me") {
                        self.warte(1)
                        self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: self.app.windows.firstMatch.frame.width - 24, dy: CGFloat(m[0] + m[1]) / 2)).tap()
                        _ = self.warteBis(6) { self.haLage("me") == nil && !self.app.keyboards.firstMatch.exists }
                        self.warte(1)
                    }
                }
                let offen: Bool = self.app.keyboards.firstMatch.exists
                if offen != mitTastatur { fehler.append("\(ort): Tastatur \(offen ? "offen" : "zu") statt \(mitTastatur ? "offen" : "zu")") }
                let grenze: Int = offen ? self.ktTastatur() : Int(self.app.windows.firstMatch.frame.height) - 100
                let zeilen: [[Int]] = self.haZeilen(120, grenze)
                guard let erste = zeilen.first, let letzte = zeilen.last else { fehler.append("\(ort): keine ganze Zeile sichtbar"); continue }
                let z: [Int] = nr == 0 ? erste : (nr == 2 ? letzte : zeilen[zeilen.count / 2])
                self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 200, dy: CGFloat(z[0] + z[1]) / 2)).press(forDuration: 1.0)
                guard self.warteBis(6, { self.haLage("me") != nil && self.haLage("ka") != nil }) else { fehler.append("\(ort): das Menü öffnet nicht"); continue }
                self.warte(1.5)
                self.bild("\(kurz)-\(ort)")
                guard let karte = self.haLage("ka"), let menue = self.haLage("me") else { fehler.append("\(ort): Karte oder Menü geht von selbst zu"); continue }
                let nochOffen: Bool = self.app.keyboards.firstMatch.exists
                let raum: [Int] = (((self.sonde()["kt"] as? [String: Any])?["dp"] as? [String: Any])?["ra"] as? [NSNumber])?.map { $0.intValue } ?? [54, 840]
                let leiste = self.app.tabBars.firstMatch
                let mitLeiste: Bool = !nochOffen && leiste.exists && leiste.isHittable
                let unten: Int = nochOffen ? self.ktTastatur() : (mitLeiste ? Int(leiste.frame.minY) : raum[1])
                let grund: String = nochOffen ? "der Tastatur" : (mitLeiste ? "der Tab-Leiste" : "dem unteren Rand")
                let kopf: Int = min(karte[0], menue[0]), fuss: Int = max(karte[1], menue[1]), uhr: Int = max(54, raum[0])
                teile.append("\(ort): Zeile \(z[0]) bis \(z[1]), Karte \(karte[0]) bis \(karte[1]), Menü \(menue[0]) bis \(menue[1]), \(kopf - uhr) unter der Statusleiste, \(unten - fuss) über \(grund)")
                if mitTastatur {
                    let ms: Int = self.haZahl("ms")
                    teile.append("\(ort): Karte bei \(self.haZahl("vo") == 1 ? "noch offener" : "schon geschlossener") Tastatur, danach \(nochOffen ? "offen" : "zu")\(ms > 0 ? ", Meldung der Seite nach \(ms) ms" : "")")
                }
                if kopf < uhr { fehler.append("\(ort): ragt \(uhr - kopf) pt unter die Statusleiste") }
                if fuss > unten { fehler.append("\(ort): ragt \(fuss - unten) pt unter \(grund)") }
                if let name = self.haLage("ko") {
                    if menue[0] < name[1] && menue[1] > name[0] && menue[2] < name[3] { fehler.append("\(ort): das Menü deckt den Kopf der gehaltenen Zeile") }
                } else { teile.append("\(ort): Kopf der Karte nicht gemessen") }
                if self.haZahl("ro") == 1 { teile.append("\(ort): das Menü rollt in sich") }
                let fokus: String = self.ha()["fr"] as? String ?? ""
                teile.append("\(ort): Fokus \(fokus.isEmpty ? "nicht im Menü" : "auf «\(fokus)»")")
                if self.haZahl("ri") == 1 { fehler.append("\(ort): Fokusring im Menü (\(fokus))") }
                // Neben Karte und Menü auf eine andere Mail tippen; liegt keine frei: rechts vom Menü auf seiner Höhe
                var frei = CGVector(dx: self.app.windows.firstMatch.frame.width - 24, dy: CGFloat(menue[0] + menue[1]) / 2)
                let bis: Int = nochOffen ? self.ktTastatur() : Int(self.app.windows.firstMatch.frame.height) - 100
                if let andere = self.haAndere(karte, menue, bis: bis) {
                    frei = CGVector(dx: 200, dy: CGFloat(andere[0] + andere[1]) / 2)
                    teile.append("\(ort): Tipp auf die Mail bei \(andere[0]) bis \(andere[1])")
                } else { teile.append("\(ort): keine andere Mail frei, Tipp rechts vom Menü") }
                self.app.coordinate(withNormalizedOffset: .zero).withOffset(frei).tap()
                if !self.warteBis(6, { self.haLage("me") == nil }) { fehler.append("\(ort): ein Tipp daneben schliesst das Menü nicht") }
                self.warte(1.5)
                // Eigene Prüfung: der Tipp daneben schliesst nur das Menü, die Mail darunter bleibt zu
                if self.haZahl("of") == 1 {
                    fehler.append("\(ort): der Tipp daneben öffnet zugleich die Mail darunter")
                    self.bild("\(kurz)-\(ort)-mail-offen")
                    if let zurueck = self.warteAufTreffer(8, self.label("label == %@", "Zurück zur Liste")) { zurueck.tap() }
                    if !self.warteBis(8, { self.haZahl("of") == 0 && self.haZeilen(110, 800).count > 1 }) { fehler.append("\(ort): von der Mail führt «‹» nicht in die Suche zurück"); break }
                    self.warte(1.2)
                } else { teile.append("\(ort): nach dem Tipp daneben ist keine Mail offen") }
            }
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - Mail-Paket auf dev, Runde 1040: ein Tipp neben ein Menü schliesst nur das Menü; Adresse und Zeit stehen ganz da

/// Wege m3 (Gruppe, Postfächer), m4 (lange Adresse, «Senden am», auch bei grösster Schrift) und m6 («…» der offenen Mail), nur auf
/// Wunsch. Alles nachgestellt; im Menü der Gruppe und der Mail wird kein Eintrag getippt. Das Menü eines Projekts fehlt: das
/// Testkonto hat keines, und die Seite kommt fertig vom Server.
extension RundgangUITests {

    /// Tipp neben das offene Menü, nie näher als 12 pt
    private func daTipp(_ wo: String, _ x: CGFloat, _ y: CGFloat) -> String? {
        guard let m = haLage("me") else { return "\(wo): das Menü ist nicht mehr offen" }
        let verboten: CGRect = CGRect(x: m[2] - 12, y: m[0] - 12, width: m[3] - m[2] + 24, height: m[1] - m[0] + 24)
        if verboten.contains(CGPoint(x: x, y: y)) { return "\(wo): die Stelle liegt im Menü, nicht getippt" }
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)).tap()
        let zu: Bool = warteBis(6) { self.haLage("me") == nil }
        warte(1.2)
        return zu ? nil : "\(wo): ein Tipp daneben schliesst das Menü nicht"
    }

    private func daGruppe() throws {
        try mitArgumenten(["-RundgangKopf", "-RundgangKante"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = ["Gruppe nachgestellt, «Gruppe verlassen» nicht getippt"]
            try self.nkOeffnen("Baustelle Seeblick")
            try self.nfKopfTipp("Gruppeneinstellungen")
            let knopf: [Double] = self.nfZahlen(self.nfTaste("Mitglieder hinzufügen")?["l"])
            let blatt: [Double] = self.nfZahlen(self.nf()["l"])
            guard knopf.count == 4, blatt.count == 4 else { throw Abbruch(grund: "Knopf oder Blatt nicht gemessen") }
            let vorher: Int = self.nkZahl("ge")
            let stellen: [(name: String, x: Double, y: Double)] = [
                ("knopf", (knopf[2] + knopf[3]) / 2, (knopf[0] + knopf[1]) / 2),
                ("schleier", 100, blatt[1] + 14),
            ]
            for s in stellen {
                try self.nfTipp("Mehr zur Gruppe")
                guard self.warteBis(6, { self.haLage("me") != nil }) else { fehler.append("\(s.name): das Menü öffnet nicht"); continue }
                self.warte(0.8)
                self.bild("m3-gruppe-\(s.name)-vorher")
                if let f = self.daTipp(s.name, CGFloat(s.x), CGFloat(s.y)) { fehler.append(f) }
                self.bild("m3-gruppe-\(s.name)-nachher")
                let titel: String = self.nfTitel()
                teile.append("\(s.name) bei \(Int(s.x)), \(Int(s.y)): danach «\(titel)»")
                if titel != "Gruppeneinstellungen" { fehler.append("\(s.name): der Tipp daneben wirkt auch auf das, was darunter liegt (danach «\(titel)»)"); break }
            }
            if self.nkZahl("ge") != vorher { fehler.append("es ging eine Anfrage ab (zurückgehalten)") }
            try self.ruUrteil(fehler, teile)
        }
    }

    private func daPostfaecher() throws {
        try snStart("menue", ["-RundgangKante"]) {
            var fehler: [String] = [], teile: [String] = ["ein Postfach"]
            try self.pfAuf("Posteingang")
            self.bild("m3-postfaecher-vorher")
            guard let kopf = self.snLage("ko2") else { throw Abbruch(grund: "das Blatt «Postfächer» ist nicht messbar") }
            let mails: [[Int]] = self.haZeilen(60, 860).filter { (z: [Int]) -> Bool in
                let mitte: Int = (z[0] + z[1]) / 2
                return mitte > 100 && mitte < kopf[0] - 16
            }
            // Reicht das Blatt bis oben, gibt es keinen Schleier zum Antippen
            guard kopf[0] >= 130 else { throw Hinweis(grund: "das Blatt beginnt bei \(kopf[0]), daneben ist kein Platz für einen Tipp") }
            var y: Int = max(90, kopf[0] - 40)
            if let mail = mails.last { y = (mail[0] + mail[1]) / 2; teile.append("Schleier über der Mail bei \(mail[0]) bis \(mail[1])") } else { teile.append("über dem Blatt (ab \(kopf[0])) liegt keine Mail frei, Tipp bei \(y)") }
            self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 200, dy: CGFloat(y))).tap()
            if !self.warteBis(6, { !self.pfOffen }) { fehler.append("ein Tipp auf den Schleier schliesst das Blatt nicht") }
            self.warte(1.5)
            self.bild("m3-postfaecher-nachher")
            if self.haZahl("of") != 0 { fehler.append("der Tipp auf den Schleier öffnet zugleich die Mail darunter") }
            if self.pfad() != "/mail" { fehler.append("Seite danach \(self.pfad())") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Ein Text der Sonde steht ganz da: nicht abgeschnitten, nicht über den Rand
    private func daText(_ wo: String, _ k: String, _ teile: inout [String]) -> (stand: [String: Any], fehler: [String]) {
        guard let g = sn()[k] as? [String: Any], let l = (g["l"] as? [NSNumber])?.map({ $0.intValue }), l.count == 4 else { return ([:], ["\(wo): nicht zu finden"]) }
        let zahl = { (n: String) -> Int in (g[n] as? NSNumber)?.intValue ?? -1 }
        teile.append("\(wo): «\(g["t"] as? String ?? "")» auf \(zahl("z")) Zeilen, \(l[2]) bis \(l[3]) pt")
        var fehler: [String] = []
        if zahl("ab") == 1 { fehler.append("\(wo): der Text ist abgeschnitten") }
        if l[2] < 0 || l[3] > Int(app.windows.firstMatch.frame.width) { fehler.append("\(wo): ragt aus dem Bild") }
        return (g, fehler)
    }

    private func daGanz(_ stufe: String) throws {
        let gross: Bool = stufe == "gross"
        defer { if gross { _ = grStelle("large") } }
        if gross { guard grStelle("accessibility-extra-extra-extra-large") else { throw Abbruch(grund: "Textgrösse liess sich nicht stellen") } }
        try snStart("senden", ["-RundgangKante"]) {
            var fehler: [String] = [], teile: [String] = []
            try self.snNeu()
            if gross {
                teile.append("Zuschlag \(self.snZahl("dt")) px")
                if self.snZahl("dt") < 6 { fehler.append("die grösste Schrift kommt in der Seite nicht an") }
            }
            _ = try self.snInsFeld("An", "an")
            let adresse: String = "annemarie.mustermann-beispielhuber@bauleitung.gemeindeverwaltung.example.com"
            self.app.typeText(adresse)
            _ = self.app.descendants(matching: .any).matching(Self.neueAdresse).firstMatch.waitForExistence(timeout: 8)
            self.warte(1)
            self.bild("m4-\(stufe)-adresse")
            let vorschlag = self.daText("Vorschlag", "az", &teile)
            fehler += vorschlag.fehler
            if !vorschlag.stand.isEmpty, (vorschlag.stand["t"] as? String ?? "") != adresse { fehler.append("im Vorschlag steht nicht die ganze Adresse") }
            if let l = (vorschlag.stand["l"] as? [NSNumber])?.map({ $0.intValue }), l.count == 4, self.app.keyboards.firstMatch.exists, l[1] > self.ktTastatur() { fehler.append("der Vorschlag liegt \(l[1] - self.ktTastatur()) pt unter der Tastatur") }
            teile.append("Grund der Vorschläge \(self.snZahl("va")) % deckend\(self.snZahl("vi") == 1 ? ", mit Verlauf" : ""), Adresse \(self.snZahl("vf") == 1 ? "frei" : "verdeckt")")
            if self.snZahl("vi") == 0, self.snZahl("va") >= 0, self.snZahl("va") < 80 { fehler.append("durch die Vorschläge scheint durch, was dahinter liegt (\(self.snZahl("va")) % deckend)") }
            // Seit Runde 1100 liegt die Liste über dem Fuss: verdeckt ist sie nur, wenn etwas anderes darüber steht
            if self.snZahl("vf") != 1, let l = (vorschlag.stand["l"] as? [NSNumber])?.map({ $0.intValue }), l.count == 4, let fuss = self.snLage("fu"), l[1] > fuss[0] {
                fehler.append("der Vorschlag reicht bis \(l[1]), der Fuss beginnt schon bei \(fuss[0])")
                var ende: Int = l[1]
                for _ in 0..<4 where ende > fuss[0] {
                    self.ruZug(x: 200, y: 330, dx: 0, dy: -150, tempo: 300, halten: 0.2)
                    let neu: [Int] = ((self.sn()["az"] as? [String: Any])?["l"] as? [NSNumber])?.map { $0.intValue } ?? []
                    if neu.count == 4 { ende = neu[1] }
                }
                self.bild("m4-\(stufe)-adresse-gerollt")
                let frei: Bool = ende <= fuss[0]
                teile.append("nach dem Rollen endet der Vorschlag bei \(ende), das Ende ist \(frei ? "erreichbar" : "nicht erreichbar")")
            }
            let dazu = { () -> Bool in self.snPersonen().first == 1 }
            for _ in 0..<3 where !dazu() {
                let el: XCUIElement = self.app.descendants(matching: .any).matching(Self.neueAdresse).firstMatch
                if el.exists { el.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
                _ = self.warteBis(3) { dazu() }
            }
            if !dazu() { fehler.append("ein Tipp auf den Vorschlag bringt die Adresse nicht ins Feld") }
            self.warte(1)
            self.bild("m4-\(stufe)-adresse-im-feld")
            // Der Chip kürzt mit Absicht («…» im Chip, mail-compose-empfaenger-handy.css): nur festhalten
            let chip = self.daText("Chip im Feld", "ch", &teile)
            if !chip.fehler.isEmpty { teile.append(chip.fehler.joined(separator: ", ")) }

            if let uhr = self.treffbar(self.label("label == %@", "Später senden")) { uhr.tap() } else { try self.snMehr("Später senden") }
            guard self.warteBis(8, { !self.snText("zz").isEmpty }) else { throw Abbruch(grund: "nach «Später senden» fehlt «Senden am» (\((fehler + teile).joined(separator: "; ")))") }
            self.warte(1)
            self.dpZu()
            self.bild("m4-\(stufe)-senden-am")
            let zeit = self.daText("Senden am", "zg", &teile)
            fehler += zeit.fehler
            let zeilen = { (n: String) -> Int in (zeit.stand[n] as? NSNumber)?.intValue ?? 0 }
            teile.append("Tag auf \(zeilen("tg")), Uhrzeit auf \(zeilen("uh")) Zeilen")
            if !zeit.stand.isEmpty && (zeilen("tg") != 1 || zeilen("uh") != 1) { fehler.append("Tag oder Uhrzeit bricht mittendrin um") }
            _ = self.snTastaturZu()
            self.warte(1)
            self.bild("m4-\(stufe)-senden-am-ohne-tastatur")
            try self.ruUrteil(fehler, teile)
        }
    }

    private func daEinTipp(_ name: String, _ fehler: inout [String], _ teile: inout [String]) throws {
        // Zwei Adressen, dann ein einziger Tipp in den leeren Text: er setzt die Schreibmarke (in Lauf 52679425049 schloss er nur die Tastatur)
        try snAdresse("anna.muster@example.com", "An", "an", 0)
        try snAdresse("bruno.test@example.com", "An", "an", 0)
        bild("\(name)-vorher")
        guard let te = snLage("te") else { throw Abbruch(grund: "Textfeld «Nachricht» fehlt") }
        let tippY: Int = min(te[0] + 22, snTastatur() - 120)
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: CGFloat(te[2]) + 60, dy: CGFloat(tippY))).tap()
        let imText: Bool = warteBis(5) { self.snText("fo") == "text" && self.app.keyboards.firstMatch.exists }
        warte(0.8)
        bild("\(name)-nach-tipp")
        let tipp: String = "Tipp bei \(tippY) in den leeren Text (\(te[0]) bis \(te[1]))"
        if imText {
            app.typeText("Hallo")
            let da: Bool = warteBis(5) { self.snText("ta") == "Hallo" }
            teile.append("\(tipp) setzt die Schreibmarke, danach steht dort «\(snText("ta"))»")
            if !da { fehler.append("nach dem Tipp in den Text kommt das Getippte dort nicht an") }
        } else {
            fehler.append("\(tipp) setzt keine Schreibmarke, sie steht in «\(snText("fo"))», Tastatur \(app.keyboards.firstMatch.exists ? "offen" : "zu")")
        }
    }

    /// Ein angefangener Name in «An», dann «Senden»: das Blatt hält an und sagt es am Feld. Der Versand ist nachgestellt und zählt
    private func daRest() throws {
        try snStart("senden", ["-RundgangKante"]) {
            var fehler: [String] = [], teile: [String] = ["Versand nachgestellt"]
            try self.snNeu()
            try self.daEinTipp("m7-text", &fehler, &teile)
            try self.snMehr("Verwerfen")
            guard self.warteBis(8, { self.snZahl("da") != 1 }) else { throw Abbruch(grund: "«Verwerfen» schliesst das Blatt nicht (\((fehler + teile).joined(separator: "; ")))") }
            self.warte(1)
            try self.snNeu()
            // Probe 52862329218: beim zweiten Mal stand die Schreibmarke in «An», aber die Tastatur kam nicht. Festhalten, dann wie eine Person tippen
            if self.snText("fo") == "an", !self.app.keyboards.firstMatch.exists {
                self.bild("m7-rest-ohne-tastatur")
                try self.tippe(self.feld("An"), "Feld «An»")
                let da: Bool = self.app.keyboards.firstMatch.waitForExistence(timeout: 6)
                fehler.append("«Neue Mail» geht nach «Verwerfen» ohne Tastatur auf, obwohl «An» gewählt ist; ein Tipp ins Feld öffnet sie \(da ? "" : "auch nicht")".trimmingCharacters(in: .whitespaces))
            }
            _ = try self.snInsFeld("An", "an")
            self.app.typeText("Bruno Unfer")
            self.warte(1)
            self.bild("m7-rest-getippt")
            try self.snSenden("senden")
            _ = self.warteBis(6) { !self.snText("pf").isEmpty }
            self.warte(1)
            self.bild("m7-rest-gesendet")
            let satz: String = self.snText("pf")
            teile.append(satz.isEmpty ? "kein Satz am Feld" : "Satz «\(satz)»")
            if !satz.contains("Bruno Unfer") { fehler.append("das Blatt sagt nicht, dass «Bruno Unfer» keine Adresse ist") }
            if let l = self.snLage("pl"), self.app.keyboards.firstMatch.exists, l[1] > self.ktTastatur() { fehler.append("der Satz liegt \(l[1] - self.ktTastatur()) pt unter der Tastatur") }
            if self.snZahl("da") != 1 { fehler.append("das Blatt ist zu") }
            if self.snZahl("se") != 0 { fehler.append("die Mail ging an den (nachgestellten) Versand") }
            if self.snText("fo") != "an" { teile.append("die Schreibmarke steht in «\(self.snText("fo"))»") }
            // Schliessen und wieder öffnen: der halbe Name bleibt, im Kopf steht «Entwurf gesichert»
            try self.snKnopf("Schliessen").tap()
            guard self.warteBis(8, { self.snZahl("da") != 1 }) else { throw Abbruch(grund: "«Schliessen» schliesst das Blatt nicht (\((fehler + teile).joined(separator: "; ")))") }
            self.warte(1)
            self.bild("m7-rest-geschlossen")
            try self.snNeu()
            let gesagt: Bool = self.warteBis(4) { self.snText("gs").contains("Entwurf gesichert") }
            self.bild("m7-rest-wieder-da")
            let halb: String = self.snText("ar")
            teile.append("nach dem Wiederöffnen steht in «An» «\(halb)», im Kopf \(gesagt ? "«Entwurf gesichert»" : "kein «Entwurf gesichert»")")
            if halb != "Bruno Unfer" { fehler.append("der halbe Name ist nach dem Schliessen weg («\(halb)»)") }
            if !gesagt { fehler.append("im Kopf fehlt nach dem Wiederöffnen «Entwurf gesichert»") } else { fehler += self.daText("Stand im Kopf", "gz", &teile).fehler }
            try self.snMehr("Verwerfen")
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Neue Mail quer, mit offener Tastatur: das Feld, in dem die Schreibmarke steht, bleibt zu sehen
    private func daQuer() throws {
        try snStart("senden", ["-RundgangKante"]) {
            defer { XCUIDevice.shared.orientation = .portrait; self.warte(2) }
            var fehler: [String] = [], teile: [String] = []
            try self.snNeu()
            XCUIDevice.shared.orientation = .landscapeLeft
            self.warte(3)
            let rand = self.app.windows.firstMatch.frame
            if rand.width < rand.height { throw Hinweis(grund: "das Gerät dreht nicht") }
            let sicht = { (wo: String, feld: [Int]?) -> Void in
                let tastatur: Bool = self.app.keyboards.firstMatch.exists
                let unten: Int = self.snTastatur()
                guard let l = feld else { fehler.append("\(wo): das Feld fehlt"); return }
                teile.append("\(wo): Feld \(l[0]) bis \(l[1]), Tastatur \(tastatur ? "ab \(unten)" : "zu"), Fuss ab \(self.snLage("fu")?[0] ?? -1)")
                if !tastatur { fehler.append("\(wo): keine Tastatur") }
                if l[1] > unten { fehler.append("\(wo): das Feld liegt \(l[1] - unten) pt unter der Tastatur") }
                if l[0] < 0 { fehler.append("\(wo): das Feld ist oben aus dem Bild") }
                if self.snZahl("ue") > 0 { fehler.append("\(wo): \(self.snZahl("ue")) Teile ragen seitlich hinaus") }
            }
            _ = try self.snInsFeld("An", "an")
            self.warte(1)
            self.bild("m8-quer-an")
            sicht("quer, «An»", self.snLage("fa"))
            self.app.typeText("anna.muster@example.com")
            self.warte(1.5)
            self.bild("m8-quer-vorschlag")
            if let l = ((self.sn()["az"] as? [String: Any])?["l"] as? [NSNumber])?.map({ $0.intValue }), l.count == 4 {
                teile.append("quer, Vorschlag \(l[0]) bis \(l[1])")
                if l[0] >= min(self.snTastatur(), self.snLage("fu")?[0] ?? Int(rand.height)) { fehler.append("quer: der Vorschlag ist nicht zu sehen") }
            } else { fehler.append("quer: kein Vorschlag") }
            try self.snAdresseFertig()
            _ = try self.snInsFeld("Betreff", "betreff")
            self.app.typeText("Rundgang (erfunden)")
            self.warte(1)
            self.bild("m8-quer-betreff")
            // Immer am Ende: der Text der Mail, mit der Marke zwischen Kopf und Fuss
            do {
                try self.snSchreibe("Hallo Anna")
                if let f = self.snMarke("quer, Text", &teile) { fehler.append(f) }
            } catch let h as Abbruch { fehler.append("quer: \(h.grund)") }
            self.bild("m8-quer-text")
            // Dann der Bot: sein Feld, der Text und «Senden» stehen über der Tastatur
            if self.snLage("bi") == nil { self.warteAufTreffer(8, self.label("label ENDSWITH %@", "schreibt mit"))?.tap() }
            _ = self.warteBis(6) { self.snLage("bi") != nil }
            self.warte(1)
            if self.snText("fo") != "bot", let b = self.snLage("bi") {
                self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: CGFloat(b[2] + b[3]) / 2, dy: CGFloat(b[0] + b[1]) / 2)).tap()
            }
            if !self.warteBis(6, { self.snText("fo") == "bot" }) { fehler.append("quer: nach dem Tipp auf den Bot steht die Schreibmarke nicht in seinem Feld") }
            self.warte(1.2)
            self.bild("m8-quer-bot")
            sicht("quer, Bot", self.snLage("bi"))
            for (was, lage) in [("«Senden»", self.snLage("s")), ("der Text", self.snLage("te"))] {
                guard let l = lage else { fehler.append("quer, Bot offen: \(was) fehlt"); continue }
                teile.append("quer, Bot offen: \(was) \(l[0]) bis \(l[1])")
                if (was == "der Text" ? l[0] + 20 : l[1]) > self.snTastatur() { fehler.append("quer, Bot offen: \(was) liegt unter der Tastatur") }
            }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Den offenen Vorschlag antippen, bis eine Person in «An» steht
    private func snAdresseFertig() throws {
        for _ in 0..<3 where self.snPersonen().first != 1 {
            let el: XCUIElement = app.descendants(matching: .any).matching(Self.neueAdresse).firstMatch
            if el.exists { el.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
            _ = warteBis(3) { self.snPersonen().first == 1 }
        }
        guard snPersonen().first == 1 else { throw Abbruch(grund: "ein Tipp auf den Vorschlag bringt die Adresse nicht ins Feld") }
    }

    /// Menü «…» der offenen Mail über deren Text; ein Tipp in die Mail schliesst nur das Menü
    private func daMailMenue() throws {
        try snStart("menue", ["-RundgangKante"]) {
            var fehler: [String] = [], teile: [String] = ["kein Eintrag getippt"]
            try self.rrMailOeffnen("Messestand Bern")
            self.warte(1.5)
            try self.snKnopf("Weitere Aktionen").tap()
            guard self.warteBis(6, { self.haLage("me") != nil }), let m = self.haLage("me") else { self.bild("m6-menue"); throw Abbruch(grund: "«…» öffnet kein Menü") }
            self.warte(1.5)
            self.bild("m6-menue")
            let hoehe: CGFloat = self.app.windows.firstMatch.frame.height
            teile.append("Menü \(m[0]) bis \(m[1]) pt, \(m[2]) bis \(m[3]) breit")
            if m[0] < 54 || m[1] > Int(hoehe) || m[2] < 0 || m[3] > Int(self.app.windows.firstMatch.frame.width) { fehler.append("das Menü ragt aus dem Bild") }
            if let f = self.daTipp("Mailtext", 24, min(CGFloat(m[1] + 40), hoehe - 140)) { fehler.append(f) } else { teile.append("Tipp in den Mailtext schliesst es") }
            self.bild("m6-menue-zu")
            // Der Betreff liegt ausserhalb des iframes mit dem Mailtext
            if self.haLage("me") == nil {
                try self.snKnopf("Weitere Aktionen").tap()
                _ = self.warteBis(6) { self.haLage("me") != nil }
                self.warte(1)
            }
            self.bild("m6-betreff-vorher")
            if let f = self.daTipp("Betreff", 60, 156) { fehler.append(f) } else { teile.append("Tipp auf den Betreff schliesst es") }
            self.bild("m6-betreff-nachher")
            if self.haZahl("of") != 1 { fehler.append("nach dem Tipp daneben ist die Mail zu") }
            // Formatierte Mail, Tipp genau auf einen Link: nur das Menü geht zu; der nächste Tipp öffnet den Link (example.com, wie Weg 42)
            try self.rrMailOeffnen("Newsletter Januar")
            let link = self.rrText("label BEGINSWITH %@", "Link am linken Rand")
            guard link.waitForExistence(timeout: 10) else { throw Abbruch(grund: "Link im Newsletter nicht gefunden (\((fehler + teile).joined(separator: "; ")))") }
            let r: CGRect = link.frame
            let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
            try self.snKnopf("Weitere Aktionen").tap()
            _ = self.warteBis(6) { self.haLage("me") != nil }
            self.warte(1)
            self.bild("m6-link-vorher")
            if let f = self.daTipp("Link in der Mail", r.minX + 12, r.midY) { fehler.append(f) } else { teile.append("Tipp auf den Link schliesst das Menü") }
            self.warte(1.5)
            let daneben: Bool = self.app.state != .runningForeground || safari.state == .runningForeground
            if daneben { fehler.append("der Tipp neben das Menü öffnete den Link"); self.app.activate(); self.warte(2) }
            self.bild("m6-link-nachher")
            if self.haZahl("of") != 1 { fehler.append("nach dem Tipp auf den Link ist die Mail zu") }
            if !daneben, self.haLage("me") == nil {
                self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: r.minX + 12, dy: r.midY)).tap()
                let offen: Bool = self.warteBis(12) { safari.state == .runningForeground || self.app.state != .runningForeground || self.app.buttons["Fertig"].exists }
                teile.append("danach öffnet ein Tipp den Link: \(offen ? "ja" : "nein")")
                if !offen { fehler.append("nach dem Schliessen des Menüs nimmt der Mailtext keinen Tipp mehr an") }
                self.app.activate()
                self.warte(2)
            }
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - «Firma und Team» am Handy (Auftrag 30.12.2026)

/// Weg f1, nur auf Wunsch. Sonde -RundgangFirma: die Firma und alle Personen sind erfunden. Der Test öffnet und rollt nur; ginge doch ein
/// Schreiben hinaus, hält die Sonde es zurück, zählt es, und der Weg wird rot.
extension RundgangUITests {

    private func fm() -> [String: Any] { sonde()["fm"] as? [String: Any] ?? [:] }
    private func fmZahl(_ k: String) -> Int { (fm()[k] as? NSNumber)?.intValue ?? -1 }
    private func fmText(_ k: String) -> String { fm()[k] as? String ?? "" }

    private func fmFirma() throws {
        try mitArgumenten(["-RundgangFirma"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = ["Firma und Personen erfunden"]
            try self.rrKonto()
            guard let zeile = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "Firma und Team"), abY: 140) else { throw Abbruch(grund: "Zeile «Firma und Team» in den Einstellungen fehlt") }
            zeile.tap()
            guard self.warteBis(20, { self.fmZahl("zl") >= 10 }) else { self.bild("f1-seite"); throw Abbruch(grund: "die Personen der Firma erscheinen nicht (\(self.fmZahl("zl")) von 10)") }
            self.warte(1.5)
            let breite = { (wo: String) -> Void in
                if self.fmZahl("ue") > 0 { fehler.append("\(wo): \(self.fmZahl("ue")) Teile ragen seitlich hinaus (\(self.fmText("un")))") }
            }
            self.bild("f1-seite")
            breite("Seite")
            teile.append("Titel «\(self.fmText("ti"))», \(self.fmZahl("sm")) px zu rollen")
            let h: CGFloat = self.app.windows.firstMatch.frame.height
            self.ruZug(x: 200, y: h * 0.7, dx: 0, dy: -h * 0.3)
            self.bild("f1-gerollt")
            let gerollt: Int = self.fmZahl("st")
            if self.fmZahl("sm") > 60, gerollt < 40 { fehler.append("die Seite rollt nicht (\(gerollt) px)") }
            for _ in 0..<6 where self.fmZahl("st") < self.fmZahl("sm") - 2 { self.ruZug(x: 200, y: h * 0.75, dx: 0, dy: -h * 0.45, tempo: 900) }
            self.bild("f1-ende")
            breite("am Ende")
            // Zurück nach oben und eine Person öffnen
            for _ in 0..<8 where self.fmZahl("st") > 2 { self.ruZug(x: 200, y: h * 0.4, dx: 0, dy: h * 0.4, tempo: 900) }
            guard let person = self.warteAufTreffer(8, self.label("label CONTAINS %@", "Anna Beispiel"), abY: 140) else { throw Abbruch(grund: "Zeile «Anna Beispiel» ist nicht tippbar (\((fehler + teile).joined(separator: "; ")))") }
            person.coordinate(withNormalizedOffset: CGVector(dx: 0.35, dy: 0.5)).tap()
            let da: Bool = self.warteBis(10) { self.rrText("label CONTAINS %@", "Baustellen in Luzern").exists || self.rrText("label CONTAINS %@", "Bauleiterin").exists }
            self.warte(1.5)
            self.bild("f1-person")
            if !da { fehler.append("ein Tipp auf die Person öffnet ihre Seite nicht (Titel «\(self.fmText("ti"))»)") }
            breite("Person")
            teile.append("Person: \(self.fmZahl("pn") == 1 ? "eigene Seite" : "Fenster mit Profil"), Titel «\(self.fmText("ti"))», \(self.fmZahl("sm")) px zu rollen")
            self.ruZug(x: 200, y: h * 0.75, dx: 0, dy: -h * 0.35)
            self.bild("f1-person-gerollt")
            let zurueck = NSPredicate(format: "label BEGINSWITH %@", "Zurück")
            if da, let knopf = self.treffbar(zurueck) {
                knopf.tap()
                if !self.warteBis(8, { self.fmZahl("zl") >= 10 }) { fehler.append("«‹» führt nicht zur Firma zurück") }
                self.warte(1)
            }
            self.bild("f1-zurueck")
            if self.fmZahl("ge") > 0 { fehler.append("\(self.fmZahl("ge")) Schreibaufrufe gingen los (von der Sonde aufgehalten)") }
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - Tempo beim Tab-Wechsel (Auftrag 31.12.2026)

/// Weg z1, nur auf Wunsch: die Web-App misst sich selbst (`/heute?messen=1`, components/probe/ZeichnenProbe.tsx) und schreibt eine Tafel. Die App
/// läuft dabei ohne Sonde und ohne Film, und der Test fragt sie nicht ab: ob die Tafel steht, sieht er an drei gleichen Bildern des Schirms.
/// Danach, wieder mit Sonde, Heute in vier Arten gezeichnet. Nichts wird getippt, gesendet oder geändert
extension RundgangUITests {

    /// Die Seite liest ?messen und ?zeichnen nur, wenn sie frisch lädt; der Link der Hülle wechselt sonst ohne Laden. Neu lädt die Hülle Pfade,
    /// die mit /settings beginnen (NativeChromeViewController.pfadOeffnen): «/settings/../heute?…» ist nach den Regeln für Adressen «/heute?…»
    private func zeOeffne(_ ziel: String) throws {
        guard let roh = "/settings/..\(ziel)".addingPercentEncoding(withAllowedCharacters: .alphanumerics),
              let url = URL(string: "spacemedia://oeffne?pfad=\(roh)") else { throw Abbruch(grund: "Link ungültig") }
        app.open(url)
    }

    private func zeTafel() -> XCUIElement { app.descendants(matching: .any).matching(label("label == %@", "Messung Tab-Wechsel")).firstMatch }

    private func zeTempo() throws {
        var fehler: [String] = [], hinweise: [String] = [], teile: [String] = []
        zeMessen(&fehler, &hinweise, &teile)
        zeVergleich(&fehler, &hinweise, &teile)
        try roUrteil(fehler, hinweise, teile)
    }

    private func zeMessen(_ fehler: inout [String], _ hinweise: inout [String], _ teile: inout [String]) {
        let umgebung: [String: String] = app.launchEnvironment, argumente: [String] = app.launchArguments
        app.terminate()
        app.launchEnvironment["RUNDGANG_SONDE"] = nil
        app.launchArguments = argumente.filter { !$0.hasPrefix("-Rundgang") }
        defer { app.terminate(); app.launchEnvironment = umgebung; app.launchArguments = argumente }
        app.launch()
        // Welche Seite die App nach dem Start zeigt, ist hier gleich: nur etwas von ihr muss dastehen
        guard warteBis(120, { self.app.webViews.firstMatch.exists && self.app.webViews.firstMatch.buttons.count > 2 }) else {
            bild("z1-stand")
            fehler.append("NICHT GEMESSEN: die Seite erscheint nach dem Start ohne Sonde nicht")
            return
        }
        warte(3)
        systemDialogeWeg()
        p73Wegraeumen()
        var beginn = Date()
        do { try zeOeffne("/heute?messen=1&runden=2") } catch { fehler.append("NICHT GEMESSEN: der Link ist ungültig"); return }
        // Kürzer kann die Messung nicht sein: 39 Wechsel mit je mindestens einer halben Sekunde Ruhe
        warte(45)
        let stand: XCUIElement = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@ OR label BEGINSWITH %@ OR label BEGINSWITH %@", "Runde ", "Messung wartet", "Erster Besuch")).firstMatch
        var gleich: Int = 0, vorher = Data(), fragen: Int = 0, nochmals: Int = 0, da = false, naechste: TimeInterval = 240
        while !da, Date().timeIntervalSince(beginn) < 360 {
            let jetzt: Data = XCUIScreen.main.screenshot().pngRepresentation
            gleich = jetzt == vorher ? gleich + 1 : 0
            vorher = jetzt
            let spaet: Bool = Date().timeIntervalSince(beginn) > naechste
            if gleich >= 2 || spaet {
                fragen += 1
                da = zeTafel().exists
                gleich = 0
                if spaet { naechste += 40 }
                // Weder Tafel noch Statuszeile: die Messung läuft gar nicht, der Link kam nicht an
                if !da, nochmals < 2, !stand.exists {
                    nochmals += 1
                    fragen = 0
                    naechste = 240
                    beginn = Date()
                    try? zeOeffne("/heute?messen=1&runden=2")
                    warte(45)
                }
            }
            if !da { warte(4) }
        }
        let dauer: Int = Int(Date().timeIntervalSince(beginn))
        guard da else {
            bild("z1-stand")
            fehler.append("NICHT GEMESSEN: nach \(dauer) s keine Tafel, \(stand.exists ? "Stand «\(stand.label)»" : "auch keine Statuszeile")")
            return
        }
        warte(1)
        let tafel: XCUIElement = zeTafel()
        bild("z1-tafel")
        // Zeilen nach der Höhe zusammenfassen, je Zeile von links nach rechts
        let texte: [(y: CGFloat, x: CGFloat, t: String)] = tafel.descendants(matching: .staticText).allElementsBoundByIndex
            .map { ($0.frame.midY, $0.frame.minX, $0.label) }.filter { !$0.2.isEmpty }
        var zeilen: [(y: CGFloat, teile: [(x: CGFloat, t: String)])] = []
        for e in texte.sorted(by: { $0.y < $1.y }) {
            if let i = zeilen.indices.last, abs(zeilen[i].y - e.y) < 8 { zeilen[i].teile.append((e.x, e.t)) } else { zeilen.append((e.y, [(e.x, e.t)])) }
        }
        let worte: [String] = zeilen.map { z in z.teile.sorted { $0.x < $1.x }.map { $0.t }.joined(separator: " · ") }
        for (n, z) in worte.enumerated() { beobachtung("z1-tafel-\(n < 9 ? "0" : "")\(n + 1)", z) }
        if texte.isEmpty { hinweise.append("der Text der Tafel ist für den Test nicht lesbar, Zahlen aus dem Bild nehmen") }
        let f: CGRect = app.windows.firstMatch.frame
        if let unten = texte.map({ $0.y }).max(), unten > f.height - 40 {
            ruZug(x: f.midX, y: f.height * 0.8, dx: 0, dy: -min(unten - f.height + 100, f.height * 0.65))
            bild("z1-tafel-unten")
        }
        let ganz: String = worte.joined(separator: " ")
        let thema: String = self.thema == "hell" ? "liquid-glass" : "dark"
        if !texte.isEmpty, !ganz.contains(thema) { hinweise.append("die Tafel nennt nicht \(thema): das Aussehen stimmt nicht mit dem Gerät überein") }
        teile.append("Tafel nach \(dauer) s, ohne Sonde und ohne Film, währenddessen \(fragen - 1) Nachfragen des Tests an die App\(nochmals > 0 ? ", Link \(nochmals)× wiederholt" : "")")
        if fragen > 1 { hinweise.append("der Test fragte die App während der Messung \(fragen - 1)×, das kann einzelne Zahlen verlängern") }
    }

    /// Heute ohne Zusatz und in den drei Arten: oben und gleich weit gerollt
    private func zeVergleich(_ fehler: inout [String], _ hinweise: inout [String], _ teile: inout [String]) {
        var hoehen: [Int] = []
        mitArgumenten(["-RundgangRoll"]) {
            for art in ["", "grund", "schatten", "masken"] {
                let name: String = art.isEmpty ? "ohne" : art
                do {
                    try self.neuStarten()
                    self.p73Wegraeumen()
                    try self.zeOeffne("/heute" + (art.isEmpty ? "" : "?zeichnen=\(art)"))
                    self.warte(4)
                    let steht: Bool = self.warteBis(40) { self.seiteGeladen() && self.pfad() == "/heute" && (self.sonde()["zq"] as? String ?? "") == art }
                    let ist: String = self.sonde()["zq"] as? String ?? ""
                    _ = self.warteAufElement(20, self.label("label == %@", "Dein Tag"))
                    _ = self.warteBis(20) { !self.element("Heute wird geladen").exists }
                    self.p73Wegraeumen()
                    self.warte(3)
                    if !steht { fehler.append("\(name): die Seite zeichnet «\(ist)» statt «\(art)»") }
                    self.bild("z1-\(name)-oben")
                    let f: CGRect = self.app.windows.firstMatch.frame
                    self.ruZug(x: f.width * 0.5, y: f.height * 0.68, dx: 0, dy: -260, tempo: 400, halten: 0.4)
                    let h: Int = self.roZahl(self.ro(), "cs")
                    hoehen.append(h)
                    self.bild("z1-\(name)-gerollt")
                    teile.append("\(name): gerollt auf \(h) px")
                } catch {
                    self.bild("z1-\(name)-fehler")
                    fehler.append("\(name): \((error as? Abbruch)?.grund ?? (error as? Hinweis)?.grund ?? "\(error)")")
                }
            }
        }
        if let a = hoehen.min(), let b = hoehen.max() {
            if b < 40 { hinweise.append("Heute liess sich nicht rollen") } else if b - a > 3 { hinweise.append("die Rollhöhe der Bilder weicht um \(b - a) px ab") }
        }
    }
}

// MARK: - Seite nach «Senden» in der Mail-Liste (Auftrag 31.12.2026)

/// Weg p1, nur auf Wunsch und nur auf iOS 26 hell: dreimal «Senden» bei Postinos fertiger Antwort, während seine Figur als Video läuft, gleich
/// danach rollen und eine andere Mail öffnen. «Senden» beantwortet die Sonde (-RundgangWelle:postino), nichts geht hinaus. Kommt innert 5 s nach
/// «Senden» weder Rollen noch Tippen an, steht die Seite. Ohne laufendes Video prüft der Durchgang den Fall nicht: das steht dann als Hinweis da
extension RundgangUITests {

    private func sf() -> [String: Any] { sonde()["sf"] as? [String: Any] ?? [:] }
    private func sfZahl(_ o: [String: Any], _ k: String) -> Int { (o[k] as? NSNumber)?.intValue ?? -1 }
    /// Werte nach dem `n`-ten «Senden»; leer, solange noch der Durchgang davor zählt
    private func sfNachher(_ n: Int) -> [String: Any] {
        let o: [String: Any] = sf()
        return sfZahl(o, "n") == n ? o["r"] as? [String: Any] ?? [:] : [:]
    }

    private func pzSendenRollen() throws {
        guard kennung != "neu", thema == "hell" else { throw Bestanden(grund: "nur für iOS 26 hell bestellt, hier ausgelassen") }
        try weStart("postino", ["-RundgangViel", "-RundgangSendefigur"]) {
            var fehler: [String] = [], hinweise: [String] = [], teile: [String] = ["«Senden» beantwortet der Test, nichts geht hinaus"]
            if !self.rrFilmAn("p1-senden-rollen") { hinweise.append("Film lief nicht an") }
            defer { self.rrFilmAus("p1-senden-rollen") }
            for n in 1...3 {
                try self.pzEinmal(n, &fehler, &hinweise, &teile)
                if n < 3 { try self.pzZurListe() }
            }
            let gesendet: Int = self.weZahl("se")
            if gesendet != 3 { hinweise.append("die Nachstellung zählte \(gesendet) statt 3 Mal «Senden»") }
            try self.roUrteil(fehler, hinweise, teile)
        }
    }

    private func pzZurListe() throws {
        guard let zurueck = warteAufTreffer(8, label("label BEGINSWITH %@", "Zurück"), abY: 30) else { throw Abbruch(grund: "«Zurück» fehlt in der offenen Mail") }
        zurueck.tap()
        guard warteBis(10, { self.we()["ds"] == nil && self.weZahl("li") >= 0 }) else { throw Abbruch(grund: "«Zurück» führt nicht zur Liste") }
        warte(1)
        weNachOben()
    }

    private func pzEinmal(_ n: Int, _ fehler: inout [String], _ hinweise: inout [String], _ teile: inout [String]) throws {
        let f: CGRect = app.windows.firstMatch.frame
        let null: XCUICoordinate = app.windows.firstMatch.coordinate(withNormalizedOffset: .zero)
        guard let karte = warteAufTreffer(20, label("label BEGINSWITH %@", "Antwort an"), abY: 100) else { throw Abbruch(grund: "Durchgang \(n): keine fertige Antwort über der Liste, nicht gemessen") }
        let wer: String = String(karte.label.prefix(40)), rahmen: CGRect = karte.frame
        guard let senden = warteAufTreffer(10, label("label == %@", "Senden"), abY: 100) else { throw Abbruch(grund: "Durchgang \(n): «Senden» ist nicht tippbar") }
        let knopf = CGVector(dx: senden.frame.midX, dy: senden.frame.midY)
        // Ein Tipp auf den Titel weckt die Figur; danach hält die Sonde sie in Bewegung, bis «Senden» getippt ist
        null.withOffset(CGVector(dx: rahmen.minX + 60, dy: rahmen.minY + min(rahmen.height * 0.5, 45))).tap()
        let vonSelbst: Bool = warteBis(6) { self.sfZahl(self.sf(), "sp") == 1 }
        bild("p1-\(n)-karte")
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName("rundgang.figur" as CFString), nil, nil, true)
        _ = warteBis(3) { self.sfZahl(self.sf(), "ha") == 1 }
        let laeuft: Bool = warteBis(20) { self.sfZahl(self.sf(), "sp") == 1 }
        guard weText("f") == "postino" else { throw Abbruch(grund: "Nachstellung läuft nicht, «Senden» nicht getippt") }
        null.withOffset(knopf).tap()
        roSchwung(f.height * 0.68, f.height * 0.3, tempo: 1800)
        if !warteBis(1.5, { self.sfZahl(self.sfNachher(n), "s") >= 0 }) { roSchwung(f.height * 0.68, f.height * 0.3, tempo: 1800) }
        let andere = NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@ OR label CONTAINS %@", "Beispiel ", "Sandra Meier", "Marco Keller")
        let zeile: XCUIElement? = warteAufTreffer(6, andere, abY: 130)
        // Findet der Test keine Zeile (die Seite antwortet nicht), tippt er trotzdem mitten in die Liste
        if let zeile { zeile.tap() } else { null.withOffset(CGVector(dx: f.midX, dy: f.height * 0.5)).tap() }
        let offen: Bool = warteBis(8) { self.sfZahl(self.sfNachher(n), "o") >= 0 }
        bild("p1-\(n)-mail")
        // Die Lücken zählt die Seite 12 s lang
        warte(4)
        let ganz: [String: Any] = sf(), r: [String: Any] = sfNachher(n)
        let alter: Double = Date().timeIntervalSince1970 * 1000 - ((ganz["jz"] as? NSNumber)?.doubleValue ?? 0)
        let wo: String = "Durchgang \(n) (\(wer))"
        if ganz.isEmpty || alter > 5000 {
            fehler.append("\(wo): die Seite STEHT, sie antwortet seit \(ganz.isEmpty ? "?" : "\(Int(alter))") ms nicht mehr, Video vor «Senden» \(laeuft ? "lief" : "lief nicht")")
            throw Abbruch(grund: (fehler + teile).joined(separator: "; "))
        }
        guard sfZahl(ganz, "n") == n else { throw Abbruch(grund: (["\(wo): der Tipp auf «Senden» kam nicht an, nicht gemessen"] + fehler + teile).joined(separator: "; ")) }
        let video: Bool = sfZahl(r, "v") == 1
        let finger: Int = sfZahl(r, "f"), rollt: Int = sfZahl(r, "s"), tipp: Int = sfZahl(r, "lt"), auf: Int = sfZahl(r, "o")
        let ablauf: String = (r["ev"] as? [String] ?? []).joined(separator: ", ")
        teile.append("\(wo): Video \(video ? "LIEF beim Tipp (bei \(sfZahl(r, "vt")) von \(sfZahl(r, "vd")) ms, \(vonSelbst ? "vom Tipp auf die Karte geweckt" : "vom Test geweckt"))" : "lief NICHT"), danach [\(ablauf)]; Finger nach \(finger) ms, Liste rollt nach \(rollt) ms, Tipp nach \(tipp) ms, Mail offen nach \(auf) ms; längster Stillstand der Seite \(sfZahl(r, "g")) ms, zwischen zwei Bildern \(sfZahl(r, "b")) ms")
        if !video { hinweise.append("\(wo): die Figur war beim Tipp ein Standbild, der Fall ist hier nicht geprüft") }
        if rollt < 0 { fehler.append("\(wo): die Liste rollt nach «Senden» nicht") } else if rollt > 5000 {
            if finger > 4000 { hinweise.append("\(wo): der Finger kam erst nach \(finger) ms an") } else { fehler.append("\(wo): die Liste reagiert erst nach \(rollt) ms") }
        }
        if !offen || auf < 0 { fehler.append("\(wo): die andere Mail öffnet nicht") } else if auf - tipp > 5000 { fehler.append("\(wo): die andere Mail öffnet erst \(auf - tipp) ms nach dem Tipp") }
        if sfZahl(r, "g") >= 1000 { hinweise.append("\(wo): die Seite stand \(sfZahl(r, "g")) ms am Stück") }
        if !offen { throw Abbruch(grund: (fehler + hinweise + teile).joined(separator: "; ")) }
    }
}

// MARK: - Rollen mit Schwung (Auftrag 30.12.2026: handy-unschaerfe-leer)

/// Wege q1 bis q4, nur auf Wunsch. Je Stelle ein Bild vorher, eines mitten im Rollen und eines danach; ob der Kopf klar über der Kante
/// bleibt, entscheidet das Bild. Sonde -RundgangRoll misst Strecke, Schwung und Lücken und ob oben eine weiche Kante liegt. Nichts wird
/// geschrieben. Nicht mehr am Handy: Abos in der Mail, Mail in einer Sitzung, Menü und altes Blatt (nur Tablet)
extension RundgangUITests {

    private func ro() -> [String: Any] { sonde()["ro"] as? [String: Any] ?? [:] }
    private func roZahl(_ r: [String: Any], _ k: String) -> Int { (r[k] as? NSNumber)?.intValue ?? -1 }

    private func roSchwung(_ y1: CGFloat, _ y2: CGFloat, tempo: CGFloat = 2600) {
        let f: CGRect = app.windows.firstMatch.frame
        let start = app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.width * 0.5, dy: y1))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: y2 - y1)), withVelocity: XCUIGestureVelocity(rawValue: tempo), thenHoldForDuration: 0)
    }

    /// Bild aus der Serie sichern. Die Adresse des Kontos kann mitgerollt sein: alles zwischen ihrer Stelle vorher und nachher wird schwarz
    private func roSichern(_ name: String, _ aufnahme: XCUIScreenshot, _ vor: [CGRect], _ nach: [CGRect]) {
        var png: Data? = aufnahme.pngRepresentation
        if !vor.isEmpty || !nach.isEmpty {
            let f: CGRect = app.windows.firstMatch.frame
            var decke: CGRect = f
            if vor.count == nach.count {
                let oben: CGFloat = (vor + nach).map { $0.minY }.min() ?? 0, unten: CGFloat = (vor + nach).map { $0.maxY }.max() ?? f.height
                decke = CGRect(x: 0, y: oben - 60, width: f.width, height: unten - oben + 120)
            }
            png = geschwaerzt(aufnahme.image, [decke])
        }
        guard let png else { return }
        try? png.write(to: ausgabe.appendingPathComponent("\(name)-ios-\(kennung)-\(thema).png"))
    }

    /// Eine Stelle: vorher, mitten im Rollen, danach. `kopf`: Seite mit weicher Kante oben, die es in Ruhe nicht gibt. `eingabe`: Anmeldung,
    /// dort nur Bilder mit leerem Feld
    private func roStelle(_ kurz: String, _ wo: String, hoch: Bool = true, kopf: Bool = false, eingabe: XCUIElement? = nil,
                          _ fehler: inout [String], _ hinweise: inout [String], _ teile: inout [String]) throws {
        let f: CGRect = app.windows.firstMatch.frame
        var y1: CGFloat = f.height * (hoch ? 0.72 : 0.35), y2: CGFloat = f.height * (hoch ? 0.3 : 0.75)
        if app.keyboards.firstMatch.exists {
            let rand: CGFloat = app.keyboards.firstMatch.frame.minY - 54
            y1 = max(rand - 12, 60); y2 = max(rand * 0.25, 20)
        }
        if kopf { for _ in 0..<4 where roZahl(ro(), "cs") > 1 { roSchwung(f.height * 0.4, f.height * 0.75, tempo: 1200); warte(1.5) } }
        warte(1)
        let vor: [CGRect] = eingabe == nil ? adressFlaechen() : []
        var leer = true
        if let eingabe { leer = try rrAnmeldeBild("\(kurz)-vorher", eingabe).contains("Feld leer") } else { bild("\(kurz)-vorher") }
        let v: [String: Any] = ro()
        guard !v.isEmpty else { throw Abbruch(grund: "\(wo): die Sonde für das Rollen antwortet nicht") }
        var serie: [(zeit: Double, bild: XCUIScreenshot)] = []
        var m: [String: Any] = [:]
        // Ein Blatt auf halber Höhe nimmt den ersten Zug für sich: dann rollt erst der zweite
        // Bei offener Tastatur beginnt der dritte Zug weiter oben: dicht über ihr könnte sie den Finger für sich nehmen
        let tastatur: Bool = app.keyboards.firstMatch.exists
        var zug: Int = 0, weg: Int = 0
        for nr in 1...(tastatur ? 3 : 2) {
            serie = []
            zug = nr
            if nr == 3 { roSchwung(y1 * 0.62, max(y1 * 0.12, 20), tempo: 900) } else { roSchwung(y1, y2) }
            for _ in 0..<5 {
                let davor: Double = Date().timeIntervalSince1970
                let aufnahme: XCUIScreenshot = XCUIScreen.main.screenshot()
                serie.append(((davor + Date().timeIntervalSince1970) * 500, aufnahme))
            }
            warte(2)
            m = ro()
            // Am Rollweg selbst gemessen: Läuft schon der erste Zug bis ans Ende, sieht die Sonde davon manchmal nur den Rest, und der zweite hat nichts mehr zu rollen
            weg = abs(roZahl(m, "cs") - roZahl(v, "cs"))
            if abs(roZahl(m, "px")) >= 40 || weg >= 40 || roZahl(v, "cm") <= 4 { break }
        }
        let nach: [CGRect] = eingabe == nil ? adressFlaechen() : []
        let t1: Double = (m["t1"] as? NSNumber)?.doubleValue ?? 0, t2: Double = (m["t2"] as? NSNumber)?.doubleValue ?? 0
        let mitten: [XCUIScreenshot] = serie.filter { $0.zeit > t1 + 20 && $0.zeit < t2 - 40 }.map { $0.bild }
        let luecke: Int = roZahl(m, "lu"), rollt: Int = m["px"] == nil ? 0 : abs(roZahl(m, "px")), schwung: Int = m["sw"] == nil ? 0 : abs(roZahl(m, "sw"))
        if eingabe == nil || leer, let erstes = mitten.first ?? serie.first?.bild {
            roSichern("\(kurz)-rollen", erstes, vor, nach)
            if luecke >= 250 { for (n, s) in serie.enumerated() { roSichern("\(kurz)-serie-\(n + 1)", s.bild, vor, nach) } }
        } else { hinweise.append("\(wo): Feld nicht leer, kein Bild mitten im Rollen") }
        if let eingabe { _ = try rrAnmeldeBild("\(kurz)-nachher", eingabe) } else { bild("\(kurz)-nachher") }
        let roller: String = (m["kl"] as? String) ?? (v["ck"] as? String) ?? "", platz: Int = roZahl(v, "cm")
        var satz: String = "\(wo): \(rollt) px gerollt, davon \(schwung) px mit Schwung, grösste Lücke \(luecke) ms, \(mitten.count) von \(serie.count) Bildern mitten im Rollen, Roller \(roller)"
        if let ios = v["ios"] as? String, !ios.isEmpty { satz += ", overflow-scrolling \(ios)" }
        if max(rollt, weg) < min(40, max(5, platz / 2)) {
            if platz <= 4 { hinweise.append("\(wo): der Inhalt passt ganz ins Bild, nichts zu rollen") } else {
                let hinten: [String] = v["hi"] as? [String] ?? [], finger: [String: Any] = m["fg"] as? [String: Any] ?? [:]
                let wie: String = "nach \(zug) Zügen, Finger \(roZahl(finger, "tn"))× in der Seite, zuletzt auf \(finger["tg"] as? String ?? "?"), \(roZahl(finger, "mn")) Bewegungen, davon \(roZahl(finger, "dp")) aufgehalten"
                // Leerer Platz am Ende ist kein Fehler, verdeckter Inhalt schon
                if tastatur, hinten.isEmpty { hinweise.append("\(wo): rollt nicht (\(rollt) von \(platz) px), hinter der Tastatur liegt aber kein Inhalt; \(wie)") } else {
                    fehler.append("\(wo): rollt nicht (\(rollt) von \(platz) px)\(hinten.isEmpty ? "" : ", hinter der Tastatur liegt «\(hinten.joined(separator: "», «"))»"); \(wie)")
                }
            }
        } else {
            if schwung < 20, platz > 300 { hinweise.append("\(wo): nach dem Loslassen kein Schwung") }
            if zug == 3 { fehler.append("\(wo): zwei Züge dicht über der Tastatur rollen nicht, erst einer aus der Mitte") }
            if luecke >= 250 { hinweise.append("\(wo): das Rollen stockte \(luecke) ms, Serie ansehen") }
            if mitten.isEmpty { hinweise.append("\(wo): kein Bild der Serie fiel ins Rollen, im Film ansehen") }
        }
        if kopf {
            let anfang: Int = roZahl(v, "cs")
            satz += ", Kante oben vorher \(roZahl(v, "ra") == 1 ? "da" : "weg") (Stand \(anfang)), gerollt \(roZahl(m, "ra") == 1 ? "da" : "weg")"
            if anfang <= 1, roZahl(v, "ra") == 1 { fehler.append("\(wo): am Anfang liegt oben schon die weiche Kante") }
            if rollt >= 40, roZahl(m, "st") > 1, roZahl(m, "ra") != 1 { fehler.append("\(wo): gerollt fehlt die weiche Kante oben") }
            for _ in 0..<6 where roZahl(ro(), "cs") > 1 { roSchwung(f.height * 0.4, f.height * 0.8, tempo: 1500); warte(1.8) }
            let e: [String: Any] = ro()
            if roZahl(e, "cs") <= 1, roZahl(e, "ra") == 1 { fehler.append("\(wo): zurück am Anfang bleibt die weiche Kante liegen") }
        }
        teile.append(satz)
    }

    /// Ein Teil darf scheitern, die übrigen laufen weiter
    private func roTeil(_ kurz: String, _ fehler: inout [String], _ block: (inout [String]) throws -> Void) {
        do { try block(&fehler) } catch {
            bild("\(kurz)-fehler")
            fehler.append("\(kurz): \((error as? Abbruch)?.grund ?? (error as? Hinweis)?.grund ?? "\(error)")")
        }
    }

    private func roUrteil(_ fehler: [String], _ hinweise: [String], _ teile: [String]) throws {
        if fehler.isEmpty, !hinweise.isEmpty { throw Hinweis(grund: (hinweise + teile).joined(separator: "; ")) }
        try ruUrteil(fehler, hinweise + teile)
    }

    /// q1: Faden im Chat, dann Heute, Kalender, Mail und Dateien vom Anfang an
    private func roSeiten() throws {
        try mitArgumenten(["-RundgangRoll", "-RundgangViel"]) {
            try self.neuStarten()
            var fehler: [String] = [], hinweise: [String] = [], teile: [String] = []
            try self.rrGehe("/chat")
            if !self.rrFilmAn("q1-rollen") { hinweise.append("Film lief nicht an") }
            defer { self.rrFilmAus("q1-rollen") }
            self.roTeil("q1-chat", &fehler) { (fe: inout [String]) in
                guard self.warteBis(20, { (self.zahl("ft") ?? -1) >= 0 }) else { throw Abbruch(grund: "Faden erscheint nicht") }
                self.warte(2)
                _ = self.rrFadenFuellen()
                _ = self.rrErsteNachricht(30)
                try self.roStelle("q1-chat", "Chat", hoch: false, &fe, &hinweise, &teile)
            }
            let seiten: [(pfad: String, kurz: String, wo: String, anker: String)] = [
                ("/heute", "q1-heute", "Heute", "Dein Tag"), ("/calendar", "q1-kalender", "Kalender", "(erfunden)"),
                ("/mail", "q1-mail", "Mail", "Messestand Bern"), ("/dateien", "q1-dateien", "Dateien", ""),
            ]
            for s in seiten {
                self.roTeil(s.kurz, &fehler) { (fe: inout [String]) in
                    try self.rrGehe(s.pfad)
                    if !s.anker.isEmpty, !self.rrText("label CONTAINS %@", s.anker).waitForExistence(timeout: 30) { throw Abbruch(grund: "der Inhalt erscheint nicht") }
                    self.warte(2)
                    try self.roStelle(s.kurz, s.wo, kopf: true, &fe, &hinweise, &teile)
                }
            }
            try self.roUrteil(fehler, hinweise, teile)
        }
    }

    /// q2: Einstellungen (am Handy ein Blatt), darin «Datenschutz und KI» und eine Person der erfundenen Firma
    private func roEinstellungen() throws {
        try mitArgumenten(["-RundgangRoll", "-RundgangFirma"]) {
            try self.neuStarten()
            var fehler: [String] = [], hinweise: [String] = [], teile: [String] = ["Firma und Personen erfunden"]
            self.roTeil("q2-konto", &fehler) { (fe: inout [String]) in
                try self.rrKonto()
                try self.roStelle("q2-konto", "Blatt Einstellungen", &fe, &hinweise, &teile)
            }
            self.roTeil("q2-seite", &fehler) { (fe: inout [String]) in
                try self.rrKonto()
                guard let zeile = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "Datenschutz und KI"), abY: 140) else { throw Abbruch(grund: "Zeile «Datenschutz und KI» fehlt") }
                zeile.tap()
                self.warte(4)
                try self.roStelle("q2-seite", "Seite Datenschutz und KI", &fe, &hinweise, &teile)
            }
            self.roTeil("q2-fenster", &fehler) { (fe: inout [String]) in
                try self.rrKonto()
                guard let zeile = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "Firma und Team"), abY: 140) else { throw Abbruch(grund: "Zeile «Firma und Team» fehlt") }
                zeile.tap()
                guard self.warteBis(20, { self.fmZahl("zl") >= 10 }) else { throw Abbruch(grund: "die Personen der Firma erscheinen nicht") }
                self.warte(1)
                guard let person = self.warteAufTreffer(8, self.label("label CONTAINS %@", "Anna Beispiel"), abY: 140) else { throw Abbruch(grund: "Zeile «Anna Beispiel» ist nicht tippbar") }
                person.coordinate(withNormalizedOffset: CGVector(dx: 0.35, dy: 0.5)).tap()
                self.warte(3)
                try self.roStelle("q2-fenster", "Person in Firma und Team", &fe, &hinweise, &teile)
            }
            if self.fmZahl("ge") > 0 { fehler.append("\(self.fmZahl("ge")) Schreibaufrufe gingen los (von der Sonde aufgehalten)") }
            try self.roUrteil(fehler, hinweise, teile)
        }
    }

    /// q2: Modell und Termin mit der grössten Schrift, sonst passt ihr Inhalt ganz ins Bild; dazu «Frühere Chats»
    private func roBlaetter() throws {
        defer { _ = grStelle("large") }
        var fehler: [String] = [], hinweise: [String] = [], teile: [String] = []
        if !grStelle("accessibility-extra-extra-extra-large") { hinweise.append("grösste Schrift liess sich nicht stellen") }
        roTeil("q2-modell", &fehler) { (fe: inout [String]) in
            try self.mitArgumenten(["-RundgangRoll", "-RundgangGross"]) {
                try self.neuStarten()
                try self.rrGehe("/chat")
                try self.tippe(self.element(Name.plus, beginnt: true, in: self.web), "Plus im Eingabefeld", sekunden: 20)
                self.warte(1)
                try self.tippe(self.element(Name.modell, beginnt: true, in: self.web, ausser: Name.plus), "Eintrag Modell")
                self.warte(2)
                try self.roStelle("q2-modell", "Blatt Modell", &fe, &hinweise, &teile)
            }
        }
        roTeil("q2-termin", &fehler) { (fe: inout [String]) in
            try self.mitArgumenten(["-RundgangRoll", "-RundgangGross", "-RundgangTermine"]) {
                try self.neuStarten()
                try self.kmSeite()
                try self.kmTag(1)
                self.kmTippe(try self.kmTermin("Besichtigung Dachstock"))
                guard self.warteBis(8, { self.kmZahl("at") == 1 }) else { throw Abbruch(grund: "das Blatt des Termins öffnet nicht") }
                self.warte(1.5)
                try self.roStelle("q2-termin", "Blatt Termin", &fe, &hinweise, &teile)
            }
        }
        _ = grStelle("large")
        roTeil("q2-chats", &fehler) { (fe: inout [String]) in
            try self.mitArgumenten(["-RundgangRoll", "-RundgangZug", "-RundgangZugChats"]) {
                try self.neuStarten()
                try self.rrGehe("/chat")
                guard let kapsel = self.warteAufTreffer(20, self.label("label BEGINSWITH %@", "SPACE Bot")) else { throw Abbruch(grund: "Kapsel «SPACE Bot» fehlt") }
                kapsel.tap()
                guard let frueher = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "Frühere Chats")) else { throw Abbruch(grund: "«Frühere Chats» fehlt im Blatt des Bots") }
                frueher.tap()
                guard self.warteAufTreffer(10, self.label("label BEGINSWITH %@", "Test-Chat 02"), abY: 150) != nil else { throw Abbruch(grund: "die nachgestellten Chats fehlen") }
                self.warte(1)
                try self.roStelle("q2-chats", "Blatt Frühere Chats", &fe, &hinweise, &teile)
            }
        }
        try roUrteil(fehler, hinweise, teile)
    }

    /// q3: Zusammenfassung im Blatt der offenen Mail; der Text ist erfunden, kein Modell läuft
    private func roMail() throws {
        try mitArgumenten(["-RundgangRoll"]) {
            try self.neuStarten()
            var fehler: [String] = [], hinweise: [String] = [], teile: [String] = ["Zusammenfassung nachgestellt"]
            try self.rrMailOeffnen("Messestand Bern")
            if !self.rrFilmAn("q3-rollen") { hinweise.append("Film lief nicht an") }
            defer { self.rrFilmAus("q3-rollen") }
            guard let knopf = self.warteAufTreffer(10, self.label("label ENDSWITH %@", "zu dieser Mail"), abY: 300) else { throw Abbruch(grund: "der Knopf des Bots fehlt an der Mail") }
            knopf.tap()
            guard let zeile = self.warteAufTreffer(10, self.label("label BEGINSWITH %@", "Zusammenfassen")) else { self.bild("q3-zusammenfassung-vorher"); throw Abbruch(grund: "«Zusammenfassen» fehlt im Blatt") }
            zeile.tap()
            guard self.rrText("label CONTAINS %@", "Punkt 1.").waitForExistence(timeout: 12) else { self.bild("q3-zusammenfassung-vorher"); throw Abbruch(grund: "die nachgestellte Zusammenfassung erscheint nicht") }
            self.warte(1.5)
            try self.roStelle("q3-zusammenfassung", "Zusammenfassung der Mail", &fehler, &hinweise, &teile)
            try self.roUrteil(fehler, hinweise, teile)
        }
    }

    private func roAuth() -> [String: Any] { ro()["au"] as? [String: Any] ?? [:] }

    /// Tastatur zu mit einem Tipp auf leere Fläche am Rand. Ein Tipp in die Mitte traf nach dem Rollen «Weiter» (Lauf 52906867114)
    private func roTastaturWeg(quer: Bool, _ wo: String, _ hinweise: inout [String]) {
        let tastatur = app.keyboards.firstMatch
        guard tastatur.exists else { return }
        let f: CGRect = app.windows.firstMatch.frame
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: quer ? f.width * 0.12 : 8, dy: (tastatur.frame.minY - 54) * 0.6)).tap()
        if !warteBis(3, { !self.app.keyboards.firstMatch.exists }) {
            hinweise.append("\(wo): ein Tipp neben das Feld schliesst die Tastatur nicht")
            rrTastaturZu()
        }
        warte(2)
    }

    /// Wo die Anmeldeseite ohne Tastatur steht. `ruhe`: Oberkante des Inhalts gleich nach dem Start; passt er ganz ins Bild und steht
    /// trotzdem höher, hat die Tastatur die Seite hochgeschoben zurückgelassen
    private func roStand(_ kurz: String, _ wo: String, ruhe: Int?, eingabe: XCUIElement, _ fehler: inout [String], _ teile: inout [String]) throws {
        _ = try rrAnmeldeBild(kurz, eingabe)
        let a: [String: Any] = roAuth()
        guard !a.isEmpty else { throw Abbruch(grund: "\(wo): die Sonde findet die Anmeldeseite nicht") }
        if app.keyboards.firstMatch.exists { throw Abbruch(grund: "\(wo): die Tastatur geht nicht zu") }
        // Zahlen für die Suche im Web-Code: hält die Seite die Stelle fest, oder zeigt nur iOS die alte?
        let rahmen: CGRect = eingabe.exists ? eingabe.frame : .null
        beobachtung(kurz, "\(a["zl"] as? String ?? "keine Zahlen"), Feld laut Bedienungshilfe \(rahmen.minY.isFinite ? "\(Int(rahmen.minY.rounded()))" : "fehlt")")
        let y1: Int = roZahl(a, "y1"), y2: Int = roZahl(a, "y2"), ih: Int = roZahl(a, "ih")
        var satz: String = "\(wo): Inhalt von \(y1) bis \(y2) px bei \(ih) px Höhe, Seite gerollt \(roZahl(a, "st")) von \(roZahl(a, "sm")) px, Fenster \(roZahl(a, "wy")) px"
        satz += ", Abstand unten \(roZahl(a, "pb")) px, Tastatur laut Seite \(a["kb"] as? String ?? "?"), verdeckt laut Seite \(a["ob"] as? String ?? "?") (Bild \(kurz))"
        if let ruhe {
            let passt: Bool = ruhe + y2 - y1 <= ih
            if passt, y1 < ruhe - 16 {
                fehler.append("\(wo): die Seite bleibt \(ruhe - y1) px hochgeschoben, obwohl alles auf den Bildschirm passt (Bild \(kurz))")
            } else { satz += passt ? ", steht wie vor der Tastatur" : ", passt nicht ganz auf den Bildschirm" }
        }
        teile.append(satz)
    }

    /// q4: Anmeldung bei offener Tastatur, hoch und quer; vor dem Anmelden, das Feld bleibt leer. Nach jeder Lage: wo die Seite ohne
    /// Tastatur steht. Quer beginnt mit einem Neustart, damit der Stand aus dem Hochformat nicht mitkommt
    private func roAnmeldung() throws {
        defer { XCUIDevice.shared.orientation = .portrait; warte(2) }
        try mitArgumenten(["-RundgangRoll"]) {
            try self.starten()
            self.systemDialogeWeg()
            var fehler: [String] = [], hinweise: [String] = [], teile: [String] = [], ruheHoch: Int?
            for (kurz, wo, quer) in [("q4-hoch", "Anmeldung hoch", false), ("q4-quer", "Anmeldung quer", true)] {
                if quer { try self.starten(); self.systemDialogeWeg(); try self.weQuer(true) }
                let eingabe: XCUIElement = self.feld(Name.email)
                guard self.pfad() == "/login", eingabe.waitForExistence(timeout: 25) else { throw Abbruch(grund: "Anmeldeseite erscheint nicht") }
                self.warte(2)
                self.roTastaturWeg(quer: quer, wo, &hinweise)
                try self.roStand("\(kurz)-anfang", "\(wo), vor der Tastatur", ruhe: nil, eingabe: eingabe, &fehler, &teile)
                let ruhe: Int = self.roZahl(self.roAuth(), "y1")
                if !quer { ruheHoch = ruhe }
                try self.tippe(eingabe, "Feld E-Mail")
                try self.warteAufTastatur("Feld E-Mail")
                self.warte(1.5)
                try self.roStelle(kurz, wo, eingabe: eingabe, &fehler, &hinweise, &teile)
                self.roTastaturWeg(quer: quer, wo, &hinweise)
                try self.roStand("\(kurz)-tastatur-zu", "\(wo), Tastatur zu", ruhe: ruhe, eingabe: eingabe, &fehler, &teile)
            }
            try self.weQuer(false)
            try self.roStand("q4-zurueck-hoch", "Anmeldung zurück im Hochformat", ruhe: ruheHoch, eingabe: self.feld(Name.email), &fehler, &teile)
            try self.roUrteil(fehler, hinweise, teile)
        }
    }
}

// MARK: - Unschärfe oben und unten im Chat (Auftrag 30.12.2026, vorher und nachher)

/// Wege w1 bis w4, nur auf Wunsch. Der Faden ist erfunden und immer derselbe (Sonde, -RundgangWhats), gesendet wird nichts. Angehalten wird
/// auf festen Massen, damit vorher und nachher dieselbe Zeile unter Kopf und Feld steht. Bildzeiten: Simulator auf einem GitHub-Mac, kein
/// iPhone; sie zählen nur im Vergleich zweier Läufe
extension RundgangUITests {

    private func wh() -> [String: Any] { sonde()["wh"] as? [String: Any] ?? [:] }
    private func whZahl(_ k: String) -> Double { (wh()[k] as? NSNumber)?.doubleValue ?? -99 }

    private func whBefehl(_ art: String) {
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName("rundgang.whats.\(art)" as CFString), nil, nil, true)
    }

    private func whOeffnen() throws {
        try neuStarten()
        try rrGehe("/chat")
        guard warteBis(30, { self.whZahl("da") == 1 && self.whZahl("m") > 3000 }) else { throw Abbruch(grund: "der nachgestellte Faden erscheint nicht (\(Int(whZahl("m"))) px zu rollen)") }
        warte(2)
        // Ein Zug von Hand löst den Verlauf vom Ende
        roSchwung(330, 520, tempo: 700)
        warte(2)
    }

    private func whStelle(_ art: String = "stelle") throws -> String {
        // Lauf 52735572340, iOS 26 dunkel: die Werte blieben 20 s stehen. Darum ein zweiter Versuch, und die Zeile sagt, wie alt der letzte Wert ist
        let da = { () -> Bool in self.whZahl("ok") != 0 && self.whZahl("ok") != 9 }
        whBefehl(art)
        warte(1.1)
        if !warteBis(15, da) {
            beobachtung("stelle-wartet", "nach 16 s kein Stand (\(art)), Wert der Sonde \(Int(Date().timeIntervalSince1970 - whZahl("tz") / 1000)) s alt, \(Int(whZahl("zg"))) Züge; zweiter Versuch")
            whBefehl(art)
            warte(1.1)
            _ = warteBis(40, da)
        }
        guard whZahl("ok") == 1 else { throw Abbruch(grund: "die Stelle im Faden ist nicht erreicht (\(Int(whZahl("ok"))), Wert der Sonde \(Int(Date().timeIntervalSince1970 - whZahl("tz") / 1000)) s alt)") }
        warte(1.2)
        let w: [String: Any] = wh()
        let o: [Any] = w["o"] as? [Any] ?? [], u: [Any] = w["u"] as? [Any] ?? []
        guard o.count == 2, u.count == 2 else { throw Abbruch(grund: "die Zeilen unter Kopf und Feld fehlen") }
        return "oben «\(o[0])» Mitte \(o[1]) (Kopf endet \(whZahl("k"))), unten «\(u[0])» Mitte \(u[1]) (Feld beginnt \(whZahl("f"))), Stand \(Int(whZahl("s"))) von \(Int(whZahl("m")))"
    }

    /// Erst langsam mit dem Finger, dann mit Schwung
    private func whRollen() {
        roSchwung(620, 300, tempo: 240)
        roSchwung(640, 260, tempo: 2600)
        warte(2.6)
    }

    /// w4: Anfang und Ende des Verlaufs, bei offener Tastatur gerollt, und eine Tabelle, die unter Kopf und Feld durchläuft
    private func whLagen() throws {
        var fehler: [String] = [], teile: [String] = []
        var fehlt: String?
        try mitArgumenten(["-RundgangWhats"]) {
            try self.whOeffnen()
            for (art, name) in [("ende", "Ende"), ("anfang", "Anfang")] {
                self.whBefehl(art)
                self.warte(1.1)
                guard self.warteBis(15, { self.whZahl("ok") == 1 }) else { fehler.append("\(name) nicht erreicht"); self.bild("w4-\(art)"); continue }
                self.warte(1.2)
                self.bild("w4-\(art)")
                let s: Int = Int(self.whZahl("s")), m: Int = Int(self.whZahl("m"))
                teile.append("\(name): Stand \(s) von \(m)")
                if art == "ende" ? s < m - 2 : s > 0 { fehler.append("\(name): der Verlauf steht nicht dort") }
            }
            self.roTeil("w4-tastatur", &fehler) { (_: inout [String]) in
                _ = try self.whStelle()
                try self.tippe(self.feld(Name.eingabe), "Eingabefeld")
                try self.warteAufTastatur("Eingabefeld")
                self.warte(1.5)
                let satz: String = try self.whStelle("tast")
                self.bild("w4-tastatur")
                teile.append("Tastatur \(self.app.keyboards.firstMatch.exists ? "offen" : "zu"): \(satz)")
                if !self.app.keyboards.firstMatch.exists { throw Abbruch(grund: "die Tastatur ging beim Rollen zu") }
            }
        }
        roTeil("w4-tabelle", &fehler) { (_: inout [String]) in
            try self.mitArgumenten(["-RundgangWhats", "-RundgangWhatsTabelle"]) {
                try self.whOeffnen()
                // Zuerst zum Fliesstext derselben Antwort, damit ihre Zeile gezeichnet ist
                _ = try self.whStelle()
                let satz: String = try self.whStelle("tab")
                self.bild("w4-tabelle")
                teile.append("Tabelle: \(satz)")
            }
        }
        // Helles Foto (gerechnet, ohne Personen) hinter Pille und Feld: bleibt «SPACE Bot fragen» lesbar?
        roTeil("w4-foto", &fehler) { (_: inout [String]) in
            try self.mitArgumenten(["-RundgangWhats", "-RundgangWhatsFoto"]) {
                try self.whOeffnen()
                _ = try self.whStelle()
                do { teile.append("Foto: \(try self.whStelle("foto"))") } catch { fehlt = "\((error as? Abbruch)?.grund ?? "?"), \(self.wh()["o"] ?? "") \(self.wh()["u"] ?? "")" }
                self.bild("w4-foto")
                if let fehlt { throw Abbruch(grund: fehlt) }
            }
        }
        try ruUrteil(fehler, teile)
    }

    private func whBild() throws {
        try mitArgumenten(["-RundgangWhats"]) {
            try self.whOeffnen()
            let satz: String = try self.whStelle()
            self.bild("w1-chat")
            throw Bestanden(grund: satz)
        }
    }

    private func whFilm() throws {
        try mitArgumenten(["-RundgangWhats"]) {
            try self.whOeffnen()
            let satz: String = try self.whStelle()
            guard self.rrFilmAn("w2-rollen") else { self.rrFilmAus("w2-rollen"); throw Abbruch(grund: "der Film lief nicht an") }
            self.whRollen()
            let bis: Int = Int(self.whZahl("s"))
            self.rrFilmAus("w2-rollen")
            throw Bestanden(grund: "\(satz); gerollt bis \(bis)")
        }
    }

    private func whSatz(_ k: String) -> String? {
        guard let w = wh()[k] as? [String: Any] else { return nil }
        let z = { (n: String) -> String in "\((w[n] as? NSNumber) ?? -1)" }
        return "\(z("n")) Bilder, Mittel \(z("mi")), 95 % \(z("p")), längste \(z("mx")), über 25 ms \(z("v"))\((w["ro"] as? NSNumber)?.intValue == 1 ? "" : " (ohne Bewegung)")"
    }

    /// Ohne Film. Zuerst drei Sekunden in Ruhe als Grundlinie, dann fünfmal dasselbe Rollen
    private func whZeiten() throws {
        try mitArgumenten(["-RundgangWhats"]) {
            try self.whOeffnen()
            var teile: [String] = ["Zeiten in ms, Simulator"], fehler: [String] = []
            for runde in 0...5 {
                _ = try self.whStelle()
                let vorher: Double = self.whZahl("nr")
                self.whBefehl("an")
                self.warte(0.5)
                if runde == 0 { self.warte(3) } else { self.whRollen() }
                self.whBefehl("aus")
                let name: String = runde == 0 ? "Ruhe" : "Runde \(runde)"
                guard self.warteBis(10, { self.whZahl("nr") > vorher }), let seite = self.whSatz("js"), let app = self.whSatz("na") else { fehler.append("\(name): keine Messung"); continue }
                if runde > 0, seite.contains("ohne Bewegung") { fehler.append("\(name): der Verlauf rollte nicht") }
                teile.append("\(name): Seite \(seite) / App \(app)")
            }
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - Köpfe auf einer Linie und «Nachrichten» am Handy (Auftrag 29.12.2026, übernächste Runde)

/// Wege n1 bis n7, nur auf Wunsch. Sonde -RundgangKopf: Unterhaltungen, zwei Sitzungen und der Kalender ohne Konto sind erfunden,
/// nichts wird geschrieben. Die Knöpfe misst das System (auch die von iOS gezeichneten), die Mitte des Kopfs misst die Seite.
extension RundgangUITests {

    private func nk() -> [String: Any] { sonde()["nk"] as? [String: Any] ?? [:] }
    private func nkZahl(_ k: String) -> Int { (nk()[k] as? NSNumber)?.intValue ?? -1 }
    private func nkText(_ k: String) -> String { nk()[k] as? String ?? "" }
    private func nkReihe(_ k: String) -> [Double] { (nk()[k] as? [NSNumber])?.map { $0.doubleValue } ?? [] }
    private func nkLage(_ k: String) -> [Double]? { let l: [Double] = nkReihe(k); return l.count == 4 ? l : nil }
    private func nkPt(_ w: Double) -> String { String(format: "%.1f", w) }

    /// Knöpfe im Kopf und, wo die Seite dort etwas zeigt, dessen Mitte: alle auf einer Linie (höchstens 1,5 pt). Bei zwei Zeilen Titel
    /// zählt die Oberkante. `mitte`: es muss etwas in der Mitte stehen; `quer`: nur messen, der Vergleich mit vorher geschieht am Bild
    private func nkLinie(_ wo: String, mitte: Bool, quer: Bool = false, mindestens: Int = 1, _ teile: inout [String]) -> [String] {
        let grenze: CGFloat = quer ? 66 : 124
        let mi: [Double]? = nkLage("mi")
        var fehler: [String] = [], mitten: [Double] = [], oben: [Double] = [], namen: [String] = []
        let alle: [XCUIElement] = app.buttons.allElementsBoundByIndex.filter { (el: XCUIElement) -> Bool in
            guard el.exists else { return false }
            let f: CGRect = el.frame
            guard f.midY > 0, f.midY < grenze, f.height >= 20, f.width >= 20, el.isHittable else { return false }
            // Die Kapsel in der Mitte ist selbst ein Knopf: sie zählt unten
            if let mi { return abs(Double(f.midX) - (mi[2] + mi[3]) / 2) > 3 || abs(Double(f.width) - (mi[3] - mi[2])) > 6 }
            return true
        }
        for el in alle {
            let f: CGRect = el.frame
            mitten.append(Double(f.midY)); oben.append(Double(f.minY))
            namen.append("«\(el.label.prefix(24))» Mitte \(nkPt(Double(f.midY)))")
        }
        // Knöpfe mit aria-haspopup sind für das System keine Knöpfe: Profilbild, Glocke und «…» über Namen oder die Seite
        var anzahl: Int = alle.count
        let dazu = { (name: String, oberkante: Double, unterkante: Double) -> Void in
            if namen.contains(where: { $0.hasPrefix("«\(name.prefix(24))»") }) { return }
            mitten.append((oberkante + unterkante) / 2); oben.append(oberkante); anzahl += 1
            namen.append("«\(name.prefix(24))» Mitte \(self.nkPt((oberkante + unterkante) / 2))")
        }
        for k in (nk()["kn"] as? [[String: Any]]) ?? [] {
            guard let l = (k["l"] as? [NSNumber])?.map({ $0.doubleValue }), l.count == 4, (k["w"] as? NSNumber)?.intValue != 1, l[0] > 0, l[1] < Double(grenze) + 12 else { continue }
            dazu(k["n"] as? String ?? "", l[0], l[1])
        }
        if mi == nil, pfad() == "/heute" {
            for bedingung in [label("label == %@", Name.einstellungen), label("label BEGINSWITH %@", "Mitteilungen")] {
                if let el = treffbar(bedingung), el.frame.midY < grenze { dazu(el.label, Double(el.frame.minY), Double(el.frame.maxY)) }
            }
        }
        if let mi {
            let hoch: Double = mi[1] - mi[0]
            let zweiZeilen: Bool = hoch > 50
            namen.append("in der Mitte «\(nkText("mt").prefix(40))» \(nkPt(mi[0])) bis \(nkPt(mi[1])), Mitte \(nkPt((mi[0] + mi[1]) / 2))")
            if !quer, zweiZeilen, let o = oben.min(), abs(mi[0] - o) > 1.5 { fehler.append("\(wo): die Kapsel beginnt \(nkPt(mi[0] - o)) pt neben den Knöpfen") }
            if !zweiZeilen { mitten.append((mi[0] + mi[1]) / 2) }
        } else if mitte { fehler.append("\(wo): in der Mitte des Kopfs steht nichts") }
        teile.append("\(wo): " + (namen.isEmpty ? "nichts im Kopf" : namen.joined(separator: ", ")))
        if anzahl < mindestens { fehler.append("\(wo): \(anzahl) Knöpfe im Kopf statt mindestens \(mindestens)") }
        if !quer, let a = mitten.min(), let b = mitten.max(), b - a > 1.5 { fehler.append("\(wo): nicht auf einer Linie, \(nkPt(b - a)) pt auseinander") }
        if nkZahl("ue") > 1 { fehler.append("\(wo): die Seite ragt \(nkZahl("ue")) px seitlich hinaus") }
        return fehler
    }

    private func nkEnde(_ fehler: [String], _ teile: [String]) throws {
        let hinweis: String = nkText("x")
        try ruUrteil(fehler, hinweis.isEmpty ? teile : teile + ["Sonde: \(hinweis)"])
    }

    /// n1: Kalender gerollt und Kalender ohne Konto: der Monat steht auf der Linie der Knöpfe
    private func nkKalender() throws {
        var fehler: [String] = [], teile: [String] = []
        try mitArgumenten(["-RundgangTermine", "-RundgangKopf"]) {
            try self.neuStarten()
            try self.kmSeite()
            self.bild("n1-kalender")
            self.ruZug(x: 200, y: self.kmHoehe * 0.7, dx: 0, dy: -self.kmHoehe * 0.35, tempo: 300, halten: 0.3)
            self.warte(1.5)
            self.bild("n1-kalender-gerollt")
            fehler += self.nkLinie("Kalender gerollt", mitte: true, mindestens: 2, &teile)
        }
        try mitArgumenten(["-RundgangTermine", "-RundgangKopf:ohne-konto"]) {
            try self.neuStarten()
            try self.rrGehe("/calendar")
            _ = self.warteBis(20) { self.nkLage("mi") != nil }
            self.warte(2)
            self.bild("n1-kalender-ohne-konto")
            fehler += self.nkLinie("Kalender ohne Konto", mitte: true, &teile)
        }
        try nkEnde(fehler, teile)
    }

    /// n2: Monat offen, Termin antippen: er steht frei zwischen Streifen und Blatt. Dazu der Streifen beim Rollen
    private func nkMonat() throws {
        try kmStart("n2-monat-termin") {
            var fehler: [String] = [], teile: [String] = []
            self.ruZug(x: 200, y: self.kmHoehe * 0.7, dx: 0, dy: -self.kmHoehe * 0.3, tempo: 300, halten: 0.3)
            self.warte(1)
            self.bild("n2-streifen-gerollt")
            teile.append("gerollt: Streifen \(self.kmZahl("sh") == 1 ? "deckt" : "deckt nicht")")
            if self.kmZahl("sh") != 1 { fehler.append("der Wochenstreifen deckt die gerollte Liste nicht") }
            try self.kmSeite()
            guard let griff = self.warteAufTreffer(8, self.label("label ENDSWITH[c] %@", "ganzen Monat zeigen")) else { throw Abbruch(grund: "«Ganzen Monat zeigen» fehlt") }
            griff.tap()
            guard self.warteBis(6, { self.kmZahl("mo") == 1 }) else { throw Abbruch(grund: "der Monat geht nicht auf") }
            self.warte(1)
            self.bild("n2-monat-offen")
            let unter: Int = (self.kmLage("ls") ?? [0, 200, 0, 0])[1]
            guard let termin = self.kmTermine().map({ $0.ort }).first(where: { $0[0] > unter && $0[1] < Int(self.kmHoehe) - 90 }) else { throw Abbruch(grund: "unter dem offenen Monat ist kein Termin bedienbar") }
            teile.append("getippt bei \((termin[0] + termin[1]) / 2)")
            self.kmTippe(termin)
            if let f = self.kmFrei("aus dem offenen Monat", &teile) { fehler.append(f) }
            self.bild("n2-termin-frei")
            self.kmBlattZu()
            try self.kmUrteil(fehler, teile)
        }
    }

    /// Wie weiss das Weisseste im Rechteck ist: der höchste kleinste der drei Farbwerte, Punkt für Punkt
    private func nkWeiss(_ bild: UIImage, _ r: CGRect) -> Int {
        var bestes: Int = -1
        for y in stride(from: r.minY, to: r.maxY, by: 0.5) {
            for x in stride(from: r.minX, to: r.maxX, by: 0.5) { bestes = max(bestes, self.rrFarbe(bild, CGPoint(x: x, y: y)).min() ?? -1) }
        }
        return bestes
    }

    /// n3: offene Sitzung mit kurzem und langem Titel, dieselbe quer; dazu die Liste der Sitzungen
    private func nkSitzung() throws {
        defer { XCUIDevice.shared.orientation = .portrait }
        try mitArgumenten(["-RundgangKopf"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = []
            for (nr, name) in [("5a1", "kurz"), ("5a2", "lang")] {
                try self.rrGehe("/sitzungen/00000000-0000-4000-8000-000000000\(nr)")
                guard self.rrText("label CONTAINS %@", "Der Ausbau ist abgenommen").waitForExistence(timeout: 30) else {
                    self.bild("n3-sitzung-\(name)")
                    fehler.append("Sitzung \(name): das nachgestellte Protokoll öffnet nicht (Pfad \(self.pfad()))")
                    continue
                }
                self.warte(1.5)
                self.bild("n3-sitzung-\(name)")
                fehler += self.nkLinie("Sitzung \(name)", mitte: true, &teile)
                if name == "kurz" {
                    // Im Dunkeln war er schwarz (Lauf 52666416088)
                    if let knopf = self.treffbar(self.label("label == %@", "Freigeben und senden")) {
                        let r: CGRect = knopf.frame, b: UIImage = XCUIScreen.main.screenshot().image
                        let grund: [[Int]] = [CGPoint(x: r.minX + 18, y: r.midY), CGPoint(x: r.maxX - 18, y: r.midY)].map { self.rrFarbe(b, $0) }
                        let hellste: Int = self.rrHelligkeit(b, r.insetBy(dx: r.width * 0.2, dy: r.height * 0.3)).max() ?? -1
                        // Helligkeit allein hielt helles Türkis (171,255,255, iOS 26) für Weiss: auch der schwächste Farbwert zählt
                        let weiss: Int = self.nkWeiss(b, r.insetBy(dx: r.width * 0.2, dy: r.height * 0.3))
                        teile.append("«Freigeben und senden»: Grund \(grund.map { $0.map(String.init).joined(separator: ",") }.joined(separator: " und ")), hellste Stelle der Schrift \(hellste), ihr schwächster Farbwert \(weiss)")
                        if !grund.allSatisfy({ $0.count == 3 && $0[2] > $0[0] + 50 && $0[2] > 110 }) { fehler.append("«Freigeben und senden» ist nicht blau") }
                        if hellste < 225 || weiss < 225 { fehler.append("die Schrift auf «Freigeben und senden» ist nicht weiss") }
                    } else { fehler.append("«Freigeben und senden» fehlt") }
                    try self.weQuer(true)
                    self.bild("n3-sitzung-quer")
                    fehler += self.nkLinie("Sitzung quer", mitte: true, quer: true, &teile)
                    try self.weQuer(false)
                }
            }
            try self.rrGehe("/sitzungen")
            self.warte(3)
            self.bild("n3-sitzungen")
            fehler += self.nkLinie("Sitzungen", mitte: false, mindestens: 2, &teile)
            try self.nkEnde(fehler, teile)
        }
    }

    /// n4: Heute (Profilbild und Glocke) und To-dos («‹» und «+»)
    private func nkHeute() throws {
        try mitArgumenten(["-RundgangKopf"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = []
            for (pfad, name) in [("/heute", "heute"), ("/aufgaben", "todos")] {
                try self.rrGehe(pfad)
                self.warte(3)
                self.bild("n4-\(name)")
                fehler += self.nkLinie(name == "heute" ? "Heute" : "To-dos", mitte: false, mindestens: 2, &teile)
                // Profilbild und Glocke bleiben auch auf Heute oben stehen (Soll vom 29.12.2026)
                let vorher: [String: Double] = self.nkOrte()
                _ = self.rrRolle(160, anker: self.app)
                self.bild("n4-\(name)-gerollt")
                fehler += self.nkLinie("\(name == "heute" ? "Heute" : "To-dos") gerollt", mitte: false, mindestens: 2, &teile)
                guard name == "heute" else { continue }
                fehler += self.nkSteht("kurzer Wisch", vorher)
                for _ in 0..<4 { self.ruZug(x: 200, y: self.kmHoehe * 0.72, dx: 0, dy: -self.kmHoehe * 0.45, tempo: 1500, halten: 0) }
                self.warte(1)
                self.bild("n4-heute-weit")
                fehler += self.nkLinie("Heute weit gerollt", mitte: false, mindestens: 2, &teile)
                fehler += self.nkSteht("langer Wisch", vorher)
            }
            try self.nkEnde(fehler, teile)
        }
    }

    /// Mitte der Knöpfe im Kopf nach Namen
    private func nkOrte() -> [String: Double] {
        var orte: [String: Double] = [:]
        for k in (nk()["kn"] as? [[String: Any]]) ?? [] {
            let l: [Double] = (k["l"] as? [NSNumber])?.map { $0.doubleValue } ?? []
            if l.count == 4 { orte[k["n"] as? String ?? ""] = (l[0] + l[1]) / 2 }
        }
        return orte
    }

    private func nkSteht(_ wo: String, _ vorher: [String: Double]) -> [String] {
        let jetzt: [String: Double] = nkOrte()
        return vorher.compactMap { (name: String, y: Double) -> String? in
            guard let neu = jetzt[name] else { return "\(wo): «\(name)» steht nicht mehr im Kopf" }
            return abs(neu - y) > 1.5 ? "\(wo): «\(name)» wandert um \(nkPt(neu - y)) pt" : nil
        }
    }

    /// n13: die Zahlen an Glocke, Bot und Unterhaltung haben dasselbe Rot. Mitteilungen, Unterhaltungen und Freigaben nachgestellt. Die
    /// native Leiste unten trägt keine Zahl
    private func nkRot() throws {
        try mitArgumenten(["-RundgangKopf:rot", "-RundgangGross"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = ["Zahlen nachgestellt"], gesehen: Set<String> = []
            for (pfad, name) in [("/heute", "heute"), ("/team", "team"), ("/dashboard/chat", "nachrichten")] {
                try self.rrGehe(pfad)
                self.warte(3)
                self.bild("n13-\(name)")
                let soll: String = self.nkText("rs")
                for z in (self.nk()["rz"] as? [[String]]) ?? [] where z.count == 3 {
                    gesehen.insert(z[0])
                    teile.append("\(name): \(z[0]) «\(z[1])» \(z[2])")
                    // Blau heisst ungelesen, Rot heisst «braucht dich» (SPACE Bot 30.12.2026)
                    if z[0] == "dm-unread-badge" {
                        // Dunkel meldet WebKit «color(srgb 0.71 0.86 1)», hell «rgb(0, 57, 168)»
                        let anteile: Bool = z[2].contains("srgb")
                        let farbe: [Int] = z[2].components(separatedBy: CharacterSet(charactersIn: "0123456789.").inverted).compactMap { Double($0) }.map { Int(anteile ? $0 * 255 : $0) }
                        if farbe.count < 3 || farbe[2] <= farbe[0] + 40 { fehler.append("\(name): die Zahl ungelesener Nachrichten steht auf \(z[2]) statt auf Blau") }
                    } else if z[2] != soll { fehler.append("\(name): \(z[0]) steht auf \(z[2]) statt auf \(soll)") }
                }
                if name == "heute" { teile.append("gemeinsames Rot \(soll)") }
            }
            for muss in ["m2-glocke__zahl", "dm-unread-badge"] where !gesehen.contains(muss) { fehler.append("\(muss) ist nirgends zu sehen, nicht geprüft") }
            try self.nkEnde(fehler, teile)
        }
    }

    /// n5: gemeinsamer Kopf auf Projekte, Papierkorb und Nachrichten
    private func nkKoepfe() throws {
        try mitArgumenten(["-RundgangKopf"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = []
            for (pfad, name) in [("/projekte", "projekte"), ("/papierkorb", "papierkorb"), ("/dashboard/chat", "nachrichten")] {
                try self.rrGehe(pfad)
                self.warte(3)
                self.bild("n5-\(name)")
                let titel: String = (self.nk()["gt"] as? [String: Any])?["t"] as? String ?? ""
                teile.append("\(name): Titel «\(titel)», \(self.nkZahl("kz")) Kopf")
                if self.nkZahl("kz") != 1 { fehler.append("\(name): \(self.nkZahl("kz")) Köpfe statt einem") }
                if titel.isEmpty { fehler.append("\(name): der grosse Titel fehlt") }
                fehler += self.nkLinie(name, mitte: false, &teile)
                _ = self.rrRolle(200, anker: self.app)
                self.bild("n5-\(name)-gerollt")
            }
            try self.nkEnde(fehler, teile)
        }
    }

    /// Unterhaltung aus der Liste öffnen, am Ort, den die Seite meldet
    private func nkOeffnen(_ name: String) throws {
        try rrGehe("/dashboard/chat")
        let zeile = { () -> [Int]? in
            for z in (self.nk()["li"] as? [[String: Any]]) ?? [] {
                guard let n = z["n"] as? String, n.hasPrefix(name), let l = z["l"] as? [NSNumber], l.count == 4 else { continue }
                return l.map { $0.intValue }
            }
            return nil
        }
        guard warteBis(30, { zeile() != nil }), let ort = zeile() else { throw Abbruch(grund: "die nachgestellte Unterhaltung «\(name)» fehlt in der Liste (\(nkText("x")))") }
        warte(1)
        kmTippe(ort)
        guard warteBis(15, { self.nkZahl("nz") > 5 }) else { throw Abbruch(grund: "«\(name)» öffnet nicht") }
        warte(2)
    }

    /// Blasen, Schriftgrösse und «nach unten» in der offenen Unterhaltung
    private func nkBlasen(_ wo: String, _ bilder: String, schrift: Double?, _ teile: inout [String]) -> [String] {
        var fehler: [String] = []
        let rechts: [Double] = nkReihe("er"), links: [Double] = nkReihe("al"), gross: [Double] = nkReihe("sc")
        teile.append("\(wo): eigene rechts \(rechts.map(nkPt).joined(separator: "/")), andere links \(links.map(nkPt).joined(separator: "/")), Text \(gross.map(nkPt).joined(separator: "/"))")
        if rechts.isEmpty { fehler.append("\(wo): keine eigene Nachricht erkannt") }
        if rechts.contains(where: { abs($0 - 16) > 1 }) { fehler.append("\(wo): eigene Blasen enden nicht 16 pt vor dem rechten Rand") }
        if let schrift, gross.contains(where: { abs($0 - schrift) > 0.6 }) { fehler.append("\(wo): Text ist nicht \(nkPt(schrift))") }
        if let l = nkLage("la"), let f = nkLage("fe") {
            teile.append("\(wo): letzte Nachricht \(nkPt(f[0] - l[1])) pt über dem Feld")
            if f[0] - l[1] < 8 { fehler.append("\(wo): die letzte Nachricht liegt am oder hinter dem Feld") }
        }
        for _ in 0..<2 { ruZug(x: 200, y: kmHoehe * 0.4, dx: 0, dy: kmHoehe * 0.3, tempo: 500, halten: 0.2) }
        _ = warteBis(6) { self.nkLage("nu") != nil }
        warte(1)
        bild(bilder)
        guard let k = nkLage("nu"), let f = nkLage("fe") else { fehler.append("\(wo): der Knopf «nach unten» fehlt nach dem Hochrollen"); return fehler }
        teile.append("\(wo): Knopf \(nkPt(k[3] - k[2])) breit, \(nkPt(f[0] - k[1])) pt über dem Feld, Ecken \(nkText("nr")), \(nkText("ng"))")
        if abs((k[3] - k[2]) - (k[1] - k[0])) > 1 { fehler.append("\(wo): der Knopf «nach unten» ist nicht rund") }
        if !nkText("ng").contains("blur") { fehler.append("\(wo): der Knopf «nach unten» ist kein Glas") }
        if k[1] > f[0] { fehler.append("\(wo): der Knopf «nach unten» liegt auf dem Feld") }
        kmTippe(k.map { Int($0.rounded()) })
        if !warteBis(6, { self.nkZahl("rest") >= 0 && self.nkZahl("rest") <= 4 }) { fehler.append("\(wo): der Knopf führt nicht ans Ende (Rest \(nkZahl("rest")))") }
        return fehler
    }

    /// n6: Kopf einer offenen Unterhaltung, einzeln, langer Name und Gruppe; Blasen, Schrift, «nach unten», Tastatur
    private func nkUnterhaltung() throws {
        try mitArgumenten(["-RundgangKopf"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = []
            for (name, kurz) in [("Anna Beispiel", "einzeln"), ("Alexandra-Magdalena", "lang"), ("Baustelle Seeblick", "gruppe")] {
                do { try self.nkOeffnen(name) } catch let a as Abbruch { fehler.append(a.grund); self.bild("n6-\(kurz)"); continue }
                self.bild("n6-\(kurz)")
                fehler += self.nkLinie("Unterhaltung \(kurz)", mitte: true, &teile)
                if kurz == "lang" { continue }
                fehler += self.nkBlasen("Unterhaltung \(kurz)", "n6-\(kurz)-gerollt", schrift: 17, &teile)
            }
            if let f = self.nkLage("fe") {
                self.kmPunkt(CGFloat((f[2] + f[3]) / 2), CGFloat((f[0] + f[1]) / 2))
                if self.app.keyboards.firstMatch.waitForExistence(timeout: 8) {
                    self.warte(1.5)
                    self.bild("n6-tastatur")
                    fehler += self.nkLinie("Gruppe mit Tastatur", mitte: true, &teile)
                    if let n = self.nkLage("la"), let g = self.nkLage("fe"), g[0] - n[1] < 8 { fehler.append("mit Tastatur: die letzte Nachricht liegt am oder hinter dem Feld") }
                } else { fehler.append("im Feld der Unterhaltung kommt keine Tastatur") }
            }
            try self.nkEnde(fehler, teile)
        }
    }

    /// n7: dieselbe Gruppe und die Liste mit der grössten Schrift
    private func nkGross() throws {
        try grPaar("n7-unterhaltung", ["-RundgangKopf"]) {
            try self.rrGehe("/dashboard/chat")
            self.warte(3)
            self.bild("n7-liste-\(self.gr("dt") > 0 ? "gross" : "normal")")
            try self.nkOeffnen("Baustelle Seeblick")
            var teile: [String] = []
            let gross: Bool = self.gr("dt") > 0
            let fehler: [String] = self.nkLinie("Gruppe", mitte: true, &teile) + self.nkBlasen("Gruppe", "n7-gerollt-\(gross ? "gross" : "normal")", schrift: Double(17 + max(self.gr("dt"), 0)), &teile)
            if !fehler.isEmpty { throw Abbruch(grund: fehler.joined(separator: ", ") + " [" + teile.joined(separator: "; ") + "]") }
        }
    }
}

// MARK: - Fenster der Nachrichten: Profil, Gruppe, Neue Nachricht (Nachtrag 29.12.2026)

/// Wege n8 bis n11. Personen, Profil und Funde sind erfunden; Name, Mitglieder, Bild, Austritt, neue Gruppe und Anfrage hält die
/// Sonde zurück. Getippt wird an den Orten, die die Seite meldet. Hinzufügen, Vorlage, Bild verwenden, Gruppe erstellen, «Verlassen» in der Rückfrage: nie getippt
extension RundgangUITests {

    private func nf() -> [String: Any] { nk()["fn"] as? [String: Any] ?? [:] }
    private func nfTitel() -> String { nf()["ti"] as? String ?? "" }
    private func nfZahlen(_ wert: Any?) -> [Double] { (wert as? [NSNumber])?.map { $0.doubleValue } ?? [] }
    private func nfTasten() -> [[String: Any]] { nf()["t"] as? [[String: Any]] ?? [] }
    private func nfFeld(_ name: String) -> [String: Any]? { (nf()["fe"] as? [[String: Any]] ?? []).first { ($0["n"] as? String ?? "").hasPrefix(name) } }
    private func nfTaste(_ name: String) -> [String: Any]? { nfTasten().first { ($0["n"] as? String ?? "").hasPrefix(name) } }

    /// Taste im Fenster antippen; liegt sie weiter unten, wird das Blatt gerollt
    private func nfTipp(_ name: String) throws {
        for runde in 0..<5 {
            if warteBis(runde == 0 ? 8 : 2, { self.nfTaste(name) != nil }), let ort = nfTaste(name) {
                let l: [Double] = nfZahlen(ort["l"])
                guard l.count == 4 else { break }
                kmTippe(l.map { Int($0.rounded()) })
                warte(1.2)
                return
            }
            ruZug(x: 200, y: kmHoehe * 0.55, dx: 0, dy: -kmHoehe * 0.15, tempo: 300, halten: 0.3)
        }
        throw Abbruch(grund: "«\(name)» fehlt im Fenster «\(nfTitel())»")
    }

    private func nfWarteTitel(_ titel: String) throws {
        guard warteBis(10, { self.nfTitel() == titel }) else { throw Abbruch(grund: "das Fenster «\(titel)» geht nicht auf (offen: «\(nfTitel())»)") }
        warte(1.2)
    }

    /// Feld antippen, falls es den Cursor nicht hat, schreiben und lesen, was drin steht
    private func nfSchreibe(_ feld: String, _ text: String) throws {
        guard warteBis(6, { self.nfFeld(feld) != nil }), let f = nfFeld(feld) else { throw Abbruch(grund: "das Feld «\(feld)» fehlt") }
        let l: [Double] = nfZahlen(f["l"])
        if (f["f"] as? NSNumber)?.intValue != 1 || !app.keyboards.firstMatch.exists, l.count == 4 { kmTippe(l.map { Int($0.rounded()) }) }
        guard app.keyboards.firstMatch.waitForExistence(timeout: 8) else { throw Abbruch(grund: "im Feld «\(feld)» kommt keine Tastatur") }
        warte(0.8)
        app.typeText(text)
        guard warteBis(6, { (self.nfFeld(feld)?["w"] as? String ?? "").hasSuffix(text) }) else { throw Abbruch(grund: "im Feld «\(feld)» steht der Text nicht") }
        warte(1.2)
    }

    /// Bild und Masse der offenen Ansicht: kleinste Schrift, Felder ab 16, Tippbares ab 44, nichts seitlich hinaus, Fuss über der Tastatur
    private func nfMass(_ wo: String, _ stufe: String, _ teile: inout [String]) -> [String] {
        bild("\(stufe)-\(wo)")
        let f: [String: Any] = nf()
        guard !f.isEmpty else { return ["\(wo): kein Fenster offen"] }
        let dt: Double = stufe == "n11" ? Double(max(gr("dt"), 0)) : 0
        var fehler: [String] = [], satz: [String] = []
        for s in (f["s"] as? [[Any]] ?? []).prefix(1) where s.count == 2 {
            let px: Double = (s[1] as? NSNumber)?.doubleValue ?? 0
            satz.append("kleinste Schrift \(nkPt(px)) («\(s[0])»)")
            if px < 11 + dt * 0.9 { fehler.append("\(wo): «\(s[0])» hat nur \(nkPt(px))") }
        }
        for feld in f["fe"] as? [[String: Any]] ?? [] {
            let px: Double = (feld["p"] as? NSNumber)?.doubleValue ?? 0
            if px < 16 { fehler.append("\(wo): Feld «\(feld["n"] ?? "")» hat Schrift \(nkPt(px)), iOS zoomt hinein") }
        }
        for k in f["fk"] as? [[Any]] ?? [] where k.count == 3 {
            satz.append("«\(k[0])» unten \(nkPt((k[1] as? NSNumber)?.doubleValue ?? 0)) hoch, Schrift \(nkPt((k[2] as? NSNumber)?.doubleValue ?? 0))")
        }
        // In diesen Ansichten steht immer ein Hauptknopf im Fuss: findet die Sonde keinen, ist nichts gemessen (Lauf 52603283882)
        if ["gruppe", "gruppe-mitglieder", "gruppe-eigenes-zuschnitt", "neue-gruppe"].contains(wo.replacingOccurrences(of: "-tastatur", with: "")), (f["fr"] as? [[Any]] ?? []).isEmpty {
            fehler.append("\(wo): kein Knopf im Fuss gefunden, sein Mass fehlt")
        }
        // Runde 970: jeder Knopf rechts im Fuss 50 hoch und 17 (plus Zuschlag der Textgrösse); lange stehen bei grosser Schrift untereinander
        for k in f["fr"] as? [[Any]] ?? [] where k.count == 5 {
            let hoch: Double = (k[1] as? NSNumber)?.doubleValue ?? 0, px: Double = (k[2] as? NSNumber)?.doubleValue ?? 0
            let reihen: Int = (k[3] as? NSNumber)?.intValue ?? 1, oben: Int = (k[4] as? NSNumber)?.intValue ?? 0
            satz.append("«\(k[0])» ab \(oben), \(reihen) Zeile\(reihen == 1 ? "" : "n")")
            if abs(px - 17 - dt) > 0.6 { fehler.append("\(wo): «\(k[0])» hat Schrift \(nkPt(px)) statt \(nkPt(17 + dt))") }
            if hoch < 49.5 || (dt == 0 && hoch > 50.5) { fehler.append("\(wo): «\(k[0])» ist \(nkPt(hoch)) hoch statt 50") }
            if reihen > 1 { fehler.append("\(wo): «\(k[0])» bricht auf \(reihen) Zeilen um") }
        }
        // «Anderes Foto» steht links im Fuss: Soll 17 wie der Hauptknopf (29.12.2026), die Höhe steht im Bericht
        if wo == "gruppe-eigenes-zuschnitt" {
            let foto: [Any]? = (f["fk"] as? [[Any]] ?? []).first { ($0.first as? String ?? "").hasPrefix("Anderes Foto") }
            let px: Double = (foto?.last as? NSNumber)?.doubleValue ?? 0
            if foto == nil { fehler.append("\(wo): «Anderes Foto» fehlt im Fuss") }
            else if abs(px - 17 - dt) > 0.6 { fehler.append("\(wo): «Anderes Foto» hat Schrift \(nkPt(px)) statt \(nkPt(17 + dt))") }
            // Runde 1060: beide Knöpfe gleich hoch
            let hoehen: [Double] = (f["fk"] as? [[Any]] ?? []).compactMap { $0.count == 3 ? ($0[1] as? NSNumber)?.doubleValue : nil }
            if hoehen.count != 2 { fehler.append("\(wo): \(hoehen.count) statt zwei Knöpfe im Fuss") }
            else if abs(hoehen[0] - hoehen[1]) > 0.6 { fehler.append("\(wo): die beiden Knöpfe sind \(nkPt(hoehen[0])) und \(nkPt(hoehen[1])) hoch") }
        }
        let klein: [String] = f["kl"] as? [String] ?? [], breit: [String] = f["br"] as? [String] ?? []
        if !klein.isEmpty { fehler.append("\(wo): unter 44 pt: \(klein.prefix(4).joined(separator: ", "))") }
        if !breit.isEmpty { fehler.append("\(wo): ragt seitlich hinaus: \(breit.joined(separator: ", "))") }
        let tastatur: XCUIElement = app.keyboards.firstMatch
        if tastatur.exists {
            let oben: Double = Double(tastatur.frame.minY)
            let fuss: [Double] = nfZahlen(f["fu"])
            if fuss.count == 4 {
                satz.append("Fuss \(nkPt(oben - fuss[1])) pt über den Tasten")
                if fuss[1] > oben + 1 { fehler.append("\(wo): der Fuss liegt hinter der Tastatur") }
            } else { satz.append("Tastatur ab \(nkPt(oben))") }
        }
        teile.append("\(wo): " + satz.joined(separator: ", "))
        return fehler
    }

    private func nfKopfTipp(_ titel: String) throws {
        guard let mi = nkLage("mi") else { throw Abbruch(grund: "im Kopf der Unterhaltung steht kein Name") }
        kmTippe(mi.map { Int($0.rounded()) })
        try nfWarteTitel(titel)
    }

    private func nfProfil(_ stufe: String, _ teile: inout [String]) throws -> [String] {
        try nkOeffnen("Anna Beispiel")
        try nfKopfTipp("Profil")
        guard rrText("label CONTAINS %@", "Bauleiterin").waitForExistence(timeout: 10) else { bild("\(stufe)-profil"); throw Abbruch(grund: "das Profil lädt nicht") }
        warte(1)
        return nfMass("profil", stufe, &teile)
    }

    private func nfGruppe(_ stufe: String, _ teile: inout [String]) throws -> [String] {
        try nkOeffnen("Baustelle Seeblick")
        try nfKopfTipp("Gruppeneinstellungen")
        var fehler: [String] = nfMass("gruppe", stufe, &teile)
        try nfTipp("Name bearbeiten")
        try nfSchreibe("Gruppenname", " Ost")
        fehler += nfMass("gruppe-name", stufe, &teile)
        let vorher: Int = nkZahl("ge")
        try nfTipp("Name speichern")
        if !warteBis(6, { self.nkZahl("ge") > vorher }) { fehler.append("«Name speichern» schickt nichts ab") }
        teile.append("Name: Speichern zurückgehalten")
        warte(1.5)

        try nfTipp("Mitglieder hinzufügen")
        try nfWarteTitel("Mitglieder hinzufügen")
        try nfTipp("Carla Probe")
        if nfTaste("Hinzufügen (1)") == nil { fehler.append("die Auswahl zählt nicht im Knopf") }
        fehler += stufe == "n11" ? nfMass("gruppe-mitglieder", stufe, &teile) : nfBeide("gruppe-mitglieder", stufe, "Person suchen", &teile)
        try nfTipp("Alexandra-Magdalena")
        if nfTaste("Hinzufügen (2)") == nil { fehler.append("die Person mit langem Namen zählt nicht im Knopf") }
        fehler += nfMass("gruppe-mitglieder-lang", stufe, &teile)
        try nfSchreibe("Person suchen", "david")
        fehler += nfMass("gruppe-suche", stufe, &teile)
        if nfTaste("David Test") == nil || nfTaste("Carla Probe") != nil { fehler.append("die Suche nach «david» zeigt nicht nur David Test") }
        try nfTipp("Zurück zu")
        try nfWarteTitel("Gruppeneinstellungen")

        try nfTipp("Gruppenbild ändern")
        try nfWarteTitel("Gruppenbild wählen")
        fehler += nfMass("gruppe-vorlagen", stufe, &teile)
        try nfTipp("Eigenes Bild")
        if !rrText("label CONTAINS %@", "Foto wählen").waitForExistence(timeout: 6) { fehler.append("«Eigenes Bild» zeigt «Foto wählen» nicht") }
        warte(1)
        fehler += nfMass("gruppe-eigenes-bild", stufe, &teile)
        // «Foto wählen» bekommt von der Sonde ein gezeichnetes Bild, die Fotos des Telefons gehen nicht auf. «Bild verwenden» bleibt ungetippt
        try nfTipp("Foto wählen")
        if warteBis(8, { self.nfTaste("Bild verwenden") != nil }) {
            warte(1)
            fehler += nfMass("gruppe-eigenes-zuschnitt", stufe, &teile)
        } else { bild("\(stufe)-gruppe-eigenes-zuschnitt"); fehler.append("nach dem Wählen eines Fotos fehlt «Bild verwenden»") }
        try nfTipp("Zurück zu")
        try nfWarteTitel("Gruppeneinstellungen")
        return fehler + nfVerlassenRueckfrage(stufe, &teile)
    }

    /// Dasselbe Fenster mit und ohne Tastatur. Zu geht sie mit einem Tipp auf den Titel: weiter unten läge eine Person
    private func nfBeide(_ wo: String, _ stufe: String, _ feld: String, _ teile: inout [String]) -> [String] {
        let tasten: XCUIElement = app.keyboards.firstMatch
        var fehler: [String] = []
        if !tasten.exists {
            let l: [Double] = nfZahlen(nfFeld(feld)?["l"])
            if l.count == 4 { kmTippe(l.map { Int($0.rounded()) }) }
            _ = tasten.waitForExistence(timeout: 6)
        }
        warte(1.2)
        if tasten.exists { fehler += nfMass(wo + "-tastatur", stufe, &teile) } else { fehler.append("\(wo): im Feld «\(feld)» kommt keine Tastatur") }
        let blatt: [Double] = nfZahlen(nf()["l"])
        if tasten.exists, blatt.count == 4 {
            kmPunkt(CGFloat((blatt[2] + blatt[3]) / 2), CGFloat(blatt[0] + 34))
            _ = warteBis(6) { !tasten.exists }
        }
        warte(1)
        if tasten.exists { return fehler + ["\(wo): ein Tipp auf den Titel schliesst die Tastatur nicht"] }
        return fehler + nfMass(wo, stufe, &teile)
    }

    /// «…» und die Rückfrage «Gruppe verlassen?», nur an der nachgestellten Gruppe. In der Rückfrage wird einzig «Abbrechen» getippt;
    /// geht das nicht, endet der Weg hier und tippt nichts mehr. Steht darum ganz am Schluss
    private func nfVerlassenRueckfrage(_ stufe: String, _ teile: inout [String]) -> [String] {
        guard nkZahl("ge") >= 0, rrText("label CONTAINS %@", "Baustelle Seeblick").exists else { return ["«…» nicht geöffnet: das ist nicht die nachgestellte Gruppe"] }
        do { try nfTipp("Mehr zur Gruppe") } catch { return ["«Mehr zur Gruppe» fehlt"] }
        let eintrag: XCUIElement = rrText("label == %@", "Gruppe verlassen")
        guard eintrag.waitForExistence(timeout: 6) else { return ["das Menü «…» zeigt «Gruppe verlassen» nicht"] }
        warte(0.8)
        bild("\(stufe)-gruppe-menue")
        let vorher: Int = nkZahl("ge")
        eintrag.tap()
        guard warteBis(8, { self.nfTitel() == "Gruppe verlassen?" }) else { return ["die Rückfrage «Gruppe verlassen?» geht nicht auf"] }
        warte(1.2)
        var fehler: [String] = nfMass("gruppe-verlassen", stufe, &teile)
        let orte: [[String: Any]] = nfTasten().filter { ($0["n"] as? String ?? "") == "Abbrechen" }
        let l: [Double] = nfZahlen(orte.first?["l"])
        guard orte.count == 1, l.count == 4 else { return fehler + ["«Abbrechen» ist in der Rückfrage nicht zu finden, Weg hier beendet"] }
        kmTippe(l.map { Int($0.rounded()) })
        if !warteBis(8, { self.nfTitel() == "Gruppeneinstellungen" }) { fehler.append("«Abbrechen» schliesst die Rückfrage nicht, Weg hier beendet") }
        if nkZahl("ge") != vorher { fehler.append("bei der Rückfrage ging eine Anfrage ab (zurückgehalten)") }
        if fehler.isEmpty { teile.append("Rückfrage mit «Abbrechen» geschlossen, kein Austritt") }
        return fehler
    }

    /// «+» in der Liste der Nachrichten: «Neue Nachricht»
    private func nfPlus(_ teile: inout [String]) throws {
        guard warteBis(30, { !((self.nk()["li"] as? [[String: Any]]) ?? []).isEmpty }) else { throw Abbruch(grund: "die nachgestellten Unterhaltungen fehlen in der Liste") }
        warte(1.5)
        // «+» ist der Knopf ganz rechts im Kopf, auch wenn iOS ihn zeichnet
        let kopf: [XCUIElement] = app.buttons.allElementsBoundByIndex.filter { (el: XCUIElement) -> Bool in
            guard el.exists else { return false }
            let f: CGRect = el.frame
            return f.midY > 40 && f.midY < 124 && f.midX > 260 && el.isHittable
        }
        guard let plus = kopf.max(by: { $0.frame.midX < $1.frame.midX }) else { throw Abbruch(grund: "«+» fehlt im Kopf der Nachrichten") }
        teile.append("«+» heisst «\(plus.label)»")
        plus.tap()
        try nfWarteTitel("Neue Nachricht")
    }

    private func nfNeu(_ stufe: String, _ teile: inout [String]) throws -> [String] {
        try rrGehe("/dashboard/chat")
        try nfPlus(&teile)
        guard warteBis(10, { self.nfTaste("Anna Beispiel") != nil }) else { bild("\(stufe)-neu"); throw Abbruch(grund: "die nachgestellten Personen fehlen") }
        teile.append(app.keyboards.firstMatch.exists ? "Tastatur steht beim Öffnen" : "keine Tastatur beim Öffnen")
        let gross: Bool = stufe == "n11"
        var fehler: [String] = gross ? nfMass("neu", stufe, &teile) : nfBeide("neu", stufe, "Person suchen", &teile)
        try nfTipp("Neue Gruppe")
        try nfWarteTitel("Neue Gruppe")
        try nfTipp("Ben Muster")
        if nfTaste("Gruppe erstellen (1)") == nil { fehler.append("die Auswahl zählt nicht in «Gruppe erstellen»") }
        fehler += gross ? nfMass("neue-gruppe", stufe, &teile) : nfBeide("neue-gruppe", stufe, "Person suchen", &teile)
        try nfTipp("Zurück zu")
        try nfWarteTitel("Neue Nachricht")
        try nfTipp("Personen finden")
        try nfWarteTitel("Personen finden")
        try nfSchreibe("Name oder E-Mail", "beispiel")
        if !rrText("label CONTAINS %@", "Tom Beispiel").waitForExistence(timeout: 10) { fehler.append("die nachgestellten Funde erscheinen nicht") }
        warte(1)
        fehler += gross ? nfMass("personen-finden", stufe, &teile) : nfBeide("personen-finden", stufe, "Name oder E-Mail", &teile)
        return fehler
    }

    private func nfWeg(_ stufe: String, _ was: (inout [String]) throws -> [String]) throws {
        try mitArgumenten(["-RundgangKopf"]) {
            try self.neuStarten()
            var teile: [String] = [], fehler: [String] = []
            do { fehler = try was(&teile) } catch let a as Abbruch { self.bild("\(stufe)-abbruch"); fehler = [a.grund] }
            try self.nkEnde(fehler, teile)
        }
    }

    private func nfWegProfil() throws { try nfWeg("n8") { (t: inout [String]) throws -> [String] in try self.nfProfil("n8", &t) } }
    private func nfWegGruppe() throws { try nfWeg("n9") { (t: inout [String]) throws -> [String] in try self.nfGruppe("n9", &t) } }
    private func nfWegNeu() throws { try nfWeg("n10") { (t: inout [String]) throws -> [String] in try self.nfNeu("n10", &t) } }
    /// n12: Hauptknopf in «Neues To-do» vor und nach einem Besuch in Nachrichten, in derselben laufenden Seite (sonst sind die Stile weg)
    private func nfTodoKnopf() throws {
        try mitArgumenten(["-RundgangKopf"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = []
            let ladung = { () -> Int in (self.sonde()["ld"] as? NSNumber)?.intValue ?? -1 }
            let beginn: Int = ladung()
            let miss = { (wo: String) throws -> Void in
                guard self.ruLink("/aufgaben") else { throw Abbruch(grund: "\(wo): To-dos öffnen nicht in der laufenden App") }
                self.warte(1.5)
                try self.tippe(self.element("Neues To-do", in: self.app), "Knopf «Neues To-do»", sekunden: 12)
                guard self.warteBis(8, { (self.nk()["hk"] as? [Any])?.count == 3 }), let k = self.nk()["hk"] as? [Any] else { self.bild("n12-\(wo)"); throw Abbruch(grund: "\(wo): der Hauptknopf «Hinzufügen» fehlt") }
                self.warte(1.5)
                self.bild("n12-\(wo)")
                let hoch: Double = (k[1] as? NSNumber)?.doubleValue ?? 0, schrift: Double = (k[2] as? NSNumber)?.doubleValue ?? 0
                teile.append("\(wo): Hauptknopf \(self.nkPt(hoch)) hoch, Schrift \(self.nkPt(schrift))")
                if abs(hoch - 50) > 0.6 || abs(schrift - 17) > 0.1 { fehler.append("\(wo): Hauptknopf \(self.nkPt(hoch)) hoch und Schrift \(self.nkPt(schrift)) statt 50 und 17") }
                if let el = self.blattKopf() ?? self.treffbar(NSPredicate(format: "label IN %@", Name.schliessen as NSArray)) { el.tap() }
                self.warte(1.5)
            }
            try miss("vorher")
            guard self.ruLink("/dashboard/chat") else { throw Abbruch(grund: "Nachrichten öffnen nicht in der laufenden App") }
            // «Neue Nachricht» öffnen, damit auch die Stile der Fenster geladen sind
            try self.nfPlus(&teile)
            self.bild("n12-nachrichten")
            self.rrTastaturZu()
            self.treffbar(NSPredicate(format: "label IN %@", Name.schliessen as NSArray))?.tap()
            _ = self.warteBis(6) { self.nfTitel().isEmpty }
            try miss("nachher")
            if ladung() != beginn { fehler.append("die Seite wurde dazwischen neu geladen, der Vergleich zählt nicht") }
            try self.nkEnde(fehler, teile)
        }
    }

    /// n11: dieselben drei Fenster mit der grössten Schrift
    private func nfGross() throws {
        defer { _ = grStelle("large") }
        try mitArgumenten(["-RundgangGross", "-RundgangKopf"]) {
            guard self.grStelle("accessibility-extra-extra-extra-large") else { throw Abbruch(grund: "die Textgrösse liess sich nicht stellen") }
            var teile: [String] = [], fehler: [String] = []
            for nr in 0..<3 {
                try self.neuStarten()
                if nr == 0 {
                    teile.append("Zuschlag \(self.gr("dt")) px")
                    if self.gr("dt") < 6 { fehler.append("die grösste Schrift kommt in der Seite nicht an") }
                }
                do {
                    switch nr {
                    case 0: fehler += try self.nfProfil("n11", &teile)
                    case 1: fehler += try self.nfGruppe("n11", &teile)
                    default: fehler += try self.nfNeu("n11", &teile)
                    }
                } catch let a as Abbruch { self.bild("n11-abbruch-\(nr)"); fehler.append(a.grund) }
            }
            try self.nkEnde(fehler, teile)
        }
    }
}

// MARK: - Tastatur mit dem Blatt, runder Suchring, Leiste «Wartet auf dich» (Auftrag 29.12.2026, dev 66788629e)

/// Wege u1 bis u7, nur auf Wunsch. Der Test tippt nie selbst in ein Feld, bevor die Tastatur gemessen ist. Sitzung, Personen, Termine,
/// Mails und Freigabe sind erfunden; nichts wird gespeichert, gesendet, freigegeben oder eingeladen.
extension RundgangUITests {

    private func ts() -> [String: Any] { sonde()["ta"] as? [String: Any] ?? [:] }
    private func tsText(_ k: String) -> String { ts()[k] as? String ?? "" }
    private func tsLage(_ k: String) -> [Int]? {
        guard let l = ts()[k] as? [NSNumber], l.count == 2 else { return nil }
        return l.map { $0.intValue }
    }

    /// Dreieinhalb Sekunden zusehen: kommt die Tastatur von selbst, bleibt sie, und welches Feld hat den Cursor. `feld` nil: sie darf nicht
    /// kommen; "": irgendein Feld. `offen`: sie stand schon vor dem Tipp und darf nie zugehen
    private func tsSieh(_ wo: String, _ feld: String?, _ bildName: String, offen: Bool = false, _ teile: inout [String]) -> [String] {
        let beginn: Date = Date()
        var erst: Double? = nil
        var ging: Bool = false, war: Bool = offen
        while Date().timeIntervalSince(beginn) < 3.5 {
            let da: Bool = app.keyboards.firstMatch.exists
            if da, erst == nil { erst = Date().timeIntervalSince(beginn) }
            if war, !da { ging = true }
            if da { war = true }
            warte(0.1)
        }
        let steht: Bool = app.keyboards.firstMatch.exists
        bild(bildName)
        let aktiv: String = tsText("ak"), spur: String = tsText("ev")
        var fehler: [String] = []
        guard let feld else {
            teile.append("\(wo): \(erst == nil ? "keine Tastatur" : "Tastatur kam")")
            if erst != nil { fehler.append("\(wo): öffnet mit Tastatur, obwohl es kein Feld hat") }
            return fehler
        }
        let zeit: String = erst.map { String(format: "%.1f s", $0) } ?? "nie"
        teile.append("\(wo): Tastatur \(steht ? "steht" : "zu") (erstmals gesehen nach \(zeit)), Cursor in «\(aktiv)», Spur \(spur.isEmpty ? "leer" : spur)")
        if erst == nil { fehler.append("\(wo): die Tastatur kommt nicht") }
        else if !steht { fehler.append("\(wo): die Tastatur ging wieder zu") }
        else if ging { fehler.append("\(wo): die Tastatur ging dazwischen zu und wieder auf") }
        if aktiv.isEmpty { fehler.append("\(wo): kein Feld hat den Cursor") }
        else if !aktiv.hasPrefix(feld) { fehler.append("\(wo): der Cursor steht in «\(aktiv)» statt «\(feld)»") }
        if steht, let ort = tsLage("af"), ort[0] >= ktTastatur() { fehler.append("\(wo): das Feld liegt unter der Tastatur (ab \(ort[0]), Tastatur ab \(ktTastatur()))") }
        return fehler
    }

    private func tsZu() {
        rrTastaturZu()
        for _ in 0..<2 {
            guard let zu = treffbar(NSPredicate(format: "label IN %@", ["Schliessen", "Abbrechen"] as NSArray)) else { break }
            zu.tap()
            warte(1)
        }
    }

    /// Ein Teil darf scheitern, die anderen laufen weiter
    private func tsTeil(_ name: String, _ fehler: inout [String], _ block: () throws -> [String]) {
        do { fehler += try block() } catch let a as Abbruch { bild("\(name)-abbruch"); fehler.append(a.grund) } catch { fehler.append("\(name): \(error.localizedDescription)") }
        tsZu()
    }

    /// u1: «Neues To-do» kalt (App beendet, gestartet, sofort getippt) und zweimal warm
    private func tsTodo() throws {
        try mitArgumenten(["-RundgangTast"]) {
            var fehler: [String] = [], teile: [String] = []
            try self.starten()
            if self.pfad() == "/login" { throw Abbruch(grund: "nach dem Start abgemeldet") }
            try self.oeffne("/aufgaben")
            self.tsTeil("u1-todo-kalt", &fehler) {
                try self.tippe(self.element("Neues To-do", in: self.app), "Knopf «Neues To-do» nach dem Kaltstart", sekunden: 15)
                return self.tsSieh("Neues To-do kalt", "To-do", "u1-todo-kalt", &teile)
            }
            let film: Bool = self.rrFilmAn("u1-todo")
            defer { self.rrFilmAus("u1-todo") }
            if !film { teile.append("Film lief nicht an") }
            for mal in 1...2 {
                self.tsTeil("u1-todo-warm-\(mal)", &fehler) {
                    try self.tippe(self.element("Neues To-do", in: self.app), "Knopf «Neues To-do» warm", sekunden: 12)
                    return self.tsSieh("Neues To-do warm \(mal)", "To-do", "u1-todo-warm-\(mal)", &teile)
                }
            }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// u2: «Neue Nachricht», von dort «Neue Gruppe» und «Personen finden»: die Tastatur bleibt oben
    private func tsNachrichten() throws {
        try mitArgumenten(["-RundgangKopf", "-RundgangTast"]) {
            try self.neuStarten()
            try self.rrGehe("/dashboard/chat")
            var fehler: [String] = [], teile: [String] = []
            self.warte(2)
            let film: Bool = self.rrFilmAn("u2-nachrichten")
            defer { self.rrFilmAus("u2-nachrichten") }
            if !film { teile.append("Film lief nicht an") }
            for (nr, ziel) in ["Neue Gruppe", "Personen finden"].enumerated() {
                let kurz: String = nr == 0 ? "gruppe" : "finden"
                self.tsTeil("u2-\(kurz)", &fehler) {
                    try self.nfPlus(&teile)
                    var f: [String] = self.tsSieh("Neue Nachricht \(nr + 1)", "Person suchen", "u2-neu-\(nr + 1)", &teile)
                    // «Personen finden» steht unter den Personen, hinter der Tastatur: dorthin rollen
                    for _ in 0..<5 where self.nfTaste(ziel) == nil { self.ruZug(x: 200, y: 480, dx: 0, dy: -150, tempo: 300, halten: 0.3) }
                    let vorher: Bool = self.app.keyboards.firstMatch.exists
                    if !vorher { teile.append("beim Rollen zu «\(ziel)» ging die Tastatur zu") }
                    guard self.warteBis(8, { self.nfTaste(ziel) != nil }), let ort = self.nfTaste(ziel) else { throw Abbruch(grund: "«\(ziel)» fehlt in «Neue Nachricht»") }
                    let l: [Double] = self.nfZahlen(ort["l"])
                    guard l.count == 4 else { throw Abbruch(grund: "«\(ziel)» hat keine Lage") }
                    self.kmTippe(l.map { Int($0.rounded()) })
                    f += self.tsSieh(ziel, nr == 0 ? "" : "Name oder E-Mail", "u2-\(kurz)", offen: vorher, &teile)
                    if self.nfTitel() != ziel { f.append("nach dem Tipp auf «\(ziel)» heisst das Fenster «\(self.nfTitel())»") }
                    return f
                }
            }
            try self.nkEnde(fehler, teile)
        }
    }

    /// u3: Kalender, «Neuer Termin»: der Titel mit Tastatur
    private func tsTermin() throws {
        try kmStart(nil, ["-RundgangKopf", "-RundgangTast"]) {
            var fehler: [String] = [], teile: [String] = []
            for mal in 1...2 {
                self.tsTeil("u3-termin-\(mal)", &fehler) {
                    try self.tippe(self.element("Neuer Termin", in: self.app), "Knopf «Neuer Termin»", sekunden: 10)
                    return self.tsSieh("Neuer Termin \(mal)", "Titel", "u3-termin-\(mal)", &teile)
                }
            }
            try self.kmUrteil(fehler, teile)
        }
    }

    /// u4: Steno (Korrektur, Verteiler, Neue Pendenz, Einladen) und auf Heute «Sagen», dann «Schreiben»
    private func tsSteno() throws {
        try mitArgumenten(["-RundgangKopf", "-RundgangSteno", "-RundgangTast"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = ["Sitzung und Steno nachgestellt, nichts gesendet"]
            self.tsTeil("u4-korrektur", &fehler) {
                try self.rrGehe("/sitzungen/00000000-0000-4000-8000-0000000005a1")
                guard self.rrText("label CONTAINS %@", "Der Ausbau ist abgenommen").waitForExistence(timeout: 30) else { throw Abbruch(grund: "das nachgestellte Protokoll öffnet nicht (Pfad \(self.pfad()))") }
                self.warte(2)
                try self.snKnopf("Ändern", 12).tap()
                return self.tsSieh("Korrektur", "Was soll anders sein", "u4-korrektur", &teile)
            }
            self.tsTeil("u4-verteiler", &fehler) {
                // Öffnet nur das Blatt: ohne Folge-Mail wählt man dort zuerst die Empfänger. Jede Schreib-Anfrage der Sitzung ist gesperrt
                try self.snKnopf("Freigeben und senden", 12).tap()
                guard let weitere = self.warteAufTreffer(10, self.label("label CONTAINS %@", "Weitere Adresse")) else { throw Abbruch(grund: "das Blatt des Verteilers zeigt «Weitere Adresse» nicht") }
                self.warte(1)
                teile.append("Verteiler: vor «Weitere Adresse» \(self.app.keyboards.firstMatch.exists ? "Tastatur offen" : "keine Tastatur")")
                weitere.tap()
                return self.tsSieh("Verteiler, Weitere Adresse", "E-Mail-Adresse", "u4-verteiler", &teile)
            }
            self.tsTeil("u4-pendenz", &fehler) {
                try self.rrGehe("/sitzungen/pendenzen")
                try self.snKnopf("Neue Pendenz", 20).tap()
                return self.tsSieh("Neue Pendenz", "Was", "u4-pendenz", &teile)
            }
            self.tsTeil("u4-einladen", &fehler) {
                try self.rrGehe("/sitzungen")
                try self.snKnopf("Weitere Arten festzuhalten", 25).tap()
                self.warte(1)
                guard let punkt = self.warteAufTreffer(8, self.label("label ENDSWITH %@", "Steno ins Online-Meeting einladen")) else { throw Abbruch(grund: "«Steno ins Online-Meeting einladen» fehlt im Menü") }
                punkt.tap()
                return self.tsSieh("Steno einladen", "Link zum Meeting", "u4-einladen", &teile)
            }
            self.tsTeil("u4-schreiben", &fehler) {
                try self.rrGehe("/heute")
                try self.tippe(self.tabKnopf(Name.runderKnopf), "Runder Knopf", sekunden: 15)
                guard let schreiben = self.warteAufTreffer(10, self.label("label == %@", "Schreiben")) else { throw Abbruch(grund: "«Schreiben» fehlt im Blatt des runden Knopfs") }
                self.warte(1)
                if self.app.keyboards.firstMatch.exists { teile.append("Sagen: die Tastatur stand schon vor «Schreiben»") }
                schreiben.tap()
                return self.tsSieh("Heute, Sagen, Schreiben", "Schreiben", "u4-schreiben", &teile)
            }
            try self.nkEnde(fehler, teile)
        }
    }

    /// u5: Gegenprobe, Blätter ohne Feld (Konto, Mitteilungen) öffnen ohne Tastatur
    private func tsOhneFeld() throws {
        try mitArgumenten(["-RundgangTast"]) {
            try self.neuStarten()
            var fehler: [String] = [], teile: [String] = []
            self.tsTeil("u5-konto", &fehler) {
                try self.rrGehe("/heute")
                try self.snKnopf(Name.einstellungen, 15).tap()
                let f: [String] = self.tsSieh("Konto", nil, "u5-konto", &teile)
                if self.treffbar(self.label("label BEGINSWITH %@", "Datenschutz und KI"), abY: 140) == nil { throw Abbruch(grund: "Blatt «Einstellungen» öffnet nicht") }
                return f
            }
            self.tsTeil("u5-mitteilungen", &fehler) {
                guard let glocke = self.warteAufTreffer(12, self.label("label BEGINSWITH %@", "Mitteilungen")) else { throw Abbruch(grund: "Glocke «Mitteilungen» fehlt auf Heute") }
                glocke.tap()
                let f: [String] = self.tsSieh("Mitteilungen", nil, "u5-mitteilungen", &teile)
                if self.treffbar(self.label("label == %@", "Schliessen")) == nil { throw Abbruch(grund: "Blatt «Mitteilungen» öffnet nicht") }
                return f
            }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// u6: Mail-Suche: der Ring um das Feld mit dem Cursor ist rund
    private func tsSuchring() throws {
        try snStart("menue", ["-RundgangTast"]) {
            var fehler: [String] = [], teile: [String] = []
            try self.ktMailSuche()
            fehler += self.tsSieh("Mail-Suche", "", "u6-suche", &teile)
            // Ring in pt, Rundung des Rahmens, Höhe, Rundung des Felds, Cursor darin
            let m: [Double] = (self.ts()["su"] as? [NSNumber])?.map { $0.doubleValue } ?? []
            if m.count == 5 {
                teile.append("Ring \(m[0]) pt, Rundung \(Int(m[1])) bei \(Int(m[2])) pt Höhe, Feld \(Int(m[3]))")
                if m[4] != 1 { fehler.append("der Cursor steht nicht im Suchfeld") }
                if m[1] < m[2] / 2 { fehler.append("der Rahmen des Suchfelds ist eckig: Rundung \(m[1]) bei \(m[2]) pt Höhe") }
                if m[3] < m[2] / 2 { fehler.append("das Suchfeld selbst ist eckig: Rundung \(m[3])") }
                if m[0] == 0 { teile.append("kein Ring am Rahmen gemessen, Bild ansehen") }
            } else { teile.append("Suchfeld der Liste nicht gemessen, Bild ansehen") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// Faden so weit ziehen, dass von der Karte `soll` pt über dem Feld stehen (negativ: ganz dahinter)
    private func tsKarteAuf(_ soll: Int) -> Bool {
        for _ in 0..<10 {
            guard let feld = tsLage("fe") else { return false }
            guard let karte = tsLage("ka") else {
                // Aus der Liste gefallen: ganz weg
                if soll < 0 { return true }
                ruZug(x: kmBreite - 12, y: 520, dx: 0, dy: -120, tempo: 250, halten: 0.4)
                continue
            }
            let steht: Int = feld[0] - karte[0]
            let gut: Bool = soll < 0 ? steht < -10 : (abs(steht - soll) <= 12 && steht > 0)
            if gut { return true }
            var weg: Int = max(-260, min(260, steht - soll))
            // Der erste Weg des Fingers zählt noch nicht als Rollen
            weg += weg > 0 ? 10 : -10
            ruZug(x: kmBreite - 12, y: weg > 0 ? 260 : 520, dx: 0, dy: CGFloat(weg), tempo: 250, halten: 0.4)
        }
        return false
    }

    /// u7: die offene Freigabe hinter das Feld rollen. Schaut die Karte noch hervor, ist die Leiste «Wartet auf dich» weg; ist die Karte ganz weg, kommt sie
    private func tsLeiste() throws {
        try snStart("menue", ["-RundgangTast"], ziel: "/chat") {
            var fehler: [String] = [], teile: [String] = ["Antworten und Karte nachgestellt, nichts freigegeben"]
            for text in ["Rundgang Fall riesig", "Rundgang Fall freigabe"] {
                let eingabe = self.feld(Name.eingabe)
                try self.tippe(eingabe, "Eingabefeld im Chat", sekunden: 20)
                try self.warteAufTastatur("Eingabefeld im Chat")
                eingabe.typeText(text)
                try self.tippe(self.element(Name.senden, typ: .button, in: self.web), "Knopf Senden")
                _ = self.warteBis(6) { (self.zahl("al") ?? 0) > 0 }
                _ = self.warteBis(45) { self.zahl("al") == 0 }
                self.warte(1.5)
            }
            self.rrTastaturZu()
            guard self.warteBis(20, { self.tsLage("ka") != nil }) else { self.bild("u7-abbruch"); throw Abbruch(grund: "die nachgestellte Freigabe-Karte erscheint nicht") }
            self.warte(1)
            self.bild("u7-karte-ganz")
            if self.tsLage("le") != nil { fehler.append("die Leiste steht, obwohl die Karte zu sehen ist") }
            let film: Bool = self.rrFilmAn("u7-leiste")
            defer { self.rrFilmAus("u7-leiste") }
            if !film { teile.append("Film lief nicht an") }
            for soll in [100, 50, 25, -60, 50] {
                let zurueck: Bool = soll == 50 && teile.contains { $0.hasPrefix("ganz weg") }
                let name: String = soll < 0 ? "u7-weg" : (zurueck ? "u7-zurueck" : "u7-rest-\(soll)")
                guard self.tsKarteAuf(soll) else {
                    self.bild(name)
                    fehler.append("die Karte liess sich nicht auf \(soll) pt rollen (Karte \(self.tsLage("ka")?.first ?? -1), Feld \(self.tsLage("fe")?.first ?? -1))")
                    continue
                }
                self.warte(1.5)
                let feld: Int = self.tsLage("fe")?.first ?? 0
                let rest: String = self.tsLage("ka").map { "\(feld - $0[0])" } ?? "keine"
                let leiste: [Int]? = self.tsLage("le")
                self.bild(name)
                if soll < 0 {
                    teile.append("ganz weg: Leiste \(leiste == nil ? "fehlt" : "da")")
                    if leiste == nil { fehler.append("die Karte ist ganz weg, die Leiste kommt nicht") }
                } else {
                    teile.append("\(zurueck ? "zurück, " : "")\(rest) pt der Karte über dem Feld: Leiste \(leiste == nil ? "weg" : "da")")
                    if leiste != nil { fehler.append("\(rest) pt der Karte schauen hervor, die Leiste liegt trotzdem da") }
                }
            }
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - VoiceOver (Auftrag 30.12.2026, Zweig handy-voiceover-felder der Web-App)

/// Wege v1 bis v3, nur auf Wunsch. VoiceOver schaltet der Helfer am Simulator ein. Die Tipps von XCUITest gehen an VoiceOver vorbei
/// direkt an die App; «erreichbar» heisst hier: das Element steht im Baum der Bedienungshilfe, den auch VoiceOver liest. Das Wischen
/// von Element zu Element und der Doppeltipp von VoiceOver sind nur am echten Gerät prüfbar
extension RundgangUITests {

    private func voLaeuft() -> Bool { ((sonde()["vo"] as? [String: Any])?["an"] as? NSNumber)?.intValue == 1 }
    private func voFokus() -> String { (sonde()["vo"] as? [String: Any])?["fo"] as? String ?? "" }

    /// Schaltet VoiceOver um und sagt, was der Simulator dazu meldet. Beim ersten Mal erklärt iOS die Gesten in einer Meldung mit «OK»
    @discardableResult
    private func voStelle(_ an: Bool) -> String {
        let datei: String = ausgabe.appendingPathComponent(".vo-\(Int(Date().timeIntervalSince1970 * 10))-\(an ? "an" : "aus")").path
        FileManager.default.createFile(atPath: datei, contents: Data())
        _ = warteBis(40) { FileManager.default.fileExists(atPath: datei + ".steht") }
        if an { for _ in 0..<4 { warte(1); systemDialogeWeg() } }
        return ((try? String(contentsOfFile: datei + ".steht", encoding: .utf8)) ?? "keine Antwort").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Läuft VoiceOver in der App? Sonst zählt der Teil nicht als geprüft
    private func voPruefe(_ wo: String, _ dienst: String, _ fehler: inout [String], _ teile: inout [String]) {
        let da: Bool = warteBis(15) { self.voLaeuft() }
        systemDialogeWeg()
        teile.append("\(wo): VoiceOver \(da ? "läuft" : "läuft nicht") (Dienst \(dienst)\(voFokus().isEmpty ? "" : ", Fokus auf \(voFokus())"))")
        if !da { fehler.append("\(wo): VoiceOver liess sich nicht einschalten, so nicht geprüft") }
    }

    /// Welche der drei Knöpfe im Blatt das System nicht findet
    private func voFehlt(_ oben: CGFloat) -> [String] {
        let knoepfe: [(String, NSPredicate)] = [
            ("«‹»", label("label BEGINSWITH %@", "Zurück zu ")), ("«×»", label("label == %@", "Schliessen")),
            ("«In Kalender eintragen»", label("label == %@", "In Kalender eintragen")),
        ]
        return knoepfe.filter { treffbar($0.1, abY: oben) == nil }.map { $0.0 }
    }

    /// Baum der Bedienungshilfen als Zeilen «…-baum…»: nur Tiefe, Art und Name, keine Werte und keine Adressen.
    /// Zurück kommt eine kurze Zählung
    private func voBaum(_ name: String) -> String {
        guard let wurzel = try? app.snapshot() else { beobachtung(name, "Baum nicht lesbar"); return "Baum nicht lesbar" }
        var zeilen: [String] = [], alle: Int = 0, knoepfe: Int = 0, inSeite: Int = 0
        func art(_ t: XCUIElement.ElementType) -> String {
            switch t {
            case .application: return "App"
            case .window: return "Fenster"
            case .webView: return "Seite"
            case .button: return "Knopf"
            case .link: return "Link"
            case .staticText: return "Text"
            case .image: return "Bild"
            case .textField: return "Feld"
            case .textView: return "Textfeld"
            case .other: return "Gruppe"
            default: return "Art \(t.rawValue)"
            }
        }
        func geh(_ e: XCUIElementSnapshot, _ tiefe: Int, _ seite: Bool) {
            alle += 1
            if seite { inSeite += 1 }
            if e.elementType == .button { knoepfe += 1 }
            // Die Sonde trägt ihre Messwerte als Beschriftung: nur nennen, nie ausgeben
            let sonde: Bool = e.identifier.hasPrefix("rundgang.")
            let wort: String = sonde ? "(Sonde)" : e.label.contains("@") ? "(Adresse)" : String(e.label.prefix(40))
            if !wort.isEmpty || e.elementType != .other { zeilen.append("\(tiefe) \(art(e.elementType))\(wort.isEmpty ? "" : " «\(wort)»")") }
            for kind in e.children { geh(kind, tiefe + 1, seite || e.elementType == .webView) }
        }
        geh(wurzel, 0, false)
        let zeigen: [String] = Array(zeilen.prefix(120))
        for i in stride(from: 0, to: zeigen.count, by: 30) {
            beobachtung("\(name)-\(i / 30 + 1)", zeigen[i..<min(i + 30, zeigen.count)].joined(separator: "; "))
        }
        return "Baum mit \(alle) Elementen, davon \(inSeite) in der Seite und \(knoepfe) Knöpfe"
    }

    /// 1: «Anpassen», dann «Verwerfen», einmal über «✕» und einmal mit dem Wisch vom Rand; danach sind die Knöpfe des Blatts wieder da
    private func voAnpassen() throws {
        defer { voStelle(false) }
        let dienst: String = voStelle(true)
        try mitArgumenten(["-RundgangTermine", "-RundgangVoiceOver"]) {
            var fehler: [String] = [], teile: [String] = ["Mail und gelesener Termin nachgestellt"]
            for wisch in [false, true] {
                let wo: String = wisch ? "Wisch" : "«✕»", kurz: String = wisch ? "v1-wisch" : "v1-kreuz"
                do {
                    try self.neuStarten()
                    self.voPruefe(wo, dienst, &fehler, &teile)
                    try self.rrMailOeffnen("Sandra Meier")
                    if !self.rrFilmAn(kurz) { teile.append("\(wo): Film lief nicht an") }
                    defer { self.rrFilmAus(kurz) }
                    guard let bot = self.warteAufTreffer(8, self.label("label ENDSWITH %@", "zu dieser Mail")) else { throw Abbruch(grund: "Knopf des Bots fehlt") }
                    bot.tap()
                    self.warte(1.5)
                    guard let kalender = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "In den Kalender")) else { throw Abbruch(grund: "«In den Kalender» fehlt im Blatt des Bots") }
                    kalender.tap()
                    guard let anpassen = self.warteAufTreffer(12, self.label("label == %@", "Anpassen")) else { throw Abbruch(grund: "«Anpassen» fehlt an der Karte") }
                    self.warte(1)
                    let oben: CGFloat = CGFloat(self.kmLage("fl")?[0] ?? 540)
                    self.bild("\(kurz)-vorher")
                    let vorher: [String] = self.voFehlt(oben)
                    if !vorher.isEmpty { fehler.append("\(wo): schon vor «Anpassen» nicht erreichbar: \(vorher.joined(separator: ", "))") }
                    anpassen.tap()
                    guard self.warteBis(10, { self.kmZahl("fo") == 1 }) else { throw Abbruch(grund: "«Anpassen» öffnet das Formular nicht") }
                    self.warte(1.5)
                    try self.tippe(self.feld("Titel"), "Feld «Titel»")
                    try self.warteAufTastatur("Feld «Titel»")
                    self.app.typeText(" neu")
                    self.warte(1)
                    fehler += wisch ? self.kmWischFragt(wo, "\(kurz)-frage", "/mail", &teile) : self.kmVerwerfen("\(kurz)-frage")
                    let ab: Date = Date()
                    var da: Bool = self.warteBis(5) { self.voFehlt(oben).isEmpty }
                    if !da {
                        // Liest iOS den Baum nur nicht neu? Baum ausgeben, einmal neben die Knöpfe auf den Kopf des Blatts tippen, nochmals lesen
                        let vorTipp: String = self.voBaum("\(kurz)-baum-vor-tipp")
                        self.bild("\(kurz)-vor-tipp")
                        self.kmPunkt(self.kmBreite / 2, oben + 30)
                        let nachTipp: Bool = self.warteBis(8) { self.voFehlt(oben).isEmpty }
                        self.warte(1)
                        let danach: String = self.voBaum("\(kurz)-baum-nach-tipp")
                        let blatt: Bool = self.kmLage("fl") != nil
                        fehler.append("\(wo): 5 s nach «Verwerfen» fehlen die Knöpfe des Blatts, \(vorTipp); nach einem Tipp auf das Blatt \(nachTipp ? "sind alle drei da" : "fehlen sie weiter"), \(danach)\(blatt ? "" : ", das Blatt selbst ist nicht mehr gemessen")")
                        da = nachTipp || self.warteBis(max(1, 30 - Date().timeIntervalSince(ab))) { self.voFehlt(oben).isEmpty }
                    }
                    let zeit: Int = Int(Date().timeIntervalSince(ab))
                    self.bild("\(kurz)-nachher")
                    if !da {
                        let knoepfe: String = self.web.descendants(matching: .button).allElementsBoundByIndex.prefix(8).map { $0.label }.joined(separator: ", ")
                        fehler.append("\(wo): nach «Verwerfen» auch nach \(zeit) s nicht erreichbar: \(self.voFehlt(oben).joined(separator: ", ")) (Knöpfe: \(knoepfe.isEmpty ? "keine" : knoepfe); in der Seite verborgen durch \(self.kmText("av")), offene Dialoge: \(self.kmText("am2")))")
                        continue
                    }
                    teile.append("\(wo): nach «Verwerfen» alle drei Knöpfe nach \(zeit) s erreichbar\(self.voFokus().isEmpty ? "" : ", Fokus auf \(self.voFokus())")")
                    // Sie tun auch etwas: «‹» führt zur Liste des Bots, «×» schliesst das Blatt. «In Kalender eintragen» wird nicht getippt
                    self.treffbar(self.label("label BEGINSWITH %@", "Zurück zu "), abY: oben)?.tap()
                    if self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "In den Kalender")) == nil { fehler.append("\(wo): «‹» führt nicht zurück") }
                    self.warte(1)
                    let kreuzAb: CGFloat = CGFloat(self.kmLage("fl")?[0] ?? 300)
                    self.treffbar(self.label("label == %@", "Schliessen"), abY: kreuzAb)?.tap()
                    if self.warteAufTreffer(8, self.label("label ENDSWITH %@", "zu dieser Mail")) == nil { fehler.append("\(wo): «×» schliesst das Blatt nicht") }
                    self.warte(1)
                    self.bild("\(kurz)-zu")
                    if self.kmZahl("cr") > 0 { fehler.append("\(wo): ein Termin ging an die Nachstellung") }
                } catch let a as Abbruch { self.bild("\(kurz)-fehler"); fehler.append("\(wo): \(a.grund)") }
            }
            try self.kmUrteil(fehler, teile)
        }
    }

    /// 2: zwei Adressen in «An», dann ein einziger Tipp in den leeren Text; ohne und mit VoiceOver. Gesendet wird nichts
    private func voEinTipp() throws {
        defer { voStelle(false) }
        try snStart("senden", ["-RundgangKante", "-RundgangVoiceOver"]) {
            var fehler: [String] = [], teile: [String] = ["erfundene Adressen, Versand nachgestellt"]
            for an in [false, true] {
                let kurz: String = an ? "v2-mit" : "v2-ohne", wo: String = an ? "mit VoiceOver" : "ohne VoiceOver"
                if an { let dienst: String = self.voStelle(true); self.voPruefe(wo, dienst, &fehler, &teile) }
                if !self.rrFilmAn(kurz) { teile.append("\(wo): Film lief nicht an") }
                defer { self.rrFilmAus(kurz) }
                var f: [String] = [], t: [String] = []
                do {
                    try self.snNeu()
                    try self.daEinTipp(kurz, &f, &t)
                    try self.snMehr("Verwerfen")
                    if !self.warteBis(8, { self.snZahl("da") != 1 }) { f.append("«Verwerfen» schliesst das Blatt nicht") }
                } catch let a as Abbruch { self.bild("\(kurz)-fehler"); f.append(a.grund) }
                fehler += f.map { "\(wo): \($0)" }
                teile += t.map { "\(wo): \($0)" }
                self.warte(1)
            }
            if self.snZahl("se") != 0 { fehler.append("eine Mail ging an den (nachgestellten) Versand") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// 3: zwei schnelle Tipps auf «Senden» und auf «Ablehnen»: entschieden ist nur die erste Freigabe, die zweite steht danach da.
    /// Beide Freigaben und die Antworten des Servers sind erfunden (kGross mit -RundgangEntscheid)
    private func voFreigaben() throws {
        defer { voStelle(false) }
        let gr = { () -> [String: Any] in self.sonde()["gr"] as? [String: Any] ?? [:] }
        let entschieden = { () -> [String] in gr()["en"] as? [String] ?? [] }
        try mitArgumenten(["-RundgangGross", "-RundgangEntscheid", "-RundgangVoiceOver"]) {
            var fehler: [String] = [], teile: [String] = ["zwei erfundene Freigaben, Antworten nachgestellt, nichts ging hinaus"]
            for (knopf, an, soll) in [("Senden", false, "a1 approve"), ("Ablehnen", true, "a1 reject")] {
                let kurz: String = "v3-\(knopf.lowercased())", wo: String = "«\(knopf)» \(an ? "mit" : "ohne") VoiceOver"
                do {
                    let dienst: String = an ? self.voStelle(true) : ""
                    try self.neuStarten("/heute")
                    if an { self.voPruefe(wo, dienst, &fehler, &teile) }
                    try self.blattFreigabe()
                    guard (gr()["ej"] as? NSNumber)?.intValue == 1 else { throw Abbruch(grund: "die Nachstellung nimmt keine Entscheide an, nichts getippt") }
                    guard self.warteBis(10, { (gr()["sa"] as? String ?? "").contains("Anna") }) else { throw Abbruch(grund: "es steht nicht die erste Freigabe da («\(gr()["sa"] as? String ?? "")»)") }
                    if !self.rrFilmAn(kurz) { teile.append("\(wo): Film lief nicht an") }
                    defer { self.rrFilmAus(kurz) }
                    guard let el = self.warteAufTreffer(8, self.label("label == %@", knopf)) else { throw Abbruch(grund: "der Knopf fehlt") }
                    self.bild("\(kurz)-vorher")
                    el.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).doubleTap()
                    _ = self.warteBis(4) { (gr()["sa"] as? String ?? "").contains("Bruno") }
                    self.bild("\(kurz)-nachher")
                    // Der Entscheid geht erst nach 5 s Bedenkzeit hinaus (hier an die Nachstellung)
                    _ = self.warteBis(12) { !entschieden().isEmpty }
                    self.warte(3)
                    let sache: String = gr()["sa"] as? String ?? ""
                    let tipps: [[String: Any]] = Array((gr()["ti"] as? [[String: Any]] ?? []).suffix(2))
                    let zeiten: [Int] = tipps.compactMap { ($0["t"] as? NSNumber)?.intValue }
                    let ziele: String = tipps.map { "«\($0["k"] as? String ?? "")» bei «\($0["s"] as? String ?? "")»" }.joined(separator: ", dann ")
                    self.bild("\(kurz)-entschieden")
                    teile.append("\(wo): \(zeiten.count) Tipps\(zeiten.count == 2 ? " im Abstand von \(zeiten[1] - zeiten[0]) ms" : ""), \(ziele); entschieden \(entschieden().joined(separator: ", ")); danach steht «\(sache)» da")
                    if zeiten.count != 2 || tipps.contains(where: { $0["k"] as? String != knopf }) { fehler.append("\(wo): die beiden Tipps kamen nicht auf dem Knopf an, so nicht geprüft") }
                    if entschieden() != [soll] { fehler.append("\(wo): entschieden wurde \(entschieden().isEmpty ? "nichts" : entschieden().joined(separator: ", ")) statt nur \(soll)") }
                    if !sache.contains("Bruno") { fehler.append("\(wo): danach steht nicht die zweite Freigabe da") }
                } catch let a as Abbruch { self.bild("\(kurz)-fehler"); fehler.append("\(wo): \(a.grund)") }
            }
            try self.ruUrteil(fehler, teile)
        }
    }
}

// MARK: - Chat mit Karten frisch öffnen, bis die Figur grüsst (Auftrag 31.12.2026)

/// Weg l1, nur auf Wunsch. Der Verlauf ist erfunden (zwei Karten), seine Anfrage geht wirklich hinaus; das Netz ist nicht gedrosselt.
/// Nach dem Gruss: einmal rollen, einmal ins Feld tippen, einmal zurück in die Liste. Geschrieben und gesendet wird nichts
extension RundgangUITests {

    private func ne() -> [String: Any] { sonde()["lk"] as? [String: Any] ?? [:] }
    private func neZahl(_ k: String) -> Int { (ne()[k] as? NSNumber)?.intValue ?? 0 }
    private func neWerte(_ w: Any?) -> [Int] { (w as? [NSNumber] ?? []).map { $0.intValue } }

    private func neKarten() throws {
        var fehler: [String] = [], teile: [String] = ["Verlauf mit zwei Karten erfunden, Netz nicht gedrosselt"]
        try mitArgumenten(["-RundgangKarten"]) {
            if !self.rrFilmAn("l1-oeffnen") { teile.append("Film lief nicht an") }
            defer { self.rrFilmAus("l1-oeffnen") }
            self.neOeffnen(&fehler, &teile)
        }
        try ruUrteil(fehler, teile)
    }

    private func neOeffnen(_ fehler: inout [String], _ teile: inout [String]) {
        app.terminate()
        app.launch()
        guard warteBis(150, { self.seiteGeladen() }) else {
            bild("l1-start-leer")
            neStapel("l1-start")
            fehler.append("die Seite lädt nach dem Start in 150 s nicht, der Chat war nicht dran")
            return
        }
        if pfad() == "/login" { fehler.append("nach dem Start abgemeldet"); return }
        if neZahl("tt") == 0, pfad() != "/chat", let url = URL(string: "spacemedia://oeffne?pfad=/chat") {
            app.open(url)
            if !warteBis(15, { self.pfad() == "/chat" || self.neZahl("vl") > 0 }) { app.open(url) }
        }
        guard warteBis(90, { self.neZahl("tt") > 0 }) else { neHaengt("text", "der Text des Verlaufs steht nach 90 s nicht (Pfad \(pfad()))", &fehler); return }
        guard warteBis(45, { self.neZahl("tk") > 0 }) else { neHaengt("karten", "die Karten stehen 45 s nach dem Text nicht", &fehler); return }
        bild("l1-karten")
        // Der Gruss kommt in der App 650 ms, nachdem die Figur im Kopf steht; dazu lädt sein Clip
        let gegruesst: Bool = warteBis(20) { self.neZahl("gb") > 0 }
        if gegruesst {
            bild("l1-gruss")
            if !warteBis(20, { self.neZahl("ge") > 0 }) { fehler.append("der Gruss endet in 20 s nicht (lief bis \(neZahl("gz")) ms)") }
        }
        warte(2)
        guard neLebt() else { neHaengt("gruss", "die Seite steht \(gegruesst ? "nach dem Gruss" : "beim Warten auf den Gruss")", &fehler); return }
        bild("l1-nach-gruss")
        let w: [String: Any] = ne()
        let z = { (k: String) -> Int in (w[k] as? NSNumber)?.intValue ?? 0 }
        let vl: Int = z("vl"), tt: Int = z("tt"), tk: Int = z("tk"), gb: Int = z("gb"), ge: Int = z("ge")
        teile.append("Verlauf angefragt \(vl) ms nach dem Laden der Seite, Text \(tt - vl) ms danach, Karten \(tk - vl) ms danach")
        if gegruesst {
            teile.append("Gruss \((w["go"] as? String) == "kopf" ? "oben im Kopf" : "gross im Verlauf") \(gb - tk) ms nach den Karten, \(w["gd"] as? String ?? "?"), \(ge > 0 ? "lief \(ge - gb) ms" : "ohne Ende") (Clip bis \(z("gz")) ms)")
        } else {
            let clips: [String] = (w["cl"] as? [[Any]] ?? []).compactMap { $0.last as? String }
            fehler.append("die Figur grüsst in 20 s nach den Karten nicht (Figur steht: \(w["fs"] as? String ?? "?"), «Bewegung reduzieren» \(z("rm") == 1 ? "an" : "aus"), \(z("ba")) ms zwischen zwei Bildern, ab 25 ms grüsst sie mit Absicht nicht; gespielte Clips: \(clips.isEmpty ? "keine" : clips.joined(separator: ", ")))")
        }
        let halt: [Int] = neWerte(w["lh"]), luecke: [Int] = neWerte(w["lb"])
        if halt.count == 3, luecke.count == 3 {
            teile.append("längster Halt des Hauptfadens vor, während und nach dem Gruss \(halt[0]), \(halt[1]) und \(halt[2]) ms, längste Lücke zwischen zwei Bildern \(luecke[0]), \(luecke[1]) und \(luecke[2]) ms")
            if let laengster = halt.max(), laengster > 3000 { fehler.append("der Hauptfaden stand bis zu \(laengster) ms") }
        }
        neBedienen(&fehler, &teile)
    }

    /// Rollen, Tipp ins Feld, zurück in die Liste
    private func neBedienen(_ fehler: inout [String], _ teile: inout [String]) {
        roSchwung(330, 560, tempo: 900)
        _ = warteBis(6) { self.neZahl("sn") > 0 }
        warte(1.5)
        bild("l1-gerollt")
        let weit: Int = neZahl("sw")
        if weit > 20 { teile.append("rollte um \(weit) px") } else { fehler.append("nach dem Wisch rollt der Verlauf nicht (\(weit) px)") }
        let feld: [Int] = neWerte(ne()["fe"])
        if feld.count == 2 {
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: CGFloat(feld[0]), dy: CGFloat(feld[1]))).tap()
            let marke: Bool = warteBis(8) { self.neZahl("fz") > 0 }
            let tastatur: Bool = app.keyboards.firstMatch.waitForExistence(timeout: 6)
            warte(1)
            bild("l1-getippt")
            if marke && tastatur { teile.append("Tipp ins Feld: Schreibmarke und Tastatur da") }
            else { fehler.append("nach dem Tipp ins Feld fehlt \(marke ? "die Tastatur" : tastatur ? "die Schreibmarke" : "die Schreibmarke und die Tastatur")") }
        } else { fehler.append("das Eingabefeld fehlt") }
        let traege: Int = (ne()["ti"] as? [[NSNumber]] ?? []).filter { $0.count == 2 }.map { $0[1].intValue - $0[0].intValue }.max() ?? 0
        teile.append("Berührungen spätestens nach \(traege) ms im Hauptfaden")
        if traege > 1000 { fehler.append("eine Berührung wartete \(traege) ms auf den Hauptfaden") }
        guard neLebt() else { neHaengt("bedienen", "die Seite steht nach Rollen und Tipp", &fehler); return }
        // «‹» zeichnet iOS. Fehlt es in der Liste der Bedienungshilfen, ist das ein Fund; getippt wird dann an seinen Platz
        let oben = label("label BEGINSWITH %@", "Zurück")
        let imKopf = { () -> [XCUIElement] in self.app.buttons.matching(oben).allElementsBoundByIndex.filter { $0.exists && $0.frame.midY < 130 } }
        var knopf: XCUIElement?
        _ = warteBis(8) { knopf = imKopf().first(where: { $0.isHittable }); return knopf != nil }
        let gelistet: [XCUIElement] = imKopf()
        let knoepfe: String = gelistet.map { "«\($0.label)» \(rahmenText($0.frame))\($0.isHittable ? "" : " nicht treffbar")" }.joined(separator: ", ")
        let links: String = web.descendants(matching: .link).matching(oben).allElementsBoundByIndex.filter { $0.exists }
            .map { "«\($0.label)» \(rahmenText($0.frame))" }.joined(separator: ", ")
        teile.append("«‹» in der Liste der Bedienungshilfen: Knöpfe \(knoepfe.isEmpty ? "keine" : knoepfe); Links der Seite \(links.isEmpty ? "keine" : links)")
        var name: String = "‹"
        if let knopf {
            name = knopf.label
            knopf.tap()
        } else {
            bild("l1-ohne-zurueck")
            fehler.append(gelistet.isEmpty ? "«‹» fehlt in der Liste der Bedienungshilfen" : "«‹» steht in der Liste der Bedienungshilfen, ist aber nicht treffbar")
            _ = voBaum("l1-baum")
            kmPunkt(38, 84)
        }
        let raus: Bool = warteBis(12) { !self.pfad().isEmpty && self.pfad() != "/chat" }
        warte(1.5)
        bild("l1-liste")
        if !raus { neHaengt("zurueck", "«\(name)» führt nicht aus dem Chat", &fehler) }
        else if pfad() == "/team" { teile.append("«\(name)» führt in die Liste") }
        else { fehler.append("«\(name)» führt nach \(pfad()) statt in die Liste") }
    }

    /// Die Seite zeichnet: der Zähler ihrer Bilder läuft weiter
    private func neLebt() -> Bool {
        let vorher: Int = neZahl("nb")
        return warteBis(8) { self.neZahl("nb") > vorher }
    }

    /// Bleibt etwas stehen: Bild und Aufrufstapel jetzt und nach 60 s, der Film läuft weiter
    private func neHaengt(_ name: String, _ was: String, _ fehler: inout [String]) {
        let alter: Int = neAlter(), nb: Int = neZahl("nb")
        bild("l1-\(name)-steht")
        neStapel("l1-\(name)")
        warte(60)
        bild("l1-\(name)-steht-60s")
        neStapel("l1-\(name)-60s")
        fehler.append("\(was); Wert der Sonde \(alter) s alt, letztes Bild der Seite bei \(nb) ms, nach weiteren 60 s \(neZahl("nb") > nb ? "zeichnet sie wieder" : "unverändert"); Aufrufstapel in den Zeilen «leer-spuren»")
    }

    private func neAlter() -> Int { neZahl("tz") == 0 ? -1 : Int(Date().timeIntervalSince1970 - ((ne()["tz"] as? NSNumber)?.doubleValue ?? 0) / 1000) }

    /// Aufrufstapel der WebKit-Prozesse durch den Helfer (leer_spuren); der Inhalt geht nur verschlüsselt ins Artefakt
    private func neStapel(_ name: String) {
        let marke: URL = ausgabe.appendingPathComponent(".leer-" + name)
        FileManager.default.createFile(atPath: marke.path, contents: Data())
        _ = warteBis(90) { FileManager.default.fileExists(atPath: marke.path + ".steht") }
    }
}

// MARK: - Dateien öffnen und messen (Auftrag 31.12.2026)

/// Wege o1 bis o3, nur auf Wunsch: sechs erfundene Dateien unter «Dateien», die Betrieb hingelegt hat. Nur öffnen und schliessen.
/// Die Zeit kommt aus der Seite (kOeffnen in RundgangSonde.m). In den ersten 5 s nach dem Tipp fragt der Test die App nichts:
/// jede Abfrage von XCUITest hielte den Hauptfaden auf und verfälschte das Mass.
/// Je Öffnung eine Zeile: DATEI <weg> <datei> <kalt|warm|hintergrund|netz> <nr> <ms|leer> …
extension RundgangUITests {
    private static let oeDateien: [String] = ["probe-klein.pdf", "probe-scan.pdf", "probe-sechzig-seiten.pdf", "probe-brief.docx", "probe-zahlen.xlsx", "probe-bild.jpg"]

    private func oe() -> [String: Any] { sonde()["oe"] as? [String: Any] ?? [:] }
    private func oeZahl(_ w: [String: Any], _ k: String) -> Int { (w[k] as? NSNumber)?.intValue ?? -1 }
    private func oeKurz(_ datei: String) -> String { String(datei.dropFirst(6).prefix(while: { $0 != "." })) }

    /// «Dateien» offen, die Zeilen stehen. Zurück kommt, welche der sechs Dateien da sind
    private func oeListe(_ frist: TimeInterval = 20) -> [String] {
        _ = warteBis(frist) { Set(self.oe()["ze"] as? [String] ?? []).isSuperset(of: Self.oeDateien) }
        return oe()["ze"] as? [String] ?? []
    }

    private func oeSchliessen() {
        for _ in 0..<2 where oeZahl(oe(), "zu") == 0 {
            warteAufTreffer(5, label("label == %@", "Schliessen"))?.tap()
            _ = warteBis(5) { self.oeZahl(self.oe(), "zu") == 1 }
        }
        warte(0.8)
    }

    /// Steht die Liste nicht mehr da (etwa «Chat» nach einem Tipp daneben), geht der Weg selbst zurück. Zurück kommt der Vermerk für die Zeile
    private func oeZurueck(_ datei: String) -> String {
        let da = { () -> Bool in self.pfad() == "/dateien" && (self.oe()["zp"] as? [String: Any])?[datei] != nil }
        if warteBis(6, da) { return "" }
        let von: String = pfad(), seite: Int = oeZahl(oe(), "to")
        do { try rrGehe("/dateien") } catch { return " liste=nicht-erreicht-von-\(von)" }
        _ = warteBis(20, da)
        warte(1)
        return " liste=neu-geoeffnet-von-\(von)\(oeZahl(oe(), "to") == seite ? "" : "-mit-neuer-seite")"
    }

    /// Die Zeile ganz über die Leiste von iOS rollen, warten bis sie steht, dann ihre Mitte antippen. Zurück kommt der Grund, wenn es nicht geht
    private func oeTippe(_ datei: String) -> String? {
        let zeile = { () -> [Int]? in
            guard let l = (self.oe()["zp"] as? [String: Any])?[datei] as? [NSNumber], l.count == 5 else { return nil }
            return l.map { $0.intValue }
        }
        let hoehe: CGFloat = app.windows.firstMatch.frame.height, leiste = app.tabBars.firstMatch
        let rand: Int = Int(leiste.exists && leiste.frame.minY > hoehe * 0.6 ? leiste.frame.minY : hoehe - 100) - 16
        var letzte: [Int] = []
        for _ in 0..<14 {
            guard let l = zeile() else { return "zeile-fehlt" }
            // Zweimal derselbe Ort: die Liste rückt nach dem Laden noch
            if l == letzte, l[1] <= rand, l[0] >= 130, l[4] == 1 {
                kmTippe(Array(l.prefix(4)))
                return nil
            }
            if l == letzte {
                let weg: Int = l[1] > rand ? max(-330, rand - 40 - l[1]) : l[0] < 130 ? min(330, 200 - l[0]) : -60
                ruZug(x: 380, y: weg < 0 ? 600 : 260, dx: 0, dy: CGFloat(abs(weg) < 40 ? (weg < 0 ? -40 : 40) : weg), tempo: 500, halten: 0.3)
                letzte = []
            } else { letzte = l }
            warte(0.7)
        }
        return "zeile-nicht-frei"
    }

    /// Eine Datei öffnen, messen, schliessen. ms nil = bis zur Grenze nichts Lesbares. Kommt der Test gar nicht bis zum Öffnen, ist das sein Fehler
    /// und nicht der der App: die Zeile sagt «fehler=test», der Durchgang zählt nicht und wird einmal wiederholt
    private func oeMiss(_ weg: String, _ datei: String, _ art: String, _ nr: Int, _ fehler: inout [String], _ test: inout [String], grenze: Int = 30) -> (ms: Int?, gilt: Bool) {
        for versuch in 1...2 {
            var grund: String?
            let ms: Int? = oeEinmal(weg, datei, art, nr, versuch, &fehler, &grund, grenze: grenze)
            guard let grund else { return (ms, true) }
            if versuch == 2 { test.append("\(datei) \(art) \(nr): \(grund)") }
        }
        return (nil, false)
    }

    private func oeEinmal(_ weg: String, _ datei: String, _ art: String, _ nr: Int, _ versuch: Int, _ fehler: inout [String], _ grund: inout String?, grenze: Int) -> Int? {
        let kopf: String = "DATEI \(weg) \(datei) \(art) \(nr)", foto: String = "\(weg)-\(art)-\(oeKurz(datei))"
        let vermerk: String = oeZurueck(datei) + (versuch == 2 ? " wiederholt=ja" : "")
        let vorher: Int = oeZahl(oe(), "n")
        if let g = oeTippe(datei) {
            ausgeben("\(kopf) leer grund=\(g) fehler=test\(vermerk)")
            bild("\(foto)-ohne-zeile")
            grund = g
            return nil
        }
        warte(5)
        var w: [String: Any] = oe()
        guard oeZahl(w, "n") > vorher, w["d"] as? String == datei else {
            ausgeben("\(kopf) leer grund=tipp-kam-nicht-an fehler=test pfad=\(pfad())\(vermerk)")
            bild("\(foto)-ohne-tipp")
            grund = "der Tipp kam nicht in der Seite an"
            oeSchliessen()
            return nil
        }
        var dazu: String = ""
        if oeZahl(w, "ms") < 0 {
            bild("\(foto)-\(nr)-nach-5s")
            let offen: [String] = w["of"] as? [String] ?? [], lang: [String] = w["lg"] as? [String] ?? []
            dazu = " nach5s=leer offen=[\(offen.isEmpty ? "keine" : offen.joined(separator: ", "))] laengste=[\(lang.joined(separator: ", "))]"
            if let prozent = w["pz"] as? String { dazu += " fortschritt=[\(prozent)]" }
            _ = warteBis(TimeInterval(grenze - 5)) { w = self.oe(); return self.oeZahl(w, "ms") >= 0 }
        }
        let ms: Int = oeZahl(w, "ms"), wie: String = w["wie"] as? String ?? ""
        let satz: Bool = wie.hasPrefix("satz")
        if nr == 1 || (ms < 0 && dazu.isEmpty == false) || satz { bild("\(foto)\(nr == 1 ? "" : "-\(nr)-ende")") }
        var teile: [String] = []
        if !wie.isEmpty { teile.append("wie=\(wie)") }
        if satz { teile.append("ende=\(ms)") }
        if let a = w["an"] as? [String: Any] {
            teile.append("anfrage=\(oeZahl(a, "s")) antwort=\(oeZahl(a, "a")) geladen=\(oeZahl(a, "e")) kb=\(oeZahl(a, "kb")) status=\(oeZahl(a, "c"))")
        }
        if let l = w["ab"] as? [String], l.count > 1 { teile.append("ablage=[\(l.joined(separator: ", "))]") }
        if let l = w["zl"] as? [String], !l.isEmpty { 
            teile.append("abrufe=\(l.count) [\(l.joined(separator: ", "))]")
            if ms >= 0 { teile.append("bis-seite-1=\(max(0, oeZahl(w, "vb"))) B rest-laedt-noch=\(oeZahl(w, "vo") == 1 ? "ja" : "nein")") }
        }
        if oeZahl(w, "na") >= 0 { teile.append("nach-ablage=\(oeZahl(w, "na"))") }
        teile.append("halt=\(oeZahl(w, "ha"))")
        if oeZahl(w, "ws") > 0 { teile.append("einfarbig-seit=\(oeZahl(w, "ws"))") }
        if oeZahl(w, "un") == 1 { teile.append("inhalt=ungeprueft") }
        let gut: Bool = ms >= 0 && !satz
        ausgeben("\(kopf) \(gut ? String(ms) : "leer") \(teile.joined(separator: " "))\(dazu)\(vermerk)")
        if !gut { fehler.append("\(datei) \(art) \(nr): \(satz ? "statt der Datei steht ein Satz (\(wie.dropFirst(5)))" : "nach \(grenze) s nichts Lesbares")") }
        oeSchliessen()
        return gut ? ms : nil
    }

    /// «probe-klein.pdf kalt 812 (700 bis 1200), 5 von 5»
    private func oeZeile(_ datei: String, _ art: String, _ werte: [Int], _ von: Int) -> String {
        guard !werte.isEmpty else { return von == 0 ? "\(datei) \(art) nicht gemessen (Fehler des Tests)" : "\(datei) \(art) nie (0 von \(von))" }
        let s: [Int] = werte.sorted()
        return "\(datei) \(art) \(s[s.count / 2]) ms (\(s[0]) bis \(s[s.count - 1])), \(s.count) von \(von)"
    }

    /// Fehler der App und Fehler des Tests getrennt
    private func oeUrteil(_ fehler: [String], _ test: [String], _ teile: [String]) throws {
        try ruUrteil(fehler + (test.isEmpty ? [] : ["Fehler des Tests, nicht der App: \(test.joined(separator: ", "))"]), teile)
    }

    private func oeStart(_ fehler: inout [String]) throws -> [String] {
        try neuStarten("/dateien")
        var da: [String] = oeListe()
        if !Set(da).isSuperset(of: Self.oeDateien) { try rrGehe("/dateien"); da = oeListe() }
        let fehlt: [String] = Self.oeDateien.filter { !da.contains($0) }
        if !fehlt.isEmpty {
            bild("o-liste-unvollstaendig")
            fehler.append("unter «Dateien» fehlt \(fehlt.joined(separator: ", "))")
        }
        guard fehlt.count < Self.oeDateien.count else { throw Abbruch(grund: "keine der sechs Dateien steht unter «Dateien» (Pfad \(pfad()))") }
        return Self.oeDateien.filter { da.contains($0) }
    }

    /// o1: jede Datei fünfmal kalt (App vor jeder Öffnung beendet), dann fünfmal warm
    private func oeKaltWarm() throws {
        try mitArgumenten(["-RundgangOeffnen"]) {
            let ab: Date = Date()
            var fehler: [String] = [], test: [String] = [], teile: [String] = [], werte: [String: [Int]] = [:], anzahl: [String: Int] = [:]
            let dateien: [String] = try self.oeStart(&test)
            self.bild("o1-liste")
            for nr in 1...5 {
                for datei in dateien {
                    // Die Grenze von 65 Minuten gilt für den ganzen Lauf: o2, o3 und o5 brauchen danach noch rund 18
                    if Date().timeIntervalSince(ab) > 2050 { test.append("Zeit um vor \(datei) kalt \(nr)"); break }
                    do { try self.neuStarten("/dateien") } catch let a as Abbruch {
                        self.ausgeben("DATEI o1 \(datei) kalt \(nr) leer grund=start")
                        test.append("\(datei) kalt \(nr): \(a.grund)")
                        continue
                    }
                    _ = self.oeListe()
                    self.warte(1)
                    let m = self.oeMiss("o1", datei, "kalt", nr, &fehler, &test)
                    if m.gilt { anzahl["\(datei) kalt", default: 0] += 1 }
                    if let ms = m.ms { werte["\(datei) kalt", default: []].append(ms) }
                }
            }
            for nr in 1...5 {
                for datei in dateien {
                    if Date().timeIntervalSince(ab) > 2450 { test.append("Zeit um vor \(datei) warm \(nr)"); break }
                    let m = self.oeMiss("o1", datei, "warm", nr, &fehler, &test)
                    if m.gilt { anzahl["\(datei) warm", default: 0] += 1 }
                    if let ms = m.ms { werte["\(datei) warm", default: []].append(ms) }
                }
            }
            for art in ["kalt", "warm"] { teile += dateien.map { self.oeZeile($0, art, werte["\($0) \(art)"] ?? [], anzahl["\($0) \(art)"] ?? 0) } }
            try self.oeUrteil(fehler, test, teile)
        }
    }

    /// o2: 10 Minuten im Hintergrund, dann jede Datei einmal
    private func oeHintergrund() throws {
        try mitArgumenten(["-RundgangOeffnen"]) {
            var fehler: [String] = [], test: [String] = [], teile: [String] = []
            let dateien: [String] = try self.oeStart(&test)
            let geladen: Int = self.oeZahl(self.oe(), "to")
            XCUIDevice.shared.press(.home)
            self.warte(600)
            let ab: Date = Date()
            self.app.activate()
            _ = self.warteBis(30) { self.seiteGeladen() }
            self.systemDialogeWeg()
            if self.pfad() != "/dateien" { teile.append("nach der Rückkehr Pfad \(self.pfad())"); try self.rrGehe("/dateien") }
            _ = self.oeListe()
            teile.append("Liste \(Int(Date().timeIntervalSince(ab))) s nach der Rückkehr da, Seite \(self.oeZahl(self.oe(), "to") == geladen ? "nicht neu geladen" : "neu geladen")")
            for datei in dateien {
                let m = self.oeMiss("o2", datei, "hintergrund", 1, &fehler, &test)
                teile.append(self.oeZeile(datei, "hintergrund", m.ms.map { [$0] } ?? [], m.gilt ? 1 : 0))
            }
            try self.oeUrteil(fehler, test, teile)
        }
    }

    /// Netz auf dem Mac zur Adresse der App drosseln oder freigeben (netz in rundgang-release.sh); die Antwort nennt die gemessene Zeit
    private func oeNetz(_ an: Bool) -> String {
        let datei: String = ausgabe.appendingPathComponent(".netz-\(Int(Date().timeIntervalSince1970 * 10))-\(an ? "an" : "aus")").path
        FileManager.default.createFile(atPath: datei, contents: Data())
        _ = warteBis(90) { FileManager.default.fileExists(atPath: datei + ".steht") }
        return ((try? String(contentsOfFile: datei + ".steht", encoding: .utf8)) ?? "keine Antwort").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// o3: schlechtes Netz, jede Datei einmal. Der Scan (4 bis 5 MB) braucht bei 700 kbit/s mindestens 45 bis 60 s, die PDF mit sechzig Seiten (6,8 MB) rund 85 s, ihre Grenzen sind
    /// darum 120 und 160 s. Kommt eine Datei bis zur Grenze nicht: kein Fehler, nur ein Hinweis
    private func oeSchlechtesNetz() throws {
        try mitArgumenten(["-RundgangOeffnen"]) {
            var fehler: [String] = [], test: [String] = [], teile: [String] = [], leer: [String] = []
            let dateien: [String] = try self.oeStart(&test)
            self.warte(3)
            let an: String = self.oeNetz(true)
            var frei: String = ""
            defer { if frei.isEmpty { _ = self.oeNetz(false) } }
            guard an.hasPrefix("gedrosselt") else { throw Abbruch(grund: "das Netz liess sich nicht drosseln: \(an)") }
            teile.append(an)
            for datei in dateien {
                let m = self.oeMiss("o3", datei, "netz", 1, &leer, &test, grenze: datei == "probe-scan.pdf" ? 120 : datei == "probe-sechzig-seiten.pdf" ? 160 : 30)
                teile.append(self.oeZeile(datei, "netz", m.ms.map { [$0] } ?? [], m.gilt ? 1 : 0))
            }
            frei = self.oeNetz(false)
            teile.append(frei)
            if !frei.hasPrefix("frei") { fehler.append("das Netz liess sich nicht freigeben: \(frei)") }
            if fehler.isEmpty, test.isEmpty, !leer.isEmpty { throw Hinweis(grund: leer.joined(separator: ", ") + " (\(teile.joined(separator: "; ")))") }
            try self.oeUrteil(fehler + leer, test, teile)
        }
    }
}

// MARK: Word frisch abgelegt (31.12.2026, Weg o5)

/// Der Druck einer Word-Datei entsteht schon beim Ablegen. Darum zwei Dateien, im Lauf selbst in «Mein Ordner» abgelegt: eine sofort geöffnet,
/// eine rund 20 s später. Beide Namen bleiben gleich, jeder Lauf legt nur eine neue Fassung darüber. Gelöscht und umbenannt wird nichts
extension RundgangUITests {
    private func oeFrisch() throws {
        try mitArgumenten(["-RundgangOeffnen"]) {
            var fehler: [String] = [], test: [String] = [], teile: [String] = []
            let da: [String] = try self.oeStart(&test)
            guard da.contains("probe-brief.docx") else { throw Abbruch(grund: "die Vorlage probe-brief.docx fehlt") }
            for (art, warten) in [("sofort", 0.0), ("spaeter", 20.0)] {
                let datei: String = "probe-frisch-\(art).docx"
                let abl = { () -> [String: Any] in
                    let a: [String: Any] = self.oe()["abl"] as? [String: Any] ?? [:]
                    return a["n"] as? String == datei ? a : [:]
                }
                let alter = { () -> Double in (abl()["s"] as? NSNumber)?.doubleValue ?? -1 }
                CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName("rundgang.ablegen.\(art)" as CFString), nil, nil, true)
                var stand: String = ""
                _ = self.warteBis(60) { stand = abl()["st"] as? String ?? ""; return stand == "fertig" || stand.hasPrefix("fehler") }
                guard stand == "fertig" else {
                    test.append("\(datei) liess sich nicht ablegen (\(stand.isEmpty ? "keine Antwort" : stand))")
                    self.bild("o5-\(art)-nicht-abgelegt")
                    continue
                }
                let wie: String = abl()["ak"] as? String ?? "?"
                // Zeile suchen und rollen dauert rund 2 s
                if warten > 0 { _ = self.warteBis(warten) { alter() >= warten - 2 } }
                let m = self.oeMiss("o5", datei, art, 1, &fehler, &test, grenze: 60)
                let nach: Int = self.oeZahl(self.oe(), "na")
                let zeit: String = m.ms.map { "\($0) ms" } ?? (m.gilt ? "nie" : "nicht gemessen")
                teile.append("Word frisch abgelegt (\(wie)), geöffnet \(nach < 0 ? "?" : String(format: "%.1f", Double(nach) / 1000)) s nach dem Ablegen: \(zeit)")
            }
            try self.oeUrteil(fehler, test, teile)
        }
    }
}

// MARK: Schärfe eines PDF nach dem Vergrössern (31.12.2026, Weg o4)

/// Zwei erfundene PDF in «Mein Ordner», nur öffnen und schliessen. Beide Zeiten kommen aus der Seite (kSchaerfe in RundgangSonde.m); in den
/// ersten 3 s nach der Geste fragt der Test die App nichts. Knöpfe zum Zoomen gibt es am Handy nicht (PdfSeiten.tsx), an ihrer Stelle zählt
/// das zweimalige Tippen. Je Messung eine Zeile: DATEI o4 <datei> <finger|doppeltipp|finger-300|finger-mitte> <nr> <ms|unscharf> …
extension RundgangUITests {
    private func sa() -> [String: Any] { sonde()["sa"] as? [String: Any] ?? [:] }
    private func saAkt(_ w: [String: Any]) -> [String: Any] { w["a"] as? [String: Any] ?? [:] }

    private func saDoppeltipp() {
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 201, dy: 430)).doubleTap()
    }

    /// Zwei Finger bis etwa `ziel` Prozent. `gewinn` gleicht aus, dass XCUITest den Abstand der Finger nicht genau trifft
    private func saFinger(_ ziel: Double, _ gewinn: Double) {
        let jetzt: Double = Double(max(oeZahl(sa(), "z"), 50))
        let faktor: Double = max(1.15, 1 + (ziel / jetzt - 1) * gewinn)
        web.pinch(withScale: CGFloat(faktor), velocity: 2.5)
    }

    private func saScharf(_ frist: TimeInterval) -> Bool { warteBis(frist) { self.oeZahl(self.sa(), "f") == 1 } }

    /// Zurück auf die Ansicht vom Öffnen: zweimal tippen; gelingt es nicht, mit zwei Fingern
    private func saZurueck(_ start: Int) -> Bool {
        for nr in 0..<3 {
            let z: Int = oeZahl(sa(), "z")
            if abs(z - start) <= 3 { break }
            if nr < 2, Double(z) > Double(start) * 1.1 { saDoppeltipp() } else if z > start { web.pinch(withScale: CGFloat(Double(start) / Double(z)), velocity: -2.5) } else { saFinger(Double(start), 1) }
            warte(1.5)
        }
        return saScharf(25) && abs(oeZahl(sa(), "z") - start) <= 8
    }

    /// Eine Vergrösserung messen. `foto`: ein Bild gleich danach und eines am Schluss, der Wert zählt dann nicht
    private func saMiss(_ datei: String, _ art: String, _ nr: Int, foto: String? = nil, _ fehler: inout [String], _ geste: () -> Void) -> (ms: Int, zoom: Int)? {
        let kopf: String = "DATEI o4 \(datei) \(art) \(nr)", wo: String = "\(datei) \(art) \(nr)"
        guard saScharf(25) else {
            ausgeben("\(kopf) unscharf grund=schon-vorher")
            fehler.append("\(wo): schon vor dem Vergrössern nicht scharf")
            bild("o4-\(oeKurz(datei))-\(art)-\(nr)-vorher-unscharf")
            return nil
        }
        warte(0.8)
        let vorher: Int = oeZahl(sa(), "n")
        geste()
        var fotoZeit: Double = 0
        if let foto { fotoZeit = Date().timeIntervalSince1970 * 1000; bild("\(foto)-gleich") }
        warte(3)
        var w: [String: Any] = sa()
        guard oeZahl(w, "n") > vorher else {
            ausgeben("\(kopf) unscharf grund=geste-kam-nicht-an fehler=test")
            fehler.append("\(wo): die Geste änderte die Grösse nicht (Fehler des Tests)")
            return nil
        }
        _ = warteBis(17) { w = self.sa(); return self.oeZahl(self.saAkt(w), "ms") >= 0 && self.oeZahl(self.saAkt(w), "al") >= 0 }
        let a: [String: Any] = saAkt(w)
        let ms: Int = oeZahl(a, "ms"), zoom: Int = oeZahl(a, "z"), gewechselt: Int = oeZahl(a, "gw"), inhalt: Int = oeZahl(a, "ef")
        let punkte: String = "\(oeZahl(a, "cb"))x\(oeZahl(a, "ch"))", platz: String = "\(oeZahl(a, "pb"))x\(oeZahl(a, "ph"))"
        let mp: Double = Double(oeZahl(a, "pb") * oeZahl(a, "ph") / 100_000) / 10
        var teile: [String] = ["zoom=\(zoom)%", "seite=\(oeZahl(a, "s"))", "punkte=\(punkte)", "platz=\(platz)", "megapixel=\(mp)", "alle-seiten=\(oeZahl(a, "al"))", "neue-zeichnung=\(gewechselt)"]
        if gewechselt >= 0, inhalt > gewechselt { teile.append("leer=\(inhalt - gewechselt)") } else { teile.append("leer=0") }
        teile.append("geste=\(oeZahl(a, "ge")) halt=\(oeZahl(a, "ha"))")
        if oeZahl(a, "g") == 1 { teile.append("gedeckelt=ja") }
        if fotoZeit > 0 { teile.append("bild-gleich=\(Int(fotoZeit) - oeZahl(w, "to") - oeZahl(a, "t"))") }
        ausgeben("\(kopf) \(ms >= 0 ? String(ms) : "unscharf") \(teile.joined(separator: " "))")
        if let foto { bild("\(foto)-danach") }
        guard ms >= 0 else {
            bild("o4-\(oeKurz(datei))-\(art)-\(nr)-bleibt-unscharf")
            fehler.append("\(wo): bleibt unscharf (\(punkte) Punkte auf \(platz))")
            return nil
        }
        return (ms, zoom)
    }

    private func saDatei(_ datei: String, _ fehler: inout [String], _ test: inout [String], _ teile: inout [String]) throws {
        let kurz: String = oeKurz(datei)
        var offen: Bool = false
        for versuch in 1...2 where !offen {
            let vermerk: String = oeZurueck(datei)
            let vorher: Int = oeZahl(oe(), "n")
            let grund: String? = oeTippe(datei)
            if grund == nil { offen = warteBis(8) { self.oeZahl(self.oe(), "n") > vorher } }
            if offen {
                if !vermerk.isEmpty || versuch == 2 { teile.append("\(datei): geöffnet im \(versuch). Versuch\(vermerk)") }
            } else {
                ausgeben("DATEI o4 \(datei) oeffnen \(versuch) leer grund=\(grund ?? "tipp-kam-nicht-an") fehler=test pfad=\(pfad())\(vermerk)")
                bild("o4-\(kurz)-ohne-zeile")
            }
        }
        guard offen else { test.append("\(datei) liess sich nicht antippen"); return }
        warte(2)
        defer { oeSchliessen() }
        guard warteBis(40, { self.oeZahl(self.sa(), "sz") > 0 }), saScharf(25) else {
            bild("o4-\(kurz)-offen")
            fehler.append("\(datei): Seite 1 wird nach dem Öffnen nicht scharf")
            return
        }
        // Die Ansicht wächst nach dem Öffnen vielleicht noch auf den Druck: erst danach gilt die Grösse
        warte(3)
        _ = saScharf(20)
        bild("o4-\(kurz)-offen")
        let start: Int = oeZahl(sa(), "z")
        teile.append("\(datei): \(oeZahl(sa(), "sz")) Seiten, offen bei \(start) %\(oeZahl(sa(), "kn") > 0 ? "" : ", keine Knöpfe zum Zoomen")")
        var gewinn: Double = 1
        let lerne = { (soll: Double, ist: Int) in
            let hin: Double = Double(ist) / Double(start) - 1
            if hin > 0.05 { gewinn = min(4, max(0.25, gewinn * (soll / Double(start) - 1) / hin)) }
        }
        for art in ["finger", "doppeltipp"] {
            var werte: [Int] = [], stufen: [Int] = []
            // Der sechste Durchgang ist für die Bilder: die Aufnahme hält die Seite auf, sein Wert zählt nicht
            for nr in 1...6 {
                let foto: String? = nr == 6 && art == "finger" ? "o4-\(kurz)" : nil
                if nr == 6, foto == nil { break }
                let m = saMiss(datei, foto == nil ? art : "\(art)-bild", foto == nil ? nr : 1, foto: foto, &fehler) {
                    if art == "finger" { self.saFinger(200, gewinn) } else { self.saDoppeltipp() }
                }
                if let m {
                    if art == "finger" { lerne(200, m.zoom) }
                    if foto == nil { werte.append(m.ms); stufen.append(m.zoom) }
                }
                if !saZurueck(start) { fehler.append("\(datei) \(art) \(nr): zurück auf \(start) % gelang nicht (\(oeZahl(sa(), "z")) %)") }
            }
            saSumme("\(datei) \(art)", werte, stufen, 5, &teile)
        }
        // Über 12 Megapixel (ab rund 252 %) wird die Seite direkt neu gezeichnet; ab rund 297 % deckelt die App bei 16,7 Megapixel
        for nr in 1...3 {
            let m = saMiss(datei, "finger-300", nr, &fehler) { self.saFinger(285, gewinn) }
            let zoom: Int = m?.zoom ?? oeZahl(saAkt(sa()), "z")
            if let m { saSumme("\(datei) finger-300 (\(m.zoom) %)", [m.ms], [m.zoom], 1, &teile) }
            bild("o4-\(kurz)-300")
            lerne(285, zoom)
            _ = saZurueck(start)
            if zoom >= 256 { break }
            if nr == 3 { fehler.append("\(datei): 256 % und mehr nicht erreicht, der direkte Weg ist nicht gemessen") }
        }
        guard datei == "probe-sechzig-seiten.pdf" else { return }
        for _ in 0..<45 {
            let s: Int = oeZahl(sa(), "s")
            if (28...33).contains(s) { break }
            let weit: Bool = abs(30 - s) > 6
            if s < 28 { roSchwung(660, 230, tempo: weit ? 3500 : 900) } else { roSchwung(230, 660, tempo: weit ? 3500 : 900) }
            warte(weit ? 1.4 : 1)
        }
        let mitte: Int = oeZahl(sa(), "s")
        if !(28...33).contains(mitte) { fehler.append("\(datei): beim Rollen Seite 30 nicht erreicht (Seite \(mitte))") }
        if let m = saMiss(datei, "finger-mitte", 1, &fehler, { self.saFinger(200, gewinn) }) { saSumme("\(datei) Seite \(mitte)", [m.ms], [m.zoom], 1, &teile) }
        bild("o4-\(kurz)-mitte")
    }

    private func saSumme(_ wo: String, _ werte: [Int], _ stufen: [Int], _ von: Int, _ teile: inout [String]) {
        guard !werte.isEmpty else { teile.append("\(wo): nie scharf (0 von \(von))"); return }
        let s: [Int] = werte.sorted(), median: Int = s[s.count / 2], schlecht: Int = s[s.count - 1]
        teile.append("\(wo): Median \(median) ms, schlechtester \(schlecht) ms, \(s.count) von \(von), bei \(stufen.min() ?? 0) bis \(stufen.max() ?? 0) %\(schlecht > 1000 ? ", über 1 s: kann besser" : "")")
        ausgeben("DATEI o4 summe [\(wo)] median=\(median) schlechtester=\(schlecht) anzahl=\(s.count)")
    }

    private func saSchaerfe() throws {
        try mitArgumenten(["-RundgangSchaerfe"]) {
            var fehler: [String] = [], test: [String] = [], teile: [String] = []
            try self.neuStarten("/dateien")
            for datei in ["probe-drei-seiten.pdf", "probe-sechzig-seiten.pdf"] { try self.saDatei(datei, &fehler, &test, &teile) }
            try self.oeUrteil(fehler, test, teile)
        }
    }
}

// MARK: Clips der Figuren (31.12.2026, Weg c1)

extension RundgangUITests {
    private func cl() -> [String: Any] { sonde()["cl"] as? [String: Any] ?? [:] }
    private func clStand() -> String { cl()["st"] as? String ?? "" }

    /// Je Clip zweimal Standbild, Clip, Standbild: zuerst nur für den Film, dann misst die Seite jedes Bild der Figur selbst
    private func clFiguren(_ teil: String) throws {
        let name: String = "c1-\(teil)"
        var fehler: [String] = [], teile: [String] = ["Zustand der Figur im Test gestellt, kein Modell"]
        try mitArgumenten(["-RundgangClips:\(teil)"]) {
            try self.neuStarten("/chat")
            guard self.warteBis(100, { ["bereit", "laeuft", "fehlt"].contains(self.clStand()) }), self.clStand() != "fehlt" else {
                throw Abbruch(grund: "die Figur der App ist in ihren Bausteinen nicht zu finden (\(self.cl()["w"] as? String ?? "")), nichts geprüft")
            }
            // Die Seite wartet nach «bereit» 30 s auf den Film
            let leicht: Bool = teil.hasSuffix("-leicht")
            let film: Bool = leicht ? false : self.rrFilmAn(name)
            defer { self.rrFilmAus(name) }
            if leicht { teile.append("ohne Film, übrige Seite ausgeblendet") } else if !film { teile.append("Film lief nicht an") } else if self.clStand() != "bereit" { teile.append("der Film begann erst nach dem ersten Clip") }
            let dauer: Double = (self.cl()["sek"] as? NSNumber)?.doubleValue ?? 180
            self.bild(name)
            // Jede Nachfrage hält die Seite kurz auf: erst gegen Ende und selten
            self.warte(dauer * 0.8)
            let ende = Date().addingTimeInterval(300)
            while self.clStand() != "fertig", Date() < ende { self.warte(12) }
            guard self.clStand() == "fertig" else { throw Abbruch(grund: "die Clips laufen nach \(Int(dauer * 0.8) + 300) s noch, Stand \(self.cl()["i"] ?? "?")") }
            var werte: [Int: [String: Any]] = [:]
            let anzahl: Int = (self.cl()["k"] as? NSNumber)?.intValue ?? 0
            _ = self.warteBis(Double(anzahl) * 6) {
                let c: [String: Any] = self.cl()
                if let nr = (c["nr"] as? NSNumber)?.intValue, let d = c["d"] as? [String: Any] { werte[nr] = d }
                return werte.count >= anzahl
            }
            if werte.count < anzahl { fehler.append("nur \(werte.count) von \(anzahl) Ergebnissen gelesen") }
            let reihe: [[String: Any]] = werte.keys.sorted().compactMap { werte[$0] }
            if let daten = try? JSONSerialization.data(withJSONObject: reihe) {
                let datei: String = "\(name)-werte\(self.kennung.isEmpty ? "" : "-ios-\(self.kennung)")-\(self.thema).json"
                try? daten.write(to: self.ausgabe.appendingPathComponent(datei))
            }
            for d in reihe { self.clClip(d, &fehler, &teile) }
        }
        try ruUrteil(fehler, teile)
    }

    private func clClip(_ d: [String: Any], _ fehler: inout [String], _ teile: inout [String]) {
        let zahl = { (k: String) -> Int in (d[k] as? NSNumber)?.intValue ?? 0 }
        let zustand: [String: String] = ["fehler": "Fehler", "hoert": "Hört zu", "denkt": "Denkt", "arbeitet": "Arbeitet"]
        let wer: String = "\(d["n"] as? String ?? "?") «\(zustand[d["z"] as? String ?? ""] ?? "?")»"
        let gemessen: Bool = zahl("m") == 1
        if let grund = d["x"] as? String { if gemessen { fehler.append("\(wer): \(grund)") }; return }
        if zahl("fd") == 1 { if gemessen { fehler.append("\(wer): die Datei fehlt auf diesem Bau") }; return }
        let versuche: [[String: Any]] = d["s"] as? [[String: Any]] ?? []
        // Wie weit die App kam: der letzte Versuch, dazu die anderen Figuren der Seite beim ersten
        let weit: String = versuche.last.map { l in
            let p: [String] = l["p"] as? [String] ?? [], a: [String] = versuche.first?["an"] as? [String] ?? []
            return "Ablauf \(p.isEmpty ? "nichts geholt, nichts gestartet" : p.joined(separator: ", ")); andere Figuren \(a.isEmpty ? "keine" : a.joined(separator: ", "))"
        } ?? ""
        if zahl("da") == 0 { fehler.append("\(wer): spielt nach \(versuche.count) Versuchen nicht an, das Standbild bleibt (ein Bild alle \(zahl("bt")) ms); \(weit)"); return }
        if zahl("v") == 3 { fehler.append("\(wer): spielt erst an, wenn die Figur neu eingehängt ist; \(weit)") }
        if zahl("v") == 2 { teile.append("\(wer): spielt erst, wenn die übrige Seite ausgeblendet ist, dort hielt eine andere Figur den einzigen Platz; \(weit)") }
        if zahl("v") == 1 { teile.append("\(wer): erst mit gleichmässig gestellten Bildzeiten, die App hielt das Gerät für gedrosselt") }
        if zahl("en") == 0 { fehler.append("\(wer): endet nicht") }
        guard gemessen else { return }
        let ende: Int = zahl("zz")
        let ort = { (t: Int) -> String in "\(t) ms\(abs(t - ende) < 500 ? " (Ende)" : t < 500 ? " (Anfang)" : "")" }
        for f in (d["f"] as? [[NSNumber]] ?? []).map({ $0.map { $0.doubleValue } }) where f.count == 3 {
            fehler.append("\(wer) SPRINGT bei \(ort(Int(f[0]))): \(f[1] / 100) statt höchstens \(f[2] / 100)")
        }
        for f in (d["fl"] as? [[NSNumber]] ?? []).map({ $0.map { $0.intValue } }) where f.count == 3 {
            fehler.append("\(wer) FLACKERT bei \(ort(f[0])): Deckung \(f[1]) statt \(f[2])")
        }
        teile.append("\(wer): \(zahl("bi")) Bilder, Clip \(ende) ms, grösste Abweichung \(Double(zahl("mx")) / 100), Pausen der Seite \(zahl("lu"))\(zahl("l") > 0 ? ", davon \(zahl("l")) nicht beurteilbar" : "")")
    }
}

// MARK: Langer Druck auf eine Antwort (31.12.2026, Wege a1 und a2)

/// Der Verlauf ist erfunden (kWhats): drei lange Antworten. Nichts wird gesendet; das Feld ist am Ende wieder leer.
extension RundgangUITests {
    private func ld() -> [String: Any] { sonde()["dr"] as? [String: Any] ?? [:] }
    private func ldZahl(_ d: [String: Any], _ k: String) -> Int { (d[k] as? NSNumber)?.intValue ?? 0 }
    private func ldZahlen(_ w: Any?) -> [Int] { (w as? [NSNumber])?.map { $0.intValue } ?? [] }

    /// Der Stand nach der letzten Berührung: die Sonde schweigt, solange ein Finger liegt und 1,5 s danach
    private func ldRuhe(ab nr: Int) -> [String: Any] {
        var d: [String: Any] = [:]
        _ = warteBis(12) { d = self.ld(); return !d.isEmpty && self.ldZahl(d, "ruhe") == 0 && self.ldZahl(d, "nr") > nr }
        return d
    }

    private func ldPunkt(_ w: Any?) -> (x: CGFloat, y: CGFloat, wort: String)? {
        guard let a = w as? [Any], a.count == 3, let x = a[0] as? NSNumber, let y = a[1] as? NSNumber else { return nil }
        return (CGFloat(x.doubleValue), CGFloat(y.doubleValue), a[2] as? String ?? "")
    }

    /// Ein freies Wort der letzten oder einer älteren Antwort, wenn eines im Bild steht
    private func ldAntwort(letzte: Bool) -> (x: CGFloat, y: CGFloat, wort: String)? {
        for a in ld()["an"] as? [[String: Any]] ?? [] where (ldZahl(a, "l") == 1) == letzte {
            if let p = ldPunkt(a["p"]) { return p }
        }
        return nil
    }

    /// Eigene Leiste von iOS: ihre Einträge gibt es im Menü der App nicht
    private func ldSystemleiste() -> Bool {
        if app.menuItems.count > 0 { return true }
        let p = NSPredicate(format: "label IN %@", ["Nachschlagen", "Look Up", "Übersetzen", "Translate"])
        return app.descendants(matching: .any).matching(p).firstMatch.exists
    }

    /// Eintrag der Leiste von iOS nahe an einer Stelle
    private func ldEintrag(_ namen: [String], von: CGFloat, bis: CGFloat) -> XCUIElement? {
        for n in namen where app.menuItems[n].firstMatch.exists { return app.menuItems[n].firstMatch }
        let alle = app.descendants(matching: .any).matching(NSPredicate(format: "label IN %@", namen)).allElementsBoundByIndex
        return alle.first { $0.exists && $0.frame.height > 0 && $0.frame.height < 80 && $0.frame.midY > von && $0.frame.midY < bis }
    }

    private func ldTaste(_ name: String) -> [Int]? {
        for e in ld()["ei"] as? [[Any]] ?? [] where e.count == 5 && (e[0] as? String) == name { return e.dropFirst().compactMap { ($0 as? NSNumber)?.intValue } }
        return nil
    }

    private func ldTippe(_ name: String) throws {
        guard warteBis(6, { self.ldTaste(name) != nil }), let l = ldTaste(name), l.count == 4 else { throw Abbruch(grund: "«\(name)» fehlt im Blatt") }
        kmTippe(l)
    }

    /// Rollen mit dem Finger auf einer Blase: nichts darf aufgehen
    private func ldRolle(_ y1: CGFloat, _ y2: CGFloat, tempo: CGFloat, liegen: TimeInterval, _ wie: String, _ fehler: inout [String]) -> Int {
        let nr: Int = ldZahl(ld(), "nr")
        let start = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 180, dy: y1))
        start.press(forDuration: liegen, thenDragTo: start.withOffset(CGVector(dx: 0, dy: y2 - y1)), withVelocity: XCUIGestureVelocity(rawValue: tempo), thenHoldForDuration: 0)
        let d: [String: Any] = ldRuhe(ab: nr), g: [String: Any] = d["g"] as? [String: Any] ?? [:]
        if ldZahl(g, "auf") > 0 || d["ti"] != nil { fehler.append("\(wie): beim Rollen geht das Menü auf") }
        if ldZahl(g, "sel") > 0 { fehler.append("\(wie): beim Rollen markiert iOS «\(g["st"] as? String ?? "")»") }
        let haptik: Int = (g["hap"] as? [Any] ?? []).count
        if haptik > 0 { fehler.append("\(wie): beim Rollen \(haptik) Aufrufe der Haptik") }
        return ldZahl(g, "s")
    }

    /// Lange auf ein Wort der Antwort drücken und prüfen, was geschah
    private func ldDruecke(_ wo: String, _ p: (x: CGFloat, y: CGFloat, wort: String), _ bildName: String, _ fehler: inout [String], _ teile: inout [String]) {
        let nr: Int = ldZahl(ld(), "nr")
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: p.x, dy: p.y)).press(forDuration: 1.0)
        let d: [String: Any] = ldRuhe(ab: nr), g: [String: Any] = d["g"] as? [String: Any] ?? [:]
        let leiste: Bool = ldSystemleiste()
        bild(bildName)
        let auf: Int = ldZahl(g, "auf"), titel: String = d["ti"] as? String ?? ""
        if auf == 0 || titel != "Mehr" { fehler.append("\(wo): der lange Druck auf «\(p.wort)» öffnet das Menü «Mehr» nicht\(titel.isEmpty ? "" : " (offen ist «\(titel)»)")") }
        if ldZahl(g, "sel") > 0 { fehler.append("\(wo): iOS markiert «\(g["st"] as? String ?? "")»") }
        if leiste { fehler.append("\(wo): iOS zeigt seine eigene Leiste") }
        if auf > 0 { for n in ["Kopieren", "Text auswählen"] where ldTaste(n) == nil { fehler.append("\(wo): im Menü fehlt «\(n)»") } }
        let rufe: [String] = (g["hap"] as? [[Any]] ?? []).compactMap { $0.count == 2 ? "\($0[1]) nach \($0[0]) ms" : nil }
        if d["hs"] as? String == "false" {
            teile.append("\(wo): Haptik ist auf dem Testkonto aus, Aufruf nicht prüfbar")
        } else if ldZahl(d, "hh") == 0 {
            teile.append("\(wo): die Hülle nennt keine Haptik, Aufruf nicht prüfbar")
        } else if rufe.count != 1 || !rufe[0].hasPrefix("impact MEDIUM") {
            fehler.append("\(wo): \(rufe.count) Aufrufe der Haptik statt genau eines festen (\(rufe.joined(separator: ", ")))")
        }
        teile.append("\(wo), «\(p.wort)»: Menü nach \(auf) ms, Finger weg nach \(ldZahl(g, "ende")) ms, Haptik \(rufe.joined(separator: ", ")), markiert \(ldZahl(g, "sel")) Zeichen, Leiste von iOS \(leiste ? "ja" : "nein"), \(ldZahl(g, "n")) Bilder, grösste Lücke \(ldZahl(g, "lu")) ms")
    }

    private func ldSchliesse() {
        for n in ["Schliessen", "Fertig"] { if let l = ldTaste(n), l.count == 4 { kmTippe(l); break } }
        if !warteBis(5, { self.ld()["ti"] == nil && self.ldZahl(self.ld(), "ruhe") == 0 }) { kmPunkt(200, 70); _ = warteBis(5) { self.ld()["ti"] == nil } }
        warte(0.8)
    }

    /// a1: Druck auf die letzte und auf eine ältere Antwort; dazwischen und davor mit dem Finger auf den Blasen gerollt
    private func ldMenue() throws {
        var fehler: [String] = [], teile: [String] = ["Verlauf erfunden; spüren lässt der Simulator die Haptik nicht, gezählt ist der Aufruf"]
        try mitArgumenten(["-RundgangWhats", "-RundgangDruck"]) {
            try self.whOeffnen()
            guard self.warteBis(20, { self.ldAntwort(letzte: true) != nil }) else { throw Abbruch(grund: "kein freies Wort der letzten Antwort im Bild") }
            if !self.rrFilmAn("a1-menue") { teile.append("Film lief nicht an") }
            defer { self.rrFilmAus("a1-menue") }
            self.bild("a1-vorher")
            let langsam: Int = self.ldRolle(380, 560, tempo: 260, liegen: 0.05, "langsam", &fehler)
            // Der Finger ruht kurz, dann rollt er: noch kein langer Druck (450 ms)
            let zoegernd: Int = self.ldRolle(560, 400, tempo: 420, liegen: 0.2, "nach kurzem Ruhen", &fehler)
            teile.append("gerollt: langsam \(langsam) px, nach kurzem Ruhen \(zoegernd) px")
            if langsam < 40 || zoegernd < 40 { fehler.append("beim Rollen bewegt sich der Verlauf kaum") }
            if let p = self.ldAntwort(letzte: true) { self.ldDruecke("letzte Antwort", p, "a1-letzte-menue", &fehler, &teile) } else { fehler.append("letzte Antwort nach dem Rollen nicht im Bild") }
            self.ldSchliesse()
            var zuege: Int = 0
            while self.ldAntwort(letzte: false) == nil, zuege < 16 {
                _ = self.ldRolle(260, 640, tempo: 1500, liegen: 0.05, "Zug \(zuege + 1)", &fehler)
                zuege += 1
            }
            teile.append("\(zuege) schnelle Züge bis zur älteren Antwort, nichts ging auf")
            if let p = self.ldAntwort(letzte: false) { self.ldDruecke("ältere Antwort", p, "a1-aeltere-menue", &fehler, &teile) } else { fehler.append("ältere Antwort nicht erreicht") }
            self.ldSchliesse()
            self.warte(1)
        }
        try ruUrteil(fehler, teile)
    }

    private func ldZug(von: (CGFloat, CGFloat), nach: (CGFloat, CGFloat)) {
        let null = app.coordinate(withNormalizedOffset: .zero)
        null.withOffset(CGVector(dx: von.0, dy: von.1)).press(forDuration: 0.12, thenDragTo: null.withOffset(CGVector(dx: nach.0, dy: nach.1)), withVelocity: XCUIGestureVelocity(rawValue: 110), thenHoldForDuration: 0.5)
        warte(1.4)
    }
    private func ldWahl() -> (n: Int, a: [Int], e: [Int]) {
        let s: [String: Any] = ld()["si"] as? [String: Any] ?? [:]
        return (ldZahl(s, "n"), ldZahlen(s["a"]), ldZahlen(s["e"]))
    }

    /// a2: «Text auswählen», Wort drücken, beide Griffe ziehen, kopieren, ins leere Feld einsetzen, wieder leeren
    private func ldText() throws {
        var fehler: [String] = [], teile: [String] = ["Verlauf erfunden, nichts gesendet"]
        try mitArgumenten(["-RundgangWhats", "-RundgangDruck"]) {
            try self.whOeffnen()
            guard self.warteBis(20, { self.ldAntwort(letzte: true) != nil }), let p = self.ldAntwort(letzte: true) else { throw Abbruch(grund: "kein freies Wort der letzten Antwort im Bild") }
            guard (self.ld()["fv"] as? String ?? "").isEmpty else { throw Abbruch(grund: "im Eingabefeld steht schon ein Entwurf, nichts angefasst") }
            if !self.rrFilmAn("a2-text") { teile.append("Film lief nicht an") }
            defer { self.rrFilmAus("a2-text") }
            let nr: Int = self.ldZahl(self.ld(), "nr")
            self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: p.x, dy: p.y)).press(forDuration: 1.0)
            _ = self.ldRuhe(ab: nr)
            try self.ldTippe("Text auswählen")
            guard self.warteBis(8, { self.ld()["ti"] as? String == "Text auswählen" && self.ldPunkt(self.ld()["wo"]) != nil }) else { throw Abbruch(grund: "die Seite «Text auswählen» erscheint nicht") }
            self.warte(1.5)
            self.bild("a2-seite")
            guard let w = self.ldPunkt(self.ld()["wo"]) else { throw Abbruch(grund: "kein freies Wort auf «Text auswählen»") }
            self.app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: w.x, dy: w.y)).press(forDuration: 1.0)
            _ = self.warteBis(6) { self.ldWahl().n > 0 }
            self.warte(1)
            self.bild("a2-wort")
            let eins = self.ldWahl()
            guard eins.n > 0, eins.e.count == 2 else { throw Abbruch(grund: "der lange Druck auf «\(w.wort)» markiert nichts") }
            teile.append("«\(w.wort)» gedrückt, markiert \(eins.n) Zeichen")
            // Der Knopf des hinteren Griffs hängt unter der Markierung, der des vorderen steht darüber
            var zwei = eins
            for tiefer in [6, 2, 10] where zwei.n <= eins.n {
                let x = CGFloat(zwei.e[0]), y = CGFloat(zwei.e[1] + tiefer)
                self.ldZug(von: (x + 1, y), nach: (min(x + 110, 350), y + 78))
                let neu = self.ldWahl()
                if neu.n > 0, neu.a.count == 2, neu.e.count == 2 { zwei = neu }
            }
            if zwei.n <= eins.n { fehler.append("der hintere Griff verlängert die Markierung nicht (\(eins.n), dann \(zwei.n) Zeichen)") }
            self.bild("a2-griff-hinten")
            var drei = zwei
            for hoeher in [6, 2, 10] where drei.n <= zwei.n && drei.a.count == 2 {
                let x = CGFloat(drei.a[0]), y = CGFloat(drei.a[1] - hoeher)
                self.ldZug(von: (x - 1, y), nach: (max(x - 70, 45), max(y - 48, 170)))
                let neu = self.ldWahl()
                if neu.n > 0, neu.a.count == 2, neu.e.count == 2 { drei = neu }
            }
            if drei.n <= zwei.n { fehler.append("der vordere Griff verlängert die Markierung nicht (\(zwei.n), dann \(drei.n) Zeichen)") }
            self.bild("a2-griff-vorne")
            teile.append("hinterer Griff \(zwei.n), vorderer Griff \(drei.n) Zeichen")
            let te: [String: Any] = self.ld()["te"] as? [String: Any] ?? [:]
            let wandert: Int = max(self.ldZahl(te, "x") - self.ldZahl(te, "a"), self.ldZahl(te, "a") - self.ldZahl(te, "i"))
            if te["a"] == nil { fehler.append("die Lage des Blatts ist nicht gemessen") }
            if wandert > 2 { fehler.append("das Blatt wandert beim Ziehen um \(wandert) pt") }
            if self.ldZahl(te, "da") != 1 || self.ldZahl(te, "zu") > 0 { fehler.append("das Blatt geht beim Ziehen zu") }
            teile.append("Blatt beim Ziehen \(wandert) pt bewegt")
            // Die Leiste von iOS steht nach dem Ziehen wieder da; sonst holt sie ein Tipp auf die Markierung
            let suche = { () -> XCUIElement? in
                let l = self.ldWahl()
                guard l.a.count == 2, l.e.count == 2 else { return nil }
                return self.ldEintrag(["Kopieren", "Copy"], von: CGFloat(l.a[1]) - 120, bis: CGFloat(l.e[1]) + 120)
            }
            var kopieren: XCUIElement? = suche()
            if kopieren == nil, drei.a.count == 2 { self.kmPunkt(CGFloat(drei.a[0]) + 24, CGFloat(drei.a[1]) + 10); self.warte(1.2); kopieren = suche() }
            guard let knopf = kopieren else { self.bild("a2-ohne-leiste"); fehler.append("«Kopieren» von iOS ist nicht da"); return }
            knopf.tap()
            self.warte(1)
            let kopiert: String = self.ld()["kop"] as? String ?? ""
            if kopiert.isEmpty { fehler.append("«Kopieren» kopiert nichts") }
            self.ldSchliesse()
            try self.ldEinsetzen(kopiert, &fehler, &teile)
        }
        try ruUrteil(fehler, teile)
    }

    private func ldEinsetzen(_ kopiert: String, _ fehler: inout [String], _ teile: inout [String]) throws {
        let inhalt = { () -> String in self.ld()["fv"] as? String ?? "" }
        let stelle = { () -> CGPoint? in
            let l: [Int] = self.ldZahlen(self.ld()["fe"])
            return l.count == 2 ? CGPoint(x: l[0], y: l[1]) : nil
        }
        guard warteBis(8, { stelle() != nil }), let f = stelle() else { throw Abbruch(grund: "das Eingabefeld fehlt") }
        kmPunkt(f.x, f.y)
        guard app.keyboards.firstMatch.waitForExistence(timeout: 8) else { throw Abbruch(grund: "im Eingabefeld kommt keine Tastatur") }
        warte(1.2)
        var einsetzen: XCUIElement?
        for lang in [true, false, true] where einsetzen == nil {
            guard let o = stelle() else { continue }
            let punkt = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: o.x, dy: o.y))
            if lang { punkt.press(forDuration: 1.0) } else { punkt.tap() }
            warte(1.8)
            einsetzen = ldEintrag(["Einsetzen", "Einfügen", "Paste"], von: o.y - 130, bis: o.y + 90)
        }
        guard let knopf = einsetzen else { bild("a2-ohne-einsetzen"); fehler.append("«Einsetzen» von iOS kommt im leeren Feld nicht"); return }
        knopf.tap()
        _ = warteBis(6) { !inhalt().isEmpty }
        warte(1.2)
        let steht: String = inhalt()
        bild("a2-eingesetzt")
        let glatt = { (s: String) -> String in s.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ") }
        if steht.isEmpty { fehler.append("nach «Einsetzen» bleibt das Feld leer") }
        else if !kopiert.isEmpty, glatt(steht) != glatt(kopiert) { fehler.append("im Feld steht nicht der markierte Text (\(kopiert.count) Zeichen markiert, \(steht.count) im Feld)") }
        teile.append("eingesetzt \(steht.count) Zeichen: «\(glatt(steht).prefix(60))»")
        // Kein Entwurf bleibt zurück
        for _ in 0..<3 where !inhalt().isEmpty {
            app.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: min(inhalt().count + 2, 600)))
            warte(1)
        }
        if !inhalt().isEmpty { fehler.append("das Feld liess sich nicht wieder leeren (\(inhalt().count) Zeichen)") }
    }
}

// MARK: - Was Mail, Kalender, Blättern und Übersicht noch fehlte (01.01.2027, Wege e, i, j, x)

extension RundgangUITests {
    private func al() -> [String: Any] { sonde()["alle"] as? [String: Any] ?? [:] }
    private func alZahl(_ k: String) -> Int { (al()[k] as? NSNumber)?.intValue ?? -1 }
    private func alText(_ k: String) -> String { al()[k] as? String ?? "" }
    private func alListe(_ wert: Any?) -> [Int] { (wert as? [NSNumber])?.map { $0.intValue } ?? [] }
    private func alRand() -> Int {
        let leiste: XCUIElement = app.tabBars.firstMatch, hoehe: CGFloat = app.windows.firstMatch.frame.height
        return Int(leiste.exists && leiste.frame.minY > hoehe * 0.6 ? leiste.frame.minY : hoehe - 34)
    }

    private func alStart(_ fall: String, _ ziel: String, _ dazu: [String] = [], _ block: () throws -> Void) throws {
        try mitArgumenten(["-RundgangAlle:\(fall)"] + dazu) {
            try self.neuStarten()
            try self.rrGehe(ziel)
            guard self.warteBis(30, { self.alText("f") == fall }) else { throw Abbruch(grund: "FEHLER DES WEGS: die Nachstellung «\(fall)» läuft nicht") }
            try block()
        }
    }

    /// Eine leere Seite mit Figur, Satz und Knopf. Liegt der Knopf unter der Leiste, wird gerollt: danach muss er frei stehen. Die Texte sind auf
    /// dem alten und dem neuen Stand (Zweig handy-leer-platz) gleich, nur der Platz ist ein anderer
    private func alLeer(_ name: String, _ titel: String, _ knopf: String, _ fehler: inout [String], _ hinweise: inout [String], _ teile: inout [String]) {
        guard warteBis(30, { self.alText("ti") == titel }) else {
            bild(name); bild("\(name)-gerollt")
            fehler.append("«\(titel)» erscheint nicht (da steht «\(alText("ti"))», Pfad \(pfad()))")
            return
        }
        warte(2.5)
        bild(name)
        let rand: Int = alRand()
        let unten = { () -> Int? in
            for k in self.al()["kn"] as? [[Any]] ?? [] where (k.first as? String ?? "").contains(knopf) {
                let l: [Int] = self.alListe(Array(k.dropFirst()))
                return l.count == 4 ? l[1] : nil
            }
            return nil
        }
        let figur: [Int] = alListe(al()["fi"])
        if figur.count == 4 {
            teile.append("Figur \(figur[0]) bis \(figur[1])")
            if figur[1] > rand { hinweise.append("\(name): die Figur steht \(figur[1] - rand) pt hinter der Leiste") }
        }
        guard let vorher = unten() else {
            bild("\(name)-gerollt")
            fehler.append("\(name): der Knopf «\(knopf)» fehlt")
            return
        }
        teile.append("«\(knopf)» endet bei \(vorher), Leiste ab \(rand)")
        for _ in 0..<2 where (unten() ?? 0) > rand - 8 { ruZug(x: 200, y: 560, dx: 0, dy: -300, tempo: 700, halten: 0.2) }
        bild("\(name)-gerollt")
        let nachher: Int = unten() ?? 9999
        if nachher > rand - 8 { fehler.append("\(name): «\(knopf)» bleibt unter der Leiste, auch nach dem Rollen (endet bei \(nachher), Leiste ab \(rand))") } else if vorher > rand - 8 {
            hinweise.append("\(name): «\(knopf)» steht erst nach dem Rollen frei (vorher bis \(vorher), Leiste ab \(rand))")
        }
    }

    private func alLeerWeg(_ fall: String, _ ziel: String, _ name: String, _ titel: String, _ knopf: String) throws {
        try alStart(fall, ziel) {
            var fehler: [String] = [], hinweise: [String] = [], teile: [String] = ["nachgestellt"]
            self.alLeer(name, titel, knopf, &fehler, &hinweise, &teile)
            try self.roUrteil(fehler, hinweise, teile)
        }
    }

    /// e1: Gesendet und Abgelegt über das Blatt «Postfächer», offen und gerollt
    private func alOrt(_ ort: String, _ kurz: String) throws {
        try alStart("orte", "/mail") {
            try self.pfAuf("Posteingang")
            guard let zeile = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", ort)) else { self.bild("e1-\(kurz)"); throw Abbruch(grund: "«\(ort)» fehlt im Blatt «Postfächer»") }
            zeile.tap()
            guard self.pfTitel(ort) != nil else { self.bild("e1-\(kurz)"); throw Abbruch(grund: "der Titel wechselt nicht auf «\(ort)»") }
            let anker: XCUIElement = self.rrText("label CONTAINS %@", "Offerte Messestand Bern (erfunden)")
            let da: Bool = anker.waitForExistence(timeout: 25)
            self.warte(1.5)
            self.bild("e1-\(kurz)")
            guard da else { throw Abbruch(grund: "die nachgestellten Mails fehlen unter «\(ort)»") }
            let rollt: Bool = self.rrRolle(320, anker: anker)
            self.bild("e1-\(kurz)-gerollt")
            if !rollt { throw Abbruch(grund: "die Liste «\(ort)» rollt nicht") }
            throw Bestanden(grund: "Liste mit 14 erfundenen Mails, rollt")
        }
    }

    /// e2: «Kanäle» mit drei erfundenen Konten, ein Gespräch öffnen und zurück
    private func alKanaele() throws {
        try alStart("kanaele", "/mail/kommunikation") {
            let erstes: XCUIElement = self.rrText("label CONTAINS %@", "Anna Beispiel")
            let da: Bool = erstes.waitForExistence(timeout: 30)
            self.warte(2)
            self.bild("e2-kanaele")
            guard da else { throw Abbruch(grund: "die nachgestellten Gespräche fehlen (Pfad \(self.pfad()), \(self.alZahl("an")) Anfragen)") }
            _ = self.rrRolle(260, anker: erstes)
            self.bild("e2-kanaele-gerollt")
            _ = self.rrRolle(-300, anker: erstes)
            guard let zeile = self.warteAufTreffer(8, self.label("label BEGINSWITH %@", "Anna Beispiel"), abY: 120) else { throw Abbruch(grund: "kein Gespräch ist tippbar") }
            zeile.tap()
            let offen: XCUIElement = self.rrText("label CONTAINS %@", "Deine Antwort")
            let auf: Bool = offen.waitForExistence(timeout: 12)
            self.warte(1.5)
            self.bild("e2-gespraech")
            guard auf else { throw Abbruch(grund: "das Gespräch öffnet nicht") }
            // Den Knopf zeichnet die Hülle, sein Name kommt aus der Seite
            guard let zurueck = self.nativesZurueck() ?? self.warteAufTreffer(5, self.label("label BEGINSWITH %@", "Zurück")) else { throw Abbruch(grund: "«Zurück» im Gespräch ist nicht tippbar") }
            zurueck.tap()
            guard self.warteBis(8, { !offen.exists }) else { throw Abbruch(grund: "«Zurück» schliesst das Gespräch nicht") }
            if self.pfad() != "/mail/kommunikation" { throw Abbruch(grund: "«Zurück» führt auf \(self.pfad()) statt auf die Liste") }
            throw Bestanden(grund: "drei erfundene Konten, Gespräch auf und zu, gesperrte Schreibaufrufe \(self.alZahl("ge"))")
        }
    }

    /// e3: leerer Posteingang. Die Seite kann hier ohne Knopf stehen, darum nur Bild, Satz und Lage der Figur
    private func alMailLeer() throws {
        try alStart("mail-leer", "/mail") {
            let da: Bool = self.rrText("label CONTAINS %@", "Alles erledigt").waitForExistence(timeout: 30)
            self.warte(2.5)
            self.bild("e3-mail-leer")
            guard da else { throw Abbruch(grund: "«Alles erledigt» erscheint nicht (da steht «\(self.alText("ti"))»)") }
            let figur: [Int] = self.alListe(self.al()["fi"]), rand: Int = self.alRand()
            if figur.count == 4, figur[1] > rand { throw Hinweis(grund: "die Figur steht \(figur[1] - rand) pt hinter der Leiste") }
            throw Bestanden(grund: "leerer Posteingang, Figur \(figur.count == 4 ? "\(figur[0]) bis \(figur[1])" : "nicht messbar"), Leiste ab \(rand)")
        }
    }

    /// i3: Ladefehler, dann «Erneut laden»: danach antwortet die Nachstellung wieder
    private func alKalenderFehler() throws {
        try alStart("kal-fehler", "/calendar") {
            var fehler: [String] = [], hinweise: [String] = [], teile: [String] = ["nachgestellt"]
            self.alLeer("i3-kalender-fehler", "Der Kalender lädt gerade nicht", "Erneut laden", &fehler, &hinweise, &teile)
            if let knopf = self.warteAufTreffer(5, self.label("label == %@", "Erneut laden")) {
                knopf.tap()
                let da: Bool = self.rrText("label CONTAINS %@", "Besprechung (erfunden)").waitForExistence(timeout: 20)
                self.warte(1)
                self.bild("i3-nach-erneut")
                if !da { fehler.append("«Erneut laden» bringt den Kalender nicht zurück") }
            } else { self.bild("i3-nach-erneut"); fehler.append("«Erneut laden» ist nicht tippbar") }
            try self.roUrteil(fehler, hinweise, teile)
        }
    }

    // MARK: Übersicht des Bots (Item 591)

    /// Chat öffnen, «Rundgang Fall …» senden, auf das Ende der festen Antwort warten; mit Film ab dem Senden
    private func alChat(_ fall: String, film: String? = nil, _ teile: inout [String]) throws {
        try neuStarten("/chat")
        warte(2)
        p73Wegraeumen()
        // Hell und Dunkel fahren zugleich mit demselben Konto: ein eigener Faden, sonst schreibt das andere Gerät hinein
        if (zahl("lz") ?? 0) == 0 {
            guard p93Knopf().waitForExistence(timeout: 20) else { throw Abbruch(grund: "Name des Bots im Kopf fehlt") }
            p93Knopf().tap()
            guard let neu = warteAufTreffer(8, label("label BEGINSWITH %@", Name.neuerChat)) else { throw Abbruch(grund: "«Neuer Chat» fehlt im Blatt des Bots") }
            warte(1)
            neu.tap()
            guard warteBis(12, { (self.zahl("lz") ?? 0) > 0 }) else { throw Abbruch(grund: "nach «Neuer Chat» steht kein leerer Chat") }
            warte(1.5)
        }
        let vorher: Int = zahl("an") ?? 0
        let eingabe = feld(Name.eingabe)
        try tippe(eingabe, "Eingabefeld im Chat", sekunden: 20)
        try warteAufTastatur("Eingabefeld im Chat")
        eingabe.typeText("Rundgang Fall \(fall)")
        if let film, !rrFilmAn(film) { teile.append("Film lief nicht an") }
        defer { if let film { rrFilmAus(film) } }
        try tippe(element(Name.senden, typ: .button, in: web), "Knopf Senden")
        // Solange die Antwort läuft, fragt der Test nichts: jede Abfrage hielte die Seite an
        warte(7)
        guard (zahl("an") ?? 0) > vorher else { throw Abbruch(grund: "FEHLER DES WEGS: die feste Antwort kam nicht") }
        _ = warteBis(15) { self.zahl("al") == 0 }
        if app.keyboards.firstMatch.exists { kmPunkt(4, 190); _ = warteBis(3) { !self.app.keyboards.firstMatch.exists } }
        warte(1.5)
    }

    private func alZeilen() -> [(titel: String, knopf: String, frei: Bool, hoehe: Int, lage: [Int])] {
        (al()["ze"] as? [[Any]] ?? []).compactMap { (z: [Any]) -> (titel: String, knopf: String, frei: Bool, hoehe: Int, lage: [Int])? in
            guard z.count == 8 else { return nil }
            return (z[0] as? String ?? "", z[1] as? String ?? "", (z[2] as? NSNumber)?.intValue == 1, (z[3] as? NSNumber)?.intValue ?? 0, alListe(Array(z.suffix(4))))
        }
    }

    private func alZeilenPruefen(_ erwartet: [(titel: String, knopf: String)], _ fehler: inout [String], _ teile: inout [String]) {
        let da = alZeilen()
        if da.count != erwartet.count { fehler.append("\(da.count) statt \(erwartet.count) Zeilen in der Antwort") }
        for e in erwartet {
            guard let z = da.first(where: { $0.titel.contains(e.titel) }), z.lage.count == 4 else { fehler.append("Zeile «\(e.titel)» fehlt"); continue }
            teile.append("«\(z.titel)» mit «\(z.knopf)», Knopf \(z.hoehe) hoch")
            if z.knopf != e.knopf || !z.frei { fehler.append("«\(e.titel)»: Knopf «\(z.knopf)» statt «\(e.knopf)»\(z.frei ? "" : ", nicht tippbar")") }
            if z.hoehe < 44 { fehler.append("«\(e.titel)»: der Knopf ist nur \(z.hoehe) hoch") }
            if z.lage[2] < 0 || z.lage[3] > Int(app.windows.firstMatch.frame.width) { fehler.append("«\(e.titel)» ragt aus dem Bild") }
        }
    }

    private func alZeileTippen(_ titel: String) throws {
        for _ in 0..<5 {
            guard let z = alZeilen().first(where: { $0.titel.contains(titel) }), z.lage.count == 4 else { break }
            if z.lage[0] > 130, z.lage[1] < 690 { kmTippe(z.lage); return }
            ruZug(x: 380, y: z.lage[0] <= 130 ? 300 : 560, dx: 0, dy: z.lage[0] <= 130 ? 200 : -200, tempo: 600, halten: 0.3)
        }
        throw Abbruch(grund: "Zeile «\(titel)» kommt nicht frei ins Bild")
    }

    /// j1: «Was steht an?» nachgestellt: je Zeile ein Knopf, Text und Karten zusammen, ein Tipp öffnet den richtigen Termin und die richtige Mail
    private func alUebersicht() throws {
        try mitArgumenten(["-RundgangAlle:uebersicht"]) {
            var fehler: [String] = [], hinweise: [String] = [], teile: [String] = ["Antwort nachgestellt"]
            try self.alChat("anstehen", film: "j1-uebersicht", &teile)
            self.bild("j1-uebersicht")
            self.alZeilenPruefen([("Besprechung Messestand Bern", "Termin öffnen"), ("Laura Brunner", "Mail öffnen"), ("Druckerei Aare", "Mail öffnen")], &fehler, &teile)
            let w: [String: Any] = self.al()["tx"] as? [String: Any] ?? [:]
            let text: Int = (w["tx"] as? NSNumber)?.intValue ?? -1, karten: Int = (w["ka"] as? NSNumber)?.intValue ?? -1, rutscht: Int = (w["ru"] as? NSNumber)?.intValue ?? -1
            teile.append("Text nach \(text) ms, erste Zeile nach \(karten) ms, danach verschoben um \(rutscht) px")
            if text < 0 || karten < 0 { hinweise.append("Zeiten nicht gemessen") } else {
                if karten - text > 400 { fehler.append("die Karten kommen \(karten - text) ms nach dem Text") }
                if rutscht > 2 { fehler.append("die Karten rutschen nach dem Erscheinen um \(rutscht) px") }
            }
            if self.rrText("label CONTAINS %@", "Befehle sind auf deinem Computer ausgeschaltet").exists { fehler.append("der Satz «Befehle sind … ausgeschaltet» steht da") }
            self.roTeil("j1-termin", &fehler) { (f: inout [String]) in
                try self.alZeileTippen("Besprechung Messestand Bern")
                let da: Bool = self.warteAufPfad("/calendar", 12) && self.rrText("label CONTAINS %@", "Besprechung Messestand Bern").waitForExistence(timeout: 15)
                self.warte(2.5)
                self.bild("j1-termin")
                if !da { f.append("«Termin öffnen» zeigt den Termin nicht (Pfad \(self.pfad()))") } else if self.spBlaetter() < 1 { f.append("der Kalender steht, das Blatt des Termins ist nicht offen") }
            }
            self.roTeil("j1-mail", &fehler) { (f: inout [String]) in
                try self.alChat("anstehen", &teile)
                try self.alZeileTippen("Druckerei Aare")
                let da: Bool = self.warteAufPfad("/mail", 12) && self.warteAufTreffer(20, self.label("label ENDSWITH %@", "zu dieser Mail")) != nil
                self.warte(1.5)
                self.bild("j1-mail")
                if !da { f.append("«Mail öffnen» zeigt keine offene Mail (Pfad \(self.pfad()))") } else if !self.rrText("label CONTAINS %@", "Gut zum Druck").exists { f.append("es ist die falsche Mail offen") }
            }
            try self.roUrteil(fehler, hinweise, teile)
        }
    }

    /// j2: «Gibt es etwas Neues?»: unter dem Block des Bots die eine Zeile der App für den heute geänderten Termin
    private func alNeues() throws {
        try mitArgumenten(["-RundgangAlle:uebersicht"]) {
            var fehler: [String] = [], teile: [String] = ["Antwort nachgestellt"]
            try self.alChat("neues", &teile)
            self.bild("j2-neues")
            self.alZeilenPruefen([("Marco Keller", "Mail öffnen"), ("Besprechung Messestand Bern", "Termin öffnen")], &fehler, &teile)
            if !self.rrText("label CONTAINS %@", "geändert").exists { fehler.append("das Zeichen «geändert» fehlt") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// j3: Tabelle mit vier Spalten: Karten je Zeile, das Blatt geht auf, kein Knopf liegt auf dem Titel
    private func alVierSpalten() throws {
        try mitArgumenten(["-RundgangTabelle"]) {
            try self.tbAntwort("vier")
            var fehler: [String] = [], teile: [String] = ["vier Spalten, nachgestellt"]
            guard self.warteBis(10, { self.tbZahl("ze") >= 5 }) else { self.bild("j3-karten"); throw Abbruch(grund: "die Tabelle steht nicht in der Antwort") }
            if self.tbZahl("ka") != 1 { fehler.append("keine Karte je Zeile") }
            if self.tbZahl("br") != 0 { fehler.append("\(self.tbZahl("br")) Felder sind abgeschnitten") }
            let frei = { () -> Bool in self.tbZahl("gf") == 1 && (self.tbLage("gr").map { $0[0] > 130 } ?? false) }
            for _ in 0..<12 where !frei() {
                guard let oben: Int = self.tbLage("gr")?[0] else { break }
                self.ruZug(x: 200, y: oben < 400 ? 240 : 580, dx: 0, dy: oben < 400 ? 260 : -260, tempo: 900, halten: 0.25)
            }
            self.bild("j3-karten")
            guard frei(), let g = self.tbLage("gr") else { throw Abbruch(grund: (fehler + ["der Knopf zum Vergrössern fehlt oder ist verdeckt"]).joined(separator: ", ")) }
            self.kmTippe(g)
            let auf: Bool = self.warteBis(8) { self.tbZahl("bo") == 1 }
            self.warte(1.5)
            self.bild("j3-blatt")
            if auf { fehler += self.tbKopf(&teile) } else { fehler.append("ein Tipp öffnet kein Blatt") }
            try self.ruUrteil(fehler, teile)
        }
    }

    // MARK: Blättern

    /// x1: die Tabs der Leiste dreimal durchtippen. Zeiten misst die Seite ab dem Ruf der Hülle: Tab gezeichnet und zu sehen,
    /// Adresse gewechselt (Router, darf später sein), letzte Änderung am Inhalt. Die Zeiten haben keine Grenze; rot ist nur ein Tab, der gar nicht kommt
    private func alTabs() throws {
        try alStart("tabs", "/heute") {
            var fehler: [String] = [], teile: [String] = []
            let leiste: XCUIElement = self.app.tabBars.firstMatch
            guard leiste.waitForExistence(timeout: 15) else { self.bild("x1-ende"); throw Abbruch(grund: "die Leiste fehlt") }
            var namen: [String] = leiste.buttons.allElementsBoundByIndex.map { $0.label }.filter { !$0.isEmpty && $0 != Name.runderKnopf }
            guard namen.count > 1 else { self.bild("x1-ende"); throw Abbruch(grund: "nur \(namen.count) Tab in der Leiste") }
            namen = Array(namen.dropFirst()) + [namen[0]]
            self.warte(3)
            var werte: [String: [[Int]]] = [:]
            for runde in 1...3 {
                for name in namen {
                    leiste.buttons[name].tap()
                    self.warte(3.5)
                    let t: [Any] = (self.al()["tabs"] as? [[Any]])?.last ?? []
                    // zu sehen, Adresse, ruhig, aus der Bühne, Ladeanzeige, alter Tab daneben
                    let z: [Int] = t.count == 8 ? self.alListe(Array(t.suffix(6))) : []
                    if z.count == 6, z[0] >= 0 || z[1] >= 0 {
                        werte[name, default: []].append(z)
                        self.ausgeben("TAB \(runde) \(name) sichtbar=\(z[0]) adresse=\(z[1]) ruhe=\(z[2]) buehne=\(z[3]) laden=\(z[4]) alt=\(z[5])")
                    } else { fehler.append("«\(name)» Runde \(runde): der Tab kommt in 3,5 s nicht (Pfad \(self.pfad()))") }
                    if runde == 1 { self.bild("x1-tab-\(namen.firstIndex(of: name)! + 1)") }
                }
            }
            func reihe(_ w: [[Int]], _ i: Int) -> String { w.map { (z: [Int]) -> String in z[i] < 0 ? "nie" : String(z[i]) }.joined(separator: "/") }
            for name in namen {
                guard let w = werte[name] else { continue }
                var satz: String = "\(name): zu sehen nach \(reihe(w, 0)) ms, Adresse nach \(reihe(w, 1)) ms, Inhalt ruhig nach \(reihe(w, 2)) ms"
                let ohne: Int = w.filter { $0[0] >= 0 && $0[3] == 0 }.count, laden: Int = w.filter { $0[4] == 1 }.count, alt: Int = w.map { $0[5] }.max() ?? 0
                if ohne > 0 { satz += ", \(ohne) Mal ohne Bühne (Seite des Routers)" }
                if laden > 0 { satz += ", \(laden) Mal zuerst die Ladeanzeige" }
                if alt > 0 { satz += ", alter Tab bis \(alt) ms daneben" }
                teile.append(satz)
            }
            self.bild("x1-ende")
            try self.ruUrteil(fehler, teile)
        }
    }

    /// x2: unter «Dateien» je ein PDF, Word, Excel und Foto einmal öffnen (o1 misst dasselbe je zehnmal, dauert dafür 35 Minuten)
    private func alDateien() throws {
        try mitArgumenten(["-RundgangOeffnen"]) {
            var fehler: [String] = [], test: [String] = [], teile: [String] = []
            let da: [String] = try self.oeStart(&test)
            self.bild("x2-liste")
            for datei in ["probe-klein.pdf", "probe-brief.docx", "probe-zahlen.xlsx", "probe-bild.jpg"] where da.contains(datei) {
                let m = self.oeMiss("x2", datei, "einmal", 1, &fehler, &test)
                if let ms = m.ms { teile.append("\(datei) \(ms) ms") }
            }
            try self.oeUrteil(fehler, test, teile)
        }
    }

    /// x3: die Figur im Kopf des Chats als Film: grüsst, geht beim Wegrollen in die Pille und zurück, denkt, arbeitet, hört zu
    private func alFigur() throws {
        try mitArgumenten(["-RundgangAlle:figur"]) {
            var fehler: [String] = [], hinweise: [String] = [], teile: [String] = ["Antworten und Gespräch nachgestellt"]
            try self.alChat("lang", &teile)
            try self.rrGehe("/heute")
            self.warte(2)
            if !self.rrFilmAn("x3-figur") { hinweise.append("Film lief nicht an") }
            defer { self.rrFilmAus("x3-figur") }
            try self.oeffne("/chat")
            self.warte(5)
            self.bild("x3-gruss")
            self.ruZug(x: 200, y: 260, dx: 0, dy: 380, tempo: 500, halten: 0.3)
            self.ruZug(x: 200, y: 260, dx: 0, dy: 380, tempo: 500, halten: 0.3)
            self.bild("x3-weggerollt")
            for _ in 0..<3 { self.ruZug(x: 200, y: 600, dx: 0, dy: -380, tempo: 900, halten: 0.1) }
            self.bild("x3-zurueck")
            let eingabe = self.feld(Name.eingabe)
            try self.tippe(eingabe, "Eingabefeld im Chat", sekunden: 15)
            try self.warteAufTastatur("Eingabefeld im Chat")
            eingabe.typeText("Rundgang Fall figur")
            try self.tippe(self.element(Name.senden, typ: .button, in: self.web), "Knopf Senden")
            self.warte(1.5)
            self.bild("x3-denkt")
            self.warte(5)
            self.bild("x3-arbeitet")
            _ = self.warteBis(25) { self.zahl("al") == 0 }
            self.warte(2)
            self.rrTastaturZu()
            try self.tippe(self.element(Name.anrufStarten, typ: .button, in: self.web), "Sprachgespräch starten", sekunden: 12)
            self.warte(1)
            self.systemDialogeWeg()
            let beenden = self.element(Name.anrufBeenden, beginnt: true, in: self.app)
            if !beenden.waitForExistence(timeout: 12) { fehler.append("das nachgestellte Gespräch beginnt nicht") }
            self.bild("x3-hoert")
            self.warte(3)
            if beenden.exists { beenden.tap() }
            self.warte(2)
            let worte: [String] = self.al()["wo"] as? [String] ?? []
            teile.append("Worte unter dem Namen: \(worte.isEmpty ? "keine" : worte.joined(separator: " > "))")
            if Set(worte).count < 3 { hinweise.append("weniger als drei verschiedene Zustände im Kopf") }
            try self.roUrteil(fehler, hinweise, teile)
        }
    }

    /// x4: ein Blatt mit offener Tastatur per X schliessen, als Film. Den Rest des Blatts misst blatt-zu-messen.mjs am Film
    private func alBlattZu(_ kurz: String, _ oeffnen: (inout [String]) throws -> Void) throws {
        var fehler: [String] = [], teile: [String] = []
        let seite: String = pfad()
        if !rrFilmAn("x4-\(kurz)") { teile.append("Film lief nicht an") }
        defer { rrFilmAus("x4-\(kurz)") }
        try oeffnen(&teile)
        let tastatur: Bool = warteBis(8) { self.app.keyboards.firstMatch.exists }
        if !tastatur, let f = textEingaben().first(where: { $0.isHittable && $0.frame.minY > 60 }) { f.tap(); teile.append("Tastatur erst nach einem Tipp ins Feld") }
        guard warteBis(6, { self.app.keyboards.firstMatch.exists }) else { bild("x4-\(kurz)-offen"); bild("x4-\(kurz)-zu"); throw Abbruch(grund: "die Tastatur kommt nicht") }
        warte(1.5)
        bild("x4-\(kurz)-offen")
        guard let zu = treffbar(NSPredicate(format: "label IN %@", ["Schliessen", "Abbrechen"] as NSArray)) else { bild("x4-\(kurz)-zu"); throw Abbruch(grund: "kein X im Blatt") }
        teile.append("X heisst «\(zu.label)»")
        zu.tap()
        warte(2.5)
        bild("x4-\(kurz)-zu")
        if app.keyboards.firstMatch.exists { fehler.append("die Tastatur steht 2,5 s nach dem X noch") }
        if spBlaetter() > 0 { fehler.append("das Blatt steht 2,5 s nach dem X noch") }
        let rest: String = sonde()["ko"] as? String ?? ""
        if !rest.isEmpty, rest != "0px", rest != "0" { fehler.append("die Seite hält noch Platz für die Tastatur frei (\(rest))") }
        let leer: [String: Any] = al()["lb"] as? [String: Any] ?? [:]
        let ab: Int = (leer["ab"] as? NSNumber)?.intValue ?? -1, bis: Int = (leer["bis"] as? NSNumber)?.intValue ?? -1, weg: Int = (leer["zu"] as? NSNumber)?.intValue ?? -1
        // Der Baum der Seite ist nur ein Hinweis: ob wirklich ein Rest gemalt ist, urteilt die Übersicht am Film (blatt-zu-messen.mjs)
        if leer.isEmpty { teile.append("Zeiten beim Schliessen nicht gemessen") } else { teile.append("Blatt weg nach \(weg) ms, im Baum der Seite davon \(ab < 0 ? 0 : bis - ab) ms ohne Titel") }
        if pfad() != seite { fehler.append("danach steht \(pfad()) statt \(seite)") }
        try ruUrteil(fehler, teile)
    }

    private func alBlattTodo() throws {
        try mitArgumenten(["-RundgangTast", "-RundgangAlle:blatt"]) {
            try self.neuStarten()
            try self.rrGehe("/aufgaben")
            self.warte(2)
            try self.alBlattZu("todo") { (_: inout [String]) in try self.tippe(self.element("Neues To-do", in: self.app), "Knopf «Neues To-do»", sekunden: 15) }
        }
    }

    private func alBlattTermin() throws {
        try kmStart(nil, ["-RundgangTast", "-RundgangAlle:blatt"]) {
            try self.alBlattZu("termin") { (_: inout [String]) in try self.tippe(self.element("Neuer Termin", in: self.app), "Knopf «Neuer Termin»", sekunden: 10) }
        }
    }

    private func alBlattNachricht() throws {
        try mitArgumenten(["-RundgangKopf", "-RundgangTast", "-RundgangAlle:blatt"]) {
            try self.neuStarten()
            try self.rrGehe("/dashboard/chat")
            self.warte(2)
            try self.alBlattZu("nachricht") { (t: inout [String]) in try self.nfPlus(&t) }
        }
    }

    /// x5: nach einem nachgestellten Sprach-Gespräch auflegen: der Chat steht ruhig, die letzte Antwort ist zu sehen
    private func alNachGespraech() throws {
        try mitArgumenten(["-RundgangAlle:gespraech"]) {
            var fehler: [String] = [], teile: [String] = []
            try self.alChat("lang", &teile)
            self.bild("x5-davor")
            try self.tippe(self.element(Name.anrufStarten, typ: .button, in: self.web), "Sprachgespräch starten", sekunden: 20)
            self.warte(1)
            self.systemDialogeWeg()
            let beenden = self.element(Name.anrufBeenden, beginnt: true, in: self.app)
            guard beenden.waitForExistence(timeout: 12) else { self.bild("x5-danach"); throw Abbruch(grund: "das nachgestellte Gespräch beginnt nicht") }
            self.warte(4)
            self.bild("x5-gespraech")
            beenden.tap()
            self.warte(4)
            self.bild("x5-danach")
            let w: [String: Any] = self.al()["ru"] as? [String: Any] ?? [:]
            let oben: Int = (w["o"] as? NSNumber)?.intValue ?? -1, unten: Int = (w["u"] as? NSNumber)?.intValue ?? -1, feld: Int = (w["f"] as? NSNumber)?.intValue ?? -1
            guard feld > 0 else { throw Abbruch(grund: beenden.exists ? "die Leiste des Gesprächs steht nach dem Auflegen noch" : "FEHLER DES WEGS: der Stand nach dem Auflegen ist nicht gemessen") }
            let ruhig: Int = (w["be"] as? NSNumber)?.intValue ?? -1, spur: String = (w["sp"] as? [String] ?? []).joined(separator: ", ")
            teile.append("letzte Nachricht \(oben) bis \(unten), Feld ab \(feld), letzte Bewegung \(ruhig) ms nach dem Auflegen\(spur.isEmpty ? "" : " (\(spur))")")
            let antwortOben: Int = (w["bo"] as? NSNumber)?.intValue ?? -1, antwortUnten: Int = (w["bu"] as? NSNumber)?.intValue ?? -1, rest: Int = self.zahl("e") ?? -1
            teile.append("letzte Antwort \(antwortOben) bis \(antwortUnten), Rest bis zum Ende \(rest)")
            if antwortUnten < 160 || antwortOben > feld - 20 { fehler.append("die letzte Antwort des Bots ist nicht im Bild (\(antwortOben) bis \(antwortUnten))") }
            if rest > 40 { fehler.append("der Chat steht \(rest) px über seinem Ende") }
            if unten > feld + 12 { fehler.append("die letzte Nachricht liegt \(unten - feld) pt unter dem Feld") }
            if unten < 130 { fehler.append("die letzte Nachricht ist nicht im Bild") }
            if ruhig > 1500 { fehler.append("der Chat bewegt sich bis \(ruhig) ms nach dem Auflegen") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// x6: am Ende einer Antwort, die den Schirm fast füllt, ein Gespräch starten. Die letzte Zeile bleibt in jedem Bild über dem Feld
    private func alGespraechStart() throws {
        try mitArgumenten(["-RundgangAlle:start"]) {
            var fehler: [String] = [], teile: [String] = []
            try self.alChat("fast", &teile)
            for _ in 0..<2 where (self.zahl("e") ?? 0) > 4 { self.ruZug(x: 200, y: 600, dx: 0, dy: -300, tempo: 900, halten: 0.1); self.warte(1) }
            let vorher: Int = self.zahl("e") ?? -1
            if vorher > 4 { fehler.append("FEHLER DES WEGS: der Chat steht vor dem Start \(vorher) px über seinem Ende") }
            self.bild("x6-davor")
            if !self.rrFilmAn("x6-start") { teile.append("Film lief nicht an") }
            defer { self.rrFilmAus("x6-start") }
            try self.tippe(self.element(Name.anrufStarten, typ: .button, in: self.web), "Sprachgespräch starten", sekunden: 20)
            // Solange die Messung läuft, fragt der Test nichts
            self.warte(4)
            self.bild("x6-gespraech")
            self.warte(1)
            let m: [String: Any] = self.al()["st"] as? [String: Any] ?? [:]
            func z(_ k: String) -> Int { (m[k] as? NSNumber)?.intValue ?? -1 }
            let beenden = self.element(Name.anrufBeenden, beginnt: true, in: self.app)
            let steht: Bool = beenden.waitForExistence(timeout: 8)
            if steht { beenden.tap(); self.warte(1.5) }
            guard !m.isEmpty, z("n") > 0 else { throw Abbruch(grund: "FEHLER DES WEGS: nichts gemessen") }
            guard steht, z("da") >= 0 else { throw Abbruch(grund: "das nachgestellte Gespräch beginnt nicht") }
            let v: [Int] = self.alListe(m["v"]), j: [Int] = self.alListe(m["j"])
            let v0: Int = v.first ?? -1, v1: Int = v.last ?? -1, j0: Int = j.first ?? -1, j1: Int = j.count > 1 ? j[1] : -1
            teile.append("\(z("n")) Bilder in \(z("en")) ms, grösste Lücke \(z("lu")) ms; Leiste ab \(z("da")) ms")
            teile.append("letzte Zeile endet vorher bei \(v0) (Feld ab \(v1)), am Schluss bei \(j0) (Feld ab \(j1)); kleinster Abstand \(z("mi")) px bei \(z("mt")) ms")
            teile.append("Verlauf ms:Zeile/Feld/Leiste \((m["sp"] as? [String] ?? []).joined(separator: " "))")
            if z("mi") < 0 { fehler.append("die letzte Zeile lag \(z("ms")) ms hinter dem Feld (\(z("vb")) bis \(z("bi")) ms, bis \(-z("mi")) px tief)") }
            if z("bl") < 0 { fehler.append("die Leiste des Gesprächs deckt die letzte Zeile zu (\(-z("bl")) px)") }
            try self.ruUrteil(fehler, teile)
        }
    }

    // MARK: Spur der Tipps (immer an)

    private func spBlaetter() -> Int { ((sonde()["spur"] as? [String: Any])?["bz"] as? NSNumber)?.intValue ?? -1 }
    private func spZeit() -> Int { ((sonde()["spur"] as? [String: Any])?["j"] as? NSNumber)?.intValue ?? 0 }
    private func spSeit(_ t: Int) -> [(t: Int, art: String, was: String)] {
        ((sonde()["spur"] as? [String: Any])?["l"] as? [[Any]] ?? []).compactMap { (e: [Any]) -> (t: Int, art: String, was: String)? in
            guard e.count == 3, let z = (e[0] as? NSNumber)?.intValue, z >= t else { return nil }
            return (z, e[1] as? String ?? "", e[2] as? String ?? "")
        }
    }

    /// Das Profilbild auf Heute antippen, bis das Blatt «Einstellungen» steht. Öffnet es nicht, sagt die Spur der Seite, woran es lag:
    /// kam der Tipp nicht an, ist es der Weg, kam er an und das Blatt blieb zu, ist es die App
    private func spEinstellungen() throws {
        let offen = { () -> Bool in self.treffbar(self.label("label BEGINSWITH %@", "Datenschutz und KI"), abY: 140) != nil }
        // Ein Blatt, das noch zugeht, nähme den Tipp für sich
        if spBlaetter() > 0 {
            let zu: Bool = warteBis(8) { self.spBlaetter() == 0 }
            ausgeben("EINSTELLUNGEN vor dem Tipp stand noch ein Blatt, nach 8 s \(zu ? "zu" : "immer noch da")")
        }
        var berichte: [String] = []
        for versuch in 1...2 {
            guard let profil = warteAufTreffer(15, label("label == %@", Name.einstellungen)) else { throw Abbruch(grund: "Profilbild «Einstellungen» fehlt auf Heute") }
            let ab: Int = spZeit()
            profil.tap()
            if warteBis(12, offen) {
                if versuch == 1 { return }
                let app: Bool = berichte[0].hasPrefix("FEHLER DER APP")
                ausgeben("EINSTELLUNGEN erst beim zweiten Tipp offen; \(berichte[0])")
                if app { throw Abbruch(grund: "\(berichte[0]); der zweite Tipp öffnet") }
                return
            }
            let spur = spSeit(ab)
            let kam: Bool = spur.contains { ($0.art == "klick" && $0.was.hasPrefix(Name.einstellungen)) || $0.art == "kopf" }
            let liste: String = spur.map { "\($0.t - ab) ms \($0.art) \($0.was)" }.joined(separator: ", ")
            bild("einstellungen-zu-\(versuch)")
            berichte.append("\(kam ? "FEHLER DER APP: der Tipp kam an, das Blatt «Einstellungen» öffnet nicht" : "FEHLER DES WEGS: der Tipp auf das Profilbild kam in der Seite nicht an") (Spur: \(liste.isEmpty ? "leer" : liste))")
        }
        throw Abbruch(grund: berichte.joined(separator: "; zweiter Tipp: "))
    }
}

// MARK: - Tastatur im Chat als Film (Item 724, 01.01.2027, Wege x7 und x8)

/// Geht eine Nachricht in jedem Bild mit dem Feld, wenn die Tastatur auf- und zugeht? x7: Gespräch am Ende, weiter oben, kurz. x8: die
/// übrigen Punkte aus dem Bericht zur Tastatur. Das Urteil fällt am Film (.github/scripts/tastatur-messen.mjs, dann die Übersicht); der Test
/// legt die Lage in Ruhe daneben. Was die Seite selbst misst (Sonde, kTastatur), steht als zweite Zahl dabei
extension RundgangUITests {

    private func ta() -> [String: Any] { sonde()["ta"] as? [String: Any] ?? [:] }
    private func taZahl(_ k: String) -> Int { (ta()[k] as? NSNumber)?.intValue ?? -1 }
    /// [oben, unten, links, rechts] in Punkten, leer = nicht da
    private func taLage(_ k: String) -> [Int] {
        let l: [Int] = alListe(ta()[k])
        return l.count == 4 ? l : []
    }
    private func taOffen() -> Bool { app.keyboards.firstMatch.exists }

    private func taStart(_ fall: String, _ block: () throws -> Void) throws {
        try mitArgumenten(["-RundgangTastatur:\(fall)"]) {
            try self.neuStarten("/chat")
            self.p73Wegraeumen()
            let leer: Bool = fall == "leer"
            let da: Bool = self.warteBis(30) { leer ? (self.zahl("lz") ?? 0) > 0 : self.taZahl("nm") >= 2 }
            guard da, self.taLage("fo").count == 4 else { throw Abbruch(grund: "FEHLER DES WEGS: der erfundene Verlauf «\(fall)» steht nicht im Chat (\(self.taZahl("nm")) Nachrichten, Pfad \(self.pfad()))") }
            self.warte(2.5)
            try block()
        }
    }

    /// Ins Feld tippen, auf den Platzhalter
    private func taTippFeld(_ feld: [Int]) { kmPunkt(CGFloat(feld[2]) + 90, CGFloat(feld[0]) + 26) }
    /// Neben die Nachrichten tippen: die Tastatur geht zu
    private func taTippDaneben() { kmPunkt(4, 190) }

    private func taAuf() throws {
        let feld: [Int] = taLage("fo")
        guard feld.count == 4 else { throw Abbruch(grund: "FEHLER DES WEGS: das Feld ist nicht gemessen") }
        taTippFeld(feld)
        guard warteBis(8, { self.taOffen() }) else { throw Abbruch(grund: "die Tastatur kommt nicht") }
        warte(2)
    }
    private func taZu(_ fehler: inout [String]) {
        taTippDaneben()
        if !warteBis(5, { !self.taOffen() }) { fehler.append("die Tastatur geht nach einem Tipp daneben nicht zu") }
        warte(2)
    }

    /// Was die Seite zu den letzten `anzahl` Meldungen der Tastatur gemessen hat; schiebt iOS die Seite, ist das ein Fehler
    private func taSeite(_ anzahl: Int, neben: Bool = true, _ fehler: inout [String], _ teile: inout [String]) {
        let alle: [[String: Any]] = ta()["ev"] as? [[String: Any]] ?? []
        if alle.isEmpty { teile.append("die Seite hat keine Meldung der Tastatur gemessen"); return }
        var saetze: [String] = []
        for e in alle.suffix(anzahl) {
            let z = { (k: String) -> Int in (e[k] as? NSNumber)?.intValue ?? -1 }
            let ab: Double = (e["ab"] as? NSNumber)?.doubleValue ?? 0
            var satz: String = "\(e["a"] as? String ?? "?") \(z("ti"))/\(z("er"))/\(z("en"))"
            if z("un") == 1 { satz += " unterbrochen" } else if neben { satz += " \(ab) px in \(z("nb")) von \(z("n"))" }
            // Nur ein Hinweis auf den Film: WebKit nennt im Baum für ein Bild auch eine Lage, die es nicht malt
            if z("zr") > 2 && z("un") == 0 { satz += " (Feld im Baum \(z("zr")) px zurück)" }
            saetze.append(satz)
            if z("ot") > 0 || z("pv") > 0 { fehler.append("iOS schiebt die Seite während des Wegs um \(max(z("ot"), z("pv"))) px") }
        }
        teile.append("Seite, je Weg ms vom Tipp bis zur Meldung / erste / letzte Bewegung\(neben ? " und Abstand neben dem Weg" : ""): " + saetze.joined(separator: ", "))
    }

    /// Steht das Feld wieder dort, wo es vorher stand?
    private func taWieVorher(_ vorher: [Int], _ wo: String, _ fehler: inout [String]) {
        let jetzt: [Int] = taLage("fo")
        guard jetzt.count == 4, vorher.count == 4 else { fehler.append("\(wo): das Feld ist nicht gemessen"); return }
        if abs(jetzt[0] - vorher[0]) > 1 { fehler.append("\(wo): das Feld steht \(jetzt[0] - vorher[0]) px neben seinem Platz") }
    }

    /// Feld (und «Senden», wenn es da ist) ganz über der Tastatur und unter dem Kopf
    private func taFrei(_ wo: String, _ fehler: inout [String], _ teile: inout [String]) {
        let feld: [Int] = taLage("fo"), senden: [Int] = taLage("se"), oben: Int = Int(app.keyboards.firstMatch.frame.minY)
        guard feld.count == 4, taOffen() else { fehler.append("\(wo): Feld oder Tastatur fehlt"); return }
        teile.append("\(wo): Feld \(feld[0]) bis \(feld[1]), Tastatur ab \(oben)")
        if feld[1] > oben + 1 { fehler.append("\(wo): das Feld steht \(feld[1] - oben) px hinter der Tastatur") }
        if feld[0] < 0 { fehler.append("\(wo): das Feld ragt oben aus dem Bild") }
        if senden.count == 4, senden[1] > oben + 1 { fehler.append("\(wo): «Senden» steht \(senden[1] - oben) px hinter der Tastatur") }
    }

    /// Einmal auf und zu für die Lage in Ruhe (die erste Tastatur nach dem Start kommt langsam), dann dreimal als Film
    private func taFilm(_ name: String, starr: Bool = true, _ fehler: inout [String], _ teile: inout [String]) throws {
        let zu: [Int] = taLage("fo"), kopf: Int = taZahl("ku"), hoehe: Int = taZahl("vh")
        bild("\(name)-zu")
        do { try taAuf() } catch { bild("\(name)-auf"); throw error }
        bild("\(name)-auf")
        let auf: [Int] = taLage("fo")
        taFrei("offen", &fehler, &teile)
        let meldungen: [[String: Any]] = ta()["ev"] as? [[String: Any]] ?? []
        let tasten: Int = (meldungen.last(where: { ($0["a"] as? String) == "auf" })?["h"] as? NSNumber)?.intValue ?? 0
        taZu(&fehler)
        taWieVorher(zu, "nach dem Schliessen", &fehler)
        guard zu.count == 4, auf.count == 4, hoehe > 0, tasten > 100 else { throw Abbruch(grund: "FEHLER DES WEGS: die Lage in Ruhe ist nicht gemessen (Feld \(zu) und \(auf), Tastatur \(tasten) hoch)") }
        let daten: [String: Any] = ["hoehe": hoehe, "kopf": max(kopf, 60), "feldZu": [zu[0], zu[1]], "feldAuf": [auf[0], auf[1]], "tast": hoehe - tasten, "starr": starr]
        if let json = try? JSONSerialization.data(withJSONObject: daten) { try? json.write(to: ausgabe.appendingPathComponent("\(name)-ios-\(kennung)-\(thema).json")) }
        if !rrFilmAn(name) { teile.append("Film lief nicht an") }
        // Während des Films fragt der Test nichts: jede Abfrage hielte die Seite an
        for _ in 1...3 {
            taTippFeld(zu)
            warte(2)
            taTippDaneben()
            warte(2)
        }
        rrFilmAus(name)
        if taOffen() { fehler.append("nach dem dritten Mal steht die Tastatur noch") }
        taWieVorher(zu, "nach dreimal auf und zu", &fehler)
        taSeite(6, &fehler, &teile)
    }

    /// x7: ein Gespräch, dreimal auf und zu
    private func taGespraech(_ name: String, _ fall: String, hinauf: Bool = false) throws {
        try taStart(fall) {
            var fehler: [String] = [], teile: [String] = []
            if hinauf {
                self.ruZug(x: 200, y: 260, dx: 0, dy: 400, tempo: 900, halten: 0.2)
                let rest: Int = self.zahl("e") ?? -1
                teile.append("\(rest) px über dem Ende")
                if rest < 150 { throw Abbruch(grund: "FEHLER DES WEGS: der Verlauf liess sich nicht hinaufrollen (\(rest) px über dem Ende)") }
            }
            try self.taFilm(name, &fehler, &teile)
            try self.ruUrteil(fehler, teile)
        }
    }

    /// x8, Punkte 1 bis 4 und 10: leerer Chat. Zeitpunkt der Meldung, Seite nicht verschoben, Grösse der Figur
    private func taLeer() throws {
        try taStart("leer") {
            var fehler: [String] = [], teile: [String] = []
            let breite = { () -> Int in let f: [Int] = self.taLage("fi"); return f.count == 4 ? f[3] - f[2] : 0 }
            let vorher: Int = breite()
            try self.taFilm("x8-leer", starr: false, &fehler, &teile)
            try self.taAuf()
            let offen: Int = breite()
            self.taZu(&fehler)
            teile.append("Figur \(vorher) px breit, mit Tastatur \(offen)")
            if vorher > 0 && offen == 0 { fehler.append("die Figur fehlt mit offener Tastatur") }
            try self.ruUrteil(fehler, teile)
        }
    }

    /// x8, Punkt 12: unter einem früheren Tag, ohne und mit wartender Freigabe, und ein langes Gespräch
    private func taWeitere(_ fall: String, starr: Bool) throws {
        try taStart(fall) {
            var fehler: [String] = [], teile: [String] = []
            if fall == "frei" {
                let karten: Int = self.taZahl("ka")
                teile.append("\(karten) Karte mit Freigabe im Verlauf")
                if karten < 1 { fehler.append("FEHLER DES WEGS: die Karte der Freigabe fehlt") }
            }
            try self.taFilm("x8-\(fall)", starr: starr, &fehler, &teile)
            try self.ruUrteil(fehler, teile)
        }
    }

    /// x8, Punkt 6: schliessen mitten im Öffnen (die Sonde nimmt dem Feld nach 120 ms den Fokus), danach eine zweite Höhe (Emoji)
    private func taUmkehren() throws {
        try taStart("umkehren") {
            var fehler: [String] = [], teile: [String] = []
            let zu: [Int] = self.taLage("fo")
            if !self.rrFilmAn("x8-umkehren") { teile.append("Film lief nicht an") }
            defer { self.rrFilmAus("x8-umkehren") }
            for _ in 1...3 { self.taTippFeld(zu); self.warte(2.5) }
            self.bild("x8-umkehren-zu")
            if self.taOffen() { fehler.append("die Tastatur steht nach dem Umkehren noch") }
            self.taWieVorher(zu, "nach dem Umkehren", &fehler)
            self.taSeite(6, neben: false, &fehler, &teile)
            try self.taAuf()
            let hoch: CGFloat = self.app.keyboards.firstMatch.frame.height
            let taste = self.treffbar(NSPredicate(format: "label IN %@", ["Emoji", "Emojis", "Nächste Tastatur", "Next keyboard"] as NSArray))
            if let taste {
                taste.tap()
                self.warte(2)
                teile.append("Tastatur \(Int(hoch)) hoch, mit Emoji \(Int(self.app.keyboards.firstMatch.frame.height))")
                self.taFrei("Emoji", &fehler, &teile)
            } else { teile.append("UNGEPRÜFT zweite Höhe: keine Taste für Emoji gefunden") }
            self.bild("x8-hoehe")
            self.taZu(&fehler)
            self.taWieVorher(zu, "nach der zweiten Höhe", &fehler)
            try self.ruUrteil(fehler, teile)
        }
    }

    /// x8, Punkt 7: schliessen mit «Fertig» und mit einem Wisch nach unten; der Tipp daneben steckt in jedem anderen Weg
    private func taSchliessen() throws {
        try taStart("ende") {
            var fehler: [String] = [], teile: [String] = []
            let zu: [Int] = self.taLage("fo")
            try self.taAuf()
            if let fertig = self.treffbar(NSPredicate(format: "label IN %@", ["Fertig", "Done"] as NSArray)) {
                fertig.tap()
                if !self.warteBis(5, { !self.taOffen() }) { fehler.append("«Fertig» schliesst die Tastatur nicht") }
                self.warte(2)
                self.taWieVorher(zu, "nach «Fertig»", &fehler)
                teile.append("«Fertig» geprüft")
            } else { teile.append("UNGEPRÜFT: über der Tastatur steht kein «Fertig»") }
            if !self.taOffen() { try self.taAuf() }
            self.ruZug(x: 200, y: 260, dx: 0, dy: 220, tempo: 900, halten: 0.1)
            if self.warteBis(3, { !self.taOffen() }) {
                self.warte(2)
                self.taWieVorher(zu, "nach dem Wisch", &fehler)
                teile.append("der Wisch nach unten schliesst die Tastatur")
            } else {
                teile.append("der Wisch nach unten lässt die Tastatur offen")
                self.taZu(&fehler)
            }
            self.bild("x8-schliessen")
            self.taSeite(4, neben: false, &fehler, &teile)
            try self.ruUrteil(fehler, teile)
        }
    }

    /// x8, Punkt 8: öffnen, während der Bot schreibt (feste Antwort der Sonde, 14 s, kein Modell)
    private func taSchreibt() throws {
        try taStart("ende") {
            var fehler: [String] = [], teile: [String] = ["Antwort nachgestellt"]
            let zu: [Int] = self.taLage("fo"), vorher: Int = self.zahl("an") ?? 0
            try self.taAuf()
            self.feld(Name.eingabe).typeText("Rundgang Fall langsam")
            try self.tippe(self.element(Name.senden, typ: .button, in: self.web), "Knopf Senden")
            self.warte(1)
            if self.taOffen() { self.taZu(&fehler) }
            if !self.rrFilmAn("x8-schreibt") { teile.append("Film lief nicht an") }
            defer { self.rrFilmAus("x8-schreibt") }
            self.taTippFeld(zu)
            self.warte(2)
            self.taFrei("während der Antwort", &fehler, &teile)
            let schrieb: Bool = self.zahl("al") == 1
            self.bild("x8-schreibt")
            self.taZu(&fehler)
            if (self.zahl("an") ?? 0) <= vorher { fehler.append("FEHLER DES WEGS: die feste Antwort kam nicht") } else if !schrieb { teile.append("UNGEPRÜFT: die Antwort war beim Öffnen schon fertig") }
            _ = self.warteBis(20) { self.zahl("al") == 0 }
            self.taWieVorher(zu, "nach der Antwort", &fehler)
            self.taSeite(2, neben: false, &fehler, &teile)
            try self.ruUrteil(fehler, teile)
        }
    }

    /// x8, Punkt 9: die Textgrösse des iPhones wechselt, während die Begrüssung offen ist; dann die Tastatur
    private func taGross() throws {
        defer { _ = grStelle("large") }
        try taStart("leer") {
            var fehler: [String] = [], teile: [String] = []
            guard self.grStelle("accessibility-extra-large") else { throw Abbruch(grund: "FEHLER DES WEGS: die Textgrösse liess sich nicht stellen") }
            self.warte(3)
            let zu: [Int] = self.taLage("fo")
            self.bild("x8-gross-zu")
            try self.taAuf()
            self.bild("x8-gross-auf")
            self.taFrei("grosse Schrift", &fehler, &teile)
            self.taZu(&fehler)
            self.taWieVorher(zu, "nach dem Schliessen", &fehler)
            self.taSeite(2, neben: false, &fehler, &teile)
            try self.ruUrteil(fehler, teile)
        }
    }

    /// x8, Punkt 11: quer, Feld und «Senden» ganz über der Tastatur, mit einer und mit vier Zeilen
    private func taQuer() throws {
        defer { XCUIDevice.shared.orientation = .portrait; warte(2) }
        try taStart("ende") {
            var fehler: [String] = [], teile: [String] = []
            XCUIDevice.shared.orientation = .landscapeLeft
            guard self.warteBis(10, { self.taZahl("vw") > self.taZahl("vh") }) else { throw Abbruch(grund: "FEHLER DES WEGS: die App dreht nicht") }
            self.warte(2.5)
            try self.taAuf()
            let eingabe = self.feld(Name.eingabe)
            eingabe.typeText("Kurz")
            self.warte(1)
            let eine: Int = self.taZahl("th")
            self.bild("x8-quer-eine")
            self.taFrei("quer, eine Zeile", &fehler, &teile)
            let lang: String = String(repeating: " und noch ein paar erfundene Wörter", count: 10)
            eingabe.typeText(lang)
            self.warte(1.5)
            self.bild("x8-quer-vier")
            self.taFrei("quer, langer Text", &fehler, &teile)
            teile.append("Text \(eine) und \(self.taZahl("th")) px hoch")
            if self.taZahl("th") < eine * 2 { teile.append("UNGEPRÜFT vier Zeilen: das Feld wächst quer nicht so weit") }
            // Kein Entwurf bleibt zurück
            for _ in 0..<3 where self.taZahl("tx") > 0 {
                eingabe.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: self.taZahl("tx") + 2))
                self.warte(1)
            }
            if self.taZahl("tx") > 0 { fehler.append("FEHLER DES WEGS: das Feld liess sich nicht leeren") }
            self.taSeite(1, neben: false, &fehler, &teile)
            try self.ruUrteil(fehler, teile)
        }
    }
}
