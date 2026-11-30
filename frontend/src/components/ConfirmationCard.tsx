import React from 'react';
import { useLanguage } from '@/context/LanguageContext';

interface ConfirmationCardProps {
  type: 'work_log' | 'payment';
  data: any;
  onChange: (data: any) => void;
  onConfirm: () => void;
  onCancel: () => void;
  saving?: boolean;
}

/**
 * Shows parsed voice data for explicit confirmation before saving.
 * CRITICAL: Never auto-saves. Always requires explicit user confirmation.
 */
export default function ConfirmationCard({
  type,
  data,
  onChange,
  onConfirm,
  onCancel,
  saving = false,
}: ConfirmationCardProps) {
  const { t } = useLanguage();

  const formatCurrency = (amount: number) => `₹${Number(amount || 0).toLocaleString('en-IN')}`;
  const update = (key: string, value: string) => onChange({ ...data, [key]: key === 'workDate' || key === 'paymentType' ? value : Number(value) });

  return (
    <div className="mx-4 overflow-hidden rounded-2xl bg-white shadow-lg">
      {/* Header */}
      <div className="bg-primary-50 px-5 py-3">
        <h3 className="text-lg font-semibold text-primary-800">
          {t('confirmSave')}
        </h3>
      </div>

      {/* Data rows */}
      <div className="divide-y divide-gray-100 px-5 py-3">
        {type === 'work_log' ? (
          <>
            <EditRow label={t('workDate')}><input type="date" value={data.workDate ?? ''} onChange={e => update('workDate', e.target.value)} /></EditRow>
            <EditRow label={t('hoursWorked')}><input type="number" min="0.25" max="24" step="0.25" value={data.hoursWorked ?? 0} onChange={e => update('hoursWorked', e.target.value)} /></EditRow>
            <EditRow label={t('dailyWage')}><input type="number" min="1" step="1" value={data.dailyWage ?? 0} onChange={e => update('dailyWage', e.target.value)} /></EditRow>
            <EditRow label={t('receivedToday')}><input type="number" min="0" step="1" value={data.paidAmount ?? 0} onChange={e => update('paidAmount', e.target.value)} /></EditRow>
            <EditRow label={t('advanceTaken')}><input type="number" min="0" step="1" value={data.advanceAmount ?? 0} onChange={e => update('advanceAmount', e.target.value)} /></EditRow>
            <details className="confirmation-overtime" open={Number(data.overtimeHours) > 0}>
              <summary>{t('overtimeIfAny')}</summary>
              <EditRow label={t('overtime')}><input type="number" min="0" step="0.25" value={data.overtimeHours ?? 0} onChange={e => update('overtimeHours', e.target.value)} /></EditRow>
              <EditRow label={t('overtimeRate')}><input type="number" min="0" step="1" value={data.overtimeRate ?? 0} onChange={e => update('overtimeRate', e.target.value)} /></EditRow>
            </details>
            <DaySummary data={data} formatCurrency={formatCurrency} />
          </>
        ) : (
          <>
            <EditRow label={t('paymentAmount')}><input type="number" min="1" step="1" value={data.amount ?? 0} onChange={e => update('amount', e.target.value)} /></EditRow>
            <EditRow label={t('paymentType')}><select value={data.paymentType} onChange={e => update('paymentType', e.target.value)}><option value="full">{t('fullPayment')}</option><option value="partial">{t('partialPayment')}</option><option value="advance">{t('advance')}</option></select></EditRow>
            <EditRow label={t('paymentDate')}><input type="date" value={data.paymentDate ?? ''} onChange={e => update('paymentDate', e.target.value)} /></EditRow>
          </>
        )}

        {/* Status badge */}
        <div className="flex items-center justify-between py-3">
          <span className="text-sm text-gray-500">{t('recordStatus')}</span>
          <span className="rounded-full bg-yellow-100 px-3 py-1 text-xs font-medium text-yellow-800">
            {t('selfReported')}
          </span>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex gap-3 px-5 pb-5 pt-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="flex-1 rounded-xl border-2 border-gray-300 py-3 text-base font-semibold text-gray-700 transition-colors hover:bg-gray-100 active:bg-gray-200 disabled:opacity-50"
        >
          ✗ {t('cancel')}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={saving}
          className="flex-1 rounded-xl bg-accent-500 py-3 text-base font-semibold text-white shadow-md transition-colors hover:bg-accent-600 active:bg-accent-700 disabled:opacity-50"
        >
          {saving ? '...' : `✓ ${t('confirm')}`}
        </button>
      </div>
    </div>
  );
}

/** Spells out what the day means for the worker: earned, received, and still owed. */
function DaySummary({ data, formatCurrency }: { data: any; formatCurrency: (amount: number) => string }) {
  const { t } = useLanguage();
  const earned = Number(data.dailyWage || 0) + Number(data.overtimeHours || 0) * Number(data.overtimeRate || 0);
  const received = Number(data.paidAmount || 0) + Number(data.advanceAmount || 0);
  const owed = earned - received;
  return (
    <div className="day-summary" aria-live="polite">
      <div><span>{t('earnedToday')}</span><strong>{formatCurrency(earned)}</strong></div>
      <div><span>{t('receivedTodayShort')}</span><strong>− {formatCurrency(received)}</strong></div>
      <div className="day-summary-total">
        <span>{owed >= 0 ? t('stillOwedToday') : t('extraReceivedToday')}</span>
        <strong>{formatCurrency(Math.abs(owed))}</strong>
      </div>
    </div>
  );
}

function DataRow({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between py-3">
      <span className="text-sm text-gray-500">{label}</span>
      <span
        className={`text-right font-medium ${
          highlight ? 'text-lg text-primary-700' : 'text-base text-gray-800'
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function EditRow({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex min-h-14 items-center justify-between gap-3 border-b border-gray-100 py-2 text-sm text-gray-600">
    <span>{label}</span><span className="confirmation-input">{children}</span>
  </label>;
}
