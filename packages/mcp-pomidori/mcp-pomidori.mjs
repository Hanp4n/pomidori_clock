#!/usr/bin/env node
// MCP server exposing the local Pomidori Clock task list to OpenCode.
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { createTasks, listCategories, listTasks, openDb } from './pomidori-db.mjs';

const TOOLS = [
  {
    name: 'list_tasks',
    description: 'List tasks in Pomidori Clock (open tasks by default) with their category tags and pomodoro estimates. Use before creating tasks to avoid duplicates.',
    inputSchema: {
      type: 'object',
      properties: {
        include_completed: { type: 'boolean', description: 'Also return completed tasks (default false).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_categories',
    description: 'List the existing Pomidori Clock category tags.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'create_tasks',
    description:
      'Create tasks in Pomidori Clock from meeting notes. Each task has a title, optional description, estimated pomodoro count (n_pomodoros, default 1), and optional category names. Unknown categories are created automatically.',
    inputSchema: {
      type: 'object',
      properties: {
        tasks: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Short actionable task title.' },
              description: { type: 'string', description: 'Optional details/context from the meeting.' },
              n_pomodoros: { type: 'integer', minimum: 1, description: 'Estimated pomodoros (default 1).' },
              categories: { type: 'array', items: { type: 'string' }, description: 'Category names to tag the task with.' },
            },
            required: ['title'],
            additionalProperties: false,
          },
        },
      },
      required: ['tasks'],
      additionalProperties: false,
    },
  },
];

const server = new Server({ name: 'pomidori-clock', version: '1.0.0' }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const args = request.params.arguments ?? {};
  let db;
  try {
    db = openDb();
    let result;
    switch (request.params.name) {
      case 'list_tasks':
        result = listTasks(db, { includeCompleted: args.include_completed === true });
        break;
      case 'list_categories':
        result = listCategories(db);
        break;
      case 'create_tasks':
        result = createTasks(db, args.tasks);
        break;
      default:
        throw new Error(`Unknown tool: ${request.params.name}`);
    }
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Error: ${error instanceof Error ? error.message : String(error)}` }],
      isError: true,
    };
  } finally {
    db?.close();
  }
});

await server.connect(new StdioServerTransport());
