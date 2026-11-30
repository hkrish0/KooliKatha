export interface Worker {
  id: string;
  name: string;
  phone?: string;
  language: string;
  createdAt: string;
}

export interface WorkLog {
  id: string;
  workerId: string;
  workDate: string;
  hoursWorked: number;
  dailyWage: number;
  overtimeHours: number;
  overtimeRate: number;
  totalEarned: number;
  notes?: string;
  status: 'self_reported' | 'employer_acknowledged';
  createdAt: string;
}

export interface Payment {
  id: string;
  workerId: string;
  amount: number;
  paymentType: 'full' | 'partial' | 'advance';
  paymentDate: string;
  notes?: string;
  status: 'self_reported' | 'employer_acknowledged';
  createdAt: string;
}

export interface DashboardData {
  totalWorkdays: number;
  totalEarned: number;
  totalPaymentsReceived: number;
  totalAdvances: number;
  outstandingBalance: number;
  recentWorkLogs: WorkLog[];
  recentPayments: Payment[];
}

export interface ParsedVoiceResult {
  type: 'work_log' | 'payment' | 'query' | 'unknown';
  data?: any;
  queryType?: string;
  confidence: number;
  raw: string;
}

export type Language = 'en' | 'hi' | 'ml';
