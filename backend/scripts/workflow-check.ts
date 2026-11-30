// End-to-end check of the main KooliKatha user story against a running server.
//
// The story (same numbers in every language):
//   Day 1  worked 8 hours, agreed wage ₹800                 → owed ₹800
//   Day 2  worked 8 hours, wage ₹800, took ₹300 advance      → owed ₹1,300
//   Day 3  worked 8 hours, wage ₹800, received ₹500 that day → owed ₹1,600
//   Later  contractor pays ₹1,000                            → owed ₹600
//   Asks   "How much is pending?" ₹600 · "How many days?" 3 · "How much received?" ₹1,800
//   Payday "I got the balance amount" → the ₹600 owed is paid      → owed ₹0
//
// Each spoken sentence goes through the same steps as the app after transcription:
// parse → (worker confirms) save → dashboard, or parse → query → spoken answer.
//
// Usage: npm run workflow:check [-- en hi ml]    (API_URL defaults to http://localhost:3001/api)

const API = process.env.API_URL ?? 'http://localhost:3001/api';

type Lang = 'en' | 'hi' | 'ml';
type Totals = { earned: number; received: number; owed: number };
type Step =
  | { kind: 'work'; say: string; expect: Record<string, number>; totals: Totals }
  | { kind: 'payment'; say: string; amount: number; totals: Totals }
  | { kind: 'query'; say: string; queryType: string; answerIncludes: string }
  | { kind: 'settle'; say: string; totals: Totals };

const STEPS = (s: Record<string, string>): Step[] => [
  { kind: 'work', say: s.day1, expect: { hoursWorked: 8, dailyWage: 800 }, totals: { earned: 800, received: 0, owed: 800 } },
  { kind: 'work', say: s.day2, expect: { hoursWorked: 8, dailyWage: 800, advanceAmount: 300 }, totals: { earned: 1600, received: 300, owed: 1300 } },
  { kind: 'work', say: s.day3, expect: { hoursWorked: 8, dailyWage: 800, paidAmount: 500 }, totals: { earned: 2400, received: 800, owed: 1600 } },
  { kind: 'payment', say: s.payment, amount: 1000, totals: { earned: 2400, received: 1800, owed: 600 } },
  { kind: 'query', say: s.pending, queryType: 'pending_amount', answerIncludes: '600' },
  { kind: 'query', say: s.days, queryType: 'days_worked', answerIncludes: '3' },
  { kind: 'query', say: s.received, queryType: 'payments_received', answerIncludes: '1800' },
  { kind: 'settle', say: s.settle, totals: { earned: 2400, received: 2400, owed: 0 } },
];

