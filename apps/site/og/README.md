# Link preview pictures

The picture shown when a link to a page is shared. Every page has its own, with that page's headline,
its first sentence and a capture from the app. The button and the "Works with" line are the same as on
the pages.

- `og.html` is the one layout.
- `make.mjs` opens it in Chrome once per page and saves `public/og.png` (homepage) and
  `public/og/<page>.png` (every other page). The use case pages take their words from `src/data/pages.ts`.
  The homepage, What's new and the guide keep their words in `make.mjs`.
- `flat.png` is the 2 bedroom flat template, captured from the app's 3D view with room names off.

After changing a headline, a first sentence or `og.html`, run this from `apps/site`:

```bash
node og/make.mjs
```
