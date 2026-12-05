# Vouch

**Say you'll come. Show up. Get vouched.**

The dating app where turning up is what counts.

**Live demo:** [vouch-54e2.onrender.com](https://vouch-54e2.onrender.com) · **Product reasoning:** [PRODUCT.md](PRODUCT.md)

> The demo runs on Render's free tier, which sleeps when idle: the first load can take 30–60 seconds while it wakes up. After that it's fast. Each restart also starts the demo data fresh, so accounts you create there are cleared; the test accounts below are always available.

![Tests](https://github.com/axh12/Vouch/actions/workflows/test.yml/badge.svg)
![Node](https://img.shields.io/badge/node-%E2%89%A522.13-339933)
![Dependencies](https://img.shields.io/badge/dependencies-0-blue)

<p>
  <img src="docs/screenshots/landing.png" width="190" alt="Landing page">
  <img src="docs/screenshots/rank-it.png" width="190" alt="Rank it round">
  <img src="docs/screenshots/meet.png" width="190" alt="Confirmed meet with venue check-in">
  <img src="docs/screenshots/vouch-record.png" width="190" alt="Vouch record and earned slots">
</p>

## The problem

Dating apps in India are full of fake profiles, ghosting and chats that never become a meeting, and their business model sells more swiping, so it profits from those problems. eLitmus already has about a million identity-verified early-career users, so *who you are* is solved before anyone signs up. Vouch solves the other half: *whether you'll do what you said*.

## How it works

- **Anonymous intros** for eLitmus-verified members, matched on how you both date. No swiping, no feed.
- **Three rounds** before any name or photo: **Rank it** (order five things that matter and see how aligned you are), **One honest answer**, and **Read me** (pick your side of five pairs and guess theirs).
- **Blind pass.** If either person passes at the reveal, both just see "not a match". Nobody learns who passed.
- **7 days to plan a meet** at a partner venue: plain coffee, or an **experience for two** (coffee cupping, blind book swap, cook-along) with the cost split.
- **₹149 show-up pledge.** Check in with the venue's code and it comes back. Get stood up and the no-show's pledge comes to you.
- **The Vouch record.** Every check-in is the venue vouching that you came. Your record ("Vouched 3/3") is the only score on Vouch, and it **earns you slots**: start with 1 intro at a time, unlock 2 and then 3 by showing up; a no-show costs one.
- **Admin dashboard** with the funnel and revenue by stream.

```mermaid
flowchart LR
  A[Verified sign-up] --> B[Anonymous intro]
  B --> C[Rank it → Honest answer → Read me]
  C -->|both say yes| D[Reveal + chat]
  C -->|either passes| X[Not a match, blind]
  D -->|within 7 days| E[Plan coffee or experience + ₹149 pledge]
  D -->|no plan| F[Fades out]
  E --> G[Check in = venue vouches for you]
  G --> H{Meet again?}
  H -->|both yes| D
  H -->|otherwise| I[Wrapped up, pledges settled]
  G --> S[Vouch record grows → more slots]
```

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Server | Node.js 22, built-in `http` | No framework needed for ~30 routes; nothing to install |
| Database | SQLite via built-in `node:sqlite` | Relational data (users, intros, meets, ledger) with zero setup |
| Front end | Plain HTML/CSS/JS single-page app, installable PWA | Fast, no build step, works on any phone |
| Tests | `node:test`, run on every push by GitHub Actions | |

## Run locally

Requires **Node.js 22.13 or newer**. There are **no npm dependencies**.

```bash
npm start          # http://localhost:3000
npm run reset      # wipe the database and reseed demo data
npm test           # end-to-end API tests
```

The database is created at `data/vouch.db` and seeded on first start.

## Test accounts (password `vouch123`)

| Account | What you'll see |
|---|---|
| `ananya@vouch.demo` | Her turn in an intro, plus a confirmed coffee-cupping date to check in to (venue code shown in demo mode) |
| `karthik@vouch.demo` | The other side of Ananya's date |
| `rohan@vouch.demo` | A reveal decision waiting; a past meet where his date didn't show, so he was paid her pledge |
| `priya@vouch.demo` | Fresh profile with 1 slot: tap **Find my intro** |
| `admin@vouch.demo` | Business dashboard: funnel, revenue, reports, **Reset demo data** |

You can also sign up with any eLitmus ID in the test format `EL` + 8 digits (e.g. `EL20230042`). To play both sides of an intro, use two browsers (or one private window).

**Demo mode** (on by default; `DEMO_MODE=false` turns it off) shows venue check-in codes and work-email OTPs on screen and allows check-in at any time. Payments are always simulated.

In demo mode the background members you get matched with **play along**, so one person can try a whole intro alone: they answer each round, say yes at the reveal, reply once in chat, accept and pledge for the meet you plan, and check in and give feedback after you do. They never act for the evaluator accounts above or for real sign-ups. `DEMO_AUTOPILOT=false` turns this off. The shared demo accounts also can't be deleted in demo mode, so the next evaluator still has them.

## What's simulated in this prototype

The product logic is real: matching, the three rounds, blind pass, earned slots, pledges and settlement all run as they would in production. These parts stand in for systems a launch would need:

| Part | In this demo | For a real launch |
|---|---|---|
| eLitmus verification | Any ID in the format `EL` + 8 digits is accepted. | Sign-in with eLitmus, or a check against eLitmus records, so only real test-takers can join. |
| Payments (₹149 pledge, experiences) | Test-mode ledger entries; no money moves. | Razorpay, with pledges held in an escrow or nodal account and refunded or paid out at settlement. |
| Venue check-in | Each venue has one fixed code, shown on screen, and check-in works at any time. | A code that changes daily (or a QR at the counter). The window of 2 hours before to 4 hours after the meet is already built and switches on with `DEMO_MODE=false`. |
| Work-email badge | The one-time code is shown on screen. | Sending the code by email (not built yet). |
| Other members | Background members play along so one person can finish an intro. | Real people; off with `DEMO_MODE=false`. |
| Hosting | One free Render server with SQLite on a temporary disk, so the demo starts fresh on each deploy. | A persistent disk or managed database, with backups. |

## Deploy free on Render

1. Push this folder to a GitHub repository.
2. On [render.com](https://render.com) → **New → Blueprint**, pick the repo (it reads `render.yaml`), or **New → Web Service** with build command `echo ok`, start command `node server.js`.
3. Open the URL Render gives you.

Render's free tier has no persistent disk and sleeps when idle, so the database resets to the demo seed on restart. That's fine for evaluation. For persistence, attach a disk and set `DB_PATH=/var/data/vouch.db`.

## Structure

```
server.js          HTTP server, routes, auth, static files
src/db.js          SQLite schema and helpers
src/logic.js       matching, earned slots, intro state machine, pledge settlement
src/content.js     onboarding questions, Rank it / prompt / Read me banks
src/seed.js        demo venues, experiences, users and intros in every state
public/            single-page app (index.html, app.js, styles.css) + PWA files
tests/             end-to-end API tests
docs/screenshots/  images used in this README
.github/workflows/ CI: runs the tests on every push
```

## Tests

`npm test` starts the real server on a throwaway database and checks: sign-up and login validation, identity hidden before reveal, earned-slot limits, no-show compensation, blind pass (the other person's choice is never sent), a full intro → rounds → reveal → experience meet → check-in → settlement, the same intro played solo against a background member, every gender × interest combination finding a match, protection of the shared demo accounts, and account deletion.

## Security notes

scrypt-hashed passwords, HttpOnly SameSite cookies (Secure when `NODE_ENV=production`), parameterised SQL everywhere, request size limits, a login rate limit, user content rendered as text only, photos validated as small image data URLs.

## Disclosure

Built with AI assistance (allowed by the brief). No templates or third-party code libraries; fonts from Google Fonts. Venue names are fictional.
