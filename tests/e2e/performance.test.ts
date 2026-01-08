/**
 * Performance Tests
 * Verify system performs well under load
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ContextDatabase } from '../../src/storage/database.js';
import { SemanticCompressor } from '../../src/core/compressor.js';
import { RelevanceScorer } from '../../src/core/relevance.js';
import { ContextLevel, Priority, ContextEntry } from '../../src/core/types.js';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

describe('Performance Tests', () => {
  let db: ContextDatabase;
  let tempDir: string;

  beforeAll(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'context-mcp-perf-'));
    db = new ContextDatabase(join(tempDir, 'test.db'));
  });

  afterAll(() => {
    db.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('Database Performance', () => {
    it('should handle bulk inserts efficiently', () => {
      const start = performance.now();
      const count = 100;

      for (let i = 0; i < count; i++) {
        db.addEntry({
          title: `Bulk Entry ${i}`,
          content: `Content for bulk entry ${i} with some additional text to make it realistic`,
          summary: `Summary ${i}`,
          category: 'feature',
          priority: Priority.MEDIUM,
          level: ContextLevel.ACTIVE,
          tags: [`bulk`, `test-${i % 10}`],
          relatedIds: [],
        });
      }

      const duration = performance.now() - start;
      const perEntry = duration / count;

      console.log(`Bulk insert: ${count} entries in ${duration.toFixed(2)}ms (${perEntry.toFixed(2)}ms per entry)`);

      // Should complete 100 inserts in under 5 seconds
      expect(duration).toBeLessThan(5000);
      // Each insert should be under 50ms on average
      expect(perEntry).toBeLessThan(50);
    });

    it('should handle queries on large dataset efficiently', () => {
      // Query by level
      const levelStart = performance.now();
      const levelResults = db.query({ levels: [ContextLevel.ACTIVE] });
      const levelDuration = performance.now() - levelStart;

      console.log(`Level query: ${levelResults.entries.length} results in ${levelDuration.toFixed(2)}ms`);
      expect(levelDuration).toBeLessThan(100);

      // Query by category
      const catStart = performance.now();
      const catResults = db.query({ categories: ['feature'] });
      const catDuration = performance.now() - catStart;

      console.log(`Category query: ${catResults.entries.length} results in ${catDuration.toFixed(2)}ms`);
      expect(catDuration).toBeLessThan(100);

      // Query by tags
      const tagStart = performance.now();
      const tagResults = db.query({ tags: ['bulk'] });
      const tagDuration = performance.now() - tagStart;

      console.log(`Tag query: ${tagResults.entries.length} results in ${tagDuration.toFixed(2)}ms`);
      expect(tagDuration).toBeLessThan(100);
    });

    it('should perform full-text search efficiently', () => {
      const searchTerms = ['bulk', 'content', 'entry', 'additional'];

      for (const term of searchTerms) {
        const start = performance.now();
        const results = db.search(term, 50);
        const duration = performance.now() - start;

        console.log(`FTS "${term}": ${results.entries.length} results in ${duration.toFixed(2)}ms`);
        expect(duration).toBeLessThan(200);
      }
    });

    it('should generate core snapshot efficiently', () => {
      // Add some CORE entries
      for (let i = 0; i < 20; i++) {
        db.addEntry({
          title: `Core Entry ${i}`,
          content: `Important core content ${i}`,
          summary: `Core summary ${i}`,
          category: i % 2 === 0 ? 'architecture' : 'decision',
          priority: Priority.HIGH,
          level: ContextLevel.CORE,
          tags: ['core', 'important'],
          relatedIds: [],
        });
      }

      const start = performance.now();
      const snapshot = db.getCoreContext();
      const duration = performance.now() - start;

      console.log(`Core snapshot: ${snapshot.tokenCount} tokens in ${duration.toFixed(2)}ms`);
      expect(duration).toBeLessThan(500);
    });
  });

  describe('Compression Performance', () => {
    it('should compress large entry sets efficiently', () => {
      const compressor = new SemanticCompressor(500);

      // Create a large set of entries
      const entries: ContextEntry[] = [];
      for (let i = 0; i < 100; i++) {
        entries.push({
          id: `perf-${i}`,
          level: ContextLevel.ACTIVE,
          priority: Priority.MEDIUM,
          title: `Performance Test Entry ${i}`,
          summary: `Summary for entry ${i}`,
          content: `This is the full content for performance test entry ${i}. It includes multiple sentences to simulate real content. The entry discusses various aspects of software development including architecture, patterns, and best practices.`,
          tags: [`tag-${i % 5}`, `group-${Math.floor(i / 10)}`],
          category: 'feature',
          relatedIds: [],
          accessCount: Math.floor(Math.random() * 100),
          lastAccessed: Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000,
          relevanceScore: Math.random(),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }

      const start = performance.now();
      const compressed = compressor.compress(entries);
      const duration = performance.now() - start;

      console.log(`Compression: ${entries.length} entries in ${duration.toFixed(2)}ms`);
      console.log(`Original chars: ~${entries.reduce((s, e) => s + e.content.length, 0)}, Compressed: ${compressed.length}`);

      expect(duration).toBeLessThan(1000);
    });

    it('should generate snapshots efficiently', () => {
      const compressor = new SemanticCompressor(500);

      const entries: ContextEntry[] = [];
      for (let i = 0; i < 50; i++) {
        entries.push({
          id: `snap-${i}`,
          level: i < 10 ? ContextLevel.CORE : ContextLevel.ACTIVE,
          priority: i < 5 ? Priority.CRITICAL : Priority.MEDIUM,
          title: `Snapshot Entry ${i}`,
          summary: `Summary ${i}`,
          content: `Content ${i} with details`,
          tags: [`snap`, `cat-${i % 3}`],
          category: i % 3 === 0 ? 'architecture' : i % 3 === 1 ? 'decision' : 'pattern',
          relatedIds: i > 0 ? [`snap-${i - 1}`] : [],
          accessCount: i,
          lastAccessed: Date.now(),
          relevanceScore: 0.5,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }

      const start = performance.now();
      const snapshot = compressor.generateSnapshot(entries);
      const duration = performance.now() - start;

      console.log(`Snapshot generation: ${duration.toFixed(2)}ms, ${snapshot.tokenCount} tokens`);
      expect(duration).toBeLessThan(500);
    });
  });

  describe('Relevance Scoring Performance', () => {
    it('should rank large entry sets efficiently', () => {
      const scorer = new RelevanceScorer();

      const entries: ContextEntry[] = [];
      for (let i = 0; i < 200; i++) {
        entries.push({
          id: `rank-${i}`,
          level: [ContextLevel.CORE, ContextLevel.ACTIVE, ContextLevel.ARCHIVE][i % 3],
          priority: [Priority.CRITICAL, Priority.HIGH, Priority.MEDIUM, Priority.LOW][i % 4],
          title: `Ranking Entry ${i}`,
          summary: `Summary for ranking ${i}`,
          content: `Content ${i}`,
          tags: [`rank`, `group-${i % 10}`],
          category: 'feature',
          relatedIds: [],
          accessCount: Math.floor(Math.random() * 50),
          lastAccessed: Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000,
          relevanceScore: Math.random(),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }

      const start = performance.now();
      const ranked = scorer.rankEntries(entries);
      const duration = performance.now() - start;

      console.log(`Ranking: ${entries.length} entries in ${duration.toFixed(2)}ms`);
      expect(duration).toBeLessThan(500);
      expect(ranked.length).toBe(entries.length);
    });

    it('should select for core efficiently', () => {
      const scorer = new RelevanceScorer();

      const entries: ContextEntry[] = [];
      for (let i = 0; i < 100; i++) {
        entries.push({
          id: `select-${i}`,
          level: ContextLevel.ACTIVE,
          priority: Priority.MEDIUM,
          title: `Selection Entry ${i}`,
          summary: `Summary ${i} with medium length text`,
          content: `Content ${i}`,
          tags: [`select`],
          category: 'feature',
          relatedIds: [],
          accessCount: i,
          lastAccessed: Date.now(),
          relevanceScore: 0.5 + Math.random() * 0.5,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }

      const start = performance.now();
      const selected = scorer.selectForCore(entries, 500);
      const duration = performance.now() - start;

      console.log(`Core selection: ${selected.length} from ${entries.length} in ${duration.toFixed(2)}ms`);
      expect(duration).toBeLessThan(200);
    });
  });

  describe('Memory Efficiency', () => {
    it('should not leak memory on repeated operations', () => {
      const initialMemory = process.memoryUsage().heapUsed;

      // Perform many operations (without deletes to avoid FTS sync issues)
      for (let round = 0; round < 5; round++) {
        for (let i = 0; i < 10; i++) {
          const entry = db.addEntry({
            title: `Memory Test ${round}-${i}`,
            content: 'X'.repeat(500),
            summary: 'Memory test',
            category: 'feature',
            priority: Priority.LOW,
            level: ContextLevel.ARCHIVE,
            tags: ['memorytest'],
            relatedIds: [],
          });

          db.recordAccess(entry.id);
        }

        // Query operations
        db.query({ limit: 20 });
        db.search('memorytest', 5);
        db.getCoreContext();
      }

      // Force garbage collection if available
      if (global.gc) {
        global.gc();
      }

      const finalMemory = process.memoryUsage().heapUsed;
      const memoryIncrease = (finalMemory - initialMemory) / 1024 / 1024;

      console.log(`Memory increase: ${memoryIncrease.toFixed(2)} MB`);

      // Should not increase by more than 50MB for these operations
      expect(memoryIncrease).toBeLessThan(50);
    });
  });
});
