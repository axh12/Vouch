const { one, all, run, tx } = require('./db');
const { QUESTIONS, contentFor, alias, rankAgreement } = require('./content');

const PLAN_DAYS = 7;            // after reveal, 7 days to plan a real meet
const PLEDGE = 149;             // show-up pledge, refundable
const NOSHOW_FEE = 30;          // platform keeps this from a forfeited pledge
const EXPERIENCE_SHARE = 0.2;   // platform commission on date experiences for two
const DEMO = process.env.DEMO_MODE !== 'false';

const nowIso = () => new Date().toISOString();
const addDays = (d) => new Date(Date.now() + d * 864e5).toISOString();
const parse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const age = (by) => (by ? new Date().getFullYear() - by : null);

function blocked(a, b) {
  return !!one('SELECT 1 FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)', a, b, b, a);
}
function activeCount(uid) {
  return one(`SELECT COUNT(*) c FROM intros WHERE (a_id=? OR b_id=?) AND status IN ('rounds','reveal','open')`, uid, uid).c;
}
function interested(u, v) {
  const set = (u.interested_in || '').split(',').filter(Boolean);
  return set.includes(v.gender);
}

// The Vouch record: every venue check-in is the venue vouching that you turned up.
function reliability(uid) {
  const r = one(`SELECT COUNT(*) total, COALESCE(SUM(mp.checked_in),0) showed FROM meet_parts mp
                 JOIN meets m ON m.id=mp.meet_id WHERE mp.user_id=? AND m.status='settled'`, uid);
  return { total: r.total, showed: r.showed };
}

// Earned slots: everyone starts with 1 active intro. Showing up earns more
// (2 after your first vouched meet, 3 after three). A no-show costs a slot.
function slotsFor(uid) {
  const { total, showed } = reliability(uid);
  const noShows = total - showed;
  let s = 1 + (showed >= 1 ? 1 : 0) + (showed >= 3 ? 1 : 0) - (noShows > 0 ? 1 : 0);
  s = Math.max(1, Math.min(3, s));
  const next = showed < 1 ? 1 : showed < 3 ? 3 : null; // vouched meets needed for the next slot
  return { slots: s, vouched: showed, noShows, nextAt: noShows > 0 ? null : next };
}

// Compatibility = weighted agreement on the "how you date" answers, with
// intent as a hard filter, plus small nudges for similar age and same batch.
function compatibility(u, v) {
  const A = parse(u.answers, {}), B = parse(v.answers, {});
  let got = 0, max = 0;
  for (const q of QUESTIONS) {
    max += q.weight;
    if (!A[q.key] || !B[q.key]) continue;
    if (q.hard) {
      const ok = (q.compatible[A[q.key]] || []).includes(B[q.key]) && (q.compatible[B[q.key]] || []).includes(A[q.key]);
      if (!ok) return -1;
    }
    if (A[q.key] === B[q.key]) got += q.weight;
    else if (q.key === 'weekend' && (A[q.key] === 'Bit of both' || B[q.key] === 'Bit of both')) got += q.weight / 2;
    else if (q.key === 'food' && (A[q.key] === 'Eat anything' || B[q.key] === 'Eat anything')) got += q.weight / 2;
  }
  let pct = (got / max) * 100;
  const ad = Math.abs((u.birth_year || 2000) - (v.birth_year || 2000));
  pct -= Math.max(0, ad - 2) * 4;
  if (u.batch && u.batch === v.batch) pct += 5;
  return Math.max(1, Math.min(99, Math.round(pct)));
}

function findMatch(user) {
  const candidates = all(`SELECT * FROM users WHERE id<>? AND onboarded=1 AND paused=0 AND is_admin=0 AND demo_story=0 AND city=?`, user.id, user.city);
  let best = null;
  for (const c of candidates) {
    if (!interested(user, c) || !interested(c, user)) continue;
    if (one('SELECT 1 FROM intros WHERE (a_id=? AND b_id=?) OR (a_id=? AND b_id=?)', user.id, c.id, c.id, user.id)) continue;
    if (blocked(user.id, c.id)) continue;
    if (activeCount(c.id) >= slotsFor(c.id).slots) continue;
    const s = compatibility(user, c);
    if (s < 0) continue;
    // Reliable people are slightly favoured: showing up is rewarded with better odds.
    const boost = Math.min(6, reliability(c.id).showed * 2);
    const jitter = Math.random() * 3;
    const rank = s + boost + jitter;
    if (!best || rank > best.rank) best = { user: c, score: s, rank };
  }
  return best;
}

function createIntro(a, b, score) {
  const seed = Math.floor(Math.random() * 10000);
  const r = run('INSERT INTO intros (a_id,b_id,score,content_seed,alias_a,alias_b) VALUES (?,?,?,?,?,?)',
    a.id, b.id, score, seed, alias(seed), alias(seed + 7));
  return Number(r.lastInsertRowid);
}

