import type { VisualStyle } from '@/lib/storage';

/**
 * Thumbnail studio: draws a bold, YouTube-style thumbnail on a canvas.
 *
 * The look is modelled on the big Islamic-cartoon channels: a colourful 3D
 * cartoon background, a huge title with a thick black outline and a coloured
 * drop shadow, a ribbon/badge and a clean frame. Everything is generated in
 * the browser, so it costs nothing and works offline.
 */

export type ThumbTemplate = 'banner' | 'ribbon' | 'sticker' | 'frame';

export interface ThumbTemplateOption {
  id: ThumbTemplate;
  label: string;
  blurb: string;
}

export const THUMB_TEMPLATES: ThumbTemplateOption[] = [
  { id: 'banner', label: 'Bold Banner', blurb: 'Yellow title, black outline, red shadow' },
  { id: 'ribbon', label: 'Red Ribbon', blurb: 'Red banner strip with white title' },
  { id: 'sticker', label: 'Sticker Pop', blurb: 'Tilted white sticker card' },
  { id: 'frame', label: 'Clean Frame', blurb: 'Framed art with title at the bottom' },
];

/** Bundled cartoon backdrops, one per visual style. */
export const STYLE_BACKGROUNDS: Record<VisualStyle, string> = {
  cinematic: '/thumbnails/courtyard.jpg',
  documentary: '/thumbnails/desert.jpg',
  cartoon3d: '/thumbnails/courtyard.jpg',
  action: '/thumbnails/desert.jpg',
  anime: '/thumbnails/zoo.jpg',
  devotional: '/thumbnails/desert.jpg',
  vintage: '/thumbnails/desert.jpg',
  noir: '/thumbnails/desert.jpg',
  tech: '/thumbnails/gaming.jpg',
  nature: '/thumbnails/zoo.jpg',
  horror: '/thumbnails/horror.jpg',
};

export function backgroundForStyle(style?: string): string {
  return STYLE_BACKGROUNDS[(style as VisualStyle) ?? 'cinematic'] ?? STYLE_BACKGROUNDS.cinematic;
}

/**
 * Pick a backdrop that matches the video's actual subject: a cartoon video
 * gets cartoon art, a horror story gets a foggy night, a cooking video gets
 * food, and so on. The niche and title are scored against keyword groups, and
 * the selected visual style is used as the fallback.
 */
export function pickBackground(options: {
  style?: string;
  niche?: string;
  title?: string;
}): string {
  const text = `${options.style ?? ''} ${options.niche ?? ''} ${options.title ?? ''}`.toLowerCase();

  const rules: { background: string; words: string[] }[] = [
    {
      background: '/thumbnails/horror.jpg',
      words: ['horror', 'jinn', 'jin', 'bhoot', 'ghost', 'haunted', 'dark', 'mystery', 'mysterious', 'spooky', 'fear', 'raaz'],
    },
    {
      background: '/thumbnails/gaming.jpg',
      words: ['gaming', 'game', 'gamer', 'pubg', 'minecraft', 'fortnite', 'esports', 'console', 'tech', 'technology', 'ai '],
    },
    {
      background: '/thumbnails/sports.jpg',
      words: ['sport', 'cricket', 'football', 'soccer', 'match', 'tournament', 'athlete', 'olympic', 'khel'],
    },
    {
      background: '/thumbnails/food.jpg',
      words: ['food', 'recipe', 'cooking', 'biryani', 'curry', 'kitchen', 'chef', 'dessert', 'khana', 'cook'],
    },
    {
      background: '/thumbnails/space.jpg',
      words: ['space', 'science', 'planet', 'universe', 'galaxy', 'star', 'physics', 'nasa', 'cosmos'],
    },
    {
      background: '/thumbnails/finance.jpg',
      words: ['finance', 'money', 'business', 'invest', 'stock', 'crypto', 'wealth', 'earn', 'paisa', 'bank'],
    },
    {
      background: '/thumbnails/desert.jpg',
      words: ['islam', 'islamic', 'quran', 'hadith', 'prophet', 'nabi', 'sahaba', 'anbiya', 'mosque', 'allah', 'devotional', 'dua', 'seerat'],
    },
    {
      background: '/thumbnails/zoo.jpg',
      words: ['animal', 'zoo', 'tiger', 'lion', 'jungle', 'bird', 'cartoon', 'kids', 'children', 'bachon', 'story for kids'],
    },
    {
      background: '/thumbnails/school.jpg',
      words: ['school', 'education', 'student', 'exam', 'manners', 'adab', 'teacher', 'learning', 'seekh'],
    },
    {
      background: '/thumbnails/courtyard.jpg',
      words: ['moral', 'family', 'courtyard', 'village', 'home', 'kindness', 'honesty', 'story'],
    },
  ];

  for (const rule of rules) {
    if (rule.words.some((word) => text.includes(word))) return rule.background;
  }

  return backgroundForStyle(options.style);
}

