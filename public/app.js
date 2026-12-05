/* Vouch — single-page app. Plain JS, no build step. */
(() => {
  'use strict';

  // ---------- tiny DOM helper (text only, never innerHTML for user content) ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'style') el.style.cssText = v;
        else if (k === 'svg') el.innerHTML = v; // constant icon markup only
        else if (k in el && k !== 'list') { try { el[k] = v; } catch { el.setAttribute(k, v); } }
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const $app = document.getElementById('app');
  const mount = (...nodes) => { $app.replaceChildren(...nodes); };

  // ---------- api ----------
  async function api(method, path, body) {
    const r = await fetch('/api' + path, {
      method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error((data && data.error) || 'Something went wrong'); e.status = r.status; throw e; }
    return data;
  }

  // ---------- ui bits ----------
  let toastT;
  function toast(msg, isErr) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(toastT); toastT = setTimeout(() => (t.className = 'toast'), 2800);
  }
  function modal(build) {
    const root = document.getElementById('modal-root');
    const close = () => root.replaceChildren();
    const scrim = h('div', { class: 'scrim', onclick: (e) => { if (e.target === scrim) close(); } }, h('div', { class: 'sheet stack' }, build(close)));
    root.replaceChildren(scrim);
    return close;
  }
  const busy = async (btn, fn) => {
    const label = btn.textContent; btn.disabled = true; btn.textContent = '…';
    try { await fn(); } catch (e) { toast(e.message, true); } finally { btn.disabled = false; btn.textContent = label; }
  };

  const IC = {
    intros: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M17 9h3a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-1v3l-4-3h-3"/></svg>',
    exp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3c0 1.5 1 1.5 1 3M12 3c0 1.5 1 1.5 1 3"/></svg>',
    me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20c1.4-3.6 4.2-5.2 7.5-5.2s6.1 1.6 7.5 5.2"/></svg>',
    admin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    logo: '<svg viewBox="0 0 32 32" width="28" height="28"><path d="M16 2l3.4 2.6 4.2-.4 1.4 4 3.6 2.2-1 4.1 1.6 3.9-3.3 2.6-.6 4.2-4.2.6L16 30l-3.1-2.8-4.2.4-1.4-4-3.6-2.2 1-4.1L3.1 13.4l3.3-2.6.6-4.2 4.2-.6z" fill="#6D33C4"/><path d="M10.5 16.2l3.6 3.6 7.4-7.6" fill="none" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    shield: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  };

  function avatar(p, size = 48, opts = {}) {
    const hue = p.hue ?? 200;
    const style = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px;`;
    if (!opts.anon && p.photo) return h('div', { class: 'av', style }, h('img', { src: p.photo, alt: p.name || '' }));
    if (opts.anon) {
      // hidden until reveal: a soft colour field with a question mark, no face, no name
      return h('div', { class: 'av', style: style + `background:radial-gradient(circle at 30% 30%,hsl(${hue} 55% 78%),hsl(${(hue + 40) % 360} 40% 55%));color:rgba(255,255,255,.9)` }, '?');
    }
    return h('div', { class: 'av', style: style + `background:linear-gradient(135deg,hsl(${hue} 60% 55%),hsl(${(hue + 40) % 360} 55% 40%))` }, (p.name || '?')[0]);
  }

  const toDate = (s) => new Date(/Z$|[+-]\d\d:\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
  const fmt = (s, o) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...o }).format(toDate(s));
  const fmtWhen = (s) => fmt(s, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const daysLeft = (s) => Math.max(0, Math.ceil((toDate(s) - Date.now()) / 864e5));
  const rupee = (n) => '₹' + Number(n).toLocaleString('en-IN');
  const genderLabel = { M: 'Man', F: 'Woman', NB: 'Non-binary' };

  function badges(p, extra) {
    const r = p.reliability || { total: 0, showed: 0 };
    return h('div', { class: 'row wrap' },
      h('span', { class: 'badge teal', svg: IC.shield + '<span>eLitmus verified</span>' }),
      p.work_verified ? h('span', { class: 'badge teal' }, '✓ Work email') : null,
      r.total ? h('span', { class: 'badge gold', title: 'Meets where the venue confirmed they turned up' }, `Vouched ${r.showed}/${r.total}`) : h('span', { class: 'badge' }, 'No meets yet'),
      extra);
  }

  // ---------- state & routing ----------
  let ME = null, CFG = null, pollT = null;
  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
  window.addEventListener('hashchange', render);

  async function boot() {
    mount(h('div', { class: 'loader' }, 'Loading…'));
    try { [CFG, ME] = await Promise.all([api('GET', '/config'), api('GET', '/me')]); }
    catch (e) { mount(h('div', { class: 'loader' }, 'Could not reach the server. Refresh to retry.')); return; }
    render();
  }

  async function refreshMe() { ME = await api('GET', '/me'); }

  function render() {
    clearInterval(pollT);
    document.getElementById('modal-root').replaceChildren();
    $app.classList.remove('wide');
    const path = location.hash.replace(/^#/, '') || '/';
    if (!ME) return viewLanding();
    if (ME.is_admin) return path === '/admin' ? viewAdmin() : go('#/admin');
    if (!ME.onboarded && path !== '/onboard') return go('#/onboard');
    let m;
    if (path === '/onboard' || path === '/me/edit') return viewOnboard(path === '/me/edit');
    if ((m = /^\/intro\/(\d+)$/.exec(path))) return viewIntro(Number(m[1]));
    if (path === '/experiences') return viewExperiences();
    if (path === '/me') return viewMe();
    return viewHome();
  }

  function shell(active, ...content) {
    const nav = h('nav', { class: 'nav' },
      ...[['#/', 'Intros', IC.intros, 'home'], ['#/experiences', 'Experiences', IC.exp, 'exp'], ['#/me', 'You', IC.me, 'me']].map(([href, label, icon, key]) =>
        h('a', { href, class: active === key ? 'on' : '' }, h('span', { svg: icon }), label)));
    return [...content, nav];
  }
  const topbar = (right) => h('header', { class: 'top' }, h('a', { class: 'brand', href: '#/', svg: IC.logo + '<span>Vouch</span>' }), right || null);
  const backbar = (label, right) => h('header', { class: 'top' }, h('button', { class: 'back', onclick: () => history.length > 1 ? history.back() : go('#/') }, '← ', label), right || null);

  // ---------- landing / auth ----------
  function viewLanding() {
    let mode = 'login';
    const err = h('p', { class: 'err' });
    const formBox = h('div');
    const DEMO = [
      ['ananya@vouch.demo', 'Ananya', 'Her turn in a “Rank it” round + a confirmed coffee-cupping date to check into'],
      ['karthik@vouch.demo', 'Karthik', 'The other side of Ananya\'s date'],
      ['rohan@vouch.demo', 'Rohan', 'A reveal decision waiting; his past date did not show, so he was paid her pledge'],
      ['priya@vouch.demo', 'Priya', 'Fresh profile with 1 slot: try getting matched'],
      ['admin@vouch.demo', 'Admin', 'Business dashboard: funnel and revenue'],
    ];
    const login = async (email, password) => { await api('POST', '/login', { email, password }); await refreshMe(); go('#/'); };

    function drawForm() {
      err.textContent = '';
      if (mode === 'login') {
        const email = h('input', { class: 'input', type: 'email', placeholder: 'you@example.com', autocomplete: 'email' });
        const pw = h('input', { class: 'input', type: 'password', placeholder: 'Password', autocomplete: 'current-password' });
        const btn = h('button', { class: 'btn block', type: 'submit' }, 'Log in');
        formBox.replaceChildren(h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); busy(btn, () => login(email.value, pw.value).catch((x) => { err.textContent = x.message; })); } },
          h('div', null, h('label', { class: 'f' }, 'Email'), email), h('div', null, h('label', { class: 'f' }, 'Password'), pw), err, btn));
      } else {
        const name = h('input', { class: 'input', placeholder: 'First name only', maxLength: 40 });
        const email = h('input', { class: 'input', type: 'email', placeholder: 'you@example.com' });
        const pw = h('input', { class: 'input', type: 'password', placeholder: 'At least 6 characters' });
        const eid = h('input', { class: 'input', placeholder: 'EL20230042', maxLength: 10, style: 'text-transform:uppercase' });
        const consent = h('input', { type: 'checkbox' });
        const btn = h('button', { class: 'btn accent block', type: 'submit' }, 'Create account');
        formBox.replaceChildren(h('form', { class: 'stack', onsubmit: (e) => {
          e.preventDefault();
          busy(btn, async () => {
            try {
              await api('POST', '/signup', { name: name.value, email: email.value, password: pw.value, elitmus_id: eid.value, consent: consent.checked });
              await refreshMe(); go('#/onboard');
            } catch (x) { err.textContent = x.message; }
          });
        } },
          h('div', null, h('label', { class: 'f' }, 'eLitmus ID'), eid, h('p', { class: 'hint' }, 'Only people who took the eLitmus pH test can join. Test format: EL + 8 digits, e.g. EL20230042.')),
          h('div', null, h('label', { class: 'f' }, 'First name'), name),
          h('div', null, h('label', { class: 'f' }, 'Email'), email),
          h('div', null, h('label', { class: 'f' }, 'Password'), pw),
          h('label', { class: 'check' }, consent, h('span', null, 'I consent to Vouch using my eLitmus-verified name, batch and city for dating. This is separate from job search: ', h('b', null, 'recruiters and companies never see anything from Vouch'), ', and I can delete it all any time.')),
          err, btn));
      }
    }
    const tabs = h('div', { class: 'tabs' });
    const drawTabs = () => tabs.replaceChildren(
      h('button', { class: mode === 'login' ? 'on' : '', onclick: () => { mode = 'login'; drawTabs(); drawForm(); } }, 'Log in'),
      h('button', { class: mode === 'join' ? 'on' : '', onclick: () => { mode = 'join'; drawTabs(); drawForm(); } }, 'Join'));
    drawTabs(); drawForm();

    mount(
      topbar(h('span', { class: 'badge' }, 'For eLitmus test-takers')),
      h('section', { class: 'hero stack' },
        h('h1', null, 'Say you\'ll come.', h('br'), h('em', null, 'Show up.'), h('br'), 'Get vouched.'),
        h('p', { class: 'muted' }, 'The dating app where turning up is what counts. Every member is eLitmus-verified, nobody swipes, and every venue check-in builds a record that earns you more chances.')),
      h('div', { class: 'card flat stack', style: 'margin-top:18px' },
        h('div', { class: 'pillars' },
          ...[['Rank, answer, read', 'Anonymous intros, picked on how you both date. Rank what matters, answer one honest question, then guess each other\'s picks. Faces come later, and only if you both say yes.'],
              ['Pledge to show up', 'Plan a coffee or an experience for two at a partner venue. You each put ₹149 down. Check in and it comes back. Get stood up and their pledge comes to you.'],
              ['Earn your slots', 'You start with one intro at a time. Each venue-vouched meet earns you more (up to three). A no-show costs one.']]
            .map(([t, d], i) => h('div', { class: 'pillar' }, h('span', { class: 'n' }, i + 1), h('div', null, h('h3', null, t), h('p', { class: 'small muted' }, d)))))),
      h('div', { class: 'card stack', style: 'margin-top:16px' }, tabs, formBox),
      h('div', { class: 'card flat stack', style: 'margin-top:16px' },
        h('div', { class: 'spread' }, h('h3', null, 'Evaluator accounts'), h('span', { class: 'badge gold' }, 'password: vouch123')),
        h('div', { class: 'demo-list' }, DEMO.map(([email, name, what]) =>
          h('button', { class: 'demo-item', onclick: (e) => busy(e.currentTarget, () => login(email, 'vouch123')) },
            h('div', null, h('b', null, name), h('div', { class: 'tiny muted' }, what)), h('span', { class: 'tiny muted' }, '→')))),
        h('p', { class: 'tiny muted' }, 'Tip: open Ananya and Karthik in two different browsers (or one in a private window) to play both sides of an intro. If someone has already used up the story, log in as Admin and tap Reset demo data.')),
      h('p', { class: 'tiny muted center', style: 'margin:22px 0' }, 'Vouch is a product prototype. Payments run in test mode; no real money moves.'),
    );
  }

  // ---------- onboarding / edit profile ----------
  function viewOnboard(isEdit) {
    const yr = new Date().getFullYear();
    const st = {
      step: 0,
      gender: ME.gender || null, interested_in: ME.interested_in.length ? [...ME.interested_in] : [],
      birth_year: ME.birth_year || '', city: ME.city || '', batch: ME.batch || '', company: ME.company || '',
      answers: { ...ME.answers }, bio: ME.bio || '', photo: ME.photo || null,
    };
    const err = h('p', { class: 'err' });
    const body = h('div', { class: 'stack-lg' });
    const chipset = (opts, isOn, onPick) => h('div', { class: 'chips' }, opts.map(([v, label]) =>
      h('button', { type: 'button', class: 'chip' + (isOn(v) ? ' on' : ''), onclick: () => { onPick(v); draw(); } }, label)));

    function draw() {
      err.textContent = '';
      const steps = h('div', null, h('div', { class: 'steps' }, [0, 1, 2].map((i) => h('span', { class: i < st.step ? 'done' : i === st.step ? 'now' : '' }))),
        h('div', { class: 'steplabels' }, h('span', null, 'About you'), h('span', null, 'How you date'), h('span', null, 'Your words')));
      let content;
      if (st.step === 0) {
        const by = h('select', { class: 'input', onchange: (e) => (st.birth_year = e.target.value) },
          h('option', { value: '' }, 'Year'), Array.from({ length: 28 }, (_, i) => yr - 18 - i).map((y) => h('option', { value: y, selected: String(st.birth_year) === String(y) }, y)));
        const city = h('select', { class: 'input', onchange: (e) => (st.city = e.target.value) },
          h('option', { value: '' }, 'City'), CFG.cities.map((c) => h('option', { value: c, selected: st.city === c }, c)));
        const batch = h('select', { class: 'input', onchange: (e) => (st.batch = e.target.value) },
          h('option', { value: '' }, 'Batch'), Array.from({ length: yr - 2015 + 1 }, (_, i) => yr - i).map((y) => h('option', { value: y, selected: String(st.batch) === String(y) }, y)));
        content = h('div', { class: 'stack-lg' },
          h('div', null, h('label', { class: 'f' }, 'I am'), chipset([['F', 'Woman'], ['M', 'Man'], ['NB', 'Non-binary']], (v) => st.gender === v, (v) => (st.gender = v))),
          h('div', null, h('label', { class: 'f' }, 'Interested in'), chipset([['F', 'Women'], ['M', 'Men'], ['NB', 'Non-binary people']], (v) => st.interested_in.includes(v),
            (v) => { st.interested_in = st.interested_in.includes(v) ? st.interested_in.filter((x) => x !== v) : [...st.interested_in, v]; })),
          h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', { class: 'f' }, 'Born in'), by), h('div', { class: 'grow' }, h('label', { class: 'f' }, 'Graduated'), batch)),
          h('div', null, h('label', { class: 'f' }, 'City you live in now'), city, h('p', { class: 'hint' }, 'You are only paired with people in the same city, because the point is to meet.')),
          h('div', null, h('label', { class: 'f' }, 'Where you work (optional)'), h('input', { class: 'input', value: st.company, maxLength: 60, placeholder: 'e.g. Fintech startup', oninput: (e) => (st.company = e.target.value) }),
            h('p', { class: 'hint' }, 'Shown only after a mutual reveal. A broad description is fine.')));
      } else if (st.step === 1) {
        content = h('div', { class: 'stack-lg' },
          h('p', { class: 'muted small' }, 'These decide who you are paired with. There are no right answers, only honest ones.'),
          CFG.questions.map((q) => h('div', null, h('label', { class: 'f' }, q.q),
            chipset(q.options.map((o) => [o, o]), (v) => st.answers[q.key] === v, (v) => (st.answers[q.key] = v)))));
      } else {
        const file = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: (e) => loadPhoto(e.target.files[0]) });
        content = h('div', { class: 'stack-lg' },
          h('div', null, h('label', { class: 'f' }, 'A few lines about you'),
            h('textarea', { class: 'input', maxLength: 300, placeholder: 'What would a friend say about you? What are you into these days?', value: st.bio, oninput: (e) => (st.bio = e.target.value) }),
            h('p', { class: 'hint' }, 'Hidden until a mutual reveal.')),
          h('div', null, h('label', { class: 'f' }, 'Photo (optional)'),
            h('div', { class: 'row' }, avatar({ ...ME, photo: st.photo, hue: ME.hue }, 72),
              h('div', { class: 'stack' }, h('button', { type: 'button', class: 'btn soft sm', onclick: () => file.click() }, st.photo ? 'Change photo' : 'Add photo'),
                st.photo ? h('button', { type: 'button', class: 'linkbtn small', onclick: () => { st.photo = null; draw(); } }, 'Remove') : null), file),
            h('p', { class: 'hint' }, 'Nobody sees your photo before you both choose to reveal. It is never used for matching.')));
      }
      const next = h('button', { class: 'btn accent grow' }, st.step < 2 ? 'Continue' : isEdit ? 'Save' : 'Finish');
      next.onclick = () => {
        if (st.step === 0 && (!st.gender || !st.interested_in.length || !st.birth_year || !st.city || !st.batch)) { err.textContent = 'Fill in everything except work.'; return; }
        if (st.step === 1 && CFG.questions.some((q) => !st.answers[q.key])) { err.textContent = 'Answer every question.'; return; }
        if (st.step < 2) { st.step++; draw(); window.scrollTo(0, 0); return; }
        busy(next, async () => {
          try {
            ME = await api('POST', '/profile', { ...st, birth_year: Number(st.birth_year), batch: Number(st.batch), photo: st.photo });
            toast(isEdit ? 'Saved' : 'You are in. Let\'s find your first intro.'); go(isEdit ? '#/me' : '#/');
          } catch (e) { err.textContent = e.message; }
        });
      };
      body.replaceChildren(steps, h('div', { class: 'card stack-lg' }, content),
        err, h('div', { class: 'row' }, st.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { st.step--; draw(); } }, 'Back') : null, next));
    }
    function loadPhoto(f) {
      if (!f) return;
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, 480 / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        st.photo = c.toDataURL('image/jpeg', 0.8); URL.revokeObjectURL(img.src); draw();
      };
      img.onerror = () => toast('Could not read that image', true);
      img.src = URL.createObjectURL(f);
    }
    draw();
    const head = isEdit ? backbar('Profile') : topbar();
    mount(head, h('div', { class: 'stack-lg' }, h('div', { class: 'stack' }, h('h2', null, isEdit ? 'Edit profile' : `Welcome, ${ME.name}`),
      isEdit ? null : h('p', { class: 'muted' }, 'Three quick steps. Your eLitmus identity is already verified, so nobody here is a fake profile.')), body));
  }

  // ---------- home ----------
  const REASON = { not_mutual: 'Not a match this time', faded: 'Faded out: no meet planned in time', after_meet: 'Met, and wrapped up', left: 'Left', reported: 'Reported and blocked' };
  function statusLine(d) {
    if (d.status === 'rounds') return `Round ${d.round} of 3 · ${d.waitingOnMe ? 'your turn' : 'waiting for them'}`;
    if (d.status === 'reveal') return d.waitingOnMe ? 'All rounds done · reveal?' : 'Waiting for their reveal decision';
    if (d.status === 'open') {
      if (d.meet && d.meet.status === 'confirmed') return `Meeting ${fmtWhen(d.meet.starts_at)} · ${d.meet.venue}`;
      if (d.meet && d.meet.status === 'proposed') return d.waitingOnMe ? 'They suggested a meet' : 'Meet suggested · waiting';
      if (d.meet && d.meet.status === 'pledging') return d.waitingOnMe ? 'Pledge to confirm your meet' : 'Waiting for their pledge';
      return d.plan_deadline ? `Revealed · ${daysLeft(d.plan_deadline)} days left to plan a meet` : 'Revealed';
    }
    return REASON[d.closed_reason] || 'Closed';
  }
  function introCard(d) {
    const revealed = !!d.other.name;
    return h('a', { class: 'card', href: `#/intro/${d.id}` },
      h('div', { class: 'row' }, avatar(d.other, 52, { anon: !revealed }),
        h('div', { class: 'grow', style: 'min-width:0' },
          h('div', { class: 'spread' }, h('h3', null, revealed ? d.other.name : d.theirAlias), d.waitingOnMe ? h('span', { class: 'badge accent' }, h('span', { class: 'dot' }), 'Your turn') : null),
          h('p', { class: 'small muted' }, statusLine(d)),
          d.last && d.status === 'open' ? h('p', { class: 'small', style: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, (d.last.mine ? 'You: ' : '') + d.last.body) : null)));
  }

  async function viewHome() {
    mount(...shell('home', topbar(), h('div', { class: 'loader' }, 'Loading…')));
    let data;
    try { data = await api('GET', '/home'); } catch (e) { return toast(e.message, true); }
    const active = data.intros.filter((d) => d.status !== 'closed');
    const past = data.intros.filter((d) => d.status === 'closed');
    const findBtn = h('button', { class: 'btn accent block', disabled: !data.canRequest }, 'Find my intro');
    findBtn.onclick = () => busy(findBtn, async () => {
      const r = await api('POST', '/intros/request');
      if (r.matched) { toast('Matched. Round 1 is open.'); go(`#/intro/${r.id}`); } else toast(r.message);
    });
    mount(...shell('home',
      topbar(ME.photo || ME.name ? h('a', { href: '#/me' }, avatar(ME, 36)) : null),
      h('div', { class: 'stack-lg' },
        h('div', { class: 'stack' }, h('h2', null, `Hi ${ME.name}`), h('p', { class: 'muted small' }, `${data.active} of ${data.slots.slots} slot${data.slots.slots > 1 ? 's' : ''} in use · ${ME.city}`)),
        h('div', { class: 'card ink stack' },
          h('h3', null, data.canRequest ? 'Ready for a new intro?' : 'Your slots are full'),
          h('p', { class: 'small muted' }, data.canRequest
            ? 'We introduce you to one person who dates the way you do. No profiles to scroll. Names and photos stay hidden until you both choose to reveal.'
            : ME.paused ? 'Your profile is paused. Unpause it from your profile to get new intros.'
              : `All ${data.slots.slots} of your slots are in use. Finish or close an intro to free one.`),
          data.slots.nextAt ? h('p', { class: 'tiny muted' }, `Show up to ${data.slots.nextAt - data.slots.vouched} more meet${data.slots.nextAt - data.slots.vouched > 1 ? 's' : ''} to earn slot ${data.slots.slots + 1}.`) : null,
          findBtn),
        active.length ? h('div', { class: 'stack' }, h('h3', null, 'Your intros'), active.map(introCard)) :
          h('div', { class: 'empty small' }, 'No intros yet. Tap “Find my intro” to start.'),
        past.length ? h('details', { class: 'card flat' }, h('summary', null, `Past intros (${past.length})`), h('div', { class: 'stack', style: 'margin-top:12px' }, past.map(introCard))) : null,
      )));
  }

  // ---------- intro ----------
  async function viewIntro(id) {
    let d, lastJson = '', draft = '';
    const load = async () => { const nd = await api('GET', `/intros/${id}`); const j = JSON.stringify(nd); const changed = j !== lastJson; lastJson = j; d = nd; return changed; };
    mount(backbar('Intros'), h('div', { class: 'loader' }, 'Loading…'));
    try { await load(); } catch (e) { toast(e.message, true); return go('#/'); }
    draw();
    pollT = setInterval(async () => {
      const a = document.activeElement;
      if (a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.dataset.role !== 'composer')) && a.value) return; // don't wipe typing
      if (document.getElementById('modal-root').childElementCount) return;
      try { if (await load()) draw(); } catch { /* ignore */ }
    }, 4000);

    async function act(btn, fn) { await busy(btn, async () => { await fn(); await load(); draw(); }); }

    function draw() {
      const revealed = !!d.other.name;
      const title = revealed ? d.other.name : d.theirAlias;
      const menu = h('button', { class: 'btn soft sm', onclick: openMenu, 'aria-label': 'More' }, '•••');
      const stepIdx = d.status === 'rounds' ? d.round - 1 : d.status === 'reveal' ? 3 : 4;
      const steps = h('div', null, h('div', { class: 'steps' }, [0, 1, 2, 3, 4].map((i) => h('span', { class: d.status === 'closed' ? (i < stepIdx ? 'done' : '') : i < stepIdx ? 'done' : i === stepIdx ? 'now' : '' }))),
        h('div', { class: 'steplabels' }, ['Rank it', 'Honest Q', 'Read me', 'Reveal', 'Meet'].map((s) => h('span', null, s))));

      const head = h('div', { class: 'card stack' },
        h('div', { class: 'row' }, avatar(d.other, 64, { anon: !revealed }),
          h('div', { class: 'grow' }, h('h2', null, title),
            h('p', { class: 'small muted' }, revealed ? [d.other.age, d.other.company, d.other.city].filter(Boolean).join(' · ') : `${d.other.city} · ${d.other.batch} batch · you are “${d.myAlias}” to them`))),
        badges(d.other, h('span', { class: 'badge accent' }, `${d.score}% in sync`)),
        d.other.intent ? h('p', { class: 'small' }, h('span', { class: 'muted' }, 'Looking for: '), d.other.intent) : null,
        revealed && d.other.bio ? h('p', null, d.other.bio) : null);

      const parts = [backbar('Intros', d.status !== 'closed' ? menu : null), h('div', { class: 'stack-lg' }, head, steps, ...body())];
      const composer = document.querySelector('[data-role=composer]');
      if (composer) draft = composer.value;
      mount(...parts);
      const chat = document.querySelector('.chat'); if (chat) chat.scrollTop = chat.scrollHeight;
      const c2 = document.querySelector('[data-role=composer]'); if (c2 && draft) c2.value = draft;
    }

    function body() {
      const out = [];
      if (d.status === 'closed') {
        out.push(h('div', { class: 'card warm stack' }, h('h3', null, REASON[d.closed_reason] || 'Closed'),
          h('p', { class: 'small muted' }, d.closed_reason === 'faded' ? 'Nobody planned a meet within 7 days of revealing, so this one faded out. That is by design: it keeps everyone\'s attention on people they will actually meet.' : d.closed_reason === 'not_mutual' ? 'One of you passed. Neither of you will ever know who, and it frees up your slot.' : 'This intro is closed. It no longer uses one of your slots.')));
      }
      if (d.status === 'reveal') out.push(revealCard());
      if (d.status === 'open' || (d.status === 'closed' && d.messages)) {
        out.push(meetPanel());
        out.push(chatPanel());
      }
      // rounds: show while in progress, collapsed afterwards
      const rounds = d.rounds.map(roundCard);
      if (d.status === 'rounds') out.push(...rounds);
      else out.push(h('details', { class: 'card flat' }, h('summary', null, 'Your three rounds'), h('div', { class: 'stack', style: 'margin-top:12px' }, rounds)));
      return out;
    }

    function roundCard(r) {
      const T = { 1: 'Rank it', 2: 'One honest answer', 3: 'Read me' };
      const card = h('div', { class: 'card stack' + (r.open ? '' : ' flat') },
        h('div', { class: 'round-h' }, h('span', { class: 'num' }, `0${r.round}`), h('h3', null, T[r.round])));
      if (!r.open) { card.append(h('p', { class: 'small muted' }, 'Opens when you both finish the previous round.')); return card; }
      const question = r.round === 1 ? d.content.ranking.q : r.round === 2 ? d.content.prompt : 'Pick your side of each pair, then guess which side they picked.';
      card.append(h('p', { style: 'font-weight:500' }, question));

      if (!r.mine && d.status === 'rounds') { card.append(answerForm(r.round)); return card; }
      if (r.mine && !r.theirs) {
        card.append(h('div', { class: 'bubble me' }, h('div', { class: 'who' }, 'You'), fmtAns(r.round, r.mine)));
        card.append(h('div', { class: 'waiting' }, h('span', { class: 'pulse' }), h('span', { class: 'small' }, r.theyAnswered ? 'They answered too. Refresh in a moment.' : `Waiting for ${d.theirAlias}. Their answer appears once they submit; neither of you can peek first.`)));
        return card;
      }
      if (r.round === 1) {
        const items = d.content.ranking.items;
        const top = r.mine.order[0] === r.theirs.order[0];
        card.append(h('p', { class: 'small' }, h('b', null, `${r.agreement}% aligned.`), ' ',
          top ? `You both put “${items[r.mine.order[0]]}” first.` : `You put “${items[r.mine.order[0]]}” first; they put “${items[r.theirs.order[0]]}” first. Worth asking why.`));
        card.append(h('div', { class: 'tot' }, [0, 1, 2, 3, 4].map((i) => {
          const same = r.mine.order[i] === r.theirs.order[i];
          return h('div', { class: 'tot-res' + (same ? ' same' : '') }, h('span', null, `${i + 1}. ${items[r.mine.order[i]]}`), h('span', { class: 'muted tiny' }, same ? 'same' : ''), h('span', null, items[r.theirs.order[i]]));
        })));
        card.append(h('div', { class: 'spread tiny muted' }, h('span', null, 'You'), h('span', null, revealedName())));
        return card;
      }
      if (r.round === 3) {
        card.append(h('div', { class: 'row' },
          h('div', { class: 'tile grow' }, h('div', { class: 'v' }, `${r.iRead}/5`), h('div', { class: 'k' }, 'You read them')),
          h('div', { class: 'tile grow' }, h('div', { class: 'v' }, `${r.theyRead}/5`), h('div', { class: 'k' }, 'They read you'))));
        card.append(h('div', { class: 'tot' }, d.content.pairs.map((p, i) => {
          const right = r.mine.guesses[i] === r.theirs.picks[i];
          return h('div', { class: 'tot-res' + (right ? ' same' : '') }, h('span', null, `You: ${p[r.mine.picks[i]]}`), h('span', { class: 'muted tiny' }, right ? 'guessed ✓' : 'guessed ✗'), h('span', null, `Them: ${p[r.theirs.picks[i]]}`));
        })));
        return card;
      }
      card.append(h('div', { class: 'pair' },
        h('div', { class: 'bubble me' }, h('div', { class: 'who' }, 'You'), fmtAns(r.round, r.mine)),
        h('div', { class: 'bubble' }, h('div', { class: 'who' }, revealedName()), fmtAns(r.round, r.theirs))));
      return card;
    }
    function revealedName() { return d.other.name || d.theirAlias; }
    function fmtAns(round, a) {
      if (round === 1) return a.order.map((k, i) => `${i + 1}. ${d.content.ranking.items[k]}`).join('  ');
      if (round === 2) return a.text;
      return d.content.pairs.map((p, i) => p[a.picks[i]]).join(' · ');
    }

    function answerForm(round) {
      const err = h('p', { class: 'err' });
      const btn = h('button', { class: 'btn accent block', type: 'submit' }, 'Lock in answer');
      let fields, collect;
      if (round === 1) {
        // tap items in order of importance; tap again to remove
        const order = [];
        const items = d.content.ranking.items;
        const box = h('div', { class: 'tot' });
        const drawR = () => box.replaceChildren(...items.map((it, k) => {
          const pos = order.indexOf(k);
          return h('button', { type: 'button', class: 'rank-item' + (pos >= 0 ? ' on' : ''), onclick: () => { if (pos >= 0) order.splice(pos, 1); else order.push(k); drawR(); } },
            h('span', { class: 'rank-n' }, pos >= 0 ? pos + 1 : ''), it);
        }), h('p', { class: 'tiny muted' }, order.length < 5 ? `Tap in order, most important first (${order.length}/5).` : 'Done. Tap any item to re-rank it.'));
        drawR();
        fields = [box]; collect = () => { if (order.length !== 5) throw new Error('Rank all five'); return { order: [...order] }; };
      } else if (round === 2) {
        const t = h('textarea', { class: 'input', placeholder: 'Be specific; specific is interesting.', maxLength: 400 });
        fields = [t]; collect = () => ({ text: t.value });
      } else {
        const picks = [null, null, null, null, null], guesses = [null, null, null, null, null];
        const box = h('div', { class: 'stack' });
        const drawT = () => box.replaceChildren(...d.content.pairs.map((p, i) => h('div', { class: 'stack', style: 'gap:6px' },
          h('div', { class: 'read-row' }, h('span', { class: 'tiny muted' }, 'Me'), h('div', { class: 'tot-row grow' }, [0, 1].map((k) => h('button', { type: 'button', class: picks[i] === k ? 'on' : '', onclick: () => { picks[i] = k; drawT(); } }, p[k])))),
          h('div', { class: 'read-row' }, h('span', { class: 'tiny muted' }, 'Them?'), h('div', { class: 'tot-row grow guess' }, [0, 1].map((k) => h('button', { type: 'button', class: guesses[i] === k ? 'on' : '', onclick: () => { guesses[i] = k; drawT(); } }, p[k])))))));
        drawT();
        fields = [box];
        collect = () => {
          if (picks.includes(null)) throw new Error('Pick your side of every pair');
          if (guesses.includes(null)) throw new Error('Guess their side of every pair');
          return { picks, guesses };
        };
      }
      return h('form', { class: 'stack', onsubmit: (e) => {
        e.preventDefault();
        let payload; try { payload = collect(); } catch (x) { err.textContent = x.message; return; }
        act(btn, () => api('POST', `/intros/${d.id}/answer`, { round, ...payload }));
      } }, fields, err, btn);
    }

    function revealCard() {
      if (d.reveal.mine === 'yes') return h('div', { class: 'card tint stack' }, h('h3', null, 'You said yes'),
        h('div', { class: 'waiting' }, h('span', { class: 'pulse' }), h('span', { class: 'small' }, `Waiting for ${d.theirAlias}. If they say yes too, you both see names, photos and full profiles.`)));
      const yes = h('button', { class: 'btn accent grow' }, 'Yes, reveal');
      yes.onclick = () => act(yes, () => api('POST', `/intros/${d.id}/reveal`, { choice: 'yes' }));
      const no = h('button', { class: 'btn ghost grow' }, 'Pass');
      no.onclick = () => act(no, () => api('POST', `/intros/${d.id}/reveal`, { choice: 'no' }));
      return h('div', { class: 'card tint stack' }, h('h3', null, 'You both finished. Reveal?'),
        h('p', { class: 'small' }, 'If you both say yes, names, photos and profiles unlock and chat opens. You then have 7 days to plan a meet, so only say yes if you would actually go.'),
        h('p', { class: 'tiny muted' }, 'Blind pass: if either of you passes, you both just see “not a match”. Nobody ever learns who passed, so there is nothing to take personally.'),
        h('div', { class: 'row' }, no, yes));
    }

    function meetPanel() {
      const m = d.meet;
      const card = h('div', { class: 'card stack' });
      const planBtn = (label = 'Plan a meet') => h('button', { class: 'btn accent block', onclick: planModal }, label);
      if (d.status === 'closed') {
        if (m && m.status === 'settled') card.append(outcome(m)); else return h('span');
        return card;
      }
      if (!m || ['declined', 'lapsed'].includes(m.status)) {
        card.append(h('h3', null, 'Plan a real meet'),
          h('p', { class: 'small' }, `${daysLeft(d.plan_deadline)} days left. If nobody plans a meet, this intro fades out. Endless chatting is where good matches go to die.`),
          m && m.status === 'declined' ? h('p', { class: 'small muted' }, 'The last suggestion did not work out. Try another time or place.') : null,
          m && m.status === 'lapsed' ? h('p', { class: 'small muted' }, 'The last plan lapsed before both pledged; any pledge was refunded.') : null,
          planBtn());
        return card;
      }
      const where = h('div', { class: 'kv' }, h('dt', null, 'Where'), h('dd', null, `${m.venue.name}, ${m.venue.area}`), h('dt', null, 'When'), h('dd', null, fmtWhen(m.starts_at)), h('dt', null, 'Doing'), h('dd', null, m.experience ? `${m.experience.title} (${rupee(m.experience.price)} for two, split)` : 'Just coffee'), h('dt', null, 'Perk'), h('dd', null, m.venue.offer));
      if (m.status === 'proposed') {
        card.append(h('h3', null, m.proposedByMe ? 'You suggested a meet' : 'They suggested a meet'), where);
        if (m.proposedByMe) card.append(h('div', { class: 'waiting' }, h('span', { class: 'pulse' }), h('span', { class: 'small' }, 'Waiting for them to accept.')));
        else {
          const ok = h('button', { class: 'btn accent grow' }, 'Sounds good');
          ok.onclick = () => act(ok, () => api('POST', `/meets/${m.id}/respond`, { accept: true }));
          const no = h('button', { class: 'btn ghost grow' }, 'Suggest another');
          no.onclick = () => act(no, () => api('POST', `/meets/${m.id}/respond`, { accept: false }));
          card.append(h('div', { class: 'row' }, no, ok));
        }
      } else if (m.status === 'pledging') {
        card.append(h('h3', null, 'Lock it in with a show-up pledge'), where,
          h('p', { class: 'small' }, `You both put ${rupee(m.pledge)} down. Check in at the venue and it comes back in full. If one person does not show, their pledge goes to the one who did (we keep ₹30).`));
        if (m.me.paid) card.append(h('div', { class: 'waiting' }, h('span', { class: 'pulse' }), h('span', { class: 'small' }, 'Your pledge is in. Waiting for theirs.')));
        else {
          const half = m.experience ? m.experience.half : 0;
          const lines = [`Show-up pledge ${rupee(m.pledge)}: refunded in full when you check in; goes to your date if you do not show`];
          if (half) lines.push(`Your half of “${m.experience.title}”: ${rupee(half)}, paid to the venue`);
          card.append(h('button', { class: 'btn accent block', onclick: () => payModal({ title: 'Confirm your meet', amount: m.pledge + half, lines, onPay: () => api('POST', `/meets/${m.id}/pay`), after: async () => { await load(); draw(); toast('Pledged. See you there!'); } }) }, `Pledge ${rupee(m.pledge + half)}`));
        }
      } else if (m.status === 'confirmed') {
        card.append(h('div', { class: 'spread' }, h('h3', null, 'You are meeting'), h('span', { class: 'badge teal' }, 'Confirmed')), where);
        card.append(h('div', { class: 'divider' }));
        if (!m.me.checked_in) {
          const code = h('input', { class: 'input', placeholder: 'Venue code', maxLength: 10, style: 'text-transform:uppercase' });
          const go2 = h('button', { class: 'btn teal' }, 'Check in');
          go2.onclick = () => act(go2, () => api('POST', `/meets/${m.id}/checkin`, { code: code.value }));
          card.append(h('h3', null, 'At the venue?'), h('p', { class: 'small muted' }, 'Ask the staff for today\'s Vouch code. Checking in is the venue vouching that you showed up: it returns your pledge and adds to your Vouch record.'),
            h('div', { class: 'composer' }, code, go2),
            m.demoCode ? h('p', { class: 'tiny' }, h('span', { class: 'testmode' }, 'Demo'), ' The code at this venue is ', h('b', null, m.demoCode)) : null);
        } else {
          card.append(h('p', { class: 'small' }, '✓ You checked in. ', m.them.checked_in ? 'They are here too.' : 'They have not checked in yet.'));
          if (!m.me.signal) {
            const a = h('button', { class: 'btn accent grow' }, 'I\'d meet again');
            a.onclick = () => act(a, () => api('POST', `/meets/${m.id}/signal`, { signal: 'again' }));
            const n = h('button', { class: 'btn ghost grow' }, 'Not for me');
            n.onclick = () => act(n, () => api('POST', `/meets/${m.id}/signal`, { signal: 'not' }));
            card.append(h('h3', null, 'After the meet'), h('p', { class: 'small muted' }, 'Would you meet again? Only revealed if you both say yes, so there are no awkward rejections.'), h('div', { class: 'row' }, n, a));
          } else card.append(h('div', { class: 'waiting' }, h('span', { class: 'pulse' }), h('span', { class: 'small' }, 'Answer saved. Pledges settle once you have both answered, or 4 hours after the meet.')));
        }
      } else if (m.status === 'settled') {
        card.append(outcome(m));
        if (m.mutualAgain && d.status === 'open') card.append(planBtn('Plan the next one'));
      }
      return card;
    }
    function outcome(m) {
      const O = {
        refunded: `Your ${rupee(m.pledge)} pledge is refunded.`,
        compensated: `They did not show. Their pledge (${rupee(m.pledge - CFG.noShowFee)}) has been sent to you. Sorry about the evening.`,
        forfeited: 'You did not check in, so your pledge went to your date, and you lose a slot until your record recovers.',
      };
      return h('div', { class: 'stack' },
        h('h3', null, m.mutualAgain ? 'You both want to meet again!' : 'This meet is wrapped up'),
        h('p', { class: 'small' }, O[m.me.outcome] || ''),
        h('p', { class: 'small muted' }, m.mutualAgain ? 'Chat stays open. Plan the next one whenever you like.' : 'Thank you for showing up. That is what makes Vouch work.'));
    }
    async function planModal() {
      let venues, exps;
      try { [venues, exps] = await Promise.all([api('GET', '/venues'), api('GET', '/experiences')]); } catch (e) { return toast(e.message, true); }
      let vid = venues[0] && venues[0].id, xid = null;
      const t = new Date(Date.now() + 864e5); t.setHours(18, 0, 0, 0);
      const local = new Date(t.getTime() - t.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
      modal((close) => {
        const list = h('div', { class: 'stack' });
        const drawV = () => list.replaceChildren(...venues.map((v) => {
          const on = vid === v.id;
          const options = exps.filter((x) => x.venue_id === v.id);
          return h('div', { class: 'pick' + (on ? ' on' : '') },
            h('button', { type: 'button', class: 'pick-head', onclick: () => { vid = v.id; xid = null; drawV(); } },
              h('div', null, h('b', null, v.name), h('div', { class: 'tiny muted' }, `${v.kind} · ${v.area}`)), h('span', { class: 'badge teal' }, v.offer)),
            on ? h('div', { class: 'chips', style: 'margin-top:10px' },
              h('button', { type: 'button', class: 'chip' + (xid === null ? ' on' : ''), onclick: () => { xid = null; drawV(); } }, 'Just coffee'),
              options.map((x) => h('button', { type: 'button', class: 'chip' + (xid === x.id ? ' on' : ''), onclick: () => { xid = x.id; drawV(); } }, `${x.title} · ${rupee(x.price)}`))) : null);
        }));
        drawV();
        const when = h('input', { class: 'input', type: 'datetime-local', value: local });
        const err = h('p', { class: 'err' });
        const send = h('button', { class: 'btn accent block' }, 'Send suggestion');
        send.onclick = () => busy(send, async () => {
          try { await api('POST', `/intros/${d.id}/meets`, { venue_id: vid, experience_id: xid, starts_at: new Date(when.value).toISOString() }); close(); await load(); draw(); toast('Suggestion sent'); }
          catch (e) { err.textContent = e.message; }
        });
        return [h('h3', null, 'Suggest a meet'), h('p', { class: 'small muted' }, 'Meets happen at partner venues: public and staffed. Keep it to coffee, or pick an experience for two and split the cost; having something to do takes the pressure off.'), list,
          h('div', null, h('label', { class: 'f' }, 'When'), when, h('p', { class: 'hint' }, 'Between 8 am and 10 pm, within the next 3 weeks.')), err, send, h('button', { class: 'btn soft block', onclick: close }, 'Cancel')];
      });
    }

    function chatPanel() {
      const msgs = d.messages || [];
      const box = h('div', { class: 'chat' }, msgs.length ? msgs.map((m) => h('div', { class: 'msg' + (m.mine ? ' mine' : '') }, m.body)) : h('p', { class: 'small muted center' }, 'Say hi. Mention something from their rounds; it beats “hey”.'));
      if (d.status !== 'open') return h('div', { class: 'card flat stack' }, h('h3', null, 'Chat'), box);
      const input = h('input', { class: 'input', placeholder: 'Message', maxLength: 1000, 'data-role': 'composer' });
      const send = h('button', { class: 'btn', type: 'submit' }, 'Send');
      return h('div', { class: 'card stack' }, h('h3', null, 'Chat'), box,
        h('form', { class: 'composer', onsubmit: (e) => { e.preventDefault(); if (!input.value.trim()) return; const v = input.value; input.value = ''; draft = '';
          busy(send, async () => { try { await api('POST', `/intros/${d.id}/messages`, { body: v }); } catch (x) { input.value = v; throw x; } await load(); draw(); }); } }, input, send));
    }

    function openMenu() {
      modal((close) => {
        const reason = h('textarea', { class: 'input', placeholder: 'What happened? This goes to our safety team.', maxLength: 500 });
        const rep = h('button', { class: 'btn danger block' }, 'Report and block');
        rep.onclick = () => busy(rep, async () => { await api('POST', `/intros/${d.id}/report`, { reason: reason.value }); close(); toast('Reported. You will not be paired again.'); go('#/'); });
        const leave = h('button', { class: 'btn ghost block' }, 'Leave this intro');
        leave.onclick = () => busy(leave, async () => { await api('POST', `/intros/${d.id}/close`); close(); go('#/'); });
        return [h('h3', null, 'Options'), leave, h('div', { class: 'divider' }), h('p', { class: 'small muted' }, 'Something wrong? Reports are reviewed within 24 hours and the person is blocked from you immediately.'), reason, rep, h('button', { class: 'btn soft block', onclick: close }, 'Cancel')];
      });
    }
  }

  function payModal({ title, amount, lines, onPay, after }) {
    modal((close) => {
      const pay = h('button', { class: 'btn accent block' }, `Pay ${rupee(amount)} with UPI`);
      pay.onclick = () => busy(pay, async () => { await onPay(); close(); if (after) await after(); });
      return [h('div', { class: 'spread' }, h('h3', null, title), h('span', { class: 'testmode' }, 'Test mode')),
        h('div', { class: 'paybox stack' }, h('div', { class: 'spread' }, h('span', null, 'Amount'), h('b', { style: 'font-size:1.3rem' }, rupee(amount))), ...lines.map((l) => h('p', { class: 'small muted' }, '· ', l))),
        pay, h('p', { class: 'tiny muted center' }, 'Demo payment: no money moves. In production this is a Razorpay UPI checkout into an escrow account.'),
        h('button', { class: 'btn soft block', onclick: close }, 'Cancel')];
    });
  }

  // ---------- experiences (browse; booked as part of planning a meet) ----------
  async function viewExperiences() {
    mount(...shell('exp', topbar(), h('div', { class: 'loader' }, 'Loading…')));
    let list; try { list = await api('GET', '/experiences'); } catch (e) { return toast(e.message, true); }
    mount(...shell('exp', topbar(), h('div', { class: 'stack-lg' },
      h('div', { class: 'stack' }, h('h2', null, `Things to do for two in ${ME.city}`),
        h('p', { class: 'muted small' }, 'A first meet is easier with something to do. Partner venues host these for two people. Pick one when you plan a meet after a reveal; you split the cost.')),
      list.length ? list.map((x) => h('div', { class: 'card stack' },
        h('div', { class: 'spread' }, h('span', { class: 'badge' }, `${x.minutes} min`), h('b', null, `${rupee(x.price)} for two`)),
        h('h3', null, x.title), h('p', { class: 'small' }, x.blurb),
        h('p', { class: 'small muted' }, `${x.venue} · ${x.kind} · ${x.area}`))) :
        h('div', { class: 'empty' }, `No experiences in ${ME.city} yet. Coffee meets work everywhere.`),
      h('p', { class: 'tiny muted center' }, 'Vouch keeps 20% of each experience. Venues get guaranteed, pre-paid pairs on quiet weekday slots.'))));
  }

  // ---------- me ----------
  async function viewMe() {
    await refreshMe();
    const { slots } = await api('GET', '/home');
    const r = ME.reliability;
    const wv = h('div');
    function drawWV() {
      if (ME.work_verified) return wv.replaceChildren(h('p', { class: 'small' }, '✓ Work email verified. Shown as a badge; your company name stays hidden until reveal.'));
      const email = h('input', { class: 'input', type: 'email', placeholder: 'you@company.com' });
      const send = h('button', { class: 'btn soft' }, 'Send code');
      send.onclick = () => busy(send, async () => {
        const res = await api('POST', '/me/work-email', { email: email.value });
        const code = h('input', { class: 'input', placeholder: '6-digit code', maxLength: 6, value: res.demoOtp || '' });
        const ok = h('button', { class: 'btn teal' }, 'Verify');
        ok.onclick = () => busy(ok, async () => { await api('POST', '/me/work-verify', { code: code.value }); await refreshMe(); drawWV(); toast('Work email verified'); });
        wv.replaceChildren(h('p', { class: 'small' }, `Code sent to ${email.value}.`), res.demoOtp ? h('p', { class: 'tiny' }, h('span', { class: 'testmode' }, 'Demo'), ' Code pre-filled for you.') : null, h('div', { class: 'composer' }, code, ok));
      });
      wv.replaceChildren(h('p', { class: 'small muted' }, 'Optional extra badge. We never contact your employer.'), h('div', { class: 'composer' }, email, send));
    }
    drawWV();
    const pause = h('button', { class: 'btn soft block' }, ME.paused ? 'Unpause my profile' : 'Pause new intros');
    pause.onclick = () => busy(pause, async () => { await api('POST', '/me/pause', { paused: !ME.paused }); await refreshMe(); render(); });
    const exp = h('button', { class: 'btn soft block' }, 'Download my data');
    exp.onclick = () => busy(exp, async () => {
      const data = await api('GET', '/me/export');
      const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: 'vouch-my-data.json' }); a.click();
    });
    const del = h('button', { class: 'btn danger block', onclick: () => ME.demo_account
      ? toast("Demo accounts can't be deleted. Sign up to try this.", true)
      : modal((close) => {
      const yes = h('button', { class: 'btn danger block' }, 'Delete everything');
      yes.onclick = () => busy(yes, async () => { await api('DELETE', '/me'); ME = null; close(); go('#/'); toast('Your account and data are deleted.'); });
      return [h('h3', null, 'Delete your Vouch account?'), h('p', { class: 'small' }, 'Your profile, answers, messages and photo are erased now. Your eLitmus test account is not affected. Payment records are kept anonymised, as tax law requires.'), yes, h('button', { class: 'btn soft block', onclick: close }, 'Cancel')];
    }) }, 'Delete my account');
    const out = h('button', { class: 'btn ghost block' }, 'Log out');
    out.onclick = () => busy(out, async () => { await api('POST', '/logout'); ME = null; go('#/'); });

    mount(...shell('me', topbar(), h('div', { class: 'stack-lg' },
      h('div', { class: 'card stack' },
        h('div', { class: 'row' }, avatar(ME, 72), h('div', { class: 'grow' }, h('h2', null, ME.name), h('p', { class: 'small muted' }, [genderLabel[ME.gender], ME.city, `${ME.batch} batch`].filter(Boolean).join(' · ')))),
        badges(ME), ME.bio ? h('p', null, ME.bio) : null,
        h('a', { class: 'btn soft sm', href: '#/me/edit' }, 'Edit profile')),
      h('div', { class: 'card stack' }, h('h3', null, 'Your Vouch record'),
        h('div', { class: 'row' },
          h('div', { class: 'tile grow' }, h('div', { class: 'v' }, r.total ? `${r.showed}/${r.total}` : '–'), h('div', { class: 'k' }, 'Meets vouched')),
          h('div', { class: 'tile grow' }, h('div', { class: 'v' }, slots.slots), h('div', { class: 'k' }, 'Intro slots'))),
        h('p', { class: 'small' }, slots.noShows ? 'A missed meet is costing you a slot right now.' : slots.nextAt ? `Show up to ${slots.nextAt - slots.vouched} more meet${slots.nextAt - slots.vouched > 1 ? 's' : ''} to unlock slot ${slots.slots + 1}.` : 'You have the maximum number of slots.'),
        h('p', { class: 'small muted' }, 'When you check in at a venue, the venue vouches that you came. That record is the only "score" on Vouch: people see it before they reveal, and it decides how many intros you can hold. Looks, test scores and popularity never count.')),
      h('div', { class: 'card stack' }, h('h3', null, 'Verification'),
        h('p', { class: 'small' }, '✓ eLitmus identity ', h('span', { class: 'muted' }, `(${ME.elitmus_id})`)), wv),
      h('div', { class: 'card stack' }, h('h3', null, 'Privacy and your data'),
        h('p', { class: 'small muted' }, 'Vouch is walled off from eLitmus hiring. Companies and recruiters never see that you use Vouch, or anything you do here. Your test scores are never used here.'),
        pause, exp, del),
      out)));
  }

  // ---------- admin ----------
  async function viewAdmin() {
    $app.classList.add('wide');
    mount(topbar(), h('div', { class: 'loader' }, 'Loading…'));
    let m; try { m = await api('GET', '/admin/metrics'); } catch (e) { return toast(e.message, true); }
    const tile = (v, k) => h('div', { class: 'tile' }, h('div', { class: 'v' }, v), h('div', { class: 'k' }, k));
    const NAMES = { experience: 'Experiences for two (20% commission)', noshow_fee: 'No-show fees (₹30 per forfeited pledge)', venue_cpa: 'Venue partner fee per verified meet' };
    const funnel = [['Intros started', m.intros, 100], ['Finished all 3 rounds', `${m.roundCompletion}%`, m.roundCompletion], ['Mutual reveal', `${m.revealRate}%`, m.revealRate], ['Planned a meet (of revealed)', `${m.meetRate}%`, m.meetRate], ['Showed up', `${m.showUpRate}%`, m.showUpRate], ['Both want to meet again', `${m.secondDateRate}%`, m.secondDateRate]];
    const reset = h('button', { class: 'btn danger sm' }, 'Reset demo data');
    reset.onclick = () => busy(reset, async () => { await api('POST', '/admin/reset-demo'); ME = null; go('#/'); toast('Demo data reset'); });
    const out = h('button', { class: 'btn ghost sm' }, 'Log out');
    out.onclick = () => busy(out, async () => { await api('POST', '/logout'); ME = null; go('#/'); });
    mount(topbar(h('div', { class: 'row' }, reset, out)), h('div', { class: 'stack-lg' },
      h('div', { class: 'stack' }, h('h2', null, 'Business dashboard'), h('p', { class: 'muted small' }, 'Live numbers from this instance. The north-star metric is vouched meets, not messages or swipes.')),
      h('div', { class: 'tiles' }, tile(m.users, 'Members'), tile(m.active, 'Active intros'), tile(m.meetsConfirmed, 'Meets confirmed'), tile(`${m.showUpRate}%`, 'Show-up rate'), tile(rupee(m.revenueTotal), 'Platform revenue'), tile(rupee(m.escrow), 'Pledges in escrow'), tile(m.experiencesBooked, 'Experiences booked')),
      h('div', { class: 'card stack' }, h('h3', null, 'Funnel'), funnel.map(([k, v, pct]) => h('div', { class: 'stack', style: 'margin-top:8px' }, h('div', { class: 'spread small' }, h('span', null, k), h('b', null, v)), h('div', { class: 'bar' }, h('i', { style: `width:${pct}%` }))))),
      h('div', { class: 'card stack' }, h('h3', null, 'Revenue by stream'),
        h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, 'Stream'), h('th', null, 'Payments'), h('th', null, 'Revenue'))),
          h('tbody', null, m.revenue.map((r) => h('tr', null, h('td', null, NAMES[r.kind] || r.kind), h('td', null, r.n), h('td', null, rupee(r.amt)))))),
        h('p', { class: 'tiny muted' }, 'Pledges themselves are not revenue: they sit in escrow and go back to users. We only earn from them when someone does not show.')),
      h('div', { class: 'card stack' }, h('h3', null, 'Members by city'), h('table', { class: 't' }, h('tbody', null, m.byCity.map((c) => h('tr', null, h('td', null, c.city), h('td', null, c.n)))))),
      h('div', { class: 'card stack' }, h('h3', null, 'Safety reports'), m.reports.length ? h('table', { class: 't' }, h('tbody', null, m.reports.map((r) => h('tr', null, h('td', null, `${r.reporter} → ${r.reported}`), h('td', null, r.reason))))) : h('p', { class: 'small muted' }, 'No reports.')),
    ));
  }

  boot();
})();
