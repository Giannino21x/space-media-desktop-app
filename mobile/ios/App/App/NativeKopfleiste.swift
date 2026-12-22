import UIKit

/// Kopfleiste oben in echtem Liquid Glass (ab 1.0.6, Build 4): Zurück als
/// Glas-Kreis links, bis zu zwei Symbol-Knöpfe rechts in einer Glas-Kapsel —
/// beides in einem UIGlassContainerEffect, so verschmelzen die Formen wie in
/// Apples Apps. Der grosse Titel bleibt in der Web-Seite.
///
/// Ab 1.0.13 dazu die Pille in der Mitte des Chat-Kopfs (KopfPille unten): Bild, Name, Zustand, Pfeil.
///
///   kopf: {zurueck?: {label}, knoepfe: [{id, symbol, label, aus?}], mitte?: {…}} | null
///   Tipp: window.__nativeKopf('zurueck' | 'mitte' | id)  (NativeChromeViewController)
///   Flag: html[data-native-kopf="1"], für die Pille html[data-native-kopf-mitte="1"] — nur ab iOS 26 gesetzt.
///   Gegenstück: src/lib/mobile/native-kopfleiste.ts im Web-Repo.
final class NativeKopfleiste: UIView {

    struct Knopf: Equatable {
        let id: String
        let symbol: String
        let label: String
        let aus: Bool
    }

    /// Die Pille in der Mitte; die Web-App blendet ihre eigene nur aus, wenn sie diese hier schickt
    struct Mitte: Equatable {
        var name: String
        var zustand: String?
        /// Farbe des Zustands («Arbeitet …»); nil = Schriftfarbe von iOS, etwas zurückgenommen
        var zustandFarbe: UIColor?
        /// Porträt als Daten-URL; fehlt es, bleibt sein Platz frei, solange `platz` steht
        var bild: String?
        var ring: UIColor?
        var platz: Bool
        /// SF Symbol statt des Porträts (Kundengespräch)
        var symbol: String?
        var label: String
        var tippbar: Bool
        var aus: Bool
        /// Der Bot steht noch nicht fest: ruhige Formen statt eines Namens
        var wartet: Bool
    }

    struct Inhalt: Equatable {
        /// Beschriftung für VoiceOver («Zurück zu Dokumente»); nil = kein Zurück
        var zurueck: String?
        var knoepfe: [Knopf]
        var mitte: Mitte?
    }

    var onTipp: ((String) -> Void)?
    private(set) var inhalt: Inhalt?

    private let behaelter = UIVisualEffectView(effect: nil)
    private var zurueckKnopf: UIButton?
    private var rechtsGlas: UIVisualEffectView?
    private var pille: KopfPille?
    private var hell = false

    override init(frame: CGRect) {
        super.init(frame: frame)
        aufbauen()
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        aufbauen()
    }

