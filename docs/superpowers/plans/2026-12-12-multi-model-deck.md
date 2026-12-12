# Multi-Model Deck Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One `.apkg` holds one deck, N models, and notes of any of those models interleaved; released as 2.0.0.

**Architecture:** `AnkiDatabase` already stores many models; the change is at the edges. Each note names its model via `modelId`, GUIDs hash the model id together with fields, and a pure validation function rejects bad input before anything touches `output`. The public option `model` becomes `models`.

**Tech Stack:** TypeScript (NodeNext ESM, strict), sql.js, fflate, vitest.

**Spec:** `docs/superpowers/specs/2026-12-12-multi-model-deck-design.md`

## Global Constraints

- Node.js >= 22; imports use `.js` extensions; strict TS with `noUnusedLocals`/`noUnusedParameters`.
- Release version `2.0.0`; the 1.x option `model` is removed, not aliased.
- Cloze (`type: 1`), `req`-based card filtering, multiple decks, per-template `did` are out of scope.
- Every validation error is thrown before `db.init()` and before the first byte reaches `output`.
- Setup once: `npm ci` (no `node_modules` in the worktree yet).
- Checks for every task: `npx vitest run`, `npx tsc -p tsconfig.vitest.json`, `npm run build`, `npm run lint`.
- No git identity is configured here: commit with the author of existing commits,
  `git -c user.name="$(git log -1 --format=%an)" -c user.email="$(git log -1 --format=%ae)" commit ...`,
  message ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. JS caller still passing the 1.x shape `{ model, notes }` → clear error `models must not be empty`, not a `TypeError`. (Task 2 test)
2. JS caller's note without `modelId` → `Note 0: unknown modelId undefined`. (Task 2 test)
3. Explicit `guid` equal to another note's generated GUID → duplicate-guid error, not a silent drop in Anki. (Task 2 test)
4. A model in `models` that no note uses → still written to `col.models`, no error. (Task 3 integration test)
5. `notes: []` → valid package with models and deck, zero notes/cards. (Task 3 test)

---

### Task 1: Notes name their model; model-aware GUIDs

**Files:**
- Modify: `src/types.ts` (`AnkiNote`)
- Modify: `src/utils.ts` (`generateGuid`, new `generateLegacyGuid`, new `resolveNoteGuid`)
- Modify: `src/database.ts` (`addNote`)
- Modify: `src/index.ts` (the one `addNote` call; export `generateLegacyGuid`)
- Test: `tests/utils.test.ts`

**Interfaces:**
- Produces:
  - `AnkiNote { modelId: number; fields: string[]; tags?: string[]; guid?: string }`
  - `generateLegacyGuid(...fields: unknown[]): string` — exactly today's `generateGuid` body.
  - `generateGuid(modelId: number, fields: string[]): string` — equals `generateLegacyGuid(modelId, ...fields)`.
  - `resolveNoteGuid(note: AnkiNote): string` — `note.guid ?? generateGuid(note.modelId, note.fields)`.
  - `AnkiDatabase.addNote(note: AnkiNote, deckId: number): number` — model looked up by `note.modelId`, GUID via `resolveNoteGuid`.

- [ ] **Step 1: Update tests in `tests/utils.test.ts`**

Rename the existing GUID test to target the legacy function, keeping its values, and add:

```ts
it('keeps the 1.x GUID formula as generateLegacyGuid', () => {
  expect(generateLegacyGuid('field1', 'field2')).toBe('BE.]Z,b=Wx');
  expect(generateLegacyGuid('hello')).toBe('hZ%+.BW-%^');
});

it('generateGuid mixes the model id into the hash', () => {
  expect(generateGuid(1, ['field1', 'field2'])).toBe(generateLegacyGuid(1, 'field1', 'field2'));
  expect(generateGuid(1, ['cat', 'кот'])).not.toBe(generateGuid(2, ['cat', 'кот']));
  expect(generateGuid(1, ['field1', 'field2'])).not.toBe(generateLegacyGuid('field1', 'field2'));
});

it('resolveNoteGuid prefers an explicit guid', () => {
  expect(resolveNoteGuid({ modelId: 1, fields: ['a'], guid: 'given' })).toBe('given');
  expect(resolveNoteGuid({ modelId: 1, fields: ['a'] })).toBe(generateGuid(1, ['a']));
});
```

- [ ] **Step 2: Run `npx vitest run tests/utils.test.ts`** — Expected: FAIL (`generateLegacyGuid` / `resolveNoteGuid` not exported).

- [ ] **Step 3: Implement the Interfaces above.** In `index.ts` change the call to `this.db.addNote(note, this.deck.id)` (still single-model for now) and add `generateLegacyGuid` to the utils re-export.

