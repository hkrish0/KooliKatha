// ---------------------------------------------------------------------------
// Voice Parser – keyword / regex based, NO external AI dependency
// Supports English and Hindi (Hinglish) phrases commonly used by daily-wage
// workers to report work, payments and ask queries.
// ---------------------------------------------------------------------------

// ── Types ──────────────────────────────────────────────────────────────────

export interface ParsedWorkLog {
  type: 'work_log';
  data: {
    workDate: string;      // ISO date string
    hoursWorked: number;
    dailyWage: number;
    overtimeHours?: number;
    overtimeRate?: number;
    advanceAmount?: number;
    paidAmount?: number;   // wages received the same day (not an advance)
  };
  confidence: number;
  raw: string;
}

export interface ParsedPayment {
  type: 'payment';
  data: {
    amount: number;
    paymentType: 'full' | 'partial' | 'advance';
    paymentDate: string;   // ISO date string
    // "I got the balance amount": the amount is whatever is owed, filled in from
    // the worker's records before confirmation (never guessed by the parser).
    settlesBalance?: true;
  };
  confidence: number;
  raw: string;
}

export interface ParsedQuery {
  type: 'query';
  queryType: 'pending_amount' | 'earned_amount' | 'days_worked' | 'payments_received' | 'recent_records';
  timeframe?: 'today' | 'this_week' | 'this_month' | 'all';
  confidence: number;
  raw: string;
}

export interface ParsedUnknown {
  type: 'unknown';
  raw: string;
  confidence: 0;
}

export type ParseResult = ParsedWorkLog | ParsedPayment | ParsedQuery | ParsedUnknown;

// ── Helpers ────────────────────────────────────────────────────────────────

function today(): string {
  return new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

function yesterday(): string {
  const d = new Date(`${today()}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Extract the first date reference from text (today / yesterday / kal / aaj / parson). */
function extractDate(text: string): string {
  const lower = text.toLowerCase();
  // Day before yesterday first: "day before yesterday" also contains "yesterday".
  if (/day before yesterday|\bparson\b|\bparso\b|परसों|മിനിഞ്ഞാന്ന്/.test(lower)) {
    const d = new Date(`${today()}T00:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() - 2);
    return d.toISOString().slice(0, 10);
  }
  if (/\byesterday\b/.test(lower) || /\bkal\b/.test(lower) || /कल/.test(lower) || /ഇന്നലെ/.test(lower)) return yesterday();
  // Default: today / aaj / no explicit date
  return today();
}

/** Pull all numbers from a string, in order. */
function extractNumbers(text: string): number[] {
  const matches = normalizeDigits(text).match(/\d+(?:\.\d+)?/g);
  return matches ? matches.map(Number) : [];
}

function normalizeDigits(text: string): string {
  return text.replace(/[०-९]/g, (digit) => String('०१२३४५६७८९'.indexOf(digit)));
}

/** Normalise whitespace and lowercase. */
function norm(text: string): string {
  return normalizeDigits(text).toLowerCase().replace(/\s+/g, ' ').trim();
}

// ── Transcript preparation ─────────────────────────────────────────────────
// Speech-to-text output writes amounts as words ("आठ सौ", "eight hundred") and
// misspells Hindi words ("आथ सो रूपए"). Convert these to digits and canonical
// spellings before the keyword/regex parsers run.

// Keys have the nukta (़) removed because transcripts use it inconsistently.
const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'छः': 6, 'छे': 6,
  'सात': 7, 'आठ': 8, 'आथ': 8, 'नौ': 9, 'नो': 9, 'दस': 10, 'ग्यारह': 11, 'बारह': 12,
  'तेरह': 13, 'चौदह': 14, 'पंद्रह': 15, 'पन्द्रह': 15, 'सोलह': 16, 'सत्रह': 17, 'अठारह': 18,
  'उन्नीस': 19, 'बीस': 20, 'पच्चीस': 25, 'तीस': 30, 'पैंतीस': 35, 'चालीस': 40,
  'पैंतालीस': 45, 'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'पचहत्तर': 75, 'अस्सी': 80, 'नब्बे': 90,
  'डेढ': 1.5, 'ढाई': 2.5,
  'ഒന്ന്': 1, 'രണ്ട്': 2, 'മൂന്ന്': 3, 'നാല്': 4, 'അഞ്ച്': 5, 'ആറ്': 6, 'ഏഴ്': 7, 'എട്ട്': 8,
  'ഒമ്പത്': 9, 'ഒൻപത്': 9, 'പത്ത്': 10, 'പതിനൊന്ന്': 11, 'പന്ത്രണ്ട്': 12, 'പതിമൂന്ന്': 13,
  'പതിനാല്': 14, 'പതിനഞ്ച്': 15, 'പതിനാറ്': 16, 'പതിനേഴ്': 17, 'പതിനെട്ട്': 18,
  'പത്തൊമ്പത്': 19, 'പത്തൊൻപത്': 19,
};

