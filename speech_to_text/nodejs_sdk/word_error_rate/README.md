# Did context help on this recording?

Compare two completed Soniox file transcripts against the same human reference. The CSV contains only fixed labels and numbers. It leaves out the transcript text.

Use Node 24.24+ on 24.x or 26.15.1+ on 26.x. Start in this directory. The synthetic example needs no install, audio or API key.

```sh
node compare.mts < sample.json
node --test compare.test.mts
```

```csv
run,reference_words,transcribed_words,edits,wer_percent
baseline,5,5,1,20.00
with_context,5,5,0,0.00
```

The baseline heard “cart” for “parts”. Each insertion, deletion or substitution costs one edit. Word error rate is the minimum edit count divided by the reference word count, expressed as a percentage. Insertions can take it above 100%. This comparison describes one recording.

## Use saved transcripts

In the [Node SDK example](../soniox_sdk_async.js), `transcription.transcript` holds the completed result. Keep the [token fields](https://github.com/soniox/soniox-js/blob/b02e90fef87d9e358b964527862d7958e91e7022/packages/node/src/types/public/transcriptions.ts#L488-L571) from each run. Given two such results and a checked `reference` string, assemble the input locally.

```js
function project(transcript) {
  if (!transcript) throw new Error('Expected a completed transcript');
  return {
    tokens: transcript.tokens.map(({ text, translation_status, is_audio_event }) =>
      ({ text, translation_status, is_audio_event })),
  };
}

const input = {
  reference,
  baseline: project(first.transcript),
  withContext: project(second.transcript),
};
```

Use the same recording and settings except for context. Save `JSON.stringify(input)` in a private file and use its name in place of `sample.json`. Use only approved, non-sensitive text. The worker keeps the entire input on disk. Keep the whole file within 256 KiB and each transcript within 8,192 tokens.

The comparison joins token fragments using the spaces Soniox supplies. It skips translations and treats audio events as word boundaries. It lowercases NFC text and counts runs of letters, marks and numbers starting with a letter or number. Punctuation splits words. Use 1–4,096 words per text in a language where this split makes sense. Empty or translation-only transcripts cannot be scored.

## Optional local worker

Score short transcripts directly. For long recordings the two alignments can take over 33 million word comparisons. If that blocks a request, save the input on a private persistent disk and run the same function in a separate process. This single-user walkthrough uses SQLite on macOS or Linux and a filesystem with hard links.

**Already saved or lost a reply?** Return to the same directory and run only the check with the original ID and unchanged file.

```sh
node first-job/worker.mjs confirm wer-1 --input-file sample.json
```

For a fresh directory only, install the locked worker and generate `first-job/`.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run init-worker
```

Skip the generated demo. Review `first-job/job.json`, the code and your input. Check the import and save once.

```sh
node first-job/worker.mjs check-module &&
node first-job/worker.mjs request wer-1 --input-file sample.json
```

Close the terminal, reopen the directory and run `confirm` above. Read the returned `status`. Stop on a conflict, an error or an unknown outcome. For `pending`, make sure no worker is running before starting one. Check again after any interruption. The calculation can repeat without another transcription.

```sh
node first-job/worker.mjs work-checked wer-1 --input-file sample.json
```

Once `confirm` reports `succeeded`, write a new file. If the file already exists or the save reply was lost, run only the second command. A `verified` result means the bytes match the saved CSV.

```sh
node first-job/save-text.mjs wer-1 sample.json scores.csv
node first-job/save-text.mjs --check wer-1 sample.json scores.csv
```
