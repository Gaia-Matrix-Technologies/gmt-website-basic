// Builds the German enquiry email that the client receives, as HTML and plain text.

// Option values come from src/components/RequestForm.astro.
const ORGANISATION_TYPE_LABELS = {
  'private-investor': 'Privatinvestor',
  'institutional-investor': 'Institutioneller Investor',
  'family-office': 'Family Office',
  corporate: 'Unternehmen / Industrie',
  'technology-partner': 'Technologiepartner',
  other: 'Sonstige',
};
const INTEREST_LABELS = {
  investment: 'Investment',
  photovoltaics: 'Photovoltaik',
  lighting: 'Leuchttechnologie',
  heating: 'Heizung',
  'energy-storage': 'Energiespeicherung',
  'industrial-partnership': 'Industriepartnerschaft',
  commercialisation: 'Kommerzialisierung',
};
const LANGUAGE_LABELS = { de: 'Deutsch', en: 'Englisch' };

const FONT = 'font-family:Arial,Helvetica,sans-serif;';
const FOOTER = 'Gesendet über das Formular auf www.gmt-ag.com';

// Example: Freitag, 1. Januar 2027 um 20:15 Uhr
const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Zurich' });
const formatDate = (date) => `${dateFormat.format(date)} Uhr`;

// Shows the value itself if it has no label yet.
const getLabel = (labels, value) => (Object.hasOwn(labels, value) ? labels[value] : value || '-');
const toSingleLine = (text) => text.replace(/\s+/g, ' ');

// Everything a visitor typed must pass through this before it goes into the HTML.
const escapeHtml = (text) =>
  text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

// Returns the email in the format that Brevo's API expects.
export function buildEmail(enquiry, { from, to, receivedAt = new Date(), isPossibleSpam = false }) {
  const name = toSingleLine(enquiry.name);
  const company = toSingleLine(enquiry.company);
  const details = [
    ['Eingegangen am', formatDate(receivedAt)],
    ['E-Mail', enquiry.email],
    ['Organisationstyp', getLabel(ORGANISATION_TYPE_LABELS, enquiry.organisation_type)],
    ['Interesse', getLabel(INTEREST_LABELS, enquiry.interest)],
    ['Sprache der Website', getLabel(LANGUAGE_LABELS, enquiry.language)],
  ];

  return {
    sender: { name: 'GMT Website', email: from },
    to: [{ email: to }],
    replyTo: { email: enquiry.email, name },
    subject: `[gmt-ag.com]${isPossibleSpam ? ' [Spam?]' : ''} Anfrage von ${name} - ${company}`,
    textContent: [
      'Neue Anfrage über die Website',
      `${name}\n${company}`,
      enquiry.message || '(keine Nachricht)',
      details.map(([key, value]) => `${key}: ${value}`).join('\n'),
      `${FOOTER}\nZum Beantworten einfach auf diese E-Mail antworten.`,
    ].join('\n\n'),
    htmlContent: buildHtml({ name, company, message: enquiry.message, email: enquiry.email, details }),
  };
}

// Tables and inline styles, because email programs ignore most modern CSS.
function buildHtml({ name, company, message, email, details }) {
  const replyLink = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent('Ihre Anfrage an Gaia Matrix Technologies')}`;
  const rows = details
    .map(
      ([key, value]) => `
          <tr>
            <td width="42%" valign="top" style="${FONT}padding:10px 12px 10px 0;border-bottom:1px solid #e6ecf2;font-size:14px;color:#526075;">${key}</td>
            <td valign="top" style="${FONT}padding:10px 0;border-bottom:1px solid #e6ecf2;font-size:14px;color:#1e293b;word-break:break-word;">${escapeHtml(value)}</td>
          </tr>`
    )
    .join('');
  const messageBlock = message
    ? `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;">
          <tr><td style="${FONT}padding:14px 16px;background:#f1f7f5;border-left:3px solid #10b981;font-size:15px;line-height:1.6;color:#1e293b;word-break:break-word;">${escapeHtml(message).replace(/\r?\n/g, '<br>')}</td></tr>
        </table>`
    : '<div style="height:20px;"></div>';

  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Neue Anfrage über die Website</title>
</head>
<body style="margin:0;padding:0;background:#eef2f6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6;">
    <tr><td align="center" style="padding:28px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #dbe3ec;">
        <tr><td style="${FONT}padding:18px 26px;background:#04080e;border-bottom:3px solid #10b981;font-size:15px;font-weight:bold;color:#ffffff;">GMT Gaia Matrix Technologies AG</td></tr>
        <tr><td style="padding:26px;">
        <div style="${FONT}font-size:13px;color:#526075;">Neue Anfrage über die Website</div>
        <h1 style="${FONT}margin:4px 0 2px;font-size:22px;line-height:1.3;color:#0f172a;word-break:break-word;">${escapeHtml(name)}</h1>
        <div style="${FONT}font-size:15px;color:#526075;word-break:break-word;">${escapeHtml(company)}</div>${messageBlock}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}
        </table>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;">
          <tr><td style="background:#0b7a57;border-radius:6px;"><a href="${escapeHtml(replyLink)}" style="${FONT}display:inline-block;padding:12px 22px;font-size:14px;font-weight:bold;color:#ffffff;text-decoration:none;">Antworten</a></td></tr>
        </table>
        </td></tr>
        <tr><td style="${FONT}padding:14px 26px;background:#f7f9fb;font-size:12px;color:#526075;">${FOOTER}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
