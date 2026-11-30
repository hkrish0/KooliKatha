import React from 'react';
import type { Payment } from '@/types';
import { useLanguage } from '@/context/LanguageContext';

interface PaymentCardProps {
  payment: Payment;
}

/**
 * Individual payment display card.
 */
export default function PaymentCard({ payment }: PaymentCardProps) {
  const { t } = useLanguage();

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

  const typeLabel =
    payment.paymentType === 'advance'
      ? t('advance')
      : payment.paymentType === 'full'
        ? t('fullPayment')
        : t('partialPayment');

  const typeColor =
    payment.paymentType === 'advance'
      ? 'bg-blue-100 text-blue-700'
      : payment.paymentType === 'full'
        ? 'bg-accent-100 text-accent-700'
        : 'bg-purple-100 text-purple-700';

  return (
    <div className="flex items-center justify-between rounded-xl bg-white px-4 py-4 shadow-md">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium text-gray-800">
          {formatDate(payment.paymentDate)}
        </span>
        <div className="flex items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${typeColor}`}>
            {typeLabel}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              payment.status === 'employer_acknowledged'
                ? 'bg-accent-100 text-accent-700'
                : 'bg-yellow-100 text-yellow-700'
            }`}
          >
            {payment.status === 'employer_acknowledged' ? t('acknowledged') : t('selfReported')}
          </span>
        </div>
        {payment.notes && (
          <span className="text-xs text-gray-500">{payment.notes}</span>
        )}
      </div>
      <span className="text-lg font-bold text-accent-700">
        {formatCurrency(payment.amount)}
      </span>
    </div>
  );
}
