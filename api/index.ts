/**
 * Shopilala Proxy API - Vercel Serverless Function
 * Forwards POST /proxy/get-with-body to GET+body requests for Shoalter API
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import http from 'node:http';
import https from 'node:https';

const app = new Hono();

// CORS
app.use('*', cors({
  origin: ['*'],
  credentials: true,
}));

// Health check
app.get('/health', (c) => c.json({
  status: 'ok',
  timestamp: new Date().toISOString(),
  platform: 'vercel'
}));

// Proxy endpoint
app.post('/proxy/get-with-body', async (c) => {
  try {
    const { url, headers, body } = await c.req.json();

    if (!url) {
      return c.json({ error: 'url is required' }, { status: 400 });
    }

    console.log(`[Proxy] Forwarding to ${url}`);

    const parsedUrl = new URL(url);
    const bodyObj = typeof body === 'string' ? JSON.parse(body) : body;
    const bodyStr = JSON.stringify(bodyObj);
    const isHttps = parsedUrl.protocol === 'https:';
    const requester = isHttps ? https : http;

    const proxyHeaders: Record<string, string> = {
      ...headers,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(bodyStr).toString(),
    };

    const result = await new Promise<{ status: number; data: any }>((resolve, reject) => {
      const req = requester.request({
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (isHttps ? 443 : 80),
        path: parsedUrl.pathname + parsedUrl.search,
        method: 'GET',
        headers: proxyHeaders,
      }, (res) => {
        let data = '';
        res.on('data', (chunk: Buffer) => { data += chunk.toString(); });
        res.on('end', () => {
          console.log(`[Proxy] Response status=${res.statusCode}`);
          try {
            resolve({ status: res.statusCode || 500, data: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode || 500, data });
          }
        });
      });

      req.on('error', (err: Error) => reject(err));
      req.write(bodyStr); // Write body to GET request
      req.end();
    });

    return c.json(result.data, result.status as any);
  } catch (error: any) {
    console.error('[Proxy] Error:', error.message);
    return c.json({ error: error.message }, { status: 500 });
  }
});

// Export for Vercel
export default app;
export const GET = app.fetch;
export const POST = app.fetch;
export const PUT = app.fetch;
export const DELETE = app.fetch;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
