import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Decimal } from '@prisma/client/runtime/library';
import prisma from '../db';
import { validate } from '../middleware/validate';
import { parseVoiceInput, ParsedQuery } from '../services/voiceParser';
import { calculateOutstandingBalance, decimalToNumber } from '../services/calculations';

const router = Router();

// ── Schemas ────────────────────────────────────────────────────────────────

const voiceParseSchema = z.object({
  text: z.string().min(1, 'Voice text is required'),
  language: z.enum(['en', 'hi', 'ml']).optional(),
});

const voiceQuerySchema = z.object({
  text: z.string().min(1, 'Voice text is required'),
  workerId: z.string().uuid('Invalid worker ID'),
  language: z.enum(['en', 'hi', 'ml']).optional(),
});

// ── Routes ─────────────────────────────────────────────────────────────────

// POST /api/voice/parse – parse voice input, return structured data
router.post(
  '/parse',
  validate(voiceParseSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = parseVoiceInput(req.body.text);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/voice/query – execute a voice query and return data + speakable response
router.post(
  '/query',
  validate(voiceQuerySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { text, workerId, language = 'en' } = req.body;
      const parsed = parseVoiceInput(text);

      if (parsed.type !== 'query') {
        res.json({
          parsed,
          message: 'This does not appear to be a query. Try parsing it as a command instead.',
        });
        return;
      }

      const query = parsed as ParsedQuery;
      const worker = await prisma.worker.findUnique({ where: { id: workerId } });
      if (!worker) {
        res.status(404).json({ error: 'Worker not found' });
        return;
      }

      let data: any;
      let speakableResponse: string;

      switch (query.queryType) {
        case 'pending_amount': {
          const workAgg = await prisma.workLog.aggregate({
            where: { workerId },
            _sum: { totalEarned: true },
          });
          const payAgg = await prisma.payment.aggregate({
            where: { workerId },
            _sum: { amount: true },
          });
          const advAgg = await prisma.payment.aggregate({
            where: { workerId, paymentType: 'advance' },
            _sum: { amount: true },
          });

          const totalEarned = workAgg._sum.totalEarned ?? new Decimal(0);
          const totalPayments = payAgg._sum.amount ?? new Decimal(0);
          const totalAdvances = advAgg._sum.amount ?? new Decimal(0);
          const outstanding = calculateOutstandingBalance(totalEarned, totalPayments);

          data = {
            totalEarned: decimalToNumber(totalEarned),
            totalPayments: decimalToNumber(totalPayments),
            totalAdvances: decimalToNumber(totalAdvances),
            outstandingBalance: decimalToNumber(outstanding),
          };

          const bal = decimalToNumber(outstanding);
          speakableResponse = bal > 0
            ? localize(language, {
              en: `Your pending balance is ${bal} rupees.`,
              hi: `आपकी ${bal} रुपये मज़दूरी बाकी है।`,
              ml: `നിങ്ങൾക്ക് ${bal} രൂപ കൂലി ഇനിയും കിട്ടാനുണ്ട്.`,
            })
            : bal === 0
              ? localize(language, {
                en: 'You have no pending balance. All payments are settled.',
                hi: 'आपका कोई बकाया नहीं है।',
                ml: 'നിങ്ങൾക്ക് ബാക്കിയൊന്നുമില്ല. എല്ലാ കൂലിയും കിട്ടിക്കഴിഞ്ഞു.',
              })
              : localize(language, {
                en: `You have been overpaid by ${Math.abs(bal)} rupees.`,
                hi: `आपको ${Math.abs(bal)} रुपये ज़्यादा मिले हैं।`,
                ml: `നിങ്ങൾക്ക് ${Math.abs(bal)} രൂപ അധികം കിട്ടിയിട്ടുണ്ട്.`,
              });
          break;
        }

        case 'days_worked': {
          const dateFilter = buildDateFilter(query.timeframe);
          const count = await prisma.workLog.count({
            where: { workerId, ...dateFilter },
          });

          data = { daysWorked: count, timeframe: query.timeframe };
          const tf = query.timeframe === 'all' ? 'in total' : query.timeframe?.replace('_', ' ');
          speakableResponse = localize(language, {
            en: `You have worked ${count} days ${tf}.`,
            hi: `आपने ${tfLabelHindi(query.timeframe)} ${count} दिन काम किया है।`,
            ml: `${tfLabelMalayalam(query.timeframe)} നിങ്ങൾ ${count} ദിവസം ജോലി ചെയ്തു.`,
          });
          break;
        }

        case 'earned_amount': {
          const workAgg = await prisma.workLog.aggregate({
            where: { workerId, ...buildDateFilter(query.timeframe) },
            _sum: { totalEarned: true },
          });
          const amount = decimalToNumber(workAgg._sum.totalEarned ?? new Decimal(0));
          data = { totalEarned: amount, timeframe: query.timeframe };
          speakableResponse = localize(language, {
            en: `You have earned ${amount} rupees ${query.timeframe === 'all' ? 'in total' : `this ${query.timeframe?.replace('_', ' ')}`}.`,
            hi: `आपने ${tfLabelHindi(query.timeframe)} ${amount} रुपये कमाए हैं।`,
            ml: `${tfLabelMalayalam(query.timeframe)} നിങ്ങൾ ${amount} രൂപ സമ്പാദിച്ചു.`,
          });
          break;
        }

        case 'payments_received': {
          const where = { workerId, ...buildPaymentDateFilter(query.timeframe) };
          const paymentAgg = await prisma.payment.aggregate({ where, _sum: { amount: true } });
          const payments = await prisma.payment.findMany({
            where,
            orderBy: { paymentDate: 'desc' },
            take: 10,
          });

          const totalReceived = decimalToNumber(paymentAgg._sum.amount ?? new Decimal(0));
          data = { totalReceived, payments: payments.map((p) => ({
            ...p,
            amount: decimalToNumber(p.amount),
          })) };
          speakableResponse = localize(language, {
            en: `You have received ${totalReceived} rupees ${query.timeframe === 'all' ? 'in total' : `this ${query.timeframe?.replace('_', ' ')}`}.`,
            hi: `आपको ${tfLabelHindi(query.timeframe)} कुल ${totalReceived} रुपये मिले हैं।`,
            ml: `${tfLabelMalayalam(query.timeframe)} നിങ്ങൾക്ക് ${totalReceived} രൂപ കിട്ടി.`,
          });
          break;
        }

        case 'recent_records': {
          const recentLogs = await prisma.workLog.findMany({
            where: { workerId },
            orderBy: { workDate: 'desc' },
            take: 5,
          });
          const recentPayments = await prisma.payment.findMany({
            where: { workerId },
            orderBy: { paymentDate: 'desc' },
            take: 5,
          });

          data = {
            recentWorkLogs: recentLogs.map((l) => ({
              ...l,
              hoursWorked: decimalToNumber(l.hoursWorked),
              dailyWage: decimalToNumber(l.dailyWage),
              overtimeHours: decimalToNumber(l.overtimeHours),
              overtimeRate: decimalToNumber(l.overtimeRate),
              totalEarned: decimalToNumber(l.totalEarned),
            })),
            recentPayments: recentPayments.map((p) => ({
              ...p,
              amount: decimalToNumber(p.amount),
            })),
          };
          speakableResponse = localize(language, {
            en: `Here are your ${recentLogs.length} recent work records and ${recentPayments.length} recent payments.`,
            hi: `आपके ${recentLogs.length} हाल के काम और ${recentPayments.length} भुगतान के रिकॉर्ड यहाँ हैं।`,
            ml: `നിങ്ങളുടെ അവസാനത്തെ ${recentLogs.length} ജോലി രേഖകളും ${recentPayments.length} പണം കിട്ടിയ രേഖകളും ഇതാ.`,
          });
          break;
        }

        default:
          data = null;
          speakableResponse = localize(language, {
            en: 'Sorry, I could not understand your question.',
            hi: 'माफ़ कीजिए, मैं आपका सवाल समझ नहीं पाया।',
            ml: 'ക്ഷമിക്കണം, ചോദ്യം മനസ്സിലായില്ല.',
          });
      }

      res.json({
        parsed: query,
        data,
        spokenResponse: speakableResponse,
        displayResponse: speakableResponse,
        speakableResponse,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ── Helpers ────────────────────────────────────────────────────────────────

type ResponseLanguage = 'en' | 'hi' | 'ml';

function localize(language: ResponseLanguage, text: Record<ResponseLanguage, string>): string {
  return text[language] ?? text.en;
}

function buildDateFilter(
  timeframe?: 'today' | 'this_week' | 'this_month' | 'all'
): { workDate?: { gte?: Date; lte?: Date } } {
  const range = buildDateRange(timeframe);
  return range ? { workDate: range } : {};
}

function buildPaymentDateFilter(
  timeframe?: 'today' | 'this_week' | 'this_month' | 'all'
): { paymentDate?: { gte?: Date; lte?: Date } } {
  const range = buildDateRange(timeframe);
  return range ? { paymentDate: range } : {};
}

function buildDateRange(timeframe?: 'today' | 'this_week' | 'this_month' | 'all'):
  { gte: Date } | undefined {
  if (!timeframe || timeframe === 'all') return undefined;
  const now = new Date(Date.now() + 330 * 60 * 1000);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const dayOfMonth = now.getUTCDate();
  let gte: Date;
  switch (timeframe) {
    case 'today': gte = new Date(Date.UTC(year, month, dayOfMonth)); break;
    case 'this_week': gte = new Date(Date.UTC(year, month, dayOfMonth - now.getUTCDay())); break;
    case 'this_month': gte = new Date(Date.UTC(year, month, 1)); break;
    default: return undefined;
  }
  return { gte };
}

function tfLabelHindi(timeframe?: 'today' | 'this_week' | 'this_month' | 'all'): string {
  switch (timeframe) {
    case 'today': return 'आज';
    case 'this_week': return 'इस हफ्ते';
    case 'this_month': return 'इस महीने';
    default: return 'अब तक';
  }
}

function tfLabelMalayalam(timeframe?: 'today' | 'this_week' | 'this_month' | 'all'): string {
  switch (timeframe) {
    case 'today': return 'ഇന്ന്';
    case 'this_week': return 'ഈ ആഴ്ച';
    case 'this_month': return 'ഈ മാസം';
    default: return 'ഇതുവരെ';
  }
}

export default router;
