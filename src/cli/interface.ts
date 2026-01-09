/**
 * Context-MCP CLI Interface
 * Terminal interface with styled output
 * With i18n support and back/cancel functionality
 */

import * as readline from 'readline';
import { t, Language, setLanguage, getLanguage } from './i18n.js';

// Special return values for navigation
export const BACK = Symbol('BACK');
export const CANCEL = Symbol('CANCEL');
export type NavigationResult = typeof BACK | typeof CANCEL;

// Terminal colors
const colors = {
  // Primary orange/coral
  primary: '\x1b[38;5;209m',
  // Secondary warm tone
  secondary: '\x1b[38;5;215m',
  // Success green
  success: '\x1b[38;5;114m',
  // Error red
  error: '\x1b[38;5;203m',
  // Warning yellow
  warning: '\x1b[38;5;221m',
  // Info blue
  info: '\x1b[38;5;111m',
  // Muted/dim
  dim: '\x1b[38;5;245m',
  // Bold
  bold: '\x1b[1m',
  // Reset
  reset: '\x1b[0m',
  // White
  white: '\x1b[37m',
  // Cyan for highlights
  cyan: '\x1b[38;5;80m',
};

// Unicode characters for styling
const chars = {
  bullet: '●',
  arrow: '→',
  check: '✓',
  cross: '✗',
  star: '★',
  dots: '···',
  line: '─',
  corner: '╭',
  cornerEnd: '╰',
  vertical: '│',
  horizontalLine: '━',
  back: '←',
};

export class TerminalUI {
  private languageSelected: boolean = false;

  constructor() {}

  // ============ Language Selection ============

  async selectLanguage(): Promise<Language> {
    if (this.languageSelected) {
      return getLanguage();
    }

    console.log('');
    console.log(`${colors.white}${colors.bold}  Select language / Выберите язык${colors.reset}`);
    console.log('');
    console.log(`${colors.dim}    1.${colors.reset} English`);
    console.log(`${colors.dim}    2.${colors.reset} Русский`);
    console.log('');

    const answer = await this.promptRaw('  Enter / Введите (1/2): ');

    const lang: Language = answer === '2' ? 'ru' : 'en';
    setLanguage(lang);
    this.languageSelected = true;

    console.log('');
    console.log(`${colors.success}  ${chars.check} ${t().languageSet}${colors.reset}`);
    console.log('');

    return lang;
  }

  // ============ Header & Branding ============

  printHeader(): void {
    const width = process.stdout.columns || 80;
    const line = chars.horizontalLine.repeat(Math.min(60, width - 4));

    console.log('');
    console.log(`${colors.primary}${colors.bold}  ${line}${colors.reset}`);
    console.log('');
    console.log(`${colors.primary}${colors.bold}     ██████╗ ██████╗ ███╗   ██╗████████╗███████╗██╗  ██╗████████╗${colors.reset}`);
    console.log(`${colors.primary}${colors.bold}    ██╔════╝██╔═══██╗████╗  ██║╚══██╔══╝██╔════╝╚██╗██╔╝╚══██╔══╝${colors.reset}`);
    console.log(`${colors.secondary}${colors.bold}    ██║     ██║   ██║██╔██╗ ██║   ██║   █████╗   ╚███╔╝    ██║${colors.reset}`);
    console.log(`${colors.secondary}${colors.bold}    ██║     ██║   ██║██║╚██╗██║   ██║   ██╔══╝   ██╔██╗    ██║${colors.reset}`);
    console.log(`${colors.primary}${colors.bold}    ╚██████╗╚██████╔╝██║ ╚████║   ██║   ███████╗██╔╝ ██╗   ██║${colors.reset}`);
    console.log(`${colors.primary}${colors.bold}     ╚═════╝ ╚═════╝ ╚═╝  ╚═══╝   ╚═╝   ╚══════╝╚═╝  ╚═╝   ╚═╝${colors.reset}`);
    console.log('');
    console.log(`${colors.dim}                    MCP Context Manager v1.0.0${colors.reset}`);
    console.log(`${colors.primary}${colors.bold}  ${line}${colors.reset}`);
    console.log('');
  }

  printWelcome(): void {
    this.printHeader();
    console.log(`${colors.white}  ${t().welcome}${colors.reset}`);
    console.log('');
    console.log(`${colors.dim}  ${t().helpHint}${colors.reset}`);
    console.log('');
  }

  // ============ Boxes & Cards ============

