# Quick Start Guide

## Installation

```bash
npm install @nofate/anki-writer
```

## 5-Minute Tutorial

### Step 1: Import the package

```typescript
import { createAnkiPackage } from '@nofate/anki-writer';
import { createWriteStream, createReadStream } from 'node:fs';
import path from 'node:path';
```

### Step 2: Define your card model

```typescript
const model = {
  // Fixed id: generate once with generateModelId(), then hard-code (note GUIDs depend on it)
  id: 1700000001,
  name: 'Basic (with audio)',
  flds: [
    { name: 'Front', ord: 0 },
    { name: 'Back', ord: 1 },
    { name: 'Audio', ord: 2 }
  ],
  tmpls: [
    {
      name: 'Card 1',
      ord: 0,
      qfmt: '<div>{{Front}}</div>{{Audio}}',
      afmt: '{{FrontSide}}<hr id=answer><div>{{Back}}</div>'
    }
  ],
  css: `
    .card {
      font-family: arial;
      font-size: 20px;
      text-align: center;
      color: black;
      background-color: white;
    }
  `
};
```

### Step 3: Create a deck

```typescript
const deck = {
  // Fixed id: generate once with generateDeckId(), then hard-code
  id: 1700000100,
  name: 'My First Deck'
};
```

### Step 4: Add notes

```typescript
const notes = [
  {
    modelId: model.id,
    fields: ['Hello', 'Привет', '[sound:hello.mp3]'],
    tags: ['greetings']
  },
  {
    modelId: model.id,
    fields: ['Goodbye', 'До свидания', '[sound:goodbye.mp3]'],
    tags: ['greetings']
  }
];
```

### Step 5: Create media resolver

```typescript
// Option 1: From filesystem
const mediaResolver = async (filename) => {
  return createReadStream(path.join('media', filename));
};

// Option 2: From S3 (if using AWS SDK)
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
const s3 = new S3Client({ region: 'us-east-1' });

const mediaResolver = async (filename) => {
  const response = await s3.send(new GetObjectCommand({
    Bucket: 'my-bucket',
    Key: `audio/${filename}`
  }));
  return response.Body;
};
```

### Step 6: Generate the package

```typescript
const output = createWriteStream('my-deck.apkg');

await createAnkiPackage({
  models: [model],
  deck,
  notes,
  mediaResolver,
  output
});

console.log('Done! Import my-deck.apkg into Anki');
```

## Complete Example

```typescript
import { createAnkiPackage } from '@nofate/anki-writer';
import { createWriteStream, createReadStream } from 'node:fs';
import path from 'node:path';

async function createMyDeck() {
  // Model
  const model = {
    // Fixed id: generate once with generateModelId(), then hard-code (note GUIDs depend on it)
    id: 1700000002,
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
        afmt: '{{FrontSide}}<hr id=answer>{{Back}}'
      }
    ],
    css: '.card { font-family: arial; font-size: 20px; text-align: center; }'
  };

  // Deck
  const deck = {
    // Fixed id: generate once with generateDeckId(), then hard-code
    id: 1700000100,
    name: 'My Vocabulary'
  };

  // Notes
  const notes = [
    { modelId: model.id, fields: ['apple', 'яблоко'] },
    { modelId: model.id, fields: ['book', 'книга'] },
    { modelId: model.id, fields: ['cat', 'кошка'] }
  ];

  // Media resolver (no media in this example)
  const mediaResolver = async (filename) => {
    return createReadStream(path.join('media', filename));
  };

  // Output
  const output = createWriteStream('vocabulary.apkg');

  // Create
  await createAnkiPackage({
    models: [model],
    deck,
    notes,
    mediaResolver,
    output
  });

  console.log('✓ Created vocabulary.apkg');
}

createMyDeck().catch(console.error);
```

## Common Use Cases

### Two-Way Cards (Front→Back and Back→Front)

```typescript
const model = {
  // Fixed id: generate once with generateModelId(), then hard-code (note GUIDs depend on it)
  id: 1700000003,
  name: 'Basic (and reversed)',
  flds: [
    { name: 'Front', ord: 0 },
    { name: 'Back', ord: 1 }
  ],
  tmpls: [
    {
      name: 'Front → Back',
      ord: 0,
      qfmt: '{{Front}}',
      afmt: '{{FrontSide}}<hr id=answer>{{Back}}'
    },
    {
      name: 'Back → Front',
      ord: 1,
      qfmt: '{{Back}}',
      afmt: '{{FrontSide}}<hr id=answer>{{Front}}'
    }
  ],
  css: '.card { font-family: arial; font-size: 20px; text-align: center; }'
};
```

### Cards with Images

```typescript
const notes = [
  {
    modelId: model.id,
    fields: [
      'Apple',
      '<img src="apple.jpg">'
    ]
  }
];

const mediaResolver = async (filename) => {
  // Return stream for apple.jpg
  return createReadStream(path.join('images', filename));
};
```

### Cards with Audio

```typescript
const notes = [
  {
    modelId: model.id,
    fields: [
      'Bonjour',
      'Hello',
      '[sound:bonjour.mp3]'
    ]
  }
];
```

### Stream to HTTP Response (Express)

```typescript
import express from 'express';

const app = express();

app.get('/export', async (req, res) => {
  res.setHeader('Content-Type', 'application/apkg');
  res.setHeader('Content-Disposition', 'attachment; filename="deck.apkg"');

  await createAnkiPackage({
    models: [model],
    deck,
    notes,
    mediaResolver,
    output: res
  });
});
```

### Stream to AWS Lambda Response

```typescript
import { PassThrough } from 'node:stream';
import { Upload } from '@aws-sdk/lib-storage';
import { S3Client } from '@aws-sdk/client-s3';

export const handler = async (event) => {
  const passThrough = new PassThrough();
  const s3 = new S3Client({ region: 'us-east-1' });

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

  return { statusCode: 200, body: 'Deck created' };
};
```

## Troubleshooting

### Error: "Database not initialized"
Make sure you're using `await` when calling `createAnkiPackage()`.

### Error: "Note i: unknown modelId X"
The error names the note index. Check that that note's `modelId` matches the `id` of one of the models in `models`.

### Media files not working
- Verify media resolver returns a valid Readable stream
- Check that filenames in notes match exactly
- Use `extractMediaFilenames()` to debug

### Cards not showing in Anki
- Verify model has at least one template
- Check that note fields match the field count of the note's model
- Ensure deck ID is valid (use `generateDeckId()`)

## Several Note Models in One Deck

Pass every model in `models` and name each note's model with `modelId`; notes can be interleaved freely:

```typescript
await createAnkiPackage({
  models: [basicModel, vocabularyModel],
  deck,
  notes: [
    { modelId: basicModel.id, fields: ['2 + 2', '4'] },
    { modelId: vocabularyModel.id, fields: ['cat', 'кот', 'The cat sleeps.'] }
  ],
  mediaResolver,
  output
});
```

Run `npm run example` for a complete example (`example.ts`). Upgrading from 1.x? See "Migrating from 1.x" in the README.

## Next Steps

- Read [README.md](./README.md) for full API documentation
- Check [example.ts](./example.ts) for more examples
- See [IMPLEMENTATION.md](./IMPLEMENTATION.md) for internals

## Need Help?

Open an issue on GitHub with:
- Code snippet
- Error message
- Node.js version
- Expected vs actual behavior
