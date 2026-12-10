# Swatika Upendran: UX portfolio

The complete portfolio previously hosted on Webflow at <https://www.swatikaupendran.com>,
rebuilt as a plain static site. There is no Webflow code, jQuery or Webflow CDN left:
every page, image, video, PDF, stylesheet and font is in this repository.

## What's here

| Path | What it is |
| --- | --- |
| `index.html`, `about.html`, `designapproach.html`, `miscellaneous.html`, `styleguide.html`, `influenscore.html`, `clinical-research-copy-2.html` | Top-level pages |
| `work/*.html` | Product / UX case studies (Hoop, Journie, MoMA, Ukiyo, The American Dream, Clinical Research, Design System, Experian, Asthma Management, PRIDEnet…) |
| `spacial-design/*.html` | "Beyond beige" spatial design projects (Cisco, Keha Casa, Evoluzione, Le Rêve, Kohler, Event Set Design, Interior Design) |
| `404.html` | Not-found page (GitHub Pages and most static hosts pick it up automatically) |
| `assets/css/` | The original page styles (`shared.css` + one `page-<id>.css` per page), self-hosted Google Fonts (`fonts.css`) and lightbox styles (`site.css`) |
| `assets/js/site.js` | Small, dependency-free script that replaces Webflow's runtime: mobile menu, sliders, image/video lightbox, and all scroll / hover / click animations |
| `assets/js/interactions-data.js` | The animation settings exported from Webflow, played by `site.js` |
| `assets/images`, `assets/video`, `assets/files`, `assets/fonts` | All media (including every responsive image size), the résumé PDF and fonts |

URLs are unchanged: `about.html` is served at `/about`, `work/hoop.html` at `/work/hoop`, and so on,
on GitHub Pages, Netlify, Cloudflare Pages and Vercel.

## Run it locally

```bash
cd ux-portfolio
python3 -m http.server 8000
# open http://localhost:8000
```

(Opening the files directly with `file://` also works for browsing, but a local server is closer to real hosting.)

## Publish on GitHub Pages

1. Push this folder to `github.com/swatikaupen/ux-portfolio`.
2. In the repository: **Settings → Pages → Build and deployment → Deploy from a branch**, branch `main`, folder `/ (root)`.
3. The site appears at `https://swatikaupen.github.io/ux-portfolio/` within a minute or two.
4. To keep `www.swatikaupendran.com`: in **Settings → Pages → Custom domain** enter `www.swatikaupendran.com`,
   then at your domain registrar point a `CNAME` record for `www` to `swatikaupen.github.io`
   (and the apex `@` A records to GitHub's Pages IPs). Only switch DNS once you are happy with the GitHub version;
   the Webflow site keeps working until then.

Note: `404.html` uses root-relative links (`/assets/...`), which is right for the custom domain. On the
temporary `swatikaupen.github.io/ux-portfolio/` address only the 404 page will look unstyled.

## Editing

Pages are ordinary HTML. Text and images can be edited directly; class names are the same as in Webflow,
so the existing CSS keeps applying. To add a page, copy a similar one (for example `work/hoop.html`),
keep its `<link>`s to `assets/css/shared.css` and its own `page-<id>.css`, and the two scripts at the end of `<body>`.

Animations are attached by `data-w-id` attributes and class names (`.link-cta`, `.expandable-single-big`, …)
to the settings in `interactions-data.js`, so keep those attributes on elements you want to stay animated.

## Things that changed on purpose

- **Fonts**: Google Fonts are self-hosted (latin + latin-ext) instead of loaded through Google's WebFont loader.
- **Videos in pages**: YouTube/Vimeo embeds point straight at YouTube/Vimeo instead of going through Webflow's Embedly account.
- **Webflow's default placeholder image**, which no longer loads on the live site, was removed (it showed as nothing).
- **Google Analytics** (`G-DQTCY6HZ5Y`) is kept as it was.
- **Password-protected pages** (`work/dashboard.html`, `work/clinical-healthcare.html`) are encrypted. Visitors see the same "Confidential project" screen and type the same password as on Webflow; the browser then decrypts the page (AES-256-GCM, key derived from the password with PBKDF2-SHA256, 600,000 rounds). The password itself is not stored anywhere in this repo. Once unlocked, a browser remembers it, and one unlock opens both pages. The images on these pages are ordinary files in `assets/images/`, so anyone with a direct image link can still open them. Encryption needs HTTPS (GitHub Pages provides it).
