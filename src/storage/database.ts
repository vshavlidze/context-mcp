/**
 * SQLite-based persistent storage for context
 * Optimized for fast retrieval and semantic search
 *
 * OPTIMIZATIONS:
 * - LRU caching for frequent queries
 * - Batch operations for bulk inserts
 * - Smart cache invalidation
 */

import Database from 'better-sqlite3';
import { ContextEntry, ContextLevel, Priority, ContextCategory, ContextQuery, ContextResult, ContextStats, CoreSnapshot } from '../core/types.js';
import { generateId } from '../utils/helpers.js';
import { ContextCache } from '../core/cache.js';

export interface BatchInsertResult {
  inserted: number;
  failed: number;
  ids: string[];
  errors: string[];
}

export class ContextDatabase {
  private db: Database.Database;
  private cache: ContextCache;
  private cacheEnabled: boolean = true;

  constructor(dbPath: string, enableCache: boolean = true) {
    this.db = new Database(dbPath);
    this.cache = new ContextCache();
    this.cacheEnabled = enableCache;
    this.initialize();
  }

  /**
   * Enable or disable caching
   */
  setCacheEnabled(enabled: boolean): void {
    this.cacheEnabled = enabled;
    if (!enabled) {
      this.cache.invalidateAll();
    }
  }

  /**
   * Get cache statistics
   */
  getCacheStats() {
    return this.cache.getStats();
  }

  private initialize(): void {
    // Main context entries table
    this.db.exec(`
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
      );

      CREATE INDEX IF NOT EXISTS idx_level ON context_entries(level);
      CREATE INDEX IF NOT EXISTS idx_category ON context_entries(category);
      CREATE INDEX IF NOT EXISTS idx_priority ON context_entries(priority);
      CREATE INDEX IF NOT EXISTS idx_relevance ON context_entries(relevance_score DESC);

      -- Full-text search
      CREATE VIRTUAL TABLE IF NOT EXISTS context_fts USING fts5(
        id,
        title,
        summary,
        content,
        tags,
        content='context_entries',
        content_rowid='rowid'
      );

      -- Triggers to keep FTS in sync
      CREATE TRIGGER IF NOT EXISTS context_ai AFTER INSERT ON context_entries BEGIN
        INSERT INTO context_fts(id, title, summary, content, tags)
        VALUES (new.id, new.title, new.summary, new.content, new.tags);
      END;

      CREATE TRIGGER IF NOT EXISTS context_ad AFTER DELETE ON context_entries BEGIN
        INSERT INTO context_fts(context_fts, id, title, summary, content, tags)
        VALUES ('delete', old.id, old.title, old.summary, old.content, old.tags);
      END;

      CREATE TRIGGER IF NOT EXISTS context_au AFTER UPDATE ON context_entries BEGIN
        INSERT INTO context_fts(context_fts, id, title, summary, content, tags)
        VALUES ('delete', old.id, old.title, old.summary, old.content, old.tags);
        INSERT INTO context_fts(id, title, summary, content, tags)
        VALUES (new.id, new.title, new.summary, new.content, new.tags);
      END;

      -- Core snapshot cache
      CREATE TABLE IF NOT EXISTS core_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version INTEGER NOT NULL,
        generated_at INTEGER NOT NULL,
        token_count INTEGER NOT NULL,
        snapshot_data TEXT NOT NULL
      );

      -- Access log for relevance scoring
      CREATE TABLE IF NOT EXISTS access_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entry_id TEXT NOT NULL,
        accessed_at INTEGER NOT NULL,
        query_context TEXT,
        FOREIGN KEY (entry_id) REFERENCES context_entries(id)
      );
    `);
  }

  // ============ CRUD Operations ============

