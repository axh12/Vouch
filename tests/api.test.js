// End-to-end API tests. Run with: npm test
// Starts the real server on a throwaway database, then walks a full intro lifecycle.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}/api`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vouch-test-'));
let server;

function client() {
  let cookie = '';
  const call = async (method, p, body) => {
    const r = await fetch(BASE + p, {
      method, headers: { 'content-type': 'application/json', cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const data = await r.json();
    return { status: r.status, data };
  };
  const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
  return { call, ok, login: (email) => ok('POST', '/login', { email, password: 'vouch123' }) };
}

before(async () => {
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT, DB_PATH: path.join(dir, 'test.db'), DEMO_MODE: 'true', LOGIN_LIMIT: '1000' }, stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + '/config'); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error('server did not start');
});
after(async () => {
  // Wait for the server to exit before deleting: Windows won't remove a database file that is still open.
  if (server.exitCode === null && server.signalCode === null) {
    await new Promise((resolve) => { server.once('exit', resolve); server.kill(); });
  }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test('rejects wrong password and unverified sign-ups', async () => {
  const c = client();
  assert.equal((await c.call('POST', '/login', { email: 'ananya@vouch.demo', password: 'nope' })).status, 401);
  const bad = await c.call('POST', '/signup', { email: 'x@y.com', password: 'secret1', name: 'X', elitmus_id: '12345', consent: true });
  assert.equal(bad.status, 400);
  const noConsent = await c.call('POST', '/signup', { email: 'x@y.com', password: 'secret1', name: 'X', elitmus_id: 'EL20231234' });
  assert.equal(noConsent.status, 400);
});

test('hides identity before reveal; earned slots cap new intros', async () => {
  const a = client(); await a.login('ananya@vouch.demo');
  const home = await a.ok('GET', '/home');
  const hidden = home.intros.find((d) => d.status === 'rounds');
  assert.equal(hidden.other.name, undefined, 'name must be hidden before reveal');
  assert.equal(hidden.other.photo, undefined, 'photo must be hidden before reveal');
  assert.equal(home.slots.slots, 2, 'one vouched meet = 2 slots');
  assert.equal((await a.call('POST', '/intros/request')).status, 400, 'no new intro when slots are full');

  const s = client(); await s.login('sneha@vouch.demo');
  const sh = await s.ok('GET', '/home');
  assert.equal(sh.slots.slots, 1, 'a no-show never drops below 1 slot');
  assert.equal(sh.slots.noShows, 1);
});

test('a stood-up person is paid the no-show pledge (seeded history)', async () => {
  const r = client(); await r.login('rohan@vouch.demo');
  const net = (await r.ok('GET', '/me/export')).payments.reduce((t, x) => t + x.amount, 0);
  assert.equal(net, 119, 'Rohan got his ₹149 back plus ₹119 of the no-show pledge');
});

async function partnerOf(introId, me) {
  for (const name of ['aditya', 'nikhil', 'siddharth', 'farhan', 'rahul', 'vikram', 'sam', 'kavya', 'ishita', 'divya', 'zoya', 'tanvi']) {
    if (name === me) continue;
    const c = client(); await c.login(`${name}@vouch.demo`);
    if ((await c.call('GET', `/intros/${introId}`)).status === 200) return c;
  }
}

test('blind pass: nobody learns who passed', async () => {
  const v = client(); await v.login('vikram@vouch.demo');
  const m = await v.ok('POST', '/intros/request');
  const q = await partnerOf(m.id, 'vikram');
  for (const c of [v, q]) await c.ok('POST', `/intros/${m.id}/answer`, { round: 1, order: [0, 1, 2, 3, 4] });
  for (const c of [v, q]) await c.ok('POST', `/intros/${m.id}/answer`, { round: 2, text: 'Something honest.' });
  for (const c of [v, q]) await c.ok('POST', `/intros/${m.id}/answer`, { round: 3, picks: [0, 0, 0, 0, 0], guesses: [1, 1, 1, 1, 1] });
  await v.ok('POST', `/intros/${m.id}/reveal`, { choice: 'yes' });
  await q.ok('POST', `/intros/${m.id}/reveal`, { choice: 'no' });
  const seenByV = await v.ok('GET', `/intros/${m.id}`);
  const seenByQ = await q.ok('GET', `/intros/${m.id}`);
  assert.equal(seenByV.closed_reason, 'not_mutual');
  assert.equal(seenByQ.closed_reason, 'not_mutual');
  assert.equal(JSON.stringify(seenByV).includes('"no"'), false, 'the other person\'s choice is never sent');
});

test('full lifecycle: match → rank / answer / read → reveal → experience meet → check-in → settle', async () => {
  const p = client(); await p.login('priya@vouch.demo');
  const m = await p.ok('POST', '/intros/request');
  assert.equal(m.matched, true);
  const q = await partnerOf(m.id, 'priya');
  assert.ok(q, 'partner found');

  await p.ok('POST', `/intros/${m.id}/answer`, { round: 1, order: [3, 0, 4, 1, 2] });
  let view = await q.ok('GET', `/intros/${m.id}`);
  assert.equal(view.rounds[0].theirs, null, 'cannot see partner answer before answering');
  assert.equal((await q.call('POST', `/intros/${m.id}/answer`, { round: 1, order: [0, 0, 1, 2, 3] })).status, 400, 'ranking must be a permutation');
  await q.ok('POST', `/intros/${m.id}/answer`, { round: 1, order: [3, 0, 4, 1, 2] });
  assert.equal((await p.ok('GET', `/intros/${m.id}`)).rounds[0].agreement, 100, 'identical rankings = 100% aligned');
  for (const c of [p, q]) await c.ok('POST', `/intros/${m.id}/answer`, { round: 2, text: 'Learning to cook.' });
  await p.ok('POST', `/intros/${m.id}/answer`, { round: 3, picks: [0, 1, 0, 1, 0], guesses: [0, 1, 0, 1, 0] });
  await q.ok('POST', `/intros/${m.id}/answer`, { round: 3, picks: [0, 1, 0, 1, 1], guesses: [1, 0, 1, 0, 1] });
  view = await p.ok('GET', `/intros/${m.id}`);
  assert.equal(view.status, 'reveal');
  assert.equal(view.rounds[2].iRead, 4, 'Priya guessed 4 of 5 of their picks');
  assert.equal(view.rounds[2].theyRead, 0);

  await p.ok('POST', `/intros/${m.id}/reveal`, { choice: 'yes' });
  await q.ok('POST', `/intros/${m.id}/reveal`, { choice: 'yes' });
  view = await p.ok('GET', `/intros/${m.id}`);
  assert.equal(view.status, 'open');
  assert.ok(view.other.name, 'name visible after mutual reveal');

  const exps = await p.ok('GET', '/experiences');
  const x = exps[0];
  const t = new Date(Date.now() + 864e5); t.setUTCHours(12, 30, 0, 0); // 6 pm IST
  await p.ok('POST', `/intros/${m.id}/meets`, { venue_id: x.venue_id, experience_id: x.id, starts_at: t.toISOString() });
  const meetId = (await q.ok('GET', `/intros/${m.id}`)).meet.id;
  await q.ok('POST', `/meets/${meetId}/respond`, { accept: true });
  await p.ok('POST', `/meets/${meetId}/pay`);
  await q.ok('POST', `/meets/${meetId}/pay`);
  const code = (await p.ok('GET', `/intros/${m.id}`)).meet.demoCode;
  assert.equal((await p.call('POST', `/meets/${meetId}/checkin`, { code: 'WRONG' })).status, 400);
  for (const c of [p, q]) await c.ok('POST', `/meets/${meetId}/checkin`, { code });
  await p.ok('POST', `/meets/${meetId}/signal`, { signal: 'again' });
  await q.ok('POST', `/meets/${meetId}/signal`, { signal: 'again' });

  view = await p.ok('GET', `/intros/${m.id}`);
  assert.equal(view.meet.status, 'settled');
  assert.equal(view.meet.me.outcome, 'refunded');
  assert.equal(view.meet.mutualAgain, true);
  assert.equal(view.status, 'open', 'mutual "again" keeps the intro open');
  const net = (await p.ok('GET', '/me/export')).payments.reduce((s2, y) => s2 + y.amount, 0);
  assert.equal(net, -Math.round(x.price / 2), 'pledge returned; only half the experience was spent');
  assert.equal((await p.ok('GET', '/home')).slots.slots, 2, 'first vouched meet earns a second slot');
});

test('shared demo accounts cannot be deleted in demo mode', async () => {
  const c = client();
  await c.login('karthik@vouch.demo');
  assert.equal((await c.ok('GET', '/me')).demo_account, true);
  assert.equal((await c.call('DELETE', '/me')).status, 403);
  assert.equal((await client().call('POST', '/login', { email: 'karthik@vouch.demo', password: 'vouch123' })).status, 200, 'still able to log in');
});

test('account deletion removes the user', async () => {
  const c = client();
  await c.ok('POST', '/signup', { email: 'del@test.com', password: 'secret1', name: 'Del', elitmus_id: 'EL20239876', consent: true });
  await c.ok('DELETE', '/me');
  assert.equal((await c.call('POST', '/login', { email: 'del@test.com', password: 'secret1' })).status, 401);
});
