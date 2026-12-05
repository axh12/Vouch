// Vouch — server. Plain Node (>= 22.13), no npm dependencies.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { one, all, run, tx, wipe } = require('./src/db');
const L = require('./src/logic');
const { QUESTIONS, CITIES } = require('./src/content');
const { seedIfEmpty } = require('./src/seed');

seedIfEmpty();

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

// ---------- helpers ----------
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => { throw new HttpError(400, msg); };
const str = (v, max, name) => {
  if (typeof v !== 'string') bad(`${name} is required`);
  v = v.trim();
  if (!v) bad(`${name} is required`);
  if (v.length > max) bad(`${name} is too long`);
  return v;
};

function hashPw(pw, salt) { return crypto.scryptSync(pw, salt, 32).toString('hex'); }
function newSession(uid) {
  const token = crypto.randomBytes(32).toString('hex');
  run('INSERT INTO sessions (token,user_id) VALUES (?,?)', token, uid);
  return token;
}
function cookie(res, token, maxAge) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`);
}
function currentUser(req) {
  const m = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '');
  if (!m) return null;
  return one('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?', m[1]) || null;
}
const need = (u) => { if (!u) throw new HttpError(401, 'Please log in'); return u; };
// The shared evaluator accounts stay deletable only outside demo mode, so one evaluator can't remove them for the next.
const isDemoAccount = (u) => L.DEMO && /@vouch\.demo$/i.test(u.email);

const attempts = new Map(); // naive login rate-limit per IP
const LOGIN_LIMIT = Number(process.env.LOGIN_LIMIT) || 20; // attempts per 5 minutes
function rateLimit(ip) {
  const now = Date.now(), win = 5 * 60e3;
  const list = (attempts.get(ip) || []).filter((t) => now - t < win);
  list.push(now); attempts.set(ip, list);
  if (list.length > LOGIN_LIMIT) throw new HttpError(429, 'Too many attempts. Try again in a few minutes.');
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 1_000_000) { reject(new HttpError(413, 'Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new HttpError(400, 'Bad JSON')); }
    });
    req.on('error', reject);
  });
}

function meDto(u) {
  return {
    id: u.id, email: u.email, name: u.name, elitmus_id: u.elitmus_id, gender: u.gender,
    interested_in: (u.interested_in || '').split(',').filter(Boolean), birth_year: u.birth_year, city: u.city,
    batch: u.batch, company: u.company, bio: u.bio, photo: u.photo, hue: u.hue, answers: L.parse(u.answers, {}),
    onboarded: !!u.onboarded, work_verified: !!u.work_verified, paused: !!u.paused, is_admin: !!u.is_admin, demo_account: isDemoAccount(u),
    reliability: L.reliability(u.id),
  };
}

function myIntro(u, id) {
  const d = one('SELECT * FROM intros WHERE id=? AND (a_id=? OR b_id=?)', Number(id), u.id, u.id);
  if (!d) throw new HttpError(404, 'Intro not found');
  return d;
}
function myMeet(u, id) {
  const m = one(`SELECT m.* FROM meets m JOIN intros d ON d.id=m.intro_id WHERE m.id=? AND (d.a_id=? OR d.b_id=?)`, Number(id), u.id, u.id);
  if (!m) throw new HttpError(404, 'Meet not found');
  return m;
}

const otps = new Map(); // userId -> { email, code }

// ---------- routes ----------
const routes = [];
const on = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

on('GET', '/api/config', () => ({ questions: QUESTIONS, cities: CITIES, demo: L.DEMO, pledge: L.PLEDGE, noShowFee: L.NOSHOW_FEE }));

on('POST', '/api/signup', ({ body, res, req }) => {
  rateLimit(req.socket.remoteAddress);
  const email = str(body.email, 120, 'Email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad('Enter a valid email');
  const pw = str(body.password, 100, 'Password');
  if (pw.length < 6) bad('Password needs at least 6 characters');
  const name = str(body.name, 40, 'First name');
  const eid = str(body.elitmus_id, 20, 'eLitmus ID').toUpperCase();
  // In production this is eLitmus SSO; here we accept the documented test format.
  if (!/^EL\d{8}$/.test(eid)) bad('eLitmus ID looks like EL followed by 8 digits (e.g. EL20220417)');
  if (!body.consent) bad('Please agree to the separate dating-data consent to continue');
  if (one('SELECT 1 FROM users WHERE email=?', email)) bad('An account with this email already exists');
  if (one('SELECT 1 FROM users WHERE elitmus_id=?', eid)) bad('This eLitmus ID is already linked to an account');
  const salt = crypto.randomBytes(16).toString('hex');
  const r = run(`INSERT INTO users (email,pass_hash,salt,name,elitmus_id,hue,consent_at) VALUES (?,?,?,?,?,?,datetime('now'))`,
    email, hashPw(pw, salt), salt, name, eid, Math.floor(Math.random() * 360));
  cookie(res, newSession(Number(r.lastInsertRowid)), 60 * 60 * 24 * 30);
  return { ok: true };
});

on('POST', '/api/login', ({ body, res, req }) => {
  rateLimit(req.socket.remoteAddress);
  const email = str(body.email, 120, 'Email').toLowerCase();
  const u = one('SELECT * FROM users WHERE email=?', email);
  const pw = String(body.password || '');
  if (!u || !crypto.timingSafeEqual(Buffer.from(hashPw(pw, u.salt), 'hex'), Buffer.from(u.pass_hash, 'hex'))) {
    throw new HttpError(401, 'Email or password is wrong');
  }
  cookie(res, newSession(u.id), 60 * 60 * 24 * 30);
  return { ok: true };
});

on('POST', '/api/logout', ({ req, res }) => {
  const m = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '');
  if (m) run('DELETE FROM sessions WHERE token=?', m[1]);
  cookie(res, '', 0);
  return { ok: true };
});

on('GET', '/api/me', ({ user }) => (user ? meDto(user) : null));

on('POST', '/api/profile', ({ user, body }) => {
  need(user);
  const g = body.gender; if (!['M', 'F', 'NB'].includes(g)) bad('Pick how you identify');
  const ii = Array.isArray(body.interested_in) ? body.interested_in.filter((x) => ['M', 'F', 'NB'].includes(x)) : [];
  if (!ii.length) bad('Pick who you are interested in');
  const by = Number(body.birth_year); const yr = new Date().getFullYear();
  if (!(by >= yr - 45 && by <= yr - 18)) bad('You must be 18 or older');
  if (!CITIES.includes(body.city)) bad('Pick a city');
  const batch = Number(body.batch); if (!(batch >= 2015 && batch <= yr)) bad('Pick your graduation batch');
  const company = body.company ? str(body.company, 60, 'Company') : null;
  const bio = body.bio ? str(body.bio, 300, 'Bio') : null;
  const answers = {};
  for (const q of QUESTIONS) {
    const a = body.answers && body.answers[q.key];
    if (!q.options.includes(a)) bad(`Answer: "${q.q}"`);
    answers[q.key] = a;
  }
  let photo = user.photo;
  if (body.photo === null) photo = null;
  else if (typeof body.photo === 'string') {
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(body.photo) || body.photo.length > 600_000) bad('Photo must be a small JPEG/PNG');
    photo = body.photo;
  }
  run(`UPDATE users SET gender=?, interested_in=?, birth_year=?, city=?, batch=?, company=?, bio=?, answers=?, photo=?, onboarded=1 WHERE id=?`,
    g, ii.join(','), by, body.city, batch, company, bio, JSON.stringify(answers), photo, user.id);
  return meDto(one('SELECT * FROM users WHERE id=?', user.id));
});

on('POST', '/api/me/pause', ({ user, body }) => { need(user); run('UPDATE users SET paused=? WHERE id=?', body.paused ? 1 : 0, user.id); return { ok: true }; });

on('POST', '/api/me/work-email', ({ user, body }) => {
  need(user);
  const email = str(body.email, 120, 'Work email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad('Enter a valid email');
  if (/@(gmail|yahoo|outlook|hotmail|icloud|proton|rediffmail)\./.test(email)) bad('Use your company email, not a personal one');
  const code = String(Math.floor(100000 + Math.random() * 900000));
  otps.set(user.id, { email, code });
  // Production: send via email provider. Demo: return the code so evaluators can finish the flow.
  return { sent: true, demoOtp: L.DEMO ? code : undefined };
});
on('POST', '/api/me/work-verify', ({ user, body }) => {
  need(user);
  const p = otps.get(user.id);
  if (!p || String(body.code).trim() !== p.code) bad('That code is not right');
  otps.delete(user.id);
  run('UPDATE users SET work_verified=1 WHERE id=?', user.id);
  return { ok: true };
});

// DPDP Act: right to access and right to erasure.
on('GET', '/api/me/export', ({ user }) => {
  need(user);
  const u = meDto(user); delete u.photo;
  return {
    profile: u,
    intros: all('SELECT id, status, created_at FROM intros WHERE a_id=? OR b_id=?', user.id, user.id),
    my_answers: all('SELECT intro_id, round, answer FROM intro_answers WHERE user_id=?', user.id),
    my_messages: all('SELECT intro_id, body, created_at FROM messages WHERE sender_id=?', user.id),
    payments: all('SELECT kind, amount, ref, created_at FROM ledger WHERE user_id=?', user.id),
  };
});
on('DELETE', '/api/me', ({ user, res }) => {
  need(user);
  if (isDemoAccount(user)) throw new HttpError(403, "Demo accounts can't be deleted, so the next evaluator still has them. Sign up with your own eLitmus ID to try deleting an account.");
  tx(() => {
    run('DELETE FROM blocks WHERE blocker_id=? OR blocked_id=?', user.id, user.id);
    run('UPDATE ledger SET user_id=NULL WHERE user_id=?', user.id); // keep anonymised financial records (tax law)
    run('DELETE FROM users WHERE id=?', user.id);
  });
  cookie(res, '', 0);
  return { ok: true };
});

on('GET', '/api/home', ({ user }) => {
  need(user);
  const intros = all(`SELECT * FROM intros WHERE a_id=? OR b_id=? ORDER BY id DESC`, user.id, user.id)
    .map((d) => L.introView(d, user))
    .map((v) => ({
      id: v.id, status: v.status, round: v.round, score: v.score, theirAlias: v.theirAlias,
      other: v.other, closed_reason: v.closed_reason, plan_deadline: v.plan_deadline,
      waitingOnMe: needsMe(v), meet: v.meet ? { status: v.meet.status, starts_at: v.meet.starts_at, venue: v.meet.venue.name } : null,
      last: v.messages && v.messages.length ? v.messages[v.messages.length - 1] : null,
    }));
  const active = intros.filter((d) => ['rounds', 'reveal', 'open'].includes(d.status)).length;
  const slots = L.slotsFor(user.id);
  return { intros, active, slots, canRequest: active < slots.slots && !user.paused };
});
function needsMe(v) {
  if (v.status === 'rounds') { const r = v.rounds.find((x) => x.round === v.round); return !!(r && !r.mine); }
  if (v.status === 'reveal') return !v.reveal.mine;
  if (v.status === 'open' && v.meet) {
    const m = v.meet;
    if (m.status === 'proposed' && !m.proposedByMe) return true;
    if (m.status === 'pledging' && !m.me.paid) return true;
    if (m.status === 'confirmed' && m.me.checked_in && !m.me.signal) return true;
  }
  return false;
}

on('POST', '/api/intros/request', ({ user }) => {
  need(user);
  if (!user.onboarded) bad('Finish your profile first');
  if (user.paused) bad('Your profile is paused');
  const { slots } = L.slotsFor(user.id);
  if (L.activeCount(user.id) >= slots) bad(`All ${slots} of your slots are in use. Finish or close an intro, or earn another slot by showing up to a meet.`);
  const m = L.findMatch(user);
  if (!m) return { matched: false, message: 'No one new fits you in your city right now. We will try again in the next drop.' };
  const id = L.createIntro(user, m.user, m.score);
  return { matched: true, id };
});

on('GET', '/api/intros/:id', ({ user, params }) => L.introView(myIntro(need(user), params.id), user));

on('POST', '/api/intros/:id/answer', ({ user, params, body }) => {
  const d = myIntro(need(user), params.id);
  if (d.status !== 'rounds') bad('Rounds are finished');
  const round = L.currentRound(d);
  if (Number(body.round) !== round) bad('That round is not open yet');
  if (one('SELECT 1 FROM intro_answers WHERE intro_id=? AND user_id=? AND round=?', d.id, user.id, round)) bad('You already answered this round');
  let ans;
  const bits = (x) => Array.isArray(x) && x.length === 5 && x.every((p) => p === 0 || p === 1);
  if (round === 1) {
    // a permutation of the 5 item indexes, most important first
    const o = body.order;
    if (!Array.isArray(o) || o.length !== 5 || [...o].sort().join() !== '0,1,2,3,4') bad('Rank all five, from most to least important');
    ans = { order: o };
  } else if (round === 2) ans = { text: str(body.text, 400, 'Answer') };
  else {
    if (!bits(body.picks)) bad('Pick your side of each pair');
    if (!bits(body.guesses)) bad('Guess their side of each pair');
    ans = { picks: body.picks, guesses: body.guesses };
  }
  run('INSERT INTO intro_answers (intro_id,user_id,round,answer) VALUES (?,?,?,?)', d.id, user.id, round, JSON.stringify(ans));
  if (L.currentRound(d) === 4) run(`UPDATE intros SET status='reveal' WHERE id=?`, d.id);
  return L.introView(one('SELECT * FROM intros WHERE id=?', d.id), user);
});

on('POST', '/api/intros/:id/reveal', ({ user, params, body }) => {
  const d = myIntro(need(user), params.id);
  if (d.status !== 'reveal') bad('Not at the reveal step');
  const choice = body.choice === 'yes' ? 'yes' : body.choice === 'no' ? 'no' : bad('Choose yes or no');
  tx(() => {
    run('INSERT OR REPLACE INTO reveal_choices (intro_id,user_id,choice) VALUES (?,?,?)', d.id, user.id, choice);
    const cs = all('SELECT * FROM reveal_choices WHERE intro_id=?', d.id);
    // Blind pass: the intro simply ends as "not a match". Nobody learns who passed.
    if (choice === 'no') run(`UPDATE intros SET status='closed', closed_reason='not_mutual' WHERE id=?`, d.id);
    else if (cs.length === 2 && cs.every((c) => c.choice === 'yes')) {
      run(`UPDATE intros SET status='open', revealed_at=datetime('now'), plan_deadline=? WHERE id=?`, L.addDays(L.PLAN_DAYS), d.id);
    }
  });
  return L.introView(one('SELECT * FROM intros WHERE id=?', d.id), user);
});

on('POST', '/api/intros/:id/messages', ({ user, params, body }) => {
  const d = L.checkExpiry(myIntro(need(user), params.id));
  if (d.status !== 'open') bad('This conversation is closed');
  run('INSERT INTO messages (intro_id,sender_id,body) VALUES (?,?,?)', d.id, user.id, str(body.body, 1000, 'Message'));
  return { ok: true };
});

on('POST', '/api/intros/:id/close', ({ user, params }) => {
  const d = myIntro(need(user), params.id);
  if (d.status === 'closed') return { ok: true };
  run(`UPDATE intros SET status='closed', closed_reason='left' WHERE id=?`, d.id);
  return { ok: true };
});
on('POST', '/api/intros/:id/report', ({ user, params, body }) => {
  const d = myIntro(need(user), params.id);
  const other = d.a_id === user.id ? d.b_id : d.a_id;
  tx(() => {
    run('INSERT INTO reports (reporter_id,reported_id,intro_id,reason) VALUES (?,?,?,?)', user.id, other, d.id, str(body.reason, 500, 'Reason'));
    run('INSERT OR IGNORE INTO blocks (blocker_id,blocked_id) VALUES (?,?)', user.id, other);
    run(`UPDATE intros SET status='closed', closed_reason='reported' WHERE id=?`, d.id);
  });
  return { ok: true };
});

on('GET', '/api/venues', ({ user }) => all('SELECT id,name,area,kind,offer FROM venues WHERE city=?', need(user).city));

on('POST', '/api/intros/:id/meets', ({ user, params, body }) => {
  const d = L.checkExpiry(myIntro(need(user), params.id));
  if (d.status !== 'open') bad('You can plan a meet only after revealing');
  if (one(`SELECT 1 FROM meets WHERE intro_id=? AND status IN ('proposed','pledging','confirmed')`, d.id)) bad('There is already a plan in progress');
  const v = one('SELECT * FROM venues WHERE id=? AND city=?', Number(body.venue_id), user.city);
  if (!v) bad('Pick one of the partner venues');
  let expId = null;
  if (body.experience_id) {
    const e = one('SELECT * FROM experiences WHERE id=? AND venue_id=?', Number(body.experience_id), v.id);
    if (!e) bad('That experience is not offered at this venue');
    expId = e.id;
  }
  const t = new Date(body.starts_at);
  if (isNaN(t)) bad('Pick a date and time');
  if (t < Date.now() - 60e3) bad('Pick a time in the future');
  if (t > Date.now() + 21 * 864e5) bad('Pick a time within the next 3 weeks');
  const h = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(t));
  if (h < 8 || h >= 22) bad('First meets are between 8 am and 10 pm, at a public venue');
  const other = d.a_id === user.id ? d.b_id : d.a_id;
  tx(() => {
    const r = run('INSERT INTO meets (intro_id,proposer_id,venue_id,experience_id,starts_at,pledge) VALUES (?,?,?,?,?,?)', d.id, user.id, v.id, expId, t.toISOString(), L.PLEDGE);
    const mid = Number(r.lastInsertRowid);
    run('INSERT INTO meet_parts (meet_id,user_id) VALUES (?,?)', mid, user.id);
    run('INSERT INTO meet_parts (meet_id,user_id) VALUES (?,?)', mid, other);
  });
  return { ok: true };
});

on('POST', '/api/meets/:id/respond', ({ user, params, body }) => {
  const m = myMeet(need(user), params.id);
  if (m.status !== 'proposed') bad('Already answered');
  if (m.proposer_id === user.id) bad('Waiting for the other person');
  run('UPDATE meets SET status=? WHERE id=?', body.accept ? 'pledging' : 'declined', m.id);
  return { ok: true };
});

on('POST', '/api/meets/:id/pay', ({ user, params }) => {
  const m = myMeet(need(user), params.id);
  if (m.status !== 'pledging') bad('Nothing to pay right now');
  const p = one('SELECT * FROM meet_parts WHERE meet_id=? AND user_id=?', m.id, user.id);
  if (p.paid) bad('Already pledged');
  tx(() => {
    // Production: Razorpay order + capture into an escrow/nodal account. Here: test-mode ledger entry.
    run('UPDATE meet_parts SET paid=1 WHERE meet_id=? AND user_id=?', m.id, user.id);
    run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (?,?,?,0,?)`, user.id, 'pledge_hold', -m.pledge, `meet:${m.id}`);
    // Each person pays half of the experience (if any). It goes to the venue; Vouch keeps a commission.
    const half = L.halfPrice(m);
    if (half) run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (?,?,?,?,?)`, user.id, 'experience', -half, Math.round(half * L.EXPERIENCE_SHARE), `meet:${m.id}`);
    const paid = one('SELECT COUNT(*) c FROM meet_parts WHERE meet_id=? AND paid=1', m.id).c;
    if (paid === 2) run(`UPDATE meets SET status='confirmed' WHERE id=?`, m.id);
  });
  return { ok: true };
});

on('POST', '/api/meets/:id/checkin', ({ user, params, body }) => {
  const m = myMeet(need(user), params.id);
  if (m.status !== 'confirmed') bad('This meet is not confirmed');
  const v = one('SELECT * FROM venues WHERE id=?', m.venue_id);
  const start = new Date(m.starts_at).getTime();
  if (!L.DEMO && (Date.now() < start - 2 * 3600e3 || Date.now() > start + 4 * 3600e3)) bad('Check-in opens 2 hours before the meet');
  if (String(body.code || '').trim().toUpperCase() !== v.checkin_code) bad('That code does not match. Ask the venue staff for the Vouch code.');
  run('UPDATE meet_parts SET checked_in=1 WHERE meet_id=? AND user_id=?', m.id, user.id);
  return { ok: true };
});

on('POST', '/api/meets/:id/signal', ({ user, params, body }) => {
  const m = myMeet(need(user), params.id);
  if (m.status !== 'confirmed') bad('Not available');
  const p = one('SELECT * FROM meet_parts WHERE meet_id=? AND user_id=?', m.id, user.id);
  if (!p.checked_in) bad('Check in first');
  const s = body.signal === 'again' ? 'again' : body.signal === 'not' ? 'not' : bad('Choose one');
  run('UPDATE meet_parts SET signal=? WHERE meet_id=? AND user_id=?', s, m.id, user.id);
  const parts = all('SELECT * FROM meet_parts WHERE meet_id=?', m.id);
  if (parts.every((x) => x.checked_in && x.signal)) L.settleMeet(m.id);
  return { ok: true };
});

on('GET', '/api/experiences', ({ user }) => {
  need(user);
  return all(`SELECT e.id, e.title, e.blurb, e.price, e.minutes, v.id venue_id, v.name venue, v.area, v.kind
    FROM experiences e JOIN venues v ON v.id=e.venue_id WHERE v.city=? ORDER BY e.price`, user.city || '');
});

on('GET', '/api/admin/metrics', ({ user }) => {
  if (!need(user).is_admin) throw new HttpError(403, 'Admins only');
  const c = (sql, ...p) => one(sql, ...p).c;
  const intros = c('SELECT COUNT(*) c FROM intros');
  const reachedReveal = c(`SELECT COUNT(*) c FROM intros WHERE status IN ('reveal','open') OR revealed_at IS NOT NULL OR closed_reason IN ('not_mutual','after_meet')`);
  const revealed = c('SELECT COUNT(*) c FROM intros WHERE revealed_at IS NOT NULL');
  const meetsConfirmed = c(`SELECT COUNT(*) c FROM meets WHERE status IN ('confirmed','settled')`);
  const settledParts = one(`SELECT COUNT(*) total, COALESCE(SUM(checked_in),0) showed FROM meet_parts mp JOIN meets m ON m.id=mp.meet_id WHERE m.status='settled'`);
  const settledMeets = all(`SELECT m.id FROM meets m WHERE m.status='settled'`);
  const again = settledMeets.filter((m) => all('SELECT signal FROM meet_parts WHERE meet_id=?', m.id).every((p) => p.signal === 'again')).length;
  const revenue = all(`SELECT kind, SUM(platform) amt, COUNT(*) n FROM ledger WHERE platform>0 GROUP BY kind`);
  const escrow = one(`SELECT COALESCE(SUM(-amount),0) s FROM ledger WHERE kind='pledge_hold'`).s
    - one(`SELECT COALESCE(SUM(amount),0) s FROM ledger WHERE kind IN ('pledge_refund','pledge_comp','noshow_fee')`).s;
  return {
    users: c('SELECT COUNT(*) c FROM users WHERE is_admin=0'),
    onboarded: c('SELECT COUNT(*) c FROM users WHERE onboarded=1 AND is_admin=0'),
    workVerified: c('SELECT COUNT(*) c FROM users WHERE work_verified=1'),
    intros, active: c(`SELECT COUNT(*) c FROM intros WHERE status IN ('rounds','reveal','open')`),
    roundCompletion: intros ? Math.round((reachedReveal / intros) * 100) : 0,
    revealRate: reachedReveal ? Math.round((revealed / reachedReveal) * 100) : 0,
    meetsConfirmed, meetRate: revealed ? Math.round((meetsConfirmed / revealed) * 100) : 0,
    showUpRate: settledParts.total ? Math.round((settledParts.showed / settledParts.total) * 100) : 0,
    secondDateRate: settledMeets.length ? Math.round((again / settledMeets.length) * 100) : 0,
    experiencesBooked: c(`SELECT COUNT(*) c FROM meets WHERE experience_id IS NOT NULL AND status IN ('confirmed','settled')`),
    revenue, revenueTotal: revenue.reduce((s, r) => s + r.amt, 0), escrow,
    byCity: all(`SELECT city, COUNT(*) n FROM users WHERE onboarded=1 AND is_admin=0 GROUP BY city ORDER BY n DESC`),
    reports: all(`SELECT r.id, r.reason, r.created_at, a.name reporter, b.name reported FROM reports r LEFT JOIN users a ON a.id=r.reporter_id LEFT JOIN users b ON b.id=r.reported_id ORDER BY r.id DESC LIMIT 20`),
  };
});

on('POST', '/api/admin/reset-demo', ({ user, res }) => {
  if (!need(user).is_admin || !L.DEMO) throw new HttpError(403, 'Admins only, demo mode only');
  wipe(); seedIfEmpty(); cookie(res, '', 0);
  return { ok: true };
});

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  if (url.pathname.startsWith('/api/')) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    try {
      const route = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
      if (!route) throw new HttpError(404, 'Not found');
      const params = route.re.exec(url.pathname).groups || {};
      const body = ['POST', 'PUT', 'DELETE'].includes(req.method) ? await readBody(req) : {};
      const user = currentUser(req);
      const out = await route.fn({ req, res, body, params, user, query: url.searchParams });
      res.end(JSON.stringify(out === undefined ? null : out));
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      res.statusCode = status;
      res.end(JSON.stringify({ error: status === 500 ? 'Something went wrong' : e.message }));
    }
    return;
  }
  // static files, SPA fallback
  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = path.join(PUBLIC, p);
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html');
  res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
  if (file.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, () => console.log(`Vouch running on http://localhost:${PORT} (demo mode: ${L.DEMO})`));