// ---------- Intro state ----------
function answersFor(introId) {
  return all('SELECT * FROM intro_answers WHERE intro_id=?', introId);
}
function currentRound(d) {
  const ans = answersFor(d.id);
  for (let r = 1; r <= 3; r++) {
    if (ans.filter((x) => x.round === r).length < 2) return r;
  }
  return 4;
}

function refundLapsed(m) {
  tx(() => {
    for (const p of all('SELECT * FROM meet_parts WHERE meet_id=? AND paid=1', m.id)) {
      run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (?,?,?,0,?)`, p.user_id, 'pledge_refund', m.pledge, `meet:${m.id}`);
      const half = halfPrice(m);
      // the experience was never booked, so its share and our commission are reversed too
      if (half) run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (?,?,?,?,?)`, p.user_id, 'experience', half, -Math.round(half * EXPERIENCE_SHARE), `meet:${m.id}`);
    }
    run(`UPDATE meets SET status='lapsed' WHERE id=?`, m.id);
  });
}

function checkExpiry(d) {
  // Lazy housekeeping instead of a cron: settle meets 4h after start, lapse unpaid plans.
  for (const m of all(`SELECT * FROM meets WHERE intro_id=? AND status IN ('pledging','confirmed')`, d.id)) {
    const start = new Date(m.starts_at).getTime();
    if (m.status === 'confirmed' && Date.now() > start + 4 * 3600e3) settleMeet(m.id);
    if (m.status === 'pledging' && Date.now() > start) refundLapsed(m);
  }
  Object.assign(d, one('SELECT * FROM intros WHERE id=?', d.id));
  if (d.status === 'open' && d.plan_deadline && d.plan_deadline < nowIso()) {
    const live = one(`SELECT 1 FROM meets WHERE intro_id=? AND status IN ('pledging','confirmed','settled')`, d.id);
    if (!live) {
      run(`UPDATE intros SET status='closed', closed_reason='faded' WHERE id=?`, d.id);
      d.status = 'closed'; d.closed_reason = 'faded';
    }
  }
  return d;
}

function publicCard(v, revealed) {
  const A = parse(v.answers, {});
  const base = {
    city: v.city, batch: v.batch, intent: A.intent || null,
    verified: true, work_verified: !!v.work_verified,
    reliability: reliability(v.id), hue: v.hue,
  };
  if (!revealed) return base;
  return { ...base, id: v.id, name: v.name, age: age(v.birth_year), company: v.company,
    bio: v.bio, photo: v.photo, answers: A, gender: v.gender };
}

function introView(d, me) {
  d = checkExpiry(d);
  const iAmA = d.a_id === me.id;
  const other = one('SELECT * FROM users WHERE id=?', iAmA ? d.b_id : d.a_id);
  const content = contentFor(d.content_seed);
  const ans = answersFor(d.id);
  const round = currentRound(d);
  const rounds = [1, 2, 3].map((r) => {
    const mine = ans.find((x) => x.round === r && x.user_id === me.id);
    const theirs = ans.find((x) => x.round === r && x.user_id === other.id);
    const both = !!(mine && theirs);
    const out = {
      round: r, open: r <= round,
      mine: mine ? parse(mine.answer) : null,
      theirs: both ? parse(theirs.answer) : null, // never visible until you have answered too
      theyAnswered: !!theirs,
    };
    if (both && r === 1) out.agreement = rankAgreement(out.mine.order, out.theirs.order);
    if (both && r === 3) {
      out.iRead = out.mine.guesses.filter((g, i) => g === out.theirs.picks[i]).length;   // how well I read them
      out.theyRead = out.theirs.guesses.filter((g, i) => g === out.mine.picks[i]).length; // how well they read me
    }
    return out;
  });
  const myChoice = one('SELECT * FROM reveal_choices WHERE intro_id=? AND user_id=?', d.id, me.id);
  const revealed = !!d.revealed_at;
  const view = {
    id: d.id, status: d.status, round, score: d.score,
    myAlias: iAmA ? d.alias_a : d.alias_b,
    theirAlias: iAmA ? d.alias_b : d.alias_a,
    content, rounds,
    reveal: { mine: myChoice ? myChoice.choice : null }, // their choice is never exposed
    other: publicCard(other, revealed),
    plan_deadline: d.plan_deadline, closed_reason: d.closed_reason, created_at: d.created_at,
  };
  if (revealed) {
    view.messages = all('SELECT id, sender_id, body, created_at FROM messages WHERE intro_id=? ORDER BY id', d.id)
      .map((m) => ({ ...m, mine: m.sender_id === me.id }));
    const meet = one(`SELECT * FROM meets WHERE intro_id=? ORDER BY id DESC LIMIT 1`, d.id);
    if (meet) view.meet = meetView(meet, me.id);
  }
  return view;
}

