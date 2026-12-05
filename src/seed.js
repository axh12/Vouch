// Demo data so evaluators can see every state of the product immediately.
// All demo accounts use the password: vouch123
const crypto = require('node:crypto');
const { one, run } = require('./db');

const PW = 'vouch123';
const hoursFromNow = (h) => new Date(Date.now() + h * 3600e3).toISOString();
// next 6:30 pm IST that is at least 2 hours away
const nextEvening = () => { const t = new Date(); t.setUTCHours(13, 0, 0, 0); if (t.getTime() < Date.now() + 2 * 3600e3) t.setUTCDate(t.getUTCDate() + 1); return t.toISOString(); };

function addUser(u) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(PW, salt, 32).toString('hex');
  const r = run(`INSERT INTO users (email,pass_hash,salt,name,elitmus_id,gender,interested_in,birth_year,city,batch,company,bio,hue,answers,onboarded,work_verified,is_admin,consent_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))`,
    u.email, hash, salt, u.name, u.eid, u.g || null, u.ii || null, u.by || null, u.city || null, u.batch || null, u.company || null,
    u.bio || null, u.hue ?? Math.floor(Math.random() * 360), JSON.stringify(u.a || {}), u.admin ? 0 : 1, u.wv ? 1 : 0, u.admin ? 1 : 0);
  return Number(r.lastInsertRowid);
}

const A = (intent, weekend, conflict, circle, food, drinks) => ({ intent, weekend, conflict, circle, food, drinks });
const S = 'Something serious', O = 'Open, see where it goes', MAR = 'Marriage in 1–3 years';