// Malayalam tens, hundreds and thousands are single words with a standalone form
// (ഇരുപത്, അഞ്ഞൂറ്, ആയിരം) and a joining form used before a smaller number
// (ഇരുപത്തി അഞ്ച് = 25, അഞ്ഞൂറ്റി അമ്പത് = 550, ആയിരത്തി അഞ്ഞൂറ് = 1500).
for (const [stem, value] of [
  ['ഇരുപ', 20], ['മുപ്പ', 30], ['നാൽപ', 40], ['നാല്പ', 40], ['അമ്പ', 50], ['അൻപ', 50],
  ['അറുപ', 60], ['എഴുപ', 70], ['എൺപ', 80],
] as const) {
  NUMBER_WORDS[`${stem}ത്`] = value;
  NUMBER_WORDS[`${stem}ത്തി`] = value;
}
for (const [stem, value] of [
  ['തൊണ്ണൂറ', 90], ['നൂറ', 100], ['ഇരുനൂറ', 200], ['മുന്നൂറ', 300], ['നാനൂറ', 400], ['അഞ്ഞൂറ', 500],
  ['അറുനൂറ', 600], ['എഴുനൂറ', 700], ['എഴുന്നൂറ', 700], ['എണ്ണൂറ', 800],
] as const) {
  NUMBER_WORDS[`${stem}്`] = value;
  NUMBER_WORDS[`${stem}്റി`] = value;
}
for (const [stem, value] of [
  ['തൊള്ളായിര', 900], ['ആയിര', 1000], ['രണ്ടായിര', 2000], ['മൂവായിര', 3000], ['നാലായിര', 4000],
  ['അയ്യായിര', 5000], ['ആറായിര', 6000], ['ഏഴായിര', 7000], ['എണ്ണായിര', 8000],
  ['ഒമ്പതിനായിര', 9000], ['പതിനായിര', 10000],
] as const) {
  NUMBER_WORDS[`${stem}ം`] = value;
  NUMBER_WORDS[`${stem}ത്തി`] = value;
}

// Joining forms are often written glued to the next number with a "യ" glide:
// ഇരുപത്തിയഞ്ച് → ഇരുപത്തി അഞ്ച്, അഞ്ഞൂറ്റിയമ്പത് → അഞ്ഞൂറ്റി അമ്പത്.
const ML_JOINING_FORMS = Object.keys(NUMBER_WORDS)
  .filter((word) => /(?:ത്തി|റ്റി)$/.test(word))
  .sort((a, b) => b.length - a.length);
const ML_JOINED_NUMBER = new RegExp(`(${ML_JOINING_FORMS.join('|')})(യ[ാിുെേൊോ]?)?(?=[\\u0D00-\\u0D7F])`, 'g');
const ML_GLIDE_VOWELS: Record<string, string> = {
  '': 'അ', 'ാ': 'ആ', 'ി': 'ഇ', 'ു': 'ഉ', 'െ': 'എ', 'േ': 'ഏ', 'ൊ': 'ഒ', 'ോ': 'ഓ',
};

/** Look up a number word, accepting Malayalam "-ു" endings (എട്ടു) and "-അര" halves (എട്ടര = 8.5). */
function numberWordValue(word: string): number | undefined {
  if (word in NUMBER_WORDS) return NUMBER_WORDS[word];
  if (word.endsWith('ു')) return NUMBER_WORDS[`${word.slice(0, -1)}്`];
  if (word.endsWith('ര')) {
    const whole = NUMBER_WORDS[`${word.slice(0, -1)}്`];
    return whole == null ? undefined : whole + 0.5;
  }
  return undefined;
}

const MULTIPLIERS: Record<string, number> = {
  hundred: 100, thousand: 1000, lakh: 100000, lakhs: 100000,
  'सौ': 100, 'सो': 100, 'हजार': 1000, 'लाख': 100000, 'ലക്ഷം': 100000,
};

