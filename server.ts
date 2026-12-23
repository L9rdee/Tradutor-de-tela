import 'dotenv/config';
import { createHash } from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface GlossaryItemInput {
  source: string;
  target: string;
  note?: string;
  doNotTranslate?: boolean;
}

interface ContextLineInput {
  speaker?: string;
  original: string;
  translated: string;
}

interface TranslateRequestBody {
  imageBase64?: string;
  mimeType?: string;
  text?: string;
  sourceLang?: string;
  targetLang?: string;
  tone?: 'literario' | 'natural' | 'literal';
  honorifics?: 'manter' | 'adaptar' | 'omitir';
  glossary?: GlossaryItemInput[];
  recentContext?: ContextLineInput[];
}

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    screenType: {
      type: 'string',
      enum: ['dialogue', 'choice', 'nvl', 'title_or_chapter', 'non_dialogue'],
      description: 'Tipo de tela detectado na visual novel.',
    },
    shouldTranslate: {
      type: 'boolean',
      description: 'true somente quando houver fala narrativa, escolha ou título de capítulo legível que valha traduzir; false para CG pura, menu Save/Load/Config, transição ou apenas logotipos/objetos de cenário.',
    },
    skipReason: {
      type: 'string',
      description: 'Motivo breve em português se shouldTranslate for false. Vazio se shouldTranslate for true.',
    },
    speaker: {
      type: 'string',
      description: 'Nome do personagem que fala na faixa superior da caixa de diálogo, exatamente como aparece (NÃO traduza). Vazio se narração.',
    },
    original: {
      type: 'string',
      description: 'APENAS o texto de diálogo/narração abaixo do nome do personagem (exclua o nome, logos e botões de HUD). Vazio se shouldTranslate for false.',
    },
    translated: {
      type: 'string',
      description: 'Tradução fluida e fiel ao tom e ao glossário apenas de original. Vazio se shouldTranslate for false.',
    },
    note: {
      type: 'string',
      description: 'Nota breve opcional sobre referência filosófica/literária, trocadilho ou nuance. Vazio se não houver.',
    },
    detectedLanguage: {
      type: 'string',
      description: 'Idioma detectado do texto original (ex.: Inglês, Japonês, Chinês, Coreano).',
    },
    textTone: {
      type: 'string',
      enum: ['dark', 'light'],
      description: 'Cor predominante da tinta do texto original: "dark" para letras escuras/pretas sobre caixa translúcida clara (ex.: SubaHibi), "light" para letras brancas/claras sobre caixa escura.',
    },
    textAlign: {
      type: 'string',
      enum: ['left', 'center'],
      description: 'Alinhamento visual do bloco de texto original.',
    },
    textBounds: {
      type: 'object',
      description: 'Coordenadas normalizadas (0 a 1) relativas à imagem enviada cobrindo ESTRITAMENTE a área do texto de diálogo ABAIXO do nome do personagem (sem cobrir o nome, rosto, grafites de fundo ou botões de HUD). Se for apenas texto puro sem imagem, use {x:0,y:0,width:0,height:0}.',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        width: { type: 'number' },
        height: { type: 'number' },
      },
      required: ['x', 'y', 'width', 'height'],
    },
    lines: {
      type: 'array',
      description: 'Lista de cada LINHA VISUAL do texto traduzível na imagem, na ordem de leitura, com sua caixa exata (0..1). Crucial em modo NVL, fórmulas lógicas ou falas de 2+ linhas para manter o formato e a arte intacta entre linhas. Vazio se texto puro.',
      items: {
        type: 'object',
        properties: {
          original: { type: 'string' },
          translated: { type: 'string' },
          bounds: {
            type: 'object',
            properties: {
              x: { type: 'number' },
              y: { type: 'number' },
              width: { type: 'number' },
              height: { type: 'number' },
            },
            required: ['x', 'y', 'width', 'height'],
          },
        },
        required: ['original', 'translated', 'bounds'],
      },
    },
    ignoredItems: {
      type: 'array',
      description: 'Lista curta (máx. 6) de textos visíveis que você ignorou propositalmente por não serem diálogo (ex.: nome do personagem no topo, logo "SONY" no notebook, grafites de fundo, botões SAVE/LOAD/AUTO/SKIP/CONFIG/Hide W., marcador ▼).',
      items: { type: 'string' },
    },
  },
  required: [
    'screenType',
    'shouldTranslate',
    'skipReason',
    'speaker',
    'original',
    'translated',
    'note',
    'detectedLanguage',
    'textTone',
    'textAlign',
    'textBounds',
    'lines',
    'ignoredItems',
  ],
};

