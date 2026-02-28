import express from 'express';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';

const app = express();
const PORT = 3001;

// Cache directory at project root
const CACHE_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'cache');
function ensureCacheDir(hash: string): string {
  const dir = path.join(CACHE_DIR, hash);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Accept large payloads (videos are big)
app.use(express.json({ limit: '200mb' }));

app.post('/api/stitch', (req, res) => {
  const { clips, cacheHash } = req.body as { clips: (string | null)[]; cacheHash?: string };

  if (!clips || !Array.isArray(clips) || clips.length < 2) {
    res.status(400).json({ error: 'Need at least 2 clips' });
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'artisan-stitch-'));
  console.log(`[Server] Stitching ${clips.length} clips in ${tmpDir}`);

  try {
    // Write each clip to a temp file (null entries loaded from cache)
    const clipPaths: string[] = [];
    for (let i = 0; i < clips.length; i++) {
      const clipPath = path.join(tmpDir, `clip_${i}.mp4`);
      if (clips[i]) {
        const buf = Buffer.from(clips[i]!, 'base64');
        fs.writeFileSync(clipPath, buf);
        console.log(`[Server] Wrote clip ${i}: ${(buf.length / (1024 * 1024)).toFixed(2)}MB`);
      } else if (cacheHash) {
        const cachedClipPath = path.join(CACHE_DIR, cacheHash, `clip_${i}.mp4`);
        if (!fs.existsSync(cachedClipPath)) {
          res.status(400).json({ error: `Cached clip ${i} not found` });
          return;
        }
        fs.copyFileSync(cachedClipPath, clipPath);
        const stat = fs.statSync(clipPath);
        console.log(`[Server] Loaded cached clip ${i}: ${(stat.size / (1024 * 1024)).toFixed(2)}MB`);
      } else {
        res.status(400).json({ error: `Clip ${i} is null but no cacheHash provided` });
        return;
      }
      clipPaths.push(clipPath);
    }

    // Create concat demuxer file
    const concatPath = path.join(tmpDir, 'concat.txt');
    const concatContent = clipPaths.map(p => `file '${p}'`).join('\n');
    fs.writeFileSync(concatPath, concatContent);

    // Run ffmpeg
    const outputPath = path.join(tmpDir, 'output.mp4');
    const cmd = `ffmpeg -f concat -safe 0 -i "${concatPath}" -c copy -movflags +faststart "${outputPath}" -y 2>&1`;
    console.log(`[Server] Running: ${cmd}`);
    const ffmpegOutput = execSync(cmd, { encoding: 'utf-8' });
    console.log(`[Server] ffmpeg output:`, ffmpegOutput.slice(-200));

    // Read output and send back as base64
    const outputBuffer = fs.readFileSync(outputPath);
    console.log(`[Server] Output video: ${(outputBuffer.length / (1024 * 1024)).toFixed(2)}MB`);

    // Save to cache if hash provided
    if (cacheHash) {
      try {
        const cacheDir = ensureCacheDir(cacheHash);
        fs.writeFileSync(path.join(cacheDir, 'final.mp4'), outputBuffer);
        console.log(`[Server] Cached video for ${cacheHash.slice(0, 12)}...`);
      } catch (cacheErr: any) {
        console.error(`[Server] Cache save failed (non-fatal): ${cacheErr.message}`);
      }
    }

    res.json({
      video: outputBuffer.toString('base64'),
      size: outputBuffer.length,
    });
  } catch (err: any) {
    console.error('[Server] Stitch error:', err.message);
    res.status(500).json({ error: err.message });
  } finally {
    // Clean up
    fs.rmSync(tmpDir, { recursive: true, force: true });
    console.log(`[Server] Cleaned up ${tmpDir}`);
  }
});

// --- Cache endpoints ---

app.get('/api/cache/check/:hash', (req, res) => {
  const { hash } = req.params;
  const metaPath = path.join(CACHE_DIR, hash, 'meta.json');
  const videoPath = path.join(CACHE_DIR, hash, 'final.mp4');
  const hasMeta = fs.existsSync(metaPath);
  const hasVideo = fs.existsSync(videoPath);
  const status = hasMeta && hasVideo ? 'HIT' : hasMeta ? 'PARTIAL' : 'MISS';
  console.log(`[Server] Cache check ${hash.slice(0, 12)}...: ${status}`);
  res.json({ exists: hasMeta, complete: hasMeta && hasVideo });
});

app.get('/api/cache/load/:hash', (req, res) => {
  const { hash } = req.params;
  const metaPath = path.join(CACHE_DIR, hash, 'meta.json');
  if (!fs.existsSync(metaPath)) {
    res.status(404).json({ error: 'Cache entry not found' });
    return;
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
  console.log(`[Server] Cache load ${hash.slice(0, 12)}...: ${meta.inputs?.title}`);
  res.json(meta);
});

app.get('/api/cache/video/:hash', (req, res) => {
  const { hash } = req.params;
  const videoPath = path.join(CACHE_DIR, hash, 'final.mp4');
  if (!fs.existsSync(videoPath)) {
    res.status(404).json({ error: 'Cached video not found' });
    return;
  }
  const stat = fs.statSync(videoPath);
  console.log(`[Server] Serving cached video ${hash.slice(0, 12)}...: ${(stat.size / (1024 * 1024)).toFixed(2)}MB`);
  res.sendFile(videoPath);
});

app.post('/api/cache/save-clip', (req, res) => {
  const { hash, index, base64 } = req.body as { hash: string; index: number; base64: string };
  if (!hash || index === undefined || !base64) {
    res.status(400).json({ error: 'hash, index, and base64 are required' });
    return;
  }
  const dir = ensureCacheDir(hash);
  fs.writeFileSync(path.join(dir, `clip_${index}.mp4`), Buffer.from(base64, 'base64'));
  console.log(`[Server] Saved cached clip ${index} for ${hash.slice(0, 12)}...: ${(Buffer.from(base64, 'base64').length / (1024 * 1024)).toFixed(2)}MB`);
  res.json({ ok: true });
});

app.post('/api/cache/save-meta', (req, res) => {
  const { hash, meta } = req.body as { hash: string; meta: any };
  if (!hash || !meta) {
    res.status(400).json({ error: 'hash and meta are required' });
    return;
  }
  const dir = ensureCacheDir(hash);
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
  console.log(`[Server] Saved cache meta for ${hash.slice(0, 12)}...: ${meta.inputs?.title}`);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`[Server] ArtLens AI stitch server running on http://localhost:${PORT}`);
});
