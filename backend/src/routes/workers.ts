import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import prisma from '../db';
import { validate } from '../middleware/validate';

const router = Router();

// ── Schemas ────────────────────────────────────────────────────────────────

const createWorkerSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  phone: z.string().optional(),
  language: z.string().default('en'),
});

// ── Routes ─────────────────────────────────────────────────────────────────

// POST /api/workers – Create a worker
router.post(
  '/',
  validate(createWorkerSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const worker = await prisma.worker.create({ data: req.body });
      res.status(201).json(worker);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/workers – List all workers
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const workers = await prisma.worker.findMany({
      orderBy: { createdAt: 'desc' },
    });
    res.json(workers);
  } catch (err) {
    next(err);
  }
});

// GET /api/workers/:id – Get a single worker
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const worker = await prisma.worker.findUnique({
      where: { id: req.params.id as string },
    });
    if (!worker) {
      res.status(404).json({ error: 'Worker not found' });
      return;
    }
    res.json(worker);
  } catch (err) {
    next(err);
  }
});

export default router;
