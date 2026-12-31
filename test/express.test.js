import {describe, it, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {calculateOrderTotal} from '../src/pricing.js';
import {calculatePickupDate, formatLocalDate} from '../src/dates.js';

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

async function startServerWithDb(dbPath) {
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
  }

  return {baseUrl, port, stop};
}

describe('Shared pricing rules (src/pricing.js)', () => {
  it('calculates regular prices below, at, and above 5 kg', () => {
    assert.equal(calculateOrderTotal('wash_dry', 3, false), 60000);
    assert.equal(calculateOrderTotal('wash_dry', 5, false), 90000);
    assert.equal(calculateOrderTotal('wash_dry', 7, false), 126000);
    assert.equal(calculateOrderTotal('wash', 5, false), 67500);
    assert.equal(calculateOrderTotal('wash_iron', 5, false), 135000);
  });

  it('adds 30% express surcharge after applying the 10% discount', () => {
    assert.equal(calculateOrderTotal('wash_dry', 3, true), 78000);
    assert.equal(calculateOrderTotal('wash_dry', 5, true), 117000);
    assert.equal(calculateOrderTotal('wash', 5, true), 87750);
    assert.equal(calculateOrderTotal('wash_iron', 5, true), 175500);
  });

  it('safely returns 0 for prototype keys, unknown services, or non-finite weights', () => {
    assert.equal(calculateOrderTotal('toString', 5, false), 0);
    assert.equal(calculateOrderTotal('constructor', 5, true), 0);
    assert.equal(calculateOrderTotal('unknown', 5, false), 0);
    assert.equal(calculateOrderTotal('wash_dry', Infinity, false), 0);
    assert.equal(calculateOrderTotal('wash_dry', NaN, true), 0);
    assert.equal(calculateOrderTotal('wash_dry', 0, true), 0);
  });
});

describe('Deterministic local date calculations (src/dates.js)', () => {
  it('returns same-day pickup for express and +2 days for regular orders on fixed dates', () => {
    const fixedMidMonth = new Date(2026, 11, 21, 19, 40, 0); // 2026-12-21 19:40 local
    assert.equal(formatLocalDate(fixedMidMonth, 0), '2026-12-21');
    assert.equal(calculatePickupDate(fixedMidMonth, true), '2026-12-21');
    assert.equal(calculatePickupDate(fixedMidMonth, false), '2026-12-23');

    const fixedYearEndLate = new Date(2026, 11, 31, 23, 55, 0); // 2026-12-31 23:55 local
    assert.equal(formatLocalDate(fixedYearEndLate, 0), '2026-12-31');
    assert.equal(calculatePickupDate(fixedYearEndLate, true), '2026-12-31');
    assert.equal(calculatePickupDate(fixedYearEndLate, false), '2027-01-02');

    const fixedLeapYear = new Date(2024, 1, 28, 8, 0, 0); // 2024-02-28 local
    assert.equal(calculatePickupDate(fixedLeapYear, true), '2024-02-28');
    assert.equal(calculatePickupDate(fixedLeapYear, false), '2024-03-01');
  });
});

