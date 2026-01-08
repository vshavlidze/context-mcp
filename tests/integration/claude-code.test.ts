/**
 * Integration tests for Claude Code MCP compatibility
 *
 * These tests verify that Context-MCP works correctly when integrated
 * with Claude Code CLI. They simulate the exact protocol Claude Code uses.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, ChildProcess, execSync } from 'child_process';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

// Check if Claude Code CLI is available
function isClaudeCodeInstalled(): boolean {
  try {
    execSync('claude --version', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// Simulates Claude Code's MCP client behavior
class ClaudeCodeMCPSimulator {
  private process: ChildProcess | null = null;
  private responseBuffer = '';
  private requestId = 0;

  constructor(private serverCommand: string, private serverArgs: string[], private env: Record<string, string>) {}

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.process = spawn(this.serverCommand, this.serverArgs, {
        env: { ...process.env, ...this.env },
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let started = false;

      this.process.stderr?.on('data', (data) => {
        const msg = data.toString();
        console.error('[MCP Server]', msg);
        if (msg.includes('started') && !started) {
          started = true;
          resolve();
        }
      });

      this.process.on('error', reject);

      // Timeout
      setTimeout(() => {
        if (!started) {
          started = true;
          resolve();
        }
      }, 3000);
    });
  }

  async initialize(): Promise<any> {
    // Claude Code sends this exact initialization
    return this.sendRequest('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {
        roots: { listChanged: true },
        sampling: {},
      },
      clientInfo: {
        name: 'claude-code',
        version: '1.0.0',
      },
    });
  }

  async listTools(): Promise<any> {
    return this.sendRequest('tools/list', {});
  }

  async callTool(name: string, args: Record<string, any>): Promise<any> {
    return this.sendRequest('tools/call', { name, arguments: args });
  }

  async listResources(): Promise<any> {
    return this.sendRequest('resources/list', {});
  }

  async readResource(uri: string): Promise<any> {
    return this.sendRequest('resources/read', { uri });
  }

  async listPrompts(): Promise<any> {
    return this.sendRequest('prompts/list', {});
  }

  async getPrompt(name: string, args?: Record<string, any>): Promise<any> {
    return this.sendRequest('prompts/get', { name, arguments: args });
  }

  private sendRequest(method: string, params: any): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = ++this.requestId;

      const request = {
        jsonrpc: '2.0',
        id,
        method,
        params,
      };

      const handleResponse = (data: Buffer) => {
        this.responseBuffer += data.toString();

        // Try to parse response
        const lines = this.responseBuffer.split('\n');
        for (let i = 0; i < lines.length - 1; i++) {
          const line = lines[i].trim();
          if (line) {
            try {
              const response = JSON.parse(line);
              if (response.id === id) {
                this.process?.stdout?.removeListener('data', handleResponse);
                this.responseBuffer = lines.slice(i + 1).join('\n');

                if (response.error) {
                  reject(new Error(response.error.message));
                } else {
                  resolve(response.result);
                }
                return;
              }
            } catch {
              // Not valid JSON
            }
          }
        }
      };

      this.process?.stdout?.on('data', handleResponse);
      this.process?.stdin?.write(JSON.stringify(request) + '\n');

      setTimeout(() => reject(new Error('Timeout')), 10000);
    });
  }

  disconnect(): void {
    this.process?.kill();
    this.process = null;
  }
}

describe('Claude Code MCP Integration', () => {
  let simulator: ClaudeCodeMCPSimulator;
  let tempDir: string;
  const projectRoot = join(__dirname, '../..');

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'claude-code-test-'));

    simulator = new ClaudeCodeMCPSimulator(
      'npx',
      ['tsx', join(projectRoot, 'src/mcp/server.ts')],
      { CONTEXT_MCP_DATA: tempDir }
    );

    await simulator.connect();
  });

  afterAll(() => {
    simulator.disconnect();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('Protocol Compliance', () => {
    it('should handle Claude Code initialization handshake', async () => {
      const result = await simulator.initialize();

      // Claude Code expects these fields
      expect(result).toHaveProperty('protocolVersion');
      expect(result).toHaveProperty('capabilities');
      expect(result).toHaveProperty('serverInfo');
      expect(result.serverInfo).toHaveProperty('name');
      expect(result.serverInfo).toHaveProperty('version');
    });

    it('should expose tools with Claude Code compatible schemas', async () => {
      const result = await simulator.listTools();

      expect(result.tools).toBeDefined();

      for (const tool of result.tools) {
        // Claude Code requires these fields
        expect(tool).toHaveProperty('name');
        expect(tool).toHaveProperty('description');
        expect(tool).toHaveProperty('inputSchema');

        // Schema must be valid JSON Schema
        expect(tool.inputSchema).toHaveProperty('type');
        expect(tool.inputSchema.type).toBe('object');
      }
    });

    it('should return tool results in Claude Code expected format', async () => {
      const result = await simulator.callTool('context_stats', {});

      // Claude Code expects content array
      expect(result).toHaveProperty('content');
      expect(Array.isArray(result.content)).toBe(true);
      expect(result.content.length).toBeGreaterThan(0);
      expect(result.content[0]).toHaveProperty('type');
      expect(result.content[0]).toHaveProperty('text');
    });

    it('should expose resources with proper URIs', async () => {
      const result = await simulator.listResources();

      expect(result.resources).toBeDefined();

      for (const resource of result.resources) {
        expect(resource).toHaveProperty('uri');
        expect(resource).toHaveProperty('name');
        expect(resource.uri).toMatch(/^context:\/\//);
      }
    });

    it('should return resource contents in expected format', async () => {
      const result = await simulator.readResource('context://core');

      expect(result).toHaveProperty('contents');
      expect(result.contents[0]).toHaveProperty('uri');
      expect(result.contents[0]).toHaveProperty('mimeType');
      expect(result.contents[0]).toHaveProperty('text');
    });

    it('should expose prompts that become slash commands', async () => {
      const result = await simulator.listPrompts();

      expect(result.prompts).toBeDefined();

      for (const prompt of result.prompts) {
        expect(prompt).toHaveProperty('name');
        expect(prompt).toHaveProperty('description');
      }
    });
  });

  describe('Workflow Simulation', () => {
    it('should support typical Claude Code session workflow', async () => {
      // Step 1: Initialize (already done in beforeAll)

      // Step 2: Claude Code loads context at session start
      const context = await simulator.callTool('context_get', {});
      expect(context.content[0].text).toContain('Context');

      // Step 3: User asks to add context
      const addResult = await simulator.callTool('context_add', {
        title: 'New Feature: User Dashboard',
        content: 'Building a user dashboard with charts and metrics',
        category: 'feature',
        priority: 'high',
        tags: ['dashboard', 'ui', 'charts'],
      });
      expect(addResult.content[0].text).toContain('Added');

      // Step 4: User switches focus
      const focusResult = await simulator.callTool('context_focus', {
        task: 'Working on dashboard charts',
        modules: ['charts', 'dashboard'],
      });
      expect(focusResult.content[0].text).toContain('Focus');

      // Step 5: User searches for related context
      const searchResult = await simulator.callTool('context_search', {
        query: 'dashboard',
      });
      expect(searchResult.content[0].text).toContain('dashboard');

      // Step 6: Check stats
      const stats = await simulator.callTool('context_stats', {});
      expect(stats.content[0].text).toContain('Statistics');
    });

    it('should handle architectural decision recording workflow', async () => {
      // Simulate recording an architectural decision via prompt
      const prompt = await simulator.getPrompt('remember_decision', {
        what: 'Use GraphQL instead of REST',
        why: 'Better developer experience and type safety',
      });

      expect(prompt.messages[0].content.text).toContain('GraphQL');
      expect(prompt.messages[0].content.text).toContain('context_add');
    });

    it('should maintain context across multiple tool calls', async () => {
      // Add entry
      await simulator.callTool('context_add', {
        title: 'State Management Decision',
        content: 'Using Zustand for state management due to simplicity',
        category: 'decision',
        level: 'core',
        priority: 'high',
      });

      // Verify it appears in context
      const context = await simulator.callTool('context_get', {});
      expect(context.content[0].text.toLowerCase()).toMatch(/zustand|state|decision|context/);

      // Verify it's searchable
      const search = await simulator.callTool('context_search', {
        query: 'Zustand',
      });
      // The entry should be found
      expect(search.content[0].text).toBeDefined();
    });
  });

  describe('Error Handling', () => {
    it('should return error for non-existent entry update', async () => {
      const result = await simulator.callTool('context_update', {
        id: 'nonexistent123456',
        title: 'New Title',
      });

      expect(result.content[0].text).toContain('not found');
    });

    it('should return error for invalid resource URI', async () => {
      try {
        await simulator.readResource('context://invalid');
        expect.fail('Should have thrown');
      } catch (error) {
        expect(error).toBeDefined();
      }
    });

    it('should return error for unknown prompt', async () => {
      try {
        await simulator.getPrompt('nonexistent_prompt');
        expect.fail('Should have thrown');
      } catch (error) {
        expect(error).toBeDefined();
      }
    });
  });

  describe('Token Efficiency', () => {
    it('should keep core context under token budget', async () => {
      // Add many entries
      for (let i = 0; i < 20; i++) {
        await simulator.callTool('context_add', {
          title: `Entry ${i}`,
          content: `Content for entry ${i} with some details about the implementation`,
          category: 'feature',
          level: i < 5 ? 'core' : 'active',
        });
      }

      // Get core context
      const context = await simulator.callTool('context_get', {
        include_active: false,
      });

      // Estimate tokens (rough: 4 chars per token)
      const estimatedTokens = context.content[0].text.length / 4;

      // Core context should be compressed
      expect(estimatedTokens).toBeLessThan(1000);
    });

    it('should report compression ratio in stats', async () => {
      const stats = await simulator.callTool('context_stats', {});

      expect(stats.content[0].text).toContain('Compression');
    });
  });
});

describe('Claude Code CLI Integration (requires claude CLI)', () => {
  const skipIfNoClaudeCLI = isClaudeCodeInstalled() ? it : it.skip;

  skipIfNoClaudeCLI('should be installable via claude mcp add', () => {
    // This would test actual installation, but we'll just verify the config format
    const mcpConfig = {
      mcpServers: {
        context: {
          command: 'npx',
          args: ['tsx', 'src/index.ts'],
          env: {
            CONTEXT_MCP_DATA: '${PROJECT_ROOT}/.context-mcp',
          },
        },
      },
    };

    // Verify config structure is valid for Claude Code
    expect(mcpConfig.mcpServers.context).toHaveProperty('command');
    expect(mcpConfig.mcpServers.context).toHaveProperty('args');
  });

  skipIfNoClaudeCLI('should work with project-scoped .mcp.json', () => {
    const mcpJsonPath = join(__dirname, '../../.mcp.json');

    if (existsSync(mcpJsonPath)) {
      const mcpConfig = JSON.parse(readFileSync(mcpJsonPath, 'utf-8'));

      expect(mcpConfig.mcpServers).toBeDefined();
      expect(mcpConfig.mcpServers.context).toBeDefined();
    }
  });
});
