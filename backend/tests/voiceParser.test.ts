import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSpokenNumbers, parseVoiceInput, ParsedWorkLog } from '../src/services/voiceParser';

function parseWorkLog(text: string): ParsedWorkLog['data'] {
  const result = parseVoiceInput(text);
  assert.equal(result.type, 'work_log', `expected work_log for: ${text}`);
  return (result as ParsedWorkLog).data;
}

test('treats the Hindi danda as a sentence boundary so the advance is not mistaken', () => {
  const data = parseWorkLog('मैंने आज 8 घंटे काम किया। मेरी मजदूरी 800 रुपये है। 300 रुपये एडवांस मिला।');
  assert.equal(data.hoursWorked, 8);
  assert.equal(data.dailyWage, 800);
  assert.equal(data.advanceAmount, 300);
  assert.equal(data.overtimeHours, undefined);
});

test('parses a real Whisper Hindi transcript with number words and misspellings', () => {
  // Verbatim whisper-1 output for a Hindi recording.
  const data = parseWorkLog('मैंने आज आथ घंटे काम किया. मेरी मजदोरी आथ सो रूपए है. मुझे तीन सो रूपए एडवांस मिला.');
  assert.equal(data.hoursWorked, 8);
  assert.equal(data.dailyWage, 800);
  assert.equal(data.advanceAmount, 300);
  assert.equal(data.overtimeHours, undefined);
});

test('parses correctly spelled Hindi number words including fractions', () => {
  const data = parseWorkLog('आज साढ़े आठ घंटे काम किया, मज़दूरी साढ़े सात सौ रुपये, डेढ़ सौ रुपये एडवांस मिला');
  assert.equal(data.hoursWorked, 8.5);
  assert.equal(data.dailyWage, 750);
  assert.equal(data.advanceAmount, 150);
});

test('parses English number words', () => {
  const data = parseWorkLog('I worked today for eight and a half hours. My daily wage is eight hundred and fifty rupees. I received three hundred rupees as an advance.');
  assert.equal(data.hoursWorked, 8.5);
  assert.equal(data.dailyWage, 850);
  assert.equal(data.advanceAmount, 300);
});

test('parses a real Whisper English transcript with an Rs. prefix', () => {
  const data = parseWorkLog('I worked today for 8 hours. My daily wage is Rs. 800. I received Rs. 300 as an advance.');
  assert.equal(data.hoursWorked, 8);
  assert.equal(data.dailyWage, 800);
  assert.equal(data.advanceAmount, 300);
  assert.equal(data.overtimeHours, undefined);
});

test('does not take the overtime rate as the daily wage', () => {
  const data = parseWorkLog('Yesterday I worked 9 hours with 1 hour overtime at 100 rupees per hour, wage 700 rupees');
  assert.equal(data.hoursWorked, 9);
  assert.equal(data.dailyWage, 700);
  assert.equal(data.overtimeHours, 1);
  assert.equal(data.overtimeRate, 100);
});

test('does not take overtime hours as hours worked when overtime is mentioned first', () => {
  const data = parseWorkLog('2 hours overtime at 100 rupees per hour, I worked 8 hours, wage 800 rupees');
  assert.equal(data.hoursWorked, 8);
  assert.equal(data.dailyWage, 800);
  assert.equal(data.overtimeHours, 2);
  assert.equal(data.overtimeRate, 100);
});

test('does not guess overtime from an unrelated extra number', () => {
  const data = parseWorkLog('I worked 8 hours for 800 rupees at site 3');
  assert.equal(data.hoursWorked, 8);
  assert.equal(data.dailyWage, 800);
  assert.equal(data.overtimeHours, undefined);
  assert.equal(data.overtimeRate, undefined);
});

test('parses a spoken payment amount in words', () => {
  const result = parseVoiceInput('I received two thousand five hundred rupees payment');
  assert.equal(result.type, 'payment');
  if (result.type === 'payment') assert.equal(result.data.amount, 2500);
});

test('keeps the original transcript as raw text', () => {
  const text = 'मैंने आज आठ घंटे काम किया, मजदूरी आठ सौ रुपये';
  assert.equal(parseVoiceInput(text).raw, text);
});

test('only reads सो as hundred after a number', () => {
  assert.equal(normalizeSpokenNumbers('मैं सो रहा था'), 'मैं सो रहा था');
  assert.equal(normalizeSpokenNumbers('पांच सो रुपये'), '500 रुपये');
  assert.equal(normalizeSpokenNumbers('twenty-five rupees'), '25 rupees');
});

// ── Malayalam ──────────────────────────────────────────────────────────────

