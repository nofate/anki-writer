/**
 * Example: one deck with two note models (Basic and Vocabulary)
 * Run with `npm run example`, then import example.apkg into Anki.
 */

import { createWriteStream } from 'node:fs';
import { createAnkiPackage, generateDeckId, generateModelId } from './src/index.js';
import type { AnkiModel, AnkiNote } from './src/index.js';

const basic: AnkiModel = {
  id: generateModelId(),
  name: 'Basic',
  flds: [
    { name: 'Front', ord: 0 },
    { name: 'Back', ord: 1 }
  ],
  tmpls: [
    {
      name: 'Card 1',
      ord: 0,
      qfmt: '{{Front}}',
      afmt: '{{FrontSide}}<hr id="answer">{{Back}}'
    }
  ],
  css: '.card { font-size: 20px; text-align: center; }'
};

const vocabulary: AnkiModel = {
  id: generateModelId(),
  name: 'Vocabulary',
  flds: [
    { name: 'Word', ord: 0 },
    { name: 'Translation', ord: 1 },
    { name: 'Example', ord: 2 }
  ],
  tmpls: [
    {
      name: 'Forward',
      ord: 0,
      qfmt: '{{Word}}',
      afmt: '{{FrontSide}}<hr id="answer">{{Translation}}<br><i>{{Example}}</i>'
    },
    {
      name: 'Reverse',
      ord: 1,
      qfmt: '{{Translation}}',
      afmt: '{{FrontSide}}<hr id="answer">{{Word}}<br><i>{{Example}}</i>'
    }
  ],
  css: '.card { font-size: 20px; text-align: center; }'
};

const deck = { id: generateDeckId(), name: 'Multi-model example' };

// Notes of different models can be interleaved freely
const notes: AnkiNote[] = [
  { modelId: basic.id, fields: ['Capital of France', 'Paris'] },
  { modelId: vocabulary.id, fields: ['cat', 'кот', 'The cat sleeps.'], tags: ['animals'] },
  { modelId: basic.id, fields: ['2 + 2', '4'] },
  { modelId: vocabulary.id, fields: ['sun', 'солнце', 'The sun is bright.'] },
  { modelId: basic.id, fields: ['Largest planet', 'Jupiter'], tags: ['space'] }
];

await createAnkiPackage({
  models: [basic, vocabulary],
  deck,
  notes,
  mediaResolver: (filename) =>
    Promise.reject(new Error(`No media expected, but "${filename}" was requested`)),
  output: createWriteStream('example.apkg')
});

console.log('Wrote example.apkg');
