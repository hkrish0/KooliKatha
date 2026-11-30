import React from 'react';

interface DashboardCardProps {
  label: string;
  value: string;
  icon: string;
  highlight?: boolean;
}

/**
 * Dashboard summary stat card.
 */
export default function DashboardCard({
  label,
  value,
  icon,
  highlight = false,
}: DashboardCardProps) {
  return (
    <div
      className={`flex flex-col gap-1 rounded-2xl p-4 shadow-md ${
        highlight
          ? 'bg-primary-50 border-2 border-primary-300'
          : 'bg-white'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="text-xl">{icon}</span>
        <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">
          {label}
        </span>
      </div>
      <span
        className={`text-xl font-bold ${
          highlight ? 'text-primary-700' : 'text-gray-800'
        }`}
      >
        {value}
      </span>
    </div>
  );
}
