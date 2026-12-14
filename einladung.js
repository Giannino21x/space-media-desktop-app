// The app's own link (1.0.22): an invitation page in the browser opens the installed app with
//   space-media://einladung?t=<token>
// and the app window loads /einladung?t=<token> of the web app. Nothing else is accepted: one fixed host
// («einladung»), no path, exactly one parameter «t» in the form of the web app's tokens (istToken in
// src/lib/org/einladung.ts: 43 characters of base64url), no user, port or fragment. Anything else is ignored
// silently, the app only comes to the front. The window loads only the app's own origin (main.js), never a host
// from the link. Test builds use their own scheme (the package name, testbau.cjs), so a test app never takes the
// links of the real one. Pure: einladung.test.js.

const SCHEMA = 'space-media';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
// A real link is about 70 characters: a longer argument is never parsed
const MAX_LAENGE = 200;

/** The scheme of this build: the package name (production «space-media», test builds their own). */
function schemaFuer(paketName) {
  return /^[a-z][a-z0-9-]{1,40}$/.test(paketName || '') ? paketName : SCHEMA;
}

/** `space-media://einladung?t=<token>` (also with «/» before «?») → «/einladung?t=<token>», otherwise null. */
function einladungsPfad(link, schema = SCHEMA) {
  if (typeof link !== 'string' || link.length > MAX_LAENGE) return null;
  // the raw text, not a parsed URL: no normalizing («/..», «%61») can turn another link into this one
  const praefix = `${schema}://`;
  if (link.slice(0, praefix.length).toLowerCase() !== praefix) return null;
  const rest = /^einladung\/?\?t=([^&#]*)$/.exec(link.slice(praefix.length));
  if (!rest || !TOKEN.test(rest[1])) return null;
  return `/einladung?t=${encodeURIComponent(rest[1])}`;
}

/**
 * The first argument that is a link of this scheme (Windows hands it to the exe, also to a running app through the
 * second start), as the path to load; null when there is none or it is not an accepted invitation.
 */
function einladungAusArgv(argv, schema = SCHEMA) {
  if (!Array.isArray(argv)) return null;
  const praefix = `${schema}:`;
  const link = argv.find((a) => typeof a === 'string' && a.slice(0, praefix.length).toLowerCase() === praefix);
  return link ? einladungsPfad(link, schema) : null;
}

module.exports = { SCHEMA, schemaFuer, einladungsPfad, einladungAusArgv };
