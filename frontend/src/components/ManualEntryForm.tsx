import React, { useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useWorker } from '@/context/WorkerContext';
import { api } from '@/api/client';

interface ManualEntryFormProps {
  onSaved?: () => void;
}

type Tab = 'work_log' | 'payment';

function todayLocal(): string {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/**
 * Fallback manual input form with tabs for Work Log and Payment.
 */
export default function ManualEntryForm({ onSaved }: ManualEntryFormProps) {
  const { t } = useLanguage();
  const { workerId } = useWorker();
  const [tab, setTab] = useState<Tab>('work_log');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  // Work log fields
  const [workDate, setWorkDate] = useState(todayLocal());
  const [hoursWorked, setHoursWorked] = useState('8');
  const [dailyWage, setDailyWage] = useState('500');
  const [overtimeHours, setOvertimeHours] = useState('0');
  const [overtimeRate, setOvertimeRate] = useState('0');

  // Payment fields
  const [amount, setAmount] = useState('');
  const [paymentType, setPaymentType] = useState<'full' | 'partial' | 'advance'>('full');
  const [paymentDate, setPaymentDate] = useState(todayLocal());

  const resetForm = () => {
    setWorkDate(todayLocal());
    setHoursWorked('8');
    setDailyWage('500');
    setOvertimeHours('0');
    setOvertimeRate('0');
    setAmount('');
    setPaymentType('full');
    setPaymentDate(todayLocal());
  };

  const handleSave = async () => {
    if (!workerId) return;
    setSaving(true);
    setMessage('');

    try {
      if (tab === 'work_log') {
        const hours = parseFloat(hoursWorked) || 0;
        const wage = parseFloat(dailyWage) || 0;
        const otHours = parseFloat(overtimeHours) || 0;
        const otRate = parseFloat(overtimeRate) || 0;
        await api.createWorkLog(workerId, {
          workDate,
          hoursWorked: hours,
          dailyWage: wage,
          overtimeHours: otHours,
          overtimeRate: otRate,
        });
      } else {
        await api.createPayment(workerId, {
          amount: parseFloat(amount) || 0,
          paymentType,
          paymentDate,
        });
      }
      setMessage(t('recordSaved'));
      resetForm();
      onSaved?.();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('errorOccurred'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-4 overflow-hidden rounded-2xl bg-white shadow-lg">
      {/* Tabs */}
      <div className="flex border-b border-gray-200">
        <button
          type="button"
          onClick={() => setTab('work_log')}
          className={`flex-1 py-3 text-center text-sm font-semibold transition-colors ${
            tab === 'work_log'
              ? 'border-b-2 border-primary-500 text-primary-600'
              : 'text-gray-500'
          }`}
        >
          {t('addWorkLog')}
        </button>
        <button
          type="button"
          onClick={() => setTab('payment')}
          className={`flex-1 py-3 text-center text-sm font-semibold transition-colors ${
            tab === 'payment'
              ? 'border-b-2 border-primary-500 text-primary-600'
              : 'text-gray-500'
          }`}
        >
          {t('addPayment')}
        </button>
      </div>

      {/* Form */}
      <div className="flex flex-col gap-4 p-5">
        {tab === 'work_log' ? (
          <>
            <FormField label={t('workDate')}>
              <input
                type="date"
                value={workDate}
                onChange={(e) => setWorkDate(e.target.value)}
                className="form-input"
              />
            </FormField>
            <FormField label={t('hoursWorked')}>
              <input
                type="number"
                inputMode="decimal"
                value={hoursWorked}
                onChange={(e) => setHoursWorked(e.target.value)}
                min="0"
                max="24"
                className="form-input"
              />
            </FormField>
            <FormField label={`${t('dailyWage')} (₹)`}>
              <input
                type="number"
                inputMode="decimal"
                value={dailyWage}
                onChange={(e) => setDailyWage(e.target.value)}
                min="0"
                className="form-input"
              />
            </FormField>
            <FormField label={`${t('overtime')} (${t('hours')})`}>
              <input
                type="number"
                inputMode="decimal"
                value={overtimeHours}
                onChange={(e) => setOvertimeHours(e.target.value)}
                min="0"
                className="form-input"
              />
            </FormField>
            <FormField label={`${t('overtimeRate')} (₹)`}>
              <input
                type="number"
                inputMode="decimal"
                value={overtimeRate}
                onChange={(e) => setOvertimeRate(e.target.value)}
                min="0"
                className="form-input"
              />
            </FormField>
          </>
        ) : (
          <>
            <FormField label={`${t('paymentAmount')} (₹)`}>
              <input
                type="number"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                min="0"
                placeholder="0"
                className="form-input"
              />
            </FormField>
            <FormField label={t('paymentType')}>
              <select
                value={paymentType}
                onChange={(e) => setPaymentType(e.target.value as any)}
                className="form-input"
              >
                <option value="full">{t('fullPayment')}</option>
                <option value="partial">{t('partialPayment')}</option>
                <option value="advance">{t('advance')}</option>
              </select>
            </FormField>
            <FormField label={t('paymentDate')}>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="form-input"
              />
            </FormField>
          </>
        )}

        {/* Message */}
        {message && (
          <p
            className={`text-center text-sm font-medium ${
              message === t('recordSaved') ? 'text-accent-600' : 'text-red-600'
            }`}
          >
            {message}
          </p>
        )}

        {/* Save button */}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="mt-2 w-full rounded-xl bg-primary-500 py-3 text-base font-semibold text-white shadow-md transition-colors hover:bg-primary-600 active:bg-primary-700 disabled:opacity-50"
        >
          {saving ? '...' : t('save')}
        </button>
      </div>
    </div>
  );
}

function FormField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium text-gray-600">{label}</label>
      {children}
    </div>
  );
}
