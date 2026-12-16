import UIKit
import WebKit
import PhotosUI
import UniformTypeIdentifiers

/// Foto und Datei direkt aus der Hülle wählen (TestFlight-Fund I, 16.12.2026). Im WebView öffnet
/// jedes <input type="file"> dasselbe Menü von iOS (Fotomediathek, Foto aufnehmen, Datei
/// auswählen): «Foto wählen» und «Datei wählen» der Web-App waren zwei Wege zum selben Menü.
/// Mit dieser Brücke öffnet jeder Eintrag sofort sein Fenster:
///
///   «Foto wählen»    → PHPickerViewController (nur Bilder, braucht keine Erlaubnis)
///   «Datei wählen»   → UIDocumentPickerViewController (als Kopie, auch mehrere)
///   «Foto aufnehmen» bleibt in der Web-App (<input capture>), ausser im Aktionsblatt unten.
///
///   Web → Nativ:  webkit.messageHandlers.nativeAuswahl.postMessage({ befehl, id, accept, anzahl, max, x, y, b, h })
///                 befehl "foto" | "datei" | "menue". «menue» (Blatt des runden Knopfs, eine Büroklammer)
///                 zeigt das Aktionsblatt von iOS mit Foto aufnehmen, Foto wählen, Datei wählen;
///                 x, y, b, h = Rahmen des Knopfs, Anker des Popovers auf dem iPad.
///   Nativ → Web:  window.__nativeAuswahl({ id, art, … }) mit art "start" (anzahl), "teil" (datei, name,
///                 typ, teil = Base64 bis 512 KB, letzter), "zuGross", "fehler", "ende". Abbrechen = "ende"
///                 ohne Datei. Die Web-App setzt die Stücke zu File zusammen (src/lib/mobile/native-auswahl.ts).
///   Flag:         html[data-native-auswahl="1"]: die Web-App zeigt dann drei Einträge, sonst einen.
final class NativeAuswahl: NSObject, WKScriptMessageHandler, PHPickerViewControllerDelegate,
    UIDocumentPickerDelegate, UIImagePickerControllerDelegate, UINavigationControllerDelegate {

    private struct Auftrag {
        let id: String
        let accept: String
        let anzahl: Int
        let grenze: Int
    }

    /// Eine gewählte Datei im eigenen Ordner; url nil = liess sich nicht lesen
    private struct Gewaehlt {
        let url: URL?
        let name: String
    }

    private weak var webView: WKWebView?
    private weak var anzeiger: UIViewController?
    /// Nur auf dem Hauptthread lesen und schreiben
    private var auftrag: Auftrag?
    private let arbeit = DispatchQueue(label: "ch.spacemedia.auswahl", qos: .userInitiated)
    private let ordner = FileManager.default.temporaryDirectory.appendingPathComponent("auswahl", isDirectory: true)

    static let teilBytes = 512 * 1024
    /// Mehr trägt die Brücke nicht vernünftig (Base64 über evaluateJavaScript)
    static let hoechstens = 100 * 1024 * 1024
    static let hoechstensAnzahl = 20
    /// Diese Bilder liest jeder Browser, alles andere (HEIC, TIFF, RAW) wird JPEG
    private static let webBilder: Set<String> = ["jpg", "jpeg", "png", "gif", "webp"]

    func attach(to webView: WKWebView, anzeiger: UIViewController) {
        self.webView = webView
        self.anzeiger = anzeiger
        webView.configuration.userContentController.add(self, name: "nativeAuswahl")
        webView.configuration.userContentController.addUserScript(WKUserScript(
            source: "document.documentElement.dataset.nativeAuswahl = '1'",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
    }

    // MARK: - Web -> Nativ

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "nativeAuswahl", message.frameInfo.isMainFrame,
              let body = message.body as? [String: Any],
              let befehl = body["befehl"] as? String,
              let id = body["id"] as? String, !id.isEmpty, id.count <= 64 else { return }
        // Ein neuer Wunsch ersetzt einen offenen: ein Blatt kann ohne Rückmeldung verschwinden
        if let alt = auftrag { meldenJetzt(["id": alt.id, "art": "ende"]) }
        let anzahl = (body["anzahl"] as? NSNumber)?.intValue ?? 1
        let grenze = (body["max"] as? NSNumber)?.intValue ?? Self.hoechstens
        auftrag = Auftrag(
            id: id,
            accept: body["accept"] as? String ?? "",
            anzahl: min(max(anzahl, 1), Self.hoechstensAnzahl),
            grenze: min(max(grenze, 1), Self.hoechstens)
        )
        switch befehl {
        case "foto": foto()
        case "datei": datei()
        case "menue": menue(body)
        default: abbrechen()
        }
    }

    // MARK: - Fenster

    private func menue(_ body: [String: Any]) {
        let blatt = UIAlertController(title: nil, message: nil, preferredStyle: .actionSheet)
        if UIImagePickerController.isSourceTypeAvailable(.camera) {
            blatt.addAction(UIAlertAction(title: "Foto aufnehmen", style: .default) { [weak self] _ in self?.kamera() })
        }
        blatt.addAction(UIAlertAction(title: "Foto wählen", style: .default) { [weak self] _ in self?.foto() })
        blatt.addAction(UIAlertAction(title: "Datei wählen", style: .default) { [weak self] _ in self?.datei() })
        blatt.addAction(UIAlertAction(title: "Abbrechen", style: .cancel) { [weak self] _ in self?.abbrechen() })
        // iPad: das Blatt erscheint als Popover am Knopf, ohne Anker bricht UIKit ab
        if let pop = blatt.popoverPresentationController, let webView = webView {
            pop.sourceView = webView
            pop.sourceRect = Self.rahmen(body)
                ?? CGRect(x: webView.bounds.midX, y: webView.bounds.maxY - 100, width: 1, height: 1)
        }
        zeige(blatt)
    }

    private func foto() {
        guard let a = auftrag else { return }
        var config = PHPickerConfiguration()
        config.filter = .images
        config.selectionLimit = a.anzahl
        // HEIC kommt als JPEG, wie bei <input type="file"> in Safari
        config.preferredAssetRepresentationMode = .compatible
        let wahl = PHPickerViewController(configuration: config)
        wahl.delegate = self
        zeige(wahl)
    }

    private func datei() {
        guard let a = auftrag else { return }
        let wahl = UIDocumentPickerViewController(forOpeningContentTypes: Self.typen(a.accept), asCopy: true)
        wahl.allowsMultipleSelection = a.anzahl > 1
        wahl.delegate = self
        zeige(wahl)
    }

    private func kamera() {
        let fenster = UIImagePickerController()
        fenster.sourceType = .camera
        fenster.delegate = self
        zeige(fenster)
    }

    private func zeige(_ fenster: UIViewController) {
        guard let anzeiger = anzeiger else { abbrechen(); return }
        let oben = anzeiger.presentedViewController ?? anzeiger
        // Das Aktionsblatt geht gerade weg: kurz warten, sonst zeigt UIKit nichts
        if oben.isBeingDismissed {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in self?.zeige(fenster) }
            return
        }
        oben.present(fenster, animated: true)
    }

    // MARK: - Rückmeldungen der Fenster

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let a = auftrag else { return }
        let anbieter = results.map { $0.itemProvider }
        arbeit.async { [weak self] in
            guard let self = self else { return }
            let dateien = anbieter.enumerated().map { self.bildHolen($0.element, nummer: $0.offset) }
            self.senden(dateien, auftrag: a)
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let a = auftrag else { return }
        let liste = urls.prefix(Self.hoechstensAnzahl).map { Gewaehlt(url: $0, name: $0.lastPathComponent) }
        for ueberzaehlig in urls.dropFirst(Self.hoechstensAnzahl) { try? FileManager.default.removeItem(at: ueberzaehlig) }
        arbeit.async { [weak self] in self?.senden(liste, auftrag: a) }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        abbrechen()
    }

    func imagePickerController(_ picker: UIImagePickerController,
                               didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
        picker.dismiss(animated: true)
        guard let a = auftrag else { return }
        let bild = info[.originalImage] as? UIImage
        arbeit.async { [weak self] in
            guard let self = self else { return }
            var ziel: URL?
            if let daten = bild?.jpegData(compressionQuality: 0.85) {
                let url = self.neueDatei("jpg")
                if (try? daten.write(to: url)) != nil { ziel = url }
            }
            self.senden([Gewaehlt(url: ziel, name: "Foto.jpg")], auftrag: a)
        }
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true)
        abbrechen()
    }

    // MARK: - Dateien vorbereiten (auf `arbeit`)

    /// Holt ein Bild aus der Fotomediathek als Datei im eigenen Ordner
    private func bildHolen(_ anbieter: NSItemProvider, nummer: Int) -> Gewaehlt {
        let vorschlag = anbieter.suggestedName ?? ""
        let basis = vorschlag.isEmpty ? "Foto \(nummer + 1)" : vorschlag
        let warten = DispatchSemaphore(value: 0)
        let kopie = Kasten<URL?>(nil)
        anbieter.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { [weak self] url, _ in
            defer { warten.signal() }
            guard let self = self, let url = url else { return }
            // Die Datei gilt nur in diesem Block: in den eigenen Ordner kopieren
            let ziel = self.neueDatei(url.pathExtension)
            if (try? FileManager.default.copyItem(at: url, to: ziel)) != nil { kopie.wert = ziel }
        }
        warten.wait()
        guard let datei = kopie.wert else { return Gewaehlt(url: nil, name: basis) }
        let endung = datei.pathExtension.lowercased()
        if Self.webBilder.contains(endung) { return Gewaehlt(url: datei, name: Self.mitEndung(basis, endung)) }
        defer { try? FileManager.default.removeItem(at: datei) }
        guard let bild = UIImage(contentsOfFile: datei.path),
              let daten = bild.jpegData(compressionQuality: 0.85) else { return Gewaehlt(url: nil, name: basis) }
        let jpeg = neueDatei("jpg")
        guard (try? daten.write(to: jpeg)) != nil else { return Gewaehlt(url: nil, name: basis) }
        return Gewaehlt(url: jpeg, name: Self.mitEndung(basis, "jpg"))
    }

    private func neueDatei(_ endung: String) -> URL {
        try? FileManager.default.createDirectory(at: ordner, withIntermediateDirectories: true)
        let name = UUID().uuidString
        return ordner.appendingPathComponent(endung.isEmpty ? name : "\(name).\(endung)")
    }

    // MARK: - Senden (auf `arbeit`)

    /// Datei um Datei in Stücken an die Web-App; danach sind alle Kopien gelöscht
    private func senden(_ dateien: [Gewaehlt], auftrag a: Auftrag) {
        defer { for d in dateien { if let url = d.url { try? FileManager.default.removeItem(at: url) } } }
        guard schicke(["id": a.id, "art": "start", "anzahl": dateien.count], id: a.id) else { return }
        for (nummer, d) in dateien.enumerated() {
            guard dateiSchicken(d, nummer: nummer, auftrag: a) else { return }
        }
        _ = schicke(["id": a.id, "art": "ende"], id: a.id)
        DispatchQueue.main.async { [weak self] in
            guard let self = self, self.auftrag?.id == a.id else { return }
            self.auftrag = nil
        }
    }

    private func dateiSchicken(_ d: Gewaehlt, nummer: Int, auftrag a: Auftrag) -> Bool {
        let kopf: [String: Any] = ["id": a.id, "datei": nummer, "name": d.name]
        guard let url = d.url, let griff = try? FileHandle(forReadingFrom: url) else {
            return schicke(Self.mit(kopf, "fehler"), id: a.id)
        }
        defer { try? griff.close() }
        let groesse = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        if groesse > a.grenze { return schicke(Self.mit(kopf, "zuGross"), id: a.id) }
        let typ = Self.mime(d.name)
        while true {
            let stueck: Data
            do {
                stueck = try griff.read(upToCount: Self.teilBytes) ?? Data()
            } catch {
                return schicke(Self.mit(kopf, "fehler"), id: a.id)
            }
            let letzter = stueck.count < Self.teilBytes
            var meldung = Self.mit(kopf, "teil")
            meldung["typ"] = typ
            meldung["teil"] = stueck.base64EncodedString()
            meldung["letzter"] = letzter
            guard schicke(meldung, id: a.id) else { return false }
            if letzter { return true }
        }
    }

    /// Wartet, bis die Web-App das Stück hat: sonst stauen sich alle Stücke im Speicher.
    /// false = Auftrag ersetzt, Seite weg oder keine Antwort.
    private func schicke(_ meldung: [String: Any], id: String) -> Bool {
        guard let json = try? JSONSerialization.data(withJSONObject: meldung),
              let text = String(data: json, encoding: .utf8) else { return false }
        let fertig = DispatchSemaphore(value: 0)
        let angekommen = Kasten(false)
        DispatchQueue.main.async { [weak self] in
            guard let self = self, self.auftrag?.id == id, let webView = self.webView else {
                fertig.signal()
                return
            }
            webView.evaluateJavaScript("window.__nativeAuswahl && window.__nativeAuswahl(\(text)), void 0") { _, _ in
                angekommen.wert = true
                fertig.signal()
            }
        }
        return fertig.wait(timeout: .now() + 15) == .success && angekommen.wert
    }

    /// Auf dem Hauptthread, ohne zu warten
    private func meldenJetzt(_ meldung: [String: Any]) {
        guard let json = try? JSONSerialization.data(withJSONObject: meldung),
              let text = String(data: json, encoding: .utf8) else { return }
        webView?.evaluateJavaScript("window.__nativeAuswahl && window.__nativeAuswahl(\(text)), void 0")
    }

    /// Auf dem Hauptthread: nichts gewählt
    private func abbrechen() {
        guard let a = auftrag else { return }
        auftrag = nil
        meldenJetzt(["id": a.id, "art": "ende"])
    }

    // MARK: - Hilfen

    private static func mit(_ kopf: [String: Any], _ art: String) -> [String: Any] {
        var meldung = kopf
        meldung["art"] = art
        return meldung
    }

    private static func rahmen(_ body: [String: Any]) -> CGRect? {
        guard let x = (body["x"] as? NSNumber)?.doubleValue, let y = (body["y"] as? NSNumber)?.doubleValue,
              let b = (body["b"] as? NSNumber)?.doubleValue, let h = (body["h"] as? NSNumber)?.doubleValue else { return nil }
        return CGRect(x: x, y: y, width: max(b, 1), height: max(h, 1))
    }

    /// Name mit Endung; eine alte Bild-Endung fällt weg («IMG_1.HEIC» → «IMG_1.jpg»)
    private static func mitEndung(_ name: String, _ endung: String) -> String {
        let alt = (name as NSString).pathExtension
        let altTyp: UTType? = alt.isEmpty ? nil : UTType(filenameExtension: alt)
        let ohne = (altTyp?.conforms(to: .image) ?? false) ? (name as NSString).deletingPathExtension : name
        return "\(ohne).\(endung)"
    }

    private static func mime(_ name: String) -> String {
        let typ: UTType? = UTType(filenameExtension: (name as NSString).pathExtension)
        return typ?.preferredMIMEType ?? "application/octet-stream"
    }

    /// accept der Web-App («.pdf,.docx,image/*») als Dateiarten für das Fenster
    private static func typen(_ accept: String) -> [UTType] {
        var typen: [UTType] = []
        for roh in accept.split(separator: ",") {
            let teil = roh.trimmingCharacters(in: .whitespaces).lowercased()
            var typ: UTType?
            if teil.hasPrefix(".") {
                typ = UTType(filenameExtension: String(teil.dropFirst()))
            } else if teil == "image/*" {
                typ = .image
            } else if teil == "video/*" {
                typ = .movie
            } else if teil == "audio/*" {
                typ = .audio
            } else if !teil.isEmpty {
                typ = UTType(mimeType: teil)
            }
            if let typ = typ { typen.append(typ) }
        }
        return typen.isEmpty ? [.item] : typen
    }
}

/// Ergebnis aus einem Rückruf auf einem anderen Thread; das Semaphor ordnet Schreiben und Lesen.
/// (Eine erfasste `var` darf ein @Sendable-Rückruf nicht ändern.)
private final class Kasten<T> {
    var wert: T
    init(_ wert: T) { self.wert = wert }
}
