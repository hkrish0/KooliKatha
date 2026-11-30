import React, { useState } from 'react';
import type { WorkLog } from '@/types';
import { useLanguage } from '@/context/LanguageContext';

interface WorkLogCardProps {
  log: WorkLog;
  onEdit?: (log: WorkLog) => void;
  onDelete?: (id: string) => void;
}

/**
 * Individual work log display card.
 */
export default function WorkLogCard({ log, onEdit, onDelete }: WorkLogCardProps) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  const formatCurrency = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="rounded-xl bg-white shadow-md transition-all">
      {/* Summary row - tap to expand */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between px-4 py-4 text-left"
      >
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium text-gray-800">
            {formatDate(log.workDate)}
          </span>
          <span className="text-xs text-gray-500">
            {log.hoursWorked} {t('hours')}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-base font-bold text-primary-700">
            {formatCurrency(log.totalEarned)}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              log.status === 'employer_acknowledged'
                ? 'bg-accent-100 text-accent-700'
                : 'bg-yellow-100 text-yellow-700'
            }`}
          >
            {log.status === 'employer_acknowledged' ? t('acknowledged') : t('selfReported')}
          </span>
          <span className="text-gray-400">{expanded ? '▲' : '▼'}</span>
        </div>
      </button>

      {/* Expanded details */}
      {expanded && (
        <div className="border-t border-gray-100 px-4 pb-4 pt-3">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <span className="text-gray-500">{t('dailyWage')}</span>
              <p className="font-medium">{formatCurrency(log.dailyWage)}</p>
            </div>
            <div>
              <span className="text-gray-500">{t('hoursWorked')}</span>
              <p className="font-medium">
                {log.hoursWorked} {t('hours')}
              </p>
            </div>
            {log.overtimeHours > 0 && (
              <>
                <div>
                  <span className="text-gray-500">{t('overtime')}</span>
                  <p className="font-medium">
                    {log.overtimeHours} {t('hours')}
                  </p>
                </div>
                <div>
                  <span className="text-gray-500">{t('overtimeRate')}</span>
                  <p className="font-medium">{formatCurrency(log.overtimeRate)}</p>
                </div>
              </>
            )}
            {log.notes && (
              <div className="col-span-2">
                <span className="text-gray-500">{t('notes')}</span>
                <p className="font-medium">{log.notes}</p>
              </div>
            )}
          </div>

          {/* Actions */}
          {(onEdit || onDelete) && (
            <div className="mt-3 flex gap-2">
              {onEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(log)}
                  className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200"
                >
                  {t('edit')}
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(log.id)}
                  className="rounded-lg bg-red-50 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-100"
                >
                  {t('delete')}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
