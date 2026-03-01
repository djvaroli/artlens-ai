import React, { useState, useEffect, useRef } from 'react';
import { GoogleGenAI } from '@google/genai';
import { Upload, Image as ImageIcon, Video, Loader2, Play, FileText, CheckCircle2, Download, Search, ExternalLink, Sparkles, AlertCircle } from 'lucide-react';

declare global {
  interface Window {
    aistudio?: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

export default function App() {
  const [hasKey, setHasKey] = useState(false);
  const [isCheckingKey, setIsCheckingKey] = useState(true);

  useEffect(() => {
    const checkKey = async () => {
      // In AI Studio, use the built-in key selector
      if (window.aistudio?.hasSelectedApiKey) {
        try {
          const selected = await window.aistudio.hasSelectedApiKey();
          setHasKey(selected);
        } catch (e) {
          console.error("Error checking API key", e);
        }
      } else {
        // Running locally — check if API key is available via env
        const envKey = process.env.GEMINI_API_KEY;
        if (envKey && envKey !== 'undefined') {
          setHasKey(true);
        }
      }
      setIsCheckingKey(false);
    };
    checkKey();
  }, []);

  const handleSelectKey = async () => {
    if (window.aistudio?.openSelectKey) {
      try {
        await window.aistudio.openSelectKey();
        setHasKey(true);
      } catch (e) {
        console.error("Error selecting API key", e);
      }
    }
  };

  if (isCheckingKey) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f5f0]">
        <Loader2 className="w-8 h-8 animate-spin text-[#5A5A40]" />
      </div>
    );
  }

  if (!hasKey) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f5f5f0] p-6">
        <div className="max-w-md w-full bg-white p-10 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] text-center">
          <img src="/assets/artlens-ai-logo.jpg" alt="ArtLens AI" className="w-16 h-16 mx-auto mb-4 rounded-xl" />
          <h1 className="text-4xl font-serif mb-4 text-[#2c2c2a]">ArtLens AI</h1>
          <p className="mb-8 text-stone-500 font-light leading-relaxed">
            To generate immersive video documentaries, please connect your Google Cloud project.
          </p>
          <button 
            onClick={handleSelectKey} 
            className="w-full py-4 bg-[#5A5A40] hover:bg-[#4a4a35] transition-colors text-white rounded-full font-medium tracking-wide"
          >
            Connect API Key
          </button>
          <p className="mt-6 text-xs text-stone-400">
            Video generation requires a paid Google Cloud project.<br/>
            <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" rel="noreferrer" className="underline hover:text-stone-600 transition-colors">Billing Documentation</a>
          </p>
        </div>
      </div>
    );
  }

  return <MainApp />;
}