function sanitizeGlossary(list: unknown): GlossaryItemInput[] {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 120)
    .filter((item): item is GlossaryItemInput => {
      return (
        typeof item === 'object' &&
        item !== null &&
        typeof (item as GlossaryItemInput).source === 'string' &&
        typeof (item as GlossaryItemInput).target === 'string' &&
        (item as GlossaryItemInput).source.trim().length > 0 &&
        (item as GlossaryItemInput).target.trim().length > 0
      );
    })
    .map((item) => ({
      source: item.source.trim().slice(0, 80),
      target: item.target.trim().slice(0, 80),
      note: typeof item.note === 'string' ? item.note.trim().slice(0, 120) : '',
      doNotTranslate: Boolean(item.doNotTranslate),
    }));
}

const UI_SPEAKER_NOISE = new Set([
  'save', 'load', 'q.save', 'q.load', 'quick save', 'quick load',
  'skip', 'auto', 'backlog', 'log', 'config', 'settings', 'options',
  'menu', 'hide', 'title', 'system', 'voice', 'replay', 'next',
  'prev', 'previous', 'exit', 'quit', 'extra', 'gallery', 'music',
  'narração', 'narracao', 'narrator',
]);

interface NormalizedLine {
  original: string;
  translated: string;
  bounds: { x: number; y: number; width: number; height: number };
}

interface NormalizedTranslation {
  screenType: 'dialogue' | 'choice' | 'nvl' | 'title_or_chapter' | 'non_dialogue';
  shouldTranslate: boolean;
  skipReason: string;
  speaker: string;
  original: string;
  translated: string;
  note: string;
  detectedLanguage: string;
  textTone: 'dark' | 'light';
  textAlign: 'left' | 'center';
  textBounds?: { x: number; y: number; width: number; height: number };
  lines: NormalizedLine[];
  ignoredItems: string[];
}

function clampServerBounds(
  raw: unknown,
  minW = 0.04,
  minH = 0.024
): { x: number; y: number; width: number; height: number } | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const b = raw as Record<string, unknown>;
  const x = typeof b.x === 'number' && Number.isFinite(b.x) ? b.x : NaN;
  const y = typeof b.y === 'number' && Number.isFinite(b.y) ? b.y : NaN;
  const w = typeof b.width === 'number' && Number.isFinite(b.width) ? b.width : NaN;
  const h = typeof b.height === 'number' && Number.isFinite(b.height) ? b.height : NaN;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) {
    return undefined;
  }
  if (w < minW || h < minH) return undefined;
  const safeW = Math.min(1, Math.max(minW, w));
  const safeH = Math.min(1, Math.max(minH, h));
  const safeX = Math.max(0, Math.min(1 - safeW, x));
  const safeY = Math.max(0, Math.min(1 - safeH, y));
  return {
    x: Math.round(safeX * 1000) / 1000,
    y: Math.round(safeY * 1000) / 1000,
    width: Math.round(safeW * 1000) / 1000,
    height: Math.round(safeH * 1000) / 1000,
  };
}

