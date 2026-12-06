import { cleanScript, visualStyleOption } from '@/lib/storage';
import type { Clip, VisualStyle } from '@/lib/storage';

export interface GenerationResult {
  script: string;
  youtubeTitle: string;
  /** Short hook burned onto the thumbnail. */
  thumbnailText: string;
  description: string;
  tags: string[];
  keywords: string[];
  clips: Clip[];
}

function buildScriptPrompt(niche: string, visualStyle?: string): string {
  const style = visualStyleOption(visualStyle);
  const isIslamic = /islam|muslim|quran|hadith|prophet|sahaba|anbiya/i.test(niche);
  const nicheLine = isIslamic
    ? 'CHANNEL NICHE: Islamic history and moral stories. Base the script only on authentic Quranic stories, authentic Hadith, the lives of the Prophets (peace be upon them), the Sahaba, and well-documented events of Islamic history. Every video must end with a clear moral lesson drawn from the story.'
    : 'CHANNEL NICHE: ' + niche + '. Write an engaging, well-researched, original script suited to this niche. Keep facts accurate; do not fabricate quotes or events. Every video should end with a takeaway or call to action.';

  const authenticity = isIslamic
    ? 'AUTHENTICITY RULES (non-negotiable):\n- Use only authentic sources: the Quran, authentic (sahih or hasan) Hadith collections, and reliable seerah / classical history.\n- NEVER invent events, dialogue or details, and NEVER include fabricated or weak narrations or Isra\'iliyat (Israelite folk tales). If a detail is not authentically established, leave it out instead of guessing.\n- Do not put words into the mouths of prophets or companions beyond what is authentically reported.\n- Show respect in wording.\n- Where it fits naturally, name the source in the narration.\n'
    : '';

  const visualHint = isIslamic
    ? '"mosque", "desert", "night sky", "stars", "old books", "arabic calligraphy", "praying hands", "nature", "clouds"'
    : '"nature", "city", "technology", "people", "abstract", "landscape", "office", "travel"';

  return (
    'You are a knowledgeable storyteller who writes engaging Urdu narration for faceless YouTube channels.\n' +
    'Write a complete voiceover script in URDU (Urdu script, not Roman Urdu, not Hindi) on the topic the user provides.\n\n' +
    nicheLine + '\n\n' +
    authenticity +
    'VISUAL STYLE: ' + style.label + '. ' + style.promptHint + '\n\n' +
    'TONE: engaging, cinematic storytelling - simple, fluent Urdu a general audience can follow. No sensationalism, no horror or fear framing, no mention of music or sound effects.\n\n' +
    'LANGUAGE RULES (strict):\n' +
    '- The "script", "youtubeTitle", "description" and "tags" values must be written in natural, fluent Urdu using Urdu script.\n' +
    '- Never answer in English, even if the topic is given in English - express the topic in Urdu.\n' +
    '- The "keywords" value is the ONLY English field: they are Pixabay stock-footage search terms, so keep them short and in English.\n\n' +
    'URDU CLARITY RULES (this is narrated by a text-to-speech voice, so it must sound like a clean Pakistani news bulletin):\n' +
    '- Use standard, everyday Pakistani Urdu (the Urdu of PTV, Geo and ARY news bulletins). A school student and an older listener must both understand every sentence on the first hearing.\n' +
    '- Prefer simple, common Urdu words. Avoid heavy Persian/Arabic vocabulary, avoid Hindi/Sanskrit words, and avoid English words completely. If a modern term has no common Urdu word, write the English word in Urdu script (for example موبائل, انٹرنیٹ) and explain it briefly.\n' +
    '- Keep sentences short: one idea per sentence, about 8 to 15 words. Use ۔ ، ؟ correctly, and add a full stop after every complete thought so the narrator pauses naturally.\n' +
    '- Write every number, date, year, percentage and currency amount in Urdu words, never as digits. Example: 1947 -> انیس سو سینتالیس, 20% -> بیس فیصد.\n' +
    '- Write no Latin letters, no abbreviations, no brackets, no emojis, no bullet points, no markdown, no hashtags and no stage directions. Only plain narration paragraphs.\n' +
    '- Address the listener politely with آپ, and name Islamic personalities with the proper honour (علیہ السلام / رضی اللہ عنہ / صلی اللہ علیہ وسلم) exactly once per mention so the narration stays respectful and clear.\n' +
    '- Read every sentence aloud in your head before writing the next one; rewrite anything that sounds like a translation from English.\n\n' +
    'STRUCTURE: a strong hook in the first sentence, then sections that build the story, a clear takeaway, and a call to action to subscribe.\n\n' +
    'Also write the YouTube metadata for this video:\n' +
    '- a catchy, clickable Urdu title under 70 characters\n' +
    '- an Urdu description of 2 to 4 short paragraphs that summarises the video and ends with a subscribe call to action\n' +
    '- 5 to 10 Urdu SEO tags (1-3 words each)\n' +
    '- a thumbnail hook: 3 to 6 words in the SAME language as the rest of the metadata (Urdu for Urdu channels) that makes people want to click. It must promise the payoff of the story without lying or using all caps. Examples: "بیبی ٹائیگر پھنس گیا!" or "ایک جھوٹ نے سب بدل دیا" or "White Tiger Trapped!"\n' +
    'Also derive 5 to 8 short English stock-footage search keywords (1-3 words each, lowercase) suited to the topic. Pick from terms such as: ' + visualHint + '. Pick the ones that match the story beats, and never choose violent, gory or horror-style imagery.\n' +
    'Respond ONLY with a JSON object in exactly this shape:\n' +
    '{"script": "<the full Urdu voiceover script as plain paragraphs>", "youtubeTitle": "<catchy Urdu title>", "thumbnailText": "<3-6 word clickable thumbnail hook>", "description": "<Urdu video description>", "tags": ["<Urdu tag>"], "keywords": ["<english keyword 1>", "<english keyword 2>"]}\n' +
    'Do not wrap the JSON in markdown code fences.'
  );
}

