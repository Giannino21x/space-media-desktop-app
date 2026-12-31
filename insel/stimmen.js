// The voice of a bot, 1:1 from the web repo (lib/team/sprecher.ts and `stimmeDesBots` in lib/ai/stimmen.ts): at the island
// a bot speaks with the voice it has in the chat. Change both together. An id the server no longer knows is harmless: it
// speaks with its default voice then.
const CHEF_SPRECHER = 'TkdZIL3wb66JqM3JPjal';
const SPRECHER = {
  protokoll: 'r8MyP4qUsq5WFFSkPdfV',
  postfach: 'fzqS9sNPYJhLlhsfDm0l',
  offerten: 'Cqbq4nsuUe1we6J45miU',
  bericht: 'Fghah4fztZORbiKfIGAs',
  maengel: 'Ay1WwRHxUsu3hEeAp8JZ',
  normen: 'oNs4CSS4LR7hEoEykuS5',
  archie: 'oae6GCCzwoEbfc5FHdEu',
  finanzen: 'rKiu7lQ4c5P3az3745s3',
  hr: '4yZGYlR0JpmqiCxBgPi5',
  empfang: 'HKUbFf0kZdG11lOEhRi2',
  termine: '2HRQZj4BjKZ0bVgy6Ikf',
  berichte: '7eVMgwCnXydb3CikjV7a',
  befunde: 'E13qNLHLLuVPKQvesCoy',
  kostengutsprache: 'NBqeXKdZHweef6y0B67V',
  vorschriften: 'TIKjTeWOFujJEvXK1qIU',
};
const NACHFOLGER = { archiv: 'archie' };

const eigen = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

/** `bot` as GET /api/team gives it; 'standard' = the server's default */
function stimmeDesBots(bot) {
  if (!bot) return 'standard';
  const id = String(bot.templateId || '');
  return eigen(SPRECHER, id) || eigen(SPRECHER, eigen(NACHFOLGER, id) || '') || (bot.isDefault || id === 'space' ? CHEF_SPRECHER : 'standard');
}

module.exports = { stimmeDesBots };
