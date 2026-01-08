/**
 * Unit tests for CLI Interface
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ClaudeStyleUI, colors, chars } from '../../src/cli/interface.js';

describe('ClaudeStyleUI', () => {
  let ui: ClaudeStyleUI;
  let consoleSpy: ReturnType<typeof vi.spyOn>;
  let stdoutSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    ui = new ClaudeStyleUI();
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    ui.close();
    consoleSpy.mockRestore();
    stdoutSpy.mockRestore();
  });

  describe('printHeader', () => {
    it('should print ASCII art header', () => {
      ui.printHeader();

      expect(consoleSpy).toHaveBeenCalled();
      const output = consoleSpy.mock.calls.map(c => c[0]).join('\n');
      // ASCII art spells CONTEXT using box characters
      expect(output).toContain('██████╗');
    });
  });

  describe('printWelcome', () => {
    it('should print welcome message with help hint', () => {
      ui.printWelcome();

      const output = consoleSpy.mock.calls.map(c => c[0]).join('\n');
      expect(output).toContain('Welcome');
      expect(output).toContain('/help');
    });
  });

  describe('printBox', () => {
    it('should print a box with title and content', () => {
      ui.printBox('Test Title', ['Line 1', 'Line 2'], 'info');

      const output = consoleSpy.mock.calls.map(c => c[0]).join('\n');
      expect(output).toContain('Test Title');
      expect(output).toContain('Line 1');
      expect(output).toContain('Line 2');
    });

    it('should use correct color for different styles', () => {
      ui.printBox('Success', ['Content'], 'success');
      ui.printBox('Error', ['Content'], 'error');
      ui.printBox('Warning', ['Content'], 'warning');

      expect(consoleSpy).toHaveBeenCalled();
    });
  });

  describe('printContextCard', () => {
    it('should print a formatted context card', () => {
      ui.printContextCard({
        id: 'test-id-123',
        title: 'Test Entry',
        category: 'architecture',
        level: 'CORE',
        summary: 'Test summary here',
        tags: ['test', 'tag'],
      });

      const output = consoleSpy.mock.calls.map(c => c[0]).join('\n');
      expect(output).toContain('Test Entry');
      expect(output).toContain('CORE');
      expect(output).toContain('architecture');
      expect(output).toContain('#test');
    });
  });

  describe('printProgress', () => {
    it('should print progress bar', () => {
      ui.printProgress('Loading', 50, 100);

      expect(stdoutSpy).toHaveBeenCalled();
      const output = stdoutSpy.mock.calls.map(c => c[0]).join('');
      expect(output).toContain('50%');
    });

    it('should show 100% when complete', () => {
      ui.printProgress('Done', 100, 100);

      const output = stdoutSpy.mock.calls.map(c => c[0]).join('');
      expect(output).toContain('100%');
    });
  });

  describe('printSpinner', () => {
    it('should return stop function', () => {
      const spinner = ui.printSpinner('Loading');

      expect(spinner).toHaveProperty('stop');
      expect(typeof spinner.stop).toBe('function');

      spinner.stop(true);
    });

    it('should print success icon when stopped with true', () => {
      vi.useFakeTimers();

      const spinner = ui.printSpinner('Task');
      vi.advanceTimersByTime(100);
      spinner.stop(true);

      const output = stdoutSpy.mock.calls.map(c => c[0]).join('');
      expect(output).toContain(chars.check);

      vi.useRealTimers();
    });

    it('should print error icon when stopped with false', () => {
      vi.useFakeTimers();

      const spinner = ui.printSpinner('Task');
      vi.advanceTimersByTime(100);
      spinner.stop(false);

      const output = stdoutSpy.mock.calls.map(c => c[0]).join('');
      expect(output).toContain(chars.cross);

      vi.useRealTimers();
    });
  });

  describe('message functions', () => {
    it('printSuccess should print with check mark', () => {
      ui.printSuccess('Success message');

      const output = consoleSpy.mock.calls[0][0];
      expect(output).toContain(chars.check);
      expect(output).toContain('Success message');
    });

    it('printError should print with cross mark', () => {
      ui.printError('Error message');

      const output = consoleSpy.mock.calls[0][0];
      expect(output).toContain(chars.cross);
      expect(output).toContain('Error message');
    });

    it('printWarning should print with star', () => {
      ui.printWarning('Warning message');

      const output = consoleSpy.mock.calls[0][0];
      expect(output).toContain(chars.star);
      expect(output).toContain('Warning message');
    });

    it('printInfo should print with bullet', () => {
      ui.printInfo('Info message');

      const output = consoleSpy.mock.calls[0][0];
      expect(output).toContain(chars.bullet);
      expect(output).toContain('Info message');
    });

    it('printDim should print with dim color', () => {
      ui.printDim('Dim message');

      const output = consoleSpy.mock.calls[0][0];
      expect(output).toContain('Dim message');
      expect(output).toContain(colors.dim);
    });
  });

  describe('printList', () => {
    it('should print a titled list', () => {
      ui.printList('My List', ['Item 1', 'Item 2', 'Item 3']);

      const output = consoleSpy.mock.calls.map(c => c[0]).join('\n');
      expect(output).toContain('My List');
      expect(output).toContain('Item 1');
      expect(output).toContain('Item 2');
      expect(output).toContain('Item 3');
      expect(output).toContain(chars.arrow);
    });
  });

  describe('printTable', () => {
    it('should print a formatted table', () => {
      ui.printTable(
        ['Name', 'Value'],
        [
          ['Row 1', '100'],
          ['Row 2', '200'],
        ]
      );

      const output = consoleSpy.mock.calls.map(c => c[0]).join('\n');
      expect(output).toContain('Name');
      expect(output).toContain('Value');
      expect(output).toContain('Row 1');
      expect(output).toContain('100');
    });
  });

  describe('printStats', () => {
    it('should print formatted statistics', () => {
      ui.printStats({
        totalEntries: 100,
        coreEntries: 10,
        activeEntries: 30,
        archiveEntries: 60,
        totalTokens: 50000,
        coreTokens: 500,
        compressionRatio: 0.01,
      });

      const output = consoleSpy.mock.calls.map(c => c[0]).join('\n');
      expect(output).toContain('Statistics');
      expect(output).toContain('CORE');
      expect(output).toContain('10');
      expect(output).toContain('30');
      expect(output).toContain('60');
    });
  });

  describe('printHelp', () => {
    it('should print help menu with commands', () => {
      ui.printHelp();

      const output = consoleSpy.mock.calls.map(c => c[0]).join('\n');
      expect(output).toContain('/get');
      expect(output).toContain('/add');
      expect(output).toContain('/search');
      expect(output).toContain('/quit');
    });
  });

  describe('clear', () => {
    it('should clear the console', () => {
      const clearSpy = vi.spyOn(console, 'clear').mockImplementation(() => {});

      ui.clear();

      expect(clearSpy).toHaveBeenCalled();
      clearSpy.mockRestore();
    });
  });

  describe('newLine', () => {
    it('should print empty line', () => {
      ui.newLine();

      expect(consoleSpy).toHaveBeenCalledWith('');
    });
  });
});

describe('colors', () => {
  it('should export color codes', () => {
    expect(colors.primary).toBeDefined();
    expect(colors.success).toBeDefined();
    expect(colors.error).toBeDefined();
    expect(colors.warning).toBeDefined();
    expect(colors.reset).toBeDefined();
  });
});

describe('chars', () => {
  it('should export unicode characters', () => {
    expect(chars.bullet).toBe('●');
    expect(chars.arrow).toBe('→');
    expect(chars.check).toBe('✓');
    expect(chars.cross).toBe('✗');
  });
});