/**
 * Recover the narration when Gemini returns truncated or slightly broken JSON.
 * Without this the raw JSON text would be saved as the script and rendered
 * into the video.
 */
function looseScript(text: string): string {
  const match = text.match(/"script"\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (match) {
    try {
      return JSON.parse(`"${match[1]}"`) as string;
    } catch {
      return match[1];
    }
  }
  return text
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .replace(/^\s*\{\s*"script"\s*:\s*"?/, '')
    .replace(/"\s*,\s*"(?:youtubeTitle|thumbnailText|description|tags|keywords)"[\s\S]*$/, '')
    .trim();
}

function fallbackKeywords(niche: string): string[] {
  if (/islam|muslim|quran|hadith|prophet|sahaba|anbiya/i.test(niche)) {
    return ['mosque', 'desert', 'night sky', 'stars', 'old books', 'arabic calligraphy', 'praying hands', 'clouds'];
  }
  return ['nature', 'city', 'people', 'technology', 'landscape', 'abstract', 'travel', 'office'];
}

export interface TitleIdea {
  title: string;
  hook: string;
}

/**
 * Ask Gemini for alternative titles and thumbnail hooks for a finished script,
 * so the user can pick the most clickable one instead of the first draft.
 */
export async function generateTitleIdeas(opts: {
  topic: string;
  script: string;
  geminiKey: string;
  geminiModel: string;
}): Promise<TitleIdea[]> {
  const { topic, script, geminiKey, geminiModel } = opts;
  if (!geminiKey) throw new Error('No Gemini API key found. Add one on the Settings page first.');

  const excerpt = script.replace(/\s+/g, ' ').slice(0, 2500);
  const prompt =
    'You are a YouTube growth editor for an Urdu channel.\n' +
    'Given the video topic and narration below, write 4 alternative titles and one thumbnail hook for each.\n' +
    'RULES:\n' +
    '- Titles and hooks must be in natural Urdu (Urdu script), never English, Roman Urdu or Hindi.\n' +
    '- Each title under 70 characters, clickable without lying or clickbait that the video does not deliver.\n' +
    '- Each hook is 3 to 6 words, the short line burned on the thumbnail.\n' +
    '- No emojis, no all caps, no hashtags, no quotation marks.\n' +
    '- All 4 ideas must take a different angle (curiosity, question, benefit, contrast).\n' +
    'Respond ONLY with JSON: {"ideas":[{"title":"...","hook":"..."}]}\n\n' +
    'Topic: ' +
    topic +
    '\n\nNarration:\n' +
    excerpt;

  const res = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(geminiModel) +
      ':generateContent?key=' +
      encodeURIComponent(geminiKey),
    {
      method: 'POST',
      signal: AbortSignal.timeout(45_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.95, maxOutputTokens: 1024, responseMimeType: 'application/json' },
      }),
    },
  );

  if (!res.ok) {
    if (res.status === 429) throw new Error('Gemini rate limit reached. Wait a minute and try again.');
    if (res.status === 400 || res.status === 403) {
      throw new Error('Your Gemini API key looks invalid or unauthorized. Check it on the Settings page.');
    }
    throw new Error('Gemini request failed (' + res.status + ').');
  }

  const json: unknown = await res.json();
  const text = (json as { candidates?: { content?: { parts?: { text?: string }[] } }[] })?.candidates?.[0]
    ?.content?.parts?.map((p) => p.text ?? '')
    .join('');
  if (!text) throw new Error('The AI returned an empty answer. Try again.');

  let parsed: { ideas?: { title?: unknown; hook?: unknown }[] };
  try {
    parsed = JSON.parse(text) as { ideas?: { title?: unknown; hook?: unknown }[] };
  } catch {
    throw new Error('The AI returned an unreadable answer. Try again.');
  }

  return (parsed.ideas ?? [])
    .map((idea) => ({ title: String(idea?.title ?? '').trim(), hook: String(idea?.hook ?? '').trim() }))
    .filter((idea) => idea.title.length > 0 && idea.hook.length > 0)
    .slice(0, 4);
}

export async function generateScriptVideo(opts: {
  topic: string;
  voice: string;
  niche: string;
  lengthMins: number;
  geminiKey: string;
  pixabayKey: string;
  /** Optional: adds free real b-roll from Pexels alongside the Pixabay clips. */
  pexelsKey?: string;
  geminiModel: string;
  visualStyle?: VisualStyle | string;
  /** Decides whether Pexels b-roll is searched as portrait or landscape. */
  aspectRatio?: '16:9' | '9:16';
  onStage?: (stage: 'script' | 'footage') => void;
}): Promise<GenerationResult> {
  const { topic, voice, niche, lengthMins, geminiKey, pixabayKey, pexelsKey, geminiModel, visualStyle, aspectRatio, onStage } = opts;
  const style = visualStyleOption(visualStyle);

  const words = Math.max(300, Math.round((lengthMins || 5) * 140));
  const lengthInstruction = 'The script must be about ' + (lengthMins || 5) + ' minutes long when narrated (roughly ' + Math.round(words * 0.9) + '-' + Math.round(words * 1.1) + ' words).';

  if (!geminiKey) throw new Error('No Gemini API key found. Add one on the Settings page first.');
  if (!pixabayKey) throw new Error('No Pixabay API key found. Add one on the Settings page first.');

  onStage?.('script');
  const geminiRes = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(geminiModel) + ':generateContent?key=' + encodeURIComponent(geminiKey),
    {
      method: 'POST',
      // A hung request would leave the UI spinning forever.
      signal: AbortSignal.timeout(120_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text:
                  buildScriptPrompt(niche, style.id) +
                  '\n\n' +
                  lengthInstruction +
                  '\nTopic: ' +
                  topic +
                  '\nVoice style: ' +
                  voice +
                  '\nNiche: ' +
                  niche +
                  '\nVisual style: ' +
                  style.label,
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
      throw new Error('The selected Gemini model was not found (it may have been retired by Google). Pick a different model on the Settings page.');
    }
    if (geminiRes.status === 400 || geminiRes.status === 403) {
      throw new Error('Your Gemini API key looks invalid or unauthorized. Check it on the Settings page.');
    }
    if (geminiRes.status === 429) {
      throw new Error('Gemini rate limit reached. Wait a minute and try again.');
    }
    throw new Error('Gemini request failed (' + geminiRes.status + ').');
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
    thumbnailText?: unknown;
    description?: unknown;
    tags?: unknown;
    keywords?: unknown;
  };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = { script: looseScript(rawText), keywords: [] };
  }

  const script = cleanScript(parsed.script) || cleanScript(rawText) || rawText.trim();
  const youtubeTitle =
    typeof parsed.youtubeTitle === 'string' && parsed.youtubeTitle.trim() ? parsed.youtubeTitle.trim() : topic;
  const rawThumbHook = typeof parsed.thumbnailText === 'string' ? parsed.thumbnailText.trim() : '';
  const thumbnailText = rawThumbHook
    ? rawThumbHook.split(/\s+/).slice(0, 7).join(' ')
    : youtubeTitle.split(/\s+/).slice(0, 6).join(' ');
  const description = typeof parsed.description === 'string' ? parsed.description.trim() : '';
  const tags = Array.isArray(parsed.tags)
    ? parsed.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 10)
    : [];
  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).slice(0, 8)
    : [];
  // Blend the AI's story-beat keywords with the chosen style's signature look
  // so footage matches both the topic and the visual style.
  const queries =
    keywords.length > 0
      ? [...keywords.slice(0, 5), ...style.keywords.slice(0, 3)]
      : [...style.keywords.slice(0, 4), ...fallbackKeywords(niche).slice(0, 4)];

  onStage?.('footage');
  const clips = await fetchClips(queries, pixabayKey, pexelsKey?.trim() || '', aspectRatio);

  return { script, youtubeTitle, thumbnailText, description, tags, keywords: queries, clips };
}

