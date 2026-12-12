import type { AnkiModel, AnkiNote } from './types.js';
import { resolveNoteGuid } from './utils.js';

/**
 * Validate package input before anything is written. Throws on the first problem.
 */
export function validatePackageInput(models: AnkiModel[], notes: AnkiNote[]): void {
  if (!Array.isArray(models) || models.length === 0) {
    throw new Error('models must not be empty');
  }

  const modelsById = new Map<number, AnkiModel>();
  for (const model of models) {
    if (modelsById.has(model.id)) {
      throw new Error(`Duplicate model id ${model.id}`);
    }
    modelsById.set(model.id, model);
  }

  const guidToIndex = new Map<string, number>();
  notes.forEach((note, i) => {
    const model = modelsById.get(note.modelId);
    if (!model) {
      throw new Error(`Note ${i}: unknown modelId ${note.modelId}`);
    }
    if (note.fields.length !== model.flds.length) {
      throw new Error(
        `Note ${i}: has ${note.fields.length} fields, model ${model.id} expects ${model.flds.length}`
      );
    }
    const guid = resolveNoteGuid(note);
    const first = guidToIndex.get(guid);
    if (first !== undefined) {
      throw new Error(`Note ${i}: duplicate guid ${guid} (same as note ${first})`);
    }
    guidToIndex.set(guid, i);
  });
}
