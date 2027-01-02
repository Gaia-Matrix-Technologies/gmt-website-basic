import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { buildEmail } from './email.mjs';
import { createRateLimiter } from './rate-limiter.mjs';
import { createApp } from './server.mjs';
import { describeSender } from './submission.mjs';

const ORIGIN = 'https://www.gmt-ag.com';
const VALID_FORM = {
  name: 'Ada\r\nBcc: x@example.com', company: 'Example', email: 'ada@example.com',
  organisation_type: 'other', interest: 'heating', message: 'Hello', language: 'en', nda_interest: 'yes',
  subject: '', elapsed: '20000',
};

// Starts the service with a stand-in for Brevo. `sent` collects the emails.
async function startService(t, { status = 201, fail = false, reply = { messageId: '<id-1>' } } = {}) {
  const sent = [];
  const app = createApp({
    apiKey: 'test', from: 'from@example.com', to: 'to@example.com', allowedOrigins: [ORIGIN],
    fetchImpl: async (url, options) => {
      if (fail) throw new Error('offline');
      sent.push(JSON.parse(options.body));
      return Response.json(reply, { status });
    },
  }).listen(0);
  await once(app, 'listening');
  t.after(() => app.close());
  const post = (data, origin = ORIGIN) => fetch(`http://127.0.0.1:${app.address().port}/submit`, {
    method: 'POST', headers: { Origin: origin }, body: new URLSearchParams(data),
  });
  return { sent, post };
}

test('forwards a valid enquiry with a safe subject and reply address', async (t) => {
  const { sent, post } = await startService(t);
  const log = t.mock.method(console, 'log', () => {});
  const response = await post(VALID_FORM);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(sent[0].replyTo.email, 'ada@example.com');
  assert.doesNotMatch(sent[0].subject, /[\r\n]/);
  assert.deepEqual(log.mock.calls.map((call) => call.arguments[0]), ['Enquiry sent: from Ada Bcc: x@example.com <ada@example.com>, Example, to to@example.com, Brevo ID <id-1>']);
});

test('rejects missing fields, bad emails, missing consent, oversized bodies and other origins', async (t) => {
  const { sent, post } = await startService(t);
  assert.equal((await post({ ...VALID_FORM, company: '' })).status, 400);
  assert.equal((await post({ ...VALID_FORM, email: 'nope' })).status, 400);
  assert.equal((await post({ ...VALID_FORM, nda_interest: '' })).status, 400);
  assert.equal((await post({ ...VALID_FORM, message: 'x'.repeat(30_000) })).status, 413);
  assert.equal((await post(VALID_FORM, 'https://example.com')).status, 403);
  assert.equal(sent.length, 0);
});

test('answers bots like people, but only logs them', async (t) => {
  const { sent, post } = await startService(t);
  const log = t.mock.method(console, 'log', () => {});
  const person = await post(VALID_FORM);
  // More than the limits allow, and with a missing field: the answer must not change.
  for (let i = 0; i < 6; i += 1) {
    const bot = await post({ ...VALID_FORM, subject: 'Hi', company: '' });
    assert.equal(bot.status, person.status);
    if (i === 0) assert.equal(await bot.text(), await person.text());
  }
  assert.equal(sent.length, 1);
  assert.equal(log.mock.calls[1].arguments[0], 'Spam dropped: decoy field filled in, from Ada Bcc: x@example.com <ada@example.com>, -');
  assert.equal((await post(VALID_FORM)).status, 200);
});

test('marks suspicious messages but still delivers them', async (t) => {
  const { sent, post } = await startService(t);
  t.mock.method(console, 'log', () => {});
  await post({ ...VALID_FORM, elapsed: '900' });
  await post({ ...VALID_FORM, elapsed: '' });
  await post({ ...VALID_FORM, message: 'http://a.co http://b.co www.c.co' });
  await post({ ...VALID_FORM, message: 'We sell SEO services' });
  await post({ ...VALID_FORM, message: 'Our site is https://example.com. We plan solar for a large roof in Basel.' });
  assert.deepEqual(sent.map((email) => email.subject.startsWith('[gmt-ag.com] [Spam?] Anfrage von')), [true, true, true, true, false]);
});

test('stops at the total limit and starts again in the next time window', () => {
  let time = 0;
  const limiter = createRateLimiter({ windowMs: 1000, maxInTotal: 2, now: () => time });
  assert.deepEqual([limiter.allows(), limiter.allows(), limiter.allows()], [true, true, false]);
  time = 1001;
  assert.equal(limiter.allows(), true);
});

test('reports failure when the email provider rejects or is unreachable', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const blocked = { code: 'unauthorized', message: 'unrecognised IP address' };
  const invalid = { code: 'invalid_parameter', message: 'ada@example.com is not valid' };
  assert.equal((await (await startService(t, { status: 401, reply: blocked })).post(VALID_FORM)).status, 502);
  assert.equal((await (await startService(t, { status: 400, reply: invalid })).post(VALID_FORM)).status, 502);
  assert.equal((await (await startService(t, { fail: true })).post(VALID_FORM)).status, 502);
  assert.deepEqual(log.mock.calls.map((call) => call.arguments[0]), [
    'Enquiry not sent: Brevo answered 401 (unrecognised IP address), from Ada Bcc: x@example.com <ada@example.com>, Example',
    'Enquiry not sent: Brevo answered 400 (invalid_parameter), from Ada Bcc: x@example.com <ada@example.com>, Example',
    'Enquiry not sent: Brevo could not be reached (Error), from Ada Bcc: x@example.com <ada@example.com>, Example',
  ]);
});

test('limits repeated submissions', async (t) => {
  const { post } = await startService(t);
  for (let i = 0; i < 5; i += 1) assert.equal((await post(VALID_FORM)).status, 200);
  assert.equal((await post(VALID_FORM)).status, 429);
});

test('builds a German email and escapes everything the visitor typed', async (t) => {
  const { sent, post } = await startService(t);
  t.mock.method(console, 'log', () => {});
  await post({ ...VALID_FORM, name: '<b>Ada</b>', message: 'Line 1\n<a href="https://example.com">x</a>', interest: 'energy-storage' });
  const [{ htmlContent, textContent, subject }] = sent;
  assert.equal(subject, '[gmt-ag.com] Anfrage von <b>Ada</b> - Example');
  assert.match(htmlContent, /&lt;b&gt;Ada&lt;\/b&gt;/);
  assert.match(htmlContent, /Line 1<br>&lt;a href=&quot;/);
  assert.doesNotMatch(htmlContent, /<b>|href="https/);
  assert.match(htmlContent, /Energiespeicherung/);
  assert.match(textContent, /Interesse: Energiespeicherung/);
});

test('shows when the enquiry arrived, in Swiss time, and replies go to the visitor', () => {
  const email = buildEmail(VALID_FORM, { from: 'from@example.com', to: 'to@example.com', receivedAt: new Date('2027-01-01T19:15:00Z') });
  assert.match(email.htmlContent, /Freitag, 1\. Januar 2027 um 20:15 Uhr/);
  assert.match(email.textContent, /Eingegangen am: Freitag, 1\. Januar 2027 um 20:15 Uhr/);
  assert.equal(email.replyTo.email, VALID_FORM.email);
  assert.match(email.htmlContent, /href="mailto:ada%40example\.com\?/);
});

test('never logs the message and keeps each log entry on one line', () => {
  const line = describeSender(new URLSearchParams({ ...VALID_FORM, name: 'Ada\nEnquiry sent: fake\u001b[31m', message: 'secret' }));
  assert.doesNotMatch(line, /[\n\u001b]|secret/);
});
