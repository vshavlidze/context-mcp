/**
 * Security Tests
 * Verify system handles malicious input safely
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ContextDatabase } from '../../src/storage/database.js';
import { ContextLevel, Priority } from '../../src/core/types.js';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

describe('Security Tests', () => {
  let db: ContextDatabase;
  let tempDir: string;

  beforeAll(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'context-mcp-sec-'));
    db = new ContextDatabase(join(tempDir, 'test.db'));
  });

  afterAll(() => {
    db.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('SQL Injection Prevention', () => {
    it('should handle SQL injection in title', () => {
      const maliciousTitle = "Test'; DROP TABLE context_entries; --";

      const entry = db.addEntry({
        title: maliciousTitle,
        content: 'Normal content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['test'],
        relatedIds: [],
      });

      // Entry should be created with the literal string
      expect(entry.title).toBe(maliciousTitle);

      // Table should still exist
      const stats = db.getStats();
      expect(stats.totalEntries).toBeGreaterThan(0);

      // Should be retrievable
      const retrieved = db.getEntry(entry.id);
      expect(retrieved?.title).toBe(maliciousTitle);
    });

    it('should handle SQL injection in content', () => {
      const maliciousContent = "Content'); DELETE FROM context_entries WHERE '1'='1";

      const entry = db.addEntry({
        title: 'SQL Injection Test',
        content: maliciousContent,
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['security'],
        relatedIds: [],
      });

      expect(entry.content).toBe(maliciousContent);
    });

    it('should handle SQL injection in tags', () => {
      const maliciousTags = ["tag1'); DROP TABLE--", "normal-tag"];

      const entry = db.addEntry({
        title: 'Tag Injection Test',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: maliciousTags,
        relatedIds: [],
      });

      expect(entry.tags).toEqual(maliciousTags);
    });

    it('should handle SQL injection in search queries', () => {
      // Add a normal entry first
      db.addEntry({
        title: 'Normal Entry',
        content: 'Normal content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['normal'],
        relatedIds: [],
      });

      const maliciousQuery = "test' OR '1'='1' --";

      // Should not throw - uses sanitized query or fallback
      const result = db.search(maliciousQuery, 10);
      expect(result).toBeDefined();
      expect(Array.isArray(result.entries)).toBe(true);

      // Should handle UNION injection attempts
      const unionQuery = "test' UNION SELECT * FROM sqlite_master --";
      const unionResult = db.search(unionQuery, 10);
      expect(unionResult).toBeDefined();
      expect(Array.isArray(unionResult.entries)).toBe(true);
    });

    it('should handle SQL injection in query filters', () => {
      const maliciousCategory = "feature' OR '1'='1" as any;

      // This should either throw or return empty, but not expose data
      try {
        const results = db.query({ categories: [maliciousCategory] });
        // If it doesn't throw, results should be empty or filtered
        expect(results.entries.every(e => e.category === maliciousCategory)).toBe(true);
      } catch (e) {
        // Throwing is also acceptable behavior
        expect(e).toBeDefined();
      }
    });
  });

  describe('XSS Prevention', () => {
    it('should store XSS payloads as plain text', () => {
      const xssPayloads = [
        '<script>alert("xss")</script>',
        '<img src=x onerror=alert("xss")>',
        '<svg onload=alert("xss")>',
        'javascript:alert("xss")',
        '<iframe src="javascript:alert(\'xss\')">',
        '<body onload=alert("xss")>',
      ];

      for (const payload of xssPayloads) {
        const entry = db.addEntry({
          title: `XSS Test: ${payload.slice(0, 20)}`,
          content: payload,
          summary: payload,
          category: 'security',
          priority: Priority.LOW,
          level: ContextLevel.ARCHIVE,
          tags: ['xss-test'],
          relatedIds: [],
        });

        const retrieved = db.getEntry(entry.id);

        // Content should be stored as-is, not executed
        expect(retrieved?.content).toBe(payload);
        expect(retrieved?.summary).toBe(payload);
      }
    });
  });

  describe('Path Traversal Prevention', () => {
    it('should handle path traversal in content', () => {
      const pathTraversalPayloads = [
        '../../../etc/passwd',
        '..\\..\\..\\windows\\system32\\config\\sam',
        '/etc/shadow',
        'file:///etc/passwd',
        '....//....//....//etc/passwd',
      ];

      for (const payload of pathTraversalPayloads) {
        const entry = db.addEntry({
          title: 'Path Traversal Test',
          content: payload,
          summary: 'Summary',
          category: 'feature',
          priority: Priority.LOW,
          level: ContextLevel.ARCHIVE,
          tags: ['path-test'],
          relatedIds: [],
        });

        // Should store as plain text
        expect(entry.content).toBe(payload);
      }
    });
  });

  describe('Input Validation', () => {
    it('should handle extremely long strings', () => {
      const veryLongString = 'A'.repeat(100000);

      const entry = db.addEntry({
        title: veryLongString.slice(0, 1000), // Reasonable title
        content: veryLongString,
        summary: 'Long content test',
        category: 'feature',
        priority: Priority.LOW,
        level: ContextLevel.ARCHIVE,
        tags: ['long'],
        relatedIds: [],
      });

      expect(entry.content.length).toBe(100000);
    });

    it('should handle null bytes in strings', () => {
      const nullByteString = 'test\x00null\x00byte';

      const entry = db.addEntry({
        title: nullByteString,
        content: nullByteString,
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['null-test'],
        relatedIds: [],
      });

      // Should handle null bytes gracefully
      expect(entry).toBeDefined();
    });

    it('should handle special unicode characters', () => {
      const unicodePayloads = [
        '\u0000', // Null
        '\u200B', // Zero-width space
        '\u202E', // Right-to-left override
        '\uFEFF', // BOM
        '\u2028', // Line separator
        '\u2029', // Paragraph separator
      ];

      for (const payload of unicodePayloads) {
        const entry = db.addEntry({
          title: `Unicode: ${payload}test`,
          content: `Content with ${payload} unicode`,
          summary: 'Summary',
          category: 'feature',
          priority: Priority.LOW,
          level: ContextLevel.ARCHIVE,
          tags: ['unicode'],
          relatedIds: [],
        });

        expect(entry).toBeDefined();
      }
    });

    it('should handle format string attacks', () => {
      const formatStrings = [
        '%s%s%s%s%s%s%s%s%s%s',
        '%n%n%n%n%n%n%n%n%n%n',
        '%x%x%x%x%x%x%x%x%x%x',
        '${7*7}',
        '{{7*7}}',
        '#{7*7}',
      ];

      for (const payload of formatStrings) {
        const entry = db.addEntry({
          title: payload,
          content: payload,
          summary: 'Summary',
          category: 'feature',
          priority: Priority.LOW,
          level: ContextLevel.ARCHIVE,
          tags: ['format-test'],
          relatedIds: [],
        });

        // Should store as literal string
        expect(entry.title).toBe(payload);
      }
    });
  });

  describe('ID Handling', () => {
    it('should reject invalid IDs in getEntry', () => {
      const invalidIds = [
        '',
        null as any,
        undefined as any,
        '../../../etc/passwd',
        '<script>alert(1)</script>',
        "'; DROP TABLE--",
      ];

      for (const invalidId of invalidIds) {
        if (invalidId === null || invalidId === undefined) {
          // These might throw or return null
          try {
            const result = db.getEntry(invalidId);
            expect(result).toBeNull();
          } catch {
            // Throwing is acceptable
          }
        } else {
          const result = db.getEntry(invalidId);
          expect(result).toBeNull();
        }
      }
    });

    it('should handle ID injection in update', () => {
      const entry = db.addEntry({
        title: 'Target Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      // Try to update with malicious ID
      const maliciousId = `${entry.id}' OR '1'='1`;
      const result = db.updateEntry(maliciousId, { title: 'Hacked' });

      // Should not find the entry (malicious ID doesn't match)
      expect(result).toBeNull();

      // Original entry should be unchanged
      const original = db.getEntry(entry.id);
      expect(original?.title).toBe('Target Entry');
    });
  });

  describe('Related IDs Handling', () => {
    it('should not follow malicious related IDs', () => {
      const entry = db.addEntry({
        title: 'Entry with bad relations',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [
          "'; DROP TABLE context_entries; --",
          '../../../etc/passwd',
          'nonexistent-id',
        ],
      });

      // Getting related should not crash or execute injections
      const related = db.getRelated(entry.id, 10);

      // Should return empty or only valid related entries
      expect(Array.isArray(related)).toBe(true);
    });
  });

  describe('Category Validation', () => {
    it('should handle invalid categories', () => {
      // TypeScript would catch this, but runtime should handle it
      const entry = db.addEntry({
        title: 'Invalid Category',
        content: 'Content',
        summary: 'Summary',
        category: 'malicious_category' as any,
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      // Should store but might not be queryable by valid categories
      expect(entry).toBeDefined();
    });
  });
});
