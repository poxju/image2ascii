# Image2ASCII

Cross-platform desktop app that converts images into ASCII art. Built with [Tauri 2](https://tauri.app/) and TypeScript.

**Try it in your browser:** [poxju.github.io/image2ascii](https://poxju.github.io/image2ascii/)

Runs on **macOS**, **Windows**, and **Linux** as a native app, or in any modern browser as a web app.

![Image2ASCII](https://img.shields.io/badge/Tauri-2-blue) ![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue)

## Features

- Open images via file dialog or drag & drop
- Live **processed source** preview alongside ASCII output
- Adjustable characters, gradient, space density, and aspect ratio
- Image adjustments: brightness, contrast, saturation, hue, grayscale, sepia, invert, threshold, sharpness, edge detection
- Color or monochrome ASCII output with optional dithering
- **AI Optimize** — one-click local image analysis to tune all settings (optional OpenAI vision API)
- Copy to clipboard
- Export as `.txt`, `.html`, or `.png`

## Prerequisites

- [Node.js](https://nodejs.org/) 18+
- [Rust](https://rustup.rs/) 1.88+ (Tauri 2.11 requires a recent toolchain)

```bash
source "$HOME/.cargo/env"   # if using rustup
```

## Web app

The same UI runs in the browser — no install required. GitHub Pages deploys automatically on every push to `main`.

```bash
npm install
npm run build:web   # output in dist/
npm run preview:web # local preview at /image2ascii/
```

## Development

```bash
npm install
npm run tauri dev    # desktop app
npm run dev          # browser only
```

## Build

```bash
npm run tauri build  # desktop installers
npm run build:web    # static site for GitHub Pages
```

Desktop installers are written to `src-tauri/target/release/bundle/`.

## AI Optimize

Click **✦ AI Optimize** after loading an image. By default it analyzes brightness, contrast, saturation, and edge detail locally and sets the best conversion options. Optionally add an OpenAI API key in the sidebar to use GPT-4o-mini vision instead.

## Project structure

```
src/
  autoTune.ts    # AI / local auto-tuning
  converter.ts   # Image → ASCII conversion
  main.ts        # UI and Tauri integration
  save.ts        # Export helpers
  styles.css
src-tauri/       # Rust / Tauri shell
```

## License

MIT
