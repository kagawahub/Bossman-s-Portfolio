# Agent.md: Personal Portfolio Site

This file tells the coding agent how to build and maintain my portfolio site. Read it fully before making changes, and follow it unless I explicitly say otherwise.

## 1. Project Goal

Build a beautiful, fast, accessible personal portfolio that shows visitors **who I am**, **what I do**, and **how to work with me**. A visitor should understand all three within 10 seconds of landing and be able to contact me within two clicks.

## 2. About Me (fill in before starting)

- **Name:** [Bossman Owusu Amoako]
- **Role / title:** [IT Support & Website Designer Developer]
- **One-line pitch:** [Find what I do in my CV in the Essentials folder in my Portfolio folder]
- **Short bio (2-3 sentences):** [I am an IT Support Officer and Computer Science graduate with hands-on experience delivering first-line help-desk support, installing and maintaining hardware and software, and supporting daily business operations. Proficient in Windows environments, Microsoft 365, Active Directory basics, network troubleshooting, and incident/asset documentation, with added strength in Excel and Power BI reporting. I’m known for calm problem-solving, clear communication with non-technical users, and a strong focus on system reliability and security. (Also inlude the web development aspects)]
- **Location / availability:** [Accra, Ghana, open to freelance / full-time / remote]
- **Contact:** [ghowusuboss@gmail.com], [https://www.linkedin.com/in/bossman-owusu-amoako], [https://github.com/kagawahub], [+233557372750]

## 3. Tech Stack

Defaults (change here if I choose otherwise):

- **Framework:** Astro or Next.js (static export preferred)
- **Styling:** Tailwind CSS with CSS variables for design tokens
- **Animation:** Framer Motion or CSS transitions; keep it subtle
- **Language:** TypeScript
- **Hosting:** Vercel, supabase, Netlify or GitHub Pages
- **Package manager:** npm

Do not add heavy dependencies without asking. Prefer fewer, well-maintained libraries.

## 4. Site Structure

Single-page layout with smooth anchor navigation, plus individual pages for each project.

1. **Hero:** name, title, one-line pitch, primary call to action ("View my work"), secondary action ("Contact me"), and a strong portrait photo.
2. **About:** short story, photo, values or approach, and a few fun personal facts.
3. **Work / Projects:** grid of featured projects. Each card has an image, title, one-line summary, tags, and a link to a case-study page.
4. **Case study pages:** problem, my role, process, outcome (with numbers where possible), gallery.
5. **Skills & Tools:** grouped by category, not a wall of logos.
6. **Experience / Education:** concise timeline.
7. **Testimonials:** optional, 2-3 short quotes with names and roles.
8. **Contact:** email link, working contact form, social links, availability note.
9. **Footer:** copyright, social links, back-to-top.

## 5. Design Direction

- **Feel:** clean, confident, modern, with generous whitespace. Let my photos and work be the focus.
- **Typography:** one display font plus one body font (e.g. a distinctive heading face with Inter or similar for text). Clear hierarchy, comfortable line length (60-75 characters).
- **Color:** a restrained palette of 1 primary accent, neutral backgrounds and high-contrast text. Define everything as CSS variables.
- **Dark mode:** support light and dark, respecting `prefers-color-scheme`, with a manual toggle.
- **Layout:** mobile-first, responsive at all breakpoints, consistent spacing scale (4/8px grid).
- **Motion:** gentle fade/slide-in on scroll, hover states on cards and links. Respect `prefers-reduced-motion`.
- **Avoid:** generic template look, stock-photo clichés, autoplay audio or video, carousels that hide content, excessive animation, walls of text.

## 6. Images and Media

- I will supply my own photos. Place them in `/This PC/Documents/Gemini_projects/Portfolio/images/` (or the framework's equivalent assets folder).
- Never invent or substitute people photos. Use clearly marked placeholders until I provide the real ones.
- Optimize all images: modern formats (WebP/AVIF), responsive `srcset`, lazy loading below the fold, explicit width and height to prevent layout shift.
- Every image needs meaningful `alt` text. Decorative images get `alt=""`.
- Keep the portrait and project images consistent in crop, color treatment and aspect ratio.

## 7. Content and Tone

- Write in first person, conversational but professional.
- Lead with outcomes and impact, not task lists.
- Keep copy short and scannable. Do not fabricate achievements, clients, metrics or testimonials. Use obvious `[PLACEHOLDER]` text where I haven't provided content, and list what's missing when you finish.

## 8. Quality Standards

- **Performance:** Lighthouse 90+ on all four categories; LCP under 2.5s.
- **Accessibility:** WCAG 2.1 AA: semantic HTML, keyboard navigation, visible focus states, sufficient contrast, skip-to-content link.
- **SEO:** unique title and meta description, Open Graph and Twitter card images, sitemap, `robots.txt`, structured data (Person schema).
- **Cross-browser:** latest Chrome, Safari, Firefox and Edge; mobile Safari and Chrome on Android.
- **Privacy:** no tracking without my approval. If analytics are added, use a privacy-friendly option (e.g. Plausible).

## 9. Code Conventions

- Component-based, small and reusable. One component per file, PascalCase names.
- Keep content (projects, skills, experience) in data files (JSON/MD/MDX), separate from components, so I can edit it without touching code.
- No inline styles; use Tailwind utilities or tokens.
- Comment non-obvious decisions only. Keep functions short and typed.
- Use clear commit messages in the imperative ("Add hero section").

## 10. Suggested Folder Layout

```
/src
  /components   reusable UI pieces
  /sections     Hero, About, Projects, Contact...
  /pages        routes and case-study pages
  /content      projects, skills, experience data
  /styles       global styles and tokens
/public
  /images       my photos and project media
  /favicon, og-image, resume.pdf
```

## 11. Workflow for the Agent

1. Before coding, propose a short plan and wait for my go-ahead on major decisions (stack, structure, design direction).
2. Build in small steps: scaffold, design tokens, layout and nav, hero, then remaining sections, then case-study pages, then polish.
3. After each step, run the dev server and build, check the page at mobile and desktop widths, and fix errors before moving on.
4. Run lint and a production build before declaring any milestone done.
5. When finished with a step, summarize what changed and what you need from me (photos, copy, links).
6. Ask when requirements are unclear instead of guessing, and never delete my content or assets without asking.

## 12. Definition of Done

- All sections render correctly on mobile, tablet and desktop.
- Contact form or email link works.
- All my images are in place, optimized, and have alt text.
- Lighthouse and accessibility targets are met.
- Site is deployed with a working public URL, and the README explains how to edit content and redeploy.
