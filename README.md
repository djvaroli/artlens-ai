<p align="center">
  <img src="assets/artlens-ai-logo.jpg" alt="ArtLens AI" width="160" />
</p>

<h1 align="center">ArtLens AI</h1>

<p align="center">
  <strong>Upload any artwork. Get a cinematic video documentary in minutes.</strong>
</p>

<p align="center">
  ArtLens AI transforms a single image of any artwork into a multi-scene video documentary — complete with AI-powered art historical research, cinematic visual narration, and seamless scene transitions. Built entirely on Google's latest generative AI models.
</p>

<p align="center">
  <em>Built for the Google Gemini 3.1 Hackathon</em>
</p>

<p align="center">
  <em> WON 3rd PLACE at the Google DeepMind NYC Hackathon</em>
</p>
---

## How It Works

```
┌─────────────┐     ┌──────────────────┐     ┌────────────────┐     ┌──────────────────┐     ┌───────────┐
│  Upload      │────▶│  Research         │────▶│  Scene Scripts  │────▶│  Video Generation │────▶│  Stitch   │
│  Artwork     │     │  (Gemini + Search)│     │  (Gemini Flash) │     │  (Veo 3.1)        │     │  (ffmpeg) │
└─────────────┘     └──────────────────┘     └────────────────┘     └──────────────────┘     └───────────┘
```

1. **Artwork Research** — Gemini Flash analyzes the uploaded image and performs grounded Google Search research, returning a structured dossier with cinematic hooks, primary source quotes, symbolism analysis, and historical context.

2. **Scene Scripts** — The research feeds into a 4-scene narrative arc (Introduction, Technical Detail, Emotional Context, Closing Reflection), generating title cards, visual descriptions, and narration text for each scene.

3. **Visual Prompts** — Each scene is translated into a Veo-optimized video prompt with built-in safety review. Prompts enforce consistent framing: static camera, artwork always visible and centered, no fades or transitions.

4. **Video Generation** — Clips are generated sequentially via Veo 3.1, with each clip seeded from the last frame of the previous one — creating natural visual continuity across scenes. The first clip uses the original uploaded artwork as its seed.

5. **Stitching** — All clips are assembled into a single MP4 via ffmpeg's concat demuxer (no re-encoding, instant).

## Narration Modes

| Mode | Style |
|------|-------|
| **Artist-Inspired** | The guide channels the artist's spirit — first person at times, emotionally raw, mirroring the artist's vocabulary and temperament |
| **Art Historian** | Scholarly yet warm. Expert analysis with a conversational, accessible tone |

## Tech Stack

| Component | Technology |
|-----------|-----------|
| **Text Generation** | [Gemini 3 Flash Preview](https://ai.google.dev/) — scene scripts, prompt generation, safety review |
| **Art Research** | Gemini Flash + Google Search grounding — verified facts with cited sources |
| **Video Generation** | [Veo 3.1 Fast](https://deepmind.google/technologies/veo/) — 720p 16:9, ~8 sec per clip |
| **Frontend** | React 19 + TypeScript + Tailwind CSS 4 + Vite 6 |
| **Video Stitching** | Express + ffmpeg (concat demuxer, copy mode) |
| **Animations** | Motion (Framer Motion) |

## Getting Started

### Prerequisites

- **Node.js** (v18+)
- **ffmpeg** installed and available on PATH
- A **Google Gemini API key** with access to Gemini 3 Flash and Veo 3.1 models

### Setup

```bash
# Clone the repo
git clone https://github.com/your-username/artlens-ai.git
cd artlens-ai

# Install dependencies
npm install

# Add your API key
cp .env.example .env
# Edit .env and add your GEMINI_API_KEY
```

### Run

You need two terminals:

```bash
# Terminal 1: Start the video stitch server
npm run server

# Terminal 2: Start the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and upload an artwork image to begin.

## Project Structure

```
artlens-ai/
├── assets/
│   └── artlens-ai-logo.jpg  # Logo
├── src/
│   ├── App.tsx        # Complete frontend — UI, pipeline, state management
│   ├── server.ts      # Express stitch server (ffmpeg concat)
│   ├── main.tsx       # React entry point
│   └── index.css      # Tailwind + custom fonts (Cormorant Garamond, Inter)
├── .env.example       # Environment template
├── vite.config.ts     # Build config, env injection, API proxy
└── package.json
```

## Key Design Decisions

- **Sequential seeding** — Each video clip is generated using the last frame of the previous clip as a seed image. This creates smooth visual continuity without post-processing.
- **Client-side pipeline** — The entire generation pipeline runs in the browser. The only server component is the ffmpeg stitcher, keeping the architecture simple and transparent.
- **Grounded research** — Art historical context comes from Google Search grounding, not hallucinated facts. Source URLs are displayed in the UI.
- **Safety-first prompts** — Visual prompts never include real artist names (replaced with generic descriptions) and undergo automated policy review before video generation.

## Models Used

| Purpose | Model ID |
|---------|----------|
| Text (fast) | `gemini-3-flash-preview` |
| Video | `veo-3.1-fast-generate-preview` |
| Research | `gemini-3-flash-preview` + Google Search |

## License

[MIT](LICENSE)
