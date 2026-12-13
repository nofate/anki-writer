import { describe, expect, it } from 'vitest';

import type { AnkiModel, AnkiNote } from '../src/types.js';
import { generateGuid } from '../src/utils.js';
import { validatePackageInput } from '../src/validation.js';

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
  tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{F1}}', afmt: '{{F2}}' }],
  css: ''
};

describe('validatePackageInput', () => {
  it('accepts interleaved notes of several models', () => {
    expect(() =>
      validatePackageInput(
        [A, B],
        [
          { modelId: 1, fields: ['x', 'y'] },
          { modelId: 2, fields: ['x', 'y', 'z'] },
          { modelId: 1, fields: ['p', 'q'] }
        ]
      )
    ).not.toThrow();
  });

  it('rejects empty or missing models (1.x call shape)', () => {
    expect(() => validatePackageInput([], [])).toThrow('models must not be empty');
    expect(() => validatePackageInput(undefined as unknown as AnkiModel[], [])).toThrow(
      'models must not be empty'
    );
  });

  it('rejects duplicate model ids', () => {
    expect(() => validatePackageInput([A, { ...B, id: 1 }], [])).toThrow('Duplicate model id 1');
  });

  it('rejects unknown or missing modelId', () => {
    expect(() => validatePackageInput([A], [{ modelId: 999, fields: ['x', 'y'] }])).toThrow(
      'Note 0: unknown modelId 999'
    );
    expect(() =>
      validatePackageInput([A], [{ fields: ['x', 'y'] } as unknown as AnkiNote])
    ).toThrow('Note 0: unknown modelId undefined');
  });

  it('rejects field count mismatch against the note’s own model', () => {
    expect(() => validatePackageInput([A, B], [{ modelId: 2, fields: ['x', 'y'] }])).toThrow(
      'Note 0: has 2 fields, model 2 expects 3'
    );
  });

  it('allows same fields in different models, rejects same fields in one model', () => {
    expect(() =>
      validatePackageInput(
        [A, { ...B, id: 2, flds: A.flds }],
        [
          { modelId: 1, fields: ['cat', 'кот'] },
          { modelId: 2, fields: ['cat', 'кот'] }
        ]
      )
    ).not.toThrow();
    expect(() =>
      validatePackageInput(
        [A],
        [
          { modelId: 1, fields: ['cat', 'кот'] },
          { modelId: 1, fields: ['cat', 'кот'] }
        ]
      )
    ).toThrow(/^Note 1: duplicate guid .* \(same as note 0\)$/);
  });

  it('rejects an explicit guid colliding with a generated one', () => {
    const generated = generateGuid(1, ['x', 'y']);
    expect(() =>
      validatePackageInput(
        [A],
        [
          { modelId: 1, fields: ['x', 'y'] },
          { modelId: 1, fields: ['p', 'q'], guid: generated }
        ]
      )
    ).toThrow(`Note 1: duplicate guid ${generated} (same as note 0)`);
  });

  it('rejects non-array notes', () => {
    expect(() => validatePackageInput([A], 'x' as unknown as AnkiNote[])).toThrow(
      'notes must be an array'
    );
  });

  it('rejects note fields that are not an array', () => {
    expect(() =>
      validatePackageInput([A], [{ modelId: 1, fields: 'ab' } as unknown as AnkiNote])
    ).toThrow('Note 0: fields must be an array');
  });

  it('rejects cloze models', () => {
    expect(() => validatePackageInput([{ ...A, type: 1 }], [])).toThrow(
      'Model 1: cloze models (type 1) are not supported'
    );
  });
});
