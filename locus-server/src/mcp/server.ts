import { Context, Hono } from 'hono';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { mcpAuthMiddleware } from './auth';
import { registerReadTools, registerWriteTools } from './tools';

export const isMcpWriteEnabled = (): boolean =>
  process.env.MCP_ALLOW_WRITE?.trim().toLowerCase() === 'true';

export const createLocusMcpServer = () => {
  const server = new McpServer({
    name: 'locus-server',
    version: '0.1.0',
  });

  registerReadTools(server);
  if (isMcpWriteEnabled()) {
    registerWriteTools(server);
  }

  return server;
};

export const handleMcpRequest = async (c: Context) => {
  if (c.req.method !== 'POST') {
    c.header('Allow', 'POST');
    return c.json(
      {
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Method not allowed.' },
        id: null,
      },
      405,
    );
  }

  const server = createLocusMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    return await transport.handleRequest(c.req.raw);
  } catch (error) {
    console.error('[MCP] Failed to handle MCP request:', error);
    return c.json(
      {
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal server error' },
        id: null,
      },
      500,
    );
  } finally {
    await transport.close();
    await server.close();
  }
};

export const createMcpRouter = () => {
  const mcp = new Hono();
  mcp.use('*', mcpAuthMiddleware);
  mcp.all('/', handleMcpRequest);
  return mcp;
};