describe('Express laundry API integration', () => {
  let tempDir;
  let dbPath;
  let server;

  before(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'laundry-express-api-'));
    dbPath = join(tempDir, 'test.db');
    server = await startServerWithDb(dbPath);
  });

  after(async () => {
    if (server) await server.stop();
    if (tempDir) rmSync(tempDir, {recursive: true, force: true});
  });

  it('creates regular orders (<5 kg, 5 kg, >5 kg) matching shared preview logic and +2 day pickup', async () => {
    const cases = [
      {customer: 'Regular 3kg', phone: '0902000001', service: 'wash_dry', weight: 3, expected: 60000},
      {customer: 'Regular 5kg', phone: '0902000002', service: 'wash_dry', weight: 5, expected: 90000},
      {customer: 'Regular 7kg', phone: '0902000003', service: 'wash_dry', weight: 7, expected: 126000},
    ];

    for (const c of cases) {
      const res = await fetch(`${server.baseUrl}/api/orders`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          customer: c.customer,
          phone: c.phone,
          service: c.service,
          weight: c.weight,
          express: false,
        }),
      });
      assert.equal(res.status, 201);
      const order = await res.json();
      assert.equal(order.total, c.expected);
      assert.equal(order.total, calculateOrderTotal(c.service, c.weight, false));
      assert.equal(order.express, false);

      const [y, m, d] = order.receivedDate.split('-').map(Number);
      const expectedPickup = formatLocalDate(new Date(y, m - 1, d), 2);
      assert.equal(order.pickupDate, expectedPickup);
    }
  });

  it('creates express orders (3 kg = 78000, 5 kg = 117000) with same-day pickup and boolean express=true', async () => {
    const cases = [
      {customer: 'Express 3kg', phone: '0902000011', service: 'wash_dry', weight: 3, expected: 78000},
      {customer: 'Express 5kg', phone: '0902000012', service: 'wash_dry', weight: 5, expected: 117000},
    ];

    for (const c of cases) {
      const res = await fetch(`${server.baseUrl}/api/orders`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          customer: c.customer,
          phone: c.phone,
          service: c.service,
          weight: c.weight,
          express: true,
        }),
      });
      assert.equal(res.status, 201);
      const order = await res.json();
      assert.equal(order.total, c.expected);
      assert.equal(order.total, calculateOrderTotal(c.service, c.weight, true));
      assert.equal(order.express, true);
      assert.equal(order.pickupDate, order.receivedDate);
    }
  });

  it('defaults express to false when omitted by legacy clients and rejects non-boolean express values', async () => {
    const legacyRes = await fetch(`${server.baseUrl}/api/orders`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        customer: 'Legacy Client',
        phone: '0902000020',
        service: 'wash_dry',
        weight: 3,
      }),
    });
    assert.equal(legacyRes.status, 201);
    const legacyOrder = await legacyRes.json();
    assert.equal(legacyOrder.express, false);
    assert.equal(legacyOrder.total, 60000);
    const [y, m, d] = legacyOrder.receivedDate.split('-').map(Number);
    assert.equal(legacyOrder.pickupDate, formatLocalDate(new Date(y, m - 1, d), 2));

    const nullRes = await fetch(`${server.baseUrl}/api/orders`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        customer: 'Null Express',
        phone: '0902000022',
        service: 'wash_dry',
        weight: 3,
        express: null,
      }),
    });
    assert.equal(nullRes.status, 201);
    assert.equal((await nullRes.json()).express, false);

    for (const invalidExpress of ['true', 'false', 1, 0, {}]) {
      const badRes = await fetch(`${server.baseUrl}/api/orders`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          customer: 'Invalid Express',
          phone: '0902000021',
          service: 'wash_dry',
          weight: 3,
          express: invalidExpress,
        }),
      });
      assert.equal(badRes.status, 400);
    }
  });

  it('keeps existing search, status filter, lifecycle, and daily report working with express orders', async () => {
    const createRes = await fetch(`${server.baseUrl}/api/orders`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        customer: 'Khách Báo Cáo Gấp',
        phone: '0902000099',
        service: 'wash_dry',
        weight: 5,
        express: true,
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.total, 117000);

    // Search by phone & filter by status
    const searchRes = await fetch(`${server.baseUrl}/api/orders?q=0902000099&status=received`);
    assert.equal(searchRes.status, 200);
    const found = await searchRes.json();
    assert.equal(found.length, 1);
    assert.equal(found[0].id, created.id);
    assert.equal(found[0].express, true);

    // Full status lifecycle: received -> washing -> ready -> delivered
    for (const nextStatus of ['washing', 'ready', 'delivered']) {
      const stepRes = await fetch(`${server.baseUrl}/api/orders/${created.id}/status`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({status: nextStatus}),
      });
      assert.equal(stepRes.status, 200);
      assert.equal((await stepRes.json()).status, nextStatus);
    }

    // Invalid transition after delivered returns 409
    const invalidStep = await fetch(`${server.baseUrl}/api/orders/${created.id}/status`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({status: 'cancelled'}),
    });
    assert.equal(invalidStep.status, 409);

    // Report includes delivered express order total (seed Anh Dũng 45000 + 117000 = 162000)
    const reportRes = await fetch(`${server.baseUrl}/api/report?date=${created.receivedDate}`);
    assert.equal(reportRes.status, 200);
    const report = await reportRes.json();
    assert.equal(report.count, 2);
    assert.equal(report.revenue, 162000);
  });

  it('returns boolean express field in GET /api/orders and POST /api/orders/:id/status', async () => {
    const listRes = await fetch(`${server.baseUrl}/api/orders`);
    assert.equal(listRes.status, 200);
    const list = await listRes.json();
    assert.ok(list.length > 0);
    for (const item of list) {
      assert.equal(typeof item.express, 'boolean');
    }

    const expressOrder = list.find((item) => item.customer === 'Express 3kg');
    assert.ok(expressOrder);
    assert.equal(expressOrder.express, true);

    const statusRes = await fetch(`${server.baseUrl}/api/orders/${expressOrder.id}/status`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({status: 'washing'}),
    });
    assert.equal(statusRes.status, 200);
    const updated = await statusRes.json();
    assert.equal(updated.status, 'washing');
    assert.equal(updated.express, true);
  });
});

