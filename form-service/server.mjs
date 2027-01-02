// Receives the website's request form and forwards it by email through Brevo.
// No dependencies and no storage: enquiries exist only in the email that is sent.
import { createServer } from 'node:http';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { buildEmail } from './email.mjs';
import { isBot, suspicion } from './spam.mjs';

const MAX_BODY_BYTES = 20_000;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_CLIENT = 5;
const MAX_TOTAL = 50;
// Brevo's free plan allows 300 emails a day. Stop well before that.
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_EMAILS_PER_DAY = 100;
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

// name: [required, maximum length]
const FIELDS = {
  name: [true, 200],
  company: [true, 200],
  email: [true, 254],
  organisation_type: [true, 60],
  interest: [true, 60],
  message: [false, 5000],
  language: [false, 5],
};

export function parseSubmission(params) {
  const values = {};
  for (const [field, [required, maxLength]] of Object.entries(FIELDS)) {
    const value = (params.get(field) ?? '').trim();
    if ((required && !value) || value.length > maxLength) return { error: field };
    values[field] = value;
  }
  if (!EMAIL.test(values.email)) return { error: 'email' };
  if (params.get('nda_interest') !== 'yes') return { error: 'nda_interest' };
  return { values };
}

// Keeps full visitor addresses out of the logs: ada@example.com -> a***@example.com
export function maskEmail(email) {
  if (!EMAIL.test(email)) return 'an invalid address';
  return `${email[0]}***${email.slice(email.lastIndexOf('@'))}`;
}

// Brevo's message explains account problems, such as a wrong key or a blocked server.
// Other messages can quote the enquiry, so only their short error code is logged.
async function rejectionReason(result) {
  const { code, message } = await result.json().catch(() => ({}));
  const reason = [401, 403].includes(result.status) ? message : code;
  return String(reason ?? 'no reason given').replace(/\s+/g, ' ').slice(0, 200);
}

export function createRateLimiter({ windowMs, maxTotal, maxPerClient = Infinity, now = Date.now }) {
  let windowStart = now();
  let total = 0;
  let clients = new Map();
  return (client) => {
    if (now() - windowStart > windowMs) {
      windowStart = now();
      total = 0;
      clients = new Map();
    }
    const count = (clients.get(client) ?? 0) + 1;
    if (count > maxPerClient || total >= maxTotal) return false;
    clients.set(client, count);
    total += 1;
    return true;
  };
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function createApp({ apiKey, from, to, allowedOrigins, fetchImpl = fetch }) {
  const allowRequest = createRateLimiter({ windowMs: WINDOW_MS, maxTotal: MAX_TOTAL, maxPerClient: MAX_PER_CLIENT });
  const allowEmail = createRateLimiter({ windowMs: DAY_MS, maxTotal: MAX_EMAILS_PER_DAY });

  return createServer(async (request, response) => {
    const origin = request.headers.origin;
    const originAllowed = allowedOrigins.includes(origin);
    const reply = (status, data) => {
      const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' };
      if (originAllowed) headers['Access-Control-Allow-Origin'] = origin;
      response.writeHead(status, headers).end(JSON.stringify(data));
    };

    try {
      if (request.method === 'GET' && request.url === '/health') return reply(200, { ok: true });
      if (request.method !== 'POST' || request.url !== '/submit') return reply(404, { ok: false });
      if (!originAllowed) return reply(403, { ok: false });

      const body = await readBody(request);
      if (body === null) return reply(413, { ok: false });

      // Bots get the normal success answer, after a normal delay, so they learn nothing.
      // This comes before the limits, so bots cannot use them up for real visitors.
      const params = new URLSearchParams(body);
      if (isBot(params)) {
        console.log(`Spam dropped: decoy field filled in, from ${maskEmail(params.get('email') ?? '')}`);
        await setTimeout(300 + Math.random() * 600);
        return reply(200, { ok: true });
      }

      const client = String(request.headers['x-forwarded-for'] ?? request.socket.remoteAddress).split(',')[0].trim();
      if (!allowRequest(client)) {
        console.error('Enquiry refused: too many requests');
        return reply(429, { ok: false });
      }

      const submission = parseSubmission(params);
      if (submission.error) return reply(400, { ok: false, field: submission.error });
      if (!allowEmail('all')) {
        console.error(`Enquiry refused: daily limit of ${MAX_EMAILS_PER_DAY} emails reached`);
        return reply(429, { ok: false });
      }
      const spamReason = suspicion(params);

      const result = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(buildEmail(submission.values, { from, to, possibleSpam: Boolean(spamReason) })),
        signal: AbortSignal.timeout(15_000),
      });
      if (!result.ok) {
        console.error(`Brevo rejected the email with status ${result.status}: ${await rejectionReason(result)}`);
        return reply(502, { ok: false });
      }
      // The message ID finds the full email in Brevo's own logs.
      const { messageId = 'unknown' } = await result.json().catch(() => ({}));
      console.log(`Enquiry sent: from ${maskEmail(submission.values.email)}, Brevo ID ${messageId}${spamReason ? `, marked as possible spam: ${spamReason}` : ''}`);
      return reply(200, { ok: true });
    } catch (error) {
      console.error(`Request failed: ${error.name}`);
      if (!response.headersSent) reply(500, { ok: false });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { BREVO_API_KEY, CONTACT_FROM, CONTACT_TO, ALLOWED_ORIGINS, PORT = '10000' } = process.env;
  const missing = Object.entries({ BREVO_API_KEY, CONTACT_FROM, CONTACT_TO, ALLOWED_ORIGINS })
    .filter(([, value]) => !value)
    .map(([key]) => key);
  if (missing.length) {
    console.error(`Missing environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }
  createApp({
    apiKey: BREVO_API_KEY,
    from: CONTACT_FROM,
    to: CONTACT_TO,
    allowedOrigins: ALLOWED_ORIGINS.split(',').map((value) => value.trim()),
  }).listen(Number(PORT), '0.0.0.0', () => console.log(`Form service listening on ${PORT}`));
}