// "सो" is a common mis-transcription of सौ but also means "sleep"; only accept it after a number.
const MULTIPLIERS_NEEDING_NUMBER = new Set(['सो']);

// साढ़े सात = 7.5, सवा सात = 7.25, पौने सात = 6.75
const FRACTION_PREFIXES: Record<string, number> = { 'साढे': 0.5, 'सवा': 0.25, 'पौने': -0.25 };

const SPELLING_FIXES: [RegExp, string][] = [
  [/र[ुू]प(?:ये|ए|या|यों|ैया)/g, 'रुपये'],
  [/मज[दड][ुूो]री/g, 'मजदूरी'],
  [/घ(?:ं|ण्)ट(?:े|ा|ों)/g, 'घंटे'],
  [/[एऐ]डवा(?:ं|न्)स/g, 'एडवांस'],
  // Legacy Malayalam chillu letters written as consonant + virama + ZWJ
  [/ര്‍/g, 'ർ'], [/ന്‍/g, 'ൻ'], [/ല്‍/g, 'ൽ'], [/ള്‍/g, 'ൾ'], [/ണ്‍/g, 'ൺ'],
  [/[‌‍]/g, ''],
  [/അഡ്വാന്സ/g, 'അഡ്വാൻസ'],
  [/ഓവർ\s+ടൈം/g, 'ഓവർടൈം'],
];

function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** Replace spoken number words (English, Hindi and Malayalam) with digits. */
export function normalizeSpokenNumbers(text: string): string {
  const tokens = text
    .replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(\w+)/gi, '$1 $2')
    .replace(ML_JOINED_NUMBER, (_match, form: string, glide?: string) =>
      `${form} ${glide ? ML_GLIDE_VOWELS[glide.slice(1)] : ''}`)
    .split(/\s+/)
    .filter(Boolean);
  const out: string[] = [];
  let group: { lead: string; total: number; current: number } | null = null;
  let fraction = 0;

  const coreOf = (token: string | undefined) =>
    (token ?? '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, '').toLowerCase();
  const isNumberWord = (word: string) => numberWordValue(word) != null || word in FRACTION_PREFIXES;
  const flush = (trail = '') => {
    if (group) out.push(group.lead + formatNumber(group.total + group.current) + trail);
    group = null;
    fraction = 0;
  };

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const lead = token.match(/^[^\p{L}\p{N}]*/u)![0];
    const trail = token.slice(lead.length).match(/[^\p{L}\p{N}\p{M}]*$/u)![0];
    const word = coreOf(token);

    if (word in FRACTION_PREFIXES && isNumberWord(coreOf(tokens[i + 1])) && !trail) {
      group ??= { lead, total: 0, current: 0 };
      fraction = FRACTION_PREFIXES[word];
      continue;
    }

    const value = numberWordValue(word);
    if (value != null || (!group && /^\d+(?:\.\d+)?$/.test(word))) {
      if (!group) group = { lead, total: 0, current: 0 };
      group.current += (value ?? Number(word)) + fraction;
      fraction = 0;
    } else if (word in MULTIPLIERS && (group || !MULTIPLIERS_NEEDING_NUMBER.has(word))) {
      if (!group) group = { lead, total: 0, current: 0 };
      group.current = (group.current || 1) * MULTIPLIERS[word];
      if (MULTIPLIERS[word] >= 1000) {
        group.total += group.current;
        group.current = 0;
      }
    } else if (group && word === 'and' && !trail) {
      // "eight and a half" / "eight hundred and fifty"
      const next = coreOf(tokens[i + 1]);
      if ((next === 'a' && coreOf(tokens[i + 2]) === 'half') || next === 'half') {
        group.current += 0.5;
        i += next === 'a' ? 2 : 1;
        if (/[^\p{L}\p{N}\p{M}]$/u.test(tokens[i])) flush(tokens[i].match(/[^\p{L}\p{N}\p{M}]*$/u)![0]);
        continue;
      }
      if (isNumberWord(next)) continue;
      flush();
      out.push(token);
      continue;
    } else {
      flush();
      out.push(token);
      continue;
    }

    if (trail) flush(trail);
  }
  flush();
  return out.join(' ');
}