    private func aufbauen() {
        backgroundColor = .clear
        if #available(iOS 26.0, *) {
            let container = UIGlassContainerEffect()
            container.spacing = 20
            behaelter.effect = container
        }
        behaelter.translatesAutoresizingMaskIntoConstraints = false
        addSubview(behaelter)
        NSLayoutConstraint.activate([
            behaelter.topAnchor.constraint(equalTo: topAnchor),
            behaelter.bottomAnchor.constraint(equalTo: bottomAnchor),
            behaelter.leadingAnchor.constraint(equalTo: leadingAnchor),
            behaelter.trailingAnchor.constraint(equalTo: trailingAnchor),
        ])
    }

    /// Nur Knöpfe nehmen Berührungen an — die Fläche dazwischen gehört der Seite
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        guard let treffer = super.hitTest(point, with: event) else { return nil }
        var knoten: UIView? = treffer
        while let aktuell = knoten {
            if aktuell is UIControl { return treffer }
            if aktuell === self { break }
            knoten = aktuell.superview
        }
        return nil
    }

    /// Neuer Inhalt oder neues Theme: Knöpfe neu bauen
    func setze(_ neu: Inhalt, hell neuHell: Bool) {
        overrideUserInterfaceStyle = neuHell ? .light : .dark
        guard neu != inhalt || neuHell != hell else { return }
        let alt = inhalt
        let themaNeu = neuHell != hell
        inhalt = neu
        hell = neuHell
        setzeMitte(neu.mitte)
        // Nur die Pille anders (Zustand, Bot): die Knöpfe bleiben stehen
        if let alt, !themaNeu, alt.zurueck == neu.zurueck, alt.knoepfe == neu.knoepfe { return }
        zurueckKnopf?.removeFromSuperview()
        rechtsGlas?.removeFromSuperview()
        zurueckKnopf = nil
        rechtsGlas = nil
        let flaeche = behaelter.contentView

        if let ziel = neu.zurueck {
            let knopf = glasKnopf(symbol: "chevron.backward", gewicht: .semibold)
            knopf.accessibilityLabel = "Zurück zu \(ziel)"
            knopf.addAction(UIAction { [weak self] _ in
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                self?.onTipp?("zurueck")
            }, for: .touchUpInside)
            flaeche.addSubview(knopf)
            NSLayoutConstraint.activate([
                knopf.leadingAnchor.constraint(equalTo: flaeche.leadingAnchor),
                knopf.centerYAnchor.constraint(equalTo: flaeche.centerYAnchor),
                knopf.widthAnchor.constraint(equalToConstant: 44),
                knopf.heightAnchor.constraint(equalToConstant: 44),
            ])
            zurueckKnopf = knopf
        }

        let rechts = Array(neu.knoepfe.prefix(2))
        guard !rechts.isEmpty else { return }
        let glas = UIVisualEffectView(effect: nil)
        glas.translatesAutoresizingMaskIntoConstraints = false
        if #available(iOS 26.0, *) {
            let effekt = UIGlassEffect(style: .regular)
            effekt.isInteractive = true
            glas.effect = effekt
            glas.cornerConfiguration = .capsule()
        } else {
            glas.effect = UIBlurEffect(style: .systemChromeMaterial)
            glas.layer.cornerRadius = 22
            glas.layer.cornerCurve = .continuous
            glas.clipsToBounds = true
        }
        let reihe = UIStackView()
        reihe.axis = .horizontal
        reihe.spacing = 0
        reihe.translatesAutoresizingMaskIntoConstraints = false
        for k in rechts {
            var config = UIButton.Configuration.plain()
            config.image = UIImage(
                systemName: k.symbol,
                withConfiguration: UIImage.SymbolConfiguration(pointSize: 17, weight: .medium))
            config.baseForegroundColor = .label
            config.contentInsets = .zero
            let knopf = UIButton(configuration: config)
            knopf.accessibilityLabel = k.label
            knopf.isEnabled = !k.aus
            knopf.translatesAutoresizingMaskIntoConstraints = false
            knopf.widthAnchor.constraint(equalToConstant: 44).isActive = true
            knopf.heightAnchor.constraint(equalToConstant: 44).isActive = true
            let id = k.id
            knopf.addAction(UIAction { [weak self] _ in
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                self?.onTipp?(id)
            }, for: .touchUpInside)
            reihe.addArrangedSubview(knopf)
        }
        // Knöpfe im contentView des Glases, sonst fallen Tipps zur Web-Seite durch
        glas.contentView.addSubview(reihe)
        flaeche.addSubview(glas)
        NSLayoutConstraint.activate([
            reihe.topAnchor.constraint(equalTo: glas.contentView.topAnchor),
            reihe.bottomAnchor.constraint(equalTo: glas.contentView.bottomAnchor),
            reihe.leadingAnchor.constraint(equalTo: glas.contentView.leadingAnchor, constant: rechts.count > 1 ? 4 : 0),
            reihe.trailingAnchor.constraint(equalTo: glas.contentView.trailingAnchor, constant: rechts.count > 1 ? -4 : 0),
            glas.trailingAnchor.constraint(equalTo: flaeche.trailingAnchor),
            glas.centerYAnchor.constraint(equalTo: flaeche.centerYAnchor),
            glas.heightAnchor.constraint(equalToConstant: 44),
        ])
        rechtsGlas = glas
    }

    /// Die Pille bleibt dieselbe Ansicht, nur ihr Inhalt wechselt: VoiceOver behält den Fokus, das Glas flackert nicht
    private func setzeMitte(_ mitte: Mitte?) {
        guard #available(iOS 26.0, *), let mitte else {
            pille?.removeFromSuperview()
            pille = nil
            return
        }
        if pille == nil {
            let neu = KopfPille()
            neu.onTipp = { [weak self] in
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                self?.onTipp?("mitte")
            }
            let flaeche = behaelter.contentView
            flaeche.addSubview(neu)
            NSLayoutConstraint.activate([
                neu.centerXAnchor.constraint(equalTo: flaeche.centerXAnchor),
                neu.centerYAnchor.constraint(equalTo: flaeche.centerYAnchor),
                neu.heightAnchor.constraint(equalToConstant: 44),
                neu.widthAnchor.constraint(lessThanOrEqualToConstant: KopfPille.hoechstbreite),
                // 44 pt Knopf und 20 pt Luft: näher als `spacing` flössen die Glasformen ineinander
                neu.leadingAnchor.constraint(greaterThanOrEqualTo: flaeche.leadingAnchor, constant: 64),
                neu.trailingAnchor.constraint(lessThanOrEqualTo: flaeche.trailingAnchor, constant: -64),
            ])
            pille = neu
        }
        pille?.setze(mitte)
    }

    /// Ein runder Glas-Knopf mit SF Symbol (iOS 26: Apples .glass())
    private func glasKnopf(symbol: String, gewicht: UIImage.SymbolWeight) -> UIButton {
        var config: UIButton.Configuration
        if #available(iOS 26.0, *) {
            config = .glass()
        } else {
            config = .gray()
        }
        config.cornerStyle = .capsule
        config.image = UIImage(
            systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 17, weight: gewicht))
        config.baseForegroundColor = .label
        config.contentInsets = .zero
        let knopf = UIButton(configuration: config)
        knopf.translatesAutoresizingMaskIntoConstraints = false
        return knopf
    }
}

