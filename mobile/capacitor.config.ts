import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ch.spacemedia.app',
  appName: 'SPACE Media Engine',
  webDir: 'www',
  server: {
    /* Nur Zweig Giannino21x/testflight-tunnel (Version 99.x): Handy-Vorschau auf dem Staging-Deployment
       von dev bei Vercel (Domain an den Zweig dev gebunden, wandert mit jedem Merge mit; Entscheid Chief
       16.12.2026). Nur TestFlight, nur interne Tester, nie zur Store-Prüfung.
       Die Store-Fassung lädt https://app.space-media.ch. */
    url: 'https://sme-testflight-redesign.vercel.app',
    cleartext: false,
    androidScheme: 'https',
  },
  ios: {
    /* 'never': die Web-App handhabt Safe-Areas selbst (viewport-fit=cover +
       env(safe-area-inset-*)). 'always' hat den Bottom-Inset doppelt
       angewendet → sichtbarer Rand unter der App. */
    contentInset: 'never',
    backgroundColor: '#04070d',
    scheme: 'SPACE Media',
  },
  android: {
    backgroundColor: '#04070d',
    allowMixedContent: false,
  },
  plugins: {
    /* @capacitor/keyboard ist NUR für setAccessoryBarVisible(false) drin
       (die Web-App ruft es auf — versteckt die ∧∨✓-Leiste über der iOS-
       Tastatur). resize 'none': die Web-App handhabt den Keyboard-Offset
       selbst via visualViewport (useVisualViewportOffset) — der native
       Resize-Modus würde das doppelt anwenden. */
    Keyboard: {
      resize: 'none',
      /* Android only: ab Android 15 (Edge-to-Edge) greift adjustResize im
         Manifest nicht mehr von selbst — das Plugin verkleinert den
         WebView-Content beim Einblenden der Tastatur explizit. Ohne das
         legt sich die Tastatur über den Composer, der Viewport meldet
         keine Änderung, und man sieht nicht, was man tippt. */
      resizeOnFullScreen: true,
    },
  },
  /* @capacitor/status-bar & splash-screen sind nicht installiert;
     Statusbar-Styling läuft nativ (Info.plist / styles.xml),
     der Launch-Screen über die nativen Themes. */
};

export default config;
