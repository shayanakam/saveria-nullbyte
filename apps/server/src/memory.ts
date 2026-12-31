/**
 * Saveria Nullbyte - SQLite Persistent Memory Engine
 *
 * Backed by Node 24 native node:sqlite DatabaseSync.
 * Stores preferences, jokes, facts, session summaries, and lore canon.
 */

import sqlite from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import type { MemoryEntry } from '../../../packages/shared/src/types.ts';

export class MemoryEngine {
  private db: sqlite.DatabaseSync;

  constructor(dbPath?: string) {
    const targetPath = dbPath || path.resolve('data/memory.db');
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    this.db = new sqlite.DatabaseSync(targetPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        content TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        pinned INTEGER DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_memories_cat ON memories(category);
      CREATE INDEX IF NOT EXISTS idx_memories_ts ON memories(timestamp);

      CREATE TABLE IF NOT EXISTS session_summaries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
  }

  public save(note: string, category: MemoryEntry['category'] = 'fact', pinned = false): MemoryEntry {
    const entry: MemoryEntry = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      category,
      content: note.trim(),
      timestamp: Date.now(),
      pinned
    };

    const stmt = this.db.prepare(`
      INSERT INTO memories (id, category, content, timestamp, pinned)
      VALUES (?, ?, ?, ?, ?)
    `);
    stmt.run(entry.id, entry.category, entry.content, entry.timestamp, entry.pinned ? 1 : 0);
    return entry;
  }

  public recall(query: string, limit = 5): MemoryEntry[] {
    const pattern = `%${query.toLowerCase().trim()}%`;
    const stmt = this.db.prepare(`
      SELECT id, category, content, timestamp, pinned
      FROM memories
      WHERE LOWER(content) LIKE ?
      ORDER BY pinned DESC, timestamp DESC
      LIMIT ?
    `);
    const rows = stmt.all(pattern, limit) as unknown as Array<{
      id: string;
      category: MemoryEntry['category'];
      content: string;
      timestamp: number;
      pinned: number;
    }>;

    return rows.map(r => ({
      ...r,
      pinned: Boolean(r.pinned)
    }));
  }

  public listAll(): MemoryEntry[] {
    const stmt = this.db.prepare(`
      SELECT id, category, content, timestamp, pinned
      FROM memories
      ORDER BY pinned DESC, timestamp DESC
    `);
    const rows = stmt.all() as unknown as Array<{
      id: string;
      category: MemoryEntry['category'];
      content: string;
      timestamp: number;
      pinned: number;
    }>;
    return rows.map(r => ({ ...r, pinned: Boolean(r.pinned) }));
  }

  public deleteRecent(): boolean {
    const stmt = this.db.prepare(`
      DELETE FROM memories
      WHERE id = (SELECT id FROM memories ORDER BY timestamp DESC LIMIT 1)
    `);
    const result = stmt.run();
    return Number(result.changes) > 0;
  }

  public clearAll(): void {
    this.db.exec('DELETE FROM memories');
    this.db.exec('DELETE FROM session_summaries');
  }

  public saveSessionSummary(sessionId: string, summary: string): void {
    const stmt = this.db.prepare(`
      INSERT INTO session_summaries (session_id, summary, created_at)
      VALUES (?, ?, ?)
    `);
    stmt.run(sessionId, summary, Date.now());
  }

  public getRecentSummaries(limit = 3): string[] {
    const stmt = this.db.prepare(`
      SELECT summary FROM session_summaries
      ORDER BY created_at DESC LIMIT ?
    `);
    const rows = stmt.all(limit) as unknown as Array<{ summary: string }>;
    return rows.map(r => r.summary);
  }

  public close(): void {
    this.db.close();
  }
}