/** Canonicalise a transcript so the keyword/regex parsers see digits and standard spellings. */
function prepareTranscript(text: string): string {
  let prepared = normalizeDigits(text.normalize('NFC')).replace(/\u093C/g, '').replace(/[।॥]/g, '.');
  for (const [pattern, replacement] of SPELLING_FIXES) prepared = prepared.replace(pattern, replacement);
  prepared = normalizeSpokenNumbers(prepared);
  // "Rs. 800", "₹800", "rupees 800" → "800 rupees"
  return prepared
    .replace(/(?:₹|\brs\.?|\binr\b)\s*(\d+(?:\.\d+)?)/gi, '$1 rupees')
    .replace(/(?<!\d\s*)\brupees\s+(\d+(?:\.\d+)?)/gi, '$1 rupees');
}

// ── Keyword Banks ──────────────────────────────────────────────────────────

const WORK_KEYWORDS = [
  'worked', 'work', 'kaam', 'kaam kiya', 'kaam kia',
  'ghante', 'hours', 'hour', 'hrs',
  'wage', 'daily', 'rupees', 'rupay', 'rupaye', 'rs',
  'overtime', 'काम', 'किया', 'घंटे', 'मजदूरी', 'रुपये', 'रुपए', 'दैनिक', 'ओवरटाइम',
  'ജോലി', 'പണി', 'ചെയ്തു', 'മണിക്കൂ', 'കൂലി', 'രൂപ', 'ഓവർടൈം',
];

const PAYMENT_KEYWORDS = [
  'received', 'payment', 'paid', 'got', 'advance', 'partial',
  'mila', 'mile', 'liya', 'liye', 'paisa mila',
  'bhugtan', 'paise', 'salary', 'मिला', 'मिले', 'प्राप्त', 'भुगतान', 'अग्रिम', 'एडवांस', 'दिए', 'दिया',
  'കിട്ടി', 'തന്നു', 'ശമ്പളം', 'അഡ്വാൻസ', 'മുൻകൂർ',
];

const QUERY_KEYWORDS_PENDING = [
  'pending', 'baaki', 'baki', 'balance', 'due', 'outstanding',
  'kitna paisa baki', 'kitne paise baki', 'how much pending', 'बकाया', 'बाकी', 'कितना पैसा बाकी', 'कितने पैसे बाकी',
  'ബാക്കി', 'കിട്ടാനുണ്ട്', 'കുടിശ്ശിക',
];

const QUERY_KEYWORDS_DAYS = [
  'how many days', 'kitne din', 'days worked', 'din kaam', 'कितने दिन', 'काम के दिन', 'എത്ര ദിവസം',
];

const QUERY_KEYWORDS_EARNED = [
  'how much have i earned', 'how much earned', 'total earned', 'earnings',
  'kamai', 'kamaya', 'kamaye', 'kitni kamai', 'कितनी कमाई', 'कितना कमाया', 'कुल कमाई',
  'സമ്പാദിച്ചു', 'സമ്പാദ്യം', 'വരുമാനം',
];

const QUERY_KEYWORDS_PAYMENTS = [
  'payments received', 'payment history', 'bhugtan', 'how much received', 'how much have i received', 'how much money have i received', 'total received', 'paise mile', 'कितना मिला', 'कितने पैसे मिले', 'कुल प्राप्त',
  'എത്ര കിട്ടി', 'എത്ര രൂപ കിട്ടി',
];

const QUERY_KEYWORDS_RECORDS = [
  'show', 'dikhao', 'recent', 'hisaab', 'hisab', 'record', 'records', 'list',
  'കാണിക്ക', 'കണക്ക്', 'രേഖ',
];

const TIMEFRAME_THIS_MONTH = ['this month', 'is mahine', 'is mahinay', 'month', 'इस महीने', 'इस माह', 'ഈ മാസം'];
const TIMEFRAME_THIS_WEEK = ['this week', 'is hafte', 'is haftay', 'week', 'ഈ ആഴ്ച'];
const TIMEFRAME_TODAY_KW = ['today', 'aaj', 'ഇന്ന്'];

