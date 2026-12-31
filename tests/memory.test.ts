import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { MemoryEngine } from '../apps/server/src/memory.ts';

const testDbPath = path.resolve('data/test_memory.db');

test('MemoryEngine - CRUD and semantic recall', (t) => {
  // Clean test db if exists
  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }

  const memory = new MemoryEngine(testDbPath);

  t.after(() => {
    memory.close();
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  // Save notes
  memory.save('Dev prefers coffee over tea', 'preference', true);
  memory.save('Running joke about missing texture in Slot 0', 'joke', false);
  memory.save('Slot 0 was supposed to release on a floppy disk', 'lore', false);

  const all = memory.listAll();
  assert.strictEqual(all.length, 3);

  // Recall by keyword
  const coffeeRecalls = memory.recall('coffee');
  assert.strictEqual(coffeeRecalls.length, 1);
  assert.strictEqual(coffeeRecalls[0].pinned, true);

  const slotRecalls = memory.recall('slot');
  assert.strictEqual(slotRecalls.length, 2);

  // Session summary
  memory.saveSessionSummary('sess_01', 'Admin talked about code optimization');
  const summaries = memory.getRecentSummaries(1);
  assert.strictEqual(summaries.length, 1);
  assert.strictEqual(summaries[0], 'Admin talked about code optimization');

  // Delete recent
  const deleted = memory.deleteRecent();
  assert.strictEqual(deleted, true);
  assert.strictEqual(memory.listAll().length, 2);
});
