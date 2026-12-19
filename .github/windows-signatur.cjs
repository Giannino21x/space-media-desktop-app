// electron-builder config for windows-release.yml when it signs: the app's own build config from package.json plus
// win.azureSignOptions for Azure Artifact Signing (formerly Trusted Signing). Every name comes from the environment
// (repository variables), never from this file, because only the Azure portal shows them.
// publisherName goes into app-update.yml of the signed app; from then on electron-updater installs an update only
// if its signature is valid and its certificate subject matches this name (CN, or every part of a full DN).
// Not in package.json on purpose: electron-builder 26 signs with Azure as soon as win.azureSignOptions is set, and
// without AZURE_TENANT_ID, AZURE_CLIENT_ID and a secret it stops the build (WindowsSignAzureManager.initialize).
// That would break every unsigned build: `npm run build:win`, build.yml and the installer probe (testbau.cjs).
// Use: npx electron-builder --win --config .github/windows-signatur.cjs --publish never
// with AZURE_SIGNING_ENDPOINT, AZURE_SIGNING_ACCOUNT, AZURE_SIGNING_PROFILE, WINDOWS_PUBLISHER_NAME and the secrets
// AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET in the environment.
const pkg = require('../package.json');

const NOETIG = ['AZURE_SIGNING_ENDPOINT', 'AZURE_SIGNING_ACCOUNT', 'AZURE_SIGNING_PROFILE', 'WINDOWS_PUBLISHER_NAME'];
const fehlt = NOETIG.filter((name) => !process.env[name]);
if (fehlt.length) throw new Error(`Signing needs these environment variables: ${fehlt.join(', ')}`);

const b = JSON.parse(JSON.stringify(pkg.build));

module.exports = {
  ...b,
  win: {
    ...b.win,
    azureSignOptions: {
      publisherName: process.env.WINDOWS_PUBLISHER_NAME,
      endpoint: process.env.AZURE_SIGNING_ENDPOINT,
      codeSigningAccountName: process.env.AZURE_SIGNING_ACCOUNT,
      certificateProfileName: process.env.AZURE_SIGNING_PROFILE,
    },
  },
};
