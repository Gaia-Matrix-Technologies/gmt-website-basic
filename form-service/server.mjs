// Receives the website's request form and forwards it by email through Brevo.
// No dependencies and no storage: enquiries exist only in the email that is sent.
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const MAX_BODY_BYTES = 20_000;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_CLIENT = 5;
const MAX_TOTAL = 50;

// name: [label, required, maximum length]
const FIELDS = {
  name: ['Name', true, 200],
  company: ['Company', true, 200],
  email: ['Email', true, 254],
  organisation_type: ['Organisation type', true, 60],
  interest: ['Area of interest', true, 60],
  message: ['Message', false, 5000],
  language: ['Website language', false, 5],
};

export function parseSubmission(body) {
  const params = new URLSearchParams(body);
  const values = {};
  for (const [field, [, required, maxLength]] of Object.entries(FIELDS)) {
    const value = (params.get(field) ?? '').trim();
    if ((required && !value) || value.length > maxLength) return { error: field };
    values[field] = value;
  }
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(values.email)) return { error: 'email' };
  if (params.get('nda_interest') !== 'yes') return { error: 'nda_interest' };
  return { values, isSpam: Boolean(params.get('bot-field')) };
}

export function buildEmail(values, { from, to }) {
  const oneLine = (text) => text.replace(/\s+/g, ' ');
  return {
    sender: { name: 'GMT Website', email: from },
    to: [{ email: to }],
    replyTo: { email: values.email, name: oneLine(values.name) },
    subject: `Website enquiry: ${oneLine(values.name)}, ${oneLine(values.company)}`,
    textContent: Object.entries(FIELDS)
      .map(([field, [label]]) => `${label}: ${values[field] || '-'}`)
      .join('\n'),
  };
}

// Keeps full visitor addresses out of the logs: ada@example.com -> a***@example.com
export function maskEmail(email) {
  return `${email[0]}***${email.slice(email.lastIndexOf('@'))}`;
}

// Brevo's message explains account problems, such as a wrong key or a blocked server.
// Other messages can quote the enquiry, so only their short error code is logged.
async function rejectionReason(result) {
  const { code, message } = await result.json().catch(() => ({}));
  const reason = [401, 403].includes(result.status) ? message : code;
  return String(reason ?? 'no reason given').replace(/\s+/g, ' ').slice(0, 200);
}

export function createRateLimiter(now = Date.now) {
  let windowStart = now();
  let total = 0;
  let clients = new Map();
  return (client) => {
    if (now() - windowStart > WINDOW_MS) {
      windowStart = now();
      total = 0;
      clients = new Map();
    }
    const count = (clients.get(client) ?? 0) + 1;
    if (count > MAX_PER_CLIENT || total >= MAX_TOTAL) return false;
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
  const allow = createRateLimiter();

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

      const client = String(request.headers['x-forwarded-for'] ?? request.socket.remoteAddress).split(',')[0].trim();
      if (!allow(client)) return reply(429, { ok: false });

      const body = await readBody(request);
      if (body === null) return reply(413, { ok: false });

      const submission = parseSubmission(body);
      if (submission.error) return reply(400, { ok: false, field: submission.error });
      if (submission.isSpam) return reply(200, { ok: true });

      const result = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(buildEmail(submission.values, { from, to })),
        signal: AbortSignal.timeout(15_000),
      });
      if (!result.ok) {
        console.error(`Brevo rejected the email with status ${result.status}: ${await rejectionReason(result)}`);
        return reply(502, { ok: false });
      }
      // The message ID finds the full email in Brevo's own logs.
      const { messageId = 'unknown' } = await result.json().catch(() => ({}));
      console.log(`Enquiry sent: from ${maskEmail(submission.values.email)}, Brevo ID ${messageId}`);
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
