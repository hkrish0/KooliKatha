import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useLanguage } from '@/context/LanguageContext';

const navItems = [
  { to: '/', labelKey: 'home' as const, icon: '🏠' },
  { to: '/dashboard', labelKey: 'dashboard' as const, icon: '📊' },
  { to: '/history', labelKey: 'history' as const, icon: '📋' },
  { to: '/payments', labelKey: 'payments' as const, icon: '💰' },
  { to: '/settings', labelKey: 'settings' as const, icon: '⚙️' },
];

export default function Layout() {
  const { t, language } = useLanguage();

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      {/* Top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-primary-500 px-4 py-3 text-white shadow-md">
        <h1 className="text-lg font-bold">{t('appName')}</h1>
        <span className="rounded-full bg-primary-600 px-3 py-1 text-xs font-medium uppercase tracking-wide">
          {language === 'hi' ? 'हिन्दी' : language === 'ml' ? 'മലയാളം' : 'EN'}
        </span>
      </header>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto pb-20">
        <Outlet />
      </main>

      {/* Bottom navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-gray-200 bg-white shadow-lg">
        <ul className="flex justify-around">
          {navItems.map((item) => (
            <li key={item.to} className="flex-1">
              <NavLink
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-2 text-xs transition-colors ${
                    isActive
                      ? 'text-primary-600 font-semibold'
                      : 'text-gray-500 hover:text-gray-700'
                  }`
                }
              >
                <span className="text-xl">{item.icon}</span>
                <span className="truncate">{t(item.labelKey)}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
