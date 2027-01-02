// Decides what counts as spam.
// Only the decoy field drops a message, because people cannot see that field.
// Every other sign just marks the email, so a real enquiry is never lost.

const MIN_SECONDS_TO_FILL_IN = 3;
const MAX_LINKS_IN_MESSAGE = 2;
const LINK_PATTERN = /https?:\/\/|www\./gi;
const SPAM_PHRASES = [
  /\bbacklinks?\b/i,
  /\bguest posts?\b/i,
  /\bcasinos?\b/i,
  /\b(viagra|cialis|porn)\b/i,
  /\bseo (services?|agency|packages?|experts?)\b/i,
  /\b(first page|rank\w*) (of|on) google\b/i,
];

// `subject` is the decoy in RequestForm.astro. The name must not give it away.
export function isDecoyFilled(params) {
  return (params.get('subject') ?? '').trim() !== '';
}

// Returns why a message looks like spam, or null if it looks fine.
export function findSpamReason(params) {
  const message = params.get('message') ?? '';
  const nameAndCompany = `${params.get('name')} ${params.get('company')}`;

  // The website always sends this, so a bot that skips the page leaves it out.
  const elapsedMs = Number.parseInt(params.get('elapsed'), 10);
  if (Number.isNaN(elapsedMs)) return 'not sent from the page';
  if (elapsedMs < MIN_SECONDS_TO_FILL_IN * 1000) return 'filled in too fast';

  if (countLinks(message) > MAX_LINKS_IN_MESSAGE) return 'many links';
  if (countLinks(nameAndCompany) > 0) return 'link in name or company';

  const allText = `${nameAndCompany} ${message}`;
  if (SPAM_PHRASES.some((phrase) => phrase.test(allText))) return 'spam phrase';
  return null;
}

function countLinks(text) {
  return (text.match(LINK_PATTERN) ?? []).length;
}
