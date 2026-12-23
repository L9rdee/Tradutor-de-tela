import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUBAHIBI_PRESET_GLOSSARY,
  filterGlossary,
  formatGlossaryPayload,
  mergeGlossaryEntries,
  parseGlossaryJson,
  selectRelevantGlossary,
} from './glossary';

test('SUBAHIBI_PRESET_GLOSSARY contains over 1000 unique entries with locked names', () => {
  assert.ok(SUBAHIBI_PRESET_GLOSSARY.length >= 1000);
  const seen = new Set<string>();
  for (const entry of SUBAHIBI_PRESET_GLOSSARY) {
    const key = entry.source.trim().toLowerCase();
    assert.ok(!seen.has(key), `Duplicate glossary key: ${key}`);
    seen.add(key);
    assert.ok(entry.target.trim().length > 0);
  }
  const locked = filterGlossary(SUBAHIBI_PRESET_GLOSSARY, '', 'nao_traduzir');
  assert.ok(locked.some((e) => e.source === 'Minakami Yuki'));
  assert.ok(locked.some((e) => e.source === 'Takashima Zakuro'));
  assert.ok(locked.some((e) => e.source === 'Otonashi Ayana'));
  assert.ok(locked.some((e) => e.source === 'Skip'));
});

test('filterGlossary filters by query and category accurately', () => {
  const chars = filterGlossary(SUBAHIBI_PRESET_GLOSSARY, 'yuki', 'personagem');
  assert.ok(chars.some((item) => item.target === 'Minakami Yuki'));

  const terms = filterGlossary(SUBAHIBI_PRESET_GLOSSARY, '', 'termo');
  assert.ok(terms.length >= 2);
  assert.ok(terms.every((item) => item.category === 'termo'));
});

test('selectRelevantGlossary prioritizes textHint matches and protects character names', () => {
  const hint = 'The rooftop breeze smelled like sunflowers and Zakuro looked at the End Sky.';
  const picked = selectRelevantGlossary(SUBAHIBI_PRESET_GLOSSARY, hint, 80);
  assert.ok(picked.length <= 80);
  assert.ok(picked.some((e) => e.source.toLowerCase() === 'sunflowers'));
  assert.ok(picked.some((e) => e.source.toLowerCase() === 'rooftop'));
  assert.ok(picked.some((e) => e.source === 'End Sky'));
  assert.ok(picked.some((e) => e.source === 'Minakami Yuki'));

  const payload = formatGlossaryPayload(SUBAHIBI_PRESET_GLOSSARY, hint, 80);
  const zakuro = payload.find((p) => p.source === 'Zakuro');
  assert.equal(zakuro?.doNotTranslate, true);
});

test('mergeGlossaryEntries updates duplicates case-insensitively without cloning', () => {
  const base = [
    { id: '1', source: 'Yuki', target: 'Yuki', note: 'old', category: 'personagem' as const },
  ];
  const merged = mergeGlossaryEntries(base, [
    { source: 'yuki', target: 'Minakami Yuki', note: 'updated', category: 'personagem' },
    { source: 'Zakuro', target: 'Takashima Zakuro', note: '', category: 'personagem' },
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].target, 'Minakami Yuki');
  assert.equal(merged[0].note, 'updated');
  assert.equal(merged[1].target, 'Takashima Zakuro');
  assert.equal(merged[0].doNotTranslate, true);
});

test('parseGlossaryJson validates list shape and rejects empty payload', () => {
  const parsed = parseGlossaryJson(
    JSON.stringify([
      { source: 'ウサギ', target: 'Coelho', note: 'símbolo', category: 'termo' },
      { source: 'Ayana', target: 'Ayana', note: '', category: 'personagem', doNotTranslate: true },
      { invalid: true },
    ])
  );
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].target, 'Coelho');
  assert.equal(parsed[1].doNotTranslate, true);

  assert.throws(() => parseGlossaryJson('{"source":"a","target":"b"}'));
  assert.throws(() => parseGlossaryJson('[]'));
});