  printBox(title: string, content: string[], style: 'info' | 'success' | 'warning' | 'error' = 'info'): void {
    const color = colors[style];
    const width = Math.max(60, ...content.map(c => c.length + 6));

    const topLine = chars.corner + chars.line.repeat(width - 2) + '╮';
    const bottomLine = chars.cornerEnd + chars.line.repeat(width - 2) + '╯';

    console.log(`${color}  ${topLine}${colors.reset}`);
    console.log(`${color}  ${chars.vertical} ${colors.bold}${title.padEnd(width - 4)}${colors.reset}${color} ${chars.vertical}${colors.reset}`);
    console.log(`${color}  ${chars.vertical}${chars.line.repeat(width - 2)}${chars.vertical}${colors.reset}`);

    for (const line of content) {
      console.log(`${color}  ${chars.vertical} ${colors.reset}${line.padEnd(width - 4)}${color} ${chars.vertical}${colors.reset}`);
    }

    console.log(`${color}  ${bottomLine}${colors.reset}`);
    console.log('');
  }

  printContextCard(entry: {
    id: string;
    title: string;
    category: string;
    level: string;
    summary: string;
    tags: string[];
  }): void {
    const levelColors: Record<string, string> = {
      'CORE': colors.primary,
      'ACTIVE': colors.info,
      'ARCHIVE': colors.dim,
    };

    const levelColor = levelColors[entry.level] || colors.dim;
    const lineChar = chars.line || '-';

    console.log(`${colors.white}  ${chars.corner}${lineChar.repeat(58)}╮${colors.reset}`);
    console.log(`${colors.white}  ${chars.vertical} ${colors.bold}${(entry.title || '').slice(0, 50).padEnd(50)}${colors.reset}${levelColor}[${entry.level}]${colors.reset}${colors.white} ${chars.vertical}${colors.reset}`);
    console.log(`${colors.white}  ${chars.vertical}${lineChar.repeat(58)}${chars.vertical}${colors.reset}`);
    console.log(`${colors.white}  ${chars.vertical} ${colors.dim}ID: ${entry.id || ''}  Category: ${entry.category || ''}${colors.reset}`.padEnd(68) + `${colors.white}${chars.vertical}${colors.reset}`);
    console.log(`${colors.white}  ${chars.vertical} ${colors.reset}${(entry.summary || '').slice(0, 54)}`.padEnd(68) + `${colors.white}${chars.vertical}${colors.reset}`);
    console.log(`${colors.white}  ${chars.vertical} ${colors.cyan}${(entry.tags || []).map(tag => `#${tag}`).join(' ').slice(0, 54)}${colors.reset}`.padEnd(78) + `${colors.white}${chars.vertical}${colors.reset}`);
    console.log(`${colors.white}  ${chars.cornerEnd}${lineChar.repeat(58)}╯${colors.reset}`);
    console.log('');
  }

  // ============ Progress & Status ============

  printProgress(message: string, current: number, total: number): void {
    const width = 40;
    const progress = Math.floor((current / total) * width);
    const bar = '█'.repeat(progress) + '░'.repeat(width - progress);
    const percent = Math.floor((current / total) * 100);

    process.stdout.write(`\r${colors.dim}  ${message} ${colors.primary}[${bar}]${colors.reset} ${percent}%`);

    if (current === total) {
      console.log('');
    }
  }

  printSpinner(message: string): { stop: (success?: boolean) => void } {
    const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
    let i = 0;

    const interval = setInterval(() => {
      process.stdout.write(`\r${colors.primary}  ${frames[i % frames.length]}${colors.reset} ${message}`);
      i++;
    }, 80);

    return {
      stop: (success = true) => {
        clearInterval(interval);
        const icon = success ? `${colors.success}${chars.check}` : `${colors.error}${chars.cross}`;
        process.stdout.write(`\r${icon}${colors.reset} ${message}\n`);
      }
    };
  }

  // ============ Messages ============

  printSuccess(message: string): void {
    console.log(`${colors.success}  ${chars.check} ${message}${colors.reset}`);
  }

  printError(message: string): void {
    console.log(`${colors.error}  ${chars.cross} ${message}${colors.reset}`);
  }

  printWarning(message: string): void {
    console.log(`${colors.warning}  ${chars.star} ${message}${colors.reset}`);
  }

  printInfo(message: string): void {
    console.log(`${colors.info}  ${chars.bullet} ${message}${colors.reset}`);
  }

  printDim(message: string): void {
    console.log(`${colors.dim}  ${message}${colors.reset}`);
  }

  // ============ Lists ============

  printList(title: string, items: string[]): void {
    console.log(`${colors.white}${colors.bold}  ${title}${colors.reset}`);
    console.log('');

    for (const item of items) {
      console.log(`${colors.primary}    ${chars.arrow}${colors.reset} ${item}`);
    }
    console.log('');
  }

  printTable(headers: string[], rows: string[][]): void {
    const colWidths = headers.map((h, i) =>
      Math.max(h.length, ...rows.map(r => (r[i] || '').length)) + 2
    );

    // Header
    console.log('');
    console.log(`${colors.dim}  ${headers.map((h, i) => h.padEnd(colWidths[i])).join('')}${colors.reset}`);
    console.log(`${colors.dim}  ${colWidths.map(w => chars.line.repeat(w)).join('')}${colors.reset}`);

    // Rows
    for (const row of rows) {
      console.log(`  ${row.map((cell, i) => cell.padEnd(colWidths[i])).join('')}`);
    }
    console.log('');
  }

  // ============ Stats Display ============

  printStats(stats: {
    totalEntries: number;
    coreEntries: number;
    activeEntries: number;
    archiveEntries: number;
    totalTokens: number;
    coreTokens: number;
    compressionRatio: number;
  }): void {
    console.log(`${colors.white}${colors.bold}  ${t().stats.title}${colors.reset}`);
    console.log('');

    // Visual bars
    const maxBar = 30;
    const maxEntries = Math.max(stats.coreEntries, stats.activeEntries, stats.archiveEntries, 1);

    const coreBar = Math.floor((stats.coreEntries / maxEntries) * maxBar);
    const activeBar = Math.floor((stats.activeEntries / maxEntries) * maxBar);
    const archiveBar = Math.floor((stats.archiveEntries / maxEntries) * maxBar);

    console.log(`${colors.primary}    CORE    ${colors.reset}${'█'.repeat(coreBar)}${'░'.repeat(maxBar - coreBar)} ${stats.coreEntries}`);
    console.log(`${colors.info}    ACTIVE  ${colors.reset}${'█'.repeat(activeBar)}${'░'.repeat(maxBar - activeBar)} ${stats.activeEntries}`);
    console.log(`${colors.dim}    ARCHIVE ${colors.reset}${'█'.repeat(archiveBar)}${'░'.repeat(maxBar - archiveBar)} ${stats.archiveEntries}`);
    console.log('');

    console.log(`${colors.dim}    ${t().stats.totalEntries}:     ${colors.white}${stats.totalEntries}${colors.reset}`);
    console.log(`${colors.dim}    ${t().stats.totalTokens}:      ${colors.white}~${stats.totalTokens}${colors.reset}`);
    console.log(`${colors.dim}    ${t().stats.coreTokens}:       ${colors.white}~${stats.coreTokens}${colors.reset}`);
    console.log(`${colors.dim}    ${t().stats.compressionRatio}: ${colors.success}${(stats.compressionRatio * 100).toFixed(1)}%${colors.reset}`);
    console.log('');
  }

  // ============ Help Menu ============

  printHelp(): void {
    const cmd = t().commands;
    const title = getLanguage() === 'ru' ? 'Доступные команды' : 'Available Commands';

    this.printBox(title, [
      '',
      `${colors.cyan}${cmd.contextManagement}${colors.reset}`,
      `  ${colors.cyan}/get${colors.reset}       ${cmd.get}`,
      `  ${colors.cyan}/add${colors.reset}       ${cmd.add}`,
      `  ${colors.cyan}/search${colors.reset}    ${cmd.search}`,
      `  ${colors.cyan}/list${colors.reset}      ${cmd.list}`,
      `  ${colors.cyan}/delete${colors.reset}    ${cmd.delete}`,
      `  ${colors.cyan}/focus${colors.reset}     ${cmd.focus}`,
      `  ${colors.cyan}/import${colors.reset}    ${cmd.import}`,
      `  ${colors.cyan}/prompts${colors.reset}   ${cmd.prompts}`,
      '',
      `${colors.cyan}${cmd.optimization}${colors.reset}`,
      `  ${colors.cyan}/cache${colors.reset}     ${cmd.cache}`,
      `  ${colors.cyan}/archive${colors.reset}   ${cmd.archive}`,
      `  ${colors.cyan}/promote${colors.reset}   ${cmd.promote}`,
      `  ${colors.cyan}/batch${colors.reset}     ${cmd.batch}`,
      '',
      `${colors.cyan}${cmd.monitoring}${colors.reset}`,
      `  ${colors.cyan}/stats${colors.reset}     ${cmd.stats}`,
      `  ${colors.cyan}/health${colors.reset}    ${cmd.health}`,
      `  ${colors.cyan}/perf${colors.reset}      ${cmd.perf}`,
      `  ${colors.cyan}/diff${colors.reset}      ${cmd.diff}`,
      '',
      `${colors.cyan}${cmd.other}${colors.reset}`,
      `  ${colors.cyan}/export${colors.reset}    ${cmd.export}`,
      `  ${colors.cyan}/lang${colors.reset}      ${cmd.lang}`,
      `  ${colors.cyan}/clear${colors.reset}     ${cmd.clear}`,
      `  ${colors.cyan}/help${colors.reset}      ${cmd.help}`,
      `  ${colors.cyan}/quit${colors.reset}      ${cmd.quit}`,
      '',
    ], 'info');
  }

  // ============ Interactive Input with Back/Cancel ============

  private async promptRaw(question: string): Promise<string> {
    return new Promise((resolve) => {
      // Write question first
      process.stdout.write(question);

      // Create readline without output to prevent double echo
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        terminal: false,
      });

      rl.once('line', (answer) => {
        rl.close();
        resolve(answer);
      });
    });
  }

  async prompt(question: string, defaultValue?: string): Promise<string | NavigationResult> {
    const defaultStr = defaultValue ? ` ${colors.dim}(${defaultValue})${colors.reset}` : '';
    const backText = getLanguage() === 'ru' ? 'назад' : 'back';
    const hint = `${colors.dim}[0=${backText}]${colors.reset}`;

    const answer = await this.promptRaw(
      `${colors.primary}  ${chars.arrow}${colors.reset} ${question}${defaultStr} ${hint}: `
    );

    if (answer === '0' || answer.toLowerCase() === 'back' || answer.toLowerCase() === 'назад') {
      return BACK;
    }
    if (answer.toLowerCase() === 'cancel' || answer.toLowerCase() === 'отмена') {
      return CANCEL;
    }

    return answer || defaultValue || '';
  }

  // Simple prompt without back option (for compatibility)
  async promptSimple(question: string, defaultValue?: string): Promise<string> {
    const defaultStr = defaultValue ? ` ${colors.dim}(${defaultValue})${colors.reset}` : '';

    const answer = await this.promptRaw(
      `${colors.primary}  ${chars.arrow}${colors.reset} ${question}${defaultStr}: `
    );

    return answer || defaultValue || '';
  }

  async confirm(question: string, defaultYes = true): Promise<boolean | NavigationResult> {
    const yes = getLanguage() === 'ru' ? 'да' : 'yes';
    const no = getLanguage() === 'ru' ? 'нет' : 'no';
    const hint = defaultYes ? `${yes.charAt(0).toUpperCase()}/${no.charAt(0)}` : `${yes.charAt(0)}/${no.charAt(0).toUpperCase()}`;
    const backText = getLanguage() === 'ru' ? 'назад' : 'back';
    const backHint = `${colors.dim}[0=${backText}]${colors.reset}`;

    const answer = await this.promptRaw(
      `${colors.primary}  ${chars.arrow}${colors.reset} ${question} [${hint}] ${backHint}: `
    );

    if (answer === '0' || answer.toLowerCase() === 'back' || answer.toLowerCase() === 'назад') {
      return BACK;
    }

    if (answer === '') return defaultYes;

    const positiveAnswers = ['y', 'yes', 'д', 'да'];
    return positiveAnswers.includes(answer.toLowerCase());
  }

  async select(question: string, options: string[], allowBack = true): Promise<number | NavigationResult> {
    console.log(`${colors.white}${colors.bold}  ${question}${colors.reset}`);
    console.log('');

    if (allowBack) {
      const backText = getLanguage() === 'ru' ? '← Назад' : '← Back';
      console.log(`${colors.dim}    0.${colors.reset} ${colors.warning}${backText}${colors.reset}`);
    }

    options.forEach((opt, i) => {
      console.log(`${colors.dim}    ${i + 1}.${colors.reset} ${opt}`);
    });
    console.log('');

    const numberText = getLanguage() === 'ru' ? 'Введите номер' : 'Enter number';
    const answer = await this.promptRaw(`${colors.primary}  ${chars.arrow}${colors.reset} ${numberText}: `);

    if (answer === '0' && allowBack) {
      return BACK;
    }

    const index = parseInt(answer) - 1;

    if (index >= 0 && index < options.length) {
      return index;
    }

    // Invalid input - show warning and retry
    const invalidText = getLanguage() === 'ru' ? 'Неверный вариант, попробуйте снова' : 'Invalid option, please try again';
    this.printWarning(invalidText);
    return this.select(question, options, allowBack);
  }

  close(): void {
    // No-op: readline interfaces are now created and closed per-prompt
  }

  // ============ Utility ============

  clear(): void {
    console.clear();
  }

  newLine(): void {
    console.log('');
  }

  // Reset language selection (for /lang command)
  resetLanguageSelection(): void {
    this.languageSelected = false;
  }
}

// Export singleton instance
export const ui = new TerminalUI();

// Export class for testing
export { TerminalUI as ClaudeStyleUI };

// Export colors for external use
export { colors, chars };
