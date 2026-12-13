import { Writable } from 'node:stream';
import { unzipSync } from 'fflate';
import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';

import { createAnkiPackage, generateGuid, generateLegacyGuid } from '../src/index.js';
import type { AnkiDeck, AnkiModel, AnkiNote, CreatePackageOptions } from '../src/index.js';

const A: AnkiModel = {
  id: 1,
  name: 'A',
  flds: [
    { name: 'F1', ord: 0 },
    { name: 'F2', ord: 1 }
  ],
  tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{F1}}', afmt: '{{F2}}' }],
  css: ''
};

const B: AnkiModel = {
  id: 2,
  name: 'B',
  flds: [
    { name: 'F1', ord: 0 },
    { name: 'F2', ord: 1 },
    { name: 'F3', ord: 2 }
  ],
  tmpls: [
    { name: 'Card 1', ord: 0, qfmt: '{{F1}}', afmt: '{{F2}}' },
    { name: 'Card 2', ord: 1, qfmt: '{{F2}}', afmt: '{{F1}}' }
  ],
  css: ''
};

const C: AnkiModel = { ...A, id: 3, name: 'C' };
const D: AnkiModel = { ...A, id: 4, name: 'D' };

const deck: AnkiDeck = { id: 100, name: 'Test deck' };

const mediaResolver: CreatePackageOptions['mediaResolver'] = () =>
  Promise.reject(new Error('mediaResolver must not be called'));

async function build(
  models: AnkiModel[],
  notes: AnkiNote[]
): Promise<{ chunks: Buffer[] }> {
  const chunks: Buffer[] = [];
  const output = new Writable({
    write(chunk: Buffer, _enc, cb) {
      chunks.push(chunk);
      cb();
    }
  });
  await createAnkiPackage({ models, deck, notes, mediaResolver, output });
  return { chunks };
}

async function readBack(chunks: Buffer[]) {
  const files = unzipSync(new Uint8Array(Buffer.concat(chunks)));
  const SQL = await initSqlJs();
  return new SQL.Database(files['collection.anki2']);
}

function colJson(db: Awaited<ReturnType<typeof readBack>>, column: 'models' | 'decks'): object {
  return JSON.parse(rows(db, `SELECT ${column} FROM col`)[0][0] as string) as object;
}

function rows(db: Awaited<ReturnType<typeof readBack>>, sql: string): unknown[][] {
  return db.exec(sql)[0]?.values ?? [];
}

describe('createAnkiPackage', () => {
  it('writes several models and interleaved notes into one deck', async () => {
    const { chunks } = await build(
      [A, B, C],
      [
        { modelId: 1, fields: ['cat', 'кот'] },
        { modelId: 2, fields: ['dog', 'собака', 'noun'] },
        { modelId: 1, fields: ['sun', 'солнце'] }
      ]
    );
    const db = await readBack(chunks);

    const models = colJson(db, 'models');
    expect(Object.keys(models)).toEqual(['1', '2', '3']);
    expect(rows(db, 'SELECT mid FROM notes ORDER BY id').map((r) => r[0])).toEqual([1, 2, 1]);
    expect(
      rows(
        db,
        'SELECT n.mid, c.ord FROM cards c JOIN notes n ON n.id = c.nid ORDER BY c.id'
      )
    ).toEqual([
      [1, 0],
      [2, 0],
      [2, 1],
      [1, 0]
    ]);
    expect(rows(db, 'SELECT DISTINCT did FROM cards')).toEqual([[deck.id]]);
  });

  it('gives different GUIDs to equal fields in different models', async () => {
    const { chunks } = await build(
      [A, D],
      [
        { modelId: 1, fields: ['cat', 'кот'] },
        { modelId: 4, fields: ['cat', 'кот'] }
      ]
    );
    const db = await readBack(chunks);
    const guids = rows(db, 'SELECT guid FROM notes ORDER BY id').map((r) => r[0]);
    expect(new Set(guids).size).toBe(2);
    expect(guids).toEqual([generateGuid(1, ['cat', 'кот']), generateGuid(4, ['cat', 'кот'])]);
  });

  it('stores an explicit legacy guid as-is', async () => {
    const guid = generateLegacyGuid('cat', 'кот');
    const { chunks } = await build([A], [{ modelId: 1, fields: ['cat', 'кот'], guid }]);
    const db = await readBack(chunks);
    expect(rows(db, 'SELECT guid FROM notes')).toEqual([[guid]]);
  });

  it('produces a valid package with no notes', async () => {
    const { chunks } = await build([A], []);
    const db = await readBack(chunks);

    const models = colJson(db, 'models');
    const decks = colJson(db, 'decks');
    expect(Object.keys(models)).toEqual(['1']);
    expect(Object.keys(decks)).toContain(String(deck.id));
    expect(rows(db, 'SELECT COUNT(*) FROM notes')).toEqual([[0]]);
    expect(rows(db, 'SELECT COUNT(*) FROM cards')).toEqual([[0]]);
  });

  it('rejects invalid input without writing to output', async () => {
    const chunks: Buffer[] = [];
    const output = new Writable({
      write(chunk: Buffer, _enc, cb) {
        chunks.push(chunk);
        cb();
      }
    });
    await expect(
      createAnkiPackage({
        models: [A],
        deck,
        notes: [{ modelId: 999, fields: ['x', 'y'] }],
        mediaResolver,
        output
      })
    ).rejects.toThrow('Note 0: unknown modelId 999');
    expect(chunks.length).toBe(0);
  });
});