const RUPEE = String.raw`(?:rupees?|rupaye|rupay|rs\.?|रुपये|രൂപ)`;
const WAGE_WORDS = String.raw`wage|mazdoori|mazduri|majduri|dihadi|मजदूरी|दिहाडी|रोज|കൂലി`;
const HOURS = String.raw`(?:hours?|hrs?|ghante?|घंटे|മണിക്കൂ[\u0D00-\u0D7F]*)`;
const OVERTIME = String.raw`(?:overtime|ओवरटाइम|ഓവർടൈം)`;
const ADVANCE = String.raw`(?:advance|agraim|peshgi|एडवांस|अग्रिम|അഡ്വാൻസ|മുൻകൂർ)`;
// A number that is not part of a longer number and not followed by an hours word.
const NOT_HOURS = String.raw`(?!\d|\.\d|\s*${HOURS})`;
const PER_DAY = /per\s*(?:day|din)|a\s*day|daily|every\s*day|each\s*day|रोज|प्रति\s*दिन|ദിവസേന|ദിവസവും|ദിവസം/;
// Past tense only: "I get 600" describes the agreed rate, "I got 600" money received.
const RECEIVED = String.raw`(?:received|got|paid|gave|given|mila|mile|mili|मिला|मिले|मिली|दिए|दिया|കിട്ടി|തന്നു)`;

// ── Score helpers ──────────────────────────────────────────────────────────

function keywordScore(text: string, keywords: string[]): number {
  const lower = norm(text);
  let hits = 0;
  for (const kw of keywords) {
    if (lower.includes(kw)) hits++;
  }
  return hits;
}

function detectTimeframe(text: string): 'today' | 'this_week' | 'this_month' | 'all' {
  const lower = norm(text);
  if (TIMEFRAME_TODAY_KW.some((k) => lower.includes(k))) return 'today';
  if (TIMEFRAME_THIS_WEEK.some((k) => lower.includes(k))) return 'this_week';
  if (TIMEFRAME_THIS_MONTH.some((k) => lower.includes(k))) return 'this_month';
  return 'all';
}

// ── Parsers ────────────────────────────────────────────────────────────────