  addEntry(entry: Omit<ContextEntry, 'id' | 'accessCount' | 'lastAccessed' | 'relevanceScore' | 'createdAt' | 'updatedAt'>): ContextEntry {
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

    const stmt = this.db.prepare(`
      INSERT INTO context_entries (
        id, level, priority, title, summary, content, tags, category,
        related_ids, access_count, last_accessed, relevance_score, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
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
    );

    // Invalidate relevant caches
    this.invalidateCachesOnWrite();

    return fullEntry;
  }

  /**
   * Batch insert multiple entries efficiently
   * Uses transactions for atomicity and better performance
   */
  addEntries(entries: Array<Omit<ContextEntry, 'id' | 'accessCount' | 'lastAccessed' | 'relevanceScore' | 'createdAt' | 'updatedAt'>>): BatchInsertResult {
    const result: BatchInsertResult = {
      inserted: 0,
      failed: 0,
      ids: [],
      errors: []
    };

    if (entries.length === 0) {
      return result;
    }

    const stmt = this.db.prepare(`
      INSERT INTO context_entries (
        id, level, priority, title, summary, content, tags, category,
        related_ids, access_count, last_accessed, relevance_score, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertMany = this.db.transaction((items: typeof entries) => {
      const now = Date.now();

      for (const entry of items) {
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

          stmt.run(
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
          );

          result.ids.push(id);
          result.inserted++;
        } catch (error) {
          result.failed++;
          result.errors.push(error instanceof Error ? error.message : String(error));
        }
      }
    });

    insertMany(entries);

    // Invalidate caches after batch insert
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

    const stmt = this.db.prepare(`
      UPDATE context_entries SET
        level = ?, priority = ?, title = ?, summary = ?, content = ?,
        tags = ?, category = ?, related_ids = ?, relevance_score = ?,
        last_accessed = ?, updated_at = ?
      WHERE id = ?
    `);

    stmt.run(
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
    );

    // Invalidate caches
    this.invalidateCachesOnWrite();

    return updated;
  }

  /**
   * Batch update multiple entries efficiently
   */
  updateEntries(updates: Array<{ id: string; updates: Partial<Omit<ContextEntry, 'id' | 'createdAt'>> }>): { updated: number; failed: number } {
    const result = { updated: 0, failed: 0 };

    const stmt = this.db.prepare(`
      UPDATE context_entries SET
        level = ?, priority = ?, title = ?, summary = ?, content = ?,
        tags = ?, category = ?, related_ids = ?, relevance_score = ?,
        last_accessed = ?, updated_at = ?
      WHERE id = ?
    `);

    const updateMany = this.db.transaction((items: typeof updates) => {
      for (const { id, updates: entryUpdates } of items) {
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

        stmt.run(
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
        );

        result.updated++;
      }
    });

    updateMany(updates);
    this.invalidateCachesOnWrite();

    return result;
  }

  getEntry(id: string): ContextEntry | null {
    const stmt = this.db.prepare('SELECT * FROM context_entries WHERE id = ?');
    const row = stmt.get(id) as any;
    return row ? this.rowToEntry(row) : null;
  }

  /**
   * Batch get multiple entries by IDs
   */
  getEntries(ids: string[]): ContextEntry[] {
    if (ids.length === 0) return [];

    const placeholders = ids.map(() => '?').join(',');
    const stmt = this.db.prepare(`SELECT * FROM context_entries WHERE id IN (${placeholders})`);
    const rows = stmt.all(...ids) as any[];
    return rows.map(row => this.rowToEntry(row));
  }

  deleteEntry(id: string): boolean {
    const stmt = this.db.prepare('DELETE FROM context_entries WHERE id = ?');
    const result = stmt.run(id);

    if (result.changes > 0) {
      this.invalidateCachesOnWrite();
    }

    return result.changes > 0;
  }

  /**
   * Batch delete multiple entries
   */
  deleteEntries(ids: string[]): { deleted: number } {
    if (ids.length === 0) return { deleted: 0 };

    const placeholders = ids.map(() => '?').join(',');
    const stmt = this.db.prepare(`DELETE FROM context_entries WHERE id IN (${placeholders})`);
    const result = stmt.run(...ids);

    if (result.changes > 0) {
      this.invalidateCachesOnWrite();
    }

    return { deleted: result.changes };
  }

  // ============ Smart Queries ============

  query(query: ContextQuery): ContextResult {
    // Generate cache key from query parameters
    const cacheKey = this.generateQueryCacheKey(query);

    // Check cache if enabled
    if (this.cacheEnabled) {
      const cached = this.cache.getCachedQuery(cacheKey);
      if (cached) {
        return cached;
      }
    }

    let sql = 'SELECT * FROM context_entries WHERE 1=1';
    const params: any[] = [];

    // Filter by levels
    if (query.levels?.length) {
      sql += ` AND level IN (${query.levels.map(() => '?').join(',')})`;
      params.push(...query.levels);
    }

    // Filter by categories
    if (query.categories?.length) {
      sql += ` AND category IN (${query.categories.map(() => '?').join(',')})`;
      params.push(...query.categories);
    }

    // Filter by minimum priority
    if (query.minPriority !== undefined) {
      sql += ' AND priority <= ?';
      params.push(query.minPriority);
    }

    // Filter by tags
    if (query.tags?.length) {
      for (const tag of query.tags) {
        sql += ' AND tags LIKE ?';
        params.push(`%"${tag}"%`);
      }
    }

    // Order by relevance
    sql += ' ORDER BY relevance_score DESC, priority ASC';

    // Pagination
    if (query.limit) {
      sql += ' LIMIT ?';
      params.push(query.limit);
    }
    if (query.offset) {
      sql += ' OFFSET ?';
      params.push(query.offset);
    }

    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...params) as any[];
    const entries = rows.map(row => this.rowToEntry(row));

    // Get total count - create separate params without limit/offset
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
    const countResult = countStmt.get(...countParamsClean) as any;

    const result: ContextResult = {
      entries,
      totalCount: countResult?.count || entries.length,
      tokenEstimate: this.estimateTokens(entries)
    };

    // Cache the result
    if (this.cacheEnabled) {
      this.cache.setCachedQuery(cacheKey, result);
    }

    return result;
  }

