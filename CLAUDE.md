# ArtLens AI — Developer Reference

Developer context for AI-assisted development with Claude Code.

## Quick Start

```bash
# Terminal 1: Express stitch server
npm run server

# Terminal 2: Vite dev server
npm run dev
```

App runs at http://localhost:3000, stitch server at http://localhost:3001.

## Architecture

**Frontend**: React 19 + Vite 6 + Tailwind CSS 4 + TypeScript. Single-page app in `src/App.tsx`.
**Backend**: Express server in `src/server.ts` — only handles video stitching via ffmpeg.
**APIs**: Google Gemini (text) + Veo (video) via `@google/genai` SDK.

## Environment

- `.env` must contain `GEMINI_API_KEY=<key>` (gitignored)
- Vite injects `process.env.GEMINI_API_KEY` and `process.env.API_KEY` at build time via `define` in `vite.config.ts`
- The app supports both local dev (reads env key) and Google AI Studio (uses `window.aistudio` API)
- ffmpeg must be installed locally (used by the stitch server)

## Generation Pipeline (src/App.tsx)

The pipeline runs client-side in `handleGenerate()`:

1. **Artwork Research** — Gemini Flash + Google Search grounding, multimodal (image + text). Returns structured JSON dossier with cinematic hooks, primary source quotes, symbolism analysis, and verified facts. Falls back to prose if JSON parse fails.
2. **Scene Scripts** — Gemini Flash generates 4 scene JSON objects (Introduction → Technical Detail → Emotional Context → Closing Reflection). Uses structured dossier hooks/quotes if available. Composition lock enforced: artwork centered, guide moves freely, static camera. Scene 1 opens with title+artist, Scene 4 closes with exit phrase.
3. **Character Sheet** — Gemini Flash generates detailed physical description of guide (physical appearance, clothing, demeanor, voice) based on artist's actual look. No real names. Reused verbatim in all Veo prompts for consistency.
4. **Visual Prompts** — Each scene is converted to a Veo-ready prompt using the character sheet. Anti-fade rules at top (full brightness first-to-last frame). Composition: artwork centered 40-50%, guide moves naturally, static camera.
5. **Video Generation (sequential)** — 4 clips generated one at a time via Veo. Each clip uses the last frame of the previous clip as its seed image (extracted client-side via `<video>` + `<canvas>`). First clip uses the user's uploaded image.
6. **Stitching** — All clip blobs sent as base64 JSON to `POST /api/stitch`. Server writes temp files, runs `ffmpeg -f concat -safe 0 -c copy`, returns stitched MP4.

## Key Models

| Purpose | Model ID | Notes |
|---------|----------|-------|
| Text (fast) | `gemini-3-flash-preview` | Scene scripts, prompt gen, policy review |
| Text (smart) | `gemini-3.1-pro-preview` | Available but not currently used |
| Video | `veo-3.1-fast-generate-preview` | ~1-2 min per clip, 720p 16:9 |
| Video (quality) | `veo-3.1-generate-preview` | Available, slower |
| TTS | `gemini-2.5-pro-preview-tts` | Available, not yet integrated |

**Important**: `gemini-3.1-flash-preview` does NOT exist. Use `gemini-3-flash-preview` for flash.

## Stitch Server (src/server.ts)

- Express on port 3001, accepts JSON with `{ clips: string[] }` (base64 MP4s)
- 200MB body limit for large video payloads
- Uses ffmpeg concat demuxer (`-c copy` = no re-encoding, instant)
- Temp files created in os.tmpdir(), cleaned up after response
- Vite proxies `/api` to localhost:3001 in dev

## Key Files

| File | Purpose |
|------|---------|
| `src/App.tsx` | Entire frontend — UI, pipeline, state management |
| `src/server.ts` | Express stitch server with ffmpeg |
| `vite.config.ts` | Build config, env injection, proxy to stitch server |
| `.env` | GEMINI_API_KEY (gitignored) |

## Debug

- All pipeline steps log to browser console with `[Artisan]` prefix
- UI has a collapsible "Debug Log" panel showing timestamped entries
- Server logs ffmpeg operations and clip sizes to terminal

## Technical Notes

- Multimodal content uses explicit `role: 'user', parts: [{ inlineData }, { text }]` format (required for tools)
- Google Search config: `config: { tools: [{ googleSearch: {} }] }`
- Grounding sources: `response.candidates?.[0]?.groundingMetadata?.groundingChunks`
- `generateClip` returns `{ base64: string; blob: Blob }` — blob needed for last-frame extraction
- Veo operations return `done: undefined` (not `false`) while in progress — the `while (!operation.done)` loop handles this correctly
- Video URIs require `x-goog-api-key` header for download

## Potential Extensions

- TTS narration: Generate voiceover from scene narration text using `gemini-2.5-pro-preview-tts`, overlay on final video via ffmpeg
- Gallery of pre-generated demos for presentations
