// Entry point. Receives the website's request form and passes it on by email.
// Nothing is stored: an enquiry exists only in the email that is sent.
//
// GET  /health  tells the website that the service is awake
// POST /submit  checks an enquiry and sends it

import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { sendThroughBrevo } from './brevo.mjs';
import { buildEmail } from './email.mjs';
import { createRateLimiter } from './rate-limiter.mjs';
import { findSpamReason, isDecoyFilled } from './spam.mjs';
import { describeSender, parseSubmission } from './submission.mjs';

const TEN_MINUTES_MS = 10 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const MAX_BODY_BYTES = 20_000;
const MAX_REQUESTS_PER_VISITOR = 5; // in ten minutes
const MAX_REQUESTS_IN_TOTAL = 50; // in ten minutes
const MAX_EMAILS_PER_DAY = 100; // Brevo's free plan allows 300

export function createApp({ apiKey, from, to, allowedOrigins, fetchImpl = fetch }) {
  const requestLimiter = createRateLimiter({
    windowMs: TEN_MINUTES_MS,
    maxInTotal: MAX_REQUESTS_IN_TOTAL,
    maxPerVisitor: MAX_REQUESTS_PER_VISITOR,
  });
  const dailyEmailLimiter = createRateLimiter({ windowMs: ONE_DAY_MS, maxInTotal: MAX_EMAILS_PER_DAY });

  // Returns the HTTP status and JSON body for one submitted form.
  async function handleSubmission(request) {
    const body = await readBody(request);
    if (body === null) return { status: 413, json: { ok: false } };

    const params = new URLSearchParams(body);
    const sender = describeSender(params);

    // Bots get the same answer as people, after a similar delay, so they learn nothing.
    // This comes before the limits, so bots cannot use them up for real visitors.
    if (isDecoyFilled(params)) {
      console.log(`Spam dropped: decoy field filled in, from ${sender}`);
      await sleep(300 + Math.random() * 600);
      return { status: 200, json: { ok: true } };
    }

    if (!requestLimiter.allows(getVisitorAddress(request))) {
      console.error(`Enquiry refused: too many requests, from ${sender}`);
      return { status: 429, json: { ok: false } };
    }

    const { enquiry, invalidField } = parseSubmission(params);
    if (invalidField) return { status: 400, json: { ok: false, field: invalidField } };

    if (!dailyEmailLimiter.allows()) {
      console.error(`Enquiry refused: daily limit of ${MAX_EMAILS_PER_DAY} emails reached, from ${sender}`);
      return { status: 429, json: { ok: false } };
    }

    const spamReason = findSpamReason(params);
    const email = buildEmail(enquiry, { from, to, isPossibleSpam: spamReason !== null });
    const result = await sendThroughBrevo(email, { apiKey, fetchImpl });

    if (!result.sent) {
      console.error(`Enquiry not sent: ${result.reason}, from ${sender}`);
      return { status: 502, json: { ok: false } };
    }

    const spamNote = spamReason ? `, marked as possible spam: ${spamReason}` : '';
    console.log(`Enquiry sent: from ${sender}, to ${to}, Brevo ID ${result.messageId}${spamNote}`);
    return { status: 200, json: { ok: true } };
  }

  async function route(request) {
    if (request.method === 'GET' && request.url === '/health') return { status: 200, json: { ok: true } };
    if (request.method !== 'POST' || request.url !== '/submit') return { status: 404, json: { ok: false } };
    if (!allowedOrigins.includes(request.headers.origin)) return { status: 403, json: { ok: false } };
    return handleSubmission(request);
  }

  return createServer(async (request, response) => {
    let answer;
    try {
      answer = await route(request);
    } catch (error) {
      console.error(`Request failed: ${error.name}`);
      answer = { status: 500, json: { ok: false } };
    }

    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' };
    const { origin } = request.headers;
    if (allowedOrigins.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
    response.writeHead(answer.status, headers).end(JSON.stringify(answer.json));
  });
}

// Returns the request body as text, or null if it is too large.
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

// Requests arrive through proxies. The first address in this header is normally the visitor's.
function getVisitorAddress(request) {
  const forwardedFor = request.headers['x-forwarded-for'];
  return forwardedFor ? forwardedFor.split(',')[0].trim() : request.socket.remoteAddress;
}

function startFromEnvironment() {
  const { BREVO_API_KEY, CONTACT_FROM, CONTACT_TO, ALLOWED_ORIGINS, PORT = '10000' } = process.env;

  const required = { BREVO_API_KEY, CONTACT_FROM, CONTACT_TO, ALLOWED_ORIGINS };
  const missing = Object.keys(required).filter((name) => !required[name]);
  if (missing.length > 0) {
    console.error(`Missing environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }

  const app = createApp({
    apiKey: BREVO_API_KEY,
    from: CONTACT_FROM,
    to: CONTACT_TO,
    allowedOrigins: ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()),
  });
  app.listen(Number(PORT), '0.0.0.0', () => console.log(`Form service listening on ${PORT}`));
}

// Start only when run directly (`npm start`), not when the tests import this file.
const isRunDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isRunDirectly) startFromEnvironment();