function seedIfEmpty() {
  if (one('SELECT COUNT(*) c FROM users').c > 0) return;
  const L = require('./logic');
  console.log('Seeding demo data…');

  // ---- venues (fictional partner venues) ----
  const venue = (city, name, area, kind, offer, code, cpa = 75) =>
    Number(run('INSERT INTO venues (city,name,area,kind,offer,checkin_code,cpa) VALUES (?,?,?,?,?,?,?)', city, name, area, kind, offer, code, cpa).lastInsertRowid);
  const vB1 = venue('Bengaluru', 'Filter & Fold', 'Indiranagar', 'Café', '15% off for Vouch meets', 'FOLD42');
  const vB2 = venue('Bengaluru', 'Kaapi Kitchen Co.', 'Koramangala', 'Café', 'Free cookie with two coffees', 'KAAPI7');
  const vB3 = venue('Bengaluru', 'The Reading Room', 'HSR Layout', 'Book café', 'Quiet corner reserved', 'READ88');
  const vB4 = venue('Bengaluru', 'Board Game Bay', 'JP Nagar', 'Game café', 'Table fee waived', 'BOARD5', 90);
  const vP1 = venue('Pune', 'Sunday Crumb', 'Koregaon Park', 'Bakery café', '10% off', 'CRUMB3');
  const vP2 = venue('Pune', 'Tekdi Tea House', 'Baner', 'Tea room', 'Free refill', 'TEKDI9');
  const vH1 = venue('Hyderabad', 'Irani Corner', 'Banjara Hills', 'Café', 'Osmania biscuits on us', 'IRANI1');
  const vH2 = venue('Hyderabad', 'Lakeview Brew', 'Gachibowli', 'Café', '15% off', 'LAKE24');
  venue('Chennai', 'Degree Coffee Club', 'Besant Nagar', 'Café', '10% off', 'DEGREE');
  venue('Gurugram', 'Cyber Chai Co.', 'Cyber Hub', 'Café', 'Free cutting chai', 'CHAI99');
  venue('Noida', 'Sector 18 Social Café', 'Sector 18', 'Café', '10% off', 'SECT18');
  venue('Mumbai', 'Bandstand Brews', 'Bandra', 'Café', 'Sea-view table', 'BAND12');

  // ---- date experiences for two (sold by venues; Vouch takes a commission) ----
  const xp = (vid, title, blurb, price, minutes = 90) => Number(run('INSERT INTO experiences (venue_id,title,blurb,price,minutes) VALUES (?,?,?,?,?)', vid, title, blurb, price, minutes).lastInsertRowid);
  const xB1 = xp(vB1, 'Coffee cupping for two', 'Taste four single-origin coffees side by side with the roaster. Easy to talk over, nothing to perform.', 498, 60);
  xp(vB2, 'South Indian breakfast cook-along', 'Make dosa and chutney together with the chef, then eat what you made.', 898, 120);
  const xB3 = xp(vB3, 'Blind book swap', 'Each of you picks a book for the other from the shelves, wrapped. Unwrap and explain your pick over tea.', 298, 75);
  xp(vB4, 'Two-player game flight', 'A host picks three quick two-player games to match your mood. Snacks included.', 398, 90);
  xp(vP1, 'Bake-and-share croissants', 'Shape your own croissants, swap halves when they come out of the oven.', 798, 120);
  xp(vP2, 'Tea tasting flight', 'Five teas from five states, with a host who knows the stories behind them.', 398, 60);
  xp(vH1, 'Irani chai and Osmania biscuit trail', 'Three small cafés, three chais, one walking route.', 498, 90);
  xp(vH2, 'Sketch the lake together', 'Materials provided. No skill needed; swap sketches at the end.', 598, 90);

  // ---- users ----
  run(`INSERT INTO users (email,pass_hash,salt,name,elitmus_id,is_admin,onboarded,consent_at) VALUES (?,?,?,?,?,1,0,datetime('now'))`,
    'admin@vouch.demo', crypto.scryptSync(PW, 'adminsalt', 32).toString('hex'), 'adminsalt', 'Admin', 'EL00000000');

  const B = 'Bengaluru';
  const ananya = addUser({ email: 'ananya@vouch.demo', name: 'Ananya', eid: 'EL20220101', g: 'F', ii: 'M', by: 2000, city: B, batch: 2022, company: 'Fintech startup', wv: 1, hue: 340,
    bio: 'Backend dev by day, terrible-but-enthusiastic badminton player by night. Moved from Indore in 2022.', a: A(S, 'Bit of both', 'Talk it out right away', 'A small circle', 'Eat anything', 'Socially') });
  const rohan = addUser({ email: 'rohan@vouch.demo', name: 'Rohan', eid: 'EL20220102', g: 'M', ii: 'F', by: 1999, city: B, batch: 2021, company: 'IT services', hue: 200,
    bio: 'QA engineer. I make a mean Maggi and an even meaner spreadsheet.', a: A(S, 'Out exploring the city', 'Talk it out right away', 'A small circle', 'Non-vegetarian', 'Socially') });
  const karthik = addUser({ email: 'karthik@vouch.demo', name: 'Karthik', eid: 'EL20220103', g: 'M', ii: 'F', by: 2000, city: B, batch: 2022, company: 'Product company', wv: 1, hue: 30,
    bio: 'Frontend dev, amateur photographer, will always pick the window seat.', a: A(S, 'Bit of both', 'Talk it out right away', 'One-on-one', 'Eat anything', 'Socially') });
  const meera = addUser({ email: 'meera@vouch.demo', name: 'Meera', eid: 'EL20220104', g: 'F', ii: 'M', by: 2001, city: B, batch: 2023, company: 'Consulting', hue: 280,
    bio: 'Data analyst. Currently learning Kannada one auto ride at a time.', a: A(S, 'Out exploring the city', 'Need some space first', 'A small circle', 'Vegetarian', 'Neither') });
  const sneha = addUser({ email: 'sneha@vouch.demo', name: 'Sneha', eid: 'EL20220105', g: 'F', ii: 'M', by: 2000, city: B, batch: 2022, hue: 160,
    a: A(O, 'Cosy at home', 'Need some space first', 'Big groups', 'Eat anything', 'Socially') });
  const arjun = addUser({ email: 'arjun@vouch.demo', name: 'Arjun', eid: 'EL20220106', g: 'M', ii: 'F', by: 2000, city: B, batch: 2022, company: 'SaaS startup', wv: 1, hue: 110,
    bio: 'DevOps. Weekend trekker. Will judge your chai.', a: A(S, 'Out exploring the city', 'Need some space first', 'A small circle', 'Vegetarian', 'Neither') });
  // fresh accounts for trying the matching flow from scratch
  addUser({ email: 'priya@vouch.demo', name: 'Priya', eid: 'EL20220107', g: 'F', ii: 'M', by: 2001, city: B, batch: 2023, company: 'Analytics firm', hue: 20,
    bio: 'Fresh in Bengaluru. Looking for good dosa and better conversation.', a: A(S, 'Bit of both', 'Talk it out right away', 'One-on-one', 'Vegetarian', 'Neither') });
  addUser({ email: 'vikram@vouch.demo', name: 'Vikram', eid: 'EL20220108', g: 'M', ii: 'F', by: 1999, city: B, batch: 2021, company: 'Bank tech', hue: 230,
    bio: 'Java dev who secretly wants to be a chef.', a: A(MAR, 'Cosy at home', 'Talk it out right away', 'A small circle', 'Eat anything', 'Neither') });

  // pool so new sign-ups always find someone
  const pool = [
    ['Aditya', 'M', 'F', 2000, 2022, A(S, 'Out exploring the city', 'Talk it out right away', 'Big groups', 'Non-vegetarian', 'Socially')],
    ['Nikhil', 'M', 'F', 2001, 2023, A(O, 'Bit of both', 'Need some space first', 'A small circle', 'Eat anything', 'Socially')],
    ['Siddharth', 'M', 'F', 1999, 2021, A(MAR, 'Cosy at home', 'Talk it out right away', 'One-on-one', 'Vegetarian', 'Neither')],
    ['Farhan', 'M', 'F', 2000, 2022, A(S, 'Bit of both', 'Talk it out right away', 'A small circle', 'Non-vegetarian', 'Neither')],
    ['Rahul', 'M', 'F', 2001, 2023, A(S, 'Out exploring the city', 'Need some space first', 'Big groups', 'Eat anything', 'Regularly')],
    ['Kavya', 'F', 'M', 2001, 2023, A(S, 'Bit of both', 'Talk it out right away', 'A small circle', 'Vegetarian', 'Neither')],
    ['Ishita', 'F', 'M', 2000, 2022, A(O, 'Out exploring the city', 'Talk it out right away', 'Big groups', 'Eat anything', 'Socially')],
    ['Divya', 'F', 'M', 1999, 2021, A(MAR, 'Cosy at home', 'Need some space first', 'One-on-one', 'Vegetarian', 'Neither')],
    ['Zoya', 'F', 'M', 2000, 2022, A(S, 'Bit of both', 'Talk it out right away', 'A small circle', 'Non-vegetarian', 'Socially')],
    ['Tanvi', 'F', 'M', 2001, 2023, A(S, 'Out exploring the city', 'Need some space first', 'A small circle', 'Eat anything', 'Neither')],
    ['Sam', 'NB', 'M,F,NB', 2000, 2022, A(O, 'Bit of both', 'Talk it out right away', 'A small circle', 'Vegan', 'Socially')],
    // so every combination of who you are and who you're into finds someone
    ['Kabir', 'M', 'M', 2000, 2022, A(S, 'Out exploring the city', 'Talk it out right away', 'A small circle', 'Eat anything', 'Socially')],
    ['Arnav', 'M', 'M,NB', 1999, 2021, A(MAR, 'Cosy at home', 'Need some space first', 'One-on-one', 'Vegetarian', 'Neither')],
    ['Naina', 'F', 'F', 2001, 2023, A(S, 'Bit of both', 'Talk it out right away', 'Big groups', 'Non-vegetarian', 'Socially')],
    ['Riya', 'F', 'F,NB', 2000, 2022, A(O, 'Out exploring the city', 'Need some space first', 'A small circle', 'Eat anything', 'Neither')],
  ];
  let n = 200;
  for (const [name, g, ii, by, batch, a] of pool) {
    addUser({ email: `${name.toLowerCase()}@vouch.demo`, name, eid: `EL2022${String(n++).padStart(4, '0')}`, g, ii, by, city: B, batch, a, hue: (n * 37) % 360 });
  }
  for (const [name, g, ii, city] of [['Omkar', 'M', 'F', 'Pune'], ['Rutuja', 'F', 'M', 'Pune'], ['Saketh', 'M', 'F', 'Hyderabad'], ['Harini', 'F', 'M', 'Hyderabad'], ['Gautham', 'M', 'F', 'Chennai'], ['Lavanya', 'F', 'M', 'Chennai']]) {
    addUser({ email: `${name.toLowerCase()}@vouch.demo`, name, eid: `EL2022${String(n++).padStart(4, '0')}`, g, ii, by: 2000, city, batch: 2022, a: A(S, 'Bit of both', 'Talk it out right away', 'A small circle', 'Eat anything', 'Socially') });
  }

  run('UPDATE users SET demo_story=1 WHERE id IN (?,?,?,?,?,?)', ananya, rohan, karthik, meera, sneha, arjun);
  const U = (id) => one('SELECT * FROM users WHERE id=?', id);
  const intro = (a, b) => L.createIntro(U(a), U(b), L.compatibility(U(a), U(b)));
  const ans = (d, u, r, obj) => run('INSERT INTO intro_answers (intro_id,user_id,round,answer) VALUES (?,?,?,?)', d, u, r, JSON.stringify(obj));
  const allRounds = (d, u, order, text, picks, guesses) => { ans(d, u, 1, { order }); ans(d, u, 2, { text }); ans(d, u, 3, { picks, guesses }); };
  const msg = (d, u, body) => run('INSERT INTO messages (intro_id,sender_id,body) VALUES (?,?,?)', d, u, body);

  // 1) Ananya × Rohan — mid-rounds, Ananya's turn on round 2
  const d1 = intro(ananya, rohan);
  ans(d1, ananya, 1, { order: [3, 0, 4, 1, 2] });
  ans(d1, rohan, 1, { order: [0, 3, 1, 4, 2] });
  ans(d1, rohan, 2, { text: 'I used to think cooking was a waste of time. Now I meal-prep every Sunday and genuinely look forward to it.' });

  // 2) Ananya × Karthik — revealed, chatting, meet confirmed for tomorrow (demo mode lets you check in now)
  const d2 = intro(ananya, karthik);
  allRounds(d2, ananya, [3, 1, 0, 4, 2], 'That I don\'t need to have my whole career figured out at 24.', [0, 0, 1, 1, 0], [0, 1, 1, 1, 1]);
  allRounds(d2, karthik, [3, 0, 1, 4, 2], 'Biryani is better on day two. Fight me.', [0, 1, 1, 1, 0], [0, 0, 1, 0, 0]);
  run(`INSERT INTO reveal_choices (intro_id,user_id,choice) VALUES (?,?,'yes'),(?,?,'yes')`, d2, ananya, d2, karthik);
  run(`UPDATE intros SET status='open', revealed_at=datetime('now','-2 days'), plan_deadline=? WHERE id=?`, hoursFromNow(24 * 5), d2);
  msg(d2, karthik, 'Okay, your round-2 answer was very reassuring. I am 25 and also have nothing figured out.');
  msg(d2, ananya, 'Haha, solidarity. Also day-two biryani is a fact, not an opinion.');
  msg(d2, karthik, 'Filter & Fold does a coffee cupping for two. Want to try it this week?');
  msg(d2, ananya, 'Sure! Sending a plan.');
  const m2 = Number(run('INSERT INTO meets (intro_id,proposer_id,venue_id,experience_id,starts_at,status,pledge) VALUES (?,?,?,?,?,?,?)', d2, ananya, vB1, xB1, nextEvening(), 'confirmed', 149).lastInsertRowid);
  run('INSERT INTO meet_parts (meet_id,user_id,paid) VALUES (?,?,1),(?,?,1)', m2, ananya, m2, karthik);
  payBoth(m2, ananya, karthik);

  // 3) Rohan × Meera — rounds done, Meera said yes; Rohan's turn to decide
  const d3 = intro(rohan, meera);
  allRounds(d3, rohan, [1, 2, 0, 3, 4], 'A colleague remembered my chai order on my birthday.', [1, 0, 0, 1, 0], [1, 0, 1, 1, 1]);
  allRounds(d3, meera, [2, 1, 3, 0, 4], 'Finally getting a full Kannada sentence right with an auto driver.', [1, 0, 1, 1, 0], [0, 0, 0, 1, 0]);
  run(`UPDATE intros SET status='reveal' WHERE id=?`, d3);
  run(`INSERT INTO reveal_choices (intro_id,user_id,choice) VALUES (?,?,'yes')`, d3, meera);

  // 4) Meera × Arjun — history: met, both showed, both said "again"
  const d4 = intro(meera, arjun);
  allRounds(d4, meera, [4, 3, 1, 0, 2], 'Trekking to Skandagiri at 3 am.', [0, 0, 0, 0, 1], [0, 0, 1, 0, 1]);
  allRounds(d4, arjun, [4, 3, 0, 1, 2], 'Learning to make proper filter coffee.', [0, 0, 1, 0, 1], [0, 0, 0, 0, 1]);
  run(`INSERT INTO reveal_choices (intro_id,user_id,choice) VALUES (?,?,'yes'),(?,?,'yes')`, d4, meera, d4, arjun);
  run(`UPDATE intros SET status='open', revealed_at=datetime('now','-9 days'), plan_deadline=? WHERE id=?`, hoursFromNow(24 * 6), d4);
  msg(d4, arjun, 'That was fun. Same time next week, different café?');
  msg(d4, meera, 'Yes! Your turn to pick.');
  pastMeet(d4, meera, arjun, vB3, true, true, 'again', 'again', xB3);

  // 5) Rohan × Sneha — history: Sneha no-showed; Rohan was compensated
  const d5 = intro(rohan, sneha);
  allRounds(d5, rohan, [0, 1, 2, 3, 4], 'Running my first 10k.', [0, 0, 0, 0, 0], [0, 1, 0, 1, 0]);
  allRounds(d5, sneha, [4, 3, 2, 1, 0], 'Getting a cat.', [1, 1, 1, 1, 1], [1, 1, 0, 0, 1]);
  run(`INSERT INTO reveal_choices (intro_id,user_id,choice) VALUES (?,?,'yes'),(?,?,'yes')`, d5, rohan, d5, sneha);
  run(`UPDATE intros SET status='open', revealed_at=datetime('now','-12 days') WHERE id=?`, d5);
  pastMeet(d5, rohan, sneha, vB3, true, false, 'not', null);

  // 6) Ananya × Arjun — history: both showed up, Ananya passed afterwards (it earned her a 2nd slot)
  const d6 = intro(ananya, arjun);
  allRounds(d6, ananya, [0, 3, 4, 1, 2], 'Learning to cook dal properly.', [0, 0, 0, 1, 0], [0, 1, 0, 1, 0]);
  allRounds(d6, arjun, [0, 4, 3, 1, 2], 'Fixing my own bike.', [0, 1, 0, 1, 1], [0, 0, 0, 0, 0]);
  run(`INSERT INTO reveal_choices (intro_id,user_id,choice) VALUES (?,?,'yes'),(?,?,'yes')`, d6, ananya, d6, arjun);
  run(`UPDATE intros SET status='open', revealed_at=datetime('now','-20 days') WHERE id=?`, d6);
  pastMeet(d6, arjun, ananya, vB4, true, true, 'again', 'not');

  function pastMeet(d, a, b, vid, aIn, bIn, aSig, bSig, expId = null) {
    const mid = Number(run('INSERT INTO meets (intro_id,proposer_id,venue_id,experience_id,starts_at,status,pledge) VALUES (?,?,?,?,?,?,?)', d, a, vid, expId, hoursFromNow(-24 * 5), 'confirmed', 149).lastInsertRowid);
    run('INSERT INTO meet_parts (meet_id,user_id,paid,checked_in,signal) VALUES (?,?,1,?,?),(?,?,1,?,?)', mid, a, aIn ? 1 : 0, aSig, mid, b, bIn ? 1 : 0, bSig);
    payBoth(mid, a, b);
    L.settleMeet(mid);
  }
  function payBoth(mid, a, b) {
    const half = L.halfPrice(one('SELECT * FROM meets WHERE id=?', mid));
    for (const u of [a, b]) {
      run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (?,'pledge_hold',-149,0,?)`, u, `meet:${mid}`);
      if (half) run(`INSERT INTO ledger (user_id,kind,amount,platform,ref) VALUES (?,'experience',?,?,?)`, u, -half, Math.round(half * L.EXPERIENCE_SHARE), `meet:${mid}`);
    }
  }
  console.log('Seed complete.');
}

module.exports = { seedIfEmpty };
