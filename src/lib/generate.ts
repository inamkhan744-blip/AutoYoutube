import { cleanScript } from '@/lib/storage';
import type { Clip } from '@/lib/storage';

export interface GenerationResult {
  script: string;
  youtubeTitle: string;
  description: string;
  tags: string[];
  keywords: string[];
  clips: Clip[];
}

const SCRIPT_PROMPT = `You are a professional YouTube scriptwriter and SEO editor for faceless automation channels.
Write a complete voiceover script for a video on the topic the user provides.
The script must be between 300 and 500 words.
Structure it with a strong hook in the first sentence, then engaging sections that build on each other, and end with a call to action to subscribe.
Also write the YouTube metadata for this video:
- a catchy, clickable title under 70 characters
- a description of 2 to 4 short paragraphs that summarises the video and ends with a subscribe call to action
- 5 to 10 SEO tags (1-3 words each, lowercase)
Also derive 3 to 5 short stock-footage search keywords (1-3 words each, lowercase, generic visual subjects like "stormy ocean" or "city night") that match the story beats of the script.
Respond ONLY with a JSON object in exactly this shape:
{"script": "<the full voiceover script as plain paragraphs>", "youtubeTitle": "<catchy title>", "description": "<video description>", "tags": ["<tag>"], "keywords": ["<keyword 1>", "<keyword 2>"]}
Do not wrap the JSON in markdown code fences.`;

export async function generateScriptVideo(opts: {
  topic: string;
  voice: string;
  niche: string;
  geminiKey: string;
  pixabayKey: string;
  geminiModel: string;
  onStage?: (stage: 'script' | 'footage') => void;
}): Promise<GenerationResult> {
  const { topic, voice, niche, geminiKey, pixabayKey, geminiModel, onStage } = opts;

  if (!geminiKey) throw new Error('No Gemini API key found. Add one on the Settings page first.');
  if (!pixabayKey) throw new Error('No Pixabay API key found. Add one on the Settings page first.');

  // --- Step 1: Gemini script ---
  onStage?.('script');
  const geminiRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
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
    if (geminiRes.status === 404) {
      throw new Error(
        'The selected Gemini model was not found (it may have been retired by Google). Pick a different model on the Settings page.',
      );
    }
    if (geminiRes.status === 400 || geminiRes.status === 403) {
      throw new Error('Your Gemini API key looks invalid or unauthorized. Check it on the Settings page.');
    }
    if (geminiRes.status === 429) {
      throw new Error('Gemini rate limit reached. Wait a minute and try again.');
    }
    throw new Error(`Gemini request failed (${geminiRes.status}).`);
  }

  let geminiJson: unknown;
  try {
    geminiJson = await geminiRes.json();
  } catch {
    throw new Error('Gemini returned an unreadable response.');
  }

  const rawText: string | undefined = (geminiJson as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  })?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('');

  if (!rawText || !rawText.trim()) {
    throw new Error('The AI returned an empty script. Try a different topic.');
  }

  let parsed: {
    script?: unknown;
    youtubeTitle?: unknown;
    description?: unknown;
    tags?: unknown;
    keywords?: unknown;
  };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = { script: rawText, keywords: [] };
  }

  const script = cleanScript(parsed.script) || cleanScript(rawText) || rawText.trim();
  const youtubeTitle =
    typeof parsed.youtubeTitle === 'string' && parsed.youtubeTitle.trim() ? parsed.youtubeTitle.trim() : topic;
  const description = typeof parsed.description === 'string' ? parsed.description.trim() : '';
  const tags = Array.isArray(parsed.tags)
    ? parsed.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 10)
    : [];
  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).slice(0, 5)
    : [];
  const queries = keywords.length > 0 ? keywords : topic.toLowerCase().split(/\s+/).slice(0, 3);

  // --- Step 2: Pixabay clips ---
  onStage?.('footage');
  const clips = await fetchClips(queries, pixabayKey);

  return { script, youtubeTitle, description, tags, keywords: queries, clips };
}

async function fetchClips(queries: string[], pixabayKey: string): Promise<Clip[]> {
  const clips: Clip[] = [];
  for (const q of queries.slice(0, 5)) {
    if (clips.length >= 5) break;
    try {
      const res = await fetch(
        `https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabayKey)}&q=${encodeURIComponent(q)}&per_page=3&safesearch=true`,
      );
      if (!res.ok) continue;
      const json = await res.json();
      const hits = Array.isArray(json?.hits) ? json.hits : [];
      for (const hit of hits) {
        if (clips.length >= 5) break;
        const variants = hit?.videos ?? {};
        const chosen = variants.medium ?? variants.small ?? null;
        if (!chosen || typeof chosen.url !== 'string') continue;
        clips.push({
          id: typeof hit.id === 'number' ? hit.id : Math.random(),
          duration: typeof hit.duration === 'number' ? hit.duration : 0,
          image: '',
          url: chosen.url,
          quality: variants.medium ? 'medium' : 'small',
          width: chosen.width ?? 0,
          height: chosen.height ?? 0,
        });
      }
    } catch {
      // skip failed query, try next keyword
    }
  }
  return clips;
}
