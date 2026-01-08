/**
 * CLI Commands for Context-MCP
 * Interactive command handlers with i18n support
 */

import { ContextDatabase } from '../storage/database.js';
import { ContextLevel, Priority, ContextCategory } from '../core/types.js';
import { ui, colors, chars, BACK, CANCEL, NavigationResult } from './interface.js';
import { t, interpolate, getLanguage } from './i18n.js';
import { Telemetry, getTelemetry } from '../core/telemetry.js';
import { writeFileSync, readFileSync, existsSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Helper to check if result is navigation
function isNavigation(result: any): result is NavigationResult {
  return result === BACK || result === CANCEL;
}

export class CommandHandler {
  private db: ContextDatabase;

  constructor(db: ContextDatabase) {
    this.db = db;
  }

  async handleCommand(input: string): Promise<boolean> {
    const [command, ...args] = input.trim().split(/\s+/);

    switch (command.toLowerCase()) {
      case '/get':
      case '/context':
        await this.handleGet();
        break;

      case '/add':
        await this.handleAdd();
        break;

      case '/search':
        await this.handleSearch(args.join(' '));
        break;

      case '/focus':
        await this.handleFocus();
        break;

      case '/stats':
        this.handleStats();
        break;

      case '/export':
        await this.handleExport();
        break;

      case '/list':
        await this.handleList(args[0]);
        break;

      case '/delete':
        await this.handleDelete(args[0]);
        break;

      case '/cache':
        this.handleCache(args[0]);
        break;

      case '/telemetry':
      case '/perf':
        this.handleTelemetry();
        break;

      case '/archive':
        await this.handleAutoArchive();
        break;

      case '/promote':
        await this.handleAutoPromote();
        break;

      case '/batch':
        await this.handleBatch(args[0]);
        break;

      case '/health':
        this.handleHealth();
        break;

      case '/diff':
        await this.handleDiff(args[0]);
        break;

      case '/import':
        await this.handleImport();
        break;

      case '/prompts':
        await this.handlePrompts();
        break;

      case '/lang':
        await this.handleLang();
        break;

      case '/clear':
        ui.clear();
        ui.printHeader();
        break;

      case '/help':
        ui.printHelp();
        break;

      case '/quit':
      case '/exit':
        ui.printInfo(t().goodbye);
        return false;

      default:
        if (command.startsWith('/')) {
          ui.printError(`${t().errors.unknownCommand}: ${command}`);
          ui.printDim(t().errors.helpHint);
        } else {
          // Treat as search query
          await this.handleSearch(input);
        }
    }

    return true;
  }

  async handleGet(): Promise<void> {
    const spinner = ui.printSpinner('Loading context...');

    try {
      const coreSnapshot = this.db.getCoreContext();

      spinner.stop(true);
      ui.newLine();

      // Print architecture
      if (coreSnapshot.architecture) {
        ui.printBox('Architecture', coreSnapshot.architecture.split('\n'), 'info');
      }

      // Print patterns
      if (coreSnapshot.patterns) {
        ui.printBox('Patterns', coreSnapshot.patterns.split('\n'), 'success');
      }

      // Print key decisions
      if (coreSnapshot.keyDecisions.length > 0) {
        ui.printList('Key Decisions', coreSnapshot.keyDecisions.map(d =>
          `${colors.bold}${d.what}${colors.reset} ${colors.dim}[${d.impact}]${colors.reset}: ${d.why}`
        ));
      }

      // Print current focus
      ui.printInfo(`Current focus: ${coreSnapshot.currentFocus}`);
      ui.printDim(`Token usage: ~${coreSnapshot.tokenCount} tokens`);

    } catch (error) {
      spinner.stop(false);
      ui.printError(`Failed to load context: ${error}`);
    }
  }

  async handleAdd(): Promise<void> {
    ui.newLine();
    ui.printBox(t().add.title, [t().add.title], 'info');

    const titleResult = await ui.prompt(t().add.titlePrompt);
    if (isNavigation(titleResult) || !titleResult) {
      ui.printWarning(t().add.titleRequired);
      return;
    }
    const title = titleResult as string;

    const contentResult = await ui.prompt(t().add.contentPrompt);
    if (isNavigation(contentResult) || !contentResult) {
      ui.printWarning(t().add.contentRequired);
      return;
    }
    const content = contentResult as string;

    const categoryOptions = Object.values(t().categories);
    const categoryResult = await ui.select(t().add.categoryPrompt, categoryOptions);
    if (isNavigation(categoryResult)) {
      ui.printWarning(t().cancelled);
      return;
    }
    const categoryIndex = categoryResult as number;

    const categories: ContextCategory[] = [
      'architecture', 'pattern', 'decision', 'api', 'dependency',
      'bug', 'feature', 'config', 'security', 'performance'
    ];

    const priorityOptions = Object.values(t().priorities);
    const priorityResult = await ui.select(t().add.priorityPrompt, priorityOptions);
    if (isNavigation(priorityResult)) {
      ui.printWarning(t().cancelled);
      return;
    }
    const priorityIndex = priorityResult as number;

    const priorities: Priority[] = [
      Priority.CRITICAL, Priority.HIGH, Priority.MEDIUM, Priority.LOW
    ];

    const levelOptions = Object.values(t().levels);
    const levelResult = await ui.select(t().add.levelPrompt, levelOptions);
    if (isNavigation(levelResult)) {
      ui.printWarning(t().cancelled);
      return;
    }
    const levelIndex = levelResult as number;

    const levels: ContextLevel[] = [
      ContextLevel.CORE, ContextLevel.ACTIVE, ContextLevel.ARCHIVE
    ];

    const tagsResult = await ui.prompt(t().add.tagsPrompt, '');
    const tagsInput = isNavigation(tagsResult) ? '' : tagsResult as string;
    const tags = tagsInput ? tagsInput.split(',').map((tag: string) => tag.trim()) : [];

    const spinner = ui.printSpinner(getLanguage() === 'ru' ? 'Добавляю контекст...' : 'Adding context...');

    try {
      const entry = this.db.addEntry({
        title,
        content,
        summary: content.slice(0, 200),
        category: categories[categoryIndex],
        priority: priorities[priorityIndex],
        level: levels[levelIndex],
        tags,
        relatedIds: [],
      });

      spinner.stop(true);
      ui.newLine();
      ui.printContextCard({
        id: entry.id,
        title: entry.title,
        category: entry.category,
        level: ['', 'CORE', 'ACTIVE', 'ARCHIVE'][entry.level],
        summary: entry.summary,
        tags: entry.tags,
      });
      ui.printSuccess(`${t().add.success}: ${entry.id}`);

    } catch (error) {
      spinner.stop(false);
      ui.printError(`${t().errors.addFailed}: ${error}`);
    }
  }

  async handleSearch(query: string): Promise<void> {
    if (!query) {
      const queryResult = await ui.prompt(t().search.queryPrompt);
      if (isNavigation(queryResult) || !queryResult) {
        ui.printWarning(t().cancelled);
        return;
      }
      query = queryResult as string;
    }

    const spinner = ui.printSpinner(`Searching for "${query}"...`);

    try {
      const results = this.db.search(query, 10);

      spinner.stop(true);
      ui.newLine();

      if (results.entries.length === 0) {
        ui.printWarning(`No results found for "${query}"`);
        return;
      }

      ui.printInfo(`Found ${results.entries.length} results (~${results.tokenEstimate} tokens)`);
      ui.newLine();

      for (const entry of results.entries) {
        ui.printContextCard({
          id: entry.id,
          title: entry.title,
          category: entry.category,
          level: ['', 'CORE', 'ACTIVE', 'ARCHIVE'][entry.level],
          summary: entry.summary,
          tags: entry.tags,
        });
      }

    } catch (error) {
      spinner.stop(false);
      ui.printError(`Search failed: ${error}`);
    }
  }

  async handleFocus(): Promise<void> {
    ui.newLine();
    ui.printBox(t().focus.title, [t().focus.description], 'info');

    const taskResult = await ui.prompt(t().focus.taskPrompt);
    if (isNavigation(taskResult) || !taskResult) {
      ui.printWarning(t().cancelled);
      return;
    }
    const task = taskResult as string;

    const modulesResult = await ui.prompt(t().focus.modulesPrompt, '');
    const modulesInput = isNavigation(modulesResult) ? '' : modulesResult as string;
    const modules = modulesInput ? modulesInput.split(',').map(m => m.trim()) : [];

    // Update focus in database
    const existingFocus = this.db.search('__current_focus__', 1).entries[0];

    if (existingFocus) {
      this.db.updateEntry(existingFocus.id, {
        content: `Task: ${task}\nModules: ${modules.join(', ')}`,
        summary: task,
        tags: modules,
      });
    } else {
      this.db.addEntry({
        title: '__current_focus__',
        content: `Task: ${task}\nModules: ${modules.join(', ')}`,
        summary: task,
        category: 'feature',
        priority: Priority.HIGH,
        level: ContextLevel.CORE,
        tags: modules,
        relatedIds: [],
      });
    }

    ui.printSuccess(interpolate(t().focus.success, { task }));

    // Load relevant context
    if (modules.length > 0) {
      const relevant = this.db.query({ tags: modules, limit: 5 });
      if (relevant.entries.length > 0) {
        ui.newLine();
        ui.printList('Relevant Context Loaded', relevant.entries.map(e => e.title));
      }
    }
  }

  handleStats(): void {
    const stats = this.db.getStats();

    ui.printStats({
      totalEntries: stats.totalEntries,
      coreEntries: stats.entriesByLevel[ContextLevel.CORE] || 0,
      activeEntries: stats.entriesByLevel[ContextLevel.ACTIVE] || 0,
      archiveEntries: stats.entriesByLevel[ContextLevel.ARCHIVE] || 0,
      totalTokens: stats.totalTokens,
      coreTokens: stats.coreTokens,
      compressionRatio: stats.compressionRatio,
    });

    if (stats.mostAccessedTags.length > 0) {
      ui.printList('Most Used Tags', stats.mostAccessedTags.slice(0, 5).map(t =>
        `#${t.tag} (${t.count} accesses)`
      ));
    }

    ui.printTable(
      ['Category', 'Count'],
      Object.entries(stats.entriesByCategory).map(([cat, count]) => [cat, String(count)])
    );
  }

  async handleExport(): Promise<void> {
    const formatResult = await ui.select(t().export.formatPrompt, ['JSON', 'Markdown']);
    if (isNavigation(formatResult)) {
      ui.printWarning(t().cancelled);
      return;
    }
    const format = formatResult as number;

    const filenameResult = await ui.prompt(t().export.filenamePrompt, `context-export-${Date.now()}`);
    if (isNavigation(filenameResult)) {
      ui.printWarning(t().cancelled);
      return;
    }
    const filename = filenameResult as string;

    const spinner = ui.printSpinner(t().export.exporting);

    try {
      const allEntries = this.db.query({ limit: 1000 }).entries;

      let content: string;
      let ext: string;

      if (format === 0) {
        // JSON
        content = JSON.stringify(allEntries, null, 2);
        ext = 'json';
      } else {
        // Markdown
        content = this.exportToMarkdown(allEntries);
        ext = 'md';
      }

      const filepath = join(process.cwd(), `${filename}.${ext}`);
      writeFileSync(filepath, content);

      spinner.stop(true);
      ui.printSuccess(interpolate(t().export.success, { path: filepath }));

    } catch (error) {
      spinner.stop(false);
      ui.printError(`${t().errors.exportFailed}: ${error}`);
    }
  }

  async handleList(level?: string): Promise<void> {
    let levelFilter: ContextLevel[] | undefined;

    if (level) {
      const levelMap: Record<string, ContextLevel> = {
        'core': ContextLevel.CORE,
        'active': ContextLevel.ACTIVE,
        'archive': ContextLevel.ARCHIVE,
      };
      if (levelMap[level.toLowerCase()]) {
        levelFilter = [levelMap[level.toLowerCase()]];
      }
    }

    const results = this.db.query({ levels: levelFilter, limit: 20 });

    if (results.entries.length === 0) {
      ui.printWarning('No entries found');
      return;
    }

    ui.printTable(
      ['ID', 'Level', 'Category', 'Title'],
      results.entries.map(e => [
        e.id.slice(0, 8),
        ['', 'CORE', 'ACTIVE', 'ARCHIVE'][e.level],
        e.category,
        e.title.slice(0, 30),
      ])
    );
  }

  async handleDelete(id?: string): Promise<void> {
    if (!id) {
      const idResult = await ui.prompt(t().delete.idPrompt);
      if (isNavigation(idResult) || !idResult) {
        ui.printWarning(t().cancelled);
        return;
      }
      id = idResult as string;
    }

    const entry = this.db.getEntry(id);
    if (!entry) {
      ui.printError(interpolate(t().delete.notFound, { id }));
      return;
    }

    ui.printContextCard({
      id: entry.id,
      title: entry.title,
      category: entry.category,
      level: ['', 'CORE', 'ACTIVE', 'ARCHIVE'][entry.level],
      summary: entry.summary,
      tags: entry.tags,
    });

    const confirmResult = await ui.confirm(t().delete.confirmPrompt, false);

    if (isNavigation(confirmResult)) {
      ui.printWarning(t().cancelled);
      return;
    }

    if (confirmResult) {
      this.db.deleteEntry(id);
      ui.printSuccess(t().delete.success);
    } else {
      ui.printInfo(t().cancelled);
    }
  }

  private exportToMarkdown(entries: any[]): string {
    let md = '# Context Export\n\n';
    md += `Generated: ${new Date().toISOString()}\n\n`;

    const byCategory = new Map<string, any[]>();
    for (const entry of entries) {
      const existing = byCategory.get(entry.category) || [];
      existing.push(entry);
      byCategory.set(entry.category, existing);
    }

    for (const [category, categoryEntries] of byCategory) {
      md += `## ${category.charAt(0).toUpperCase() + category.slice(1)}\n\n`;

      for (const entry of categoryEntries) {
        md += `### ${entry.title}\n\n`;
        md += `- **Level:** ${['', 'CORE', 'ACTIVE', 'ARCHIVE'][entry.level]}\n`;
        md += `- **Tags:** ${entry.tags.join(', ')}\n\n`;
        md += `${entry.content}\n\n`;
        md += '---\n\n';
      }
    }

    return md;
  }

  // ============ New Optimization Commands ============

  handleCache(action?: string): void {
    const cacheStats = this.db.getCacheStats();

    if (action === 'clear') {
      this.db.setCacheEnabled(false);
      this.db.setCacheEnabled(true);
      ui.printSuccess('Cache cleared');
      return;
    }

    if (action === 'off') {
      this.db.setCacheEnabled(false);
      ui.printWarning('Cache disabled');
      return;
    }

    if (action === 'on') {
      this.db.setCacheEnabled(true);
      ui.printSuccess('Cache enabled');
      return;
    }

    // Display cache stats
    ui.printBox('Cache Statistics', [
      `${colors.cyan}Query Cache:${colors.reset}`,
      `  Hits: ${cacheStats.query.hits}`,
      `  Misses: ${cacheStats.query.misses}`,
      `  Hit Rate: ${(cacheStats.query.hitRate * 100).toFixed(1)}%`,
      `  Entries: ${cacheStats.query.entryCount}`,
      `  Size: ${(cacheStats.query.size / 1024).toFixed(2)} KB`,
      '',
      `${colors.cyan}Search Cache:${colors.reset}`,
      `  Hits: ${cacheStats.search.hits}`,
      `  Misses: ${cacheStats.search.misses}`,
      `  Hit Rate: ${(cacheStats.search.hitRate * 100).toFixed(1)}%`,
      '',
      `${colors.cyan}Snapshot Cache:${colors.reset}`,
      `  Hits: ${cacheStats.snapshot.hits}`,
      `  Misses: ${cacheStats.snapshot.misses}`,
    ], 'info');

    ui.printDim('Usage: /cache [clear|on|off]');
  }

  handleTelemetry(): void {
    const telemetry = getTelemetry();
    const summaries = telemetry.getAllOperationSummaries();
    const health = telemetry.getHealthReport();

    ui.printBox('Performance Telemetry', [
      `Status: ${health.status === 'healthy' ? colors.success : health.status === 'warning' ? colors.warning : colors.error}${health.status.toUpperCase()}${colors.reset}`,
      `Total Operations: ${health.metrics.totalOperations}`,
      `Slow Operations: ${health.metrics.slowOperations}`,
      `Error Rate: ${(health.metrics.errorRate * 100).toFixed(1)}%`,
      `Memory Usage: ${(health.metrics.memoryUsage * 100).toFixed(1)}%`,
    ], health.status === 'healthy' ? 'success' : health.status === 'warning' ? 'warning' : 'error');

    if (health.issues.length > 0) {
      ui.printList('Issues', health.issues);
    }

    if (Object.keys(summaries).length > 0) {
      ui.printTable(
        ['Operation', 'Count', 'Avg (ms)', 'P95 (ms)', 'Success %'],
        Object.entries(summaries).map(([op, stats]) => [
          op,
          String(stats.count),
          stats.avgDuration.toFixed(2),
          stats.p95Duration.toFixed(2),
          (stats.successRate * 100).toFixed(0),
        ])
      );
    }
  }

  async handleAutoArchive(): Promise<void> {
    ui.printBox('Auto-Archive', [
      'This will move old, low-relevance entries to ARCHIVE level.',
      'Entries must be:',
      '  - In ACTIVE level',
      '  - Not accessed in 30+ days',
      '  - Relevance score below 0.3',
    ], 'warning');

    const confirmResult = await ui.confirm(t().archive.confirmPrompt, false);

    if (isNavigation(confirmResult) || !confirmResult) {
      ui.printInfo(t().cancelled);
      return;
    }

    const spinner = ui.printSpinner('Running auto-archive...');

    try {
      const result = this.db.autoArchive();
      spinner.stop(true);

      if (result.archived === 0) {
        ui.printInfo('No entries qualified for archiving');
      } else {
        ui.printSuccess(`Archived ${result.archived} entries`);
        ui.printDim(`IDs: ${result.entries.slice(0, 5).join(', ')}${result.entries.length > 5 ? '...' : ''}`);
      }
    } catch (error) {
      spinner.stop(false);
      ui.printError(`Auto-archive failed: ${error}`);
    }
  }

  async handleAutoPromote(): Promise<void> {
    ui.printBox('Auto-Promote', [
      'This will promote frequently accessed ARCHIVE entries to ACTIVE.',
      'Entries must be:',
      '  - In ARCHIVE level',
      '  - Accessed 3+ times in last 7 days',
    ], 'info');

    const confirmResult = await ui.confirm(t().promote.confirmPrompt, false);

    if (isNavigation(confirmResult) || !confirmResult) {
      ui.printInfo(t().cancelled);
      return;
    }

    const spinner = ui.printSpinner('Running auto-promote...');

    try {
      const result = this.db.autoPromote();
      spinner.stop(true);

      if (result.promoted === 0) {
        ui.printInfo('No entries qualified for promotion');
      } else {
        ui.printSuccess(`Promoted ${result.promoted} entries`);
        ui.printDim(`IDs: ${result.entries.slice(0, 5).join(', ')}${result.entries.length > 5 ? '...' : ''}`);
      }
    } catch (error) {
      spinner.stop(false);
      ui.printError(`Auto-promote failed: ${error}`);
    }
  }

  async handleBatch(action?: string): Promise<void> {
    if (!action) {
      ui.printBox('Batch Operations', [
        'Available batch commands:',
        '  /batch import <file> - Import entries from JSON file',
        '  /batch delete <tag>  - Delete all entries with tag',
        '  /batch update <tag>  - Update all entries with tag',
      ], 'info');
      return;
    }

    if (action === 'import') {
      const filepathResult = await ui.prompt(t().batch.filePrompt);
      if (isNavigation(filepathResult) || !filepathResult) {
        ui.printWarning(t().cancelled);
        return;
      }
      const filepath = filepathResult as string;

      try {
        const { readFileSync } = await import('fs');
        const content = readFileSync(filepath, 'utf-8');
        const entries = JSON.parse(content);

        if (!Array.isArray(entries)) {
          ui.printError('File must contain an array of entries');
          return;
        }

        const spinner = ui.printSpinner(`Importing ${entries.length} entries...`);
        const result = this.db.addEntries(entries);
        spinner.stop(true);

        ui.printSuccess(`Imported ${result.inserted} entries`);
        if (result.failed > 0) {
          ui.printWarning(`Failed: ${result.failed}`);
          if (result.errors.length > 0) {
            ui.printDim(result.errors.slice(0, 3).join('\n'));
          }
        }
      } catch (error) {
        ui.printError(`Import failed: ${error}`);
      }
    } else if (action === 'delete') {
      const tagResult = await ui.prompt(t().batch.tagPrompt);
      if (isNavigation(tagResult) || !tagResult) {
        ui.printWarning(t().cancelled);
        return;
      }
      const tag = tagResult as string;

      const entries = this.db.query({ tags: [tag], limit: 100 }).entries;
      if (entries.length === 0) {
        ui.printWarning(interpolate(t().batch.noEntriesWithTag, { tag }));
        return;
      }

      ui.printWarning(interpolate(t().batch.foundEntries, { count: entries.length, tag }));
      const confirmResult = await ui.confirm(t().batch.confirmDelete, false);

      if (isNavigation(confirmResult)) {
        ui.printWarning(t().cancelled);
        return;
      }

      if (confirmResult) {
        const ids = entries.map(e => e.id);
        const result = this.db.deleteEntries(ids);
        ui.printSuccess(interpolate(t().batch.deleted, { count: result.deleted }));
      } else {
        ui.printInfo(t().cancelled);
      }
    }
  }

  handleHealth(): void {
    const telemetry = getTelemetry();
    const health = telemetry.getHealthReport();
    const stats = this.db.getStats();
    const cacheStats = this.db.getCacheStats();

    const statusColor = health.status === 'healthy' ? colors.success :
                       health.status === 'warning' ? colors.warning : colors.error;

    ui.printBox('System Health', [
      `${statusColor}${chars.check} Status: ${health.status.toUpperCase()}${colors.reset}`,
      '',
      `${colors.cyan}Database:${colors.reset}`,
      `  Total Entries: ${stats.totalEntries}`,
      `  Core Entries: ${stats.entriesByLevel[ContextLevel.CORE] || 0}`,
      `  Active Entries: ${stats.entriesByLevel[ContextLevel.ACTIVE] || 0}`,
      `  Archive Entries: ${stats.entriesByLevel[ContextLevel.ARCHIVE] || 0}`,
      '',
      `${colors.cyan}Performance:${colors.reset}`,
      `  Total Operations: ${health.metrics.totalOperations}`,
      `  Error Rate: ${(health.metrics.errorRate * 100).toFixed(1)}%`,
      `  Memory Usage: ${(health.metrics.memoryUsage * 100).toFixed(1)}%`,
      '',
      `${colors.cyan}Cache:${colors.reset}`,
      `  Query Hit Rate: ${(cacheStats.query.hitRate * 100).toFixed(1)}%`,
      `  Search Hit Rate: ${(cacheStats.search.hitRate * 100).toFixed(1)}%`,
    ], health.status === 'healthy' ? 'success' : 'warning');

    if (health.issues.length > 0) {
      ui.newLine();
      ui.printBox('Issues Detected', health.issues, 'error');
    }
  }

  async handleDiff(timestamp?: string): Promise<void> {
    let since: number;

    if (timestamp) {
      since = parseInt(timestamp, 10);
      if (isNaN(since)) {
        // Try parsing as date
        since = new Date(timestamp).getTime();
      }
    } else {
      // Default to last hour
      since = Date.now() - 60 * 60 * 1000;
    }

    if (isNaN(since)) {
      ui.printError('Invalid timestamp. Use epoch milliseconds or ISO date.');
      return;
    }

    const changes = this.db.getChangesSince(since);
    const sinceDate = new Date(since).toLocaleString();

    ui.printBox(`Changes Since ${sinceDate}`, [
      `${colors.success}Added: ${changes.added.length} entries${colors.reset}`,
      `${colors.warning}Updated: ${changes.updated.length} entries${colors.reset}`,
    ], 'info');

    if (changes.added.length > 0) {
      ui.printList(t().diff.added, changes.added.slice(0, 5).map(e =>
        `${e.title} [${e.category}]`
      ));
    }

    if (changes.updated.length > 0) {
      ui.printList(t().diff.updated, changes.updated.slice(0, 5).map(e =>
        `${e.title} [${e.category}]`
      ));
    }
  }

  // ============ Import from File ============

  async handleImport(): Promise<void> {
    ui.newLine();
    ui.printBox(t().import.title, t().import.description, 'info');

    // Select format
    const formatResult = await ui.select(t().import.formatPrompt, [
      'Text (.txt)',
      'Markdown (.md)',
      'JSON (.json)',
    ]);

    if (isNavigation(formatResult)) {
      ui.printWarning(t().cancelled);
      return;
    }

    // Get file path
    const fileResult = await ui.prompt(t().import.filePrompt);

    if (isNavigation(fileResult) || !fileResult) {
      ui.printWarning(t().cancelled);
      return;
    }

    const filepath = fileResult as string;

    if (!existsSync(filepath)) {
      ui.printError(t().import.fileNotFound);
      return;
    }

    const spinner = ui.printSpinner(t().import.importing);

    try {
      const content = readFileSync(filepath, 'utf-8');
      let entries: Array<{
        title: string;
        content: string;
        tags: string[];
        category: ContextCategory;
      }> = [];

      switch (formatResult) {
        case 0: // Text
          entries = this.parseTextFile(content);
          break;
        case 1: // Markdown
          entries = this.parseMarkdownFile(content);
          break;
        case 2: // JSON
          entries = this.parseJsonFile(content);
          break;
      }

      if (entries.length === 0) {
        spinner.stop(false);
        ui.printWarning(t().import.parseError);
        return;
      }

      // Import entries
      const result = this.db.addEntries(entries.map(e => ({
        title: e.title,
        content: e.content,
        summary: e.content.slice(0, 200),
        category: e.category,
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: e.tags,
        relatedIds: [],
      })));

      spinner.stop(true);
      ui.printSuccess(interpolate(t().import.success, { count: result.inserted }));

      if (result.failed > 0) {
        ui.printWarning(interpolate(t().import.failed, { count: result.failed }));
      }

    } catch (error) {
      spinner.stop(false);
      ui.printError(`${t().errors.importFailed}: ${error}`);
    }
  }

  private parseTextFile(content: string): Array<{ title: string; content: string; tags: string[]; category: ContextCategory }> {
    const entries: Array<{ title: string; content: string; tags: string[]; category: ContextCategory }> = [];

    // Split by "---" or double newlines
    const sections = content.split(/\n---\n|\n\n\n/).filter(s => s.trim());

    for (const section of sections) {
      const lines = section.trim().split('\n');
      let title = '';
      let contentLines: string[] = [];
      let tags: string[] = [];
      let category: ContextCategory = 'feature';

      for (const line of lines) {
        if (line.startsWith('# ')) {
          title = line.slice(2).trim();
        } else if (line.toLowerCase().startsWith('tags:') || line.toLowerCase().startsWith('теги:')) {
          tags = line.split(':')[1].split(',').map(t => t.trim()).filter(t => t);
        } else if (line.toLowerCase().startsWith('category:') || line.toLowerCase().startsWith('категория:')) {
          const cat = line.split(':')[1].trim().toLowerCase();
          if (['architecture', 'pattern', 'decision', 'api', 'dependency', 'bug', 'feature', 'config', 'security', 'performance'].includes(cat)) {
            category = cat as ContextCategory;
          }
        } else if (line.trim()) {
          contentLines.push(line);
        }
      }

      if (!title && contentLines.length > 0) {
        title = contentLines[0].slice(0, 50);
        contentLines = contentLines.slice(1);
      }

      if (title && contentLines.length > 0) {
        entries.push({
          title,
          content: contentLines.join('\n'),
          tags,
          category,
        });
      }
    }

    return entries;
  }

  private parseMarkdownFile(content: string): Array<{ title: string; content: string; tags: string[]; category: ContextCategory }> {
    const entries: Array<{ title: string; content: string; tags: string[]; category: ContextCategory }> = [];

    // Split by headers
    const sections = content.split(/(?=^#{1,2}\s)/m).filter(s => s.trim());

    for (const section of sections) {
      const lines = section.trim().split('\n');
      let title = '';
      let contentLines: string[] = [];
      let tags: string[] = [];
      let category: ContextCategory = 'feature';

      for (const line of lines) {
        if (line.match(/^#{1,2}\s/)) {
          title = line.replace(/^#{1,2}\s*/, '').trim();
        } else if (line.toLowerCase().startsWith('tags:') || line.toLowerCase().startsWith('теги:')) {
          tags = line.split(':')[1].split(',').map(t => t.trim()).filter(t => t);
        } else {
          contentLines.push(line);
        }
      }

      if (title) {
        entries.push({
          title,
          content: contentLines.join('\n').trim(),
          tags,
          category,
        });
      }
    }

    return entries;
  }

  private parseJsonFile(content: string): Array<{ title: string; content: string; tags: string[]; category: ContextCategory }> {
    try {
      const data = JSON.parse(content);
      const items = Array.isArray(data) ? data : [data];

      return items.map(item => ({
        title: item.title || 'Untitled',
        content: item.content || item.description || '',
        tags: item.tags || [],
        category: item.category || 'feature',
      })).filter(e => e.content);
    } catch {
      return [];
    }
  }

  // ============ Language Change ============

  async handleLang(): Promise<void> {
    ui.resetLanguageSelection();
    await ui.selectLanguage();
    ui.printHelp();
  }

  // ============ Prompts Management ============

  private getPromptsDir(): string {
    // First check project-local prompts folder
    const localPrompts = join(process.cwd(), 'prompts');
    if (existsSync(localPrompts)) {
      return localPrompts;
    }
    // Fall back to package prompts folder
    const packagePrompts = join(__dirname, '../../prompts');
    if (existsSync(packagePrompts)) {
      return packagePrompts;
    }
    // Return local path even if it doesn't exist
    return localPrompts;
  }

  private loadPromptFiles(): Array<{
    filename: string;
    name: string;
    description: string;
    category: string;
    tags: string[];
    content: string;
    variables: string[];
  }> {
    const promptsDir = this.getPromptsDir();

    if (!existsSync(promptsDir)) {
      return [];
    }

    const files = readdirSync(promptsDir).filter(f =>
      (f.endsWith('.md') || f.endsWith('.txt')) && !f.startsWith('README')
    );

    const lang = getLanguage();
    const prompts: Array<{
      filename: string;
      name: string;
      description: string;
      category: string;
      tags: string[];
      content: string;
      variables: string[];
    }> = [];

    for (const file of files) {
      try {
        const filepath = join(promptsDir, file);
        const raw = readFileSync(filepath, 'utf-8');

        // Parse frontmatter
        const frontmatterMatch = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);

        let name = file.replace(/\.(md|txt)$/, '');
        let description = '';
        let category = 'other';
        let tags: string[] = [];
        let content = raw;

        if (frontmatterMatch) {
          const frontmatter = frontmatterMatch[1];
          content = frontmatterMatch[2].trim();

          // Parse frontmatter fields
          const nameMatch = lang === 'ru'
            ? frontmatter.match(/name_ru:\s*(.+)/) || frontmatter.match(/name:\s*(.+)/)
            : frontmatter.match(/name:\s*(.+)/);
          if (nameMatch) name = nameMatch[1].trim();

          const descMatch = lang === 'ru'
            ? frontmatter.match(/description_ru:\s*(.+)/) || frontmatter.match(/description:\s*(.+)/)
            : frontmatter.match(/description:\s*(.+)/);
          if (descMatch) description = descMatch[1].trim();

          const catMatch = frontmatter.match(/category:\s*(.+)/);
          if (catMatch) category = catMatch[1].trim();

          const tagsMatch = frontmatter.match(/tags:\s*(.+)/);
          if (tagsMatch) {
            tags = tagsMatch[1].split(',').map(t => t.trim());
          }
        }

        // Find variables like {variable_name}
        const variables = [...new Set(
          (content.match(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g) || [])
            .map(v => v.slice(1, -1))
        )];

        prompts.push({
          filename: file,
          name,
          description,
          category,
          tags,
          content,
          variables,
        });
      } catch {
        // Skip files that can't be read
      }
    }

    return prompts;
  }

  async handlePrompts(): Promise<void> {
    ui.newLine();

    const promptsDir = this.getPromptsDir();
    ui.printBox(t().prompts.title, [
      t().prompts.description,
      '',
      `${t().prompts.folderPath}: ${promptsDir}`,
    ], 'info');

    const prompts = this.loadPromptFiles();

    if (prompts.length === 0) {
      ui.printWarning(t().prompts.noPrompts);
      ui.printDim(promptsDir);
      return;
    }

    // Show prompt list with categories
    const options = prompts.map(p => {
      const categoryIcon = this.getCategoryIcon(p.category);
      return `${categoryIcon} ${p.name} - ${p.description || '...'}`;
    });

    const openFolderText = getLanguage() === 'ru' ? '📁 Открыть папку промптов' : '📁 Open prompts folder';
    options.push(openFolderText);

    const selectResult = await ui.select(t().prompts.selectPrompt, options);

    if (isNavigation(selectResult)) {
      ui.printWarning(t().cancelled);
      return;
    }

    const selectedIndex = selectResult as number;

    // Check if "Open folder" was selected
    if (selectedIndex === prompts.length) {
      ui.printInfo(`${t().prompts.folderPath}: ${promptsDir}`);
      return;
    }

    const selectedPrompt = prompts[selectedIndex];
    await this.showPromptDetail(selectedPrompt);
  }

  private getCategoryIcon(category: string): string {
    const icons: Record<string, string> = {
      coding: '💻',
      review: '🔍',
      docs: '📝',
      debug: '🐛',
      other: '📋',
    };
    return icons[category] || '📋';
  }

  private async showPromptDetail(prompt: {
    filename: string;
    name: string;
    description: string;
    category: string;
    tags: string[];
    content: string;
    variables: string[];
  }): Promise<void> {
    ui.newLine();
    ui.printBox(prompt.name, [
      prompt.description,
      '',
      `${t().prompts.category}: ${prompt.category}`,
      `${t().prompts.tags}: ${prompt.tags.join(', ') || '-'}`,
    ], 'info');

    let filledContent = prompt.content;

    // Fill variables if any
    if (prompt.variables.length > 0) {
      ui.printInfo(`${t().prompts.variables}: ${prompt.variables.join(', ')}`);
      ui.newLine();

      const values: Record<string, string> = {};

      for (const variable of prompt.variables) {
        const valueResult = await ui.prompt(
          interpolate(t().prompts.enterVariable, { variable }),
          `{${variable}}`
        );

        if (isNavigation(valueResult)) {
          ui.printWarning(t().cancelled);
          return;
        }

        values[variable] = valueResult as string;
      }

      // Replace variables in content
      for (const [key, value] of Object.entries(values)) {
        filledContent = filledContent.replace(new RegExp(`\\{${key}\\}`, 'g'), value);
      }
    }

    // Show preview
    ui.newLine();
    ui.printInfo(t().prompts.preview);
    console.log('');
    console.log(filledContent.slice(0, 500) + (filledContent.length > 500 ? '...' : ''));
    console.log('');

    // Actions
    const actions = [
      t().prompts.addToContext,
      t().prompts.back,
    ];

    const actionResult = await ui.select(t().prompts.actions, actions);

    if (isNavigation(actionResult)) {
      return;
    }

    const actionIndex = actionResult as number;

    if (actionIndex === 0) {
      // Add to context
      this.db.addEntry({
        title: `Prompt: ${prompt.name}`,
        content: filledContent,
        summary: prompt.description || filledContent.slice(0, 200),
        category: 'feature',
        priority: Priority.MEDIUM,
        level: ContextLevel.ACTIVE,
        tags: ['prompt', ...prompt.tags],
        relatedIds: [],
      });
      ui.printSuccess(t().prompts.saved);
    } else {
      // Back to list
      await this.handlePrompts();
    }
  }
}