const STORIES: Record<Lang, { worker: string; steps: Step[] }> = {
  en: {
    worker: 'Ravi',
    steps: STEPS({
      day1: 'Day before yesterday I worked 8 hours, my daily wage is 800 rupees.',
      day2: 'Yesterday I worked 8 hours for 800 rupees and took 300 rupees as an advance.',
      day3: 'Today I worked eight hours, wage eight hundred rupees, and I got five hundred rupees.',
      payment: 'The contractor paid me one thousand rupees.',
      pending: 'How much money is pending?',
      days: 'How many days have I worked?',
      received: 'How much money have I received?',
      settle: 'I got the balance amount.',
    }),
  },
  hi: {
    worker: 'रमेश',
    steps: STEPS({
      day1: 'परसों 8 घंटे काम किया, मजदूरी 800 रुपये।',
      day2: 'कल आठ घंटे काम किया, मजदूरी आठ सौ रुपये, तीन सौ रुपये एडवांस लिया।',
      day3: 'आज आठ घंटे काम किया, मजदूरी आठ सौ रुपये, आज पाँच सौ रुपये मिले।',
      payment: 'ठेकेदार ने एक हज़ार रुपये दिए।',
      pending: 'मेरा कितना पैसा बाकी है?',
      days: 'मैंने कितने दिन काम किया?',
      received: 'मुझे कितने पैसे मिले?',
      settle: 'बाकी पैसे मिल गए।',
    }),
  },
  ml: {
    worker: 'സുരേഷ്',
    steps: STEPS({
      day1: 'മിനിഞ്ഞാന്ന് എട്ട് മണിക്കൂർ ജോലി ചെയ്തു, കൂലി എണ്ണൂറ് രൂപ.',
      day2: 'ഇന്നലെ എട്ട് മണിക്കൂർ ജോലി ചെയ്തു, കൂലി എണ്ണൂറ് രൂപ, മുന്നൂറ് രൂപ അഡ്വാൻസ് വാങ്ങി.',
      day3: 'ഇന്ന് എട്ട് മണിക്കൂർ ജോലി ചെയ്തു, കൂലി എണ്ണൂറ് രൂപ, അഞ്ഞൂറ് രൂപ കിട്ടി.',
      payment: 'മേസ്തിരി ആയിരം രൂപ തന്നു.',
      pending: 'എനിക്ക് എത്ര രൂപ ബാക്കി കിട്ടാനുണ്ട്?',
      days: 'ഞാൻ എത്ര ദിവസം ജോലി ചെയ്തു?',
      received: 'എനിക്ക് എത്ര രൂപ കിട്ടി?',
      settle: 'ബാക്കി തുക കിട്ടി.',
    }),
  },
};

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${await response.text()}`);
  return response.json() as Promise<T>;
}

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

async function runStory(language: Lang): Promise<boolean> {
  const story = STORIES[language];
  const worker = await call<{ id: string }>('POST', '/workers', { name: `${story.worker} (workflow check)`, language });
  console.log(`\n▶ ${language.toUpperCase()} · ${story.worker} · worker ${worker.id.slice(0, 8)}`);

  for (const step of story.steps) {
    try {
      if (step.kind === 'query') {
        const answer = await call<{ parsed: { queryType?: string }; spokenResponse?: string }>(
          'POST', '/voice/query', { text: step.say, workerId: worker.id, language });
        check(answer.parsed?.queryType === step.queryType, `understood as ${answer.parsed?.queryType ?? 'not a question'}, expected ${step.queryType}`);
        check(!!answer.spokenResponse?.includes(step.answerIncludes), `answer "${answer.spokenResponse}" does not mention ${step.answerIncludes}`);
        console.log(`  ✓ "${step.say}"\n      → ${answer.spokenResponse}`);
        continue;
      }

      const parsed = await call<{ type: string; data: Record<string, number | boolean> }>('POST', '/voice/parse', { text: step.say, language });
      const expectedType = step.kind === 'work' ? 'work_log' : 'payment';
      check(parsed.type === expectedType, `understood as ${parsed.type}, expected ${expectedType}`);
      if (step.kind === 'settle') {
        // Like the app: the amount of a balance payment is what the records say is owed.
        check(parsed.data.settlesBalance === true, 'not understood as paying off the balance');
        const { outstandingBalance } = await call<{ outstandingBalance: number }>('GET', `/workers/${worker.id}/dashboard`);
        parsed.data.amount = outstandingBalance;
      }
      const expected = step.kind === 'work' ? step.expect : step.kind === 'payment' ? { amount: step.amount } : {};
      for (const [field, value] of Object.entries(expected)) {
        check(parsed.data[field] === value, `${field} = ${parsed.data[field]}, expected ${value}`);
      }
      if (step.kind === 'work') {
        for (const field of ['advanceAmount', 'paidAmount', 'overtimeHours']) {
          if (!(field in step.expect)) check(parsed.data[field] === undefined, `unexpected ${field} = ${parsed.data[field]}`);
        }
      }

      // The worker confirms the card unchanged, so the parsed data is saved as is.
      await call('POST', `/workers/${worker.id}/${step.kind === 'work' ? 'work-logs' : 'payments'}`, parsed.data);
      const dashboard = await call<{ totalEarned: number; totalPaymentsReceived: number; outstandingBalance: number }>(
        'GET', `/workers/${worker.id}/dashboard`);
      const totals = { earned: dashboard.totalEarned, received: dashboard.totalPaymentsReceived, owed: dashboard.outstandingBalance };
      check(JSON.stringify(totals) === JSON.stringify(step.totals), `dashboard ${JSON.stringify(totals)}, expected ${JSON.stringify(step.totals)}`);
      console.log(`  ✓ "${step.say}"\n      → saved; earned ₹${totals.earned}, received ₹${totals.received}, still owed ₹${totals.owed}`);
    } catch (error) {
      console.log(`  ✗ "${step.say}"\n      → ${error instanceof Error ? error.message : error}`);
      return false;
    }
  }
  return true;
}

async function main() {
  const requested = process.argv.slice(2).filter((arg): arg is Lang => arg in STORIES);
  const languages = requested.length ? requested : (Object.keys(STORIES) as Lang[]);
  const results: [Lang, boolean][] = [];
  for (const language of languages) results.push([language, await runStory(language)]);

  console.log('\nResult:');
  for (const [language, ok] of results) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${language}`);
  process.exit(results.every(([, ok]) => ok) ? 0 : 1);
}

main().catch((error) => {
  console.error(`Workflow check could not run: ${error instanceof Error ? error.message : error}`);
  console.error(`Is the backend running at ${API}?`);
  process.exit(1);
});
