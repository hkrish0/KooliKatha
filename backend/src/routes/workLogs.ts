import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import prisma from '../db';
import { validate } from '../middleware/validate';
import { calculateTotalEarned, decimalToNumber } from '../services/calculations';

const router = Router({ mergeParams: true }); // mergeParams to access :workerId

// ── Schemas ────────────────────────────────────────────────────────────────

const createWorkLogSchema = z.object({
  workDate: z.string().refine((s) => !isNaN(Date.parse(s)), 'Invalid date'),
  hoursWorked: z.number().positive('Hours must be positive').max(24, 'Hours cannot exceed 24'),
  dailyWage: z.number().positive('Wage must be positive'),
  overtimeHours: z.number().min(0).max(24).default(0),
  overtimeRate: z.number().min(0).default(0),
  advanceAmount: z.number().min(0).default(0),
  paidAmount: z.number().min(0).default(0),
  notes: z.string().optional(),
});

const updateWorkLogSchema = createWorkLogSchema.omit({ advanceAmount: true, paidAmount: true }).partial();

// ── Helpers ────────────────────────────────────────────────────────────────

function serialiseWorkLog(log: any) {
  return {
    ...log,
    hoursWorked: decimalToNumber(log.hoursWorked),
    dailyWage: decimalToNumber(log.dailyWage),
    overtimeHours: decimalToNumber(log.overtimeHours),
    overtimeRate: decimalToNumber(log.overtimeRate),
    totalEarned: decimalToNumber(log.totalEarned),
  };
}

// ── Routes ─────────────────────────────────────────────────────────────────

// POST /api/workers/:workerId/work-logs
router.post(
  '/',
  validate(createWorkLogSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const workerId = req.params.workerId as string;
      const { workDate, hoursWorked, dailyWage, overtimeHours, overtimeRate, advanceAmount, paidAmount, notes } =
        req.body;

      // Ensure worker exists
      const worker = await prisma.worker.findUnique({ where: { id: workerId } });
      if (!worker) {
        res.status(404).json({ error: 'Worker not found' });
        return;
      }

      const totalEarned = calculateTotalEarned(hoursWorked, dailyWage, overtimeHours, overtimeRate);

      const workLog = await prisma.$transaction(async (tx) => {
        const created = await tx.workLog.create({
          data: {
          workerId,
          workDate: new Date(workDate),
          hoursWorked,
          dailyWage,
          overtimeHours: overtimeHours ?? 0,
          overtimeRate: overtimeRate ?? 0,
          totalEarned,
          notes,
          status: 'self_reported',
          },
        });
        if (advanceAmount > 0) {
          await tx.payment.create({
            data: { workerId, workLogId: created.id, amount: advanceAmount, paymentType: 'advance', paymentDate: new Date(workDate) },
          });
        }
        // Wages received the same day are a payment against this day's work.
        if (paidAmount > 0) {
          await tx.payment.create({
            data: {
              workerId,
              workLogId: created.id,
              amount: paidAmount,
              paymentType: totalEarned.lte(paidAmount) ? 'full' : 'partial',
              paymentDate: new Date(workDate),
            },
          });
        }
        return created;
      });

      res.status(201).json(serialiseWorkLog(workLog));
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/workers/:workerId/work-logs?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { workerId } = req.params;
    const { from, to } = req.query;

    const where: any = { workerId };
    if (from || to) {
      where.workDate = {};
      if (from) where.workDate.gte = new Date(from as string);
      if (to) where.workDate.lte = new Date(to as string);
    }

    const logs = await prisma.workLog.findMany({
      where,
      orderBy: { workDate: 'desc' },
    });

    res.json(logs.map(serialiseWorkLog));
  } catch (err) {
    next(err);
  }
});

// PUT /api/workers/:workerId/work-logs/:id
router.put(
  '/:id',
  validate(updateWorkLogSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const workerId = req.params.workerId as string;
      const id = req.params.id as string;

      // Fetch existing log
      const existing = await prisma.workLog.findFirst({ where: { id, workerId } });
      if (!existing) {
        res.status(404).json({ error: 'Work log not found' });
        return;
      }

      // Merge for recalculation
      const hoursWorked = req.body.hoursWorked ?? decimalToNumber(existing.hoursWorked);
      const dailyWage = req.body.dailyWage ?? decimalToNumber(existing.dailyWage);
      const overtimeHours = req.body.overtimeHours ?? decimalToNumber(existing.overtimeHours);
      const overtimeRate = req.body.overtimeRate ?? decimalToNumber(existing.overtimeRate);

      const totalEarned = calculateTotalEarned(hoursWorked, dailyWage, overtimeHours, overtimeRate);

      const updated = await prisma.$transaction(async (tx) => {
        const changed = await tx.workLog.update({
          where: { id },
          data: {
            ...req.body,
            ...(req.body.workDate && { workDate: new Date(req.body.workDate) }),
            totalEarned,
          },
        });
        if (req.body.workDate) {
          await tx.payment.updateMany({ where: { workLogId: id }, data: { paymentDate: new Date(req.body.workDate) } });
        }
        return changed;
      });

      res.json(serialiseWorkLog(updated));
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/workers/:workerId/work-logs/:id
router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const workerId = req.params.workerId as string;
    const id = req.params.id as string;

    const existing = await prisma.workLog.findFirst({ where: { id, workerId } });
    if (!existing) {
      res.status(404).json({ error: 'Work log not found' });
      return;
    }

    await prisma.workLog.delete({ where: { id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
