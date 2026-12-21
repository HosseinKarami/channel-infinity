# Channel ∞

A retro shopping TV, written in TypeScript and built with Vite. Six themed channels air famous products from real stores on a shared 45-second schedule. [Watch Channel ∞](https://hosseinkarami.github.io/channel-infinity/) or open the [local broadcast](http://127.0.0.1:5173/) while the server is running.

![Channel ∞ on air: a Nike SB Dunk turns on the Kicks & Shades turntable, the set flips through static to a La Marzocco espresso machine and a DJI action camera, then a request for "lava lamp" tunes in a lava lamp.](docs/demo.gif)

## Start

Use Node 24 and npm. From this folder run

```sh
npm ci
npm start
```

The first command is only needed for a fresh checkout or after the lockfile changes. The server listens on this machine at port 5173. The fonts, Three.js, compression decoders and QR encoder are installed locally. Product details and media need an internet connection to Shop and the stores’ CDNs. No API key or database is needed.

## Watch and shop

The TV starts on channel 11, Kicks & Shades, with sound enabled. If the browser suspends autoplay, the TV shows **Watch with sound** and the speaker stays unlit until playback starts. Click the prompt, use the speaker button, select a channel or press M to start the audio. Speech uses the available English voices on the device. Press C for captions, including with sound off.

| Control | Shortcut |
| --- | --- |
| Change channel | ↑ or ↓, or type 03, 07, 11, 22, 33 or 44 |
| Search the catalog | / |
| TV guide and recently seen items | G |
| Toggle sound or captions | M or C |
| Fullscreen | F |
| Power | P |
| Close a dialog | Esc |

Select a product name, scan the code in the last part of the segment, or use **Shop product** to open the store. **TV guide** shows the current and following items. **Recently seen** keeps up to 12 products in memory until their catalog information expires. Closing the page clears that list.

**Share** copies the channel link. On a local server the link only works on the same machine. Channel fragments such as `#22` and `#find=lava%20lamp&at=…` are compatible with the original project. Search links share the start time and query. Store inventory and search ranking may change.

## Structure

- `src/main.ts` connects remote controls, keyboard shortcuts and links to the receiver.
- `src/receiver.ts` changes channels, synchronizes audio and captions, and prepares the next product. Results from a channel you have left cannot replace the active product.
- `src/tv/` contains the cabinet, guide and broadcast graphics. `src/studio/stage.ts` loads Three.js only when WebGL 2 is available. The store’s photo is the fallback if a model cannot load.
- `src/schedule.ts`, `lineup.ts`, `clock.ts`, `script.ts`, `voice.ts`, `sound.ts` and `shop.ts` hold the scheduling, broadcast and catalog logic. `catalog.ts` batches lookups, shares outstanding requests and expires product data after ten minutes.
- `docs/demo.gif` is the clip above. Its price badge reads 24/7, and it shows no ratings or stock, because an image can't keep live figures current.
- `tools/candidates.ts` and `tools/contact-sheet.html` support lineup curation. Delete the temporary catalog JSON after use and within 24 hours. Keep only the selected IDs in the lineup.

## Checks and builds

```sh
npm run typecheck
npm test
npm run test:browser
npm run build
npm run preview
```

The type check runs the TypeScript compiler in strict mode over the app, tests and tools. The unit tests run the TypeScript sources directly in Node 24. The browser tests use local Chrome and a simulated store. Audio tests cover both browser autoplay policies. The static site builds into `dist/`. Use `?off` to start in standby or `?shift=60000` to preview a minute ahead.

## Publishing and link preview

Every push to `main` runs `.github/workflows/deploy.yml`: it type-checks, runs the unit tests, builds `dist/` and publishes it to GitHub Pages. The repository’s Pages source is set to GitHub Actions. File names in the build carry a content hash, so a new version never mixes with cached files from the last one.

With the local development server running, use `npm run preview:image` to capture the 1200 × 630 social card in Chrome into `public/og.jpg`. It renders the actual TV and uses a 24/7 badge in place of a live price. The current image is `npm run preview:image -- 'ch=11&index=0&at=1500'`: the first item on channel 11, 1.5 seconds in. The item must have a 3D model. Update both image descriptions in `index.html` if the subject changes.

Unofficial demo, unaffiliated with Shopify. Prices and availability are for the US market. The original analytics integration remains restricted to the original published hostname and does not load on localhost.
