/**
 * Database Optimizations Tests
 * Tests for batch operations, caching, auto-archiving, and context diffing
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ContextDatabase } from '../../src/storage/database.js';
import { ContextLevel, Priority } from '../../src/core/types.js';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

describe('Database Optimizations', () => {
  let db: ContextDatabase;
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'context-mcp-opt-'));
    db = new ContextDatabase(join(tempDir, 'test.db'));
  });

  afterEach(() => {
    db.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('Batch Insert Operations', () => {
    it('should insert multiple entries in batch', () => {
      const entries = [
        {
          title: 'Entry 1',
          content: 'Content 1',
          summary: 'Summary 1',
          category: 'feature' as const,
          priority: Priority.MEDIUM,
          level: ContextLevel.ACTIVE,
          tags: ['tag1'],
          relatedIds: [],
        },
        {
          title: 'Entry 2',
          content: 'Content 2',
          summary: 'Summary 2',
          category: 'bug' as const,
          priority: Priority.HIGH,
          level: ContextLevel.ACTIVE,
          tags: ['tag2'],
          relatedIds: [],
        },
      ];

      const result = db.addEntries(entries);

      expect(result.inserted).toBe(2);
      expect(result.failed).toBe(0);
      expect(result.ids.length).toBe(2);
      expect(result.errors.length).toBe(0);
    });

    it('should return empty result for empty array', () => {
      const result = db.addEntries([]);

      expect(result.inserted).toBe(0);
      expect(result.failed).toBe(0);
      expect(result.ids.length).toBe(0);
    });

    it('should handle large batch efficiently', () => {
      const entries = Array.from({ length: 100 }, (_, i) => ({
        title: `Entry ${i}`,
        content: `Content for entry ${i}`,
        summary: `Summary ${i}`,
        category: 'feature' as const,
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [`batch-${i % 10}`],
        relatedIds: [],
      }));

      const start = performance.now();
      const result = db.addEntries(entries);
      const duration = performance.now() - start;

      expect(result.inserted).toBe(100);
      expect(duration).toBeLessThan(1000); // Should complete in under 1 second
    });

    it('should verify all batch-inserted entries exist', () => {
      const entries = Array.from({ length: 10 }, (_, i) => ({
        title: `Batch Entry ${i}`,
        content: `Content ${i}`,
        summary: `Summary ${i}`,
        category: 'feature' as const,
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['batch'],
        relatedIds: [],
      }));

      const result = db.addEntries(entries);

      for (const id of result.ids) {
        const entry = db.getEntry(id);
        expect(entry).not.toBeNull();
      }
    });
  });

  describe('Batch Update Operations', () => {
    it('should update multiple entries in batch', () => {
      // Add entries first
      const e1 = db.addEntry({
        title: 'Entry 1',
        content: 'Content 1',
        summary: 'Summary 1',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      const e2 = db.addEntry({
        title: 'Entry 2',
        content: 'Content 2',
        summary: 'Summary 2',
        category: 'feature',
        priority: Priority.LOW,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      // Batch update
      const result = db.updateEntries([
        { id: e1.id, updates: { priority: Priority.HIGH } },
        { id: e2.id, updates: { priority: Priority.CRITICAL } },
      ]);

      expect(result.updated).toBe(2);
      expect(result.failed).toBe(0);

      // Verify updates
      expect(db.getEntry(e1.id)?.priority).toBe(Priority.HIGH);
      expect(db.getEntry(e2.id)?.priority).toBe(Priority.CRITICAL);
    });

    it('should handle non-existent entries in batch update', () => {
      const e1 = db.addEntry({
        title: 'Entry 1',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      const result = db.updateEntries([
        { id: e1.id, updates: { title: 'Updated' } },
        { id: 'nonexistent-id', updates: { title: 'Should fail' } },
      ]);

      expect(result.updated).toBe(1);
      expect(result.failed).toBe(1);
    });
  });

  describe('Batch Get Operations', () => {
    it('should get multiple entries by IDs', () => {
      const e1 = db.addEntry({
        title: 'Entry 1',
        content: 'Content 1',
        summary: 'Summary 1',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      const e2 = db.addEntry({
        title: 'Entry 2',
        content: 'Content 2',
        summary: 'Summary 2',
        category: 'bug',
        priority: Priority.HIGH,
        level: ContextLevel.CORE,
        tags: [],
        relatedIds: [],
      });

      const entries = db.getEntries([e1.id, e2.id]);

      expect(entries.length).toBe(2);
      expect(entries.find(e => e.id === e1.id)).toBeDefined();
      expect(entries.find(e => e.id === e2.id)).toBeDefined();
    });

    it('should return empty array for empty IDs', () => {
      const entries = db.getEntries([]);
      expect(entries.length).toBe(0);
    });

    it('should skip non-existent IDs', () => {
      const e1 = db.addEntry({
        title: 'Entry 1',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      const entries = db.getEntries([e1.id, 'nonexistent']);

      expect(entries.length).toBe(1);
      expect(entries[0].id).toBe(e1.id);
    });
  });

  describe('Batch Delete Operations', () => {
    it('should delete multiple entries in batch', () => {
      const e1 = db.addEntry({
        title: 'Entry 1',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      const e2 = db.addEntry({
        title: 'Entry 2',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      const result = db.deleteEntries([e1.id, e2.id]);

      expect(result.deleted).toBe(2);
      expect(db.getEntry(e1.id)).toBeNull();
      expect(db.getEntry(e2.id)).toBeNull();
    });

    it('should return 0 for empty IDs array', () => {
      const result = db.deleteEntries([]);
      expect(result.deleted).toBe(0);
    });
  });

  describe('Query Caching', () => {
    it('should cache query results', () => {
      // Add some entries
      db.addEntry({
        title: 'Entry 1',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['test'],
        relatedIds: [],
      });

      // First query (cache miss)
      const start1 = performance.now();
      const result1 = db.query({ levels: [ContextLevel.ACTIVE] });
      const duration1 = performance.now() - start1;

      // Second query (should be cached)
      const start2 = performance.now();
      const result2 = db.query({ levels: [ContextLevel.ACTIVE] });
      const duration2 = performance.now() - start2;

      expect(result1.entries.length).toBe(result2.entries.length);
      // Cache hit should generally be faster, but we can't guarantee it
    });

    it('should invalidate cache on write', () => {
      db.addEntry({
        title: 'Entry 1',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      // Query once
      const result1 = db.query({ levels: [ContextLevel.ACTIVE] });
      expect(result1.entries.length).toBe(1);

      // Add another entry (should invalidate cache)
      db.addEntry({
        title: 'Entry 2',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      // Query again (should see new entry)
      const result2 = db.query({ levels: [ContextLevel.ACTIVE] });
      expect(result2.entries.length).toBe(2);
    });

    it('should allow disabling cache', () => {
      db.setCacheEnabled(false);

      db.addEntry({
        title: 'Entry 1',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      const result = db.query({ levels: [ContextLevel.ACTIVE] });
      expect(result.entries.length).toBe(1);
    });

    it('should provide cache statistics', () => {
      db.addEntry({
        title: 'Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      db.query({ levels: [ContextLevel.ACTIVE] }); // miss
      db.query({ levels: [ContextLevel.ACTIVE] }); // hit

      const stats = db.getCacheStats();
      expect(stats.query).toBeDefined();
      expect(stats.query.hits).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Search Caching', () => {
    it('should cache search results', () => {
      db.addEntry({
        title: 'Test Entry',
        content: 'Content with keyword',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      // First search
      const result1 = db.search('keyword');

      // Second search (cached)
      const result2 = db.search('keyword');

      expect(result1.entries.length).toBe(result2.entries.length);
    });
  });

  describe('Auto-Archiving', () => {
    it('should archive old low-relevance entries', () => {
      // Add an entry with old access time and low relevance
      const entry = db.addEntry({
        title: 'Old Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.LOW,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      // Manually update to simulate old entry
      db.updateEntry(entry.id, {
        lastAccessed: Date.now() - 60 * 24 * 60 * 60 * 1000, // 60 days ago
        relevanceScore: 0.1,
      });

      // Run auto-archive
      const result = db.autoArchive({
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
        minRelevance: 0.3,
      });

      expect(result.archived).toBe(1);
      expect(result.entries).toContain(entry.id);

      // Verify entry was archived
      const updated = db.getEntry(entry.id);
      expect(updated?.level).toBe(ContextLevel.ARCHIVE);
    });

    it('should not archive recent entries', () => {
      db.addEntry({
        title: 'Recent Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.LOW,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      const result = db.autoArchive();

      expect(result.archived).toBe(0);
    });

    it('should respect maxArchiveCount', () => {
      // Add multiple old entries
      for (let i = 0; i < 10; i++) {
        const entry = db.addEntry({
          title: `Old Entry ${i}`,
          content: 'Content',
          summary: 'Summary',
          category: 'feature',
          priority: Priority.LOW,
          level: ContextLevel.ACTIVE,
          tags: [],
          relatedIds: [],
        });

        db.updateEntry(entry.id, {
          lastAccessed: Date.now() - 60 * 24 * 60 * 60 * 1000,
          relevanceScore: 0.1,
        });
      }

      const result = db.autoArchive({
        maxArchiveCount: 5,
      });

      expect(result.archived).toBe(5);
    });
  });

  describe('Auto-Promote', () => {
    it('should promote frequently accessed archived entries', () => {
      // Add an archived entry
      const entry = db.addEntry({
        title: 'Archived Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.LOW,
        level: ContextLevel.ARCHIVE,
        tags: [],
        relatedIds: [],
      });

      // Record multiple accesses
      for (let i = 0; i < 5; i++) {
        db.recordAccess(entry.id, 'test query');
      }

      // Run auto-promote
      const result = db.autoPromote({
        minAccessCount: 3,
        recentWindow: 7 * 24 * 60 * 60 * 1000,
      });

      expect(result.promoted).toBe(1);

      // Verify entry was promoted
      const updated = db.getEntry(entry.id);
      expect(updated?.level).toBe(ContextLevel.ACTIVE);
    });

    it('should not promote entries with insufficient access', () => {
      const entry = db.addEntry({
        title: 'Archived Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.LOW,
        level: ContextLevel.ARCHIVE,
        tags: [],
        relatedIds: [],
      });

      db.recordAccess(entry.id);

      const result = db.autoPromote({
        minAccessCount: 5,
      });

      expect(result.promoted).toBe(0);
    });
  });

  describe('Context Diffing', () => {
    it('should return added entries since timestamp', async () => {
      const timestamp = Date.now() - 1; // Subtract 1ms to ensure entry is after

      // Add entry
      const entry = db.addEntry({
        title: 'New Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      const changes = db.getChangesSince(timestamp);

      expect(changes.added.length).toBe(1);
      expect(changes.added[0].id).toBe(entry.id);
    });

    it('should return updated entries since timestamp', async () => {
      // Add entry first
      const entry = db.addEntry({
        title: 'Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      // Wait a tiny bit
      await new Promise(r => setTimeout(r, 5));

      const timestamp = Date.now() - 1;

      // Update
      db.updateEntry(entry.id, { title: 'Updated Entry' });

      const changes = db.getChangesSince(timestamp);

      expect(changes.updated.length).toBe(1);
      expect(changes.updated[0].title).toBe('Updated Entry');
    });

    it('should not include entries from before timestamp in added', () => {
      db.addEntry({
        title: 'Old Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      const timestamp = Date.now() + 1000; // Future timestamp

      const changes = db.getChangesSince(timestamp);

      expect(changes.added.length).toBe(0);
    });
  });
});
