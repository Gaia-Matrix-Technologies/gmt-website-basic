// Sends an email through Brevo's HTTP API.
// Not SMTP, because Render's free plan blocks it.

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 15_000;

// Returns { sent: true, messageId } or { sent: false, reason }.
// "Sent" means that Brevo accepted the email. Brevo's own logs show whether it arrived.
export async function sendThroughBrevo(email, { apiKey, fetchImpl }) {
  let response;
  try {
    response = await fetchImpl(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(email),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    return { sent: false, reason: `Brevo could not be reached (${error.name})` };
  }

  const answer = await response.json().catch(() => ({}));
  if (!response.ok) {
    return { sent: false, reason: `Brevo answered ${response.status} (${explainRejection(response.status, answer)})` };
  }
  return { sent: true, messageId: answer.messageId ?? 'unknown' };
}

// For 401 and 403, Brevo's message explains the account problem, such as a wrong key
// or a blocked server. Other messages can quote the enquiry, so only their code is used.
function explainRejection(status, { code, message }) {
  const isAccountProblem = status === 401 || status === 403;
  const explanation = (isAccountProblem ? message : code) ?? 'no reason given';
  return String(explanation).replace(/\s+/g, ' ').slice(0, 200);
}
