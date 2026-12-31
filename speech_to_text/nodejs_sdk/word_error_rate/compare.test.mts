import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compare } from './compare.mts';

const sample = JSON.parse(readFileSync(new URL('./sample.json', import.meta.url), 'utf8'));
const header = 'run,reference_words,transcribed_words,edits,wer_percent\n';

test('reassembles word fragments and excludes translations and audio events', () => {
  assert.equal(compare(sample), header + 'baseline,5,5,1,20.00\nwith_context,5,5,0,0.00\n');
});

test('counts insertions and deletions against reference length, even above 100%', () => {
  assert.equal(compare({
    reference: 'OK, Café!',
    baseline: { tokens: [{ text: 'cafe\u0301', translation_status: 'none' }] },
    withContext: { tokens: [{ text: '=PRIVATE+VALUE+EXTRA OK café' }] },
  }), header + 'baseline,2,1,1,50.00\nwith_context,2,5,3,150.00\n');
});

test('rejects missing words, malformed tokens and oversized comparisons', () => {
  for (const baseline of [
    null, {}, { tokens: [] }, { tokens: [{}] }, { tokens: [null] },
    { tokens: [{ text: 'Hola', translation_status: 'translation' }] },
    { tokens: [{ text: 'noise', is_audio_event: true }] },
    { tokens: [{ text: 'word', translation_status: 'unknown' }] },
    { tokens: Array(8193).fill({ text: 'a' }) },
  ]) {
    assert.throws(() => compare({ ...sample, baseline }), /token|words/);
  }
  for (const reference of ['  ', 'word '.repeat(4097), 'a'.repeat(262144)]) {
    assert.throws(() => compare({ ...sample, reference }), /words|256 KiB/);
  }
});