test('parses a Malayalam work entry with number words', () => {
  const data = parseWorkLog('ഇന്ന് എട്ട് മണിക്കൂർ ജോലി ചെയ്തു. ദിവസക്കൂലി എണ്ണൂറ് രൂപ. മുന്നൂറ് രൂപ അഡ്വാൻസ് കിട്ടി.');
  assert.equal(data.hoursWorked, 8);
  assert.equal(data.dailyWage, 800);
  assert.equal(data.advanceAmount, 300);
  assert.equal(data.overtimeHours, undefined);
});

test('parses a Malayalam work entry with digits and yesterday', () => {
  const result = parseVoiceInput('ഇന്നലെ 9 മണിക്കൂർ പണിയെടുത്തു, കൂലി 750 രൂപ');
  assert.equal(result.type, 'work_log');
  if (result.type !== 'work_log') return;
  assert.equal(result.data.hoursWorked, 9);
  assert.equal(result.data.dailyWage, 750);
  const today = new Date(Date.now() + 330 * 60 * 1000);
  today.setUTCDate(today.getUTCDate() - 1);
  assert.equal(result.data.workDate, today.toISOString().slice(0, 10));
});

test('reads joined Malayalam numbers, halves and u-ending spellings', () => {
  assert.equal(normalizeSpokenNumbers('അഞ്ഞൂറ്റിയമ്പത് രൂപ'), '550 രൂപ');
  assert.equal(normalizeSpokenNumbers('ഇരുപത്തിയഞ്ച്'), '25');
  assert.equal(normalizeSpokenNumbers('ആയിരത്തി അഞ്ഞൂറ് രൂപ'), '1500 രൂപ');
  assert.equal(normalizeSpokenNumbers('രണ്ടായിരം രൂപ'), '2000 രൂപ');
  assert.equal(normalizeSpokenNumbers('എട്ടര മണിക്കൂർ'), '8.5 മണിക്കൂർ');
  assert.equal(normalizeSpokenNumbers('എട്ടു മണിക്കൂർ, നൂറു രൂപ'), '8 മണിക്കൂർ, 100 രൂപ');
});

test('handles legacy zero-width-joiner chillu spellings in Malayalam', () => {
  // Older keyboards write ർ as ര + ് + ZWJ
  const data = parseWorkLog('ഇന്ന് എട്ട് മണിക്കൂര്‍ ജോലി ചെയ്തു, കൂലി എണ്ണൂറ് രൂപ');
  assert.equal(data.hoursWorked, 8);
  assert.equal(data.dailyWage, 800);
});

test('parses a Malayalam payment', () => {
  const result = parseVoiceInput('എനിക്ക് രണ്ടായിരം രൂപ ശമ്പളം കിട്ടി');
  assert.equal(result.type, 'payment');
  if (result.type === 'payment') {
    assert.equal(result.data.amount, 2000);
    assert.equal(result.data.paymentType, 'full');
  }
});

test('parses Malayalam questions', () => {
  const cases: [string, string, string][] = [
    ['എനിക്ക് എത്ര രൂപ ബാക്കി കിട്ടാനുണ്ട്?', 'pending_amount', 'all'],
    ['ഈ മാസം ഞാൻ എത്ര ദിവസം ജോലി ചെയ്തു?', 'days_worked', 'this_month'],
    ['ഞാൻ എത്ര രൂപ സമ്പാദിച്ചു?', 'earned_amount', 'all'],
    ['എനിക്ക് ഇതുവരെ എത്ര രൂപ കിട്ടി?', 'payments_received', 'all'],
    ['എന്റെ കണക്ക് കാണിക്കൂ', 'recent_records', 'all'],
  ];
  for (const [text, queryType, timeframe] of cases) {
    const result = parseVoiceInput(text);
    assert.equal(result.type, 'query', text);
    if (result.type === 'query') {
      assert.equal(result.queryType, queryType, text);
      assert.equal(result.timeframe, timeframe, text);
    }
  }
});

// ── Money received on the day (not an advance) ─────────────────────────────

test('records money received the same day as a payment, separate from an advance', () => {
  const en = parseWorkLog('I worked 8 hours today, wage 800 rupees, I got 500 rupees');
  assert.equal(en.dailyWage, 800);
  assert.equal(en.paidAmount, 500);
  assert.equal(en.advanceAmount, undefined);

  const hi = parseWorkLog('आज 8 घंटे काम किया, मजदूरी 800 रुपये, आज 800 रुपये मिले');
  assert.equal(hi.dailyWage, 800);
  assert.equal(hi.paidAmount, 800);

  const ml = parseWorkLog('ഇന്ന് എട്ട് മണിക്കൂർ ജോലി ചെയ്തു, കൂലി എണ്ണൂറ് രൂപ, അഞ്ഞൂറ് രൂപ കിട്ടി');
  assert.equal(ml.dailyWage, 800);
  assert.equal(ml.paidAmount, 500);
});

