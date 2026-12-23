import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendHistoryEntry,
  buildRecentContext,
  cleanSpeakerAndDialogue,
  exportHistoryAsText,
  extractUniqueSpeakers,
  filterHistory,
} from './translation';
import { buildPythonOverlayScript } from './companionScript';

const sample = {
  id: '1',
  timestamp: '21:14',
  speaker: 'Yuki',
  original: '空が青いな。',
  translated: 'O céu está azul.',
  note: '',
  detectedLanguage: 'Japonês',
  sourceMode: 'screen' as const,
};

test('appendHistoryEntry deduplicates consecutive identical captures and respects limit', () => {
  const first = appendHistoryEntry([], sample, 2);
  const dup = appendHistoryEntry(first, { ...sample, id: '2' }, 2);
  assert.equal(dup.length, 1);

  const second = appendHistoryEntry(dup, { ...sample, id: '3', original: '風が強い。', translated: 'O vento está forte.' }, 2);
  const third = appendHistoryEntry(second, { ...sample, id: '4', original: '帰ろうか。', translated: 'Vamos voltar?' }, 2);
  assert.equal(third.length, 2);
  assert.equal(third[0].id, '4');
});

test('filterHistory and extractUniqueSpeakers group narration correctly', () => {
  const history = [
    sample,
    { ...sample, id: '2', speaker: '', original: '静かな放課後。', translated: 'Um fim de aula silencioso.' },
  ];
  assert.deepEqual(extractUniqueSpeakers(history), ['Narração', 'Yuki']);
  assert.equal(filterHistory(history, '', 'Narração').length, 1);
  assert.equal(filterHistory(history, 'silencioso', 'todos').length, 1);
});

test('buildRecentContext excludes demo items and orders chronologically', () => {
  const history = [
    { ...sample, id: '3', translated: 'Terceira', original: '3' },
    { ...sample, id: '2', translated: 'Demo', original: 'demo', isDemo: true },
    { ...sample, id: '1', translated: 'Primeira', original: '1' },
  ];
  const ctx = buildRecentContext(history, 3);
  assert.deepEqual(ctx.map((c) => c.translated), ['Primeira', 'Terceira']);
});

test('exportHistoryAsText outputs chronological readable script', () => {
  const txt = exportHistoryAsText([
    { ...sample, id: '2', timestamp: '21:15', translated: 'Segunda linha.' },
    { ...sample, id: '1', timestamp: '21:14', translated: 'Primeira linha.' },
  ]);
  assert.ok(txt.indexOf('Primeira linha.') < txt.indexOf('Segunda linha.'));
});

test('buildPythonOverlayScript embeds target endpoint, glossary, anti-capture, and click-through', () => {
  const script = buildPythonOverlayScript({
    sourceLang: 'Japonês',
    targetLang: 'Português (BR)',
    tone: 'literario',
    honorifics: 'manter',
    appUrl: 'https://example.app/',
    glossary: [
      { id: '1', source: '水上由岐', target: 'Minakami Yuki', note: 'Protagonista', category: 'personagem' },
    ],
  });
  assert.ok(script.includes('https://example.app/api/translate'));
  assert.ok(script.includes('SOURCE_LANG = "Japonês"'));
  assert.ok(script.includes('WDA_EXCLUDEFROMCAPTURE'));
  assert.ok(script.includes('set_click_through'));
  assert.ok(script.includes('NON_TRANSLATE_NAMES'));
  assert.ok(script.includes('Minakami Yuki'));
  assert.ok(script.includes('class HibiLenteOverlay'));
  assert.ok(script.includes('add_hotkey("f11"'));
  assert.ok(script.includes('bh >= 0.024'));
  assert.ok(script.includes('if not resp.ok:'));
});

test('cleanSpeakerAndDialogue protects character names, clears HUD labels, and strips duplicate prefixes', () => {
  const names = [
    { source: '水上由岐', target: 'Minakami Yuki', doNotTranslate: true },
    { source: 'Zakuro', target: 'Zakuro', doNotTranslate: true },
  ];

  const jp = cleanSpeakerAndDialogue(
    {
      speaker: '【水上由岐】',
      original: '水上由岐: 「ねえ、空を見て。」',
      translated: 'Minakami Yuki: "Ei, olhe para o céu."',
    },
    names
  );
  assert.equal(jp.speaker, 'Minakami Yuki');
  assert.equal(jp.original, '「ねえ、空を見て。」');
  assert.equal(jp.translated, '"Ei, olhe para o céu."');

  const hud = cleanSpeakerAndDialogue(
    {
      speaker: 'Auto',
      original: 'Quiet wind.',
      translated: 'Vento calmo.',
    },
    names
  );
  assert.equal(hud.speaker, '');
  assert.equal(hud.translated, 'Vento calmo.');
});
