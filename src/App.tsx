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
          <h1 className="text-4xl font-serif mb-4 text-[#2c2c2a]">Artisan Lens</h1>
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
      const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || '';
      const ai = new GoogleGenAI({ apiKey });
      const textModel = 'gemini-3-flash-preview';
      const videoModel = 'veo-3.1-fast-generate-preview';
      const pipelineStart = performance.now();

      addDebug(`Pipeline starting — text: ${textModel}, video: ${videoModel}`);
      addDebug(`API key present: ${!!apiKey} (${apiKey.slice(0, 8)}...)`);
      addDebug(`Artwork: "${artworkTitle}" by ${artworkArtist} | Narration: ${narrationMode}`);

      // Step 1: Research artwork via Google Search grounding
      setProgressStep('Step 1: Researching artwork...');
      addDebug('Step 1: Researching artwork via Google Search grounding...');
      const tResearch = performance.now();

      // Encode image for research (gives Gemini visual context alongside search)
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

      const researchText = researchRes.text || '';
      addDebug(`Step 1: Research done in ${((performance.now() - tResearch) / 1000).toFixed(1)}s (${researchText.length} chars)`);

      // Try to parse structured dossier JSON, fall back to prose
      let researchDossier: any = null;
      try {
        const cleanedResearch = researchText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        researchDossier = JSON.parse(cleanedResearch);
        addDebug(`Step 1: Structured dossier parsed successfully — ${researchDossier.cinematic_hooks_for_documentary?.length || 0} hooks, ${researchDossier.direct_primary_source_quotes?.length || 0} quotes`);
      } catch {
        addDebug('Step 1: JSON parse failed — falling back to prose research (pipeline continues)');
      }

      // Extract grounding sources
      const groundingChunks = (researchRes as any).candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources = groundingChunks
        .filter((c: any) => c.web)
        .map((c: any) => ({ title: c.web?.title || 'Source', url: c.web?.uri || '' }));
      addDebug(`Step 1: ${sources.length} grounding sources found`);
      sources.forEach((s: any, i: number) => addDebug(`  Source ${i + 1}: ${s.title} — ${s.url}`));

      setResearchSources(sources);
      setStepResearch(researchText);

      // Step 2: Generate 4 scene scripts
      setProgressStep('Step 2: Writing scene scripts...');
      addDebug(`Step 2: Generating 4 scene scripts (mode: ${narrationMode})...`);
      const t1 = performance.now();

      const scenePersona = narrationMode === 'artist'
        ? `The narrator is a museum guide who deeply channels the spirit and emotional world of the original artist. They speak as though they lived through the creation of this work — slipping into first person at times, conveying the artist's passion, pain, obsessions, and creative philosophy.

The guide doesn't just explain the art — they make the viewer FEEL what the artist felt. Their language mirrors the artist's known personality: if the artist was fiery and confrontational, the guide is bold and provocative. If the artist was melancholic and introspective, the guide speaks softly with quiet intensity. If the artist was joyful and exuberant, the guide radiates warmth and wonder.

The narration should be emotionally raw and authentic — like the artist's own soul speaking through the guide. Use the artist's known vocabulary, cadence, and worldview to inform the dialogue.`
        : `The narrator is a knowledgeable and engaging museum guide — an art historian who brings deep expertise with genuine warmth. They are informative yet accessible, weaving scholarly insight with storytelling that draws viewers in.

The guide speaks with authority but not detachment. They share fascinating details, historical context, and expert analysis while maintaining an approachable, conversational tone.`;

      // Build research context — use structured dossier if available, otherwise prose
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
    "visual": "Detailed visual description of what happens in this 8-second clip",
    "narration": "Exact words the museum guide speaks during this clip"
  },
  {
    "scene": 2,
    "title": "Technical Detail",
    "visual": "Detailed visual description of what happens in this 8-second clip",
    "narration": "Exact words the museum guide speaks during this clip"
  },
  {
    "scene": 3,
    "title": "Emotional Context",
    "visual": "Detailed visual description of what happens in this 8-second clip",
    "narration": "Exact words the museum guide speaks during this clip"
  },
  {
    "scene": 4,
    "title": "Closing Reflection",
    "visual": "Detailed visual description of what happens in this 8-second clip",
    "narration": "Exact words the museum guide speaks during this clip"
  }
]

Scene 1 (Introduction): The guide introduces the artwork and sets the emotional tone. Draw the viewer in immediately.
Scene 2 (Technical Detail): The guide examines brushwork, composition, technique — what makes this piece remarkable to the trained eye.
Scene 3 (Emotional Context): The story behind the piece — the artist's state of mind, historical tensions, hidden meanings. This is the emotional core.
Scene 4 (Closing Reflection): The guide delivers final thoughts, steps back. Leave the viewer with a lasting emotional impression.

