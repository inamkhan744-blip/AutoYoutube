import type { Clip } from '@/lib/storage';

export interface GenerationResult {
  script: string;
  keywords: string[];
  clips: Clip[];
}

const SCRIPT_PROMPT = `You are a professional YouTube scriptwriter for faceless automation channels.
Write a complete voiceover script for a video on the topic the user provides.
The script must be between 300 and 500 words.
Structure it with a strong hook in the first sentence, then engaging sections that build on each other, and end with a call to action to subscribe.
Also derive 3 to 5 short stock-footage search keywords (1-3 words each, lowercase, generic visual subjects like "stormy ocean" or "city night") that match the story beats of the script.
Respond ONLY with a JSON object in exactly this shape:
{"script": "<the full voiceover script as plain paragraphs>", "keywords": ["<keyword 1>", "<keyword 2>"]}
Do not wrap the JSON in markdown code fences.`;

function friendlyGeminiError(status: number): string {
  if (status === 400 || status === 403) {
    return 'Your Gemini API key looks invalid or unauthorized. Check it on the Settings page.';
  }
  if (status === 429) {
    return 'Gemini rate limit reached. Wait a minute and try again.';
  }
  return `Gemini request failed (${status}).`;
}

export async function generateScriptVideo(opts: {
  topic: string;
  voice: string;
  niche: string;
  geminiKey: string;
  pexelsKey: string;
  onStage?: (stage: 'script' | 'footage') => void;
}): Promise<GenerationResult> {
  const { topic, voice, niche, geminiKey, pexelsKey, onStage } = opts;

  if (!geminiKey) throw new Error('No Gemini API key found. Add one on the Settings page first.');
  if (!pexelsKey) throw new Error('No Pexels API key found. Add one on the Settings page first.');

  // --- Step 1: Gemini script ---
  onStage?.('script');
  const geminiRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: `${SCRIPT_PROMPT}\n\nTopic: ${topic}\nVoice style: ${voice}\nNiche: ${niche}` }],
          },
        ],
        generationConfig: {
          temperature: 0.8,
          maxOutputTokens: 2048,
          responseMimeType: 'application/json',
        },
      }),
    },
  );

  if (!geminiRes.ok) {
    throw new Error(friendlyGeminiError(geminiRes.status));
  }

  const geminiJson = await geminiJson_await(geminiRes);
  const rawText: string | undefined = geminiJson?.candidates?.[0]?.content?.parts
    ?.map((p: { text?: string }) => p.text ?? '')
    .join('');

  if (!rawText || !rawText.trim()) {
    throw new Error('The AI returned an empty script. Try a different topic.');
  }

  let parsed: { script?: string; keywords?: unknown };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = { script: rawText, keywords: [] };
  }

  const script = typeof parsed.script === 'string' && parsed.script.trim() ? parsed.script.trim() : rawText.trim();
  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).slice(0, 5)
    : [];
  const queries = keywords.length > 0 ? keywords : topic.toLowerCase().split(/\s+/).slice(0, 3);

  // --- Step 2: Pexels clips ---
  onStage?.('footage');
  const clips = await fetchClips(queries, pexelsKey);

  return { script, keywords: queries, clips };
}

async function geminiJson_await(res: Response) {
  try {
    return await res.json();
  } catch {
    throw new Error('Gemini returned an unreadable response.');
  }
}

async function fetchClips(queries: string[], pexelsKey: string): Promise<Clip[]> {
  const clips: Clip[] = [];
  for (const q of queries.slice(0, 5)) {
    if (clips.length >= 5) break;
    try {
      const res = await fetch(
        `https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&per_page=3&orientation=landscape`,
        { headers: { Authorization: pexelsKey } },
      );
      if (res.status === 401 || res.status === 403) {
        throw new Error('Your Pexels API key looks invalid. Check it on the Settings page.');
      }
      if (!res.ok) continue;
      const json = await res.json();
      const videos = Array.isArray(json?.videos) ? json.videos : [];
      for (const v of videos) {
        if (clips.length >= 5) break;
        const files = Array.isArray(v?.video_files) ? v.video_files : [];
        const best =
          files
            .filter((f: { file_type?: string; link?: string }) => f?.file_type === 'video/mp4' && typeof f?.link === 'string')
            .sort((a: { width?: number }, b: { width?: number }) => (b.width ?? 0) - (a.width ?? 0))
            .find((f: { width?: number }) => (f.width ?? 0) <= 1920) ?? null;
        if (best) {
          clips.push({
            id: v.id,
            duration: typeof v.duration === 'number' ? v.duration : 0,
            image: typeof v.image === 'string' ? v.image : '',
            url: best.link,
            quality: typeof best.quality === 'string' ? best.quality : 'hd',
            width: best.width ?? 0,
            height: best.height ?? 0,
          });
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Pexels API key')) throw err;
      // skip failed query, try next keyword
    }
  }
  return clips;
}