/// Die Pille in der Mitte des Chat-Kopfs: eine Kapsel aus Apples Liquid Glass (dasselbe UIGlassEffect wie «Neuer Chat»),
/// darin Bild 30, Name 16 halbfett, Zustand 13 und Pfeil, Masse wie die Web-Pille (chat-kopf-geruest.css).
/// «Transparenz reduzieren» und «Kontrast erhöhen» übernimmt das Glas von iOS, die Schrift nimmt Apples Farben.
final class KopfPille: UIVisualEffectView {
    static let hoechstbreite: CGFloat = 230
    private static let bildGroesse: CGFloat = 30
    /// Ring 1,5 pt breit, 1,5 pt Luft zum Bild (BotRing der Web-App)
    private static let ringBreite: CGFloat = 1.5
    /// Zustand und Pfeil: `.secondaryLabel` ist auf hellem Glas zu blass (unter 4,5:1)
    private static let zweiteFarbe = UIColor.label.withAlphaComponent(0.75)

    var onTipp: (() -> Void)?

    private let knopf = UIButton(type: .custom)
    private let bildPlatz = UIView()
    private let bildAnsicht = UIImageView()
    private let symbolAnsicht = UIImageView()
    private let ring = CAShapeLayer()
    private let nameLabel = UILabel()
    private let zustandLabel = UILabel()
    private let pfeil = UIImageView()
    private let warteBalken = UIView()
    private let texte = UIStackView()
    private let reihe = UIStackView()
    private var ringFarbe: UIColor?
    private var bildText: String?
    /// Gesperrt oder nur Text: die Pille nimmt den Tipp trotzdem an, sonst träfe er die Nachricht darunter
    private var aktiv = false