function halfPrice(m) {
  if (!m.experience_id) return 0;
  const e = one('SELECT price FROM experiences WHERE id=?', m.experience_id);
  return e ? Math.round(e.price / 2) : 0;
}

function meetView(m, uid) {
  const venue = one('SELECT * FROM venues WHERE id=?', m.venue_id);
  const exp = m.experience_id ? one('SELECT * FROM experiences WHERE id=?', m.experience_id) : null;
  const parts = all('SELECT * FROM meet_parts WHERE meet_id=?', m.id);
  const mine = parts.find((p) => p.user_id === uid) || {};
  const theirs = parts.find((p) => p.user_id !== uid) || {};
  const v = {
    id: m.id, status: m.status, starts_at: m.starts_at, pledge: m.pledge,
    proposedByMe: m.proposer_id === uid,
    venue: { id: venue.id, name: venue.name, area: venue.area, offer: venue.offer, kind: venue.kind },
    experience: exp ? { id: exp.id, title: exp.title, price: exp.price, half: Math.round(exp.price / 2), minutes: exp.minutes } : null,
    me: { paid: !!mine.paid, checked_in: !!mine.checked_in, signal: mine.signal || null, outcome: mine.outcome || null },
    them: { paid: !!theirs.paid, checked_in: !!theirs.checked_in, signaled: !!theirs.signal },
  };
  if (m.status === 'settled') v.mutualAgain = mine.signal === 'again' && theirs.signal === 'again';
  if (DEMO && m.status === 'confirmed') v.demoCode = venue.checkin_code; // shown only in demo so evaluators can check in
  return v;
}

function settleMeet(meetId) {
  return tx(() => {
    const m = one('SELECT * FROM meets WHERE id=?', meetId);
    if (!m || m.status !== 'confirmed') return;
    const venue = one('SELECT * FROM venues WHERE id=?', m.venue_id);
    const parts = all('SELECT * FROM meet_parts WHERE meet_id=?', m.id);
    const showed = parts.filter((p) => p.checked_in);
    for (const p of parts) {
      if (p.checked_in) {
        run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (?,?,?,?,?)`, p.user_id, 'pledge_refund', m.pledge, 0, `meet:${m.id}`);
        run(`UPDATE meet_parts SET outcome='refunded' WHERE meet_id=? AND user_id=?`, m.id, p.user_id);
      } else if (showed.length === 1) {
        // No-show: the person who turned up is compensated for their evening; we keep a small fee.
        run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (?,?,?,?,?)`, showed[0].user_id, 'pledge_comp', m.pledge - NOSHOW_FEE, 0, `meet:${m.id}`);
        run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (NULL,'noshow_fee',?,?,?)`, NOSHOW_FEE, NOSHOW_FEE, `meet:${m.id}`);
        run(`UPDATE meet_parts SET outcome='forfeited' WHERE meet_id=? AND user_id=?`, m.id, p.user_id);
        run(`UPDATE meet_parts SET outcome='compensated' WHERE meet_id=? AND user_id=?`, m.id, showed[0].user_id);
      } else {
        // Neither came: both refunded minus the fee.
        run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (?,?,?,?,?)`, p.user_id, 'pledge_refund', m.pledge - NOSHOW_FEE, 0, `meet:${m.id}`);
        run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (NULL,'noshow_fee',?,?,?)`, NOSHOW_FEE, NOSHOW_FEE, `meet:${m.id}`);
        run(`UPDATE meet_parts SET outcome='forfeited' WHERE meet_id=? AND user_id=?`, m.id, p.user_id);
      }
    }
    if (showed.length === 2) {
      run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (NULL,'venue_cpa',?,?,?)`, venue.cpa, venue.cpa, `meet:${m.id}`);
    }
    run(`UPDATE meets SET status='settled' WHERE id=?`, m.id);
    const fresh = all('SELECT * FROM meet_parts WHERE meet_id=?', m.id);
    const mutual = fresh.length === 2 && fresh.every((p) => p.signal === 'again');
    if (!mutual) run(`UPDATE intros SET status='closed', closed_reason='after_meet' WHERE id=?`, m.intro_id);
    else run(`UPDATE intros SET plan_deadline=? WHERE id=?`, addDays(PLAN_DAYS), m.intro_id);
  });
}

module.exports = {
  PLAN_DAYS, PLEDGE, NOSHOW_FEE, EXPERIENCE_SHARE, DEMO,
  nowIso, addDays, parse, age, blocked, activeCount, slotsFor, compatibility, findMatch, createIntro,
  currentRound, checkExpiry, introView, meetView, halfPrice, settleMeet, reliability,
};
