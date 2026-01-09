/**
 * SQLite-based persistent storage for context
 * Using sql.js (pure JavaScript SQLite)
 */

import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { ContextEntry, ContextLevel, Priority, ContextCategory, ContextQuery, ContextResult, ContextStats, CoreSnapshot } from '../core/types.js';
import { generateId } from '../utils/helpers.js';
import { ContextCache } from '../core/cache.js';

export interface BatchInsertResult {
  inserted: number;
  failed: number;
  ids: string[];
  errors: string[];
}

let SQL: Awaited<ReturnType<typeof initSqlJs>> | null = null;

async function getSql() {
  if (!SQL) {
    SQL = await initSqlJs();
  }
  return SQL;
}

export class ContextDatabase {
  private db: SqlJsDatabase | null = null;
  private dbPath: string;
  private cache: ContextCache;
  private cacheEnabled: boolean = true;
  private initialized: boolean = false;
  private initPromise: Promise<void> | null = null;

  constructor(dbPath: string, enableCache: boolean = true) {
    this.dbPath = dbPath;
    this.cache = new ContextCache();
    this.cacheEnabled = enableCache;
    this.initPromise = this.initialize();
  }

  async ensureInitialized(): Promise<void> {
    if (this.initPromise) {
      await this.initPromise;
    }
  }

