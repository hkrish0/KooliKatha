import React from 'react';
import type { Language } from '@/types';
import { useLanguage } from '@/context/LanguageContext';

/**
 * Language picker with radio-style buttons.
 */
export default function LanguageSelector() {
  const { language, setLanguage, t } = useLanguage();

  const options: { value: Language; label: string }[] = [
    { value: 'en', label: t('english') },
    { value: 'hi', label: t('hindi') },
    { value: 'ml', label: t('malayalam') },
  ];

  return (
    <div className="flex flex-col gap-3">
      <label className="text-sm font-medium text-gray-600">{t('language')}</label>
      <div className="flex gap-3">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setLanguage(opt.value)}
            className={`flex-1 rounded-xl border-2 py-3 text-center text-base font-semibold transition-all ${
              language === opt.value
                ? 'border-primary-500 bg-primary-50 text-primary-700'
                : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