function unionLineBounds(
  lines: NormalizedLine[]
): { x: number; y: number; width: number; height: number } | undefined {
  if (lines.length === 0) return undefined;
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const line of lines) {
    minX = Math.min(minX, line.bounds.x);
    minY = Math.min(minY, line.bounds.y);
    maxX = Math.max(maxX, line.bounds.x + line.bounds.width);
    maxY = Math.max(maxY, line.bounds.y + line.bounds.height);
  }
  return clampServerBounds({
    x: minX,
    y: minY,
    width: Math.max(0.04, maxX - minX),
    height: Math.max(0.024, maxY - minY),
  });
}

function normalizeServerResult(
  result: NormalizedTranslation,
  glossary: GlossaryItemInput[]
): NormalizedTranslation {
  const rawSp = result.speaker
    .trim()
    .replace(/^[\[\(【（]\s*/, '')
    .replace(/\s*[\]\)】）]$/, '')
    .trim();

  let speaker = rawSp;
  const lowered = rawSp.toLowerCase();
  if (lowered && UI_SPEAKER_NOISE.has(lowered)) {
    speaker = '';
  } else if (rawSp) {
    const match = glossary.find(
      (g) => g.doNotTranslate && g.source.trim().toLowerCase() === lowered
    );
    if (match) speaker = match.target;
  }

  const stripPrefix = (text: string): string => {
    let out = text.trim();
    for (const c of [rawSp, speaker]) {
      if (!c) continue;
      const esc = c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regexes = [
        new RegExp(`^\\[\\s*${esc}\\s*\\]\\s*[:：]?\\s*`, 'i'),
        new RegExp(`^【\\s*${esc}\\s*】\\s*[:：]?\\s*`, 'i'),
        new RegExp(`^${esc}\\s*[:：]\\s*`, 'i'),
      ];
      for (const re of regexes) {
        if (re.test(out)) out = out.replace(re, '').trim();
      }
    }
    return out;
  };

  const original = result.shouldTranslate ? stripPrefix(result.original) : '';
  const translated = result.shouldTranslate ? stripPrefix(result.translated) : '';
  const shouldTranslate = Boolean(result.shouldTranslate && (original || translated));

  const derivedBounds =
    shouldTranslate
      ? result.textBounds || unionLineBounds(result.lines)
      : undefined;

  return {
    ...result,
    shouldTranslate,
    skipReason: shouldTranslate
      ? ''
      : result.skipReason || 'Nenhum diálogo de história para traduzir nesta tela.',
    speaker: shouldTranslate ? speaker : '',
    original,
    translated,
    textBounds: derivedBounds,
    lines: shouldTranslate ? result.lines : [],
    ignoredItems: result.ignoredItems.slice(0, 6),
  };
}

const MAX_CACHE_ENTRIES = 60;
const translationCache = new Map<string, NormalizedTranslation>();

function buildCacheKey(params: {
  rawB64?: string;
  mimeType?: string;
  text?: string;
  sourceLang: string;
  targetLang: string;
  tone: string;
  honorifics: string;
  glossary: GlossaryItemInput[];
  recentContext: ContextLineInput[];
}): string {
  const hash = createHash('sha256');
  hash.update(params.sourceLang);
  hash.update('\0');
  hash.update(params.targetLang);
  hash.update('\0');
  hash.update(params.tone);
  hash.update('\0');
  hash.update(params.honorifics);
  hash.update('\0');
  hash.update(params.text || '');
  hash.update('\0');
  if (params.rawB64) {
    hash.update(params.mimeType || '');
    hash.update(params.rawB64);
  }
  hash.update('\0');
  hash.update(JSON.stringify(params.glossary));
  hash.update('\0');
  hash.update(JSON.stringify(params.recentContext));
  return hash.digest('hex');
}

function cacheGet(key: string): NormalizedTranslation | undefined {
  const hit = translationCache.get(key);
  if (!hit) return undefined;
  // Refresh LRU recency
  translationCache.delete(key);
  translationCache.set(key, hit);
  return hit;
}

