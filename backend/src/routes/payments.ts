import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import prisma from '../db';
import { validate } from '../middleware/validate';
import { decimalToNumber } from '../services/calculations';

const router = Router({ mergeParams: true });

// ── Schemas ────────────────────────────────────────────────────────────────

const createPaymentSchema = z.object({
  amount: z.number().positive('Amount must be positive'),
  paymentType: z.enum(['full', 'partial', 'advance']),
  paymentDate: z.string().refine((s) => !isNaN(Date.parse(s)), 'Invalid date'),
  notes: z.string().optional(),
});

// ── Helpers ────────────────────────────────────────────────────────────────

function serialisePayment(p: any) {
  return {
    ...p,
    amount: decimalToNumber(p.amount),
  };
}

// ── Routes ─────────────────────────────────────────────────────────────────

// POST /api/workers/:workerId/payments
router.post(
  '/',
  validate(createPaymentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const workerId = req.params.workerId as string;

      const worker = await prisma.worker.findUnique({ where: { id: workerId } });
      if (!worker) {
        res.status(404).json({ error: 'Worker not found' });
        return;
      }

      const payment = await prisma.payment.create({
        data: {
          workerId,
          amount: req.body.amount,
          paymentType: req.body.paymentType,
          paymentDate: new Date(req.body.paymentDate),
          notes: req.body.notes,
          status: 'self_reported',
        },
      });

      res.status(201).json(serialisePayment(payment));
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/workers/:workerId/payments
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const workerId = req.params.workerId as string;
    const payments = await prisma.payment.findMany({
      where: { workerId },
      orderBy: { paymentDate: 'desc' },
    });
    res.json(payments.map(serialisePayment));
  } catch (err) {
    next(err);
  }
});

export default router;
