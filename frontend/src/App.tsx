import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from '@/components/Layout';
import VoiceAssistant from '@/components/VoiceAssistant';
import ManualEntryForm from '@/components/ManualEntryForm';
import DashboardCard from '@/components/DashboardCard';
import WorkLogCard from '@/components/WorkLogCard';
import PaymentCard from '@/components/PaymentCard';
import LanguageSelector from '@/components/LanguageSelector';
import { useLanguage } from '@/context/LanguageContext';
import { useWorker } from '@/context/WorkerContext';
import { api } from '@/api/client';
import type { DashboardData, Payment, WorkLog } from '@/types';

function App() {
  const { worker, loading } = useWorker();
  if (loading) return <div className="loading-screen">KooliKatha</div>;
  if (!worker) return <Onboarding />;
  return <Routes><Route element={<Layout />}>
    <Route index element={<Home />} />
    <Route path="dashboard" element={<Dashboard />} />
    <Route path="history" element={<History />} />
    <Route path="payments" element={<Payments />} />
    <Route path="settings" element={<Settings />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route></Routes>;
}

function Onboarding() {
  const { t, language } = useLanguage();
  const { setWorker } = useWorker();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true); setError('');
    try { setWorker(await api.createWorker({ name: name.trim(), language })); }
    catch (e) { setError(e instanceof Error ? e.message : t('errorOccurred')); }
    finally { setSaving(false); }
  }
  return <main className="onboarding"><div className="brand-mark">ಕ</div><p className="eyebrow">{t('tagline')}</p><h1>{t('workerSetup')}</h1><form onSubmit={submit} className="panel onboarding-form"><label htmlFor="worker-name">{t('name')}</label><input id="worker-name" className="text-input" autoComplete="name" value={name} onChange={e => setName(e.target.value)} placeholder={t('enterName')} required /><LanguageSelector />{error && <p className="form-error">{error}</p>}<button className="primary-button" disabled={saving}>{saving ? '…' : t('getStarted')}</button></form></main>;
}

function PageHeading({ title, detail }: { title: string; detail?: string }) { return <div className="page-heading"><h1>{title}</h1>{detail && <p>{detail}</p>}</div>; }

