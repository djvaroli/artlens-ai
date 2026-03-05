<p align="center">
  <img src="assets/artlens-ai-logo.jpg" alt="ArtLens AI" width="160" />
</p>

<h1 align="center">ArtLens AI</h1>

<p align="center">
  <strong>Upload any artwork. Get a cinematic video documentary in minutes.</strong>
</p>

<p align="center">
  3rd Place at the Gemini 3.1 NYC Hackathon
</p>

<p align="center">
  <em> WON 3rd PLACE at the Google DeepMind NYC Hackathon</em>
</p>
---

## Demo

Here's a generated documentary for Salvador Dalí's *The Persistence of Memory*:

https://github.com/user-attachments/assets/demo-persistence-of-memory.mp4

> The demo video is also available at [assets/demo-persistence-of-memory.mp4](assets/demo-persistence-of-memory.mp4).

## What It Does

ArtLens takes a single image of any artwork and turns it into a 4-scene video documentary with AI-researched art history, cinematic narration, and smooth scene transitions. The whole pipeline runs on Google's generative AI models.

```
Upload Artwork → Research (Gemini + Search) → Scene Scripts (Gemini Flash) → Video (Veo 3.1) → Stitch (ffmpeg)
```

### The Pipeline

1. **Research** - Gemini Flash analyzes the image and runs grounded Google Search to build a structured dossier: cinematic hooks, primary source quotes, symbolism, historical context.
2. **Scene Scripts** - Generates a 4-scene arc (Introduction, Technical Detail, Emotional Context, Closing Reflection) with title cards, visual descriptions, and narration.
3. **Visual Prompts** - Translates each scene into a Veo-optimized prompt with consistent framing: static camera, artwork centered, no fades.
4. **Video Generation** - Clips generated sequentially with Veo 3.1. Each clip is seeded from the last frame of the previous one for visual continuity.
5. **Stitching** - All clips assembled into a single MP4 via ffmpeg concat (no re-encoding).

## Narration Modes

| Mode | Style |
|------|-------|
| **Artist-Inspired** | First person, emotionally raw, channeling the artist's vocabulary and temperament |
| **Art Historian** | Scholarly but warm, expert analysis with a conversational tone |

## Tech Stack

| Component | Technology |
|-----------|-----------|
| Text Generation | Gemini 3 Flash Preview |
| Art Research | Gemini Flash + Google Search grounding |
| Video Generation | Veo 3.1 Fast (720p, ~8 sec per clip) |
| Frontend | React 19 + TypeScript + Tailwind CSS 4 + Vite 6 |
| Video Stitching | Express + ffmpeg |
| Animations | Motion (Framer Motion) |

## Getting Started

**Prerequisites:** Node.js v18+, ffmpeg on PATH, a Gemini API key with Gemini 3 Flash and Veo 3.1 access.

```bash
# Clone and install
git clone https://github.com/your-username/artlens-ai.git
cd artlens-ai
npm install

# Add your API key
cp .env.example .env
# Edit .env and set GEMINI_API_KEY
```

Run with two terminals:

```bash
# Terminal 1: Stitch server
npm run server

# Terminal 2: Dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and upload an artwork to get started.

## Project Structure

```
src/
├── App.tsx        # Full frontend: UI, pipeline, state
├── server.ts      # Express stitch server (ffmpeg concat)
├── main.tsx       # React entry point
└── index.css      # Tailwind + custom fonts
```

## License

[MIT](LICENSE)
