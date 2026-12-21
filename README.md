# GAR CHORD LAB

**Website: https://garchordlab.com/**
**日本語説明ページ: https://garchordlab.com/ja/**

GAR CHORD LAB（がるこーど）は、コード逆引き・指板表・コード進行メモを
まとめた、ギターとピアノのための作曲・耳コピツールです。

Fretboard, chord dictionary and progression sketchpad for guitarists and
composers. By **GAR STUDIO**.

Static site — no build step, no account, no server. Ready for GitHub Pages
as-is.

## Run locally

```sh
cd gar-chord-lab
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly from disk also works in most browsers, but a
local server is closer to how GitHub Pages serves it.

## What's inside

- **Compose** — 4–8 bar progression sketchpad. Pick a root and quality, or
  tap a diatonic chord from a key/scale. Playback with tempo, loop and
  click. Saved progressions live in the browser's localStorage only.
- **Chords** — diatonic dictionary for 9 scales, triads or 7th chords.
  Each chord opens voicings by root string (open and closed forms),
  inversions, extensions (add9 / m9 / m9(11)) and the tritone substitute.
- **Name a shape** — tap the fretboard, hear each note, get chord-name
  candidates with inversions and omitted tones.
- **Feedback** — request / bug form. See configuration below.
- UI in English, Japanese and Traditional Chinese (dictionary switch).

Music and audio logic is reused from GAR STUDIO's internal chord-traction
and composition-memo tools (`js/music.js`, `js/audio.js`).

## Configuration (`js/config.js`)

| Setting | Effect when empty |
| --- | --- |
| `GAR_ANALYTICS_ENDPOINT` | Anonymous event analytics is off: nothing is sent and no visitor ID is created. Set it to the Worker `/events` URL to count visits, repeat use, saves and feature use. See `analytics/README.md`. |
| `GAR_CF_BEACON_TOKEN` | No Cloudflare Web Analytics script is loaded. Leave empty when `GAR_ANALYTICS_ENDPOINT` is set, so page views are not counted in two systems. |
| `GAR_WEB3FORMS_ACCESS_KEY` | Feedback is stored in the visitor's browser only; nothing is sent. Endpoint defaults to `https://api.web3forms.com/submit`. |
| `GAR_STUDIO_HP_URL` | The GAR STUDIO link is a placeholder. |

Before launch, deploy the analytics Worker (owner approval, see
`analytics/README.md`), set `GAR_ANALYTICS_ENDPOINT`, and set the
Web3Forms access key in `js/config.js`.

## Files

```
index.html      page shell
styles.css      styling
favicon.svg
js/config.js    launch configuration (analytics / feedback / HP link)
js/i18n.js      EN / JA / zh-Hant dictionary
js/music.js     chord, scale, voicing and reverse-lookup logic
js/audio.js     WebAudio playback (single-note, strum, progression)
js/app.js       UI wiring
js/analytics.js anonymous allowlisted event client (opt-out in footer)
analytics/      Cloudflare Worker + D1 schema, queries, deploy guide
tests/          node --test tests/*.test.mjs
```

## SEO

- Title / description carry the search words naturally: chord progression,
  guitar TAB, fretboard, コード進行. Target phrases: 裏コード 押さえ方,
  コード 逆引き 指板, add9 ギター, chord finder by fretboard,
  tritone substitution guitar.
- `og-image.svg` is the share image (OGP / Twitter card).
- `guide.html` is the reading entrance for search, linked from the footer.
- Link in from note / Threads / X / lit.link after launch.
- Canonical URL, `sitemap.xml`, `robots.txt` and the GitHub Pages `CNAME`
  file already point at `https://garchordlab.com/`. Domain purchase itself
  still needs the owner's payment confirmation.
