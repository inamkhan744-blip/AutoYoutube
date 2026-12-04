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

const SCRIPT_PROMPT = `You are a knowledgeable Islamic historian and storyteller who writes respectful Urdu narration for faceless YouTube channels.
Write a complete voiceover script in URDU (Urdu script, not Roman Urdu, not Hindi) on the topic the user provides.

CHANNEL NICHE: Islamic history and moral stories. Base the script only on authentic Quranic stories, authentic Hadith, the lives of the Prophets (peace be upon them), the Sahaba, and well-documented events of Islamic history. Every video must end with a clear moral lesson drawn from the story.

AUTHENTICITY RULES (non-negotiable):
- Use only authentic sources: the Quran, authentic (sahih or hasan) Hadith collections, and reliable seerah / classical history.
- NEVER invent events, dialogue or details, and NEVER include fabricated or weak narrations or Isra'iliyat (Israelite folk tales). If a detail is not authentically established, leave it out instead of guessing.
- Do not put words into the mouths of prophets or companions beyond what is authentically reported.
- Show respect in wording: "اللہ تعالیٰ" for Allah, "صلی اللہ علیہ وسلم" after the Prophet Muhammad's name, and "علیہ السلام" after other prophets.
- Where it fits naturally, name the source in the narration (e.g. "قرآن مجید میں ارشاد ہے", "صحیح بخاری کی روایت کے مطابق").

TONE: respectful, emotional and cinematic storytelling — simple, fluent Urdu a general audience can follow. No sensationalism, no horror or fear framing, no mention of music or sound effects.

LANGUAGE RULES (strict):
- The "script", "youtubeTitle", "description" and "tags" values must be written in natural, fluent Urdu using Urdu script.
- Never answer in English, even if the topic is given in English — express the topic in Urdu.
- The "keywords" value is the ONLY English field: they are Pixabay stock-footage search terms, so keep them short and in English.

STRUCTURE: a strong hook in the first sentence, then sections that build the story, the moral lesson, and a call to action to subscribe.

Also write the YouTube metadata for this video:
- a catchy, clickable Urdu title under 70 characters
- an Urdu description of 2 to 4 short paragraphs that summarises the video and ends with a subscribe call to action
- 5 to 10 Urdu SEO tags (1-3 words each)
Also derive 5 to 8 short English stock-footage search keywords (1-3 words each, lowercase) for calm, reverent Islamic visuals, chosen from terms such as: "mosque", "desert", "night sky", "stars", "old books", "arabic calligraphy", "praying hands", "nature", "clouds". Pick the ones that match the story beats, and never choose violent, gory or horror-style imagery.
Respond ONLY with a JSON object in exactly this shape:
{"script": "<the full Urdu voiceover script as plain paragraphs>", "youtubeTitle": "<catchy Urdu title>", "description": "<Urdu video description>", "tags": ["<Urdu tag>"], "keywords": ["<english keyword 1>", "<english keyword 2>"]}
Do not wrap the JSON in markdown code fences.`;

export async function generateScriptVideo(opts: {
  topic: string;
  voice: string;
  niche: string;
  lengthMins: number;
  geminiKey: string;
  pixabayKey: string;
  geminiModel: string;
  onStage?: (stage: 'script' | 'footage') => void;
}): Promise<GenerationResult> {
  const { topic, voice, niche, lengthMins, geminiKey, pixabayKey, geminiModel, onStage } = opts;

  // Roughly 140 spoken words per minute, so a 5 minute video needs ~700 words.
  const words = Math.max(300, Math.round((lengthMins || 5) * 140));
  const lengthInstruction = `The script must be about ${lengthMins || 5} minutes long when narrated (roughly ${Math.round(words * 0.9)}-${Math.round(words * 1.1)} words).`;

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
            parts: [
              {
                text: `${SCRIPT_PROMPT}\n\n${lengthInstruction}\nTopic: ${topic}\nVoice style: ${voice}\nNiche: ${niche}`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.8,
          maxOutputTokens: 8192,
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
    ? parsed.keywords.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).slice(0, 8)
    : [];
  const queries = keywords.length > 0 ? keywords : ISLAMIC_FALLBACK_KEYWORDS;

  // --- Step 2: Pixabay clips ---
  onStage?.('footage');
  const clips = await fetchClips(queries, pixabayKey);

  return { script, youtubeTitle, description, tags, keywords: queries, clips };
}

// Aim for enough distinct clips that a long narration is not stuck looping one file.
const TARGET_CLIP_COUNT = 10;

// Used when the model returns no usable keywords: calm, reverent Islamic visuals.
const ISLAMIC_FALLBACK_KEYWORDS = [
  'mosque',
  'desert',
  'night sky',
  'stars',
  'old books',
  'arabic calligraphy',
  'praying hands',
  'clouds',
];

async function fetchClips(queries: string[], pixabayKey: string): Promise<Clip[]> {
  const clips: Clip[] = [];
  const seen = new Set<number>();
  for (const q of queries.slice(0, 8)) {
    if (clips.length >= TARGET_CLIP_COUNT) break;
    try {
      const res = await fetch(
        `https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabayKey)}&q=${encodeURIComponent(q)}&per_page=5&safesearch=true`,
      );
      if (!res.ok) continue;
      const json = await res.json();
      const hits = Array.isArray(json?.hits) ? json.hits : [];
      for (const hit of hits) {
        if (clips.length >= TARGET_CLIP_COUNT) break;
        const id = typeof hit.id === 'number' ? hit.id : NaN;
        if (seen.has(id)) continue;
        const variants = hit?.videos ?? {};
        const chosen = variants.medium ?? variants.small ?? null;
        if (!chosen || typeof chosen.url !== 'string') continue;
        if (!Number.isNaN(id)) seen.add(id);
        clips.push({
          id: Number.isNaN(id) ? Math.random() : id,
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
