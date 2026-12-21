// electron-builder afterPack: the name the Mac shows for the app. The bundle keeps its file name «SPACE Media Engine.app»
// (build.executableName): Squirrel.Mac renames an installed bundle when CFBundleExecutable changes, and Dock entries and
// the person's shortcuts point to that path. Finder, Dock, Launchpad and the permission prompts show
// CFBundleDisplayName from InfoPlist.strings instead, as long as Info.plist repeats the file name there and sets
// LSHasLocalizedDisplayName (build.mac.extendInfo). Every language folder Electron ships gets the string, otherwise a
// Mac in that language falls back to the file name. Runs before signing, so the signature covers it.
// CFBundleName stays out of these files: Electron finds its helper apps by that name.
const fs = require('fs');
const path = require('path');

module.exports = async ({ electronPlatformName, appOutDir, packager }) => {
  if (electronPlatformName !== 'darwin') return;
  const res = path.join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents', 'Resources');
  const sprachen = fs.readdirSync(res).filter((n) => n.endsWith('.lproj'));
  if (!sprachen.includes('en.lproj') || !sprachen.includes('de.lproj')) throw new Error(`mac-name: en.lproj or de.lproj missing in ${res}`);
  for (const n of sprachen) {
    fs.writeFileSync(path.join(res, n, 'InfoPlist.strings'), `"CFBundleDisplayName" = "${packager.appInfo.productName}";\n`);
  }
};