  // Full-text search with caching
  search(searchText: string, limit = 20): ContextResult {
    // Check cache first
    if (this.cacheEnabled) {
      const cached = this.cache.getCachedSearch(searchText);
      if (cached) {
        return cached;
      }
    }

    // Sanitize search text for FTS5 - escape special characters
    const sanitized = this.sanitizeFtsQuery(searchText);

    if (!sanitized) {
      return {
        entries: [],
        totalCount: 0,
        tokenEstimate: 0,
        relevanceExplanation: 'Empty search query'
      };
    }

    let result: ContextResult;

    try {
      const stmt = this.db.prepare(`
        SELECT e.* FROM context_entries e
        JOIN context_fts fts ON e.id = fts.id
        WHERE context_fts MATCH ?
        ORDER BY rank, e.relevance_score DESC
        LIMIT ?
      `);

      const rows = stmt.all(sanitized, limit) as any[];
      const entries = rows.map(row => this.rowToEntry(row));

      result = {
        entries,
        totalCount: entries.length,
        tokenEstimate: this.estimateTokens(entries),
        relevanceExplanation: `Found ${entries.length} entries matching "${searchText}"`
      };
    } catch (error) {
      // If FTS query fails, fall back to LIKE search
      const likeStmt = this.db.prepare(`
        SELECT * FROM context_entries
        WHERE title LIKE ? OR content LIKE ? OR summary LIKE ?
        ORDER BY relevance_score DESC
        LIMIT ?
      `);

      const pattern = `%${searchText}%`;
      const rows = likeStmt.all(pattern, pattern, pattern, limit) as any[];
      const entries = rows.map(row => this.rowToEntry(row));

      result = {
        entries,
        totalCount: entries.length,
        tokenEstimate: this.estimateTokens(entries),
        relevanceExplanation: `Found ${entries.length} entries matching "${searchText}" (fallback)`
      };
    }

    // Cache the search result
    if (this.cacheEnabled) {
      this.cache.setCachedSearch(searchText, result);
    }

    return result;
  }