describe('SQLite legacy database migration and idempotency', () => {
  let tempDir;
  let legacyDbPath;

  before(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'laundry-express-migration-'));
    legacyDbPath = join(tempDir, 'legacy-shop.db');

    // Create database using exact legacy 10-column schema (without express column)
    const db = new DatabaseSync(legacyDbPath);
    db.exec(`CREATE TABLE orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer TEXT, phone TEXT, service TEXT, weight REAL, total INTEGER,
      status TEXT, received_date TEXT, pickup_date TEXT, delivered_date TEXT
    )`);
    const ins = db.prepare(
      'INSERT INTO orders (customer,phone,service,weight,total,status,received_date,pickup_date,delivered_date) VALUES (?,?,?,?,?,?,?,?,?)'
    );
    ins.run('Anh Dũng', '0901000111', 'wash', 3, 45000, 'delivered', '2026-12-29', '2026-12-31', '2026-12-31');
    ins.run('Chị Mai', '0901000222', 'wash_iron', 2, 60000, 'ready', '2026-12-29', '2026-12-31', null);
    ins.run('Bác Tâm', '0901000333', 'wash_dry', 7, 126000, 'washing', '2026-12-30', '2027-01-01', null);
    ins.run('Chị Hạnh', '0901000444', 'wash_dry', 5, 100000, 'received', '2026-12-31', '2027-01-02', null);
    db.close();
  });

  after(() => {
    if (tempDir) rmSync(tempDir, {recursive: true, force: true});
  });

  it('migrates legacy DB preserving all rows/totals/IDs/dates with express=false and is idempotent on restart', async () => {
    // First boot performs migration
    const firstRun = await startServerWithDb(legacyDbPath);
    try {
      const res = await fetch(`${firstRun.baseUrl}/api/orders`);
      assert.equal(res.status, 200);
      const orders = await res.json();
      assert.equal(orders.length, 4);

      const byId = new Map(orders.map((o) => [o.id, o]));
      assert.deepEqual(byId.get(1), {
        id: 1,
        customer: 'Anh Dũng',
        phone: '0901000111',
        service: 'wash',
        weight: 3,
        total: 45000,
        status: 'delivered',
        receivedDate: '2026-12-29',
        pickupDate: '2026-12-31',
        deliveredDate: '2026-12-31',
        express: false,
      });
      assert.deepEqual(byId.get(4), {
        id: 4,
        customer: 'Chị Hạnh',
        phone: '0901000444',
        service: 'wash_dry',
        weight: 5,
        total: 100000,
        status: 'received',
        receivedDate: '2026-12-31',
        pickupDate: '2027-01-02',
        deliveredDate: null,
        express: false,
      });
      for (const order of orders) {
        assert.equal(order.express, false);
      }
    } finally {
      await firstRun.stop();
    }

    // Verify SQLite schema directly
    const checkDb = new DatabaseSync(legacyDbPath, {readOnly: true});
    try {
      const columns = checkDb.prepare('PRAGMA table_info(orders)').all();
      const expressCol = columns.find((c) => c.name === 'express');
      assert.ok(expressCol);
      assert.equal(expressCol.type, 'INTEGER');
      assert.equal(expressCol.notnull, 1);
      assert.equal(expressCol.dflt_value, '0');
      const integrityRows = checkDb.prepare('PRAGMA integrity_check').all();
      assert.equal(integrityRows.length, 1);
      assert.equal(integrityRows[0].integrity_check, 'ok');
    } finally {
      checkDb.close();
    }

    // Second boot on already-migrated DB must succeed idempotently
    const secondRun = await startServerWithDb(legacyDbPath);
    try {
      const createRes = await fetch(`${secondRun.baseUrl}/api/orders`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          customer: 'Khách Gấp Sau Migration',
          phone: '0903000111',
          service: 'wash_dry',
          weight: 5,
          express: true,
        }),
      });
      assert.equal(createRes.status, 201);
      const created = await createRes.json();
      assert.equal(created.id, 5);
      assert.equal(created.total, 117000);
      assert.equal(created.express, true);

      const listRes = await fetch(`${secondRun.baseUrl}/api/orders`);
      const allOrders = await listRes.json();
      assert.equal(allOrders.length, 5);
      assert.equal(allOrders.find((o) => o.id === 4).total, 100000);
      assert.equal(allOrders.find((o) => o.id === 4).express, false);
    } finally {
      await secondRun.stop();
    }
  });
});
