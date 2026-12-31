<img src="static/icons/128.png" alt="" width="72">

# Perch

Picture-in-picture for Chrome that keeps your captions, controls and next episode.

Chrome's own floating window drops subtitles and gives you little more than a pause button. Perch moves the real video into a window of its own and brings the rest along.

![The Perch window with captions, a seek bar, speed, volume and a skip intro button](docs/screenshot.png)

## Features

- **Captions that come with you**, including the painted subtitles used by anime sites
- **Replay the last line**: press R when you miss something, twice to go one line further back
- **Full controls**: seek, speed, volume, skip intro, next episode
- **One window for the whole season**: it stays open when the next episode loads
- **Familiar keys**: space, arrows, J K L, M, C and 0 to 9 work as you expect
- **Private**: no accounts, no tracking, no network requests

## Install

Needs Chrome 147 or newer, and Node 22.18 or newer to build.

```bash
git clone https://github.com/Luqman-Khokhar/perch-pip.git
cd perch-pip
npm install
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `dist` folder.

## Use

Play a video and press **Alt+P**. The toolbar icon and the button on the right edge of the video do the same. Press again to close.

Caption size, seek step, automatic intro skipping and opening on tab switch are in the settings page.

## Good to know

- Videos embedded from another site open in Chrome's plain window, because Chrome allows nothing else there. That window has no site captions.
- Streaming sites change often. If skip or captions stop working on one, its rules are in [`adapters.ts`](src/content/adapters.ts).
- The automated tests use a stand-in streaming site. Services that need a login, such as Crunchyroll and Netflix, are not covered by them.

## Development

```bash
npm run dev      # rebuild on change
npm test         # unit tests
npm run e2e      # browser tests on a virtual screen (Linux: xvfb, xdotool, ffmpeg)
npm run lint
npm run package  # zip for the Chrome Web Store
```

Run `npx playwright install chromium` once before the browser tests.