function tryParseWorkLog(text: string): ParsedWorkLog | null {
  const lower = norm(text);
  const score = keywordScore(text, WORK_KEYWORDS);
  if (score < 2) return null;

  const numbers = extractNumbers(text);
  if (numbers.length < 2) return null; // need at least hours + wage

  // Heuristics to assign numbers:
  // Pattern: "<hours> hours/ghante ... <wage> rupees/rupay"
  // We look for numbers near hour/wage keywords.

  let hoursWorked: number | undefined;
  let dailyWage: number | undefined;
  let overtimeHours: number | undefined;
  let overtimeRate: number | undefined;

  // Hours worked: the first "<n> hours" that is not overtime ("2 hours overtime", "overtime of 2 hours")
  const hourMatch = [...lower.matchAll(new RegExp(String.raw`(\d+(?:\.\d+)?)\s*${HOURS}(\s*(?:of\s+)?${OVERTIME})?`, 'g'))]
    .find((m) => !m[2] && !new RegExp(String.raw`${OVERTIME}\s*(?:of\s*)?$`).test(lower.slice(0, m.index)));
  if (hourMatch) {
    hoursWorked = Number(hourMatch[1]);
  }

  // Overtime
  const otMatch = lower.match(new RegExp(String.raw`(\d+(?:\.\d+)?)\s*${HOURS}\s*${OVERTIME}`));
  const otMatch2 = lower.match(new RegExp(String.raw`${OVERTIME}\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*${HOURS}?`));
  if (otMatch) {
    overtimeHours = Number(otMatch[1]);
  } else if (otMatch2) {
    overtimeHours = Number(otMatch2[1]);
  }

  const otRateMatch = lower.match(
    /(?:overtime|ओवरटाइम)\s*(?:rate|at|@|दर)?\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*(?:rupees?|rupay|rs\.?|रुपये?)?(?:\s*per\s*hour)?/
  ) || lower.match(
    /(\d+(?:\.\d+)?)\s*(?:rupees?|rupay|rs\.?)?\s*per\s*hour/
  );
  if (otRateMatch && overtimeHours != null) {
    // Don't double-assign the same number
    const candidate = Number(otRateMatch[1]);
    if (candidate !== overtimeHours) {
      overtimeRate = candidate;
    }
  }

  // Advance stays within its own sentence/clause and never skips over another number.
  const advanceMatch = lower.match(new RegExp(String.raw`${ADVANCE}[^\d.]{0,24}(\d+(?:\.\d+)?)`))
    ?? lower.match(new RegExp(String.raw`(\d+(?:\.\d+)?)[^,.\d]{0,24}${ADVANCE}`));
  const advanceAmount = advanceMatch ? Number(advanceMatch[1]) : undefined;

  // Daily wage: "<n> rupees daily/wage/मजदूरी", then "wage/मजदूरी <n>", then the first rupee
  // amount that is not an hourly overtime rate or the advance.
  const wageMatch = lower.match(new RegExp(String.raw`(\d+(?:\.\d+)?)${NOT_HOURS}\s*${RUPEE}?\s*(?:per\s*day|a\s*day|daily|per\s*din|${WAGE_WORDS})`))
    ?? lower.match(new RegExp(String.raw`(?:daily|${WAGE_WORDS})\s*(?:is|hai|of|=|:|है|ആണ്)?\s*(\d+(?:\.\d+)?)${NOT_HOURS}`))
    ?? [...lower.matchAll(new RegExp(String.raw`(\d+(?:\.\d+)?)\s*${RUPEE}(?!\s*(?:per|an?|प्रति)\s*(?:hour|hr|ghanta|घंटे))`, 'g'))]
      .find((m) => Number(m[1]) !== advanceAmount && Number(m[1]) !== overtimeRate);
  if (wageMatch) {
    dailyWage = Number(wageMatch[1]);
  }

  // Fallback: if we couldn't assign from patterns, use positional numbers.
  // Overtime is never guessed from position; it must be stated explicitly.
  if (hoursWorked == null && numbers.length >= 1) hoursWorked = numbers[0];
  if (dailyWage == null) {
    dailyWage = numbers.find((n, i) => i > 0 && ![hoursWorked, overtimeHours, overtimeRate, advanceAmount].includes(n));
  }

  if (hoursWorked == null || dailyWage == null) return null;

  // Money received the same day: "got 500 rupees", "800 रुपये मिले", "500 രൂപ കിട്ടി".
  // An amount described as an advance is recorded as the advance instead.
  const paidMatch = [
    ...lower.matchAll(new RegExp(String.raw`${RECEIVED}[^\d.]{0,20}?(\d+(?:\.\d+)?)${NOT_HOURS}`, 'g')),
    ...lower.matchAll(new RegExp(String.raw`(\d+(?:\.\d+)?)${NOT_HOURS}[^,.\d]{0,20}?${RECEIVED}`, 'g')),
  ].find((m) => {
    if (Number(m[1]) === advanceAmount) return false;
    // "paid 600 rupees daily", "रोज़ 600 रुपये मिलते" state the rate, not a receipt.
    const clauseStart = Math.max(lower.lastIndexOf(',', m.index), lower.lastIndexOf('.', m.index)) + 1;
    const clauseEnd = lower.slice(m.index + m[0].length).search(/[,.]/);
    const clause = lower.slice(clauseStart, clauseEnd < 0 ? undefined : m.index + m[0].length + clauseEnd);
    return !PER_DAY.test(clause);
  });
  const paidAmount = paidMatch ? Number(paidMatch[1]) : undefined;

  const confidence = Math.min(1, 0.5 + score * 0.1 + (hourMatch ? 0.15 : 0) + (wageMatch ? 0.15 : 0));

  return {
    type: 'work_log',
    data: {
      workDate: extractDate(text),
      hoursWorked,
      dailyWage,
      ...(overtimeHours != null && { overtimeHours }),
      ...(overtimeRate != null && { overtimeRate }),
      ...(advanceAmount != null && { advanceAmount }),
      ...(paidAmount != null && { paidAmount }),
    },
    confidence: Math.round(confidence * 100) / 100,
    raw: text,
  };
}

function tryParsePayment(text: string): ParsedPayment | null {
  const lower = norm(text);
  const score = keywordScore(text, PAYMENT_KEYWORDS);
  if (score < 1) return null;

  const numbers = extractNumbers(text);
  if (numbers.length < 1) return null;

  // Determine payment type
  let paymentType: 'full' | 'partial' | 'advance' = 'full';
  if (new RegExp(ADVANCE).test(lower)) {
    paymentType = 'advance';
  } else if (/partial|aadha|kuch|आंशिक/.test(lower)) {
    paymentType = 'partial';
  }

  // Pick the most likely amount – usually the largest number, or the one near rupee keywords
  const amountMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:rupees?|rupay|rupaye|rs\.?|paisa|paise|रुपये?|रुपए|രൂപ)/);
  let amount: number;
  if (amountMatch) {
    amount = Number(amountMatch[1]);
  } else {
    // Pick the largest number as the amount
    amount = Math.max(...numbers);
  }

  const confidence = Math.min(1, 0.5 + score * 0.15 + (amountMatch ? 0.15 : 0));

  return {
    type: 'payment',
    data: {
      amount,
      paymentType,
      paymentDate: extractDate(text),
    },
    confidence: Math.round(confidence * 100) / 100,
    raw: text,
  };
}

