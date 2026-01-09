import initSqlJs from 'sql.js';
import { readFileSync, writeFileSync, existsSync } from 'fs';

async function migrate() {
  const entriesPath = '/tmp/entries.json';
  const newDbPath = process.env.HOME + '/.context-mcp/context.db';

  if (!existsSync(entriesPath)) {
    console.log('No entries.json found. Run: sqlite3 ~/.context-mcp/context.db.old -json "SELECT * FROM context_entries" > /tmp/entries.json');
    return;
  }

  // Read entries from JSON
  console.log('Reading entries from JSON...');
  const entries = JSON.parse(readFileSync(entriesPath, 'utf-8'));
  console.log(`Found ${entries.length} entries`);

  // Initialize sql.js
  const SQL = await initSqlJs();

  // Load or create new database
  let db;
  if (existsSync(newDbPath)) {
    const buffer = readFileSync(newDbPath);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  // Create table if not exists
  db.run(`
    CREATE TABLE IF NOT EXISTS context_entries (
      id TEXT PRIMARY KEY,
      level INTEGER NOT NULL,
      priority INTEGER NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      tags TEXT NOT NULL,
      category TEXT NOT NULL,
      related_ids TEXT NOT NULL,
      access_count INTEGER DEFAULT 0,
      last_accessed INTEGER,
      relevance_score REAL DEFAULT 0.5,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

  // Insert entries
  for (const entry of entries) {
    db.run(`
      INSERT OR REPLACE INTO context_entries
      (id, level, priority, title, summary, content, tags, category, related_ids, access_count, last_accessed, relevance_score, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      entry.id,
      entry.level,
      entry.priority,
      entry.title,
      entry.summary,
      entry.content,
      entry.tags,
      entry.category,
      entry.related_ids,
      entry.access_count,
      entry.last_accessed,
      entry.relevance_score,
      entry.created_at,
      entry.updated_at
    ]);
  }

  // Save new database
  const data = db.export();
  writeFileSync(newDbPath, Buffer.from(data));

  console.log('Migration complete!');

  // Verify
  const stmt = db.prepare('SELECT COUNT(*) as count FROM context_entries');
  stmt.step();
  const result = stmt.getAsObject();
  console.log(`Migrated ${result.count} entries`);
  stmt.free();

  db.close();
}

migrate().catch(console.error);
