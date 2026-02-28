import express from 'express';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';

const app = express();
const PORT = 3001;

// Accept large payloads (videos are big)
app.use(express.json({ limit: '200mb' }));

app.post('/api/stitch', (req, res) => {
  const { clips } = req.body as { clips: string[] }; // base64-encoded MP4s

  if (!clips || !Array.isArray(clips) || clips.length < 2) {
    res.status(400).json({ error: 'Need at least 2 clips (base64 MP4 strings)' });
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'artisan-stitch-'));
  console.log(`[Server] Stitching ${clips.length} clips in ${tmpDir}`);

  try {
    // Write each clip to a temp file
    const clipPaths: string[] = [];
    for (let i = 0; i < clips.length; i++) {
      const clipPath = path.join(tmpDir, `clip_${i}.mp4`);
      fs.writeFileSync(clipPath, Buffer.from(clips[i], 'base64'));
      clipPaths.push(clipPath);
      console.log(`[Server] Wrote clip ${i}: ${(Buffer.from(clips[i], 'base64').length / (1024 * 1024)).toFixed(2)}MB`);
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

app.listen(PORT, () => {
  console.log(`[Server] Artisan Lens stitch server running on http://localhost:${PORT}`);
});
