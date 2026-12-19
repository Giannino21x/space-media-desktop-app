// Checks a signed Windows build the way an installed app checks its next update (windows-release.yml): the
// publisherName that the build wrote into app-update.yml must be the one from WINDOWS_PUBLISHER_NAME, and
// electron-updater's own verifySignature (Get-AuthenticodeSignature, status Valid, subject against publisherName)
// must accept every given file. A wrong name in a shipped app would make it refuse every later update.
// Use: node .github/windows-signatur-pruefen.cjs <dist/win-unpacked/resources/app-update.yml> <file.exe>...
const fs = require('fs');
const yaml = require('js-yaml');
const { verifySignature } = require('electron-updater/out/windowsExecutableCodeSignatureVerifier');

async function main() {
  const [appUpdateYml, ...dateien] = process.argv.slice(2);
  if (!appUpdateYml || !dateien.length) throw new Error('usage: windows-signatur-pruefen.cjs <app-update.yml> <file.exe>...');

  const config = yaml.load(fs.readFileSync(appUpdateYml, 'utf8'));
  const namen = config.publisherName == null ? [] : [].concat(config.publisherName);
  console.log(`app-update.yml publisherName: ${JSON.stringify(namen)}`);
  if (!namen.length) throw new Error('app-update.yml has no publisherName: the app would install unsigned updates');
  const erwartet = process.env.WINDOWS_PUBLISHER_NAME;
  if (erwartet && !namen.includes(erwartet)) throw new Error(`app-update.yml does not name WINDOWS_PUBLISHER_NAME (${erwartet})`);

  const logger = { info: (m) => console.log(m), warn: (m) => console.log(`warn: ${m}`), error: (m) => console.log(`error: ${m}`) };
  let fehler = 0;
  for (const datei of dateien) {
    const ergebnis = await verifySignature(namen, datei, logger);
    if (ergebnis == null) {
      console.log(`OK (electron-updater accepts it): ${datei}`);
    } else {
      fehler += 1;
      console.log(`REFUSED by electron-updater: ${datei}\n${ergebnis}`);
    }
  }
  if (fehler) process.exit(1);
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
