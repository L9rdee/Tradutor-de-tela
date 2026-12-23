import type { TranslationEntry } from '../types/translator';

export function appendHistoryEntry(
  history: TranslationEntry[],
  entry: TranslationEntry,
  maxItems = 250
): TranslationEntry[] {
  const normOrig = entry.original.trim();
  const normTrans = entry.translated.trim();
  if (!normOrig && !normTrans) return history;

  // Deduplicate immediate repeat frame capture
  const head = history[0];
  if (
    head &&
    head.original.trim() === normOrig &&
    head.translated.trim() === normTrans
  ) {
    return history;
  }

  return [entry, ...history].slice(0, Math.max(1, maxItems));
}

export function filterHistory(
  history: TranslationEntry[],
  query: string,
  speakerFilter = 'todos'
): TranslationEntry[] {
  const q = query.trim().toLowerCase();
  return history.filter((item) => {
    if (speakerFilter !== 'todos' && (item.speaker || 'Narração') !== speakerFilter) {
      return false;
    }
    if (!q) return true;
    return (
      item.original.toLowerCase().includes(q) ||
      item.translated.toLowerCase().includes(q) ||
      item.speaker.toLowerCase().includes(q) ||
      item.note.toLowerCase().includes(q)
    );
  });
}

export function extractUniqueSpeakers(history: TranslationEntry[]): string[] {
  const set = new Set<string>();
  for (const item of history) {
    set.add(item.speaker.trim() || 'Narração');
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function exportHistoryAsText(history: TranslationEntry[]): string {
  // Export chronologically (oldest first) for natural script reading
  const ordered = [...history].reverse();
  return ordered
    .map((item) => {
      const time = item.timestamp;
      const who = item.speaker ? `${item.speaker}` : 'Narração';
      const lines = [
        `[${time}] ${who}`,
        `> ${item.original}`,
        `${item.translated}`,
      ];
      if (item.note) {
        lines.push(`Nota: ${item.note}`);
      }
      return lines.join('\n');
    })
    .join('\n\n----------------------------------------\n\n');
}

export function formatTimeShort(date: Date = new Date()): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function buildRecentContext(
  history: TranslationEntry[],
  limit = 3
): Array<{ speaker: string; original: string; translated: string }> {
  return history
    .filter((item) => !item.isDemo && item.original.trim() && item.translated.trim())
    .slice(0, limit)
    .reverse()
    .map((item) => ({
      speaker: item.speaker,
      original: item.original,
      translated: item.translated,
    }));
}

const DEFAULT_UI_SPEAKER_NOISE = new Set([
  'save',
  'load',
  'q.save',
  'q.load',
  'quick save',
  'quick load',
  'skip',
  'auto',
  'backlog',
  'log',
  'config',
  'settings',
  'options',
  'menu',
  'hide',
  'title',
  'system',
  'voice',
  'replay',
  'next',
  'prev',
  'previous',
  'exit',
  'quit',
  'extra',
  'gallery',
  'music',
  'narração',
  'narracao',
  'narrator',
]);

function stripLeadingSpeakerPrefix(text: string, candidates: string[]): string {
  let out = text.trim();
  for (const raw of candidates) {
    const c = raw.trim();
    if (!c) continue;
    const escaped = c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [
      new RegExp(`^\\[\\s*${escaped}\\s*\\]\\s*[:：]?\\s*`, 'i'),
      new RegExp(`^【\\s*${escaped}\\s*】\\s*[:：]?\\s*`, 'i'),
      new RegExp(`^${escaped}\\s*[:：]\\s*`, 'i'),
    ];
    for (const re of patterns) {
      if (re.test(out)) {
        out = out.replace(re, '').trim();
      }
    }
  }
  return out;
}

/**
 * Ensures the top VN nameplate stays strictly in `speaker`, never translated
 * as a regular word, never polluted by HUD labels, and never duplicated inside
 * the dialogue body.
 */
export function cleanSpeakerAndDialogue(
  result: { speaker: string; original: string; translated: string },
  nameEntries: Array<{ source: string; target: string; doNotTranslate?: boolean }> = [],
  uiTerms: Set<string> = DEFAULT_UI_SPEAKER_NOISE
): { speaker: string; original: string; translated: string } {
  const rawSpeaker = result.speaker.trim();
  const cleanedSpeakerRaw = rawSpeaker
    .replace(/^[\[\(【（]\s*/, '')
    .replace(/\s*[\]\)】）]$/, '')
    .trim();

  let speaker = cleanedSpeakerRaw;
  const lowered = cleanedSpeakerRaw.toLowerCase();

  if (lowered && (uiTerms.has(lowered) || DEFAULT_UI_SPEAKER_NOISE.has(lowered))) {
    speaker = '';
  } else if (cleanedSpeakerRaw) {
    const match = nameEntries.find(
      (entry) =>
        entry.doNotTranslate &&
        entry.source.trim().toLowerCase() === lowered
    );
    if (match) {
      speaker = match.target.trim();
    }
  }

  const candidates = [cleanedSpeakerRaw, speaker].filter(Boolean);
  const original = candidates.length > 0
    ? stripLeadingSpeakerPrefix(result.original, candidates)
    : result.original.trim();
  const translated = candidates.length > 0
    ? stripLeadingSpeakerPrefix(result.translated, candidates)
    : result.translated.trim();

  return { speaker, original, translated };
}
