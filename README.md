# Gaia Matrix Technologies website

The bilingual (English and German) website at [www.gmt-ag.com](https://www.gmt-ag.com),
built with [Astro](https://astro.build) and hosted on [Render](https://render.com).

## Run it locally

Needs Node.js 22 or newer.

```bash
npm install
npm run dev       # http://localhost:4321
npm run build     # production build in dist/
npm run preview   # view the production build
```

## Where to change things

| To change | Edit |
|---|---|
| Homepage text | `src/pages/en/index.astro` and `src/pages/de/index.astro` |
| Impressum, privacy policy | `impressum.astro` and `legal.astro` in the same folders |
| Address, email, company number, photo, LinkedIn | `src/data/company.json` |
| Menu and footer | `src/components/Header.astro`, `src/components/Footer.astro` |
| Request form | `src/components/RequestForm.astro` |
| Colours and layout | `src/styles/global.css` |

Always change both languages.

## Publish

Pushing to `production` puts the site live. Pushing to `main` does not.

```bash
npm run build                 # check that it builds
git push origin main

git switch production         # go live
git merge --ff-only main
git push origin production
git switch main
```

## Settings on Render

| Service | Variable | Purpose |
|---|---|---|
| `gmt-website` | `PUBLIC_FORM_ENDPOINT` | `/api/form` |
| `gmt-website` | `PUBLIC_GA_MEASUREMENT_ID` | Google Analytics (optional) |
| `gmt-form-service` | `BREVO_API_KEY` | Sends the emails. Keep it secret. |
| `gmt-form-service` | `CONTACT_FROM` | Sender address verified in Brevo |
| `gmt-form-service` | `CONTACT_TO` | Who receives enquiries |
| `gmt-form-service` | `ALLOWED_ORIGINS` | Websites allowed to use the form, separated by commas |

Redeploy `gmt-website` after changing one of its variables.

## Set up the request form

The form is emailed by a small separate service, because Render's static hosting
cannot process forms. It runs on the free plans of Render and Brevo.

1. In [Brevo](https://www.brevo.com), verify a sender address and create an API key.
2. In Render, choose **New > Web Service** and select this repository:

   | Setting | Value |
   |---|---|
   | Name | `gmt-form-service` |
   | Branch | `production` |
   | Region | Frankfurt |
   | Root directory | `form-service` |
   | Build / start command | `npm install` / `npm start` |
   | Instance type | Free |
   | Health check path | `/health` |

   Add its four variables from the table above. The value for `ALLOWED_ORIGINS` is in `render.yaml`.
3. On `gmt-website`, open **Redirects/Rewrites** and add a **Rewrite** from `/api/form/*` to
   `https://gmt-form-service.onrender.com/*`. Ad blockers block the `onrender.com` address directly.
   Then set `PUBLIC_FORM_ENDPOINT` to `/api/form` and redeploy.
4. In Brevo, open **Settings > Security > Authorized IPs** and add the ranges that Render shows under
   **Connect** on `gmt-form-service`. Otherwise Brevo can start blocking the service after 30 days.
5. Send a test in both languages. Repeat this every two months: Brevo turns off a key after 90 days
   without use. Check the spam folder too.

The free service sleeps after 15 quiet minutes, so the first enquiry after that can
take about a minute to send. If sending fails, visitors see the contact email address.
