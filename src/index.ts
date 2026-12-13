/**
 * Main Anki .apkg package writer
 * Streaming implementation that avoids disk I/O
 */

import { AnkiDatabase } from './database.js';
import { ApkgZipWriter, buildMediaManifest } from './zip-writer.js';
import { extractMediaFilenames } from './utils.js';
import { validatePackageInput } from './validation.js';
import type { AnkiModel, AnkiDeck, AnkiNote, MediaResolver } from './types.js';

/**
 * Options for creating Anki package
 */
export interface CreatePackageOptions {
  models: AnkiModel[];
  deck: AnkiDeck;
  notes: AnkiNote[];
  mediaResolver: MediaResolver;
  output: NodeJS.WritableStream;
}

/**
 * Anki package writer with streaming API
 */
export class AnkiPackageWriter {
  private db: AnkiDatabase;
  private zipWriter: ApkgZipWriter;
  private models: AnkiModel[];
  private deck: AnkiDeck;
  private notes: AnkiNote[];
  private mediaResolver: MediaResolver;
  private mediaFiles: Set<string> = new Set<string>();

  constructor(options: CreatePackageOptions) {
    this.models = options.models;
    this.deck = options.deck;
    this.notes = options.notes;
    this.mediaResolver = options.mediaResolver;

    this.db = new AnkiDatabase();
    this.zipWriter = new ApkgZipWriter(options.output);
  }

  /**
   * Create the package (main entry point)
   */
  async create(): Promise<void> {
    // Validate before opening the database or writing anything to output
    validatePackageInput(this.models, this.notes);

    try {
      // Step 1: Initialize database
      await this.db.init();

      // Step 2: Add models and deck
      for (const model of this.models) {
        this.db.addModel(model);
      }
      this.db.addDeck(this.deck);

      // Step 3: Add notes and collect media filenames
      this.collectMediaFilenames();

      // Step 4: Add notes to database
      for (const note of this.notes) {
        this.db.addNote(note, this.deck.id);
      }

      // Step 5: Export database
      const dbData = this.db.export();

      // Steps 6-8: Write media files, database, and manifest in parallel
      await Promise.all([
        this.writeMediaFiles(),
        this.zipWriter.addDatabase(dbData),
        this.writeMediaManifest()
      ]);

      // Step 9: Finalize ZIP
      await this.zipWriter.finalize();

      // Step 10: Clean up
      this.db.close();
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  /**
   * Collect all media filenames from notes
   */
  private collectMediaFilenames(): void {
    for (const note of this.notes) {
      for (const field of note.fields) {
        const filenames = extractMediaFilenames(field);
        for (const filename of filenames) {
          this.mediaFiles.add(filename);
        }
      }
    }
  }

  /**
   * Write media files to ZIP in batches to avoid OOM with large decks
   */
  private async writeMediaFiles(): Promise<void> {
    const filenames = Array.from(this.mediaFiles);

    if (filenames.length === 0) {
      return;
    }

    const BATCH_SIZE = 10;
    for (let i = 0; i < filenames.length; i += BATCH_SIZE) {
      const batch = filenames.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (filename, j) => {
          const index = i + j;
          const stream = await this.mediaResolver(filename);
          await this.zipWriter.addMediaFile(index, stream);
          console.log(`Added media file to ZIP: ${filename} (index: ${index})`);
        })
      );
    }
  }

  /**
   * Write media manifest to ZIP
   */
  private async writeMediaManifest(): Promise<void> {
    const filenames = Array.from(this.mediaFiles);
    const manifest = buildMediaManifest(filenames);
    await this.zipWriter.addMediaManifest(manifest);
  }
}

/**
 * Convenience function to create an Anki package
 */
export async function createAnkiPackage(options: CreatePackageOptions): Promise<void> {
  const writer = new AnkiPackageWriter(options);
  await writer.create();
}

// Re-export types and utilities
export type {
  AnkiModel,
  AnkiDeck,
  AnkiNote,
  AnkiField,
  AnkiTemplate,
  MediaResolver,
  CollectionConfig,
  DeckConfig
} from './types.js';

export {
  generateDeckId,
  generateModelId,
  generateGuid,
  generateLegacyGuid,
  extractMediaFilenames
} from './utils.js';
