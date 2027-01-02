# Agent guide

Astro 5 static site in English and German, plus a small Node service that emails the
request form. `README.md` covers local setup, publishing and hosting settings.

## File map

```text
src/
  pages/
    index.astro            / redirects to the browser's language, else English
    en/, de/               index (homepage), impressum, legal (privacy policy)
    404.astro              bilingual
    sitemap.xml.ts         PAGES lists every localized page
  layouts/Layout.astro     document shell, metadata, fonts
  components/
    Header.astro           navigation, language switcher, mobile menu
    Footer.astro           footer links, "Cookie settings" button
    RequestForm.astro      form markup, text in both languages, sending logic
    ContactCard.astro      contact person
    EnergyDiagram.astro    homepage building drawing (inline SVG, labels in both languages)
    AnalyticsConsent.astro consent banner; the only place that loads analytics
    Backdrop.astro         decorative background
  data/
    company.json           company facts
    languages.mjs          locales and path helpers
  styles/global.css        design tokens and shared styles
public/                    icons, logo, social preview image, robots.txt,
                           Google Search Console file (google*.html; do not delete)
form-service/
  server.mjs               entry point: routes, limits, and the steps from form to email
  submission.mjs           checks the form fields, describes the sender for the logs
  spam.mjs                 decoy field and spam marking
  email.mjs                German email to the client (HTML and plain text)
  brevo.mjs                sends the email
  rate-limiter.mjs         counts requests and emails
  server.test.mjs          tests
render.yaml                hosting configuration for both services
```

## Checks

- After any change: `npm run build`.
- After changing `form-service/`: `cd form-service && npm test`.
- There is no CI, so run these yourself.

## Rules

**Languages**
- Change `en` and `de` together. Put a new page in both folders and in `PAGES` in `sitemap.xml.ts`.
- Use `getLocalizedPath()` and `getSupportedLanguage()`; do not write your own locale logic.

**Company data**
- Read company facts from `company.json`; never copy them into pages.
- Empty `registrationNumber`, `vatId`, `contact.photo` and `contact.linkedin` hide their part of the page. Leave unknown values empty, never a placeholder.
- `registrationNumber` comes from the federal register (uid.admin.ch, 2026-12-29). It listed no VAT registration, so `vatId` is empty.
- `website.url` sets canonical URLs and the sitemap.

**Search (SEO)**
- Give every page its own `title` and `description` in its language. Aim for about 60 and at most 155 characters.
- `Layout.astro` adds canonical, language and social tags, plus company data on the homepages (`isHomepage`).
- Describe only what the page itself says. Structured data must match visible content.

**Content**
- The client wants no patents, certificates or partners made public. Do not add claims about them, or about performance or returns, without the client's approval.

**Privacy**
- Load analytics only through `AnalyticsConsent.astro`, after consent. Keep fonts self-hosted.
- When a provider changes (Render, Brevo, Google Analytics), update both privacy policies.
- Logs may hold the sender's name, email and company, the recipient, and Brevo's ID or rejection reason. Never log the message. Both privacy policies describe this, so keep them in step. Never commit API keys.

**Request form**
- Field names in `RequestForm.astro` must match `FIELDS` in `form-service/submission.mjs`. New select options also need a German label in `form-service/email.mjs`.
- Escape all visitor text in the HTML email with `escapeHtml()`.
- Show success only when the service returns `ok: true`.
- `subject` in the form is a decoy for bots. Never give it a revealing name, class, comment or attribute in the page source. Filled in, the service answers 200, sends nothing and logs it.
- Only the decoy may drop a message. Other spam signs add `[Spam?]` to the subject, so real enquiries still arrive.
- The browser must call `/api/form` on the website's own domain, which Render rewrites to the service. Ad blockers block `onrender.com`, so never call it directly.
- The free service sleeps when idle, so the form waits for `/health` before sending. Keep that.
- Send email through Brevo's HTTP API: Render's free plan blocks SMTP.

**Code**
- Keep changes small, reuse the existing CSS, and avoid new dependencies.

## Deployment

- Render deploys `gmt-website` on every push to `production`. `main` does not deploy.
- Work on `main`, then fast-forward `production`. Push to `production` only with the owner's approval.
- `PUBLIC_*` variables are set in Render and read at build time, so changing one needs a redeploy.
- Do not add a catch-all redirect to `index.html`; it would hide the 404 page.