- [ ] **Step 4: Run all checks from Global Constraints** — Expected: all pass.

- [ ] **Step 5: Commit** `feat: model-aware note GUIDs, keep legacy formula`

---

### Task 2: Input validation

**Files:**
- Create: `src/validation.ts`
- Test: `tests/validation.test.ts`

**Interfaces:**
- Consumes: `AnkiNote`, `resolveNoteGuid` (Task 1); `AnkiModel`.
- Produces: `validatePackageInput(models: AnkiModel[], notes: AnkiNote[]): void` — throws `Error` on the first problem, checks in this order, with these exact messages:
  1. `models` not a non-empty array → `models must not be empty`
  2. repeated model id → `Duplicate model id ${id}`
  3. per note `i`, in order: unknown model → `Note ${i}: unknown modelId ${note.modelId}`
  4. field count → `Note ${i}: has ${note.fields.length} fields, model ${model.id} expects ${model.flds.length}`
  5. GUID (from `resolveNoteGuid`) seen at earlier note `j` → `Note ${i}: duplicate guid ${guid} (same as note ${j})`

- [ ] **Step 1: Write `tests/validation.test.ts`** with a two-field model `A` (id 1) and a three-field model `B` (id 2):

```ts
it('accepts interleaved notes of several models', () => {
  expect(() => validatePackageInput([A, B], [
    { modelId: 1, fields: ['x', 'y'] },
    { modelId: 2, fields: ['x', 'y', 'z'] },
    { modelId: 1, fields: ['p', 'q'] }
  ])).not.toThrow();
});
it('rejects empty or missing models (1.x call shape)', () => {
  expect(() => validatePackageInput([], [])).toThrow('models must not be empty');
  expect(() => validatePackageInput(undefined as unknown as AnkiModel[], [])).toThrow('models must not be empty');
});
it('rejects duplicate model ids', () => {
  expect(() => validatePackageInput([A, { ...B, id: 1 }], [])).toThrow('Duplicate model id 1');
});
it('rejects unknown or missing modelId', () => {
  expect(() => validatePackageInput([A], [{ modelId: 999, fields: ['x', 'y'] }])).toThrow('Note 0: unknown modelId 999');
  expect(() => validatePackageInput([A], [{ fields: ['x', 'y'] } as unknown as AnkiNote])).toThrow('Note 0: unknown modelId undefined');
});
it('rejects field count mismatch against the note’s own model', () => {
  expect(() => validatePackageInput([A, B], [{ modelId: 2, fields: ['x', 'y'] }]))
    .toThrow('Note 0: has 2 fields, model 2 expects 3');
});
it('allows same fields in different models, rejects same fields in one model', () => {
  expect(() => validatePackageInput([A, { ...B, id: 2, flds: A.flds }], [
    { modelId: 1, fields: ['cat', 'кот'] }, { modelId: 2, fields: ['cat', 'кот'] }
  ])).not.toThrow();
  expect(() => validatePackageInput([A], [
    { modelId: 1, fields: ['cat', 'кот'] }, { modelId: 1, fields: ['cat', 'кот'] }
  ])).toThrow(/^Note 1: duplicate guid .* \(same as note 0\)$/);
});
it('rejects an explicit guid colliding with a generated one', () => {
  const generated = generateGuid(1, ['x', 'y']);
  expect(() => validatePackageInput([A], [
    { modelId: 1, fields: ['x', 'y'] }, { modelId: 1, fields: ['p', 'q'], guid: generated }
  ])).toThrow(`Note 1: duplicate guid ${generated} (same as note 0)`);
});
```

- [ ] **Step 2: Run `npx vitest run tests/validation.test.ts`** — Expected: FAIL (module not found).

- [ ] **Step 3: Implement `validatePackageInput`** — one `Map<number, AnkiModel>` for models, one `Map<string, number>` guid → first note index.

- [ ] **Step 4: Run all checks** — Expected: all pass.

- [ ] **Step 5: Commit** `feat: validate multi-model package input`

---

### Task 3: `models` API, end-to-end test, docs, 2.0.0

**Files:**
- Modify: `src/index.ts` (`CreatePackageOptions`, `AnkiPackageWriter`)
- Modify: `src/types.ts` (delete `PackageWriterOptions`)
- Test: `tests/package.test.ts`
- Modify: `README.md`, `QUICKSTART.md`, `IMPLEMENTATION.md`, `CLAUDE.md`, `package.json`

