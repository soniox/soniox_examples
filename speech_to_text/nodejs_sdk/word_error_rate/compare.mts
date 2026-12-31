// Use the token fields from a completed Soniox file transcription.
type Token = {
  text: string;
  translation_status?: 'none' | 'original' | 'translation' | null;
  is_audio_event?: boolean | null;
};
type Transcript = { tokens: Token[] };
type Input = { reference: string; baseline: Transcript; withContext: Transcript };

const maxBytes = 256 * 1024;
class InputError extends Error {}

function words(text: string): string[] {
  if (typeof text !== 'string') throw new InputError('Expected text.');
  const list = text.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu);
  if (!list || list.length > 4096) {
    throw new InputError('Use 1 to 4096 words in the reference and each original transcript.');
  }
  return list;
}

function spoken(transcript: Transcript): string[] {
  if (!Array.isArray(transcript?.tokens) || transcript.tokens.length > 8192) {
    throw new InputError('Expected a transcript with at most 8192 tokens.');
  }
  // Tokens can be fragments of one word. Preserve the spaces supplied by the SDK.
  return words(transcript.tokens.map((token) => {
    if (typeof token?.text !== 'string' ||
        ![undefined, null, 'none', 'original', 'translation'].includes(token.translation_status) ||
        (token.is_audio_event != null && typeof token.is_audio_event !== 'boolean')) {
      throw new InputError('Invalid transcript token.');
    }
    if (token.translation_status === 'translation') return '';
    return token.is_audio_event ? ' ' : token.text;
  }).join(''));
}

// Unit-cost word edit distance. Keep only one row of the alignment table.
function distance(reference: string[], actual: string[]): number {
  const row = new Uint16Array(reference.length + 1);
  for (let j = 1; j < row.length; j++) row[j] = j;
  for (const word of actual) {
    let diagonal = row[0];
    row[0]++;
    for (let j = 1; j < row.length; j++) {
      const above = row[j];
      row[j] = word === reference[j - 1] ? diagonal : 1 + Math.min(diagonal, above, row[j - 1]);
      diagonal = above;
    }
  }
  return row[reference.length];
}

export function compare(input: Input): string {
  if (!input || Buffer.byteLength(JSON.stringify(input)) > maxBytes) {
    throw new InputError('Use a JSON object within 256 KiB.');
  }
  const reference = words(input.reference);
  const baseline = spoken(input.baseline);
  const withContext = spoken(input.withContext);
  function score(label: 'baseline' | 'with_context', actual: string[]) {
    const edits = distance(reference, actual);
    const percent = (100 * edits / reference.length).toFixed(2);
    return [label, reference.length, actual.length, edits, percent].join(',') + '\n';
  }
  return 'run,reference_words,transcribed_words,edits,wer_percent\n' +
    score('baseline', baseline) + score('with_context', withContext);
}

if (import.meta.main) {
  try {
    if (process.stdin.isTTY || process.argv.length !== 2) {
      throw new InputError('Run node compare.mts < sample.json');
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > maxBytes) throw new InputError('Keep the input within 256 KiB.');
      chunks.push(chunk);
    }
    const json = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    process.stdout.write(compare(JSON.parse(json)));
  } catch (error) {
    console.error(error instanceof InputError ? error.message : 'Could not read the comparison. Check the UTF-8 JSON.');
    process.exitCode = 1;
  }
}