export interface ThumbnailOptions {
  title: string;
  badge?: string;
  template?: ThumbTemplate;
  /** Image URL: a bundled /thumbnails/*.jpg or a CORS-friendly remote image. */
  background?: string;
  /** Fallback colours when the background cannot be loaded. */
  accent?: string;
}

const W = 1280;
const H = 720;

function isUrdu(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    // Local assets need no CORS; remote stock images may or may not allow it.
    if (/^https?:/i.test(src)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function fitTitle(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  urdu: boolean,
  maxHeight: number,
): { size: number; lines: string[]; lineHeight: number } {
  const maxSize = urdu ? 120 : 124;
  const minSize = urdu ? 54 : 56;
  let lines: string[] = [text];
  let size = maxSize;
  ctx.direction = urdu ? 'rtl' : 'ltr';
  // Never step below minSize: the smallest size that still fits is the floor.
  for (let candidate = maxSize; candidate >= minSize; candidate -= 4) {
    size = candidate;
    ctx.font = urdu
      ? `700 ${candidate}px "Noto Nastaliq Urdu", "Noto Sans", serif`
      : `900 ${candidate}px "Noto Sans", system-ui, sans-serif`;
    lines = wrapText(ctx, text, maxWidth);
    const lineHeight = candidate * (urdu ? 1.65 : 1.08);
    const fits = lines.length <= maxLines && lines.length * lineHeight <= maxHeight;
    if (fits && lines.every((line) => ctx.measureText(line).width <= maxWidth)) break;
  }
  return { size, lines, lineHeight: Math.round(size * (urdu ? 1.75 : 1.08)) };
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  cx: number,
  startY: number,
  size: number,
  lineHeight: number,
  urdu: boolean,
  fill: string,
  stroke: string,
  shadow: string | null,
): void {
  ctx.direction = urdu ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.font = urdu
    ? `700 ${size}px "Noto Nastaliq Urdu", "Noto Sans", serif`
    : `900 ${size}px "Noto Sans", system-ui, sans-serif`;

  lines.forEach((line, index) => {
    const y = startY + index * lineHeight;
    if (shadow) {
      ctx.strokeStyle = shadow;
      ctx.lineWidth = Math.max(10, size * 0.22);
      ctx.strokeText(line, cx + 6, y + 10);
      ctx.fillStyle = shadow;
      ctx.fillText(line, cx + 6, y + 10);
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(6, size * 0.16);
    ctx.strokeText(line, cx, y);
    ctx.fillStyle = fill;
    ctx.fillText(line, cx, y);
  });
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  accent: string,
): void {
  const label = text.trim().toUpperCase();
  if (!label) return;
  ctx.font = '800 28px "Noto Sans", system-ui, sans-serif';
  const padding = 22;
  const width = Math.min(W * 0.6, ctx.measureText(label).width + padding * 2);
  const height = 54;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = accent;
  roundRect(ctx, x, y, width, height, 16);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 4;
  roundRect(ctx, x, y, width, height, 16);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  // Centre the label and set its direction: a niche can be typed in Urdu, and
  // a leftover RTL direction from the title would otherwise clip it.
  ctx.direction = /[\u0600-\u06FF]/.test(label) ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + width / 2, y + height / 2 + 1);
}

export async function buildThumbnail(options: ThumbnailOptions): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported in this browser.');

  const accent = options.accent || '#facc15';
  const template: ThumbTemplate = options.template || 'banner';
  const title = (options.title || 'Untitled video').trim();
  const urdu = isUrdu(title);

  try {
    await document.fonts.load('900 96px "Noto Sans"');
    await document.fonts.load('700 64px "Noto Nastaliq Urdu"');
  } catch {
    // fonts unavailable: system fallbacks are used
  }

  // Background artwork.
  const background = await loadImage(options.background || STYLE_BACKGROUNDS.cinematic);
  if (background) {
    const scale = Math.max(W / background.width, H / background.height);
    const dw = background.width * scale;
    const dh = background.height * scale;
    ctx.drawImage(background, (W - dw) / 2, (H - dh) / 2, dw, dh);
  } else {
    const gradient = ctx.createLinearGradient(0, 0, W, H);
    gradient.addColorStop(0, '#1e293b');
    gradient.addColorStop(1, '#0f766e');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
  }

  // Soft dark gradient so the text always stays readable.
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(0,0,0,0.45)');
  shade.addColorStop(0.45, 'rgba(0,0,0,0.12)');
  shade.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  const maxTextWidth = W * 0.86;
  const fitted = fitTitle(ctx, title, maxTextWidth, template === 'frame' ? 2 : 3, urdu, H * 0.6);
  const blockHeight = fitted.lines.length * fitted.lineHeight;

  if (template === 'banner') {
    const centerY = Math.round(H * 0.34);
    let startY = centerY - blockHeight / 2 + fitted.lineHeight / 2;
    // Never let the first line touch the top edge.
    startY += Math.max(0, 24 - (startY - fitted.lineHeight / 2));
    drawLines(
      ctx,
      fitted.lines,
      W / 2,
      startY,
      fitted.size,
      fitted.lineHeight,
      urdu,
      '#fde047',
      '#111827',
      '#dc2626',
    );
  } else if (template === 'ribbon') {
    const bandHeight = blockHeight + 70;
    const centerY = Math.round(H * 0.34);
    const top = centerY - bandHeight / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(0, top + 26);
    ctx.lineTo(W, top - 8);
    ctx.lineTo(W, top + bandHeight - 26);
    ctx.lineTo(0, top + bandHeight + 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 8;
    ctx.stroke();
    const startY = centerY - blockHeight / 2 + fitted.lineHeight / 2;
    drawLines(
      ctx,
      fitted.lines,
      W / 2,
      startY,
      fitted.size,
      fitted.lineHeight,
      urdu,
      '#ffffff',
      '#111827',
      null,
    );
  } else if (template === 'sticker') {
    const cardWidth = maxTextWidth + 80;
    const cardHeight = blockHeight + 90;
    const x = (W - cardWidth) / 2;
    const y = Math.round(H * 0.16);
    ctx.save();
    ctx.translate(W / 2, y + cardHeight / 2);
    ctx.rotate(-0.035);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, -cardWidth / 2, -cardHeight / 2, cardWidth, cardHeight, 34);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    roundRect(ctx, x, y, cardWidth, cardHeight, 34);
    ctx.stroke();
    const startY = y + cardHeight / 2 - blockHeight / 2 + fitted.lineHeight / 2;
    drawLines(
      ctx,
      fitted.lines,
      W / 2,
      startY,
      fitted.size,
      fitted.lineHeight,
      urdu,
      '#111827',
      '#ffffff',
      null,
    );
  } else {
    // Clean frame: thick accent border, title at the bottom.
    ctx.strokeStyle = accent;
    ctx.lineWidth = 26;
    roundRect(ctx, 18, 18, W - 36, H - 36, 28);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 6;
    roundRect(ctx, 40, 40, W - 80, H - 80, 20);
    ctx.stroke();
    // Keep the title clear of the badge drawn at the bottom-left corner.
    const startY = H - blockHeight - 130 + fitted.lineHeight / 2;
    drawLines(
      ctx,
      fitted.lines,
      W / 2,
      startY,
      fitted.size,
      fitted.lineHeight,
      urdu,
      '#ffffff',
      '#111827',
      null,
    );
  }

  drawBadge(ctx, options.badge || '', 46, H - 92, '#16a34a');

  // JPEG keeps the saved thumbnail small enough for browser storage.
  return canvas.toDataURL('image/jpeg', 0.85);
}

export function downloadThumbnail(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename.endsWith('.jpg') ? filename : `${filename}.jpg`;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
