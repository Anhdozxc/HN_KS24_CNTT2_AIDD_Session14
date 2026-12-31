import {describe, it, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const {port} = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function startTestServer() {
  const tempDir = mkdtempSync(join(tmpdir(), 'laundry-shop-test-'));
  const dbPath = join(tempDir, 'test.db');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(process.execPath, ['server.js'], {
    cwd: projectRoot,
    env: {...process.env, PORT: String(port), DB_PATH: dbPath},
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  await new Promise((resolve, reject) => {
    let stderr = '';
    const timeout = setTimeout(() => {
      reject(new Error(`Server did not start in time. stderr: ${stderr}`));
    }, 8000);

    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes(`http://localhost:${port}`)) {
        clearTimeout(timeout);
        resolve();
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Server exited prematurely with code ${code}. stderr: ${stderr}`));
    });
  });

  async function stop() {
    if (child.exitCode === null) {
      await new Promise((resolve) => {
        child.once('exit', resolve);
        child.kill();
      });
    }
    rmSync(tempDir, {recursive: true, force: true});
  }

  return {baseUrl, dbPath, tempDir, stop};
}

describe('POST /api/orders discount calculation (Bug Ticket #7)', () => {
  let ctx;

  before(async () => {
    ctx = await startTestServer();
  });

  after(async () => {
    if (ctx) await ctx.stop();
  });

  it('applies 10% discount for exactly 5 kg wash_dry (expected 90000)', async () => {
    const res = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        customer: 'Chị Hạnh (test)',
        phone: '0901234567',
        service: 'wash_dry',
        weight: 5,
      }),
    });
    assert.equal(res.status, 201);
    const order = await res.json();
    assert.equal(order.total, 90000);
  });

  it('applies 10% discount at 5 kg for wash (67500) and wash_iron (135000)', async () => {
    const washRes = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        customer: 'Test Wash 5kg',
        phone: '0901234568',
        service: 'wash',
        weight: 5,
      }),
    });
    assert.equal(washRes.status, 201);
    assert.equal((await washRes.json()).total, 67500);

    const ironRes = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        customer: 'Test Iron 5kg',
        phone: '0901234569',
        service: 'wash_iron',
        weight: 5,
      }),
    });
    assert.equal(ironRes.status, 201);
    assert.equal((await ironRes.json()).total, 135000);
  });

  it('does not apply discount below 5 kg and keeps 10% discount above 5 kg', async () => {
    const underRes = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        customer: 'Test Under 5kg',
        phone: '0901234570',
        service: 'wash_dry',
        weight: 4.9,
      }),
    });
    assert.equal(underRes.status, 201);
    assert.equal((await underRes.json()).total, 98000);

    const overRes = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        customer: 'Test Over 5kg',
        phone: '0901234571',
        service: 'wash_dry',
        weight: 7,
      }),
    });
    assert.equal(overRes.status, 201);
    assert.equal((await overRes.json()).total, 126000);
  });
});
