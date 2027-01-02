// Reads and checks what a visitor sent through the form.

// Field names must match src/components/RequestForm.astro.
const FIELDS = {
  name: { required: true, maxLength: 200 },
  company: { required: true, maxLength: 200 },
  email: { required: true, maxLength: 254 },
  organisation_type: { required: true, maxLength: 60 },
  interest: { required: true, maxLength: 60 },
  message: { required: false, maxLength: 5000 },
  language: { required: false, maxLength: 5 },
};

// Something before the @, something after it, and a dot in the domain.
const EMAIL_PATTERN = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

// Returns { enquiry } if everything is valid, otherwise { invalidField }.
export function parseSubmission(params) {
  const enquiry = {};
  for (const [field, { required, maxLength }] of Object.entries(FIELDS)) {
    const value = (params.get(field) ?? '').trim();
    const isMissing = required && value === '';
    if (isMissing || value.length > maxLength) return { invalidField: field };
    enquiry[field] = value;
  }

  if (!EMAIL_PATTERN.test(enquiry.email)) return { invalidField: 'email' };
  if (params.get('nda_interest') !== 'yes') return { invalidField: 'nda_interest' };
  return { enquiry };
}

// Describes the sender for the logs: Anna Beispiel <anna@example.com>, Beispiel GmbH
// Never add the message here: the privacy policy says it is not logged.
export function describeSender(params) {
  return `${cleanForLog(params.get('name'))} <${cleanForLog(params.get('email'))}>, ${cleanForLog(params.get('company'))}`;
}

// Removes line breaks and control characters, so that a visitor cannot fake log entries.
function cleanForLog(text) {
  const singleLine = (text ?? '').replace(/[\s\p{Control}]+/gu, ' ').trim();
  return singleLine.slice(0, 254) || '-';
}