function cacheSet(key: string, value: NormalizedTranslation): void {
  if (translationCache.has(key)) {
    translationCache.delete(key);
  } else if (translationCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = translationCache.keys().next().value;
    if (oldestKey) translationCache.delete(oldestKey);
  }
  translationCache.set(key, value);
}

function sanitizeContext(list: unknown): ContextLineInput[] {
  if (!Array.isArray(list)) return [];
  return list
    .slice(-4)
    .filter((item): item is ContextLineInput => {
      return (
        typeof item === 'object' &&
        item !== null &&
        typeof (item as ContextLineInput).original === 'string' &&
        typeof (item as ContextLineInput).translated === 'string'
      );
    })
    .map((item) => ({
      speaker: typeof item.speaker === 'string' ? item.speaker.trim().slice(0, 60) : '',
      original: item.original.trim().slice(0, 400),
      translated: item.translated.trim().slice(0, 400),
    }));
}

function buildSystemInstruction(
  sourceLang: string,
  targetLang: string,
  tone: string,
  honorifics: string,
  glossary: GlossaryItemInput[],
  recentContext: ContextLineInput[]
): string {
  const toneRules: Record<string, string> = {
    literario:
      'Use prosa literária expressiva, preservando ritmo poético, monólogos internos e nuances filosóficas típicas de visual novels autorais.',
    natural:
      'Priorize diálogos naturais e coloquiais que soem como fala humana autêntica no idioma de destino.',
    literal:
      'Priorize máxima fidelidade estrutural e lexical ao texto original, preservando nuances literais.',
  };

  const honorificRules: Record<string, string> = {
    manter:
      'Preserve honoríficos japoneses quando aparecerem (-san, -chan, -kun, -senpai, -sama, -sensei).',
    adaptar:
      'Adapte honoríficos de forma sutil e natural quando fizer sentido (ex.: professor, veterano, ou o tom da frase).',
    omitir:
      'Omita honoríficos japoneses, usando apenas nomes próprios e o registro adequado.',
  };

  const parts: string[] = [
    'Você é um tradutor especializado em visual novels (incluindo obras literárias, psicológicas e filosóficas como Subarashiki Hibi / Wonderful Everyday).',
    `Idioma de origem: ${sourceLang || 'Auto'}. Idioma de destino: ${targetLang || 'Português (BR)'}.`,
    toneRules[tone] || toneRules.literario,
    honorificRules[honorifics] || honorificRules.manter,
    'INTELIGÊNCIA DE O QUE TRADUZIR E ONDE POSICIONAR (CRÍTICO):',
    '1. A faixa/plaquinha no TOPO da caixa de diálogo (por exemplo, "Yuki" ou "Hasaki" com letras espaçadas no canto superior esquerdo dentro da caixa translúcida de SubaHibi, ou em uma aba acima da caixa, ou mesmo um nome parcialmente cortado como "ki" para "Yuki", ou prefixos como [Yuki] / 【由岐】 / "Yuki:") contém o NOME DO PERSONAGEM. Coloque-o exclusivamente em "speaker", NUNCA o traduza e NÃO o repita em "original", "translated" nem em "lines".',
    '2. IGNORE completamente textos fora do diálogo: logotipos/marcas em objetos (ex.: "SONY" em um notebook), marcas d\'água ou adesivos colados sobre a imagem (ex.: "Fate moon archive"), grafites/rabiscos/escritas fracas desenhadas no quadro-negro ou fundo artístico (ex.: "DIE YOU", "I LOVE RIRURU"), tarjas pretas laterais (letterbox), botões/HUD da VN embutidos no rodapé (SAVE, LOAD, Q.SAVE, Q.LOAD, AUTO, SKIP, CONFIG, Hide W., Backlog, Log, Settings, Menu, Title, System, Voice, Replay), e o triângulo/seta de avanço no fim da frase (▼).',
    '3. MODO NVL, ESCOLHAS E FÓRMULAS LÓGICAS: em telas translúcidas de tela cheia (screenType="nvl") ou menus de escolha narrativa (screenType="choice"), preserve a estrutura exata linha por linha em "lines". Mantenha símbolos lógicos/matemáticos (∨, ∧, ¬, ==, =, →, P, Q) e parênteses/aspas exatamente idênticos, traduzindo apenas as palavras naturais (ex.: "Really?" => "Sério?", "(not (P or Q)) == ((not P) and (not Q))" => "(não (P ou Q)) == ((não P) e (não Q))").',
    '4. Mantenha nomes próprios, sobrenomes, autores, obras filosóficas/literárias e localidades fictícias (ex.: Wittgenstein, Tractatus, Cyrano, Suginomiya, Kitaoji, Takashima-san) intactos e respeitando a regra de honoríficos.',
    '5. QUANDO NÃO TRADUZIR: defina screenType="non_dialogue" e shouldTranslate=false se a tela for apenas uma CG/animação sem diálogo, transição escura, menu Save/Load/Config/Backlog, tela com apenas botões de sistema, ou apenas o nome de um personagem sem frase abaixo. Explique brevemente em skipReason.',
    '6. COORDENADAS PRECISAS (textBounds e lines): se houver imagem, retorne textBounds normalizado (0..1 relativo à imagem enviada) cobrindo ESTRITAMENTE a região do texto falado ABAIXO do nome do personagem (nunca cubra o nome, o rosto/arte, adesivos/logos, grafites nem a retícula de bolinhas abaixo). Além disso, preencha "lines" com UMA entrada por linha visual (cada uma com bounds justinho à altura/largura daquela linha e SEM invadir adesivos/marcas d\'água), quebrando o texto em português de forma natural (evite partir palavras no meio sempre que possível).',
    '7. COR DA TINTA (textTone): retorne "dark" quando o texto original for escuro/preto sobre painel translúcido claro (como em todas as cenas padrão de SubaHibi) e "light" quando for texto claro/branco sobre fundo escuro.',
    '8. Liste brevemente em ignoredItems até 6 itens que você viu mas não traduziu (ex.: "Hasaki (nome)", "SONY (logo no notebook)", "Logo Fate moon archive", "Grafites de fundo", "Botões SAVE/LOAD/AUTO/SKIP", "Marcador ▼").',
    '9. Se for narração sem nome no topo, deixe speaker vazio.',
    'Responda estritamente no esquema JSON solicitado.',
  ];

  const lockedItems = glossary.filter((e) => e.doNotTranslate);
  const translatedItems = glossary.filter((e) => !e.doNotTranslate);

  if (lockedItems.length > 0) {
    const lockedList = lockedItems
      .map((entry) =>
        entry.source === entry.target
          ? `- ${entry.source}`
          : `- ${entry.source} => ${entry.target}`
      )
      .join('\n');
    parts.push(
      `Nomes próprios, personagens e rótulos que NÃO devem ser traduzidos (mantenha exatamente assim em "speaker" e dentro das frases):\n${lockedList}`
    );
  }

  if (translatedItems.length > 0) {
    const formatted = translatedItems
      .map((entry) =>
        entry.note
          ? `- ${entry.source} => ${entry.target} (${entry.note})`
          : `- ${entry.source} => ${entry.target}`
      )
      .join('\n');
    parts.push(
      `Dicionário e glossário preferencial (use estas traduções quando aparecerem no diálogo):\n${formatted}`
    );
  }

  if (recentContext.length > 0) {
    const ctx = recentContext
      .map((line) => {
        const prefix = line.speaker ? `${line.speaker}: ` : '';
        return `Orig: ${prefix}${line.original}\nTrad: ${prefix}${line.translated}`;
      })
      .join('\n---\n');
    parts.push(`Contexto imediato das falas anteriores (para consistência de pronomes e voz):\n${ctx}`);
  }

  return parts.join('\n\n');
}