  // Sanitize search query for FTS5
  private sanitizeFtsQuery(query: string): string {
    if (!query || typeof query !== 'string') return '';

    // Remove FTS5 special characters that could cause syntax errors
    // Keep alphanumeric, spaces, and basic punctuation
    let sanitized = query
      .replace(/['"]/g, '') // Remove quotes
      .replace(/[(){}[\]]/g, '') // Remove brackets
      .replace(/[*^$]/g, '') // Remove wildcards
      .replace(/[-+]/g, ' ') // Convert operators to spaces
      .replace(/:/g, ' ') // Remove colons
      .replace(/\s+/g, ' ') // Normalize whitespace
      .trim();

    // If query has multiple words, wrap each in quotes for phrase matching
    const words = sanitized.split(' ').filter(w => w.length > 0);
    if (words.length === 0) return '';

    // For single words, just return the word
    // For multiple words, use OR to match any
    return words.length === 1 ? words[0] : words.map(w => `"${w}"`).join(' OR ');
  }

  // Get related entries
  getRelated(entryId: string, limit = 10): ContextEntry[] {
    const entry = this.getEntry(entryId);
    if (!entry) return [];

    // Get directly related
    const directRelated = entry.relatedIds
      .map(id => this.getEntry(id))
      .filter((e): e is ContextEntry => e !== null);

    // Get entries with same tags
    const tagQuery = entry.tags.map(tag => `tags LIKE '%"${tag}"%'`).join(' OR ');
    const stmt = this.db.prepare(`
      SELECT * FROM context_entries
      WHERE id != ? AND (${tagQuery || '1=0'})
      ORDER BY relevance_score DESC
      LIMIT ?
    `);

    const tagRelated = (stmt.all(entryId, limit) as any[]).map(row => this.rowToEntry(row));

    // Merge and dedupe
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

  // ============ Core Snapshot ============

  getCoreContext(): CoreSnapshot {
    // Check for cached snapshot
    const cached = this.db.prepare(`
      SELECT * FROM core_snapshots ORDER BY version DESC LIMIT 1
    `).get() as any;

    if (cached && Date.now() - cached.generated_at < 300000) { // 5 min cache
      return JSON.parse(cached.snapshot_data);
    }

    // Generate new snapshot
    return this.generateCoreSnapshot();
  }

  generateCoreSnapshot(): CoreSnapshot {
    // Get CORE level entries
    const coreEntries = this.query({
      levels: [ContextLevel.CORE],
      minPriority: Priority.HIGH
    }).entries;

    // Group by category
    const byCategory = new Map<ContextCategory, ContextEntry[]>();
    for (const entry of coreEntries) {
      const existing = byCategory.get(entry.category) || [];
      existing.push(entry);
      byCategory.set(entry.category, existing);
    }

    // Compress into snapshot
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

    // Cache it
    const stmt = this.db.prepare(`
      INSERT INTO core_snapshots (version, generated_at, token_count, snapshot_data)
      VALUES (?, ?, ?, ?)
    `);
    stmt.run(snapshot.version, snapshot.generatedAt, snapshot.tokenCount, JSON.stringify(snapshot));

    return snapshot;
  }

  // ============ Access Tracking ============

  recordAccess(entryId: string, queryContext?: string): void {
    // Update entry
    this.db.prepare(`
      UPDATE context_entries
      SET access_count = access_count + 1,
          last_accessed = ?,
          relevance_score = MIN(1.0, relevance_score + 0.01)
      WHERE id = ?
    `).run(Date.now(), entryId);

    // Log access
    this.db.prepare(`
      INSERT INTO access_log (entry_id, accessed_at, query_context)
      VALUES (?, ?, ?)
    `).run(entryId, Date.now(), queryContext || null);
  }

  // Decay relevance scores over time
  decayRelevance(): void {
    const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

    this.db.prepare(`
      UPDATE context_entries
      SET relevance_score = MAX(0.1, relevance_score * 0.95)
      WHERE last_accessed < ?
    `).run(oneWeekAgo);
  }

  // ============ Statistics ============

  getStats(): ContextStats {
    const entries = this.db.prepare('SELECT * FROM context_entries').all() as any[];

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

      const tokens = this.estimateTokensForText(row.content);
      totalTokens += tokens;
      if (row.level === ContextLevel.CORE) {
        coreTokens += this.estimateTokensForText(row.summary);
      }
      totalRelevance += row.relevance_score;
    }

    // Get most accessed tags
    const tagCounts = new Map<string, number>();
    for (const row of entries) {
      const tags = JSON.parse(row.tags) as string[];
      for (const tag of tags) {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + row.access_count);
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
    const priorityScore = (5 - priority) / 4; // CRITICAL=1, LOW=0.25
    const levelScore = level === ContextLevel.CORE ? 1 : level === ContextLevel.ACTIVE ? 0.7 : 0.4;
    return (priorityScore + levelScore) / 2;
  }

  private estimateTokens(entries: ContextEntry[]): number {
    return entries.reduce((sum, e) =>
      sum + this.estimateTokensForText(e.summary) + this.estimateTokensForText(e.title), 0);
  }

  private estimateTokensForText(text: string): number {
    // Rough estimate: ~4 chars per token for English, ~2 for code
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
    const recent = this.db.prepare(`
      SELECT DISTINCT e.category, e.tags
      FROM access_log al
      JOIN context_entries e ON al.entry_id = e.id
      WHERE al.accessed_at > ?
      ORDER BY al.accessed_at DESC
      LIMIT 5
    `).all(Date.now() - 3600000) as any[]; // Last hour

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
    // Extract from related entries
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
    this.db.close();
  }

  // ============ Cache Helpers ============

  /**
   * Generate a cache key from query parameters
   */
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

  /**
   * Invalidate all caches when data changes
   */
  private invalidateCachesOnWrite(): void {
    if (this.cacheEnabled) {
      this.cache.invalidateAll();
    }
  }

  /**
   * Smart auto-archiving of old, low-relevance entries
   */
  autoArchive(config: {
    maxAge?: number;        // Max age in ms before auto-archive (default: 30 days)
    minRelevance?: number;  // Min relevance to keep in ACTIVE (default: 0.3)
    maxArchiveCount?: number; // Max entries to archive per run (default: 50)
  } = {}): { archived: number; entries: string[] } {
    const {
      maxAge = 30 * 24 * 60 * 60 * 1000, // 30 days
      minRelevance = 0.3,
      maxArchiveCount = 50
    } = config;

    const cutoffTime = Date.now() - maxAge;

    // Find candidates for archiving
    const stmt = this.db.prepare(`
      SELECT id FROM context_entries
      WHERE level = ?
        AND last_accessed < ?
        AND relevance_score < ?
      ORDER BY relevance_score ASC, last_accessed ASC
      LIMIT ?
    `);

    const candidates = stmt.all(
      ContextLevel.ACTIVE,
      cutoffTime,
      minRelevance,
      maxArchiveCount
    ) as Array<{ id: string }>;

    if (candidates.length === 0) {
      return { archived: 0, entries: [] };
    }

    const ids = candidates.map(c => c.id);

    // Archive them
    const updateStmt = this.db.prepare(`
      UPDATE context_entries
      SET level = ?, updated_at = ?
      WHERE id = ?
    `);

    const archiveMany = this.db.transaction((entryIds: string[]) => {
      const now = Date.now();
      for (const id of entryIds) {
        updateStmt.run(ContextLevel.ARCHIVE, now, id);
      }
    });

    archiveMany(ids);
    this.invalidateCachesOnWrite();

    return { archived: ids.length, entries: ids };
  }

  /**
   * Promote entries from ARCHIVE to ACTIVE based on recent access
   */
  autoPromote(config: {
    minAccessCount?: number;  // Min accesses to promote (default: 3)
    recentWindow?: number;    // Time window in ms (default: 7 days)
    maxPromoteCount?: number; // Max entries to promote (default: 20)
  } = {}): { promoted: number; entries: string[] } {
    const {
      minAccessCount = 3,
      recentWindow = 7 * 24 * 60 * 60 * 1000,
      maxPromoteCount = 20
    } = config;

    const cutoffTime = Date.now() - recentWindow;

    // Find frequently accessed archived entries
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

    const candidates = stmt.all(
      ContextLevel.ARCHIVE,
      cutoffTime,
      minAccessCount,
      maxPromoteCount
    ) as Array<{ id: string; recent_access: number }>;

    if (candidates.length === 0) {
      return { promoted: 0, entries: [] };
    }

    const ids = candidates.map(c => c.id);

    // Promote them
    const updateStmt = this.db.prepare(`
      UPDATE context_entries
      SET level = ?, relevance_score = MIN(1.0, relevance_score + 0.1), updated_at = ?
      WHERE id = ?
    `);

    const promoteMany = this.db.transaction((entryIds: string[]) => {
      const now = Date.now();
      for (const id of entryIds) {
        updateStmt.run(ContextLevel.ACTIVE, now, id);
      }
    });

    promoteMany(ids);
    this.invalidateCachesOnWrite();

    return { promoted: ids.length, entries: ids };
  }

  /**
   * Get context diff since a given timestamp
   * Useful for incremental updates
   */
  getChangesSince(timestamp: number): {
    added: ContextEntry[];
    updated: ContextEntry[];
    deleted: string[];
  } {
    // Get added entries
    const added = this.db.prepare(`
      SELECT * FROM context_entries WHERE created_at > ?
    `).all(timestamp) as any[];

    // Get updated entries (updated after timestamp, but created before)
    const updated = this.db.prepare(`
      SELECT * FROM context_entries WHERE updated_at > ? AND created_at <= ?
    `).all(timestamp, timestamp) as any[];

    // We can't track deleted entries without a separate log
    // For now, return empty array
    return {
      added: added.map(row => this.rowToEntry(row)),
      updated: updated.map(row => this.rowToEntry(row)),
      deleted: []
    };
  }
}
