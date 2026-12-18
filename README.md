# Itihasa — an atlas of history

A world map that moves through time. Tap into a country, choose an era, tap regions and pins, and read each era as a **quick read**, a **deep read** or a chaptered **story** told by someone who lived it.

This folder holds everything: the app itself (`app/`), the history written as plain Markdown (`content/`), and two small scripts that turn the Markdown into the app's data.

## Reading it offline on iPhone or iPad

1. Push this folder to a GitHub repository (for example `itihasa`).
2. In the repository's **Settings → Pages**, set **Source** to **GitHub Actions**. The workflow in `.github/workflows/pages.yml` publishes the `app/` folder.
3. Open `https://<your-username>.github.io/itihasa/` in Safari, wait a few seconds for the library to download, then tap **Share → Add to Home Screen**.
4. It now opens from the Home Screen like an app and works with no internet. Each time new content is pushed, it refreshes the next time it opens online.

## Adding to the library

Each era is one Markdown file in `content/<country>/`, with a short header (title, years, which map year to show, regions, pins and links) and sections:

- `# Quick` — a 2-minute summary
- `# Deep` — the long version, with `## headings`
- `# Debate` — where historians disagree
- `# Story` — `title:` and `narrator:` lines, then one `## Chapter title` per chapter
- `# Really` — what is attested, what is uncertain, what is invented

A deep read or story can also live in a separate file that starts with `@id: <era-id>`.

Then run:

```
npm install
node build.mjs     # Markdown → app/content/*.json (and checks for mistakes)
node pwa.mjs       # refreshes the offline file list
```

## Credits and licences

- Historical borders: derived from [historical-basemaps](https://github.com/aourednik/historical-basemaps) by André Ourednik, licensed GPL-3.0. The simplified map files in `app/maps/world` and `app/maps/sa` are derived works under the same licence. Borders are approximate, and some period labels were corrected by hand (see `content/config.yaml`).
- Coastlines and modern state boundaries: [Natural Earth](https://www.naturalearthdata.com/) (public domain), via `world-atlas`.
- Map rendering: [D3](https://d3js.org/) and topojson-client (ISC licence).
- Fonts: Cormorant Garamond and Literata (SIL Open Font Licence), via Fontsource.
- Text: written for this library. Stories marked "imagined" are historical fiction anchored in real events; each ends with a note on what really happened.
