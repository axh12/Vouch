// End-to-end API tests. Run with: npm test
// Starts the real server on a throwaway database, then walks a full intro lifecycle.
// Most tests play both people by hand, so that server runs with the demo autopilot off; a second server
// with it on checks that an evaluator can finish a whole intro alone.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}/api`;
const SOLO_BASE = `http://localhost:${PORT + 100}/api`; // autopilot on
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vouch-test-'));
const servers = [];

function client(base = BASE) {
  let cookie = '';
  const call = async (method, p, body) => {
    const r = await fetch(base + p, {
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

async function startServer(port, db, autopilot) {
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: port, DB_PATH: path.join(dir, db), DEMO_MODE: 'true', DEMO_AUTOPILOT: autopilot, LOGIN_LIMIT: '1000' }, stdio: 'ignore',
  });
  servers.push(server);
  for (let i = 0; i < 50; i++) {
    try { await fetch(`http://localhost:${port}/api/config`); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error('server did not start');
}
before(() => Promise.all([startServer(PORT, 'test.db', 'false'), startServer(PORT + 100, 'solo.db', 'true')]));
after(async () => {
  // Wait for the servers to exit before deleting: Windows won't remove a database file that is still open.
  await Promise.all(servers.map((s) => (s.exitCode !== null || s.signalCode !== null) ? null
    : new Promise((resolve) => { s.once('exit', resolve); s.kill(); })));
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test('rejects wrong password and unverified sign-ups', async () => {
  const c = client();
  const wrongPw = await c.call('POST', '/login', { email: 'ananya@vouch.demo', password: 'nope' });
  assert.equal(wrongPw.status, 401);
  assert.equal(wrongPw.data.error, 'Email or password is wrong');
  const gone = await c.call('POST', '/login', { email: 'made-before-a-restart@test.com', password: 'whatever' });
  assert.equal(gone.status, 401);
  assert.match(gone.data.error, /No account with that email.*Join/, 'demo mode explains that earlier sign-ups are cleared');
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
  for (const name of ['aditya', 'nikhil', 'siddharth', 'farhan', 'rahul', 'vikram', 'sam', 'kavya', 'ishita', 'divya', 'zoya', 'tanvi', 'kabir', 'arnav', 'naina', 'riya']) {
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

test('demo autopilot: an evaluator can finish a whole intro alone', async () => {
  const p = client(SOLO_BASE); await p.login('priya@vouch.demo');
  const m = await p.ok('POST', '/intros/request');
  assert.equal(m.matched, true);
  const url = `/intros/${m.id}`;

  let view = await p.ok('GET', url);
  assert.equal(view.rounds[0].theirs, null, 'their ranking stays hidden until Priya answers');
  view = await p.ok('POST', `${url}/answer`, { round: 1, order: [3, 0, 4, 1, 2] });
  assert.equal(typeof view.rounds[0].agreement, 'number', 'their ranking arrives right after hers');
  view = await p.ok('POST', `${url}/answer`, { round: 2, text: 'Learning to cook.' });
  assert.ok(view.rounds[1].theirs.text.length > 5, 'they wrote an honest answer');
  view = await p.ok('POST', `${url}/answer`, { round: 3, picks: [0, 1, 0, 1, 0], guesses: [0, 1, 0, 1, 0] });
  assert.equal(view.status, 'reveal');
  view = await p.ok('POST', `${url}/reveal`, { choice: 'yes' });
  assert.equal(view.status, 'open', 'they said yes too');
  assert.ok(view.other.name, 'names unlock');

  await p.ok('POST', `${url}/messages`, { body: 'Hi!' });
  view = await p.ok('GET', url);
  assert.equal(view.messages.length, 2, 'they reply once');

  const x = (await p.ok('GET', '/experiences'))[0];
  const t = new Date(Date.now() + 864e5); t.setUTCHours(12, 30, 0, 0); // 6 pm IST
  await p.ok('POST', `${url}/meets`, { venue_id: x.venue_id, experience_id: x.id, starts_at: t.toISOString() });
  view = await p.ok('GET', url);
  assert.equal(view.meet.status, 'pledging', 'they accepted the plan');
  assert.equal(view.meet.them.paid, true, 'and pledged');
  await p.ok('POST', `/meets/${view.meet.id}/pay`);
  view = await p.ok('GET', url);
  assert.equal(view.meet.status, 'confirmed');
  assert.equal(view.meet.them.checked_in, false, 'they wait for Priya to check in first');
  await p.ok('POST', `/meets/${view.meet.id}/checkin`, { code: view.meet.demoCode });
  await p.ok('POST', `/meets/${view.meet.id}/signal`, { signal: 'again' });
  view = await p.ok('GET', url);
  assert.equal(view.meet.status, 'settled');
  assert.equal(view.meet.me.outcome, 'refunded');
  assert.equal(view.meet.mutualAgain, true);
});

test('every gender × interest combination finds someone, never an evaluator account', async () => {
  const answers = { intent: 'Something serious', weekend: 'Bit of both', conflict: 'Talk it out right away', circle: 'A small circle', food: 'Eat anything', drinks: 'Socially' };
  let n = 0;
  for (const gender of ['M', 'F', 'NB']) {
    for (const into of [['M'], ['F'], ['NB'], ['M', 'F', 'NB']]) {
      const c = client(SOLO_BASE);
      await c.ok('POST', '/signup', { email: `combo${n}@test.com`, password: 'secret1', name: 'Combo', elitmus_id: `EL2024${String(n++).padStart(4, '0')}`, consent: true });
      await c.ok('POST', '/profile', { gender, interested_in: into, birth_year: 2000, city: 'Bengaluru', batch: 2022, answers });
      const r = await c.ok('POST', '/intros/request');
      assert.equal(r.matched, true, `${gender} interested in ${into.join('+')} should find someone`);
      const intro = await c.ok('GET', `/intros/${r.id}`);
      assert.equal(intro.rounds[0].theirs, null);
      await c.ok('POST', `/intros/${r.id}/answer`, { round: 1, order: [0, 1, 2, 3, 4] });
      assert.equal(typeof (await c.ok('GET', `/intros/${r.id}`)).rounds[0].agreement, 'number', `${gender}→${into.join('+')} was matched with someone who plays along, not a shared evaluator login`);
    }
  }
});

test('demo autopilot never plays for the evaluator accounts', async () => {
  const r = client(SOLO_BASE); await r.login('rohan@vouch.demo');
  await r.ok('GET', '/home');
  await r.ok('GET', '/intros/1'); // Ananya × Rohan, waiting on Ananya's round 2
  const a = client(SOLO_BASE); await a.login('ananya@vouch.demo');
  const view = await a.ok('GET', '/intros/1');
  assert.equal(view.status, 'rounds');
  assert.equal(view.rounds.find((x) => x.round === 2).mine, null, "Ananya's turn was not taken for her");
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
