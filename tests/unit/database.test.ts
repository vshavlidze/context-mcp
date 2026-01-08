/**
 * Unit tests for ContextDatabase
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ContextDatabase } from '../../src/storage/database.js';
import { ContextLevel, Priority, ContextCategory } from '../../src/core/types.js';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

describe('ContextDatabase', () => {
  let db: ContextDatabase;
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'context-mcp-test-'));
    db = new ContextDatabase(join(tempDir, 'test.db'));
  });

  afterEach(() => {
    db.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('addEntry', () => {
    it('should add a new entry and return it with generated fields', () => {
      const entry = db.addEntry({
        title: 'Test Entry',
        content: 'Test content for the entry',
        summary: 'Test summary',
        category: 'architecture',
        priority: Priority.HIGH,
        level: ContextLevel.CORE,
        tags: ['test', 'architecture'],
        relatedIds: [],
      });

      expect(entry.id).toBeDefined();
      expect(entry.id).toHaveLength(16);
      expect(entry.title).toBe('Test Entry');
      expect(entry.accessCount).toBe(0);
      expect(entry.relevanceScore).toBeGreaterThan(0);
      expect(entry.createdAt).toBeDefined();
      expect(entry.updatedAt).toBeDefined();
    });

    it('should calculate initial relevance based on priority and level', () => {
      const criticalCore = db.addEntry({
        title: 'Critical Core',
        content: 'Content',
        summary: 'Summary',
        category: 'architecture',
        priority: Priority.CRITICAL,
        level: ContextLevel.CORE,
        tags: [],
        relatedIds: [],
      });

      const lowArchive = db.addEntry({
        title: 'Low Archive',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.LOW,
        level: ContextLevel.ARCHIVE,
        tags: [],
        relatedIds: [],
      });

      expect(criticalCore.relevanceScore).toBeGreaterThan(lowArchive.relevanceScore);
    });
  });

  describe('getEntry', () => {
    it('should retrieve an existing entry by ID', () => {
      const created = db.addEntry({
        title: 'Test',
        content: 'Content',
        summary: 'Summary',
        category: 'pattern',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['test'],
        relatedIds: [],
      });

      const retrieved = db.getEntry(created.id);

      expect(retrieved).toBeDefined();
      expect(retrieved!.id).toBe(created.id);
      expect(retrieved!.title).toBe('Test');
      expect(retrieved!.tags).toEqual(['test']);
    });

    it('should return null for non-existent ID', () => {
      const result = db.getEntry('nonexistent123456');
      expect(result).toBeNull();
    });
  });

  describe('updateEntry', () => {
    it('should update an existing entry', () => {
      const created = db.addEntry({
        title: 'Original',
        content: 'Original content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['original'],
        relatedIds: [],
      });

      const updated = db.updateEntry(created.id, {
        title: 'Updated',
        tags: ['updated', 'modified'],
      });

      expect(updated).toBeDefined();
      expect(updated!.title).toBe('Updated');
      expect(updated!.tags).toEqual(['updated', 'modified']);
      expect(updated!.content).toBe('Original content'); // unchanged
      // updatedAt should be >= createdAt (may be same millisecond in fast execution)
      expect(updated!.updatedAt).toBeGreaterThanOrEqual(created.updatedAt);
    });

    it('should return null for non-existent ID', () => {
      const result = db.updateEntry('nonexistent123456', { title: 'New' });
      expect(result).toBeNull();
    });
  });

  describe('deleteEntry', () => {
    it('should delete an existing entry', () => {
      const created = db.addEntry({
        title: 'To Delete',
        content: 'Content',
        summary: 'Summary',
        category: 'bug',
        priority: Priority.LOW,
        level: ContextLevel.ARCHIVE,
        tags: [],
        relatedIds: [],
      });

      const deleted = db.deleteEntry(created.id);
      expect(deleted).toBe(true);

      const retrieved = db.getEntry(created.id);
      expect(retrieved).toBeNull();
    });

    it('should return false for non-existent ID', () => {
      const result = db.deleteEntry('nonexistent123456');
      expect(result).toBe(false);
    });
  });

  describe('query', () => {
    beforeEach(() => {
      // Add test data
      db.addEntry({
        title: 'Architecture Decision',
        content: 'Using microservices',
        summary: 'Microservices arch',
        category: 'architecture',
        priority: Priority.CRITICAL,
        level: ContextLevel.CORE,
        tags: ['microservices', 'design'],
        relatedIds: [],
      });

      db.addEntry({
        title: 'Code Pattern',
        content: 'Repository pattern',
        summary: 'Repo pattern',
        category: 'pattern',
        priority: Priority.HIGH,
        level: ContextLevel.ACTIVE,
        tags: ['pattern', 'design'],
        relatedIds: [],
      });

      db.addEntry({
        title: 'Bug Report',
        content: 'Memory leak found',
        summary: 'Memory leak',
        category: 'bug',
        priority: Priority.LOW,
        level: ContextLevel.ARCHIVE,
        tags: ['bug', 'memory'],
        relatedIds: [],
      });
    });

    it('should query by level', () => {
      const result = db.query({ levels: [ContextLevel.CORE] });
      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].title).toBe('Architecture Decision');
    });

    it('should query by category', () => {
      const result = db.query({ categories: ['pattern'] });
      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].title).toBe('Code Pattern');
    });

    it('should query by minimum priority', () => {
      const result = db.query({ minPriority: Priority.HIGH });
      expect(result.entries).toHaveLength(2); // CRITICAL and HIGH
    });

    it('should query by tags', () => {
      const result = db.query({ tags: ['design'] });
      expect(result.entries).toHaveLength(2);
    });

    it('should support pagination', () => {
      const result = db.query({ limit: 2 });
      expect(result.entries).toHaveLength(2);
      expect(result.totalCount).toBe(3);
    });

    it('should return token estimate', () => {
      const result = db.query({});
      expect(result.tokenEstimate).toBeGreaterThan(0);
    });
  });

  describe('search', () => {
    beforeEach(() => {
      db.addEntry({
        title: 'Authentication System',
        content: 'JWT tokens for authentication with refresh tokens',
        summary: 'JWT auth',
        category: 'security',
        priority: Priority.HIGH,
        level: ContextLevel.CORE,
        tags: ['auth', 'jwt'],
        relatedIds: [],
      });

      db.addEntry({
        title: 'Database Schema',
        content: 'PostgreSQL database with user tables',
        summary: 'DB schema',
        category: 'architecture',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['database', 'postgres'],
        relatedIds: [],
      });
    });

    it('should find entries by title', () => {
      const result = db.search('Authentication', 10);
      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].title).toBe('Authentication System');
    });

    it('should find entries by content', () => {
      const result = db.search('PostgreSQL', 10);
      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].title).toBe('Database Schema');
    });

    it('should find entries by tags', () => {
      const result = db.search('jwt', 10);
      expect(result.entries).toHaveLength(1);
    });

    it('should return empty for no matches', () => {
      const result = db.search('nonexistent', 10);
      expect(result.entries).toHaveLength(0);
    });
  });

  describe('getRelated', () => {
    it('should return directly related entries', () => {
      const entry1 = db.addEntry({
        title: 'Entry 1',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['related'],
        relatedIds: [],
      });

      const entry2 = db.addEntry({
        title: 'Entry 2',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['related'],
        relatedIds: [entry1.id],
      });

      const related = db.getRelated(entry2.id, 10);
      expect(related.some(e => e.id === entry1.id)).toBe(true);
    });

    it('should return entries with same tags', () => {
      db.addEntry({
        title: 'Tagged 1',
        content: 'Content',
        summary: 'Summary',
        category: 'api',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['common-tag'],
        relatedIds: [],
      });

      const entry2 = db.addEntry({
        title: 'Tagged 2',
        content: 'Content',
        summary: 'Summary',
        category: 'api',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['common-tag'],
        relatedIds: [],
      });

      const related = db.getRelated(entry2.id, 10);
      expect(related.some(e => e.title === 'Tagged 1')).toBe(true);
    });
  });

  describe('getCoreContext', () => {
    it('should return a core snapshot', () => {
      db.addEntry({
        title: 'Core Entry',
        content: 'Important architecture decision',
        summary: 'Arch decision',
        category: 'architecture',
        priority: Priority.CRITICAL,
        level: ContextLevel.CORE,
        tags: ['core'],
        relatedIds: [],
      });

      const snapshot = db.getCoreContext();

      expect(snapshot.version).toBeDefined();
      expect(snapshot.generatedAt).toBeDefined();
      expect(snapshot.tokenCount).toBeGreaterThan(0);
    });

    it('should cache the snapshot', () => {
      const snapshot1 = db.getCoreContext();
      const snapshot2 = db.getCoreContext();

      expect(snapshot1.version).toBe(snapshot2.version);
    });
  });

  describe('recordAccess', () => {
    it('should increment access count', () => {
      const entry = db.addEntry({
        title: 'Test',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      expect(entry.accessCount).toBe(0);

      db.recordAccess(entry.id);
      db.recordAccess(entry.id);

      const updated = db.getEntry(entry.id);
      expect(updated!.accessCount).toBe(2);
    });

    it('should update relevance score', () => {
      const entry = db.addEntry({
        title: 'Test',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      const originalScore = entry.relevanceScore;

      db.recordAccess(entry.id);

      const updated = db.getEntry(entry.id);
      expect(updated!.relevanceScore).toBeGreaterThan(originalScore);
    });
  });

  describe('getStats', () => {
    it('should return correct statistics', () => {
      db.addEntry({
        title: 'Core 1',
        content: 'Content',
        summary: 'Summary',
        category: 'architecture',
        priority: Priority.HIGH,
        level: ContextLevel.CORE,
        tags: ['arch'],
        relatedIds: [],
      });

      db.addEntry({
        title: 'Active 1',
        content: 'Content',
        summary: 'Summary',
        category: 'pattern',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['pattern'],
        relatedIds: [],
      });

      const stats = db.getStats();

      expect(stats.totalEntries).toBe(2);
      expect(stats.entriesByLevel[ContextLevel.CORE]).toBe(1);
      expect(stats.entriesByLevel[ContextLevel.ACTIVE]).toBe(1);
      expect(stats.entriesByCategory['architecture']).toBe(1);
      expect(stats.entriesByCategory['pattern']).toBe(1);
      expect(stats.totalTokens).toBeGreaterThan(0);
    });
  });
});
