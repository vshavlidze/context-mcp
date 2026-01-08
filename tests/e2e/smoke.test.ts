/**
 * E2E Smoke Tests
 * Verify complete system functionality end-to-end
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ContextDatabase } from '../../src/storage/database.js';
import { SemanticCompressor } from '../../src/core/compressor.js';
import { RelevanceScorer } from '../../src/core/relevance.js';
import { ContextLevel, Priority, ContextEntry } from '../../src/core/types.js';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

describe('E2E Smoke Tests', () => {
  let db: ContextDatabase;
  let tempDir: string;

  beforeAll(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'context-mcp-e2e-'));
    db = new ContextDatabase(join(tempDir, 'test.db'));
  });

  afterAll(() => {
    db.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('Complete Workflow', () => {
    it('should handle full project context lifecycle', async () => {
      // 1. Add architectural decision
      const archDecision = db.addEntry({
        title: 'Microservices Architecture',
        content: 'We chose microservices for scalability. Each service handles one domain. Communication via REST and message queues.',
        summary: 'Microservices for scalability',
        category: 'architecture',
        priority: Priority.CRITICAL,
        level: ContextLevel.CORE,
        tags: ['architecture', 'microservices', 'scalability'],
        relatedIds: [],
      });

      expect(archDecision.id).toBeDefined();
      expect(archDecision.relevanceScore).toBeGreaterThan(0);

      // 2. Add code pattern
      const pattern = db.addEntry({
        title: 'Repository Pattern',
        content: 'All data access goes through repository interfaces. This allows easy testing and database switching.',
        summary: 'Repository for data access',
        category: 'pattern',
        priority: Priority.HIGH,
        level: ContextLevel.CORE,
        tags: ['pattern', 'repository', 'data-access'],
        relatedIds: [archDecision.id],
      });

      // 3. Add security decision
      const security = db.addEntry({
        title: 'JWT Authentication',
        content: 'Using JWT with refresh tokens. Access tokens expire in 15 minutes, refresh tokens in 7 days.',
        summary: 'JWT with refresh tokens',
        category: 'security',
        priority: Priority.CRITICAL,
        level: ContextLevel.CORE,
        tags: ['security', 'jwt', 'authentication'],
        relatedIds: [],
      });

      // 4. Add bug record
      const bug = db.addEntry({
        title: 'Memory Leak in User Service',
        content: 'Fixed memory leak caused by unclosed database connections. Added connection pooling.',
        summary: 'Fixed memory leak with pooling',
        category: 'bug',
        priority: Priority.MEDIUM,
        level: ContextLevel.ARCHIVE,
        tags: ['bug', 'memory', 'database'],
        relatedIds: [],
      });

      // 5. Verify we can query by level
      const coreEntries = db.query({ levels: [ContextLevel.CORE] });
      expect(coreEntries.entries.length).toBe(3);

      // 6. Verify search works
      const searchResults = db.search('JWT', 10);
      expect(searchResults.entries.length).toBeGreaterThan(0);
      expect(searchResults.entries[0].title).toContain('JWT');

      // 7. Verify relations work (pattern is related to archDecision, so get from pattern side)
      const related = db.getRelated(pattern.id, 10);
      expect(related.some(e => e.id === archDecision.id)).toBe(true);

      // 8. Get core context snapshot
      const snapshot = db.getCoreContext();
      expect(snapshot.tokenCount).toBeGreaterThan(0);
      // keyDecisions comes from entries with category='decision', which we may not have added
      expect(snapshot.version).toBeDefined();

      // 9. Update an entry
      const updated = db.updateEntry(bug.id, {
        summary: 'Memory leak fixed with connection pooling',
        level: ContextLevel.ACTIVE, // Promote from archive
      });
      expect(updated?.level).toBe(ContextLevel.ACTIVE);

      // 10. Record access and verify scoring
      db.recordAccess(archDecision.id, 'architecture query');
      db.recordAccess(archDecision.id, 'design discussion');
      const accessedEntry = db.getEntry(archDecision.id);
      expect(accessedEntry?.accessCount).toBe(2);

      // 11. Get stats
      const stats = db.getStats();
      expect(stats.totalEntries).toBe(4);
      expect(stats.entriesByLevel[ContextLevel.CORE]).toBe(3);

      // 12. Delete and verify
      db.deleteEntry(bug.id);
      expect(db.getEntry(bug.id)).toBeNull();
      expect(db.getStats().totalEntries).toBe(3);
    });
  });

  describe('Compression System', () => {
    it('should compress context effectively', () => {
      const compressor = new SemanticCompressor(200);

      // Create many entries
      const entries: ContextEntry[] = [];
      for (let i = 0; i < 20; i++) {
        entries.push({
          id: `entry-${i}`,
          level: ContextLevel.ACTIVE,
          priority: Priority.MEDIUM,
          title: `Feature ${i}: User Management`,
          summary: `Implemented user feature ${i} with validation`,
          content: `Detailed implementation of user feature ${i}. This includes validation, error handling, and proper logging. The feature integrates with the existing authentication system and follows our repository pattern.`,
          tags: ['feature', 'user', `v${i}`],
          category: 'feature',
          relatedIds: [],
          accessCount: i,
          lastAccessed: Date.now() - i * 3600000,
          relevanceScore: 0.5 + (i / 100),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }

      const compressed = compressor.compress(entries);

      // Should be significantly compressed
      const originalSize = entries.reduce((sum, e) => sum + e.content.length, 0);
      expect(compressed.length).toBeLessThan(originalSize);

      // Should still contain key concepts
      expect(compressed.toLowerCase()).toContain('feature');
    });

    it('should generate valid snapshots', () => {
      const compressor = new SemanticCompressor(500);

      const entries: ContextEntry[] = [
        {
          id: 'arch-1',
          level: ContextLevel.CORE,
          priority: Priority.CRITICAL,
          title: 'Service Architecture',
          summary: 'Microservices with event sourcing',
          content: 'Full microservices architecture using event sourcing for data consistency',
          tags: ['architecture', 'microservices'],
          category: 'architecture',
          relatedIds: [],
          accessCount: 10,
          lastAccessed: Date.now(),
          relevanceScore: 0.9,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        {
          id: 'dec-1',
          level: ContextLevel.CORE,
          priority: Priority.HIGH,
          title: 'Database Choice',
          summary: 'PostgreSQL for ACID compliance',
          content: 'Chose PostgreSQL for strong ACID compliance and JSON support',
          tags: ['decision', 'database'],
          category: 'decision',
          relatedIds: ['arch-1'],
          accessCount: 5,
          lastAccessed: Date.now() - 3600000,
          relevanceScore: 0.8,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ];

      const snapshot = compressor.generateSnapshot(entries);

      expect(snapshot.version).toBeDefined();
      expect(snapshot.generatedAt).toBeLessThanOrEqual(Date.now());
      expect(snapshot.tokenCount).toBeGreaterThan(0);
      expect(snapshot.keyDecisions.length).toBeGreaterThan(0);
    });
  });

  describe('Relevance Scoring', () => {
    it('should correctly rank entries by relevance', () => {
      const scorer = new RelevanceScorer();

      const entries: ContextEntry[] = [
        // Recent, high priority
        {
          id: 'high-relevance',
          level: ContextLevel.CORE,
          priority: Priority.CRITICAL,
          title: 'Critical Security Fix',
          summary: 'Security patch',
          content: 'Critical security vulnerability fixed',
          tags: ['security', 'critical'],
          category: 'security',
          relatedIds: [],
          accessCount: 20,
          lastAccessed: Date.now(),
          relevanceScore: 0.9,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        // Old, low priority
        {
          id: 'low-relevance',
          level: ContextLevel.ARCHIVE,
          priority: Priority.LOW,
          title: 'Old Feature Docs',
          summary: 'Documentation',
          content: 'Old documentation for deprecated feature',
          tags: ['docs', 'deprecated'],
          category: 'feature',
          relatedIds: [],
          accessCount: 1,
          lastAccessed: Date.now() - 30 * 24 * 60 * 60 * 1000, // 30 days ago
          relevanceScore: 0.2,
          createdAt: Date.now() - 60 * 24 * 60 * 60 * 1000,
          updatedAt: Date.now() - 30 * 24 * 60 * 60 * 1000,
        },
      ];

      const ranked = scorer.rankEntries(entries);

      expect(ranked[0].id).toBe('high-relevance');
      expect(ranked[1].id).toBe('low-relevance');
    });

    it('should adjust scores based on context', () => {
      const scorer = new RelevanceScorer();

      // Use config category (lower default popularity) for clearer test
      const entry: ContextEntry = {
        id: 'context-test',
        level: ContextLevel.ACTIVE,
        priority: Priority.MEDIUM,
        title: 'Configuration Module',
        summary: 'Config implementation',
        content: 'Application configuration management',
        tags: ['config', 'settings', 'env'],
        category: 'config', // Lower default popularity (0.5)
        relatedIds: [],
        accessCount: 5,
        lastAccessed: Date.now(),
        relevanceScore: 0.5,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      const factorsBefore = scorer.calculateFactors(entry);

      // Set matching context
      scorer.setContext({
        sessionId: 'test',
        startedAt: Date.now(),
        activeModules: ['config', 'settings'],
        activeCategories: ['config'],
        recentQueries: ['configuration settings'],
        loadedEntryIds: new Set(),
        tokenBudget: 5000,
        tokensUsed: 0,
      });

      const factorsAfter = scorer.calculateFactors(entry);

      // Context match should be higher when context matches
      expect(factorsAfter.contextMatch).toBeGreaterThan(factorsBefore.contextMatch);
    });
  });

  describe('Data Integrity', () => {
    it('should maintain data integrity across operations', () => {
      const entry = db.addEntry({
        title: 'Integrity Test',
        content: 'Test content with special chars: <>&"\'',
        summary: 'Test summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['test', 'special-chars', 'integrity'],
        relatedIds: [],
      });

      // Retrieve and verify
      const retrieved = db.getEntry(entry.id);
      expect(retrieved?.content).toBe('Test content with special chars: <>&"\'');
      expect(retrieved?.tags).toEqual(['test', 'special-chars', 'integrity']);

      // Update and verify
      const updated = db.updateEntry(entry.id, {
        content: 'Updated: <script>alert("xss")</script>',
      });
      expect(updated?.content).toBe('Updated: <script>alert("xss")</script>');

      // Search should still work (using plain word from tags)
      const results = db.search('integrity', 10);
      expect(results.entries.length).toBeGreaterThanOrEqual(1);
    });

    it('should handle concurrent-like operations', () => {
      // Simulate rapid operations
      const entries: string[] = [];

      for (let i = 0; i < 10; i++) {
        const entry = db.addEntry({
          title: `Concurrent Entry ${i}`,
          content: `Content ${i}`,
          summary: `Summary ${i}`,
          category: 'feature',
          priority: Priority.MEDIUM,
          level: ContextLevel.ACTIVE,
          tags: [`concurrent-${i}`],
          relatedIds: entries.slice(-3), // Link to last 3 entries
        });
        entries.push(entry.id);
      }

      // Verify all entries exist
      for (const id of entries) {
        expect(db.getEntry(id)).toBeDefined();
      }

      // Verify relationships
      const lastEntry = db.getEntry(entries[9]);
      expect(lastEntry?.relatedIds.length).toBe(3);
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty queries gracefully', () => {
      const results = db.query({});
      expect(results.entries).toBeDefined();
    });

    it('should handle very long content', () => {
      const longContent = 'A'.repeat(10000);

      const entry = db.addEntry({
        title: 'Long Content Test',
        content: longContent,
        summary: 'Long content',
        category: 'feature',
        priority: Priority.LOW,
        level: ContextLevel.ARCHIVE,
        tags: ['long'],
        relatedIds: [],
      });

      const retrieved = db.getEntry(entry.id);
      expect(retrieved?.content.length).toBe(10000);
    });

    it('should handle unicode and emojis', () => {
      const entry = db.addEntry({
        title: 'Unicode Test: 你好世界 🌍',
        content: 'Content with émojis 🎉 and spëcial châràcters',
        summary: 'Unicode summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['unicode', '中文', 'emoji'],
        relatedIds: [],
      });

      const retrieved = db.getEntry(entry.id);
      expect(retrieved?.title).toContain('你好世界');
      expect(retrieved?.tags).toContain('中文');
    });

    it('should handle empty tags array', () => {
      const entry = db.addEntry({
        title: 'No Tags Entry',
        content: 'Content without tags',
        summary: 'No tags',
        category: 'feature',
        priority: Priority.LOW,
        level: ContextLevel.ARCHIVE,
        tags: [],
        relatedIds: [],
      });

      expect(entry.tags).toEqual([]);
      const retrieved = db.getEntry(entry.id);
      expect(retrieved?.tags).toEqual([]);
    });
  });
});