function tryParseQuery(text: string): ParsedQuery | null {
  const lower = norm(text);
  // "I got 500 rupees of my balance" reports money received; it is not a question.
  if (!QUESTION.test(lower) && SETTLED.test(lower) && extractNumbers(text).length > 0) return null;

  // Check each query type
  const pendingScore = keywordScore(text, QUERY_KEYWORDS_PENDING);
  const daysScore = keywordScore(text, QUERY_KEYWORDS_DAYS);
  const earnedScore = keywordScore(text, QUERY_KEYWORDS_EARNED);
  const paymentsScore = keywordScore(text, QUERY_KEYWORDS_PAYMENTS);
  const recordsScore = keywordScore(text, QUERY_KEYWORDS_RECORDS);

  const maxScore = Math.max(pendingScore, daysScore, earnedScore, paymentsScore, recordsScore);
  if (maxScore < 1) return null;

  let queryType: ParsedQuery['queryType'];
  if (earnedScore === maxScore) queryType = 'earned_amount';
  else if (daysScore === maxScore) queryType = 'days_worked';
  else if (pendingScore === maxScore) queryType = 'pending_amount';
  else if (paymentsScore === maxScore) queryType = 'payments_received';
  else queryType = 'recent_records';

  const timeframe = detectTimeframe(text);
  const confidence = Math.min(1, 0.5 + maxScore * 0.2);

  return {
    type: 'query',
    queryType,
    timeframe,
    confidence: Math.round(confidence * 100) / 100,
    raw: text,
  };
}

const QUESTION = /\?|\b(?:how|what|did|do|does|is|kitna|kitne|kya)\b|कितन|क्या|എത്ര|എന്ത്|ഉണ്ടോ/;
const BALANCE_WORDS = /\b(?:balance|pending|remaining|dues?|rest of)\b|baaki|baki|बाकी|बकाया|हिसाब|ബാക്കി|കുടിശ്ശിക|കണക്ക്/;
const SETTLED = new RegExp(String.raw`${RECEIVED}|मिल ग|दे दिया|दे दिए|settled|cleared|തീർത്തു`);

/** "I got the balance amount" / "बाकी पैसे मिल गए" / "ബാക്കി തുക കിട്ടി" with no amount spoken. */
function tryParseSettlement(text: string): ParsedPayment | null {
  const lower = norm(text);
  if (extractNumbers(text).length > 0 || QUESTION.test(lower)) return null;
  if (!BALANCE_WORDS.test(lower) || !SETTLED.test(lower)) return null;
  return {
    type: 'payment',
    data: { amount: 0, paymentType: 'full', paymentDate: extractDate(text), settlesBalance: true },
    confidence: 0.9,
    raw: text,
  };
}

// ── Main Entry ─────────────────────────────────────────────────────────────

export function parseVoiceInput(text: string): ParseResult {
  if (!text || !text.trim()) {
    return { type: 'unknown', raw: text || '', confidence: 0 };
  }

  const prepared = prepareTranscript(text);

  const settlement = tryParseSettlement(prepared);
  if (settlement) return { ...settlement, raw: text };

  // Try each parser; pick the one with highest confidence.
  const candidates: (ParsedWorkLog | ParsedPayment | ParsedQuery)[] = [];

  const workLog = tryParseWorkLog(prepared);
  if (workLog) candidates.push(workLog);

  const payment = tryParsePayment(prepared);
  if (payment) candidates.push(payment);

  const query = tryParseQuery(prepared);
  if (query) candidates.push(query);

  if (candidates.length === 0) {
    return { type: 'unknown', raw: text, confidence: 0 };
  }

  // Sort descending by confidence, return best match (raw keeps the original transcript)
  candidates.sort((a, b) => b.confidence - a.confidence);
  return { ...candidates[0], raw: text };
}