function MainApp() {
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  // Artwork identification (auto-triggered on upload)
  const [artworkTitle, setArtworkTitle] = useState('');
  const [artworkArtist, setArtworkArtist] = useState('');
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [narrationMode, setNarrationMode] = useState<'historian' | 'artist'>('artist');
  const [isIdentifying, setIsIdentifying] = useState(false);
  const [identificationError, setIdentificationError] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [progressStep, setProgressStep] = useState('');

  // Pipeline step states
  const [stepResearch, setStepResearch] = useState('');
  const [researchSources, setResearchSources] = useState<Array<{title: string, url: string}>>([]);
  const [stepScenes, setStepScenes] = useState('');
  const [stepPrompts, setStepPrompts] = useState('');
  const [clipStatus, setClipStatus] = useState<string[]>([]);
  const [stepStitch, setStepStitch] = useState('');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [errorLog, setErrorLog] = useState<string | null>(null);
  const [debugLog, setDebugLog] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImage(file);
      const url = URL.createObjectURL(file);
      setImagePreview(url);
      // Auto-identify the artwork
      identifyArtwork(file);
    }
  };

  const addDebug = (msg: string) => {
    const ts = new Date().toLocaleTimeString();
    const line = `[${ts}] ${msg}`;
    console.log(`[Artisan] ${msg}`);
    setDebugLog(prev => [...prev, line]);
  };

  // Helper: convert File to base64
  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
      reader.readAsDataURL(file);
    });
  };

  // Compute SHA-256 cache key from pipeline inputs
  const computeCacheKey = async (file: File, title: string, artist: string, notes: string, mode: string): Promise<string> => {
    const buf = await file.arrayBuffer();
    const textBuf = new TextEncoder().encode(`${title}|${artist}|${notes}|${mode}`);
    const combined = new Uint8Array(buf.byteLength + textBuf.byteLength);
    combined.set(new Uint8Array(buf), 0);
    combined.set(textBuf, buf.byteLength);
    const hashBuf = await crypto.subtle.digest('SHA-256', combined);
    return Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
  };

  // Replay pipeline from cached results with staggered delays
  const replayFromCache = async (hash: string) => {
    addDebug('Cache HIT — replaying from cached results');

    const metaRes = await fetch(`/api/cache/load/${hash}`);
    if (!metaRes.ok) throw new Error('Failed to load cache');
    const meta = await metaRes.json();

    // Step 1: Research
    setProgressStep('Step 1: Researching artwork...');
    await new Promise(r => setTimeout(r, 2500));
    setStepResearch(meta.research);
    setResearchSources(meta.researchSources || []);
    addDebug(`Step 1 (cached): Research loaded (${meta.research.length} chars)`);

    // Step 2: Scene Scripts
    setProgressStep('Step 2: Writing scene scripts...');
    await new Promise(r => setTimeout(r, 2000));
    setStepScenes(meta.scenes);
    addDebug('Step 2 (cached): Scene scripts loaded');

    // Step 3: Visual Prompts
    setProgressStep('Step 3: Crafting visual prompts...');
    await new Promise(r => setTimeout(r, 1500));
    setStepPrompts(meta.prompts);
    addDebug('Step 3 (cached): Visual prompts loaded');

    // Step 4: Simulate clip generation
    setProgressStep('Step 4: Generating video clips sequentially...');
    const statusArr = ['Queued', 'Queued', 'Queued', 'Queued'];
    setClipStatus([...statusArr]);

    for (let i = 0; i < 4; i++) {
      statusArr[i] = 'Generating...';
      setClipStatus([...statusArr]);
      setProgressStep(`Step 4: ${statusArr.map((s, j) => `Clip ${j + 1}: ${s}`).join(' | ')}`);
      await new Promise(r => setTimeout(r, 1500 + Math.random() * 1000));
      statusArr[i] = 'Done';
      setClipStatus([...statusArr]);
    }
    addDebug('Step 4 (cached): All clips loaded');

    // Step 5: Stitch
    setProgressStep('Step 5: Stitching clips into final documentary...');
    await new Promise(r => setTimeout(r, 1000));
    setVideoUrl(`/api/cache/video/${hash}`);
    setStepStitch(meta.stitchMessage || 'Done — cached video');
    addDebug('Step 5 (cached): Video ready');
    addDebug('Pipeline complete (from cache)');
  };

  // Auto-identify artwork from uploaded image
  const identifyArtwork = async (file: File) => {
    setIsIdentifying(true);
    setIdentificationError(null);
    setArtworkTitle('');
    setArtworkArtist('');

    const t = performance.now();
    console.log('[Artisan] Identifying artwork from uploaded image...');

    try {
      const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || '';
      const ai = new GoogleGenAI({ apiKey });
      const base64 = await fileToBase64(file);

      console.log(`[Artisan] Image encoded: ${(base64.length / 1024).toFixed(0)}KB, type: ${file.type}`);

      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [{
          role: 'user',
          parts: [
            { inlineData: { mimeType: file.type, data: base64 } },
            { text: `Identify this artwork. If you recognize it, provide the title and artist. If you don't recognize it, describe it and note "Unknown" for the artist.

Return ONLY valid JSON, no markdown fences:
{"title": "...", "artist": "..."}` }
          ]
        }]
      });

      const text = response.text || '';
      console.log(`[Artisan] Identification raw response: ${text}`);

      const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      const parsed = JSON.parse(cleaned);

      setArtworkTitle(parsed.title || '');
      setArtworkArtist(parsed.artist || '');

      const elapsed = ((performance.now() - t) / 1000).toFixed(1);
      console.log(`[Artisan] Identified in ${elapsed}s: "${parsed.title}" by ${parsed.artist}`);
    } catch (err: any) {
      console.error('[Artisan] Identification failed:', err);
      setIdentificationError('Could not auto-detect. Enter details manually.');
    } finally {
      setIsIdentifying(false);
    }
  };

  // Helper: generate a single video clip and poll until done
  const generateClip = async (
    ai: InstanceType<typeof GoogleGenAI>,
    videoModel: string,
    prompt: string,
    base64Image: string,
    mimeType: string,
    apiKey: string,
    clipIndex: number,
    onStatus: (msg: string) => void,
  ): Promise<{ base64: string; blob: Blob }> => {
    const clipLabel = `Clip ${clipIndex + 1}`;
    const t = performance.now();
    addDebug(`${clipLabel}: Submitting to ${videoModel} (prompt: ${prompt.length} chars)`);
    onStatus('Submitting...');

    let operation = await ai.models.generateVideos({
      model: videoModel,
      prompt,
      image: { imageBytes: base64Image, mimeType },
      config: { numberOfVideos: 1, resolution: '720p', aspectRatio: '16:9' },
    });

    const opName = (operation as any).name || 'unknown';
    addDebug(`${clipLabel}: Operation submitted — name: ${opName}`);
    console.log(`[Artisan] ${clipLabel}: Full initial operation:`, JSON.stringify(operation, null, 2));

    let pollCount = 0;
    while (!operation.done) {
      pollCount++;
      const elapsed = ((performance.now() - t) / 1000).toFixed(0);
      onStatus(`Generating... (${elapsed}s, poll #${pollCount})`);
      addDebug(`${clipLabel}: Poll #${pollCount} (${elapsed}s elapsed) — done: ${operation.done}`);
      await new Promise(resolve => setTimeout(resolve, 10000));
      operation = await ai.operations.getVideosOperation({ operation });
    }

    const elapsed = ((performance.now() - t) / 1000).toFixed(1);

    if (operation.error) {
      addDebug(`${clipLabel}: FAILED after ${elapsed}s — ${JSON.stringify(operation.error)}`);
      throw new Error(`${clipLabel} failed: ${JSON.stringify(operation.error)}`);
    }

    addDebug(`${clipLabel}: Generation complete in ${elapsed}s`);

    // Log all generated video URIs
    const generatedVideos = operation.response?.generatedVideos || [];
    addDebug(`${clipLabel}: ${generatedVideos.length} video(s) returned`);
    generatedVideos.forEach((v: any, vi: number) => {
      const uri = v?.video?.uri || 'NO URI';
      addDebug(`${clipLabel}: Video[${vi}] URI: ${uri}`);
      addDebug(`${clipLabel}: Video[${vi}] requires x-goog-api-key header for download: YES`);
    });

    const uri = generatedVideos[0]?.video?.uri;
    if (!uri) {
      addDebug(`${clipLabel}: No video URI! Full response: ${JSON.stringify(operation.response)}`);
      throw new Error(`${clipLabel}: No video URI returned`);
    }

    onStatus('Downloading...');
    addDebug(`${clipLabel}: Downloading from ${uri.slice(0, 100)}...`);
    const videoRes = await fetch(uri, {
      headers: { 'x-goog-api-key': apiKey },
    });
    addDebug(`${clipLabel}: Download response: ${videoRes.status} ${videoRes.statusText}, content-type: ${videoRes.headers.get('content-type')}`);

    if (!videoRes.ok) {
      const errText = await videoRes.text();
      addDebug(`${clipLabel}: Download FAILED — ${errText.slice(0, 300)}`);
      throw new Error(`${clipLabel}: Download failed (${videoRes.status}): ${errText.slice(0, 200)}`);
    }

    const blob = await videoRes.blob();
    addDebug(`${clipLabel}: Downloaded ${(blob.size / (1024 * 1024)).toFixed(2)}MB (type: ${blob.type})`);

    // Convert blob to base64 for stitching
    const buffer = await blob.arrayBuffer();
    const base64 = btoa(
      new Uint8Array(buffer).reduce((data, byte) => data + String.fromCharCode(byte), '')
    );
    onStatus('Done');
    return { base64, blob };
  };

  // Extract the last frame of a video blob as a base64 JPEG
  const extractLastFrame = (videoBlob: Blob): Promise<{ base64: string; mimeType: string }> => {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      const url = URL.createObjectURL(videoBlob);
      video.src = url;

      video.addEventListener('loadedmetadata', () => {
        addDebug(`extractLastFrame: Video duration=${video.duration.toFixed(2)}s, ${video.videoWidth}x${video.videoHeight}`);
        // Seek to just before the end
        video.currentTime = Math.max(0, video.duration - 0.1);
      });

      video.addEventListener('seeked', () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(video, 0, 0);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
          const base64 = dataUrl.split(',')[1];
          URL.revokeObjectURL(url);
          addDebug(`extractLastFrame: Captured ${canvas.width}x${canvas.height} frame (${(base64.length / 1024).toFixed(0)}KB)`);
          resolve({ base64, mimeType: 'image/jpeg' });
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      });

      video.addEventListener('error', () => {
        URL.revokeObjectURL(url);
        reject(new Error(`Failed to load video for frame extraction: ${video.error?.message}`));
      });
    });
  };

  const handleGenerate = async () => {
    if (!image || (!artworkTitle.trim() && !artworkArtist.trim())) return;

    setIsGenerating(true);
    setStepResearch('');
    setResearchSources([]);
    setStepScenes('');
    setStepPrompts('');
    setClipStatus([]);
    setStepStitch('');
    setVideoUrl(null);
    setErrorLog(null);
    setDebugLog([]);

    try {
      // Check cache (supports full hit, partial resume, and miss)
      const cacheHash = await computeCacheKey(image, artworkTitle, artworkArtist, additionalNotes, narrationMode);
      addDebug(`Cache key: ${cacheHash.slice(0, 16)}...`);

      let cached: any = null;
      try {
        const cacheCheckRes = await fetch(`/api/cache/check/${cacheHash}`);
        const { exists, complete } = await cacheCheckRes.json();
        if (exists) {
          const loadRes = await fetch(`/api/cache/load/${cacheHash}`);
          cached = await loadRes.json();
          if (complete || cached.complete) {
            await replayFromCache(cacheHash);
            return;
          }
          addDebug('Partial cache found — resuming from last checkpoint');
        }
      } catch {
        addDebug('Cache check failed — running full pipeline');
      }

      if (!cached) addDebug('Cache MISS — running full pipeline');

      // Helper: incrementally save accumulated meta to cache
      const saveMeta = async (updates: Record<string, any>) => {
        cached = { ...(cached || {}), ...updates, inputs: { title: artworkTitle, artist: artworkArtist, notes: additionalNotes, mode: narrationMode } };
        try {
          await fetch('/api/cache/save-meta', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hash: cacheHash, meta: cached }),
          });
        } catch (e: any) {
          addDebug(`Cache save failed (non-fatal): ${e.message}`);
        }
      };

      const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || '';
      const ai = new GoogleGenAI({ apiKey });
      const textModel = 'gemini-3-flash-preview';
      const videoModel = 'veo-3.1-fast-generate-preview';
      const pipelineStart = performance.now();

      addDebug(`Pipeline starting — text: ${textModel}, video: ${videoModel}`);
      addDebug(`API key present: ${!!apiKey} (${apiKey.slice(0, 8)}...)`);
      addDebug(`Artwork: "${artworkTitle}" by ${artworkArtist} | Narration: ${narrationMode}`);

      // ============ STEP 1: Research ============
      setProgressStep('Step 1: Researching artwork...');
      let researchText: string;
      let researchDossier: any = null;
      let sources: Array<{ title: string; url: string }>;

      if (cached?.research) {
        await new Promise(r => setTimeout(r, 1500));
        researchText = cached.research;
        sources = cached.researchSources || [];
        try {
          researchDossier = JSON.parse(researchText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim());
        } catch {}
        addDebug('Step 1 (cached): Research loaded');
      } else {
        addDebug('Step 1: Researching artwork via Google Search grounding...');
        const tResearch = performance.now();

        const researchImageBase64 = await fileToBase64(image);
        addDebug(`Step 1: Image encoded for research — ${(researchImageBase64.length / 1024).toFixed(0)}KB`);

        const researchRes = await ai.models.generateContent({
          model: textModel,
          contents: [{
            role: 'user',
            parts: [
              { inlineData: { mimeType: image.type, data: researchImageBase64 } },
              { text: `You are an expert art historian and investigative research agent embedded inside a generative film engine.

This artwork has been identified as "${artworkTitle}" by ${artworkArtist}. Use the uploaded image to inform your visual analysis alongside internet research.

Conduct comprehensive research across authoritative and diverse sources including but not limited to:
- Official museum collection pages and exhibition catalog essays
- Academic art history publications
- Digitized letters, diaries, and interviews with the artist
- Historical archives and scholarly interpretations
- Auction records, documented controversies, restoration reports
- Contemporary criticism

Extract both widely known facts and lesser-known, emotionally powerful, historically significant details. Prioritize information that contributes to cinematic storytelling, including:
- Personal struggles of the artist during the creation period
- Psychological or medical conditions influencing the work
- Political or cultural tensions surrounding its creation
- Hidden symbolism supported by scholarship
- Technical artistic techniques observable in the image
- Documented delays, revisions, or hesitations in completion
- Public reaction at first exhibition
- Theft, censorship, reinterpretation, rediscovery, or auction history

${additionalNotes ? `Additional context from the viewer: ${additionalNotes}` : ''}

STRICT REQUIREMENTS:
- Do NOT fabricate any information. Use only verifiable internet-based sources.
- If information cannot be confirmed, explicitly mark it as "Unverified" and place it in excluded_unverified_information.
- Clearly distinguish between established scholarly consensus and debated interpretations.
- Avoid speculative psychoanalysis unless directly supported by documented sources.

Return a structured Research Dossier as ONLY valid JSON (no markdown fences):
{
  "artwork_identification": {
    "confirmed_title": "",
    "artist": "",
    "year": "",
    "current_location": "",
    "medium": ""
  },
  "historical_overview": {
    "concise_summary": "",
    "creation_period_context": "",
    "first_exhibition_details": ""
  },
  "artist_psychological_context": {
    "documented_life_events_at_time": "",
    "emotional_or_physical_state": "",
    "relevant_quotes": []
  },
  "symbolism_and_visual_analysis": [
    {
      "visual_element": "",
      "scholarly_interpretation": "",
      "source_basis": ""
    }
  ],
  "lesser_known_or_high_impact_facts": [],
  "cinematic_hooks_for_documentary": [
    {
      "hook_type": "tension | transformation | irony | revelation | vulnerability",
      "description": ""
    }
  ],
  "direct_primary_source_quotes": [
    {
      "quote": "",
      "source": ""
    }
  ],
  "excluded_unverified_information": []
}

CINEMATIC HOOK REQUIREMENT:
Extract 4-5 hooks that could anchor a powerful 32-second documentary micro-film (4 scenes, 8 seconds each). Each hook must emphasize one of: tension, transformation, conflict, revelation, irony, or emotional vulnerability. Hooks must be rooted in verified research only.

FINAL OUTPUT: Emotionally engaging but academically grounded. Specific details, not generic art summaries. No speculation without source basis. No fictional embellishment.` }
            ]
          }],
          config: {
            tools: [{ googleSearch: {} }]
          }
        });

        researchText = researchRes.text || '';
        addDebug(`Step 1: Research done in ${((performance.now() - tResearch) / 1000).toFixed(1)}s (${researchText.length} chars)`);

        try {
          const cleanedResearch = researchText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
          researchDossier = JSON.parse(cleanedResearch);
          addDebug(`Step 1: Structured dossier parsed successfully — ${researchDossier.cinematic_hooks_for_documentary?.length || 0} hooks, ${researchDossier.direct_primary_source_quotes?.length || 0} quotes`);
        } catch {
          addDebug('Step 1: JSON parse failed — falling back to prose research (pipeline continues)');
        }

        const groundingChunks = (researchRes as any).candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        sources = groundingChunks
          .filter((c: any) => c.web)
          .map((c: any) => ({ title: c.web?.title || 'Source', url: c.web?.uri || '' }));
        addDebug(`Step 1: ${sources.length} grounding sources found`);
        sources.forEach((s: any, i: number) => addDebug(`  Source ${i + 1}: ${s.title} — ${s.url}`));

        await saveMeta({ research: researchText, researchSources: sources });
      }
      setResearchSources(sources);
      setStepResearch(researchText);

      // ============ STEP 2: Scene Scripts ============
      setProgressStep('Step 2: Writing scene scripts...');
      let scenesText: string;
      let scenes: Array<{ scene: number; title: string; visual: string; narration: string }>;

      if (cached?.scenes) {
        await new Promise(r => setTimeout(r, 1500));
        scenesText = cached.scenes;
        const cleaned = scenesText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        scenes = JSON.parse(cleaned);
        addDebug('Step 2 (cached): Scene scripts loaded');
      } else {
        addDebug(`Step 2: Generating 4 scene scripts (mode: ${narrationMode})...`);
        const t1 = performance.now();

        const scenePersona = narrationMode === 'artist'
          ? `The narrator is a museum guide who deeply channels the spirit and emotional world of the original artist. They speak as though they lived through the creation of this work — slipping into first person at times, conveying the artist's passion, pain, obsessions, and creative philosophy.

The guide physically resembles the original artist — their build, facial features, hairstyle, clothing, and overall look evoke the artist's actual appearance from the period when this work was created. Their mannerisms, gestures, posture, and body language mirror the artist's known personality and temperament. They ARE the artist in spirit and appearance, without ever being named.

The guide doesn't just explain the art — they make the viewer FEEL what the artist felt. Their language mirrors the artist's known personality: if the artist was fiery and confrontational, the guide is bold and provocative. If the artist was melancholic and introspective, the guide speaks softly with quiet intensity. If the artist was joyful and exuberant, the guide radiates warmth and wonder.

The narration should be emotionally raw and authentic — like the artist's own soul speaking through the guide. Use the artist's known vocabulary, cadence, and worldview to inform the dialogue.`
          : `The narrator is a knowledgeable and engaging museum guide — an art historian who brings deep expertise with genuine warmth. They are informative yet accessible, weaving scholarly insight with storytelling that draws viewers in.

The guide speaks with authority but not detachment. They share fascinating details, historical context, and expert analysis while maintaining an approachable, conversational tone.`;

        let researchContext: string;
        if (researchDossier) {
          const hooks = (researchDossier.cinematic_hooks_for_documentary || [])
            .map((h: any) => `- [${h.hook_type}] ${h.description}`).join('\n');
          const quotes = (researchDossier.direct_primary_source_quotes || [])
            .map((q: any) => `- "${q.quote}" — ${q.source}`).join('\n');
          const psych = researchDossier.artist_psychological_context || {};
          const symbolism = (researchDossier.symbolism_and_visual_analysis || [])
            .map((s: any) => `- ${s.visual_element}: ${s.scholarly_interpretation}`).join('\n');
          const facts = (researchDossier.lesser_known_or_high_impact_facts || []).join('\n- ');

          researchContext = `RESEARCH DOSSIER:

OVERVIEW: ${researchDossier.historical_overview?.concise_summary || ''}
CREATION CONTEXT: ${researchDossier.historical_overview?.creation_period_context || ''}

ARTIST'S STATE OF MIND:
- Life events: ${psych.documented_life_events_at_time || 'Unknown'}
- Emotional/physical state: ${psych.emotional_or_physical_state || 'Unknown'}

SYMBOLISM & VISUAL ANALYSIS:
${symbolism || 'None documented'}

LESSER-KNOWN FACTS:
- ${facts || 'None'}

CINEMATIC HOOKS (use these to anchor each scene):
${hooks || 'None'}

PRIMARY SOURCE QUOTES (weave these into narration where appropriate):
${quotes || 'None'}`;
        } else {
          researchContext = `RESEARCH (prose):\n${researchText}`;
        }

        const scenesRes = await ai.models.generateContent({
          model: textModel,
          contents: `You are writing a 4-part video documentary script about an artwork. Each part will be a separate 8-second video clip (~32 seconds total).

${scenePersona}

${researchContext}

Generate exactly 4 scenes following this dramatic arc. Return ONLY valid JSON, no markdown fences:
[
  {
    "scene": 1,
    "title": "Introduction",
    "visual": "Description of the guide's gestures, expressions, and body language ONLY",
    "narration": "Exact words the museum guide speaks during this clip"
  },
  {
    "scene": 2,
    "title": "Technical Detail",
    "visual": "Description of the guide's gestures, expressions, and body language ONLY",
    "narration": "Exact words the museum guide speaks during this clip"
  },
  {
    "scene": 3,
    "title": "Emotional Context",
    "visual": "Description of the guide's gestures, expressions, and body language ONLY",
    "narration": "Exact words the museum guide speaks during this clip"
  },
  {
    "scene": 4,
    "title": "Closing Reflection",
    "visual": "Description of the guide's gestures, expressions, and body language ONLY",
    "narration": "Exact words the museum guide speaks during this clip"
  }
]

COMPOSITION LOCK (applies to ALL scenes — do NOT override):
- The artwork is ALWAYS centered in frame, taking up roughly 40-50% of the image
- The guide moves naturally around the artwork — they may stand to either side, step forward to address the viewer, gesture toward details, or walk slowly past the painting. They should NOT stand frozen in one spot.
- The guide may briefly pass in front of the artwork, but should spend most of each clip positioned to the side so the artwork remains clearly visible
- Fixed medium-wide shot — STATIC camera, no movement, no zooms, no pans, no angle changes across any scene
- The "visual" field must ONLY describe the guide's gestures, movement, facial expressions, posture, and emotional energy — NEVER describe camera angles, framing, transitions, or the artwork moving

Scene 1 (Introduction): The guide MUST open by stating the artwork's title and artist name (e.g. "This is [Title], by [Artist].") then sets the emotional tone and draws the viewer in.
Scene 2 (Technical Detail): The guide examines brushwork, composition, technique — what makes this piece remarkable to the trained eye. The guide may gesture toward specific areas of the artwork.
Scene 3 (Emotional Context): The story behind the piece — the artist's state of mind, historical tensions, hidden meanings. This is the emotional core.
Scene 4 (Closing Reflection): The guide delivers final thoughts, then closes with a concise exit phrase that wraps up the entire presentation (e.g. "And that is the story of [Title]." or a reflective sign-off). The closing line should feel like a natural ending.

The artwork title is "${artworkTitle}" and the artist is "${artworkArtist}".

Each scene's narration should be speakable in ~8 seconds (roughly 20-25 words). Use the cinematic hooks and primary source quotes from the research to anchor the narration.`
        });
        scenesText = scenesRes.text || '';
        addDebug(`Step 2: Done in ${((performance.now() - t1) / 1000).toFixed(1)}s (${scenesText.length} chars)`);

        try {
          const cleaned = scenesText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
          scenes = JSON.parse(cleaned);
        } catch (parseErr) {
          addDebug(`Step 2: JSON parse FAILED. Raw output: ${scenesText.slice(0, 300)}`);
          throw new Error(`Failed to parse scene JSON from Gemini. Raw output:\n${scenesText}`);
        }
        addDebug(`Step 2: Parsed ${scenes.length} scenes: ${scenes.map(s => s.title).join(', ')}`);

        await saveMeta({ scenes: scenesText });
      }
      setStepScenes(scenesText);

      // ============ STEP 2b: Character Sheet ============
      let characterSheet = { physical_appearance: '', clothing: '', demeanor: '', voice: '' };

      if (cached?.characterSheet) {
        characterSheet = cached.characterSheet;
        addDebug('Step 2b (cached): Character sheet loaded');
      } else {
        addDebug('Step 2b: Generating character sheet for guide...');
        const tChar = performance.now();

        const characterSheetPrompt = narrationMode === 'artist'
          ? `You are creating a detailed character sheet for a museum guide who will appear in a video documentary about "${artworkTitle}" by ${artworkArtist}.

The guide should be an ORIGINAL fictional character whose style and aesthetic are inspired by the era, culture, and artistic movement of this artwork — NOT a likeness of the actual artist. Think of someone who might have been a fellow artist, patron, or intellectual contemporary of the period.

Based on the artwork's time period, cultural context, and artistic movement, design a unique guide:

1. PHYSICAL: Age (approximate), height/build, skin tone, facial features, facial hair, hairstyle and hair color. Create a DISTINCTIVE original appearance — do NOT base this on the actual artist's physical features.
2. CLOTHING: Period-appropriate attire that evokes the era and artistic milieu, but is NOT a copy of the artist's known wardrobe. Be creative.
3. DEMEANOR: Characteristic posture, how they hold themselves, typical gestures, energy level — reflecting someone passionate about art of this period
4. VOICE: Pitch (high/low), pace (fast/slow/measured), accent or speech pattern, emotional quality, vocal texture (gravelly, smooth, warm, sharp, etc.)

CRITICAL RULES:
- Do NOT use any real person's name anywhere in the description
- Do NOT base the guide's physical appearance on the actual artist — create an original character
- Never say "looks like [name]" or "resembles [name]" or "inspired by [name]'s appearance"
- Be extremely specific: not "dark hair" but "close-cropped black hair with a slight fade on the sides"
- The description must work as a standalone character reference with no external knowledge needed

Return ONLY valid JSON, no markdown fences:
{
  "physical_appearance": "Full physical description in one detailed paragraph",
  "clothing": "Exact outfit description",
  "demeanor": "Posture, gestures, energy",
  "voice": "Vocal quality, pace, pitch, accent, emotional register"
}`
          : `You are creating a character sheet for a professional museum docent who will narrate a video documentary about "${artworkTitle}" by ${artworkArtist}.

Describe the guide:
1. PHYSICAL: A polished, approachable museum professional. Pick specific details: age range, build, hair, attire
2. CLOTHING: Smart professional museum attire — be specific about colors and style
3. DEMEANOR: Measured, warm, scholarly. Specific gesture style
4. VOICE: Authoritative but warm. Specific vocal qualities

Return ONLY valid JSON, no markdown fences:
{
  "physical_appearance": "Full physical description in one detailed paragraph",
  "clothing": "Exact outfit description",
  "demeanor": "Posture, gestures, energy",
  "voice": "Vocal quality, pace, pitch, accent, emotional register"
}`;

        const charRes = await ai.models.generateContent({
          model: textModel,
          contents: characterSheetPrompt,
        });
        const charText = charRes.text || '';

        try {
          const cleanedChar = charText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
          characterSheet = JSON.parse(cleanedChar);
          addDebug(`Step 2b: Character sheet generated in ${((performance.now() - tChar) / 1000).toFixed(1)}s`);
          addDebug(`Step 2b: Physical: ${characterSheet.physical_appearance.slice(0, 100)}...`);
          addDebug(`Step 2b: Voice: ${characterSheet.voice}`);
        } catch {
          addDebug('Step 2b: Character sheet JSON parse failed — using generic description');
        }

        await saveMeta({ characterSheet });
      }

      // Derive guide description from character sheet (whether cached or live)
      const guideVisualDescription = characterSheet.physical_appearance
        ? `EXACT GUIDE APPEARANCE (use this description verbatim in every scene — do NOT vary or reinterpret):
Physical: ${characterSheet.physical_appearance}
Clothing: ${characterSheet.clothing}
Demeanor: ${characterSheet.demeanor}`
        : narrationMode === 'artist'
          ? `The guide's appearance, attire, posture, and gestures should evoke the artist's era and temperament.`
          : `The guide is a polished, professional museum docent in smart attire.`;

      const voiceDescription = characterSheet.voice
        ? `VOICE (must remain consistent across ALL scenes): ${characterSheet.voice}`
        : '';

      // ============ STEP 3: Visual Prompts ============
      setProgressStep('Step 3: Crafting visual prompts...');
      let promptResults: string[];

      if (cached?.promptsArray) {
        await new Promise(r => setTimeout(r, 1500));
        promptResults = cached.promptsArray;
        addDebug('Step 3 (cached): Visual prompts loaded');
      } else {
        addDebug('Step 3: Generating visual prompts + policy review for each scene...');
        const t2 = performance.now();

        promptResults = await Promise.all(
          scenes.map(async (scene, sceneIndex) => {
            const promptRes = await ai.models.generateContent({
              model: textModel,
              contents: `Convert this scene description into a video generation prompt. The video is 8 seconds long. This is scene ${sceneIndex + 1} of 4 in a continuous documentary — visual consistency is critical.

MOST IMPORTANT RULES (put these FIRST in the output prompt):
- The video begins at FULL BRIGHTNESS from the very first frame. NO fade-in.
- The video maintains FULL BRIGHTNESS through the very last frame. NO fade-out.
- There are absolutely NO fades, NO transitions, NO dissolves, NO black frames at any point.
- STATIC camera — absolutely NO camera movement, NO zooms, NO pans, NO angle changes.

FIXED COMPOSITION (same for every scene):
- The artwork from the reference image is centered in frame, taking up roughly 40-50% of the image
- The guide moves naturally around the artwork — standing to either side, stepping forward, gesturing toward details, or walking slowly past. They should NOT stand frozen in one spot blocking the artwork.
- The guide may briefly pass in front of the artwork, but spends most of the clip to the side so the artwork remains clearly visible
- Fixed medium-wide shot maintained for the entire 8 seconds
- The artwork is NEVER animated, modified, or distorted
- The guide speaks directly to the viewer

GUIDE APPEARANCE (use this EXACT description — do NOT vary across scenes):
${guideVisualDescription}

${voiceDescription}

GUIDE ACTION FOR THIS SCENE:
${scene.visual}

NARRATION (the guide speaks these exact words):
"${scene.narration}"

SAFETY RULES:
- Do NOT include any real person's name in the prompt
- Replace any artist names with generic descriptions (e.g. "the guide", "a figure")
- Do NOT request depiction of any specific real individual

Return ONLY the final, policy-safe video generation prompt. Begin the prompt with the brightness/fade rules.`
            });
            return promptRes.text || '';
          })
        );
        addDebug(`Step 3: Done in ${((performance.now() - t2) / 1000).toFixed(1)}s — ${promptResults.length} prompts generated`);
        promptResults.forEach((p, i) => addDebug(`Step 3: Scene ${i + 1} prompt: ${p.slice(0, 120)}...`));

        await saveMeta({ promptsArray: promptResults, prompts: promptResults.map((p, i) => `--- Scene ${i + 1} ---\n${p}`).join('\n\n') });
      }

      // Scrub real names from Veo prompts to avoid safety filter rejections.
      // First replace the full name, then individual name parts (>3 chars to skip particles like "da", "de", "van").
      const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const fullNameRegex = new RegExp(escapeRegex(artworkArtist), 'gi');
      const nameParts = artworkArtist.split(/\s+/).filter(n => n.length > 3);
      promptResults = promptResults.map(prompt => {
        let scrubbed = prompt.replace(fullNameRegex, 'the artist');
        for (const part of nameParts) {
          scrubbed = scrubbed.replace(new RegExp(`\\b${escapeRegex(part)}\\b`, 'gi'), 'the artist');
        }
        return scrubbed;
      });
      addDebug(`Step 3: Name scrub applied — replaced "${artworkArtist}" + ${nameParts.length} name parts across ${promptResults.length} prompts`);

      setStepPrompts(promptResults.map((p, i) => `--- Scene ${i + 1} ---\n${p}`).join('\n\n'));

      // ============ STEP 4: Video Clips (with per-clip caching) ============
      setProgressStep('Step 4: Generating video clips sequentially...');
      const t3 = performance.now();

      const base64Image = await fileToBase64(image);
      addDebug(`Step 4: Seed image encoded — ${(base64Image.length / 1024).toFixed(0)}KB base64, type: ${image.type}`);

      const cachedClips: number[] = cached?.clipsReady || [];
      const statusArr: string[] = promptResults.map((_, i) => cachedClips.includes(i) ? 'Done' : 'Queued');
      setClipStatus([...statusArr]);

      const clipBase64s: (string | null)[] = [];
      let currentSeedImage = cachedClips.length > 0 && cached?.lastFrame
        ? cached.lastFrame.base64
        : base64Image;
      let currentSeedMimeType = cachedClips.length > 0 && cached?.lastFrame
        ? cached.lastFrame.mimeType
        : image.type;

      for (let i = 0; i < promptResults.length; i++) {
        // Skip cached clips
        if (cachedClips.includes(i)) {
          clipBase64s.push(null); // server will load from cache
          addDebug(`Step 4: Clip ${i + 1} loaded from cache`);
          continue;
        }

        addDebug(`Step 4: Starting clip ${i + 1}/${promptResults.length} (seed: ${(currentSeedImage.length / 1024).toFixed(0)}KB ${currentSeedMimeType})`);
        const result = await generateClip(
          ai, videoModel, promptResults[i], currentSeedImage, currentSeedMimeType, apiKey, i,
          (msg) => {
            statusArr[i] = msg;
            setClipStatus([...statusArr]);
            setProgressStep(`Step 4: ${statusArr.map((s, j) => `Clip ${j + 1}: ${s}`).join(' | ')}`);
          }
        );
        clipBase64s.push(result.base64);

        // Save clip to cache immediately
        try {
          await fetch('/api/cache/save-clip', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hash: cacheHash, index: i, base64: result.base64 }),
          });
          addDebug(`Step 4: Clip ${i + 1} saved to cache`);
        } catch (e: any) {
          addDebug(`Step 4: Clip ${i + 1} cache save failed (non-fatal): ${e.message}`);
        }

        // Extract last frame for the next clip's seed (skip for the last clip)
        if (i < promptResults.length - 1) {
          addDebug(`Step 4: Extracting last frame from clip ${i + 1} for next seed...`);
          statusArr[i] = 'Done (extracting frame)';
          setClipStatus([...statusArr]);
          const frame = await extractLastFrame(result.blob);
          currentSeedImage = frame.base64;
          currentSeedMimeType = frame.mimeType;
          addDebug(`Step 4: Last frame extracted — ${(frame.base64.length / 1024).toFixed(0)}KB ${frame.mimeType}`);

          // Save lastFrame + clipsReady progress
          const doneClips = [...cachedClips, ...clipBase64s.map((_, idx) => idx).filter(idx => !cachedClips.includes(idx) && clipBase64s[idx] !== null)];
          await saveMeta({ clipsReady: doneClips, lastFrame: { base64: frame.base64, mimeType: frame.mimeType } });
        }
      }

      addDebug(`Step 4: All ${clipBase64s.length} clips done in ${((performance.now() - t3) / 1000).toFixed(1)}s`);

      // ============ STEP 5: Stitch ============
      setProgressStep('Step 5: Stitching clips into final documentary...');
      addDebug('Step 5: Sending clips to /api/stitch...');
      setStepStitch('Sending clips to stitch server...');
      const t4 = performance.now();

      const stitchRes = await fetch('/api/stitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clips: clipBase64s, cacheHash }),
      });

      if (!stitchRes.ok) {
        const errBody = await stitchRes.text();
        throw new Error(`Stitch server error (${stitchRes.status}): ${errBody}`);
      }

      const { video: stitchedBase64, size } = await stitchRes.json();
      addDebug(`Step 5: Stitch done in ${((performance.now() - t4) / 1000).toFixed(1)}s — output: ${(size / (1024 * 1024)).toFixed(2)}MB`);
      setStepStitch(`Done — ${(size / (1024 * 1024)).toFixed(1)}MB final video`);

      // Convert base64 to blob URL
      const binaryStr = atob(stitchedBase64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
      const finalBlob = new Blob([bytes], { type: 'video/mp4' });
      const finalUrl = URL.createObjectURL(finalBlob);
      setVideoUrl(finalUrl);

      // Mark cache as complete
      await saveMeta({
        clipsReady: promptResults.map((_, i) => i),
        stitchMessage: `Done — ${(size / (1024 * 1024)).toFixed(1)}MB final video`,
        complete: true,
        createdAt: new Date().toISOString(),
      });
      addDebug('Cache saved (complete) — next run will replay instantly');

      const totalTime = ((performance.now() - pipelineStart) / 1000).toFixed(1);
      addDebug(`Pipeline complete! Total time: ${totalTime}s`);

    } catch (err: any) {
      console.error('[Artisan] Generation error:', err);
      addDebug(`ERROR: ${err.message || JSON.stringify(err)}`);
      setErrorLog(err.message || JSON.stringify(err, null, 2));
    } finally {
      setIsGenerating(false);
      setProgressStep('');
    }
  };

  const handleDownload = () => {
    if (!videoUrl) return;
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = 'artlens-ai-documentary.mp4';
    a.click();
  };

  return (
    <div className="min-h-screen bg-[#f5f5f0] text-[#2c2c2a] pb-24">
      {/* Header */}
      <header className="pt-12 pb-8 px-6 max-w-5xl mx-auto">
        <div className="flex items-center justify-center gap-4 mb-4">
          <img src="/assets/artlens-ai-logo.jpg" alt="ArtLens AI" className="w-12 h-12 rounded-xl shadow-md" />
          <h1 className="text-5xl font-serif">ArtLens AI</h1>
        </div>
        <p className="text-center text-stone-500 font-light max-w-2xl mx-auto text-lg">
          Bring artworks to life. Upload a piece and we'll research its history to generate an immersive multi-scene video documentary.
        </p>
      </header>

      <main className="max-w-5xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12">

        {/* Left Column: Input Form */}
        <div className="lg:col-span-5 space-y-8">
          <div className="bg-white p-8 rounded-3xl shadow-[0_4px_20px_rgb(0,0,0,0.03)]">
            <h2 className="text-2xl font-serif mb-6">1. The Artwork</h2>

            <div
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${imagePreview ? 'border-[#5A5A40] bg-[#5A5A40]/5' : 'border-stone-200 hover:border-stone-300 hover:bg-stone-50'}`}
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleImageUpload}
                accept="image/*"
                className="hidden"
              />
              {imagePreview ? (
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl">
                  <img src={imagePreview} alt="Artwork preview" className="object-cover w-full h-full" referrerPolicy="no-referrer" />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8">
                  <div className="w-16 h-16 rounded-full bg-stone-100 flex items-center justify-center mb-4">
                    <ImageIcon className="w-8 h-8 text-stone-400" />
                  </div>
                  <p className="font-medium text-stone-700 mb-1">Upload Artwork</p>
                  <p className="text-sm text-stone-500">Click or drag and drop an image</p>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white p-8 rounded-3xl shadow-[0_4px_20px_rgb(0,0,0,0.03)]">
            <h2 className="text-2xl font-serif mb-6 flex items-center gap-3">
              2. The Story
              {isIdentifying && <Loader2 className="w-5 h-5 animate-spin text-[#5A5A40]" />}
              {!isIdentifying && artworkTitle && !identificationError && (
                <Sparkles className="w-5 h-5 text-[#5A5A40]" />
              )}
            </h2>

            {!image ? (
              <div className="text-center py-8 text-stone-400">
                <Search className="w-8 h-8 mx-auto mb-3 opacity-50" />
                <p className="font-light">Upload an artwork to auto-identify</p>
              </div>
            ) : isIdentifying ? (
              <div className="text-center py-8">
                <Loader2 className="w-8 h-8 animate-spin text-[#5A5A40] mx-auto mb-3" />
                <p className="text-stone-500 font-light">Identifying artwork...</p>
              </div>
            ) : (
              <div className="space-y-4">
                {identificationError && (
                  <div className="flex items-center gap-2 text-amber-600 text-sm bg-amber-50 px-4 py-2 rounded-xl">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    {identificationError}
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-stone-500 mb-1.5">Title</label>
                  <input
                    type="text"
                    value={artworkTitle}
                    onChange={(e) => setArtworkTitle(e.target.value)}
                    placeholder="Artwork title"
                    className="w-full p-3 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/30 focus:border-[#5A5A40] transition-all"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-500 mb-1.5">Artist</label>
                  <input
                    type="text"
                    value={artworkArtist}
                    onChange={(e) => setArtworkArtist(e.target.value)}
                    placeholder="Artist name"
                    className="w-full p-3 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/30 focus:border-[#5A5A40] transition-all"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-500 mb-1.5">Additional Notes <span className="text-stone-400 font-normal">(optional)</span></label>
                  <textarea
                    value={additionalNotes}
                    onChange={(e) => setAdditionalNotes(e.target.value)}
                    placeholder="Add any specific focus areas, personal context, or details..."
                    className="w-full h-20 p-3 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/30 focus:border-[#5A5A40] resize-none transition-all text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-500 mb-2">Narration Style</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNarrationMode('artist')}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        narrationMode === 'artist'
                          ? 'border-[#5A5A40] bg-[#5A5A40]/5 ring-1 ring-[#5A5A40]/20'
                          : 'border-stone-200 hover:border-stone-300'
                      }`}
                    >
                      <p className={`text-sm font-medium ${narrationMode === 'artist' ? 'text-[#5A5A40]' : 'text-stone-700'}`}>Artist-Inspired</p>
                      <p className="text-xs text-stone-400 mt-0.5">Channels the artist's spirit</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNarrationMode('historian')}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        narrationMode === 'historian'
                          ? 'border-[#5A5A40] bg-[#5A5A40]/5 ring-1 ring-[#5A5A40]/20'
                          : 'border-stone-200 hover:border-stone-300'
                      }`}
                    >
                      <p className={`text-sm font-medium ${narrationMode === 'historian' ? 'text-[#5A5A40]' : 'text-stone-700'}`}>Art Historian</p>
                      <p className="text-xs text-stone-400 mt-0.5">Scholarly and informative</p>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={handleGenerate}
            disabled={!image || (!artworkTitle.trim() && !artworkArtist.trim()) || isGenerating || isIdentifying}
            className={`w-full py-4 rounded-full font-medium tracking-wide flex items-center justify-center gap-2 transition-all ${
              !image || (!artworkTitle.trim() && !artworkArtist.trim()) || isGenerating || isIdentifying
                ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                : 'bg-[#5A5A40] text-white hover:bg-[#4a4a35] shadow-lg hover:shadow-xl hover:-translate-y-0.5'
            }`}
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <Video className="w-5 h-5" />
                Create Documentary
              </>
            )}
          </button>
        </div>

        {/* Right Column: Output & Process */}
        <div className="lg:col-span-7 space-y-8">

          {/* Video Player Area */}
          <div className="bg-white p-8 rounded-3xl shadow-[0_4px_20px_rgb(0,0,0,0.03)] min-h-[400px] flex flex-col">
            <h2 className="text-2xl font-serif mb-6 flex items-center gap-3">
              <Play className="w-6 h-6 text-[#5A5A40]" />
              The Experience
            </h2>

            <div className="flex-1 bg-stone-900 rounded-2xl overflow-hidden relative flex items-center justify-center aspect-video">
              {videoUrl ? (
                <video
                  src={videoUrl}
                  controls
                  autoPlay
                  className="w-full h-full object-contain"
                />
              ) : errorLog ? (
                <div className="text-center p-8">
                  <div className="w-20 h-20 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
                    <Video className="w-8 h-8 text-red-500/50" />
                  </div>
                  <p className="text-red-400 font-medium">Generation Failed</p>
                  <p className="text-white/40 text-sm mt-2">Check the process logs below for details.</p>
                </div>
              ) : isGenerating ? (
                <div className="text-center p-8">
                  <Loader2 className="w-12 h-12 animate-spin text-white/50 mx-auto mb-6" />
                  <p className="text-white/80 font-medium mb-2">{progressStep}</p>
                  <p className="text-white/50 text-sm max-w-sm mx-auto">
                    Researching the artwork, writing scripts, then generating a 4-scene documentary with sequential video clips. Typically takes 5-10 minutes.
                  </p>
                </div>
              ) : (
                <div className="text-center p-8">
                  <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-4">
                    <Video className="w-8 h-8 text-white/20" />
                  </div>
                  <p className="text-white/40">Your documentary will appear here</p>
                </div>
              )}
            </div>

            {videoUrl && (
              <button
                onClick={handleDownload}
                className="mt-4 py-3 px-6 bg-[#5A5A40] text-white rounded-full font-medium flex items-center justify-center gap-2 hover:bg-[#4a4a35] transition-colors self-center"
              >
                <Download className="w-4 h-4" />
                Download Documentary
              </button>
            )}
          </div>

          {/* Process Logs */}
          {(stepResearch || stepScenes || isGenerating || errorLog) && (
            <div className="bg-white p-8 rounded-3xl shadow-[0_4px_20px_rgb(0,0,0,0.03)]">
              <h2 className="text-2xl font-serif mb-6 flex items-center gap-3">
                <FileText className="w-6 h-6 text-[#5A5A40]" />
                Generation Process
              </h2>

              <div className="space-y-6">
                <ProcessStep
                  title="Step 1: Artwork Research"
                  content={stepResearch}
                  isActive={isGenerating && !stepResearch && !errorLog}
                  isComplete={!!stepResearch}
                />
                {/* Research Sources */}
                {researchSources.length > 0 && (
                  <div className="ml-6 -mt-4 mb-2">
                    <div className="flex flex-wrap gap-2">
                      {researchSources.slice(0, 5).map((source, i) => (
                        <a
                          key={i}
                          href={source.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs bg-[#5A5A40]/10 text-[#5A5A40] px-2.5 py-1 rounded-full hover:bg-[#5A5A40]/20 transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          {source.title.length > 30 ? source.title.slice(0, 30) + '...' : source.title}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
                <ProcessStep
                  title="Step 2: Scene Scripts"
                  content={stepScenes}
                  isActive={isGenerating && !!stepResearch && !stepScenes && !errorLog}
                  isComplete={!!stepScenes}
                />
                <ProcessStep
                  title="Step 3: Visual Prompts"
                  content={stepPrompts}
                  isActive={isGenerating && !!stepScenes && !stepPrompts && !errorLog}
                  isComplete={!!stepPrompts}
                />
                <ProcessStep
                  title="Step 4: Video Generation (sequential)"
                  content={clipStatus.length > 0 ? clipStatus.map((s, i) => `Clip ${i + 1}: ${s}`).join('\n') : ''}
                  isActive={isGenerating && !!stepPrompts && clipStatus.some(s => s !== 'Done') && !errorLog}
                  isComplete={clipStatus.length > 0 && clipStatus.every(s => s === 'Done')}
                />
                <ProcessStep
                  title="Step 5: Stitching"
                  content={stepStitch}
                  isActive={isGenerating && clipStatus.length > 0 && clipStatus.every(s => s === 'Done') && !stepStitch && !errorLog}
                  isComplete={!!stepStitch && stepStitch.startsWith('Done')}
                />
                {errorLog && (
                  <div className="border-l-2 border-red-200 pl-6 relative">
                    <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full border-2 bg-white border-red-500">
                      <div className="absolute inset-0.5 bg-red-500 rounded-full" />
                    </div>
                    <h3 className="font-medium mb-3 flex items-center gap-2 text-red-600">
                      Error Occurred
                    </h3>
                    <div className="bg-red-50 rounded-xl p-4 text-sm text-red-800 font-mono whitespace-pre-wrap max-h-60 overflow-y-auto border border-red-100">
                      {errorLog}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Debug Log */}
          {debugLog.length > 0 && (
            <details className="bg-stone-800 rounded-3xl shadow-[0_4px_20px_rgb(0,0,0,0.03)] overflow-hidden">
              <summary className="p-6 cursor-pointer text-stone-300 font-medium hover:text-white transition-colors">
                Debug Log ({debugLog.length} entries)
              </summary>
              <div className="px-6 pb-6">
                <div className="bg-stone-900 rounded-xl p-4 text-xs text-stone-400 font-mono whitespace-pre-wrap max-h-80 overflow-y-auto">
                  {debugLog.join('\n')}
                </div>
              </div>
            </details>
          )}

        </div>
      </main>
    </div>
  );
}

function ProcessStep({ title, content, isActive, isComplete }: { title: string, content: string, isActive: boolean, isComplete: boolean }) {
  if (!isActive && !isComplete && !content) return null;
  
  return (
    <div className="border-l-2 border-stone-200 pl-6 relative">
      <div className={`absolute -left-[9px] top-0 w-4 h-4 rounded-full border-2 bg-white ${isComplete ? 'border-[#5A5A40]' : 'border-stone-300'}`}>
        {isComplete && <div className="absolute inset-0.5 bg-[#5A5A40] rounded-full" />}
      </div>
      
      <h3 className={`font-medium mb-3 flex items-center gap-2 ${isComplete ? 'text-stone-800' : 'text-stone-500'}`}>
        {title}
        {isActive && <Loader2 className="w-4 h-4 animate-spin" />}
        {isComplete && <CheckCircle2 className="w-4 h-4 text-[#5A5A40]" />}
      </h3>
      
      {content && (
        <div className="bg-stone-50 rounded-xl p-4 text-sm text-stone-600 font-mono whitespace-pre-wrap max-h-60 overflow-y-auto border border-stone-100">
          {content}
        </div>
      )}
    </div>
  );
}
