const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const MAX_BODY_BYTES = 1024 * 1024;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => {
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body is too large.'), { status: 413 }));
        request.destroy();
      }
    });
    request.on('end', () => {
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error('Request body must be valid JSON.'), { status: 400 }));
      }
    });
    request.on('error', reject);
  });
}

function isValidStateEntry(key, value) {
  if (!/^fm_[a-z_]+$/.test(key) || typeof value !== 'string') return false;
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}

function createServer({ databasePath = path.join(ROOT, 'data', 'freshmart.sqlite'), root = ROOT } = {}) {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const database = new DatabaseSync(databasePath);
  database.exec(`
    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  const selectState = database.prepare('SELECT key, value FROM app_state');
  const saveState = database.prepare(`
    INSERT INTO app_state (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `);

  function getState() {
    return Object.fromEntries(selectState.all().map(row => [row.key, row.value]));
  }

  async function handleRequest(request, response) {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/api/state' && request.method === 'GET') {
      return sendJson(response, 200, getState());
    }

    if (url.pathname === '/api/state' && request.method === 'POST') {
      const state = await readJson(request);
      if (!state || typeof state !== 'object' || Array.isArray(state) ||
          Object.entries(state).some(([key, value]) => !isValidStateEntry(key, value))) {
        return sendJson(response, 400, { error: 'State must contain valid FreshMart JSON values.' });
      }
      if (selectState.all().length === 0) {
        database.exec('BEGIN');
        try {
          for (const [key, value] of Object.entries(state)) saveState.run(key, value);
          database.exec('COMMIT');
        } catch (error) {
          database.exec('ROLLBACK');
          throw error;
        }
      }
      return sendJson(response, 200, getState());
    }

    const stateKey = url.pathname.match(/^\/api\/state\/([^/]+)$/);
    if (stateKey && request.method === 'PUT') {
      const key = decodeURIComponent(stateKey[1]);
      const body = await readJson(request);
      if (!body || !isValidStateEntry(key, body.value)) {
        return sendJson(response, 400, { error: 'Provide a valid FreshMart state key and JSON value.' });
      }
      saveState.run(key, body.value);
      return sendJson(response, 200, { saved: true });
    }

    if (url.pathname.startsWith('/api/')) {
      return sendJson(response, 404, { error: 'API route not found.' });
    }

    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    if (pathname.split('/').some(segment => segment.startsWith('.')) ||
        pathname.startsWith('/data/') ||
        ['/server.js', '/server.test.js', '/package.json', '/README.txt'].includes(pathname)) {
      return sendJson(response, 404, { error: 'File not found.' });
    }
    const filePath = path.resolve(root, `.${pathname}`);
    if (filePath !== root && !filePath.startsWith(`${path.resolve(root)}${path.sep}`)) {
      return sendJson(response, 403, { error: 'File access denied.' });
    }
    let file;
    try {
      file = fs.readFileSync(filePath);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') {
        return sendJson(response, 404, { error: 'File not found.' });
      }
      throw error;
    }
    response.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff'
    });
    response.end(file);
  }

  const server = http.createServer((request, response) => {
    handleRequest(request, response).catch(error => {
      if (!response.headersSent) {
        sendJson(response, error.status || 500, { error: error.message || 'Internal server error.' });
      } else {
        response.destroy(error);
      }
    });
  });

  return {
    server,
    close() {
      return new Promise((resolve, reject) => {
        server.close(error => {
          database.close();
          if (error) reject(error);
          else resolve();
        });
      });
    }
  };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const app = createServer({
    databasePath: process.env.DATABASE_PATH || path.join(ROOT, 'data', 'freshmart.sqlite')
  });
  app.server.listen(port, '127.0.0.1', () => {
    const address = app.server.address();
    console.log(`FreshMart POS running at http://127.0.0.1:${address.port}`);
  });
}

module.exports = { createServer };
