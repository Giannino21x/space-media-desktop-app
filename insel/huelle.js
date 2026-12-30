// A turn in the cloud belongs to the app that started it: the main process draws a value per turn and gives the page only the
// hash of it (web repo lib/gesehen/huelle.ts). The server's slips carry a seal over that hash, and it takes and gives something
// only with the value itself, which stands in no message to the page and in no log.
const crypto = require('crypto');

/** The server's slip for one turn: row, half of the key, seal */
const SCHEIN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[\w-]{22}\.[\w-]{43}$/;

const neuerWert = () => crypto.randomBytes(32).toString('base64url');
/** What the page gets */
const huelleVon = (wert) => crypto.createHash('sha256').update(wert).digest('hex');

module.exports = { SCHEIN, huelleVon, neuerWert };