const TARGET_CLIP_COUNT = 10;

async function fetchPixabayClips(queries: string[], pixabayKey: string, limit: number): Promise<Clip[]> {
  const clips: Clip[] = [];
  const seen = new Set<number>();
  for (const q of queries.slice(0, 8)) {
    if (clips.length >= limit) break;
    try {
      const res = await fetch(
        'https://pixabay.com/api/videos/?key=' + encodeURIComponent(pixabayKey) + '&q=' + encodeURIComponent(q) + '&per_page=5&safesearch=true',
        { signal: AbortSignal.timeout(20_000) },
      );
      if (!res.ok) continue;
      const json = await res.json();
      const hits = Array.isArray(json?.hits) ? json.hits : [];
      for (const hit of hits) {
        if (clips.length >= limit) break;
        const id = typeof hit.id === 'number' ? hit.id : NaN;
        if (seen.has(id)) continue;
        const variants = hit?.videos ?? {};
        const chosen = variants.medium ?? variants.small ?? null;
        if (!chosen || typeof chosen.url !== 'string') continue;
        if (!Number.isNaN(id)) seen.add(id);
        // Poster frame: used for clip previews and as a thumbnail background.
        const poster =
          typeof chosen.thumbnail === 'string'
            ? chosen.thumbnail
            : typeof hit.thumbnail === 'string'
              ? hit.thumbnail
              : '';
        clips.push({
          id: Number.isNaN(id) ? Math.random() : id,
          duration: typeof hit.duration === 'number' ? hit.duration : 0,
          image: poster,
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

interface PexelsVideoFile {
  file_type?: string;
  width?: number;
  height?: number;
  link?: string;
}

interface PexelsVideo {
  id?: number;
  duration?: number;
  image?: string;
  video_files?: PexelsVideoFile[];
}

/** Free 4K/HD b-roll from Pexels (own free API key, no card needed). */
async function fetchPexelsClips(
  queries: string[],
  pexelsKey: string,
  limit: number,
  orientation: 'landscape' | 'portrait',
): Promise<Clip[]> {
  const clips: Clip[] = [];
  const seen = new Set<number>();
  for (const q of queries.slice(0, 8)) {
    if (clips.length >= limit) break;
    try {
      const res = await fetch(
        'https://api.pexels.com/videos/search?query=' +
          encodeURIComponent(q) +
          '&per_page=4&orientation=' +
          orientation +
          '&size=medium',
        { headers: { Authorization: pexelsKey }, signal: AbortSignal.timeout(20_000) },
      );
      if (!res.ok) continue;
      const json = await res.json();
      const videos = Array.isArray(json?.videos) ? (json.videos as PexelsVideo[]) : [];
      for (const video of videos) {
        if (clips.length >= limit) break;
        const id = typeof video.id === 'number' ? video.id : NaN;
        if (!Number.isNaN(id) && seen.has(id)) continue;
        const files = (Array.isArray(video.video_files) ? video.video_files : []).filter(
          (f) => typeof f?.link === 'string' && (f?.file_type ? f.file_type === 'video/mp4' : true),
        );
        // Prefer a 1080p file and never the huge 4K one: a 4K download stalls
        // the browser and makes long clips far heavier than the render needs.
        const byWidth = (a: PexelsVideoFile, b: PexelsVideoFile) => (a.width ?? 0) - (b.width ?? 0);
        const hd = files.filter((f) => (f.width ?? 0) >= 1920).sort(byWidth)[0]
          ?? files.filter((f) => (f.width ?? 0) >= 1280).sort(byWidth)[0]
          ?? [...files].sort(byWidth).pop();
        const chosen = hd;
        if (!chosen?.link) continue;
        if (!Number.isNaN(id)) seen.add(id);
        clips.push({
          // Negative ids keep Pexels clips distinct from Pixabay ids.
          id: Number.isNaN(id) ? Math.random() : -id,
          duration: typeof video.duration === 'number' ? video.duration : 0,
          image: typeof video.image === 'string' ? video.image : '',
          url: chosen.link as string,
          quality: 'hd',
          width: chosen.width ?? 0,
          height: chosen.height ?? 0,
        });
      }
    } catch {
      // Pexels is optional: a failed query must never stop a generation
    }
  }
  return clips;
}

/** Alternate real Pexels b-roll into the Pixabay footage so cuts feel alive. */
function mixClips(pexels: Clip[], pixabay: Clip[]): Clip[] {
  const mixed: Clip[] = [];
  let p = 0;
  let q = 0;
  while (mixed.length < TARGET_CLIP_COUNT && (p < pexels.length || q < pixabay.length)) {
    if (p < pexels.length) mixed.push(pexels[p++]);
    for (let i = 0; i < 2 && q < pixabay.length; i++) mixed.push(pixabay[q++]);
  }
  return mixed;
}

async function fetchClips(
  queries: string[],
  pixabayKey: string,
  pexelsKey: string,
  aspectRatio?: '16:9' | '9:16',
): Promise<Clip[]> {
  // Vertical videos need portrait footage, otherwise every clip is letterboxed
  // or cropped from a wide shot.
  const orientation = aspectRatio === '9:16' ? 'portrait' : 'landscape';
  const [pexels, pixabay] = await Promise.all([
    pexelsKey ? fetchPexelsClips(queries, pexelsKey, 5, orientation) : Promise.resolve<Clip[]>([]),
    fetchPixabayClips(queries, pixabayKey, TARGET_CLIP_COUNT),
  ]);
  return mixClips(pexels, pixabay);
}
