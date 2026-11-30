import { Router, Request, Response, NextFunction } from 'express';
import { Decimal } from '@prisma/client/runtime/library';
import prisma from '../db';
import { calculateOutstandingBalance, decimalToNumber } from '../services/calculations';

const router = Router({ mergeParams: true });

// GET /api/workers/:workerId/dashboard
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const workerId = req.params.workerId as string;

    const worker = await prisma.worker.findUnique({ where: { id: workerId } });
    if (!worker) {
      res.status(404).json({ error: 'Worker not found' });
      return;
    }

    // Aggregate work logs
    const workAgg = await prisma.workLog.aggregate({
      where: { workerId },
      _count: { id: true },
      _sum: { totalEarned: true },
    });

    // All payment records, including advances, are money the worker has received.
    const paymentsAgg = await prisma.payment.aggregate({
      where: { workerId },
      _sum: { amount: true },
    });

    // Aggregate advances
    const advancesAgg = await prisma.payment.aggregate({
      where: { workerId, paymentType: 'advance' },
      _sum: { amount: true },
    });

    const totalWorkdays = workAgg._count.id;
    const totalEarned = workAgg._sum.totalEarned ?? new Decimal(0);
    const totalPaymentsReceived = paymentsAgg._sum.amount ?? new Decimal(0);
    const totalAdvances = advancesAgg._sum.amount ?? new Decimal(0);
    const outstandingBalance = calculateOutstandingBalance(totalEarned, totalPaymentsReceived);

    // Recent records
    const recentWorkLogs = await prisma.workLog.findMany({
      where: { workerId },
      orderBy: { workDate: 'desc' },
      take: 10,
    });

    const recentPayments = await prisma.payment.findMany({
      where: { workerId },
      orderBy: { paymentDate: 'desc' },
      take: 10,
    });

    res.json({
      totalWorkdays,
      totalEarned: decimalToNumber(totalEarned),
      totalPaymentsReceived: decimalToNumber(totalPaymentsReceived),
      totalAdvances: decimalToNumber(totalAdvances),
      outstandingBalance: decimalToNumber(outstandingBalance),
      recentWorkLogs: recentWorkLogs.map((l) => ({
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
    });
  } catch (err) {
    next(err);
  }
});

export default router;
