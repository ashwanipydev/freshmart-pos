const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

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

function createServer({ dataFilePath = path.join(ROOT, 'data', 'freshmart.json'), root = ROOT } = {}) {
  fs.mkdirSync(path.dirname(dataFilePath), { recursive: true });

  function getState() {
    let storedState;
    try {
      storedState = JSON.parse(fs.readFileSync(dataFilePath, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      throw error;
    }
    if (!storedState || typeof storedState !== 'object' || Array.isArray(storedState)) {
      throw new Error('Stored application data must be a JSON object.');
    }
    return Object.fromEntries(
      Object.entries(storedState).map(([key, value]) => [key, JSON.stringify(value)])
    );
  }

  function saveState(state) {
    const storedState = Object.fromEntries(
      Object.entries(state).map(([key, value]) => [key, JSON.parse(value)])
    );
    const temporaryPath = `${dataFilePath}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporaryPath, `${JSON.stringify(storedState, null, 2)}\n`, 'utf8');
      fs.renameSync(temporaryPath, dataFilePath);
    } catch (error) {
      try {
        fs.unlinkSync(temporaryPath);
      } catch (cleanupError) {
        if (cleanupError.code !== 'ENOENT') throw cleanupError;
      }
      throw error;
    }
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
      const currentState = getState();
      if (Object.keys(currentState).length === 0 && Object.keys(state).length > 0) {
        saveState(state);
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
      saveState({ ...getState(), [key]: body.value });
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
    dataFilePath: process.env.DATA_FILE || path.join(ROOT, 'data', 'freshmart.json')
  });
  app.server.listen(port, '127.0.0.1', () => {
    const address = app.server.address();
    console.log(`FreshMart POS running at http://127.0.0.1:${address.port}`);
  });
}

module.exports = { createServer };
