const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createServer } = require('./server');

async function startServer(databasePath, root) {
  const app = createServer({ databasePath, ...(root ? { root } : {}) });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  return { app, baseUrl: `http://127.0.0.1:${port}` };
}

test('stores valid application state in SQLite and reads it back', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'freshmart-sqlite-'));
  const databasePath = path.join(directory, 'test.sqlite');
  const { app, baseUrl } = await startServer(databasePath);

  try {
    const save = await fetch(`${baseUrl}/api/state/fm_items`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: JSON.stringify([{ id: 'ITM-1' }]) })
    });
    assert.equal(save.status, 200);
  } finally {
    await app.close();
  }

  const reopened = await startServer(databasePath);
  try {
    const response = await fetch(`${reopened.baseUrl}/api/state`);
    assert.deepEqual(await response.json(), { fm_items: '[{"id":"ITM-1"}]' });
  } finally {
    await reopened.app.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('rejects invalid keys and non-JSON values', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'freshmart-sqlite-'));
  const { app, baseUrl } = await startServer(path.join(directory, 'test.sqlite'));
  try {
    const response = await fetch(`${baseUrl}/api/state/other_key`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 'not-json' })
    });
    assert.equal(response.status, 400);
  } finally {
    await app.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('imports browser data once and does not expose the database file', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'freshmart-sqlite-'));
  const databasePath = path.join(directory, 'data', 'test.sqlite');
  fs.mkdirSync(path.join(directory, 'data'), { recursive: true });
  const { app, baseUrl } = await startServer(databasePath, directory);
  try {
    const migration = await fetch(`${baseUrl}/api/state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fm_items: '[{"id":"ITM-2"}]' })
    });
    assert.equal(migration.status, 200);

    const secondMigration = await fetch(`${baseUrl}/api/state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fm_items: '[]' })
    });
    assert.deepEqual(await secondMigration.json(), { fm_items: '[{"id":"ITM-2"}]' });

    const databaseResponse = await fetch(`${baseUrl}/data/test.sqlite`);
    assert.equal(databaseResponse.status, 404);
  } finally {
    await app.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
