const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createServer } = require('./server');

async function startServer(dataFilePath, root) {
  const app = createServer({ dataFilePath, ...(root ? { root } : {}) });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  return { app, baseUrl: `http://127.0.0.1:${port}` };
}

test('stores valid application state in a JSON file and reads it back after restart', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'freshmart-json-'));
  const dataFilePath = path.join(directory, 'freshmart.json');
  const { app, baseUrl } = await startServer(dataFilePath);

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

  assert.deepEqual(JSON.parse(fs.readFileSync(dataFilePath, 'utf8')), {
    fm_items: [{ id: 'ITM-1' }]
  });

  const reopened = await startServer(dataFilePath);
  try {
    const response = await fetch(`${reopened.baseUrl}/api/state`);
    assert.deepEqual(await response.json(), { fm_items: '[{"id":"ITM-1"}]' });
  } finally {
    await reopened.app.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('rejects invalid keys and non-JSON values', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'freshmart-json-'));
  const { app, baseUrl } = await startServer(path.join(directory, 'freshmart.json'));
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

test('imports browser data once and does not expose the JSON data file', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'freshmart-json-'));
  const dataFilePath = path.join(directory, 'data', 'freshmart.json');
  fs.mkdirSync(path.join(directory, 'data'), { recursive: true });
  const { app, baseUrl } = await startServer(dataFilePath, directory);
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

    const dataResponse = await fetch(`${baseUrl}/data/freshmart.json`);
    assert.equal(dataResponse.status, 404);
  } finally {
    await app.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