Each scene's narration should be speakable in ~8 seconds (roughly 20-25 words). Use the cinematic hooks and primary source quotes from the research to anchor the narration.`
      });
      const scenesText = scenesRes.text || '';
      addDebug(`Step 2: Done in ${((performance.now() - t1) / 1000).toFixed(1)}s (${scenesText.length} chars)`);
      setStepScenes(scenesText);

      // Parse scenes JSON
      let scenes: Array<{ scene: number; title: string; visual: string; narration: string }>;
      try {
        const cleaned = scenesText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        scenes = JSON.parse(cleaned);
      } catch (parseErr) {
        addDebug(`Step 2: JSON parse FAILED. Raw output: ${scenesText.slice(0, 300)}`);
        throw new Error(`Failed to parse scene JSON from Gemini. Raw output:\n${scenesText}`);
      }
      addDebug(`Step 2: Parsed ${scenes.length} scenes: ${scenes.map(s => s.title).join(', ')}`);

      // Step 3: Generate video prompts for each scene + policy review
      setProgressStep('Step 3: Crafting visual prompts...');
      addDebug('Step 3: Generating visual prompts + policy review for each scene...');
      const t2 = performance.now();
      const guideVisualDescription = narrationMode === 'artist'
        ? `The guide's appearance, attire, posture, and gestures should evoke the artist's era and temperament — as though the artist's spirit inhabits them. Their body language reflects the emotional intensity of the artwork. They are deeply connected to the piece, sometimes reaching toward it, sometimes lost in thought. Their clothing and style feel authentically rooted in the artwork's time period and cultural context.`
        : `The guide is a polished, professional museum docent in smart attire. Their gestures are measured and deliberate, occasionally pointing to details in the artwork. They carry an air of scholarly authority with warmth.`;

      const promptResults = await Promise.all(
        scenes.map(async (scene) => {
          const promptRes = await ai.models.generateContent({
            model: textModel,
            contents: `Convert this scene description into a video generation prompt. The video is 8 seconds long.

Scene: ${scene.visual}
Narration (the guide speaks these words): "${scene.narration}"

GUIDE APPEARANCE AND DEMEANOR:
${guideVisualDescription}

STRICT RULES for the prompt:
- The artwork from the reference image MUST be visible and centered in frame for the ENTIRE clip
- STATIC camera — absolutely NO camera movement, NO zooms, NO pans, NO angle changes
- NO fades, NO transitions, NO dissolves, NO cuts
- Single continuous shot, fixed frame
- The guide stands beside the artwork, gesturing and speaking
- The artwork is NEVER animated, modified, or distorted
- The guide speaks directly to the viewer

SAFETY RULES:
- Do NOT include any real person's name in the prompt
- Replace any artist names with generic descriptions (e.g. "the guide", "a figure in period-appropriate attire")
- Do NOT request depiction of any specific real individual

Return ONLY the final, policy-safe video generation prompt.`
          });
          return promptRes.text || '';
        })
      );
      addDebug(`Step 3: Done in ${((performance.now() - t2) / 1000).toFixed(1)}s — ${promptResults.length} prompts generated`);
      promptResults.forEach((p, i) => addDebug(`Step 3: Scene ${i + 1} prompt: ${p.slice(0, 120)}...`));
      setStepPrompts(promptResults.map((p, i) => `--- Scene ${i + 1} ---\n${p}`).join('\n\n'));

      // Step 4: Generate video clips sequentially (last frame → next seed)
      setProgressStep('Step 4: Generating video clips sequentially...');
      const t3 = performance.now();

      const base64Image = await fileToBase64(image);
      addDebug(`Step 4: Seed image encoded — ${(base64Image.length / 1024).toFixed(0)}KB base64, type: ${image.type}`);

      const statusArr = scenes.map(() => 'Queued');
      setClipStatus([...statusArr]);

      const clipBase64s: string[] = [];
      let currentSeedImage = base64Image;
      let currentSeedMimeType = image.type;

      for (let i = 0; i < promptResults.length; i++) {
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

        // Extract last frame for the next clip's seed (skip for the last clip)
        if (i < promptResults.length - 1) {
          addDebug(`Step 4: Extracting last frame from clip ${i + 1} for next seed...`);
          statusArr[i] = 'Done (extracting frame)';
          setClipStatus([...statusArr]);
          const frame = await extractLastFrame(result.blob);
          currentSeedImage = frame.base64;
          currentSeedMimeType = frame.mimeType;
          addDebug(`Step 4: Last frame extracted — ${(frame.base64.length / 1024).toFixed(0)}KB ${frame.mimeType}`);
        }
      }

      addDebug(`Step 4: All ${clipBase64s.length} clips done in ${((performance.now() - t3) / 1000).toFixed(1)}s`);

      // Step 5: Stitch via server
      setProgressStep('Step 5: Stitching clips into final documentary...');
      addDebug('Step 5: Sending clips to /api/stitch...');
      setStepStitch('Sending clips to stitch server...');
      const t4 = performance.now();

      const stitchRes = await fetch('/api/stitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clips: clipBase64s }),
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
    a.download = 'artisan-lens-documentary.mp4';
    a.click();
  };

  return (
    <div className="min-h-screen bg-[#f5f5f0] text-[#2c2c2a] pb-24">
      {/* Header */}
      <header className="pt-12 pb-8 px-6 max-w-5xl mx-auto">
        <h1 className="text-5xl font-serif text-center mb-4">Artisan Lens</h1>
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
