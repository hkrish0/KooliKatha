import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import type { Worker } from '@/types';
import { api } from '@/api/client';

interface WorkerContextValue {
  worker: Worker | null;
  workerId: string | null;
  setWorker: (worker: Worker) => void;
  clearWorker: () => void;
  loading: boolean;
  isOnboarded: boolean;
}

const WorkerContext = createContext<WorkerContextValue | undefined>(undefined);

const WORKER_ID_KEY = 'koolikatha_worker_id';

export function WorkerProvider({ children }: { children: React.ReactNode }) {
  const [worker, setWorkerState] = useState<Worker | null>(null);
  const [loading, setLoading] = useState(true);

  const workerId = worker?.id ?? null;
  const isOnboarded = !!worker;

  const setWorker = useCallback((w: Worker) => {
    setWorkerState(w);
    localStorage.setItem(WORKER_ID_KEY, w.id);
  }, []);

  const clearWorker = useCallback(() => {
    setWorkerState(null);
    localStorage.removeItem(WORKER_ID_KEY);
  }, []);

  // On mount, try to load the stored worker
  useEffect(() => {
    const storedId = localStorage.getItem(WORKER_ID_KEY);
    if (!storedId) {
      setLoading(false);
      return;
    }

    api
      .getWorker(storedId)
      .then((w) => setWorkerState(w))
      .catch(() => {
        // Worker not found – clear stale ID
        localStorage.removeItem(WORKER_ID_KEY);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <WorkerContext.Provider
      value={{ worker, workerId, setWorker, clearWorker, loading, isOnboarded }}
    >
      {children}
    </WorkerContext.Provider>
  );
}

export function useWorker(): WorkerContextValue {
  const context = useContext(WorkerContext);
  if (!context) {
    throw new Error('useWorker must be used within a WorkerProvider');
  }
  return context;
}
