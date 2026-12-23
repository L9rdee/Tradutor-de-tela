import type { GlossaryEntry } from '../types/translator';
import { SUBAHIBI_FULL_DICTIONARY } from '../data/subahibiDictionary';

export const SUBAHIBI_PRESET_GLOSSARY: GlossaryEntry[] = SUBAHIBI_FULL_DICTIONARY;

export type GlossaryFilterCategory =
  | 'todos'
  | 'nao_traduzir'
  | GlossaryEntry['category'];

export function filterGlossary(
  entries: GlossaryEntry[],
  query: string,
  category: GlossaryFilterCategory = 'todos'
): GlossaryEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (category === 'nao_traduzir') {
      if (!entry.doNotTranslate && entry.category !== 'personagem') return false;
    } else if (category !== 'todos' && entry.category !== category) {
      return false;
    }
    if (!q) return true;
    return (
      entry.source.toLowerCase().includes(q) ||
      entry.target.toLowerCase().includes(q) ||
      entry.note.toLowerCase().includes(q)
    );
  });
}

export function mergeGlossaryEntries(
  existing: GlossaryEntry[],
  incoming: Array<Omit<GlossaryEntry, 'id'> & { id?: string }>
): GlossaryEntry[] {
  const bySource = new Map<string, GlossaryEntry>();
  for (const item of existing) {
    bySource.set(item.source.trim().toLowerCase(), item);
  }

  for (const raw of incoming) {
    const source = raw.source.trim();
    const target = raw.target.trim();
    if (!source || !target) continue;
    const key = source.toLowerCase();
    const current = bySource.get(key);
    const category: GlossaryEntry['category'] =
      raw.category === 'personagem' || raw.category === 'expressao'
        ? raw.category
        : 'termo';
    const doNotTranslate =
      typeof raw.doNotTranslate === 'boolean'
        ? raw.doNotTranslate
        : current?.doNotTranslate ?? category === 'personagem';

    bySource.set(key, {
      id: raw.id || current?.id || `g-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      source,
      target,
      note: (raw.note || '').trim(),
      category,
      ...(doNotTranslate ? { doNotTranslate: true } : { doNotTranslate: false }),
    });
  }

  return Array.from(bySource.values());
}

export function parseGlossaryJson(rawJson: string): GlossaryEntry[] {
  const parsed: unknown = JSON.parse(rawJson);
  if (!Array.isArray(parsed)) {
    throw new Error('O arquivo JSON precisa conter uma lista de termos.');
  }

  const valid: GlossaryEntry[] = [];
  for (let i = 0; i < parsed.length; i += 1) {
    const row = parsed[i];
    if (typeof row !== 'object' || row === null) continue;
    const obj = row as Record<string, unknown>;
    const source = typeof obj.source === 'string' ? obj.source.trim() : '';
    const target = typeof obj.target === 'string' ? obj.target.trim() : '';
    if (!source || !target) continue;
    const category =
      obj.category === 'personagem' || obj.category === 'expressao'
        ? obj.category
        : 'termo';
    const doNotTranslate =
      typeof obj.doNotTranslate === 'boolean'
        ? obj.doNotTranslate
        : category === 'personagem';

    valid.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `imp-${i}-${source}`,
      source,
      target,
      note: typeof obj.note === 'string' ? obj.note.trim() : '',
      category,
      ...(doNotTranslate ? { doNotTranslate: true } : {}),
    });
  }

  if (valid.length === 0) {
    throw new Error('Nenhum termo válido foi encontrado (use campos "source" e "target").');
  }

  return valid;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesHint(source: string, loweredHint: string): boolean {
  const trimmed = source.trim();
  if (!trimmed || !loweredHint) return false;
  const loweredSrc = trimmed.toLowerCase();
  // Use direct substring check for CJK / non-ASCII terms
  if (/[^\x00-\x7F]/.test(loweredSrc)) {
    return loweredHint.includes(loweredSrc);
  }
  // For short English words, enforce word boundaries to avoid false hits
  if (loweredSrc.length <= 5 && !loweredSrc.includes(' ')) {
    const re = new RegExp(`\\b${escapeRegExp(loweredSrc)}\\b`, 'i');
    return re.test(loweredHint);
  }
  return loweredHint.includes(loweredSrc);
}

/**
 * Selects the smartest subset of glossary entries for a single translation request
 * so a 1,000+ entry dictionary never bloats tokens or slows down live overlays:
 * 1. Exact matches found in textHint/context always win first.
 * 2. Core character names / doNotTranslate entries are always included to protect VN nameplates.
 * 3. Remaining budget goes to SubaHibi-specific terms and expressions.
 */
export function selectRelevantGlossary(
  entries: GlossaryEntry[],
  textHint = '',
  limit = 110
): GlossaryEntry[] {
  const cap = Math.max(10, limit);
  const loweredHint = textHint.trim().toLowerCase();
  const chosen = new Map<string, GlossaryEntry>();

  const add = (entry: GlossaryEntry) => {
    const key = entry.source.trim().toLowerCase();
    if (!key || chosen.has(key) || chosen.size >= cap) return;
    chosen.set(key, entry);
  };

  // Pass 1: Direct hits from current dialogue/context hint
  if (loweredHint) {
    for (const entry of entries) {
      if (matchesHint(entry.source, loweredHint)) {
        add(entry);
      }
    }
  }

  // Pass 2: Always protect user-added/character nameplates (doNotTranslate + personagem)
  for (const entry of entries) {
    if (entry.category === 'personagem' || entry.id.startsWith('g-')) {
      add(entry);
    }
  }

  // Pass 3: Core SubaHibi chapter/lore terms & locked UI keywords
  for (const entry of entries) {
    if (entry.id.startsWith('suba-') || entry.id.startsWith('ui-')) {
      add(entry);
    }
  }

  // Pass 4: Fill any leftover slots with expressions & remaining locked entries
  for (const entry of entries) {
    if (entry.doNotTranslate || entry.category === 'expressao') {
      add(entry);
    }
  }

  return Array.from(chosen.values());
}

export function formatGlossaryPayload(
  entries: GlossaryEntry[],
  textHint = '',
  limit = 110
): Array<{
  source: string;
  target: string;
  note: string;
  doNotTranslate: boolean;
}> {
  return selectRelevantGlossary(entries, textHint, limit).map(
    ({ source, target, note, doNotTranslate, category }) => ({
      source,
      target,
      note,
      doNotTranslate: Boolean(doNotTranslate || category === 'personagem'),
    })
  );
}
