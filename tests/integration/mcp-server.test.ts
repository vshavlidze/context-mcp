/**
 * Integration tests for MCP Server
 * Tests the full MCP protocol implementation
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { spawn, ChildProcess } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

// MCP JSON-RPC message types
interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: number;
  method: string;
  params?: any;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: number;
  result?: any;
  error?: {
    code: number;
    message: string;
    data?: any;
  };
}

class MCPTestClient {
  private process: ChildProcess | null = null;
  private buffer = '';
  private messageId = 0;
  private pendingRequests = new Map<number, {
    resolve: (value: any) => void;
    reject: (error: Error) => void;
  }>();

  constructor(private serverPath: string, private dataDir: string) {}

  async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.process = spawn('npx', ['tsx', this.serverPath], {
        env: {
          ...process.env,
          CONTEXT_MCP_DATA: this.dataDir,
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      this.process.stdout?.on('data', (data) => {
        this.handleData(data.toString());
      });

      this.process.stderr?.on('data', (data) => {
        const msg = data.toString();
        if (msg.includes('started')) {
          resolve();
        }
      });

      this.process.on('error', reject);

      // Timeout for startup
      setTimeout(() => resolve(), 2000);
    });
  }

  private handleData(data: string): void {
    this.buffer += data;

    // Try to parse complete JSON-RPC messages
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() || '';

    for (const line of lines) {
      if (line.trim()) {
        try {
          const response: JsonRpcResponse = JSON.parse(line);
          const pending = this.pendingRequests.get(response.id);
          if (pending) {
            this.pendingRequests.delete(response.id);
            if (response.error) {
              pending.reject(new Error(response.error.message));
            } else {
              pending.resolve(response.result);
            }
          }
        } catch {
          // Not valid JSON, ignore
        }
      }
    }
  }

  async sendRequest(method: string, params?: any): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = ++this.messageId;

      this.pendingRequests.set(id, { resolve, reject });

      const request: JsonRpcRequest = {
        jsonrpc: '2.0',
        id,
        method,
        params,
      };

      this.process?.stdin?.write(JSON.stringify(request) + '\n');

      // Timeout
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error('Request timeout'));
        }
      }, 5000);
    });
  }

  async stop(): Promise<void> {
    this.process?.kill();
    this.process = null;
  }
}

describe('MCP Server Integration', () => {
  let client: MCPTestClient;
  let tempDir: string;
  const serverPath = join(__dirname, '../../src/mcp/server.ts');

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'context-mcp-integration-'));
    client = new MCPTestClient(serverPath, tempDir);
    await client.start();
  });

  afterAll(async () => {
    await client.stop();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('initialize', () => {
    it('should respond to initialize request', async () => {
      const result = await client.sendRequest('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: {
          name: 'test-client',
          version: '1.0.0',
        },
      });

      expect(result).toBeDefined();
      expect(result.protocolVersion).toBeDefined();
      expect(result.capabilities).toBeDefined();
      expect(result.serverInfo.name).toBe('context-mcp');
    });
  });

  describe('tools/list', () => {
    it('should return list of available tools', async () => {
      const result = await client.sendRequest('tools/list', {});

      expect(result.tools).toBeDefined();
      expect(Array.isArray(result.tools)).toBe(true);

      const toolNames = result.tools.map((t: any) => t.name);
      expect(toolNames).toContain('context_add');
      expect(toolNames).toContain('context_get');
      expect(toolNames).toContain('context_search');
      expect(toolNames).toContain('context_focus');
      expect(toolNames).toContain('context_stats');
    });

    it('should include proper schemas for each tool', async () => {
      const result = await client.sendRequest('tools/list', {});

      for (const tool of result.tools) {
        expect(tool.name).toBeDefined();
        expect(tool.description).toBeDefined();
        expect(tool.inputSchema).toBeDefined();
        expect(tool.inputSchema.type).toBe('object');
      }
    });
  });

  describe('tools/call - context_add', () => {
    it('should add a new context entry', async () => {
      const result = await client.sendRequest('tools/call', {
        name: 'context_add',
        arguments: {
          title: 'Test Architecture Decision',
          content: 'We decided to use microservices because of scalability',
          category: 'architecture',
          priority: 'high',
          level: 'core',
          tags: ['microservices', 'scalability'],
        },
      });

      expect(result.content).toBeDefined();
      expect(result.content[0].type).toBe('text');
      expect(result.content[0].text).toContain('Added context entry');
      expect(result.content[0].text).toContain('Test Architecture Decision');
    });

    it('should auto-generate summary and tags', async () => {
      const result = await client.sendRequest('tools/call', {
        name: 'context_add',
        arguments: {
          title: 'Auto Generated Entry',
          content: 'This is a long content about authentication and security patterns',
          category: 'security',
        },
      });

      expect(result.content[0].text).toContain('Added context entry');
    });
  });

  describe('tools/call - context_get', () => {
    it('should return project context', async () => {
      // First add some context
      await client.sendRequest('tools/call', {
        name: 'context_add',
        arguments: {
          title: 'Core Pattern',
          content: 'Repository pattern for data access',
          category: 'pattern',
          level: 'core',
        },
      });

      const result = await client.sendRequest('tools/call', {
        name: 'context_get',
        arguments: {},
      });

      expect(result.content).toBeDefined();
      expect(result.content[0].type).toBe('text');
      expect(result.content[0].text).toContain('Project Context');
    });

    it('should respect focus_categories filter', async () => {
      const result = await client.sendRequest('tools/call', {
        name: 'context_get',
        arguments: {
          focus_categories: ['architecture'],
        },
      });

      expect(result.content[0].text).toBeDefined();
    });
  });

  describe('tools/call - context_search', () => {
    beforeEach(async () => {
      // Add test data
      await client.sendRequest('tools/call', {
        name: 'context_add',
        arguments: {
          title: 'JWT Authentication',
          content: 'Using JWT tokens with refresh token rotation',
          category: 'security',
          tags: ['jwt', 'auth'],
        },
      });
    });

    it('should search by query', async () => {
      const result = await client.sendRequest('tools/call', {
        name: 'context_search',
        arguments: {
          query: 'JWT',
        },
      });

      expect(result.content[0].text).toContain('JWT');
    });

    it('should return "no results" for non-matching query', async () => {
      const result = await client.sendRequest('tools/call', {
        name: 'context_search',
        arguments: {
          query: 'xyznonexistent123',
        },
      });

      expect(result.content[0].text).toContain('No results');
    });
  });

  describe('tools/call - context_focus', () => {
    it('should set current work focus', async () => {
      const result = await client.sendRequest('tools/call', {
        name: 'context_focus',
        arguments: {
          task: 'Working on authentication module',
          modules: ['auth', 'user'],
        },
      });

      expect(result.content[0].text).toContain('Focus set');
      expect(result.content[0].text).toContain('authentication');
    });
  });

  describe('tools/call - context_stats', () => {
    it('should return database statistics', async () => {
      const result = await client.sendRequest('tools/call', {
        name: 'context_stats',
        arguments: {},
      });

      expect(result.content[0].text).toContain('Statistics');
      expect(result.content[0].text).toContain('CORE');
      expect(result.content[0].text).toContain('ACTIVE');
      expect(result.content[0].text).toContain('ARCHIVE');
    });
  });

  describe('tools/call - context_summarize', () => {
    it('should generate a summary', async () => {
      const result = await client.sendRequest('tools/call', {
        name: 'context_summarize',
        arguments: {
          max_tokens: 200,
        },
      });

      expect(result.content[0].text).toContain('Summary');
    });
  });

  describe('tools/call - context_update', () => {
    it('should update an existing entry', async () => {
      // First add an entry
      const addResult = await client.sendRequest('tools/call', {
        name: 'context_add',
        arguments: {
          title: 'Entry to Update',
          content: 'Original content',
          category: 'feature',
        },
      });

      // Extract ID from response
      const idMatch = addResult.content[0].text.match(/ID: ([a-f0-9]+)/);
      expect(idMatch).toBeDefined();
      const entryId = idMatch[1];

      // Update it
      const updateResult = await client.sendRequest('tools/call', {
        name: 'context_update',
        arguments: {
          id: entryId,
          title: 'Updated Entry Title',
        },
      });

      expect(updateResult.content[0].text).toContain('Updated');
      expect(updateResult.content[0].text).toContain('Updated Entry Title');
    });
  });

  describe('tools/call - context_delete', () => {
    it('should delete an entry', async () => {
      // First add an entry
      const addResult = await client.sendRequest('tools/call', {
        name: 'context_add',
        arguments: {
          title: 'Entry to Delete',
          content: 'Will be deleted',
          category: 'bug',
        },
      });

      const idMatch = addResult.content[0].text.match(/ID: ([a-f0-9]+)/);
      const entryId = idMatch![1];

      // Delete it
      const deleteResult = await client.sendRequest('tools/call', {
        name: 'context_delete',
        arguments: {
          id: entryId,
        },
      });

      expect(deleteResult.content[0].text).toContain('Deleted');
    });
  });

  describe('tools/call - context_relate', () => {
    it('should create relationship between entries', async () => {
      // Add two entries
      const entry1Result = await client.sendRequest('tools/call', {
        name: 'context_add',
        arguments: {
          title: 'Parent Entry',
          content: 'Parent content',
          category: 'architecture',
        },
      });

      const entry2Result = await client.sendRequest('tools/call', {
        name: 'context_add',
        arguments: {
          title: 'Child Entry',
          content: 'Child content',
          category: 'architecture',
        },
      });

      const id1 = entry1Result.content[0].text.match(/ID: ([a-f0-9]+)/)[1];
      const id2 = entry2Result.content[0].text.match(/ID: ([a-f0-9]+)/)[1];

      // Create relationship
      const relateResult = await client.sendRequest('tools/call', {
        name: 'context_relate',
        arguments: {
          from_id: id1,
          to_id: id2,
        },
      });

      expect(relateResult.content[0].text).toContain('relationship');
    });
  });

  describe('resources/list', () => {
    it('should return available resources', async () => {
      const result = await client.sendRequest('resources/list', {});

      expect(result.resources).toBeDefined();
      expect(Array.isArray(result.resources)).toBe(true);

      const uris = result.resources.map((r: any) => r.uri);
      expect(uris).toContain('context://core');
      expect(uris).toContain('context://active');
      expect(uris).toContain('context://stats');
    });
  });

  describe('resources/read', () => {
    it('should read core context resource', async () => {
      const result = await client.sendRequest('resources/read', {
        uri: 'context://core',
      });

      expect(result.contents).toBeDefined();
      expect(result.contents[0].mimeType).toBe('text/markdown');
    });

    it('should read active context resource', async () => {
      const result = await client.sendRequest('resources/read', {
        uri: 'context://active',
      });

      expect(result.contents).toBeDefined();
    });

    it('should read stats resource', async () => {
      const result = await client.sendRequest('resources/read', {
        uri: 'context://stats',
      });

      expect(result.contents).toBeDefined();
    });
  });

  describe('prompts/list', () => {
    it('should return available prompts', async () => {
      const result = await client.sendRequest('prompts/list', {});

      expect(result.prompts).toBeDefined();
      expect(Array.isArray(result.prompts)).toBe(true);

      const names = result.prompts.map((p: any) => p.name);
      expect(names).toContain('project_start');
      expect(names).toContain('remember_decision');
    });
  });

  describe('prompts/get', () => {
    it('should return project_start prompt', async () => {
      const result = await client.sendRequest('prompts/get', {
        name: 'project_start',
      });

      expect(result.messages).toBeDefined();
      expect(result.messages[0].content.text).toContain('context_get');
    });

    it('should return remember_decision prompt with arguments', async () => {
      const result = await client.sendRequest('prompts/get', {
        name: 'remember_decision',
        arguments: {
          what: 'Use Redis',
          why: 'Better performance',
        },
      });

      expect(result.messages).toBeDefined();
      expect(result.messages[0].content.text).toContain('Use Redis');
    });
  });
});
