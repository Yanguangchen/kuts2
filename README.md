# Kuts & Kurls — static site

Bilingual (English / 简体中文) static site for Kuts & Kurls, a hair, nail and
beauty salon at Roxy Square II, Singapore. No backend and no build step for
deployment: Vercel serves the files as they are (`vercel.json`).

## Preview locally

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173. Pages use ES modules, so open them through a
server rather than from the file system.

## Structure

```
index.html                      home: scroll story, comparison, full menu, visit, gallery
services.html                   full menu and prices (the canonical price list)
service-categories.html         service standards
about.html, faq.html            about and FAQ
keratin-or-repair.html          hair guide
rebonding-vs-digital-perm.html  hair guide
public/styles.css               the gold-and-black design system
public/app.js                   language switch, menu, accordion, gallery, reveals, scene loader
public/scene.js                 the three.js scroll sculpture
public/vendor/three.min.js      tree-shaken three.js bundle (built from tools/three-entry.js)
tools/build_jsonld.py           generates and validates every page's JSON-LD
tools/three-entry.js            the three.js exports the bundle contains
```

## The scroll sculpture

`public/scene.js` draws a field of gold strands in WebGL and re-shapes it as
you scroll. Any element with `data-stage="name"` is a keyframe; the scene
blends between the presets in `PRESETS` as those elements pass the middle of
the viewport. Each stage illustrates the section it sits behind:

| stage | what the strands do |
| --- | --- |
| `arrive` | loose, frizzy hair as you walk in |
| `consult` | fanned out while a ring scans each strand (the condition check) |
| `cut` | a blade passes and every strand is cut to one length; clippings fall |
| `colour` | a gradient runs from root to tip |
| `curl` | strands group into ringlets |
| `care` | frizz settles and a sheen runs down the hair |
| `beauty` | the strands become upper lashes, lower lashes and a brow |
| `compare` | one half tidy, one half neglected |
| `ledger` | each strand becomes one menu line, drawn from its lowest to its highest published price (read from the page) |
| `visit` | everything gathers into a map pin over the salon |

Inner pages use `inspect`, `frizz`, `sleek`, `perm`, `cut-only`, `curl-only`,
`care-only` and `quiet`. Add `-dim` (where defined) for a quieter backdrop
behind dense text.

The scene loads after the page, only when WebGL2 is available, and not with
Save-Data. With `prefers-reduced-motion` it jumps between stages instead of
animating. Pages work fully without it. Set `data-scene="off"` on `<body>` to
disable it on a page.

To rebuild the three.js bundle after changing `tools/three-entry.js`:

```bash
npm i --no-save three@0.187.0 esbuild
npx esbuild tools/three-entry.js --bundle --format=esm --minify --legal-comments=inline --outfile=public/vendor/three.min.js
```

## Bilingual text

Elements carry both languages as `data-en` / `data-zh` and must hold plain
text only (the switch replaces `textContent`). Use `data-aria-en` /
`data-aria-zh` for labels.

## Structured data (JSON-LD)

Each page has one `<script type="application/ld+json" id="structured-data">`
block in its `<head>`. Do not edit it by hand: it is generated from the page
content (menu prices, FAQ answers, headings, breadcrumbs, dates).

```bash
pip install beautifulsoup4
python3 tools/build_jsonld.py --check
```

`--check` also resolves every `@id` reference. Pass the schema.org vocabulary
(`schemaorg-current-https.jsonld` from github.com/schemaorg/schemaorg,
`data/releases/<version>/`) with `--vocab` to check every type, property,
domain and value type against it.

Re-run it whenever prices, FAQ answers or page headings change.

## Deploy

Push to the connected Vercel project. Remember to update `sitemap.xml`,
`llms.txt` and `llms-full.txt` when pages or prices change.
