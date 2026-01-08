#!/usr/bin/env node
/**
 * Context-MCP CLI Entry Point
 * Interactive terminal interface with i18n support
 */

import { ContextDatabase } from '../storage/database.js';
import { CommandHandler } from './commands.js';
import { ui } from './interface.js';
import { t } from './i18n.js';
import { join } from 'path';
import { homedir } from 'os';
import { mkdirSync, existsSync } from 'fs';
import * as readline from 'readline';

// Data directory
const DATA_DIR = process.env.CONTEXT_MCP_DATA || join(homedir(), '.context-mcp');
const DB_PATH = join(DATA_DIR, 'context.db');

// Ensure data directory exists
if (!existsSync(DATA_DIR)) {
  mkdirSync(DATA_DIR, { recursive: true });
}

async function main(): Promise<void> {
  // Parse command line args
  const args = process.argv.slice(2);

  // Check for MCP server mode
  if (args.includes('--mcp') || args.includes('serve')) {
    // Start MCP server instead
    await import('../mcp/server.js');
    return;
  }

  // Show header first
  ui.printHeader();

  // Language selection
  await ui.selectLanguage();

  // Initialize database
  const db = new ContextDatabase(DB_PATH);
  const handler = new CommandHandler(db);

  // Show welcome message (now in selected language)
  console.log(`\x1b[37m  ${t().welcome}\x1b[0m`);
  console.log('');
  console.log(`\x1b[38;5;245m  ${t().helpHint}\x1b[0m`);
  console.log('');

  // Create readline interface
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const promptUser = (): void => {
    rl.question(`\x1b[38;5;209m  ❯ \x1b[0m`, async (input) => {
      if (!input.trim()) {
        promptUser();
        return;
      }

      const shouldContinue = await handler.handleCommand(input);

      if (shouldContinue) {
        promptUser();
      } else {
        rl.close();
        db.close();
        process.exit(0);
      }
    });
  };

  // Handle Ctrl+C
  rl.on('close', () => {
    console.log('');
    ui.printInfo(t().goodbye);
    db.close();
    process.exit(0);
  });

  // Start prompt loop
  promptUser();
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
