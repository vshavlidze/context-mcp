/**
 * Unit tests for CLI Commands
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CommandHandler } from '../../src/cli/commands.js';
import { ContextDatabase } from '../../src/storage/database.js';
import { ContextLevel, Priority } from '../../src/core/types.js';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import * as interfaceModule from '../../src/cli/interface.js';

// Mock the UI
vi.mock('../../src/cli/interface.js', async () => {
  const actual = await vi.importActual<typeof interfaceModule>('../../src/cli/interface.js');
  return {
    ...actual,
    ui: {
      printHeader: vi.fn(),
      printWelcome: vi.fn(),
      printBox: vi.fn(),
      printContextCard: vi.fn(),
      printProgress: vi.fn(),
      printSpinner: vi.fn(() => ({ stop: vi.fn() })),
      printSuccess: vi.fn(),
      printError: vi.fn(),
      printWarning: vi.fn(),
      printInfo: vi.fn(),
      printDim: vi.fn(),
      printList: vi.fn(),
      printTable: vi.fn(),
      printStats: vi.fn(),
      printHelp: vi.fn(),
      prompt: vi.fn(),
      confirm: vi.fn(),
      select: vi.fn(),
      close: vi.fn(),
      clear: vi.fn(),
      newLine: vi.fn(),
    },
  };
});

describe('CommandHandler', () => {
  let handler: CommandHandler;
  let db: ContextDatabase;
  let tempDir: string;
  const { ui } = interfaceModule;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'context-mcp-cmd-test-'));
    db = new ContextDatabase(join(tempDir, 'test.db'));
    handler = new CommandHandler(db);
    vi.clearAllMocks();
  });

  afterEach(() => {
    db.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('handleCommand', () => {
    it('should return true for most commands to continue', async () => {
      const result = await handler.handleCommand('/stats');
      expect(result).toBe(true);
    });

    it('should return false for /quit', async () => {
      const result = await handler.handleCommand('/quit');
      expect(result).toBe(false);
    });

    it('should return false for /exit', async () => {
      const result = await handler.handleCommand('/exit');
      expect(result).toBe(false);
    });

    it('should handle /help', async () => {
      await handler.handleCommand('/help');
      expect(ui.printHelp).toHaveBeenCalled();
    });

    it('should handle /clear', async () => {
      await handler.handleCommand('/clear');
      expect(ui.clear).toHaveBeenCalled();
    });

    it('should show error for unknown command', async () => {
      await handler.handleCommand('/unknown');
      expect(ui.printError).toHaveBeenCalledWith(expect.stringContaining('Unknown command'));
    });

    it('should treat non-command input as search', async () => {
      // Add some data first
      db.addEntry({
        title: 'Test Entry',
        content: 'Test content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['test'],
        relatedIds: [],
      });

      await handler.handleCommand('test');
      // Should trigger search flow
      expect(ui.printSpinner).toHaveBeenCalled();
    });
  });

  describe('/get command', () => {
    it('should load and display context', async () => {
      // Add test data
      db.addEntry({
        title: 'Architecture Decision',
        content: 'Using microservices',
        summary: 'Microservices',
        category: 'architecture',
        priority: Priority.HIGH,
        level: ContextLevel.CORE,
        tags: ['arch'],
        relatedIds: [],
      });

      await handler.handleCommand('/get');

      expect(ui.printSpinner).toHaveBeenCalled();
      expect(ui.printInfo).toHaveBeenCalled();
    });
  });

  describe('/add command', () => {
    it('should add new entry with user input', async () => {
      vi.mocked(ui.prompt)
        .mockResolvedValueOnce('Test Title')
        .mockResolvedValueOnce('Test Content')
        .mockResolvedValueOnce('tag1, tag2');
      vi.mocked(ui.select)
        .mockResolvedValueOnce(0) // architecture
        .mockResolvedValueOnce(1) // high priority
        .mockResolvedValueOnce(0); // core level

      await handler.handleCommand('/add');

      expect(ui.printSuccess).toHaveBeenCalled();
      expect(ui.printContextCard).toHaveBeenCalled();
    });

    it('should cancel if title is empty', async () => {
      vi.mocked(ui.prompt).mockResolvedValueOnce('');

      await handler.handleCommand('/add');

      expect(ui.printWarning).toHaveBeenCalledWith(expect.stringContaining('Cancelled'));
    });

    it('should cancel if content is empty', async () => {
      vi.mocked(ui.prompt)
        .mockResolvedValueOnce('Title')
        .mockResolvedValueOnce('');

      await handler.handleCommand('/add');

      expect(ui.printWarning).toHaveBeenCalledWith(expect.stringContaining('Cancelled'));
    });
  });

  describe('/search command', () => {
    beforeEach(() => {
      db.addEntry({
        title: 'Authentication System',
        content: 'JWT authentication with refresh tokens',
        summary: 'JWT auth',
        category: 'security',
        priority: Priority.HIGH,
        level: ContextLevel.CORE,
        tags: ['auth', 'jwt'],
        relatedIds: [],
      });
    });

    it('should search with provided query', async () => {
      await handler.handleCommand('/search JWT');

      expect(ui.printSpinner).toHaveBeenCalled();
      expect(ui.printInfo).toHaveBeenCalled();
    });

    it('should prompt for query if not provided', async () => {
      vi.mocked(ui.prompt).mockResolvedValueOnce('authentication');

      await handler.handleCommand('/search');

      expect(ui.prompt).toHaveBeenCalled();
    });

    it('should show warning for no results', async () => {
      await handler.handleCommand('/search nonexistent123');

      expect(ui.printWarning).toHaveBeenCalledWith(expect.stringContaining('No results'));
    });
  });

  describe('/focus command', () => {
    it('should set focus with user input', async () => {
      vi.mocked(ui.prompt)
        .mockResolvedValueOnce('Working on authentication')
        .mockResolvedValueOnce('auth, security');

      await handler.handleCommand('/focus');

      expect(ui.printSuccess).toHaveBeenCalledWith(expect.stringContaining('Focus set'));
    });

    it('should cancel if task is empty', async () => {
      vi.mocked(ui.prompt).mockResolvedValueOnce('');

      await handler.handleCommand('/focus');

      expect(ui.printWarning).toHaveBeenCalledWith('Cancelled');
    });

    it('should update existing focus', async () => {
      // First focus
      vi.mocked(ui.prompt)
        .mockResolvedValueOnce('First task')
        .mockResolvedValueOnce('module1');

      await handler.handleCommand('/focus');

      // Second focus
      vi.mocked(ui.prompt)
        .mockResolvedValueOnce('Second task')
        .mockResolvedValueOnce('module2');

      await handler.handleCommand('/focus');

      expect(ui.printSuccess).toHaveBeenCalledTimes(2);
    });
  });

  describe('/stats command', () => {
    it('should display statistics', async () => {
      // Add some entries
      db.addEntry({
        title: 'Entry 1',
        content: 'Content 1',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['test'],
        relatedIds: [],
      });

      await handler.handleCommand('/stats');

      expect(ui.printStats).toHaveBeenCalled();
    });
  });

  describe('/list command', () => {
    beforeEach(() => {
      db.addEntry({
        title: 'Core Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'architecture',
        priority: Priority.HIGH,
        level: ContextLevel.CORE,
        tags: [],
        relatedIds: [],
      });

      db.addEntry({
        title: 'Active Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });
    });

    it('should list all entries', async () => {
      await handler.handleCommand('/list');

      expect(ui.printTable).toHaveBeenCalled();
    });

    it('should filter by level', async () => {
      await handler.handleCommand('/list core');

      expect(ui.printTable).toHaveBeenCalled();
    });
  });

  describe('/delete command', () => {
    it('should delete entry with confirmation', async () => {
      const entry = db.addEntry({
        title: 'To Delete',
        content: 'Content',
        summary: 'Summary',
        category: 'bug',
        priority: Priority.LOW,
        level: ContextLevel.ARCHIVE,
        tags: [],
        relatedIds: [],
      });

      vi.mocked(ui.prompt).mockResolvedValueOnce(entry.id);
      vi.mocked(ui.confirm).mockResolvedValueOnce(true);

      await handler.handleCommand('/delete');

      expect(ui.printSuccess).toHaveBeenCalledWith('Entry deleted');
    });

    it('should cancel if not confirmed', async () => {
      const entry = db.addEntry({
        title: 'To Delete',
        content: 'Content',
        summary: 'Summary',
        category: 'bug',
        priority: Priority.LOW,
        level: ContextLevel.ARCHIVE,
        tags: [],
        relatedIds: [],
      });

      vi.mocked(ui.prompt).mockResolvedValueOnce(entry.id);
      vi.mocked(ui.confirm).mockResolvedValueOnce(false);

      await handler.handleCommand('/delete');

      expect(ui.printInfo).toHaveBeenCalledWith('Cancelled');
    });

    it('should show error for non-existent entry', async () => {
      vi.mocked(ui.prompt).mockResolvedValueOnce('nonexistent123');

      await handler.handleCommand('/delete');

      expect(ui.printError).toHaveBeenCalled();
    });
  });

  describe('/export command', () => {
    it('should export to JSON', async () => {
      db.addEntry({
        title: 'Test Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      vi.mocked(ui.select).mockResolvedValueOnce(0); // JSON
      vi.mocked(ui.prompt).mockResolvedValueOnce('test-export');

      await handler.handleCommand('/export');

      expect(ui.printSpinner).toHaveBeenCalled();
      // File export would fail in test environment but spinner should be called
    });

    it('should export to Markdown', async () => {
      db.addEntry({
        title: 'Test Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      vi.mocked(ui.select).mockResolvedValueOnce(1); // Markdown
      vi.mocked(ui.prompt).mockResolvedValueOnce('test-export');

      await handler.handleCommand('/export');

      expect(ui.printSpinner).toHaveBeenCalled();
    });
  });

  describe('/cache command', () => {
    it('should display cache stats', async () => {
      await handler.handleCommand('/cache');

      expect(ui.printBox).toHaveBeenCalledWith(
        'Cache Statistics',
        expect.any(Array),
        'info'
      );
    });

    it('should clear cache', async () => {
      await handler.handleCommand('/cache clear');

      expect(ui.printSuccess).toHaveBeenCalledWith('Cache cleared');
    });

    it('should disable cache', async () => {
      await handler.handleCommand('/cache off');

      expect(ui.printWarning).toHaveBeenCalledWith('Cache disabled');
    });

    it('should enable cache', async () => {
      await handler.handleCommand('/cache on');

      expect(ui.printSuccess).toHaveBeenCalledWith('Cache enabled');
    });
  });

  describe('/telemetry and /perf commands', () => {
    it('should display performance telemetry', async () => {
      await handler.handleCommand('/telemetry');

      expect(ui.printBox).toHaveBeenCalledWith(
        'Performance Telemetry',
        expect.any(Array),
        expect.any(String)
      );
    });

    it('should work with /perf alias', async () => {
      await handler.handleCommand('/perf');

      expect(ui.printBox).toHaveBeenCalledWith(
        'Performance Telemetry',
        expect.any(Array),
        expect.any(String)
      );
    });
  });

  describe('/archive command', () => {
    it('should show archive info and cancel if not confirmed', async () => {
      vi.mocked(ui.confirm).mockResolvedValueOnce(false);

      await handler.handleCommand('/archive');

      expect(ui.printBox).toHaveBeenCalledWith(
        'Auto-Archive',
        expect.any(Array),
        'warning'
      );
      expect(ui.printInfo).toHaveBeenCalledWith('Cancelled');
    });

    it('should run auto-archive when confirmed', async () => {
      vi.mocked(ui.confirm).mockResolvedValueOnce(true);

      await handler.handleCommand('/archive');

      expect(ui.printSpinner).toHaveBeenCalled();
      expect(ui.printInfo).toHaveBeenCalledWith('No entries qualified for archiving');
    });
  });

  describe('/promote command', () => {
    it('should show promote info and cancel if not confirmed', async () => {
      vi.mocked(ui.confirm).mockResolvedValueOnce(false);

      await handler.handleCommand('/promote');

      expect(ui.printBox).toHaveBeenCalledWith(
        'Auto-Promote',
        expect.any(Array),
        'info'
      );
      expect(ui.printInfo).toHaveBeenCalledWith('Cancelled');
    });

    it('should run auto-promote when confirmed', async () => {
      vi.mocked(ui.confirm).mockResolvedValueOnce(true);

      await handler.handleCommand('/promote');

      expect(ui.printSpinner).toHaveBeenCalled();
      expect(ui.printInfo).toHaveBeenCalledWith('No entries qualified for promotion');
    });
  });

  describe('/batch command', () => {
    it('should show help without action', async () => {
      await handler.handleCommand('/batch');

      expect(ui.printBox).toHaveBeenCalledWith(
        'Batch Operations',
        expect.any(Array),
        'info'
      );
    });

    it('should cancel import if no file path', async () => {
      vi.mocked(ui.prompt).mockResolvedValueOnce('');

      await handler.handleCommand('/batch import');

      expect(ui.printWarning).toHaveBeenCalledWith('Cancelled');
    });

    it('should cancel delete if no tag', async () => {
      vi.mocked(ui.prompt).mockResolvedValueOnce('');

      await handler.handleCommand('/batch delete');

      expect(ui.printWarning).toHaveBeenCalledWith('Cancelled');
    });

    it('should warn if no entries found with tag', async () => {
      vi.mocked(ui.prompt).mockResolvedValueOnce('nonexistent-tag');

      await handler.handleCommand('/batch delete');

      expect(ui.printWarning).toHaveBeenCalledWith(expect.stringContaining('No entries found'));
    });

    it('should delete entries with tag when confirmed', async () => {
      // Add entries with tag
      db.addEntry({
        title: 'Tagged Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['delete-me'],
        relatedIds: [],
      });

      vi.mocked(ui.prompt).mockResolvedValueOnce('delete-me');
      vi.mocked(ui.confirm).mockResolvedValueOnce(true);

      await handler.handleCommand('/batch delete');

      expect(ui.printSuccess).toHaveBeenCalledWith(expect.stringContaining('Deleted'));
    });
  });

  describe('/health command', () => {
    it('should display system health', async () => {
      await handler.handleCommand('/health');

      expect(ui.printBox).toHaveBeenCalledWith(
        'System Health',
        expect.any(Array),
        expect.any(String)
      );
    });
  });

  describe('/diff command', () => {
    it('should show changes since last hour by default', async () => {
      await handler.handleCommand('/diff');

      expect(ui.printBox).toHaveBeenCalledWith(
        expect.stringContaining('Changes Since'),
        expect.any(Array),
        'info'
      );
    });

    it('should show changes since specific timestamp', async () => {
      const timestamp = Date.now() - 1000;

      // Add entry after timestamp
      db.addEntry({
        title: 'New Entry',
        content: 'Content',
        summary: 'Summary',
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: [],
        relatedIds: [],
      });

      await handler.handleCommand(`/diff ${timestamp}`);

      expect(ui.printBox).toHaveBeenCalled();
      expect(ui.printList).toHaveBeenCalledWith(
        'Added',  // Uses t().diff.added
        expect.any(Array)
      );
    });

    it('should show error for invalid timestamp', async () => {
      await handler.handleCommand('/diff invalid-date-format');

      expect(ui.printError).toHaveBeenCalledWith(expect.stringContaining('Invalid timestamp'));
    });
  });
});