**Interfaces:**
- Consumes: `validatePackageInput` (Task 2), `AnkiDatabase.addNote(note, deckId)` (Task 1).
- Produces: `CreatePackageOptions { models: AnkiModel[]; deck: AnkiDeck; notes: AnkiNote[]; mediaResolver: MediaResolver; output: NodeJS.WritableStream }`. `create()` calls `validatePackageInput` as its first statement, then `addModel` for every model in order, then `addNote(note, deck.id)` per note in input order. Re-export `generateLegacyGuid` stays; `PackageWriterOptions` is gone.

- [ ] **Step 1: Write `tests/package.test.ts`.**

Helper `build(options)`: runs `createAnkiPackage` into a `Writable` that collects chunks; returns `{ chunks }`. Helper `readBack(bytes)`: `unzipSync` (fflate) → `new SQL.Database(files['collection.anki2'])` via `initSqlJs()`. Fixtures: model `A` (id 1, 2 fields, 1 template), model `B` (id 2, 3 fields, 2 templates), model `C` (id 3, unused), `mediaResolver` that throws (no media in these notes).

```ts
it('writes several models and interleaved notes into one deck', async () => {
  // notes: A(['cat','кот']), B(['dog','собака','noun']), A(['sun','солнце'])
  // col.models keys → ['1','2','3']  (C kept although unused)
  // SELECT mid FROM notes ORDER BY id → [1, 2, 1]
  // SELECT n.mid, c.ord FROM cards c JOIN notes n ON n.id = c.nid ORDER BY c.id
  //   → [[1,0],[2,0],[2,1],[1,0]]
  // every card's did === deck.id
});
it('gives different GUIDs to equal fields in different models', async () => {
  // A and a 2-field model D (id 4) both with ['cat','кот'] → 2 distinct guids,
  // equal to generateGuid(1, ...) and generateGuid(4, ...)
});
it('stores an explicit legacy guid as-is', async () => {
  // guid: generateLegacyGuid('cat','кот') → SELECT guid FROM notes equals it
});
it('produces a valid package with no notes', async () => {
  // notes: [] → col.models has A, decks has deck.id, COUNT(*) notes = 0, cards = 0
});
it('rejects invalid input without writing to output', async () => {
  // notes: [{ modelId: 999, fields: ['x','y'] }]
  // await expect(...).rejects.toThrow('Note 0: unknown modelId 999'); chunks.length === 0
});
```

- [ ] **Step 2: Run `npx vitest run tests/package.test.ts`** — Expected: FAIL (`models` option unknown / type errors).

- [ ] **Step 3: Implement the Interfaces above** in `src/index.ts`; delete `PackageWriterOptions` from `src/types.ts`.

- [ ] **Step 4: Run all checks** — Expected: all pass.

- [ ] **Step 5: Docs and version.** `package.json` → `"version": "2.0.0"`. In README, QUICKSTART, IMPLEMENTATION, CLAUDE.md: every `createAnkiPackage({ model, ... })` becomes `{ models: [model], ... }`, every note example gets `modelId`, `generateGuid(...fields)` docs become `generateGuid(modelId, fields)` plus `generateLegacyGuid`. Add a README section "Migrating from 1.x" covering: `model` → `models`, required `note.modelId`, new GUID formula, `guid: generateLegacyGuid(...fields)` to keep updating decks imported from 1.x, and that duplicate GUIDs within a package now throw. Check: `grep -nE "\bmodel,|generateGuid\(\.\.\." README.md QUICKSTART.md IMPLEMENTATION.md CLAUDE.md` returns nothing stale.

- [ ] **Step 6: Create `example.ts` at the repo root** (referenced by `npm run example`, CLAUDE.md, QUICKSTART, IMPLEMENTATION, but missing from the repo). It builds one deck with two models — `Basic` (Front/Back, 1 template) and `Vocabulary` (Word/Translation/Example, 2 templates: forward and reverse) — interleaves a few notes of each, and streams to `example.apkg` (already gitignored) via `createWriteStream`; no media, `mediaResolver` throws if called. Add `"example.ts"` to `include` in `tsconfig.vitest.json` so ESLint's typed rules see it. Run: `npm run example` — Expected: exits 0, `example.apkg` exists; `npm run lint` passes.

- [ ] **Step 7: Commit** `feat!: multi-model packages via models + note.modelId (2.0.0)`

---

### Finish: Pull request

After the whole-branch review passes: push `nofate/ruffe` to `origin` and open a PR into `main` with `gh pr create`. Title: `feat!: export decks with multiple note models (2.0.0)`. Body (Russian is fine, match the user): what and why; the breaking changes list (`model` → `models`, required `note.modelId`, new GUID formula, duplicate GUIDs throw, `PackageWriterOptions` removed); migration snippet with `generateLegacyGuid`; what is out of scope (cloze, `req` filtering); how it was tested (test files + `npm run example`); links to the spec and this plan. End with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