    init() {
        super.init(effect: nil)
        translatesAutoresizingMaskIntoConstraints = false
        if #available(iOS 26.0, *) {
            let glas = UIGlassEffect(style: .regular)
            glas.isInteractive = true
            effect = glas
            cornerConfiguration = .capsule()
        }
        aufbauen()
    }

    required init?(coder: NSCoder) { fatalError("nur im Code") }

    private func aufbauen() {
        let mass = Self.bildGroesse
        let mitteBild = CGPoint(x: mass / 2, y: mass / 2)
        ring.path = UIBezierPath(
            arcCenter: mitteBild, radius: mass / 2 + Self.ringBreite * 1.5, startAngle: 0, endAngle: 2 * .pi,
            clockwise: true).cgPath
        ring.fillColor = nil
        ring.lineWidth = Self.ringBreite
        bildPlatz.layer.addSublayer(ring)
        bildAnsicht.contentMode = .scaleAspectFill
        bildAnsicht.layer.cornerRadius = mass / 2
        bildAnsicht.clipsToBounds = true
        symbolAnsicht.contentMode = .center
        symbolAnsicht.tintColor = .label
        for ansicht in [bildAnsicht, symbolAnsicht] {
            ansicht.frame = CGRect(x: 0, y: 0, width: mass, height: mass)
            bildPlatz.addSubview(ansicht)
        }

        nameLabel.font = .systemFont(ofSize: 16, weight: .semibold)
        nameLabel.textColor = .label
        zustandLabel.font = .systemFont(ofSize: 13, weight: .medium)
        for label in [nameLabel, zustandLabel] {
            label.lineBreakMode = .byTruncatingTail
            // Der längere Text bestimmt die Breite; nur die Grenzen der Pille (Pflicht) kürzen ihn
            label.setContentCompressionResistancePriority(UILayoutPriority(999), for: .horizontal)
        }
        texte.axis = .vertical
        texte.alignment = .leading
        texte.addArrangedSubview(nameLabel)
        texte.addArrangedSubview(zustandLabel)

        warteBalken.backgroundColor = .quaternaryLabel
        warteBalken.layer.cornerRadius = 6

        pfeil.image = UIImage(
            systemName: "chevron.down", withConfiguration: UIImage.SymbolConfiguration(pointSize: 11, weight: .semibold))
        pfeil.tintColor = Self.zweiteFarbe
        pfeil.contentMode = .center
        pfeil.setContentCompressionResistancePriority(.required, for: .horizontal)
        pfeil.setContentHuggingPriority(.required, for: .horizontal)

        reihe.axis = .horizontal
        reihe.alignment = .center
        reihe.spacing = 8
        reihe.isUserInteractionEnabled = false
        reihe.translatesAutoresizingMaskIntoConstraints = false
        for teil in [bildPlatz, warteBalken, texte, pfeil] { reihe.addArrangedSubview(teil) }

        // Der Knopf liegt im contentView des Glases, sonst fallen Tipps zur Web-Seite durch
        knopf.translatesAutoresizingMaskIntoConstraints = false
        knopf.addAction(UIAction { [weak self] _ in
            guard let self, self.aktiv else { return }
            self.onTipp?()
        }, for: .touchUpInside)
        knopf.addSubview(reihe)
        contentView.addSubview(knopf)
        NSLayoutConstraint.activate([
            knopf.topAnchor.constraint(equalTo: contentView.topAnchor),
            knopf.bottomAnchor.constraint(equalTo: contentView.bottomAnchor),
            knopf.leadingAnchor.constraint(equalTo: contentView.leadingAnchor),
            knopf.trailingAnchor.constraint(equalTo: contentView.trailingAnchor),
            reihe.leadingAnchor.constraint(equalTo: knopf.leadingAnchor, constant: 7),
            reihe.trailingAnchor.constraint(equalTo: knopf.trailingAnchor, constant: -14),
            reihe.centerYAnchor.constraint(equalTo: knopf.centerYAnchor),
            bildPlatz.widthAnchor.constraint(equalToConstant: mass),
            bildPlatz.heightAnchor.constraint(equalToConstant: mass),
            warteBalken.widthAnchor.constraint(equalToConstant: 72),
            warteBalken.heightAnchor.constraint(equalToConstant: 12),
        ])
    }

    func setze(_ m: NativeKopfleiste.Mitte) {
        nameLabel.text = m.name
        zustandLabel.text = m.zustand
        zustandLabel.textColor = m.zustandFarbe ?? Self.zweiteFarbe
        zustandLabel.isHidden = m.zustand == nil
        texte.isHidden = m.wartet
        warteBalken.isHidden = !m.wartet
        pfeil.isHidden = !m.tippbar || m.wartet

        if m.bild != bildText {
            bildText = m.bild
            bildAnsicht.image = m.bild.flatMap(Self.bild(aus:))
        }
        symbolAnsicht.image = m.symbol.flatMap {
            UIImage(systemName: $0, withConfiguration: UIImage.SymbolConfiguration(pointSize: 15, weight: .medium))
        }
        bildPlatz.isHidden = !(m.ring != nil || m.platz || m.wartet || symbolAnsicht.image != nil)
        // Solange das Bild fehlt: dieselbe ruhige Scheibe wie in der Web-App
        bildAnsicht.backgroundColor = bildAnsicht.image == nil && symbolAnsicht.image == nil ? .quaternaryLabel : .clear
        ringFarbe = m.ring
        ringMalen()

        aktiv = m.tippbar && !m.aus
        knopf.isAccessibilityElement = true
        knopf.accessibilityLabel = m.label
        knopf.accessibilityTraits = m.tippbar ? (m.aus ? [.button, .notEnabled] : .button) : .staticText
    }

    private func ringMalen() {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        ring.strokeColor = ringFarbe?.cgColor
        CATransaction.commit()
    }

    /// Nur Bilddaten, die die Seite selbst mitschickt, nie eine Adresse
    private static func bild(aus text: String) -> UIImage? {
        guard text.hasPrefix("data:image/"), let komma = text.range(of: ";base64,"),
              let daten = Data(base64Encoded: String(text[komma.upperBound...])) else { return nil }
        return UIImage(data: daten)
    }
}