function Home() {
  const { t } = useLanguage(); const { worker } = useWorker();
  const [refresh, setRefresh] = useState(0); const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  useEffect(() => { if (worker) api.getDashboard(worker.id).then(setDashboard).catch(() => setDashboard(null)); }, [worker, refresh]);
  const money = (n: number) => `₹${n.toLocaleString('en-IN')}`;
  return <div className="page home-page"><div className="welcome-row"><div><p className="eyebrow">{t('welcomeShort')}</p><h1>{worker?.name}</h1></div><span className="today-chip">{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
    {dashboard && <section className="balance-banner"><div><span>{t('outstandingBalance')}</span><strong>{money(dashboard.outstandingBalance)}</strong><small>{t('totalEarned')} {money(dashboard.totalEarned)} − {t('totalReceived')} {money(dashboard.totalPaymentsReceived)}</small></div><span className="balance-icon">₹</span></section>}
    <section className="voice-panel"><div className="section-title"><h2>{t('logWorkTitle')}</h2><p>{t('voicePrompt')}</p></div><VoiceAssistant onSaved={() => setRefresh(v => v + 1)} /></section>
    <details className="manual-details"><summary>{t('manualEntry')}</summary><ManualEntryForm onSaved={() => setRefresh(v => v + 1)} /></details>
    <div className="home-shortcuts"><a href="/dashboard">{t('dashboard')} <span>→</span></a><a href="/history">{t('history')} <span>→</span></a></div>
  </div>;
}

function useDashboard() {
  const { worker } = useWorker(); const [data, setData] = useState<DashboardData | null>(null); const [error, setError] = useState('');
  useEffect(() => { if (worker) api.getDashboard(worker.id).then(setData).catch(e => setError(e.message)); }, [worker]);
  return { data, error };
}
function Dashboard() {
  const { t } = useLanguage(); const { data, error } = useDashboard();
  if (error) return <main className="page"><ErrorNotice text={error} /></main>;
  return <main className="page"><PageHeading title={t('dashboard')} detail={t('dashboardIntro')} />{data ? <><div className="stats-grid"><DashboardCard label={t('totalWorkdays')} value={`${data.totalWorkdays} ${t('days')}`} icon="▦" /><DashboardCard label={t('totalEarned')} value={money(data.totalEarned)} icon="↗" /><DashboardCard label={t('totalReceived')} value={money(data.totalPaymentsReceived)} icon="↓" /><DashboardCard label={t('outstandingBalance')} value={money(data.outstandingBalance)} icon="₹" highlight /></div><section className="list-section"><h2>{t('recentActivity')}</h2>{data.recentWorkLogs.slice(0, 3).map(log => <WorkLogCard key={log.id} log={log} />)}{!data.recentWorkLogs.length && <EmptyState />}</section></> : <Loading />}</main>;
}
function History() {
  const { t } = useLanguage(); const { worker } = useWorker(); const [logs, setLogs] = useState<WorkLog[]>([]); const [error, setError] = useState(''); const [editing, setEditing] = useState<WorkLog | null>(null);
  useEffect(() => { if (worker) api.getWorkLogs(worker.id).then(setLogs).catch(e => setError(e.message)); }, [worker]);
  async function remove(id: string) { if (!worker || !window.confirm(t('deleteConfirm'))) return; try { await api.deleteWorkLog(worker.id, id); setLogs(current => current.filter(log => log.id !== id)); } catch (e) { setError(e instanceof Error ? e.message : t('errorOccurred')); } }
  async function saveEdit(values: Record<string, unknown>) { if (!worker || !editing) return; try { const updated = await api.updateWorkLog(worker.id, editing.id, values); setLogs(current => current.map(log => log.id === updated.id ? updated : log)); setEditing(null); } catch (e) { setError(e instanceof Error ? e.message : t('errorOccurred')); } }
  return <main className="page"><PageHeading title={t('history')} detail={t('historyIntro')} />{error && <ErrorNotice text={error} />}{editing && <EditWorkLog log={editing} onSave={saveEdit} onCancel={() => setEditing(null)} />}<div className="record-list">{logs.map(log => <WorkLogCard key={log.id} log={log} onEdit={setEditing} onDelete={remove} />)}{!logs.length && !error && <EmptyState />}</div></main>;
}

function EditWorkLog({ log, onSave, onCancel }: { log: WorkLog; onSave: (values: Record<string, unknown>) => Promise<void>; onCancel: () => void }) {
  const { t } = useLanguage(); const [date, setDate] = useState(log.workDate.slice(0, 10)); const [hours, setHours] = useState(String(log.hoursWorked)); const [wage, setWage] = useState(String(log.dailyWage)); const [overtime, setOvertime] = useState(String(log.overtimeHours)); const [rate, setRate] = useState(String(log.overtimeRate)); const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent) { event.preventDefault(); setSaving(true); await onSave({ workDate: date, hoursWorked: Number(hours), dailyWage: Number(wage), overtimeHours: Number(overtime), overtimeRate: Number(rate) }); setSaving(false); }
  return <form className="panel edit-panel" onSubmit={submit}><h2>{t('edit')} · {date}</h2><FormField label={t('workDate')}><input className="form-input" type="date" value={date} onChange={e => setDate(e.target.value)} /></FormField><FormField label={t('hoursWorked')}><input className="form-input" type="number" min="0.25" max="24" step="0.25" value={hours} onChange={e => setHours(e.target.value)} /></FormField><FormField label={t('dailyWage')}><input className="form-input" type="number" min="1" value={wage} onChange={e => setWage(e.target.value)} /></FormField><FormField label={t('overtime')}><input className="form-input" type="number" min="0" step="0.25" value={overtime} onChange={e => setOvertime(e.target.value)} /></FormField><FormField label={t('overtimeRate')}><input className="form-input" type="number" min="0" value={rate} onChange={e => setRate(e.target.value)} /></FormField><div className="edit-actions"><button type="button" className="secondary-button" onClick={onCancel}>{t('cancel')}</button><button className="primary-button" disabled={saving}>{saving ? '…' : t('save')}</button></div></form>;
}
function FormField({ label, children }: { label: string; children: ReactNode }) { return <label className="form-field">{label}{children}</label>; }
function Payments() {
  const { t } = useLanguage(); const { worker } = useWorker(); const [items, setItems] = useState<Payment[]>([]); const [error, setError] = useState('');
  useEffect(() => { if (worker) api.getPayments(worker.id).then(setItems).catch(e => setError(e.message)); }, [worker]);
  return <main className="page"><PageHeading title={t('payments')} detail={t('paymentsIntro')} /><details className="manual-details" open><summary>{t('addPayment')}</summary><ManualEntryForm onSaved={() => worker && api.getPayments(worker.id).then(setItems)} /></details>{error && <ErrorNotice text={error} />}<div className="record-list">{items.map(payment => <PaymentCard key={payment.id} payment={payment} />)}{!items.length && !error && <EmptyState />}</div></main>;
}
function Settings() {
  const { t } = useLanguage(); const { worker, clearWorker } = useWorker();
  return <main className="page"><PageHeading title={t('settings')} detail={t('settingsIntro')} /><section className="panel settings-panel"><h2>{t('profile')}</h2><p className="profile-name">{worker?.name}</p><LanguageSelector /><div className="privacy-note"><strong>{t('recordStatusTitle')}</strong><p>{t('recordStatusDetail')}</p></div><button className="secondary-button" onClick={clearWorker}>{t('switchProfile')}</button></section><p className="version-note">KooliKatha · prototype</p></main>;
}
function EmptyState() { const { t } = useLanguage(); return <div className="empty-state"><span>▤</span><p>{t('noRecords')}</p></div>; }
function Loading() { return <div className="empty-state"><p>Loading…</p></div>; }
function ErrorNotice({ text }: { text: string }) { return <div className="error-notice" role="alert">{text}</div>; }
function money(n: number) { return `₹${n.toLocaleString('en-IN')}`; }
export default App;
