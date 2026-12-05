// Static content: onboarding questions, intro round banks, aliases.

// "How you date" questionnaire. weight = how much agreement matters for matching.
// hard = must be compatible or no match.
const QUESTIONS = [
  { key: 'intent', q: 'What are you looking for right now?', weight: 5, hard: true,
    options: ['Something serious', 'Open, see where it goes', 'Marriage in 1–3 years'],
    compatible: { 'Something serious': ['Something serious', 'Marriage in 1–3 years', 'Open, see where it goes'],
                  'Open, see where it goes': ['Open, see where it goes', 'Something serious'],
                  'Marriage in 1–3 years': ['Marriage in 1–3 years', 'Something serious'] } },
  { key: 'weekend', q: 'A free Saturday looks like…', weight: 2,
    options: ['Out exploring the city', 'Cosy at home', 'Bit of both'] },
  { key: 'conflict', q: 'When something bothers you, you…', weight: 3,
    options: ['Talk it out right away', 'Need some space first'] },
  { key: 'circle', q: 'Your social battery prefers…', weight: 2,
    options: ['Big groups', 'A small circle', 'One-on-one'] },
  { key: 'food', q: 'Food at home is…', weight: 2,
    options: ['Vegetarian', 'Non-vegetarian', 'Vegan', 'Eat anything'] },
  { key: 'drinks', q: 'Drinking / smoking?', weight: 2,
    options: ['Neither', 'Socially', 'Regularly'] },
];

// Round 1 — "Rank it": both order the same five things. You then see where your
// priorities line up and where they clash. Values, not cleverness.
const RANKINGS = [
  { q: 'Rank what matters most to you in a partner', items: ['Kindness', 'Humour', 'Ambition', 'Honesty', 'Curiosity'] },
  { q: 'Rank how you would spend a free ₹10,000', items: ['A trip', 'Eating out', 'A gadget', 'Saving it', 'A gift for family'] },
  { q: 'Rank your ideal Sunday activities', items: ['Sleeping in', 'A new café', 'Friends', 'A long walk', 'A good series'] },
  { q: 'Rank what makes a job worth keeping', items: ['Pay', 'Learning', 'The team', 'Work-life balance', 'Impact'] },
  { q: 'Rank what you would fight for first in a shared home', items: ['Clean kitchen', 'Quiet mornings', 'Pets', 'Guests over', 'AC temperature'] },
];

// Round 2 — one honest open prompt.
const PROMPTS = [
  'What is something you changed your mind about in the last year?',
  'What small thing made you unreasonably happy recently?',
  'What is a skill you are quietly proud of?',
  'What did you learn in your first year of working that college never taught you?',
  'Describe your ideal Sunday in one line.',
  'What is a place in your city you would take a visiting friend to, and why?',
];

// Demo-only answers for the background members who play along with evaluators (same order as PROMPTS).
const PROMPT_REPLIES = [
  ['That a slow morning is not a wasted morning.', 'That I actually like running, as long as nobody times me.'],
  ['A stranger in the metro complimented my terrible handwriting.', 'Finding the exact filter coffee my grandmother used to make.'],
  ['I can parallel park in one go. Ask me for a demo.', 'I make a genuinely good rasam without a recipe.'],
  ['That asking "can you show me once?" saves everyone a week.', 'That nobody reads the long email, so lead with the ask.'],
  ['Long breakfast, a bookshop, and a nap I don\'t apologise for.', 'Cycling before the city wakes up, then idli and a long call home.'],
  ['The old lake at sunrise, because the city is quiet for exactly one hour.', 'A tiny darshini near my place: best vada, zero frills.'],
];

// Round 3 — "Read me": pick your side of five pairs, AND guess which side they picked.
// After both submit you see how well you read each other.
const PAIRS = [
  ['Chai', 'Coffee'], ['Mountains', 'Beaches'], ['Plan everything', 'Wing it'],
  ['Early bird', 'Night owl'], ['Street food', 'Fine dining'], ['Text', 'Call'],
  ['Books', 'Podcasts'], ['Road trip', 'Flight'], ['Cook together', 'Order in'],
  ['Cricket', 'Football'],
];

const ADJ = ['Curious', 'Quiet', 'Sunny', 'Witty', 'Gentle', 'Bold', 'Dreamy', 'Steady', 'Playful', 'Kind', 'Clever', 'Breezy'];
const NOUN = ['Mango', 'Kite', 'Comet', 'Otter', 'Banyan', 'Monsoon', 'Sparrow', 'Lantern', 'Pebble', 'Tamarind', 'Firefly', 'Chikoo'];

function contentFor(seed) {
  const pairs = [];
  for (let i = 0; i < 5; i++) pairs.push(PAIRS[(seed + i * 3) % PAIRS.length]);
  return { ranking: RANKINGS[seed % RANKINGS.length], prompt: PROMPTS[seed % PROMPTS.length], pairs };
}
function alias(n) { return `${ADJ[n % ADJ.length]} ${NOUN[Math.floor(n / ADJ.length) % NOUN.length]}`; }

// How similar two rankings are: 100 = identical order, 0 = exact reverse.
function rankAgreement(a, b) {
  const pos = (order) => { const p = []; order.forEach((item, i) => (p[item] = i)); return p; };
  const pa = pos(a), pb = pos(b);
  const d2 = pa.reduce((s, r, item) => s + (r - pb[item]) ** 2, 0);
  const n = a.length;
  const rho = 1 - (6 * d2) / (n * (n * n - 1)); // Spearman, -1..1
  return Math.round(((rho + 1) / 2) * 100);
}

const CITIES = ['Bengaluru', 'Pune', 'Hyderabad', 'Chennai', 'Gurugram', 'Noida', 'Mumbai'];

// A background member's round-2 answer for this intro's prompt (k picks between the two options).
const promptReply = (seed, k) => { const opts = PROMPT_REPLIES[seed % PROMPTS.length]; return opts[k % opts.length]; };

module.exports = { QUESTIONS, contentFor, alias, rankAgreement, promptReply, CITIES };
