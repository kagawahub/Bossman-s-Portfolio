# Bossman Owusu Amoako — Personal Portfolio

A fast, accessible, static personal portfolio built with **Astro**, **Tailwind CSS**, and **TypeScript**.

## Tech Stack

- **Framework:** [Astro](https://astro.build/) (static output)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/) with CSS custom properties for light & dark mode
- **Language:** TypeScript (strict mode)
- **Images:** Built-in Astro `<Picture />` optimization (AVIF & WebP, responsive `srcset`, explicit dimensions)
- **SEO:** Canonical URLs, Open Graph & Twitter Card image (`/og-image.png`), `robots.txt`, automatic sitemap, and `Person` JSON-LD schema

## Project Structure

```text
/src
  /assets/images   Optimized portraits processed by Astro (AVIF/WebP)
  /components      Reusable UI pieces (Header, Footer, Icon, ThemeToggle, ProjectVisual)
  /content         JSON data files — edit your copy here without touching UI code
    site.json          Bio, pitch, contact links, values, fun facts, SEO copy
    projects.json      Featured work & full case-study pages
    skills.json        Grouped skills & tools
    experience.json    Work timeline & education
    testimonials.json  Testimonials (update when approved quotes are ready)
  /layouts         BaseLayout.astro (head, theme init, SEO, scroll-reveal)
  /pages           Routes (index.astro, projects/[slug].astro, 404.astro)
  /sections        Page sections (Hero, About, Projects, Skills, Experience, Testimonials, Contact)
  /styles          global.css (design tokens & utility classes)
/public
  favicon.svg      Brand favicon
  og-image.png     Social share preview card (1200x630)
  resume.pdf       Downloadable CV
  robots.txt       Crawler directives & sitemap link
```

> Your original `Essentials/` and `Images/` folders are kept untouched as source archives.

## Local Development

```bash
# Install dependencies
npm install

# Start local dev server (http://localhost:4321)
npm run dev

# Run TypeScript & Astro checks
npm run check

# Build static production site to ./dist
npm run build

# Preview production build locally
npm run preview
```

## How to Edit Content (No Code Required)

1. **Profile, Bio, Contact Links & Fun Facts:** Edit `src/content/site.json`.
2. **Projects & Case Studies:** Edit `src/content/projects.json`.
   - To add real project screenshots, place them in `public/images/projects/` (e.g., `public/images/projects/powerbi-overview.png`), add `"image": "/images/projects/powerbi-overview.png"` and `"alt": "..."` to the gallery item, and set `"isPlaceholder": false` and `"hasPlaceholderMedia": false`.
3. **Skills & Tools:** Edit `src/content/skills.json`.
4. **Experience & Education:** Edit `src/content/experience.json`.
5. **Testimonials:** Replace the `[PLACEHOLDER]` entries in `src/content/testimonials.json` and remove `"isPlaceholder": true`.
6. **CV PDF:** Replace `public/resume.pdf` with your updated CV whenever you revise it.

## Contact Form (Supabase)

The contact form submits directly to the `public.contact_messages` table in Supabase using your public publishable key (`sb_publishable_...`), protected by Postgres least-privilege grants (`INSERT` only for `anon`) and Row Level Security (RLS).

- Database schema & RLS policy: `supabase/contact_messages.sql`
- Connection config: `contact.supabaseUrl`, `contact.supabasePublishableKey`, and `contact.supabaseTable` in `src/content/site.json` (optionally overridable with `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY` env vars).
- View incoming messages anytime in **Supabase Dashboard → Table Editor → `contact_messages`** or directly inside the built-in **Admin Workspace** at `/admin`.

## Admin Workspace (`/admin`)

The portfolio includes a private, `noindex` admin portal accessible from the subtle **Admin** link in the site footer (or directly at `/admin`):

- **Authentication:** Secured with Supabase Auth (`email` + `password`) and a multi-admin allowlist (`public.admin_emails` in `supabase/admin_access.sql`). Includes built-in **Set Password** handling for Supabase invite/reset links, **"Forgot / set password?"** on the login page, and **Update Password** inside Site Tools.
- **Messages Inbox:** Live counters (*Total, New, Replied, Archived*), instant search, status filters, 1-click email replies, private follow-up notes (`admin_notes`), safe delete confirmation, and **Export CSV** for Excel / Power BI.
- **Site Visitors Analytics:** Privacy-friendly first-party visit tracking (`api/visit.ts` + `supabase/site_visits.sql`) recording page views, unique anonymous browsers, approximate Country & City (from Vercel geo headers, without storing IP addresses), referrer domains, and device types, displayed in `/admin` with a 14-day chart, top locations, top pages, traffic sources, device split, recent visits log, and CSV export.
- **Testimonials Manager:** Visitor-submitted testimonials (`supabase/testimonials.sql`) via the **"Write a testimonial"** modal on the home page arrive as `pending` for review. Approve & publish, hide, pin as Featured, edit text/ratings/sort order, add entries manually, delete, or export to CSV. Approved testimonials automatically replace the carousel placeholders.
- **Site Tools:** Live portfolio content snapshot, remaining placeholder checklist, quick links, and modular tabs ready for future admin features.

## Deploying

Update `site` in `astro.config.mjs` and the `Sitemap:` URL in `public/robots.txt` to match your live domain before deploying.

### Option A: Vercel (Recommended)
1. Push this repository to GitHub.
2. Go to [vercel.com/new](https://vercel.com/new), import your repo, and keep the auto-detected Astro defaults (`npm run build`, output `dist`).
3. Click **Deploy**. Every push to `main` redeploys automatically.

### Option B: Netlify
1. Push to GitHub and import the repository at [app.netlify.com](https://app.netlify.com/).
2. Build command: `npm run build` · Publish directory: `dist`.

### Option C: GitHub Pages
1. Push to a GitHub repository and enable **Settings → Pages → GitHub Actions** using Astro's official Pages workflow.
2. If deploying to a project subpath (`https://kagawahub.github.io/<repo-name>`), set `base: '/<repo-name>'` in `astro.config.mjs`.
