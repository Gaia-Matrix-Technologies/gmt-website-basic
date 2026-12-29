# Repository Guidance

## Project Basics

- This is an Astro 5 static site.
- Run `npm run build` after changes. It validates all localized routes and produces `dist/`.
- Keep changes focused. Do not introduce dependencies or abstractions for small content changes.

## Localization

- Supported locales are `en` and `de`; English is the fallback. Maintain them in `src/data/languages.mjs`.
- Keep parallel English and German pages aligned when changing shared structure or navigation.
- Use `getLocalizedPath(language, Astro.url.pathname)` for language-switcher links so the switcher keeps the visitor on the equivalent page.
- Use `getSupportedLanguage()` before indexing language-specific data.
- Do not hard-code locale-path conversion logic in components or duplicate language-normalization logic.
- Do not claim language preference persistence unless the UI writes it and the root route reads it.

## Shared Data

- Keep reusable company facts in `src/data/company.json`, including contact data, address, registration number, and VAT ID.
- Reference shared company values in pages and components instead of duplicating them.
- `registrationNumber` is the UID from the federal UID register (uid.admin.ch, checked 2026-12-29). `vatId` is empty because the register showed no VAT registration; fill it only if the company registers for VAT. The Impressum hides each section while its value is empty. Never put placeholder text in them.
- `website.url` is the canonical production origin used by Astro's `site`.
- Update localized display names through the language data or the localized values in `company.json`; do not add page-specific copies of shared facts.

## Components and Content

- `Layout.astro` owns the document shell, metadata (canonical, hreflang, Open Graph), fonts, toast UI, mobile menu, and form submission.
- `AnalyticsConsent.astro` owns analytics. Never load Google Analytics or Plausible anywhere else: nothing may load before the visitor accepts.
- Fonts are self-hosted through `@fontsource-variable/*`. Do not add Google Fonts links; the privacy policy says they are not used.
- When adding a page, create it in both `en` and `de` and add it to `PAGES` in `src/pages/sitemap.xml.ts`.
- `Header.astro` owns localized navigation and language switching. `Footer.astro` owns localized footer content.
- Keep user-facing content localized in the appropriate `en` and `de` subpath pages or component language maps.
- Preserve the existing custom CSS visual language and responsive behavior for UI changes.

## Request Form (Netlify Forms)

- The form `access-request` exists in `src/pages/en/index.astro` and `src/pages/de/index.astro`. Keep field names and option values identical in both; the hidden `language` field tells them apart.
- Netlify detects the form from the built HTML (`data-netlify="true"`). This works only when Netlify hosts the site and form detection is enabled there.
- On any other host, including Render and `npm run dev`, submitting shows an error with the contact email address. That is intentional: `Layout.astro` reports success only if the response carries Netlify's `x-nf-request-id` header. Do not remove that check.
- If the form provider changes, update the "Contact and NDA Request Forms" section of both privacy policies.

## Git and Deployment

Checked on 2026-12-29.

- Remote: `github.com/Gaia-Matrix-Technologies/gmt-website-basic` (private). Default branch: `main`.
- Past flow: commit on `main`, then fast-forward `production` from `main` and push both. Both branches pointed to `5399ed8` when checked.
- There is no CI in the repository: no GitHub Actions, no tests, no git hooks. Run `npm run build` before pushing.
- Live host: Render (static site) behind Cloudflare, confirmed from the `rndr-id` response header on `www.gmt-ag.com`.
- Pushing to `production` deploys live: Render service `gmt-website` builds that branch with Auto-Deploy "On Commit" (checked in Render's settings). Pushing to `main` alone does not deploy. Pull request previews are off.
- Do not push or merge to `production` without the owner's approval.
- `PUBLIC_GA_MEASUREMENT_ID` is set on the host, not in the repository. `PUBLIC_*` values are read at build time, so changing one needs a new deploy.
- `netlify.toml` holds only the build command and publish directory. Do not add a catch-all redirect to `index.html`: it would hide the 404 page and return 200 for missing URLs.

### Moving to Netlify

1. Import the repository in Netlify and choose the production branch.
2. Set `PUBLIC_GA_MEASUREMENT_ID`.
3. Enable form detection under Forms, then redeploy.
4. Add an email notification for `access-request`, then send a test on the `*.netlify.app` address in both languages.
5. Point the `gmt-ag.com` DNS to Netlify, and turn off the Render site only after the domain works.

## Documentation

- Keep `README.md` consistent with the actual routing and language behavior.
- Do not document features that are no longer wired into the UI, such as a manual language preference setter.
