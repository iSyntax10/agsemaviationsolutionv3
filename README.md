# AGSEM Aviation Solutions website, version 3

Version 3 design: dark theme with the ring and diamond layout. Same pages, admin dashboard, careers form and storage as version 2, deployed as its own Cloudflare Worker (agsemaviationsolutionv3).

Plain HTML, CSS and JS. No build step is needed to host it: upload the `site/` folder.

## Put it online free on Cloudflare Pages (sample link)
1. Make a free account at dash.cloudflare.com.
2. Workers & Pages > Create > Pages > "Upload assets".
3. Name the project (for example `agsem-sample`), then drag in the contents of the `site/` folder.
4. Deploy. You get a link like `agsem-sample.pages.dev` to show Sir Bryan.
5. To update: Create deployment, drop the folder again.

## Settings in `site/config.js`
- `formEndpoint`: paste a form service URL (Formspree or Web3Forms, free tiers) so the forms send straight to AGSEM's inbox. Until then, the forms open the visitor's email app with the message filled in.
- `mapEmbedUrl`: paste the Google Maps "Embed a map" link for the hangar to show a map on the Contact page.
- `cfAnalyticsToken`: Cloudflare Web Analytics token (free, no cookies). Not needed if analytics is switched on in the Cloudflare Pages dashboard (Pages project > Metrics > Web Analytics).

## Search engines (SEO)
- The sample is hidden from Google on purpose (`noindex` tag and `robots.txt` block), so it does not compete with the current agsem.net.
- At go-live, Claude rebuilds with the sample flag off. That removes the block and turns on `sitemap.xml` in `robots.txt`.
- Already included: page titles and descriptions, a social preview image (`images/og-image.jpg`) for links shared on Viber, Facebook and LinkedIn, business details for Google (LocalBusiness structured data on the home page), `sitemap.xml`, favicon and app icons.
- Final domain set to `https://www.agsem.net`. Tell Claude if it will be different.

## Photos
- Photos are in WebP format (about 30% lighter than JPG).
- To add or replace a photo, send it to Claude, or keep the same file name and save it as `.webp` in `site/photos/`.
- Some photos were enlarged with AI for the sample (home page and page headers). Replace them with AGSEM's original files before go-live.

## To confirm with AGSEM before go-live
Equipment specs, post dates, Viber/WhatsApp numbers, office days, privacy policy wording (Data Privacy Act), client logo permission, captions on the news posts.

## Admin dashboard for AGSEM staff

Open `/admin` on the site (for example http://localhost:8790/admin) and log in with the `ADMIN_KEY` password.

- **Applications**: everyone who applied on the Careers page, with status, notes and CV download.
- **Blog** and **News and Updates**: write, edit, hide (draft) or delete posts, with photos. The latest three news posts also show on the home page.
- **Job openings**: openings set to "Open" appear on the Careers page and in the application form.

Everything is stored in the Worker's DATA storage. The first time it runs, it copies in the current blog posts, news and jobs from `site/data/content.json`.
Locally, the password is the `ADMIN_KEY` line in `.dev.vars`. On Cloudflare, set it under the Worker's Settings > Variables and Secrets.