function parseTranslationOutput(raw: string | undefined): NormalizedTranslation {
  if (!raw || !raw.trim()) {
    throw new Error('O modelo retornou uma resposta vazia.');
  }

  const trimmed = raw.trim();
  const stripped = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(stripped) as Record<string, unknown>;
  } catch {
    const start = stripped.indexOf('{');
    const end = stripped.lastIndexOf('}');
    if (start === -1 || end <= start) {
      throw new Error('A resposta do modelo não veio em JSON válido.');
    }
    parsed = JSON.parse(stripped.slice(start, end + 1)) as Record<string, unknown>;
  }

  const validTypes = new Set(['dialogue', 'choice', 'nvl', 'title_or_chapter', 'non_dialogue']);
  const rawType = typeof parsed.screenType === 'string' ? parsed.screenType : 'dialogue';
  const screenType = (validTypes.has(rawType) ? rawType : 'dialogue') as NormalizedTranslation['screenType'];

  const ignoredItems = Array.isArray(parsed.ignoredItems)
    ? parsed.ignoredItems
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 60))
        .slice(0, 6)
    : [];

  const textTone: 'dark' | 'light' = parsed.textTone === 'light' ? 'light' : 'dark';
  const textAlign: 'left' | 'center' = parsed.textAlign === 'center' ? 'center' : 'left';

  const lines: NormalizedLine[] = Array.isArray(parsed.lines)
    ? parsed.lines
        .map((item): NormalizedLine | null => {
          if (typeof item !== 'object' || item === null) return null;
          const rec = item as Record<string, unknown>;
          const bounds = clampServerBounds(rec.bounds, 0.04, 0.024);
          if (!bounds) return null;
          const orig = typeof rec.original === 'string' ? rec.original.trim() : '';
          const trad = typeof rec.translated === 'string' ? rec.translated.trim() : '';
          if (!orig && !trad) return null;
          return { original: orig, translated: trad, bounds };
        })
        .filter((x): x is NormalizedLine => x !== null)
        .slice(0, 14)
    : [];

  return {
    screenType,
    shouldTranslate: typeof parsed.shouldTranslate === 'boolean' ? parsed.shouldTranslate : true,
    skipReason: typeof parsed.skipReason === 'string' ? parsed.skipReason.trim() : '',
    speaker: typeof parsed.speaker === 'string' ? parsed.speaker.trim() : '',
    original: typeof parsed.original === 'string' ? parsed.original.trim() : '',
    translated: typeof parsed.translated === 'string' ? parsed.translated.trim() : '',
    note: typeof parsed.note === 'string' ? parsed.note.trim() : '',
    detectedLanguage:
      typeof parsed.detectedLanguage === 'string' ? parsed.detectedLanguage.trim() : '',
    textTone,
    textAlign,
    textBounds: clampServerBounds(parsed.textBounds),
    lines,
    ignoredItems,
  };
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 0;
  return status === 502 || status === 503 || status === 504 || /UNAVAILABLE|ECONNRESET|ETIMEDOUT|fetch failed/i.test(msg);
}

function extractApiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const statusFromErr =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;

  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(rawMessage) || statusFromErr === 403) {
    return {
      status: 403,
      message: 'Não foi possível validar a chave da API. Verifique a configuração em Settings > Secrets.',
    };
  }

  if (/RESOURCE_EXHAUSTED|quota|429/i.test(rawMessage) || statusFromErr === 429) {
    return {
      status: 429,
      message: 'Limite temporário de requisições atingido. Aguarde alguns segundos ou verifique sua cota em Settings > Secrets.',
    };
  }

  return {
    status: statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 500,
    message: rawMessage || 'Falha ao traduzir o conteúdo.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
    });
  });

  app.post('/api/translate', async (req, res) => {
    const startMs = Date.now();
    try {
      if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_API_KEY.trim()) {
        res.status(503).json({
          error: 'Chave da API não configurada no servidor. Defina GEMINI_API_KEY em Settings > Secrets.',
        });
        return;
      }

      const body = (req.body || {}) as TranslateRequestBody;
      const sourceLang = typeof body.sourceLang === 'string' ? body.sourceLang.trim().slice(0, 40) : 'Auto';
      const targetLang = typeof body.targetLang === 'string' ? body.targetLang.trim().slice(0, 40) : 'Português (BR)';
      const tone = body.tone === 'natural' || body.tone === 'literal' ? body.tone : 'literario';
      const honorifics = body.honorifics === 'adaptar' || body.honorifics === 'omitir' ? body.honorifics : 'manter';
      const glossary = sanitizeGlossary(body.glossary);
      const recentContext = sanitizeContext(body.recentContext);

      const hasImage = typeof body.imageBase64 === 'string' && body.imageBase64.trim().length > 0;
      const hasText = typeof body.text === 'string' && body.text.trim().length > 0;

      if (!hasImage && !hasText) {
        res.status(400).json({
          error: 'Envie uma captura de tela (imagem) ou um trecho de texto para traduzir.',
        });
        return;
      }

      const systemInstruction = buildSystemInstruction(
        sourceLang,
        targetLang,
        tone,
        honorifics,
        glossary,
        recentContext
      );

      let inputPayload:
        | string
        | Array<
            | { type: 'image'; mime_type: string; data: string }
            | { type: 'text'; text: string }
          >;
      let cacheKey = '';

      if (hasImage) {
        const rawB64 = body.imageBase64!.trim().replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
        const mime =
          typeof body.mimeType === 'string' && ALLOWED_MIME_TYPES.has(body.mimeType.toLowerCase())
            ? body.mimeType.toLowerCase() === 'image/jpg'
              ? 'image/jpeg'
              : body.mimeType.toLowerCase()
            : 'image/jpeg';

        if (rawB64.length > 8_000_000) {
          res.status(413).json({
            error: 'A imagem enviada é muito grande. Reduza a área de recorte e tente novamente.',
          });
          return;
        }

        cacheKey = buildCacheKey({
          rawB64,
          mimeType: mime,
          text: hasText ? body.text!.trim().slice(0, 500) : '',
          sourceLang,
          targetLang,
          tone,
          honorifics,
          glossary,
          recentContext,
        });

        const promptText = hasText
          ? `Transcreva e traduza o diálogo principal desta imagem de visual novel. Dica adicional do usuário: ${body.text!.trim().slice(0, 500)}`
          : 'Transcreva o texto da caixa de diálogo/narração desta imagem de visual novel e traduza para o idioma de destino.';

        inputPayload = [
          {
            type: 'image',
            mime_type: mime,
            data: rawB64,
          },
          {
            type: 'text',
            text: promptText,
          },
        ];
      } else {
        const trimmedText = body.text!.trim().slice(0, 4000);
        cacheKey = buildCacheKey({
          text: trimmedText,
          sourceLang,
          targetLang,
          tone,
          honorifics,
          glossary,
          recentContext,
        });
        inputPayload = `Traduza este trecho de visual novel:\n\n${trimmedText}`;
      }

      const cached = cacheGet(cacheKey);
      if (cached) {
        res.json({
          ...cached,
          latencyMs: Date.now() - startMs,
          cached: true,
        });
        return;
      }

      const callModel = () =>
        ai.interactions.create({
          model: 'gemini-helium',
          input: inputPayload,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: 'minimal',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: RESPONSE_SCHEMA,
          },
          store: false,
        });

      let interaction;
      try {
        interaction = await callModel();
      } catch (firstErr) {
        if (!isTransientError(firstErr)) throw firstErr;
        await new Promise((r) => setTimeout(r, 450));
        interaction = await callModel();
      }

      const parsedResult = parseTranslationOutput(interaction.output_text);
      const result = normalizeServerResult(parsedResult, glossary);
      cacheSet(cacheKey, result);
      const latencyMs = Date.now() - startMs;

      res.json({
        ...result,
        latencyMs,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      console.error('[/api/translate]', message);
      res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HibiLente server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
