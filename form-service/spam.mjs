// Spam handling. Only the decoy field drops a message, because people cannot see it.
// Everything else just marks the email, so a real enquiry is never lost.

const MIN_FILL_MS = 3_000;
const MAX_LINKS = 2;
const LINK = /https?:\/\/|www\./gi;
const SPAM_PHRASES = /\b(backlinks?|guest posts?|casinos?|viagra|cialis|porn|seo (services?|agency|packages?|experts?)|(first page|rank\w*) (of|on) google)\b/i;

// `subject` is the decoy in RequestForm.astro. Its name must not give it away.
export const isBot = (params) => Boolean(params.get('subject')?.trim());

// Returns why a message looks like spam, or null.
export function suspicion(params) {
  const message = params.get('message') ?? '';
  const identity = `${params.get('name')} ${params.get('company')}`;
  const elapsed = Number(params.get('elapsed') || NaN);

  if (Number.isNaN(elapsed)) return 'no fill time';
  if (elapsed < MIN_FILL_MS) return 'filled in too fast';
  if ((message.match(LINK) ?? []).length > MAX_LINKS) return 'many links';
  if (identity.match(LINK)) return 'link in name or company';
  if (SPAM_PHRASES.test(`${identity} ${message}`)) return 'spam phrase';
  return null;
}
