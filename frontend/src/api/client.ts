import type { Worker, WorkLog, Payment, DashboardData, ParsedVoiceResult } from '@/types';
import { fetchTranscriptionStatus, uploadAudioForTranscription, type TranscriptionResponse } from './transcription';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'Request failed' }));
    throw new Error(error.message || error.error || 'Request failed');
  }
  return response.json();
}

export const api = {
  // Workers
  createWorker: (data: { name: string; phone?: string; language?: string }) =>
    request<Worker>('/workers', { method: 'POST', body: JSON.stringify(data) }),
  getWorker: (id: string) => request<Worker>(`/workers/${id}`),
  listWorkers: () => request<Worker[]>('/workers'),

  // Work Logs
  createWorkLog: (workerId: string, data: Record<string, unknown>) =>
    request<WorkLog>(`/workers/${workerId}/work-logs`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getWorkLogs: (workerId: string) =>
    request<WorkLog[]>(`/workers/${workerId}/work-logs`),
  updateWorkLog: (workerId: string, id: string, data: Record<string, unknown>) =>
    request<WorkLog>(`/workers/${workerId}/work-logs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteWorkLog: (workerId: string, id: string) =>
    request<void>(`/workers/${workerId}/work-logs/${id}`, { method: 'DELETE' }),

  // Payments
  createPayment: (workerId: string, data: Record<string, unknown>) =>
    request<Payment>(`/workers/${workerId}/payments`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getPayments: (workerId: string) =>
    request<Payment[]>(`/workers/${workerId}/payments`),

  // Dashboard
  getDashboard: (workerId: string) =>
    request<DashboardData>(`/workers/${workerId}/dashboard`),

  // Voice
  getTranscriptionStatus: () => fetchTranscriptionStatus(API_BASE),
  transcribeAudio: (audio: Blob, language: string, signal?: AbortSignal): Promise<TranscriptionResponse> =>
    uploadAudioForTranscription(audio, language, { apiBase: API_BASE, signal }),
  parseVoice: (text: string, language: string) =>
    request<ParsedVoiceResult>('/voice/parse', {
      method: 'POST',
        body: JSON.stringify({ text, language }),
    }),
  queryVoice: (workerId: string, text: string, language: string) =>
    request<{ data: any; spokenResponse: string; displayResponse: string }>(
      '/voice/query',
      {
        method: 'POST',
        body: JSON.stringify({ workerId, text, language }),
      }
    ),
};