  private async initialize(): Promise<void> {
    const SQL = await getSql();

    // Ensure directory exists
    const dir = dirname(this.dbPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }

    // Load existing database or create new one
    if (existsSync(this.dbPath)) {
      const buffer = readFileSync(this.dbPath);
      this.db = new SQL.Database(buffer);
    } else {
      this.db = new SQL.Database();
    }

    // Create tables
    this.db.run(`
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

    this.db.run(`CREATE INDEX IF NOT EXISTS idx_level ON context_entries(level)`);
    this.db.run(`CREATE INDEX IF NOT EXISTS idx_category ON context_entries(category)`);
    this.db.run(`CREATE INDEX IF NOT EXISTS idx_priority ON context_entries(priority)`);
    this.db.run(`CREATE INDEX IF NOT EXISTS idx_relevance ON context_entries(relevance_score DESC)`);

    // Core snapshot cache
    this.db.run(`
      CREATE TABLE IF NOT EXISTS core_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version INTEGER NOT NULL,
        generated_at INTEGER NOT NULL,
        token_count INTEGER NOT NULL,
        snapshot_data TEXT NOT NULL
      )
    `);

    // Access log for relevance scoring
    this.db.run(`
      CREATE TABLE IF NOT EXISTS access_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entry_id TEXT NOT NULL,
        accessed_at INTEGER NOT NULL,
        query_context TEXT
      )
    `);

    this.save();
    this.initialized = true;
  }

  private save(): void {
    if (this.db) {
      const data = this.db.export();
      const buffer = Buffer.from(data);
      writeFileSync(this.dbPath, buffer);
    }
  }

  setCacheEnabled(enabled: boolean): void {
    this.cacheEnabled = enabled;
    if (!enabled) {
      this.cache.invalidateAll();
    }
  }

  getCacheStats() {
    return this.cache.getStats();
  }

  // ============ CRUD Operations ============

  addEntry(entry: Omit<ContextEntry, 'id' | 'accessCount' | 'lastAccessed' | 'relevanceScore' | 'createdAt' | 'updatedAt'>): ContextEntry {
    if (!this.db) throw new Error('Database not initialized');

    const now = Date.now();
    const id = generateId();

    const fullEntry: ContextEntry = {
      ...entry,
      id,
      accessCount: 0,
      lastAccessed: now,
      relevanceScore: this.calculateInitialRelevance(entry.priority, entry.level),
      createdAt: now,
      updatedAt: now
    };

    this.db.run(`
      INSERT INTO context_entries (
        id, level, priority, title, summary, content, tags, category,
        related_ids, access_count, last_accessed, relevance_score, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      fullEntry.id,
      fullEntry.level,
      fullEntry.priority,
      fullEntry.title,
      fullEntry.summary,
      fullEntry.content,
      JSON.stringify(fullEntry.tags),
      fullEntry.category,
      JSON.stringify(fullEntry.relatedIds),
      fullEntry.accessCount,
      fullEntry.lastAccessed,
      fullEntry.relevanceScore,
      fullEntry.createdAt,
      fullEntry.updatedAt
    ]);

    this.save();
    this.invalidateCachesOnWrite();

    return fullEntry;
  }

  addEntries(entries: Array<Omit<ContextEntry, 'id' | 'accessCount' | 'lastAccessed' | 'relevanceScore' | 'createdAt' | 'updatedAt'>>): BatchInsertResult {
    if (!this.db) throw new Error('Database not initialized');

    const result: BatchInsertResult = {
      inserted: 0,
      failed: 0,
      ids: [],
      errors: []
    };

    if (entries.length === 0) {
      return result;
    }

    const now = Date.now();

    for (const entry of entries) {
      try {
        const id = generateId();
        const fullEntry: ContextEntry = {
          ...entry,
          id,
          accessCount: 0,
          lastAccessed: now,
          relevanceScore: this.calculateInitialRelevance(entry.priority, entry.level),
          createdAt: now,
          updatedAt: now
        };

        this.db.run(`
          INSERT INTO context_entries (
            id, level, priority, title, summary, content, tags, category,
            related_ids, access_count, last_accessed, relevance_score, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          fullEntry.id,
          fullEntry.level,
          fullEntry.priority,
          fullEntry.title,
          fullEntry.summary,
          fullEntry.content,
          JSON.stringify(fullEntry.tags),
          fullEntry.category,
          JSON.stringify(fullEntry.relatedIds),
          fullEntry.accessCount,
          fullEntry.lastAccessed,
          fullEntry.relevanceScore,
          fullEntry.createdAt,
          fullEntry.updatedAt
        ]);

        result.ids.push(id);
        result.inserted++;
      } catch (error) {
        result.failed++;
        result.errors.push(error instanceof Error ? error.message : String(error));
      }
    }

    this.save();
    this.invalidateCachesOnWrite();

    return result;
  }

  updateEntry(id: string, updates: Partial<Omit<ContextEntry, 'id' | 'createdAt'>>): ContextEntry | null {
    const existing = this.getEntry(id);
    if (!existing) return null;

    const updated: ContextEntry = {
      ...existing,
      ...updates,
      updatedAt: Date.now()
    };

    this.db!.run(`
      UPDATE context_entries SET
        level = ?, priority = ?, title = ?, summary = ?, content = ?,
        tags = ?, category = ?, related_ids = ?, relevance_score = ?,
        last_accessed = ?, updated_at = ?
      WHERE id = ?
    `, [
      updated.level,
      updated.priority,
      updated.title,
      updated.summary,
      updated.content,
      JSON.stringify(updated.tags),
      updated.category,
      JSON.stringify(updated.relatedIds),
      updated.relevanceScore,
      updated.lastAccessed,
      updated.updatedAt,
      id
    ]);

    this.save();
    this.invalidateCachesOnWrite();

    return updated;
  }

  updateEntries(updates: Array<{ id: string; updates: Partial<Omit<ContextEntry, 'id' | 'createdAt'>> }>): { updated: number; failed: number } {
    const result = { updated: 0, failed: 0 };

    for (const { id, updates: entryUpdates } of updates) {
      const existing = this.getEntry(id);
      if (!existing) {
        result.failed++;
        continue;
      }

      const updated: ContextEntry = {
        ...existing,
        ...entryUpdates,
        updatedAt: Date.now()
      };

      this.db!.run(`
        UPDATE context_entries SET
          level = ?, priority = ?, title = ?, summary = ?, content = ?,
          tags = ?, category = ?, related_ids = ?, relevance_score = ?,
          last_accessed = ?, updated_at = ?
        WHERE id = ?
      `, [
        updated.level,
        updated.priority,
        updated.title,
        updated.summary,
        updated.content,
        JSON.stringify(updated.tags),
        updated.category,
        JSON.stringify(updated.relatedIds),
        updated.relevanceScore,
        updated.lastAccessed,
        updated.updatedAt,
        id
      ]);

      result.updated++;
    }

    this.save();
    this.invalidateCachesOnWrite();

    return result;
  }

  getEntry(id: string): ContextEntry | null {
    if (!this.db) return null;

    const stmt = this.db.prepare('SELECT * FROM context_entries WHERE id = ?');
    stmt.bind([id]);

    if (stmt.step()) {
      const row = stmt.getAsObject();
      stmt.free();
      return this.rowToEntry(row);
    }

    stmt.free();
    return null;
  }

  getEntries(ids: string[]): ContextEntry[] {
    if (ids.length === 0 || !this.db) return [];

    const placeholders = ids.map(() => '?').join(',');
    const results: ContextEntry[] = [];

    const stmt = this.db.prepare(`SELECT * FROM context_entries WHERE id IN (${placeholders})`);
    stmt.bind(ids);

    while (stmt.step()) {
      results.push(this.rowToEntry(stmt.getAsObject()));
    }

    stmt.free();
    return results;
  }

  deleteEntry(id: string): boolean {
    if (!this.db) return false;

    this.db.run('DELETE FROM context_entries WHERE id = ?', [id]);
    const changes = this.db.getRowsModified();

    if (changes > 0) {
      this.save();
      this.invalidateCachesOnWrite();
    }

    return changes > 0;
  }

  deleteEntries(ids: string[]): { deleted: number } {
    if (ids.length === 0 || !this.db) return { deleted: 0 };

    const placeholders = ids.map(() => '?').join(',');
    this.db.run(`DELETE FROM context_entries WHERE id IN (${placeholders})`, ids);
    const changes = this.db.getRowsModified();

    if (changes > 0) {
      this.save();
      this.invalidateCachesOnWrite();
    }

    return { deleted: changes };
  }

  // ============ Smart Queries ============

  query(query: ContextQuery): ContextResult {
    if (!this.db) {
      return { entries: [], totalCount: 0, tokenEstimate: 0 };
    }

    const cacheKey = this.generateQueryCacheKey(query);

    if (this.cacheEnabled) {
      const cached = this.cache.getCachedQuery(cacheKey);
      if (cached) {
        return cached;
      }
    }

    let sql = 'SELECT * FROM context_entries WHERE 1=1';
    const params: any[] = [];

    if (query.levels?.length) {
      sql += ` AND level IN (${query.levels.map(() => '?').join(',')})`;
      params.push(...query.levels);
    }

    if (query.categories?.length) {
      sql += ` AND category IN (${query.categories.map(() => '?').join(',')})`;
      params.push(...query.categories);
    }

    if (query.minPriority !== undefined) {
      sql += ' AND priority <= ?';
      params.push(query.minPriority);
    }

    if (query.tags?.length) {
      for (const tag of query.tags) {
        sql += ' AND tags LIKE ?';
        params.push(`%"${tag}"%`);
      }
    }

    sql += ' ORDER BY relevance_score DESC, priority ASC';

    if (query.limit) {
      sql += ' LIMIT ?';
      params.push(query.limit);
    }
    if (query.offset) {
      sql += ' OFFSET ?';
      params.push(query.offset);
    }

    const entries: ContextEntry[] = [];
    const stmt = this.db.prepare(sql);
    stmt.bind(params);

    while (stmt.step()) {
      entries.push(this.rowToEntry(stmt.getAsObject()));
    }
    stmt.free();

    // Get total count
    const countParams = [...params];
    let paramsToRemove = 0;
    if (query.offset) paramsToRemove++;
    if (query.limit) paramsToRemove++;
    const countParamsClean = paramsToRemove > 0 ? countParams.slice(0, -paramsToRemove) : countParams;

    const countSql = sql
      .replace('SELECT *', 'SELECT COUNT(*) as count')
      .replace(/ORDER BY.*$/s, '')
      .replace(/LIMIT.*$/s, '')
      .replace(/OFFSET.*$/s, '');

    const countStmt = this.db.prepare(countSql);
    countStmt.bind(countParamsClean);

    let totalCount = entries.length;
    if (countStmt.step()) {
      const row = countStmt.getAsObject();
      totalCount = (row.count as number) || entries.length;
    }
    countStmt.free();

    const result: ContextResult = {
      entries,
      totalCount,
      tokenEstimate: this.estimateTokens(entries)
    };

    if (this.cacheEnabled) {
      this.cache.setCachedQuery(cacheKey, result);
    }

    return result;
  }

  search(searchText: string, limit = 20): ContextResult {
    if (!this.db) {
      return { entries: [], totalCount: 0, tokenEstimate: 0 };
    }

    if (this.cacheEnabled) {
      const cached = this.cache.getCachedSearch(searchText);
      if (cached) {
        return cached;
      }
    }

    // Simple LIKE search (FTS5 not available in sql.js by default)
    const pattern = `%${searchText}%`;
    const entries: ContextEntry[] = [];

    const stmt = this.db.prepare(`
      SELECT * FROM context_entries
      WHERE title LIKE ? OR content LIKE ? OR summary LIKE ? OR tags LIKE ?
      ORDER BY relevance_score DESC
      LIMIT ?
    `);
    stmt.bind([pattern, pattern, pattern, pattern, limit]);

    while (stmt.step()) {
      entries.push(this.rowToEntry(stmt.getAsObject()));
    }
    stmt.free();

    const result: ContextResult = {
      entries,
      totalCount: entries.length,
      tokenEstimate: this.estimateTokens(entries),
      relevanceExplanation: `Found ${entries.length} entries matching "${searchText}"`
    };

    if (this.cacheEnabled) {
      this.cache.setCachedSearch(searchText, result);
    }

    return result;
  }

  getRelated(entryId: string, limit = 10): ContextEntry[] {
    const entry = this.getEntry(entryId);
    if (!entry || !this.db) return [];

    const directRelated = entry.relatedIds
      .map(id => this.getEntry(id))
      .filter((e): e is ContextEntry => e !== null);

    const tagConditions = entry.tags.map(() => `tags LIKE ?`).join(' OR ');
    const tagParams = entry.tags.map(tag => `%"${tag}"%`);

    if (tagConditions) {
      const stmt = this.db.prepare(`
        SELECT * FROM context_entries
        WHERE id != ? AND (${tagConditions})
        ORDER BY relevance_score DESC
        LIMIT ?
      `);
      stmt.bind([entryId, ...tagParams, limit]);

      const tagRelated: ContextEntry[] = [];
      while (stmt.step()) {
        tagRelated.push(this.rowToEntry(stmt.getAsObject()));
      }
      stmt.free();

      const seen = new Set<string>();
      const result: ContextEntry[] = [];

      for (const e of [...directRelated, ...tagRelated]) {
        if (!seen.has(e.id)) {
          seen.add(e.id);
          result.push(e);
        }
        if (result.length >= limit) break;
      }

      return result;
    }

    return directRelated.slice(0, limit);
  }

  // ============ Core Snapshot ============

  getCoreContext(): CoreSnapshot {
    if (!this.db) {
      return {
        version: Date.now(),
        generatedAt: Date.now(),
        tokenCount: 0,
        architecture: '',
        patterns: '',
        dependencies: '',
        currentFocus: 'Database not initialized',
        keyDecisions: [],
        moduleGraph: []
      };
    }

    const stmt = this.db.prepare(`
      SELECT * FROM core_snapshots ORDER BY version DESC LIMIT 1
    `);

    if (stmt.step()) {
      const cached = stmt.getAsObject();
      stmt.free();

      if (Date.now() - (cached.generated_at as number) < 300000) {
        return JSON.parse(cached.snapshot_data as string);
      }
    } else {
      stmt.free();
    }

    return this.generateCoreSnapshot();
  }

  generateCoreSnapshot(): CoreSnapshot {
    const coreEntries = this.query({
      levels: [ContextLevel.CORE],
      minPriority: Priority.HIGH
    }).entries;

    const byCategory = new Map<ContextCategory, ContextEntry[]>();
    for (const entry of coreEntries) {
      const existing = byCategory.get(entry.category) || [];
      existing.push(entry);
      byCategory.set(entry.category, existing);
    }

    const snapshot: CoreSnapshot = {
      version: Date.now(),
      generatedAt: Date.now(),
      tokenCount: 0,
      architecture: this.compressEntries(byCategory.get('architecture') || []),
      patterns: this.compressEntries(byCategory.get('pattern') || []),
      dependencies: this.compressEntries(byCategory.get('dependency') || []),
      currentFocus: this.getCurrentFocus(),
      keyDecisions: this.extractKeyDecisions(byCategory.get('decision') || []),
      moduleGraph: this.buildModuleGraph()
    };

    snapshot.tokenCount = this.estimateTokensForSnapshot(snapshot);

    if (this.db) {
      this.db.run(`
        INSERT INTO core_snapshots (version, generated_at, token_count, snapshot_data)
        VALUES (?, ?, ?, ?)
      `, [snapshot.version, snapshot.generatedAt, snapshot.tokenCount, JSON.stringify(snapshot)]);
      this.save();
    }

    return snapshot;
  }

  // ============ Access Tracking ============

  recordAccess(entryId: string, queryContext?: string): void {
    if (!this.db) return;

    this.db.run(`
      UPDATE context_entries
      SET access_count = access_count + 1,
          last_accessed = ?,
          relevance_score = MIN(1.0, relevance_score + 0.01)
      WHERE id = ?
    `, [Date.now(), entryId]);

    this.db.run(`
      INSERT INTO access_log (entry_id, accessed_at, query_context)
      VALUES (?, ?, ?)
    `, [entryId, Date.now(), queryContext || null]);

    this.save();
  }

  decayRelevance(): void {
    if (!this.db) return;

    const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

    this.db.run(`
      UPDATE context_entries
      SET relevance_score = MAX(0.1, relevance_score * 0.95)
      WHERE last_accessed < ?
    `, [oneWeekAgo]);

    this.save();
  }

  // ============ Statistics ============

  getStats(): ContextStats {
    if (!this.db) {
      return {
        totalEntries: 0,
        entriesByLevel: {
          [ContextLevel.CORE]: 0,
          [ContextLevel.ACTIVE]: 0,
          [ContextLevel.ARCHIVE]: 0
        },
        entriesByCategory: {} as Record<ContextCategory, number>,
        totalTokens: 0,
        coreTokens: 0,
        compressionRatio: 0,
        mostAccessedTags: [],
        averageRelevanceScore: 0
      };
    }

    const entries: any[] = [];
    const stmt = this.db.prepare('SELECT * FROM context_entries');

    while (stmt.step()) {
      entries.push(stmt.getAsObject());
    }
    stmt.free();

    const entriesByLevel: Record<ContextLevel, number> = {
      [ContextLevel.CORE]: 0,
      [ContextLevel.ACTIVE]: 0,
      [ContextLevel.ARCHIVE]: 0
    };

    const entriesByCategory: Record<string, number> = {};
    let totalTokens = 0;
    let coreTokens = 0;
    let totalRelevance = 0;

    for (const row of entries) {
      entriesByLevel[row.level as ContextLevel]++;
      entriesByCategory[row.category] = (entriesByCategory[row.category] || 0) + 1;

      const tokens = this.estimateTokensForText(row.content as string);
      totalTokens += tokens;
      if (row.level === ContextLevel.CORE) {
        coreTokens += this.estimateTokensForText(row.summary as string);
      }
      totalRelevance += row.relevance_score as number;
    }

    const tagCounts = new Map<string, number>();
    for (const row of entries) {
      const tags = JSON.parse(row.tags as string) as string[];
      for (const tag of tags) {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + (row.access_count as number));
      }
    }

    const mostAccessedTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag, count]) => ({ tag, count }));

    return {
      totalEntries: entries.length,
      entriesByLevel,
      entriesByCategory: entriesByCategory as Record<ContextCategory, number>,
      totalTokens,
      coreTokens,
      compressionRatio: totalTokens > 0 ? coreTokens / totalTokens : 0,
      mostAccessedTags,
      averageRelevanceScore: entries.length > 0 ? totalRelevance / entries.length : 0
    };
  }

  // ============ Helpers ============

  private rowToEntry(row: any): ContextEntry {
    return {
      id: row.id,
      level: row.level,
      priority: row.priority,
      title: row.title,
      summary: row.summary,
      content: row.content,
      tags: JSON.parse(row.tags),
      category: row.category,
      relatedIds: JSON.parse(row.related_ids),
      accessCount: row.access_count,
      lastAccessed: row.last_accessed,
      relevanceScore: row.relevance_score,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  private calculateInitialRelevance(priority: Priority, level: ContextLevel): number {
    const priorityScore = (5 - priority) / 4;
    const levelScore = level === ContextLevel.CORE ? 1 : level === ContextLevel.ACTIVE ? 0.7 : 0.4;
    return (priorityScore + levelScore) / 2;
  }

  private estimateTokens(entries: ContextEntry[]): number {
    return entries.reduce((sum, e) =>
      sum + this.estimateTokensForText(e.summary) + this.estimateTokensForText(e.title), 0);
  }

  private estimateTokensForText(text: string): number {
    return Math.ceil(text.length / 3.5);
  }

  private estimateTokensForSnapshot(snapshot: CoreSnapshot): number {
    const text = JSON.stringify(snapshot);
    return this.estimateTokensForText(text);
  }

  private compressEntries(entries: ContextEntry[]): string {
    if (entries.length === 0) return '';
    return entries.map(e => `• ${e.title}: ${e.summary}`).join('\n');
  }

  private getCurrentFocus(): string {
    if (!this.db) return 'No recent activity';

    const stmt = this.db.prepare(`
      SELECT DISTINCT e.category, e.tags
      FROM access_log al
      JOIN context_entries e ON al.entry_id = e.id
      WHERE al.accessed_at > ?
      ORDER BY al.accessed_at DESC
      LIMIT 5
    `);
    stmt.bind([Date.now() - 3600000]);

    const recent: any[] = [];
    while (stmt.step()) {
      recent.push(stmt.getAsObject());
    }
    stmt.free();

    if (recent.length === 0) return 'No recent activity';

    const categories = [...new Set(recent.map(r => r.category))];
    return `Currently working on: ${categories.join(', ')}`;
  }

  private extractKeyDecisions(entries: ContextEntry[]): { what: string; why: string; impact: 'high' | 'medium' | 'low' }[] {
    return entries.slice(0, 5).map(e => ({
      what: e.title,
      why: e.summary,
      impact: e.priority === Priority.CRITICAL ? 'high' : e.priority === Priority.HIGH ? 'medium' : 'low'
    }));
  }

  private buildModuleGraph(): { from: string; to: string; type: 'depends' | 'extends' | 'uses' | 'implements' }[] {
    const deps = this.query({ categories: ['dependency'], limit: 20 }).entries;

    return deps.flatMap(e => {
      return e.relatedIds.map(to => ({
        from: e.title,
        to,
        type: 'depends' as const
      }));
    }).slice(0, 20);
  }

  close(): void {
    this.cache.stop();
    if (this.db) {
      this.save();
      this.db.close();
      this.db = null;
    }
  }

  // ============ Cache Helpers ============

  private generateQueryCacheKey(query: ContextQuery): string {
    const parts: string[] = [];

    if (query.levels?.length) {
      parts.push(`l:${query.levels.sort().join(',')}`);
    }
    if (query.categories?.length) {
      parts.push(`c:${query.categories.sort().join(',')}`);
    }
    if (query.minPriority !== undefined) {
      parts.push(`p:${query.minPriority}`);
    }
    if (query.tags?.length) {
      parts.push(`t:${query.tags.sort().join(',')}`);
    }
    if (query.limit) {
      parts.push(`lm:${query.limit}`);
    }
    if (query.offset) {
      parts.push(`of:${query.offset}`);
    }

    return parts.join('|') || 'all';
  }

  private invalidateCachesOnWrite(): void {
    if (this.cacheEnabled) {
      this.cache.invalidateAll();
    }
  }

  autoArchive(config: {
    maxAge?: number;
    minRelevance?: number;
    maxArchiveCount?: number;
  } = {}): { archived: number; entries: string[] } {
    if (!this.db) return { archived: 0, entries: [] };

    const {
      maxAge = 30 * 24 * 60 * 60 * 1000,
      minRelevance = 0.3,
      maxArchiveCount = 50
    } = config;

    const cutoffTime = Date.now() - maxAge;

    const stmt = this.db.prepare(`
      SELECT id FROM context_entries
      WHERE level = ?
        AND last_accessed < ?
        AND relevance_score < ?
      ORDER BY relevance_score ASC, last_accessed ASC
      LIMIT ?
    `);
    stmt.bind([ContextLevel.ACTIVE, cutoffTime, minRelevance, maxArchiveCount]);

    const candidates: string[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      candidates.push(row.id as string);
    }
    stmt.free();

    if (candidates.length === 0) {
      return { archived: 0, entries: [] };
    }

    const now = Date.now();
    for (const id of candidates) {
      this.db.run(`
        UPDATE context_entries
        SET level = ?, updated_at = ?
        WHERE id = ?
      `, [ContextLevel.ARCHIVE, now, id]);
    }

    this.save();
    this.invalidateCachesOnWrite();

    return { archived: candidates.length, entries: candidates };
  }

  autoPromote(config: {
    minAccessCount?: number;
    recentWindow?: number;
    maxPromoteCount?: number;
  } = {}): { promoted: number; entries: string[] } {
    if (!this.db) return { promoted: 0, entries: [] };

    const {
      minAccessCount = 3,
      recentWindow = 7 * 24 * 60 * 60 * 1000,
      maxPromoteCount = 20
    } = config;

    const cutoffTime = Date.now() - recentWindow;

    const stmt = this.db.prepare(`
      SELECT ce.id, COUNT(*) as recent_access
      FROM context_entries ce
      JOIN access_log al ON ce.id = al.entry_id
      WHERE ce.level = ?
        AND al.accessed_at > ?
      GROUP BY ce.id
      HAVING COUNT(*) >= ?
      ORDER BY recent_access DESC
      LIMIT ?
    `);
    stmt.bind([ContextLevel.ARCHIVE, cutoffTime, minAccessCount, maxPromoteCount]);

    const candidates: string[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      candidates.push(row.id as string);
    }
    stmt.free();

    if (candidates.length === 0) {
      return { promoted: 0, entries: [] };
    }

    const now = Date.now();
    for (const id of candidates) {
      this.db.run(`
        UPDATE context_entries
        SET level = ?, relevance_score = MIN(1.0, relevance_score + 0.1), updated_at = ?
        WHERE id = ?
      `, [ContextLevel.ACTIVE, now, id]);
    }

    this.save();
    this.invalidateCachesOnWrite();

    return { promoted: candidates.length, entries: candidates };
  }

  getChangesSince(timestamp: number): {
    added: ContextEntry[];
    updated: ContextEntry[];
    deleted: string[];
  } {
    if (!this.db) {
      return { added: [], updated: [], deleted: [] };
    }

    const added: ContextEntry[] = [];
    const addedStmt = this.db.prepare(`
      SELECT * FROM context_entries WHERE created_at > ?
    `);
    addedStmt.bind([timestamp]);
    while (addedStmt.step()) {
      added.push(this.rowToEntry(addedStmt.getAsObject()));
    }
    addedStmt.free();

    const updated: ContextEntry[] = [];
    const updatedStmt = this.db.prepare(`
      SELECT * FROM context_entries WHERE updated_at > ? AND created_at <= ?
    `);
    updatedStmt.bind([timestamp, timestamp]);
    while (updatedStmt.step()) {
      updated.push(this.rowToEntry(updatedStmt.getAsObject()));
    }
    updatedStmt.free();

    return { added, updated, deleted: [] };
  }
}
