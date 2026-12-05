# Vouch: product reasoning

> **Say you'll come. Show up. Get vouched.**
> A dating app open only to eLitmus-verified early-career professionals, where turning up is what counts. Every venue check-in is the venue *vouching* that you came, and that record earns you more chances.

This document explains *why* Vouch is built the way it is. The brief asks for reasoning over features, so each decision lists the alternatives I rejected.

---

## 1. What I observed

**Users are tired of the incumbent model.** Surveys of Indian users keep finding the same complaints: fake profiles, ghosting, and matches that never become meetings. The [Juleo–YouGov Indian Matchmaking 2024 report](https://theprint.in/ani-press-releases/2-out-of-3-users-of-dating-matrimony-apps-have-never-had-an-in-person-meeting-reveals-the-juleo-yougov-indian-matchmaking-2024-report/2253945) (1,000+ singles across eight major cities) found that 78% of women on dating and matrimony apps had run into fake profiles, and that two in three users had never met a match in person. Juleo runs a matchmaking app, so it has a stake in the result. Globally, swipe apps are losing paying users and racing toward in-person events.

**Their business model rewards the problems.** Swipe apps sell more swipes, more visibility, "see who liked you". Revenue grows when you *stay on the app*, not when you leave it with a partner.

**eLitmus has something no dating app has: trust at scale.** 1M+ users from the 2020–2023 batches, each tied to a real, proctored identity. They are 22–27, in their first jobs, often relocated to a new city. Fake profiles are structurally impossible here.

## 2. The insight

> eLitmus already solves *who* you are. Nobody solves whether you'll *do what you said*.
> Vouch makes reliability visible, rewarded, and the core of the product.

The unit of value is a **vouched meet**: both people checked in at the same venue. The product pushes toward it, the business earns from it, and a person's standing in the app comes from it.

## 3. The mechanics, and why

| Feature | What it does | Why | Rejected alternative |
|---|---|---|---|
| **Verified-only** | Sign-up needs an eLitmus ID. Optional work-email badge. | Kills fakes at the source; the moat competitors can't copy. | Selfie verification (leaks fakes). |
| **Anonymous intros** | You're introduced to one person, picked on how you both date. Name and photo stay hidden. | Removes looks as the first filter and swipe fatigue. | A profile feed. |
| **Round 1 — Rank it** | Both rank the same five things (e.g. *what makes a job worth keeping*). You see how aligned you are and where you differ. | Priorities say more about day-to-day compatibility than hobbies do, and a mismatch is the best conversation starter ("why is Pay your #1?"). Nothing is graded. | Quizzes, puzzles or anything that feels like a test. |
| **Round 2 — One honest answer** | One open question. | Shows how someone writes and thinks. | Long questionnaires. |
| **Round 3 — Read me** | Pick your side of five pairs (chai/coffee…), *and guess theirs*. You see "You read them 4/5". | Turns attention into a game: by round 3 you are actively thinking about the other person. | Plain this-or-that. |
| **Answers lock** | You only see their answer after submitting yours. | Nobody can copy or tailor. | |
| **Blind pass** | If either says no at the reveal, both see "not a match". Nobody learns who passed. | Rejection hurts less when it can't be personal; nobody needs to write a goodbye. | Rejection messages or templates (still personal); silent ghosting. |
| **7-day plan window** | After a mutual reveal, plan a meet within 7 days or the intro fades. | Stops endless pen-pal chats. | Unlimited chat. |
| **Show-up pledge (₹149)** | Both pay to confirm. Check in → full refund. No-show → their pledge goes **to the person who turned up** (Vouch keeps ₹30). | Makes ghosting a real meet cost something, and pays the victim, not us. | Charging everyone for premium features. |
| **Venue check-in = a vouch** | The venue gives a code; entering it is the venue confirming you came. | Third-party proof, not self-reporting or peer ratings. | Post-date ratings of people (toxic, gameable). |
| **Vouch record** | "Vouched 3/3" is shown to others before reveal. | The only score on Vouch. It measures behaviour, not looks or test scores. | Attractiveness / ELO scores; pH scores. |
| **Earned slots** | Start with 1 active intro. 1 vouched meet → 2 slots; 3 → 3 slots. A no-show costs a slot. Reliable people also get a small matching boost. | Rewards reliability with *more chances*, the thing users actually want. Costs flakes the thing they want. No paywall involved. | A fixed cap for everyone; paid extra slots. |
| **Experiences for two** | Instead of plain coffee, pick a hosted activity at a partner venue: coffee cupping, blind book swap, cook-along. Cost split 50/50. | Having something to do takes pressure off a first meet; venues fill quiet slots with pre-paid pairs. | Group mixers / singles events (crowded space, and less comfortable for many women). |
| **Public partner venues, 8 am–10 pm** | Every meet is at a staffed venue. | Safety by design, plus the check-in. | Free choice of location. |
| **"Meet again?" only shown if mutual** | After a meet, each privately says yes or no. | No awkward post-date rejection. | |

### Matching
Six "how you date" questions. **Intent is a hard filter** (marriage-minded is never paired with "just exploring"). Others are weighted (conflict style weighs most), with nudges for age gap and same batch, and a small boost for people with a strong Vouch record. Same city required, because the goal is to meet. Photos are never used.

## 4. How it makes money

Principle: **earn when users meet (or when someone breaks a promise), never by keeping people on the app.**

| Stream | Mechanism | Built? |
|---|---|---|
| **Experiences for two** | 20% commission on hosted activities (₹298–₹898 per pair). | ✅ |
| **Venue partner fee** | ~₹75–90 per vouched meet (both checked in), for guaranteed footfall of salaried 22–27-year-olds. | ✅ |
| **No-show fee** | ₹30 from a forfeited pledge. Deliberately tiny: it's a behaviour tool. | ✅ |
| **Corporate perk** (later) | eLitmus already sells to HR teams: sponsored experience credits for new joiners as a relocation/retention perk (social, not dating-branded). | Roadmap |

There is **no subscription and no pay-to-be-seen**. Extra slots can only be earned by showing up, never bought. That is a deliberate trade: less revenue per user than Tinder-style upsells, but the product's incentives point at the same thing the user wants.

### Illustrative unit economics (assumptions, not data)
| Assumption | Value |
|---|---|
| eLitmus users opting in, year 1 | 8% of 1M = 80,000 |
| Monthly active | 30% = 24,000 |
| Intros per month | ~15,000 |
| Mutual reveal / meet planned of revealed | 35% / 50% → ~2,600 meets |
| Meets that are experiences (avg ₹550) | 40% |
| Both show up | 85% |

| Monthly revenue | |
|---|---|
| Experiences: 1,040 × ₹550 × 20% | ≈ ₹1.1 L |
| Venue fee: 2,600 × 85% × ₹75 | ≈ ₹1.7 L |
| No-show fees | ≈ ₹0.1 L |
| **Total** | **≈ ₹2.9 L / month (~₹35 L / year)** at this scale |

Costs are near zero: acquisition is an email to existing eLitmus users and venues provide the space. The bigger lever is the corporate perk and experience catalogue growing city by city. **What would prove me wrong:** a low reveal → meet rate, which is why the admin dashboard tracks intro → reveal → meet → show-up → meet again, not DAU or messages.

## 5. Legal and trust

- **DPDP Act 2023.** eLitmus data was collected for hiring, so Vouch asks for a **separate, explicit consent**, uses only name, batch and city, and offers **download my data** and **delete my account** (both built). Payment rows are kept anonymised for tax law.
- **Firewall from hiring.** Recruiters and corporate clients never see that someone uses Vouch, or anything they do there.
- **IT Rules 2021.** Grievance officer, report → block in one step (built), 24-hour review, admin view of reports (built).
- **18+ only.**
- **Pledge = refundable deposit, not wagering.** The outcome depends on the user's own action, not chance. Held in an escrow / nodal account through an RBI-authorised payment aggregator (e.g. Razorpay Route). GST applies to fees and commissions.
- **Safety by design:** public staffed venues only, daytime-to-10-pm, no photos or names before mutual reveal, no contact details shared by the app.

## 6. A choice worth defending: no test scores

Matching on pH scores would be elitist, would breach purpose limitation (consent for hiring ≠ consent for dating), and could make users distrust the test itself. Vouch never reads them.

## 7. Built vs next

**Built:** verified sign-up (mock eLitmus ID check), consent, onboarding, matching, Rank it / Honest answer / Read me rounds with locked answers, blind-pass reveal, chat, 7-day fade-out, meet planning with experiences, pledge + experience checkout (test mode), venue-code check-in, mutual "meet again", automatic settlement, Vouch record, earned slots, work-email OTP, report & block, pause, data export, account deletion, admin dashboard, installable PWA, automated tests.

**Next:** eLitmus SSO, Razorpay, WhatsApp/push for "your turn", venue partner portal with rotating codes, corporate perk.

## 8. North-star metric

**Vouched meets per week.** Supporting: round completion, mutual reveal rate, show-up rate, "meet again" rate. Explicitly *not* goals: time in app, messages sent.

---
*Built with AI assistance, which the brief allows. No templates or third-party code libraries: plain Node.js with built-in SQLite, plain HTML/CSS/JS. Fonts: Space Grotesk and Inter (Google Fonts). Venue names are fictional.*