test('keeps an amount described as an advance out of paidAmount', () => {
  const data = parseWorkLog('I worked today for 8 hours. My daily wage is 800 rupees. I received 300 rupees as an advance.');
  assert.equal(data.advanceAmount, 300);
  assert.equal(data.paidAmount, undefined);
});

test('does not read "got work for 8 hours" as money received', () => {
  const data = parseWorkLog('I got work for 8 hours, wage 800 rupees');
  assert.equal(data.hoursWorked, 8);
  assert.equal(data.paidAmount, undefined);
});

test('a work entry without any money received has no paidAmount', () => {
  const data = parseWorkLog('ഇന്ന് എട്ട് മണിക്കൂർ ജോലി ചെയ്തു, കൂലി എണ്ണൂറ് രൂപ');
  assert.equal(data.paidAmount, undefined);
  assert.equal(data.advanceAmount, undefined);
});

// ── Dates ──────────────────────────────────────────────────────────────────

function daysAgo(n: number): string {
  const d = new Date(Date.now() + 330 * 60 * 1000);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

test('dates "day before yesterday" two days back in every language', () => {
  assert.equal(parseWorkLog('Day before yesterday I worked 8 hours, wage 800 rupees').workDate, daysAgo(2));
  assert.equal(parseWorkLog('परसों 8 घंटे काम किया, मजदूरी 800 रुपये').workDate, daysAgo(2));
  assert.equal(parseWorkLog('മിനിഞ്ഞാന്ന് എട്ട് മണിക്കൂർ ജോലി ചെയ്തു, കൂലി എണ്ണൂറ് രൂപ').workDate, daysAgo(2));
  assert.equal(parseWorkLog('Yesterday I worked 8 hours, wage 800 rupees').workDate, daysAgo(1));
});

test('reads a Malayalam payment amount next to രൂപ', () => {
  const result = parseVoiceInput('മേസ്തിരി 2 ദിവസത്തേക്ക് ആയിരം രൂപ തന്നു');
  assert.equal(result.type, 'payment');
  if (result.type === 'payment') assert.equal(result.data.amount, 1000);
});

test('a per-day wage rate is not money received', () => {
  for (const text of [
    'I worked 8 hours today, I get 600 rupees per day',
    'I worked 8 hours, I am paid 600 rupees daily',
    'I worked 8 hours, they pay 600 rupees a day',
    'आज 8 घंटे काम किया, रोज़ 600 रुपये मिलते हैं',
    'ഇന്ന് 8 മണിക്കൂർ ജോലി ചെയ്തു, ദിവസേന 600 രൂപ കിട്ടും',
  ]) {
    const data = parseWorkLog(text);
    assert.equal(data.dailyWage, 600, text);
    assert.equal(data.paidAmount, undefined, text);
  }
});

test('money actually received that day is still recorded', () => {
  assert.equal(parseWorkLog('I got 600 rupees for 8 hours work today').paidAmount, 600);
  assert.equal(parseWorkLog('आज 8 घंटे काम किया, दिहाड़ी 600 रुपये मिली').paidAmount, 600);
  assert.equal(parseWorkLog('ഇന്ന് എട്ട് മണിക്കൂർ ജോലി ചെയ്തു, അറുനൂറ് രൂപ കൂലി കിട്ടി').paidAmount, 600);
});

// ── Settling the balance ───────────────────────────────────────────────────

test('"I got the balance amount" records a payment that settles the balance', () => {
  for (const text of [
    'I got the balance amount',
    'The contractor paid my full balance',
    'I received the pending money',
    'बाकी पैसे मिल गए',
    'ठेकेदार ने पूरा बकाया दे दिया',
    'ബാക്കി തുക കിട്ടി',
    'മേസ്തിരി ബാക്കി പണം തന്നു',
  ]) {
    const result = parseVoiceInput(text);
    assert.equal(result.type, 'payment', text);
    if (result.type === 'payment') {
      assert.equal(result.data.settlesBalance, true, text);
      assert.equal(result.data.paymentType, 'full', text);
    }
  }
});

test('asking about the balance is still a question', () => {
  for (const text of ['How much balance is pending?', 'Did I get my balance?', 'मेरा कितना पैसा बाकी है?', 'എനിക്ക് എത്ര രൂപ ബാക്കി കിട്ടാനുണ്ട്?']) {
    assert.equal(parseVoiceInput(text).type, 'query', text);
  }
});

test('a balance payment with an amount uses the spoken amount', () => {
  const result = parseVoiceInput('I got 500 rupees of my balance');
  assert.equal(result.type, 'payment');
  if (result.type === 'payment') {
    assert.equal(result.data.amount, 500);
    assert.equal(result.data.settlesBalance, undefined);
  }
});
