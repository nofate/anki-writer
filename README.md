# Anki .apkg Writer for TypeScript

[![CI](https://github.com/nofate/anki-writer/actions/workflows/ci.yml/badge.svg)](https://github.com/nofate/anki-writer/actions/workflows/ci.yml)

A modern, streaming TypeScript implementation for generating Anki `.apkg` files without using disk space. Designed for Node.js 22+ with full streaming support for efficient memory usage.

## Features

- **100% Streaming**: No temporary files, everything processed in memory
- **Async Media Handling**: Fetch media from any source (S3, HTTP, filesystem) on-demand
- **Type-Safe**: Full TypeScript support with comprehensive type definitions
- **Zero Dependencies on Python**: Pure TypeScript implementation based on Anki file format
- **Modern Node.js**: Built for Node.js 22+ with native ESM support
- **Memory Efficient**: Streams data directly to output without buffering entire package
- **Flexible Output**: Stream to file, HTTP response, S3, or any WritableStream

## Installation

```bash
npm install @nofate/anki-writer
```

## Quick Start

```typescript
import { createAnkiPackage } from '@nofate/anki-writer';
import { createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';

// Define model (card template)
const model = {
  // Fixed id: generate once with generateModelId(), then hard-code (note GUIDs depend on it)
  id: 1700000001,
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
      afmt: '{{FrontSide}}\n\n<hr id=answer>\n\n{{Back}}'
    }
  ],
  css: '.card { font-family: arial; font-size: 20px; }'
};

// Define deck
const deck = {
  // Fixed id: generate once with generateDeckId(), then hard-code
  id: 1700000100,
  name: 'My Deck'
};

// Define notes
const notes = [
  { modelId: model.id, fields: ['Hello', 'Привет'] },
  { modelId: model.id, fields: ['World', 'Мир'] }
];

// Media resolver (fetch from any source)
const mediaResolver = async (filename: string) => {
  // Return a Readable stream for the media file
  // Can be from S3, HTTP, filesystem, etc.
  return createReadStream(path.join('media', filename));
};

// Create package
await createAnkiPackage({
  models: [model],
  deck,
  notes,
  mediaResolver,
  output: createWriteStream('deck.apkg')
});
```

## Advanced Usage

### Stream to HTTP Response (Express)

```typescript
import { createAnkiPackage } from '@nofate/anki-writer';

app.get('/export', async (req, res) => {
  res.setHeader('Content-Type', 'application/apkg');
  res.setHeader('Content-Disposition', 'attachment; filename="deck.apkg"');

  await createAnkiPackage({
    models: [model],
    deck,
    notes,
    mediaResolver,
    output: res  // Stream directly to HTTP response
  });
});
```

### Stream to AWS S3

```typescript
import { S3Client } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { PassThrough } from 'node:stream';

const s3 = new S3Client({ region: 'us-east-1' });
const passThrough = new PassThrough();

const upload = new Upload({
  client: s3,
  params: {
    Bucket: 'my-bucket',
    Key: 'deck.apkg',
    Body: passThrough
  }
});

await Promise.all([
  createAnkiPackage({
    models: [model],
    deck,
    notes,
    mediaResolver,
    output: passThrough
  }),
  upload.done()
]);
```

### Fetch Media from S3

```typescript
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';

const s3 = new S3Client({ region: 'us-east-1' });

const mediaResolver = async (filename) => {
  const command = new GetObjectCommand({
    Bucket: 'media-bucket',
    Key: `audio/${filename}`
  });

  const response = await s3.send(command);
  return response.Body as NodeJS.ReadableStream;
};
```

### Multiple Card Templates

```typescript
const model = {
  // Fixed id: generate once with generateModelId(), then hard-code (note GUIDs depend on it)
  id: 1700000002,
  name: 'German Word',
  flds: [
    { name: 'German', ord: 0 },
    { name: 'English', ord: 1 },
    { name: 'Audio', ord: 2 }
  ],
  tmpls: [
    {
      name: 'German -> English',
      ord: 0,
      qfmt: '{{German}} {{Audio}}',
      afmt: '{{German}}<hr id=answer>{{English}}'
    },
    {
      name: 'English -> German',
      ord: 1,
      qfmt: '{{English}}',
      afmt: '{{English}}<hr id=answer>{{German}} {{Audio}}'
    }
  ],
  css: '.card { font-family: arial; font-size: 20px; }'
};
```

### Multiple Note Models

One deck can hold notes of several models; notes may be interleaved in any order, and their order is preserved.

```typescript
// Call generateModelId() once, store the number and hard-code it: note GUIDs
// (and Anki's notetype matching) depend on the model id, so a new id on every
// run makes Anki import a duplicate deck. Do the same for the deck id.
const basic = {
  id: 1700000001,
  name: 'Basic',
  flds: [
    { name: 'Front', ord: 0 },
    { name: 'Back', ord: 1 }
  ],
  tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{Front}}', afmt: '{{FrontSide}}<hr id=answer>{{Back}}' }],
  css: ''
};
const vocabulary = {
  id: 1700000002,
  name: 'Vocabulary',
  flds: [
    { name: 'Word', ord: 0 },
    { name: 'Translation', ord: 1 },
    { name: 'Example', ord: 2 }
  ],
  tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{Word}}', afmt: '{{FrontSide}}<hr id=answer>{{Translation}}<br>{{Example}}' }],
  css: ''
};

await createAnkiPackage({
  models: [basic, vocabulary],
  deck,
  notes: [
    { modelId: basic.id, fields: ['Capital of France', 'Paris'] },
    { modelId: vocabulary.id, fields: ['cat', 'кот', 'The cat sleeps.'] },
    { modelId: basic.id, fields: ['2 + 2', '4'] }
  ],
  mediaResolver,
  output: createWriteStream('deck.apkg')
});
```

Each note produces one card per template of its own model. See `example.ts` for a complete runnable version (`npm run example`).

### Media Files in Notes

```typescript
const notes = [
  {
    modelId: model.id,
    fields: [
      'Hund',
      'dog',
      '[sound:hund.mp3]'  // Audio file
    ]
  },
  {
    modelId: model.id,
    fields: [
      'Katze',
      'cat',
      '<img src="katze.jpg">'  // Image file
    ]
  }
];
```

## Migrating from 1.x

2.0.0 lets one deck contain several note models. This is a breaking release:

- **`model` is now `models`.** Replace `model` with `models: [model]`. The old option is not accepted. `PackageWriterOptions` is removed; use `CreatePackageOptions`.
- **`note.modelId` is required.** Every note must name its model, e.g. `{ modelId: model.id, fields: [...] }`. Notes of different models can be mixed in one `notes` array.
- **New GUID formula.** GUIDs now include the model id, so notes of different models with identical fields no longer collapse into one note when imported. `generateGuid(...fields)` became `generateGuid(modelId, fields)`; the old call no longer compiles instead of silently returning a different value.
- **Keep the model `id` you used in 1.x.** Legacy GUIDs only match existing notes when the notetype id is unchanged.
- **Keep updating decks imported from 1.x.** Anki matches notes by GUID, so re-importing with the new formula would create duplicates. Pass the old GUID explicitly:

  ```typescript
  import { generateLegacyGuid } from '@nofate/anki-writer';

  const notes = words.map((w) => ({
    modelId: model.id,
    fields: [w.front, w.back],
    guid: generateLegacyGuid(w.front, w.back)  // same GUID as 1.x
  }));
  ```

- **Duplicate GUIDs now throw.** Anki silently drops all but one of several notes with the same GUID on import, so the writer rejects such packages up front. Give the notes distinct fields or explicit `guid`s.
- **Validation happens first.** Invalid input (empty `models`, duplicate model ids, cloze models, unknown `modelId`, wrong field count, duplicate GUIDs) throws before any byte is written to `output`.

Not supported: cloze models (`type: 1`), filtering cards by `req`, multiple decks per package.

## API Reference

### `createAnkiPackage(options)`

Creates an Anki package and streams it to the output.

**Options:**
- `models: AnkiModel[]` - Note models used by the deck (at least one; ids must be unique)
- `deck: AnkiDeck` - Deck configuration
- `notes: AnkiNote[]` - Array of notes to add; each note names its model via `modelId`
- `mediaResolver: MediaResolver` - Function to resolve media files
- `output: NodeJS.WritableStream` - Output stream (file, HTTP response, etc.)

**Returns:** `Promise<void>`

**Throws** (before anything is written to `output`) if `models` is empty, model ids are duplicated, a note's `modelId` is not in `models`, a note's field count differs from its model's, or two notes end up with the same GUID. Errors name the note index, e.g. `Note 0: unknown modelId 999`.

### `generateDeckId()`

Generates a random deck ID (between 2^30 and 2^31). Call it once and hard-code the result; a new id on every run is not stable.

**Returns:** `number`

### `generateModelId()`

Generates a random model ID. Call it once, store the number and hard-code it: note GUIDs (and Anki's notetype matching) depend on the model id, so a new id per run makes Anki duplicate the deck on re-import.

**Returns:** `number`

### `generateGuid(modelId: number, fields: string[])`

Generates a GUID for a note from its model id and fields. Used automatically when a note has no explicit `guid`.

**Returns:** `string`

### `generateLegacyGuid(...fields: unknown[])`

The 1.x GUID formula (fields only, model not taken into account). Pass its result as `guid` to keep updating decks imported from 1.x. See [Migrating from 1.x](#migrating-from-1x).

**Returns:** `string`

### `extractMediaFilenames(html: string)`

Extracts media filenames from HTML content.

**Returns:** `string[]`

## Types

### `AnkiModel`

```typescript
interface AnkiModel {
  id: number;
  name: string;
  flds: AnkiField[];
  tmpls: AnkiTemplate[];
  css: string;
  type?: number;  // 0 = standard (cloze, 1, is not supported)
  sortf?: number;  // Sort field index
}
```

### `AnkiField`

```typescript
interface AnkiField {
  name: string;
  ord: number;
  font?: string;
  size?: number;
  sticky?: boolean;
  rtl?: boolean;
}
```

### `AnkiTemplate`

```typescript
interface AnkiTemplate {
  name: string;
  ord: number;
  qfmt: string;  // Question format (HTML)
  afmt: string;  // Answer format (HTML)
}
```

### `AnkiDeck`

```typescript
interface AnkiDeck {
  id: number;
  name: string;
  desc?: string;
}
```

### `AnkiNote`

```typescript
interface AnkiNote {
  modelId: number;  // Must match the id of one of `models`
  fields: string[];  // Must match the field count of that model
  tags?: string[];
  guid?: string;  // Used as-is when set; otherwise generateGuid(modelId, fields)
}
```

### `MediaResolver`

```typescript
type MediaResolver = (filename: string) => Promise<NodeJS.ReadableStream>;
```

## File Format

The `.apkg` file is a ZIP archive containing:

1. **collection.anki2** - SQLite database with:
   - `col` table: Collection metadata
   - `notes` table: Note data
   - `cards` table: Card data
   - `revlog` table: Review history
   - `graves` table: Deleted items

2. **media** - JSON mapping of media indices to filenames
   ```json
   {
     "0": "audio1.mp3",
     "1": "image1.jpg"
   }
   ```

3. **0, 1, 2, ...** - Media files with numeric names

## Architecture

- **database.ts**: SQLite database creation using sql.js (in-memory)
- **zip-writer.ts**: Streaming ZIP creation using fflate
- **utils.ts**: ID generation, GUID creation, media extraction
- **types.ts**: TypeScript type definitions
- **index.ts**: Main package writer class

## Performance

- Memory usage scales with concurrent media file processing
- Database built entirely in memory (no disk I/O)
- ZIP streaming prevents buffering entire package
- Suitable for serverless environments (AWS Lambda, etc.)

## Comparison with genanki

| Feature | genanki (Python) | @nofate/anki-writer |
|---------|------------------|------------------|
| Language | Python | TypeScript |
| Disk Usage | Temporary files | Zero |
| Streaming | No | Yes |
| Memory | High | Low |
| Dependencies | Many | Few |
| Node.js Native | No | Yes |

## Requirements

- Node.js 22 or higher
- TypeScript 5.6+ (for development)

## License

MIT

## Contributing

Contributions are welcome! Please open an issue or PR.

## Credits

Based on the Anki file format and inspired by the [genanki](https://github.com/kerrickstaley/genanki) Python package.
