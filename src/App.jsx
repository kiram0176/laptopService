import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  getAllServices, getService, createService, updateService,
  deleteService, getStats, exportJSON, importJSON, exportCSV,
  subscribeToServices, computeStats,
} from './db';
import { isFirebaseConfigured } from './firebase';
import { sendWA, WA_CONFIG } from './whatsapp';
import {
  backupToDrive, restoreFromDrive, isDriveConfigured,
  startAutoBackup, stopAutoBackup, isAutoBackupEnabled,
  getLastBackupTime, getLastBackupStatus, onAutoBackupStatus,
  initAutoBackup, AUTO_BACKUP_INTERVAL_MS,
} from './backup';
import { generateExcelReport, generatePDFReport, getAvailableMonths, monthLabel } from './reports';
import { getJobIdConfig, generateJobId } from './jobid';
import { watchAuthState, getAccount, isSubscriptionActive, logOut } from './auth';
import { initBackButton, removeBackButton } from './backButton';
import AuthScreen           from './screens/AuthScreen';
import SubscriptionBlocked  from './screens/SubscriptionBlocked';
import AdminPanel           from './screens/AdminPanel';
import ProfileSettings      from './screens/ProfileSettings';

const uid_   = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const today  = () => new Date().toISOString().split('T')[0];
const fmt    = (n) => Number(n || 0).toLocaleString('en-IN');

const PROVIDER_LABELS = {
  wame:    { label: 'wa.me link',     color: '#25D366' },
  meta:    { label: 'Meta Cloud API', color: '#0084ff' },
  twilio:  { label: 'Twilio BSP',     color: '#F22F46' },
  aisensy: { label: 'AiSensy BSP',    color: '#7B2FF7' },
  wati:    { label: 'WATI BSP',       color: '#00BFA5' },
};

// ── Shared UI ─────────────────────────────────────────────────────────────────
function Badge({ status }) {
  const map = {
    received:      ['badge badge-received',    'Received'],
    'in-progress': ['badge badge-in-progress', 'In Progress'],
    completed:     ['badge badge-completed',   'Completed'],
    delivered:     ['badge badge-delivered',   'Delivered'],
  };
  const [cls, label] = map[status] || map.received;
  return <span className={cls}>{label}</span>;
}

function ProviderTag() {
  const info = PROVIDER_LABELS[WA_CONFIG.provider] || { label: WA_CONFIG.provider, color: '#888' };
  return (
    <span style={{
      fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 20,
      background: info.color + '18', color: info.color, border: `1px solid ${info.color}44`,
    }}>{info.label}</span>
  );
}

function Toast({ msg }) {
  return <div className={`toast${msg ? ' show' : ''}`}>{msg}</div>;
}

function WAButton({ uid, svc, type, isSent, toast }) {
  const [busy, setBusy] = useState(false);
  const label = type === 'intake' ? 'Send intake message' : 'Send ready for pickup';

  const handle = async () => {
    setBusy(true);
    try {
      await sendWA(svc, type);
      const field = type === 'intake' ? 'wa_intake_sent' : 'wa_ready_sent';
      await updateService(uid, svc.id, { [field]: 1 });
      toast(WA_CONFIG.provider === 'wame' ? 'Opening WhatsApp…' : '✅ Message sent!');
    } catch (e) {
      toast('Error: ' + e.message);
    }
    setBusy(false);
  };

  return (
    <div className="wa-row">
      <button className="btn btn-wa" onClick={handle} disabled={busy}>
        <i className="ti ti-brand-whatsapp" aria-hidden="true" />
        {busy ? 'Sending…' : label}
      </button>
      {isSent ? <span className="sent-tag">✓ Sent</span> : null}
    </div>
  );
}

// ── HomeScreen ─────────────────────────────────────────────────────────────────
function HomeScreen({ uid, onAdd, onOpen, onOpenProfile, toast }) {
  const [services, setServices] = useState([]);
  const [stats,    setStats]    = useState(null);
  const [loading,  setLoading]  = useState(true);
  const [fireErr,  setFireErr]  = useState(null);
  const [tab,      setTab]      = useState(0);
  const fbError = !isFirebaseConfigured();

  useEffect(() => {
    if (fbError) { setLoading(false); return; }
    const unsub = subscribeToServices(
      uid,
      svcs => { setServices(svcs); setStats(computeStats(svcs)); setLoading(false); },
      err  => { setLoading(false); setFireErr(err.code + ': ' + err.message); }
    );
    return () => unsub();
  }, [uid]);

  return (
    <>
      <div className="header">
        <i className="ti ti-device-laptop" style={{ fontSize: 22, color: 'var(--accent)' }} aria-hidden="true" />
        <h2 onClick={onOpenProfile} style={{ cursor: 'pointer' }}>LapService</h2>
        <ProviderTag />
        <button className="header-action" onClick={onAdd}>+ New</button>
      </div>

      {fbError && (
        <div style={{ margin: '12px 12px 0', background: '#FFF3CD', border: '1px solid #FFEEBA', borderRadius: 10, padding: '10px 14px' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#856404', marginBottom: 4 }}>⚠️ Firebase not configured</div>
        </div>
      )}
      {fireErr && (
        <div style={{ margin: '12px 12px 0', background: '#FDECEA', border: '1px solid #F5C6CB', borderRadius: 10, padding: '12px 14px' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#A32D2D', marginBottom: 6 }}>⚠️ Firebase connection failed</div>
          <div style={{ fontSize: 12, color: '#A32D2D', lineHeight: 1.5 }}>{fireErr}</div>
        </div>
      )}

      {tab === 0 ? (
        <div className="scroll-area" style={{ paddingBottom: 70, paddingTop: 12 }}>
          {stats && (
            <div className="stat-grid">
              <div className="stat-card">
                <div className="stat-label">Total services</div>
                <div className="stat-val">{stats.total}</div>
                <div className="stat-sub">
                  {(stats.byStatus.find(s => s.status === 'received')?.c || 0) +
                   (stats.byStatus.find(s => s.status === 'in-progress')?.c || 0)} pending
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Total revenue</div>
                <div className="stat-val" style={{ fontSize: 18 }}>₹{fmt(stats.revenue)}</div>
                <div className="stat-sub">all time</div>
              </div>
            </div>
          )}

          <div className="section-title">
            Service history
            {!loading && !fbError && <span style={{ fontSize: 10, color: '#1D9E75', marginLeft: 6, fontWeight: 600 }}>● live</span>}
          </div>
          {loading && !fireErr && <div className="loading">Connecting to Firebase…</div>}
          {!loading && services.length === 0 && !fbError && (
            <div className="empty-state">
              <i className="ti ti-tool" aria-hidden="true" />
              <p>No service entries yet.<br />Tap "+ New" to add one.</p>
            </div>
          )}
          {services.map(s => (
            <div className="card service-item" key={s.id} onClick={() => onOpen(s.id)}>
              <div className="si-top">
                <div>
                  <div className="si-name">
                    {s.jobId && <span style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 600, marginRight: 6 }}>{s.jobId}</span>}
                    {s.name}
                  </div>
                  <div className="si-model">{s.deviceType ? s.deviceType + ' · ' : ''}{s.brand} {s.model}</div>
                </div>
                <Badge status={s.status} />
              </div>
              <div className="si-issue">{s.issue.substring(0, 70)}{s.issue.length > 70 ? '…' : ''}</div>
              <div className="si-bottom">
                <span className="si-date">
                  <i className="ti ti-calendar" style={{ fontSize: 12, verticalAlign: -1, marginRight: 3 }} aria-hidden="true" />
                  {s.date}
                </span>
                <span className="si-amount">₹{fmt(s.final > 0 ? s.final : s.estimate)}</span>
              </div>
            </div>
          ))}
        </div>
      ) : tab === 1 ? (
        <SummaryTab uid={uid} stats={stats} services={services} loading={loading} fbError={fbError} toast={toast} />
      ) : (
        <BackupTab uid={uid} toast={toast} />
      )}

      <nav className="bottom-nav">
        <button className={`nav-item${tab === 0 ? ' active' : ''}`} onClick={() => setTab(0)}>
          <i className="ti ti-clipboard-list" aria-hidden="true" /><span>Services</span>
        </button>
        <button className={`nav-item${tab === 1 ? ' active' : ''}`} onClick={() => setTab(1)}>
          <i className="ti ti-chart-bar" aria-hidden="true" /><span>Summary</span>
        </button>
        <button className={`nav-item${tab === 2 ? ' active' : ''}`} onClick={() => setTab(2)}>
          <i className="ti ti-cloud-upload" aria-hidden="true" /><span>Backup</span>
        </button>
      </nav>
    </>
  );
}

// ── SummaryTab ────────────────────────────────────────────────────────────────
function SummaryTab({ uid, stats, services, loading, fbError, toast }) {
  const [selMonth, setSelMonth] = useState(null);
  const months = getAvailableMonths(services);
  const activeMonth = selMonth || months[0] || today().slice(0, 7);

  const shopProfile = (() => {
    try { return JSON.parse(localStorage.getItem('shopProfile') || '{}'); } catch { return {}; }
  })();

  const [exportBusy, setExportBusy] = useState('');

  const handleExcel = async () => {
    setExportBusy('excel');
    try { await generateExcelReport(services, activeMonth, shopProfile); toast('Excel report ready!'); }
    catch (e) { toast('Error: ' + e.message); }
    setExportBusy('');
  };
  const handlePDF = async () => {
    setExportBusy('pdf');
    try { await generatePDFReport(services, activeMonth, shopProfile); toast('PDF report ready!'); }
    catch (e) { toast('Error: ' + e.message); }
    setExportBusy('');
  };

  if (fbError) return (
    <div className="scroll-area" style={{ paddingBottom: 70, paddingTop: 40, textAlign: 'center', color: '#856404' }}>
      <i className="ti ti-alert-triangle" style={{ fontSize: 36 }} aria-hidden="true" />
      <p style={{ marginTop: 12, fontSize: 14 }}>Configure Firebase first to see summary.</p>
    </div>
  );
  if (loading) return <div className="loading">Loading summary…</div>;
  if (!stats)  return <div className="loading">No data yet.</div>;
  return (
    <div className="scroll-area" style={{ paddingBottom: 70, paddingTop: 12 }}>
      <div className="stat-grid">
        <div className="stat-card"><div className="stat-label">This month</div><div className="stat-val">{stats.monthTotal}</div><div className="stat-sub">services</div></div>
        <div className="stat-card"><div className="stat-label">Month revenue</div><div className="stat-val" style={{ fontSize: 18 }}>₹{fmt(stats.monthRev)}</div></div>
      </div>
      <div className="stat-grid">
        <div className="stat-card"><div className="stat-label">All time</div><div className="stat-val">{stats.total}</div></div>
        <div className="stat-card"><div className="stat-label">Total revenue</div><div className="stat-val" style={{ fontSize: 18 }}>₹{fmt(stats.revenue)}</div></div>
      </div>

      {months.length > 0 && (
        <>
          <div className="section-title">Download report</div>
          <div className="card">
            <div className="form-group">
              <label className="form-label">Select month</label>
              <select value={activeMonth} onChange={e => setSelMonth(e.target.value)}>
                {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary" onClick={handleExcel} disabled={!!exportBusy} style={{ flex: 1 }}>
                <i className="ti ti-file-spreadsheet" aria-hidden="true" /> {exportBusy === 'excel' ? 'Preparing…' : 'Excel'}
              </button>
              <button className="btn btn-secondary" onClick={handlePDF} disabled={!!exportBusy} style={{ flex: 1 }}>
                <i className="ti ti-file-type-pdf" aria-hidden="true" /> {exportBusy === 'pdf' ? 'Preparing…' : 'PDF'}
              </button>
            </div>
          </div>
        </>
      )}

      <div className="section-title">By status</div>
      <div className="card">
        {['received','in-progress','completed','delivered'].map(st => (
          <div className="detail-row" key={st}>
            <Badge status={st} />
            <span className="detail-val">{stats.byStatus.find(s => s.status === st)?.c || 0} entries</span>
          </div>
        ))}
      </div>
      {stats.byType.length > 0 && <>
        <div className="section-title">Top service types</div>
        <div className="card">
          {stats.byType.map(t => (
            <div className="detail-row" key={t.type}>
              <span className="detail-key">{t.type}</span>
              <span className="detail-val">{t.c} jobs</span>
            </div>
          ))}
        </div>
      </>}
    </div>
  );
}

// ── BackupTab ─────────────────────────────────────────────────────────────────
function BackupTab({ uid, toast }) {
  const [busy,       setBusy]       = useState('');
  const [autoOn,     setAutoOn]     = useState(isAutoBackupEnabled);
  const [lastTime,   setLastTime]   = useState(getLastBackupTime);
  const [lastStatus, setLastStatus] = useState(getLastBackupStatus);
  const [countdown,  setCountdown]  = useState('');
  const fileRef     = useRef();
  const intervalMin = AUTO_BACKUP_INTERVAL_MS / 60000;

  useEffect(() => {
    onAutoBackupStatus(({ time, status }) => { setLastTime(time); setLastStatus(status); });
  }, []);

  useEffect(() => {
    if (!autoOn) { setCountdown(''); return; }
    const tick = () => {
      const last = localStorage.getItem('lastBackupTime');
      if (!last) { setCountdown(''); return; }
      const remaining = Math.max(0, AUTO_BACKUP_INTERVAL_MS - (Date.now() - new Date(lastTime).getTime()));
      const mins = Math.floor(remaining / 60000);
      const secs = Math.floor((remaining % 60000) / 1000);
      setCountdown(`Next backup in ${mins}:${String(secs).padStart(2, '0')}`);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [autoOn, lastTime]);

  const handleToggleAuto = () => {
    if (!isDriveConfigured()) { toast('Set up Google Drive first. See backup.js for instructions.'); return; }
    if (autoOn) { stopAutoBackup(); setAutoOn(false); toast('Auto-backup stopped'); }
    else { startAutoBackup(() => exportJSON(uid)); setAutoOn(true); toast(`Auto-backup started — every ${intervalMin} minutes`); }
  };

  const downloadFile = (content, filename, mime) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = filename; a.click(); URL.revokeObjectURL(a.href);
  };

  const handleManualDrive = async () => {
    if (!isDriveConfigured()) { toast('Google Drive not configured. See backup.js.'); return; }
    setBusy('drive');
    try {
      const result = await backupToDrive(await exportJSON(uid));
      setLastTime(getLastBackupTime()); setLastStatus('ok');
      toast(result.isUpdate ? '✅ Drive backup updated!' : '✅ Backup saved to Drive!');
    } catch (e) { toast('Drive error: ' + e.message); }
    setBusy('');
  };

  const handleRestoreDrive = async () => {
    if (!isDriveConfigured()) { toast('Google Drive not configured.'); return; }
    if (!window.confirm('Merge Drive backup into current data?')) return;
    setBusy('restore-drive');
    try { const { json } = await restoreFromDrive(); await importJSON(uid, json); toast('✅ Restored from Drive!'); }
    catch (e) { toast('Restore error: ' + e.message); }
    setBusy('');
  };

  const handleExportJSON = async () => {
    setBusy('json');
    downloadFile(await exportJSON(uid), `lapservice-backup-${today()}.json`, 'application/json');
    setBusy(''); toast('JSON backup downloaded!');
  };

  const handleExportCSV = async () => {
    setBusy('csv');
    downloadFile(await exportCSV(uid), `lapservice-export-${today()}.csv`, 'text/csv');
    setBusy(''); toast('CSV exported!');
  };

  const handleRestoreFile = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    if (!window.confirm('Merge this backup into current data?')) return;
    setBusy('restore-file');
    try { await importJSON(uid, await file.text()); toast('✅ Restored!'); }
    catch (err) { toast('Restore failed: ' + err.message); }
    setBusy(''); e.target.value = '';
  };

  return (
    <div className="scroll-area" style={{ paddingBottom: 70, paddingTop: 12 }}>
      <div className="section-title">Auto-backup every {intervalMin} minutes</div>
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 500 }}>Auto-backup to Google Drive</div>
            <div style={{ fontSize: 12, color: 'var(--text-sec)', marginTop: 2 }}>Saves silently every {intervalMin} min while app is open</div>
          </div>
          <div onClick={handleToggleAuto} style={{ width: 48, height: 26, borderRadius: 13, cursor: 'pointer', background: autoOn ? '#1D9E75' : '#ccc', position: 'relative', transition: 'background .2s', flexShrink: 0 }}>
            <div style={{ width: 22, height: 22, borderRadius: '50%', background: '#fff', position: 'absolute', top: 2, left: autoOn ? 24 : 2, transition: 'left .2s', boxShadow: '0 1px 3px rgba(0,0,0,.2)' }} />
          </div>
        </div>
        {lastTime && (
          <div style={{ background: lastStatus === 'ok' ? '#E1F5EE' : '#FDECEA', border: `1px solid ${lastStatus === 'ok' ? '#9FE1CB' : '#F5C6CB'}`, borderRadius: 8, padding: '8px 12px', marginBottom: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: lastStatus === 'ok' ? '#0F6E56' : '#A32D2D' }}>{lastStatus === 'ok' ? '✅ Last backup successful' : '❌ Last backup failed'}</div>
            <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 2 }}>{lastTime}</div>
            {autoOn && countdown && <div style={{ fontSize: 11, color: '#1D9E75', marginTop: 3 }}>{countdown}</div>}
          </div>
        )}
        <button className="btn btn-primary" onClick={handleManualDrive} disabled={!!busy} style={{ marginBottom: 8 }}>
          <i className="ti ti-brand-google-drive" aria-hidden="true" />
          {busy === 'drive' ? 'Backing up…' : 'Backup now to Google Drive'}
        </button>
        <button className="btn btn-secondary" onClick={handleRestoreDrive} disabled={!!busy}>
          <i className="ti ti-cloud-download" aria-hidden="true" />
          {busy === 'restore-drive' ? 'Restoring…' : 'Restore from Google Drive'}
        </button>
        {!isDriveConfigured() && <p style={{ fontSize: 11, color: '#e67e22', marginTop: 10 }}>⚠️ Google Client ID not set. Open <code>src/backup.js</code> and add your Client ID.</p>}
      </div>

      <div className="section-title">Manual file backup</div>
      <div className="card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button className="btn btn-primary" onClick={handleExportJSON} disabled={!!busy}>
            <i className="ti ti-file-download" aria-hidden="true" />{busy === 'json' ? 'Exporting…' : 'Export backup (.json)'}
          </button>
          <button className="btn btn-secondary" onClick={handleExportCSV} disabled={!!busy}>
            <i className="ti ti-table-export" aria-hidden="true" />{busy === 'csv' ? 'Exporting…' : 'Export to Excel (.csv)'}
          </button>
        </div>
      </div>

      <div className="section-title">Restore from file</div>
      <div className="card">
        <input ref={fileRef} type="file" accept=".json" onChange={handleRestoreFile} style={{ display: 'none' }} />
        <button className="btn btn-secondary" onClick={() => fileRef.current.click()} disabled={!!busy}>
          <i className="ti ti-file-upload" aria-hidden="true" />{busy === 'restore-file' ? 'Restoring…' : 'Restore from .json file'}
        </button>
      </div>
    </div>
  );
}

// ── AddScreen ─────────────────────────────────────────────────────────────────
function AddScreen({ uid, onBack, onSaved, toast }) {
  const [allServices, setAllServices] = useState([]);
  const [jobIdCfg]    = useState(getJobIdConfig());
  const [form, setForm] = useState({
    name: '', phone: '', deviceType: '', brand: '', model: '', serial: '',
    issue: '', type: 'Hardware repair', otherDesc: '', estimate: '', notes: '', date: today(),
  });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    const unsub = subscribeToServices(uid, svcs => setAllServices(svcs));
    return () => unsub();
  }, [uid]);

  const nextJobId = generateJobId(allServices, jobIdCfg);

  const handleSave = async () => {
    if (!form.name || !form.phone || !form.brand || !form.issue) {
      toast('Please fill name, phone, brand & issue'); return;
    }
    if (form.type === 'Other' && !form.otherDesc.trim()) {
      toast('Please describe the service type'); return;
    }
    setSaving(true);
    const jobId = generateJobId(allServices, jobIdCfg);
    const svc = { id: uid_(), jobId, ...form, phone: '+91' + form.phone, estimate: parseFloat(form.estimate) || 0, final: 0, status: 'received' };
    await createService(uid, svc);
    try {
      await sendWA(svc, 'intake');
      await updateService(uid, svc.id, { wa_intake_sent: 1 });
      toast(WA_CONFIG.provider === 'wame' ? 'Saved! Opening WhatsApp…' : 'Saved! Intake message sent.');
    } catch (e) {
      toast('Saved! (WA: ' + e.message + ')');
    }
    setSaving(false);
    onSaved();
  };

  const types = ['Hardware repair','Software / OS fix','Screen replacement','Battery replacement','Keyboard replacement','Motherboard service','Data recovery','Cleaning / Maintenance','Other'];

  return (
    <>
      <div className="header">
        <button className="header-back" onClick={onBack}><i className="ti ti-arrow-left" aria-hidden="true" /></button>
        <h2>New service entry</h2>
      </div>
      <div className="scroll-area" style={{ paddingBottom: 24, paddingTop: 12 }}>

        <div className="card" style={{ margin: '0 0 10px', background: '#E1F5EE', border: '1px solid #9FE1CB' }}>
          <div style={{ fontSize: 11, color: '#0F6E56', fontWeight: 600, marginBottom: 2 }}>Job ID (auto-generated)</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#0F6E56', letterSpacing: 1 }}>{nextJobId}</div>
          <div style={{ fontSize: 11, color: '#0F6E56', marginTop: 4 }}>Configure prefix in Profile → Job ID settings</div>
        </div>

        <div className="card" style={{ margin: '0 0 10px' }}>
          <div className="section-title" style={{ padding: 0, marginBottom: 12 }}>Customer details</div>
          <div className="form-group"><label className="form-label">Customer name *</label><input value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Ravi Kumar" /></div>
          <div className="form-group">
            <label className="form-label">WhatsApp number *</label>
            <div className="phone-input-wrap">
              <span className="phone-prefix">+91</span>
              <input
                type="tel" value={form.phone}
                onChange={e => set('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="98765 43210" maxLength={10}
              />
            </div>
          </div>
        </div>

        <div className="card" style={{ margin: '0 0 10px' }}>
          <div className="section-title" style={{ padding: 0, marginBottom: 12 }}>Device details</div>
          <div className="form-group"><label className="form-label">Device type</label><input value={form.deviceType} onChange={e => set('deviceType', e.target.value)} placeholder="Laptop, Desktop, Printer…" /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Device brand *</label><input value={form.brand} onChange={e => set('brand', e.target.value)} placeholder="Dell, HP…" /></div>
            <div className="form-group"><label className="form-label">Device model</label><input value={form.model} onChange={e => set('model', e.target.value)} placeholder="Inspiron 15" /></div>
          </div>
          <div className="form-group"><label className="form-label">Serial / Tag no.</label><input value={form.serial} onChange={e => set('serial', e.target.value)} placeholder="Optional" /></div>
        </div>

        <div className="card" style={{ margin: '0 0 10px' }}>
          <div className="section-title" style={{ padding: 0, marginBottom: 12 }}>Issue & service details</div>
          <div className="form-group"><label className="form-label">Issue reported *</label><textarea value={form.issue} onChange={e => set('issue', e.target.value)} placeholder="Describe the problem…" rows={3} /></div>
          <div className="form-group"><label className="form-label">Service type</label>
            <select value={form.type} onChange={e => set('type', e.target.value)}>
              {types.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          {form.type === 'Other' && (
            <div className="form-group">
              <label className="form-label">Describe service type *</label>
              <input
                value={form.otherDesc}
                onChange={e => set('otherDesc', e.target.value)}
                placeholder="e.g. Virus removal, BIOS update, Port repair…"
              />
            </div>
          )}
          <div className="form-row">
            <div className="form-group"><label className="form-label">Estimated amount (₹)</label><input type="number" value={form.estimate} onChange={e => set('estimate', e.target.value)} placeholder="0" /></div>
            <div className="form-group"><label className="form-label">Received date</label><input type="date" value={form.date} onChange={e => set('date', e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Technician notes</label><textarea value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Internal notes…" rows={2} /></div>
        </div>
        <button className="btn btn-primary" onClick={handleSave} disabled={saving} style={{ marginBottom: 10 }}>
          <i className="ti ti-device-floppy" aria-hidden="true" /> {saving ? 'Saving…' : 'Save & send intake message'}
        </button>
        <button className="btn btn-secondary" onClick={onBack}>Cancel</button>
      </div>
    </>
  );
}

// ── DetailScreen ──────────────────────────────────────────────────────────────
function DetailScreen({ uid, id, onBack, onDeleted, toast }) {
  const [svc,         setSvc]        = useState(null);
  const [finalAmt,    setFinalAmt]   = useState('');
  const [parts,       setParts]      = useState('');
  const [workDone,    setWorkDone]   = useState('');
  const [issue,       setIssue]      = useState('');
  const [serviceType, setServiceType]= useState('');
  const [otherDesc,   setOtherDesc]  = useState('');
  const [phone,       setPhone]      = useState(''); // editable phone (digits only, no +91)

  const types = ['Hardware repair','Software / OS fix','Screen replacement','Battery replacement','Keyboard replacement','Motherboard service','Data recovery','Cleaning / Maintenance','Other'];

  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    const unsub = subscribeToServices(uid, services => {
      const found = services.find(s => s.id === id);
      if (found) {
        setSvc(found);
        setFinalAmt(prev   => prev === '' ? (found.final > 0 ? String(found.final) : '') : prev);
        setParts(prev      => prev === '' ? (found.partsReplaced || '') : prev);
        setWorkDone(prev   => prev === '' ? (found.workDone || '') : prev);
        setIssue(prev      => prev === '' ? (found.issue || '') : prev);
        setServiceType(prev=> prev === '' ? (found.type || 'Hardware repair') : prev);
        setOtherDesc(prev  => prev === '' ? (found.otherDesc || '') : prev);
        setPhone(prev      => prev === '' ? ((found.phone || '').replace('+91', '')) : prev);
      }
    });
    return () => unsub();
  }, [uid, id]);

  const patch = async (fields) => { await updateService(uid, id, fields); };

  const handleSaveIssue = async () => {
    if (!phone || phone.length < 10) { toast('Please enter a valid 10-digit phone number'); return; }
    await patch({
      issue,
      type: serviceType,
      otherDesc: serviceType === 'Other' ? otherDesc : '',
      phone: '+91' + phone,
    });
    toast('Details updated!');
  };

  const handleFinal  = async () => {
    await patch({ final: parseFloat(finalAmt) || 0, partsReplaced: parts, workDone: workDone });
    toast('Updated!');
  };
  const handleStatus = async (e) => { await patch({ status: e.target.value }); toast('Status updated!'); };
  const handleDelete = async () => {
    if (!window.confirm('Delete this service entry?')) return;
    await deleteService(uid, id); toast('Entry deleted'); onDeleted();
  };

  if (!svc) return <div className="loading">Loading…</div>;

  return (
    <>
      <div className="header">
        <button className="header-back" onClick={onBack}><i className="ti ti-arrow-left" aria-hidden="true" /></button>
        <h2 style={{ fontSize: 15 }}>{svc.name}</h2>
        <ProviderTag />
      </div>
      <div className="scroll-area" style={{ paddingBottom: 24 }}>
        <div style={{ padding: '12px 16px 6px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {svc.jobId && (
            <span style={{ fontSize: 13, fontWeight: 700, color: '#0F6E56', background: '#E1F5EE', border: '1px solid #9FE1CB', borderRadius: 8, padding: '2px 10px' }}>
              {svc.jobId}
            </span>
          )}
          <Badge status={svc.status} />
          <span style={{ fontSize: 12, color: 'var(--text-hint)' }}>{svc.date}</span>
        </div>

        <div className="card">
          <div className="section-title" style={{ padding: 0, marginBottom: 10 }}>Customer</div>
          <div className="detail-row"><span className="detail-key">Name</span><span className="detail-val">{svc.name}</span></div>
          <div className="form-group" style={{ marginBottom: 0, marginTop: 8 }}>
            <label className="form-label">WhatsApp number</label>
            <div className="phone-input-wrap">
              <span className="phone-prefix">+91</span>
              <input
                type="tel" value={phone}
                onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="98765 43210" maxLength={10}
              />
            </div>
          </div>
          <div className="detail-row" style={{ marginTop: 8 }}><span className="detail-key">Device</span><span className="detail-val">{svc.deviceType ? svc.deviceType + ' · ' : ''}{svc.brand} {svc.model}</span></div>
          {svc.serial && <div className="detail-row"><span className="detail-key">Serial</span><span className="detail-val">{svc.serial}</span></div>}
        </div>

        <div className="card">
          <div className="section-title" style={{ padding: 0, marginBottom: 10 }}>Issue & service details</div>

          <div className="form-group">
            <label className="form-label">Service type</label>
            <select value={serviceType} onChange={e => setServiceType(e.target.value)}>
              {types.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>

          {serviceType === 'Other' && (
            <div className="form-group">
              <label className="form-label">Describe service type *</label>
              <input
                value={otherDesc}
                onChange={e => setOtherDesc(e.target.value)}
                placeholder="e.g. Virus removal, BIOS update…"
              />
            </div>
          )}

          <div className="form-group">
            <label className="form-label">Issue reported</label>
            <textarea
              rows={3} value={issue}
              onChange={e => setIssue(e.target.value)}
              placeholder="Describe the problem…"
            />
          </div>

          {svc.notes && (
            <div style={{ paddingTop: 4, marginBottom: 8 }}>
              <div style={{ fontSize: 12, color: 'var(--text-sec)', marginBottom: 4 }}>Technician notes</div>
              <div style={{ fontSize: 13, color: 'var(--text-sec)', lineHeight: 1.5 }}>{svc.notes}</div>
            </div>
          )}

          <button className="btn btn-primary" onClick={handleSaveIssue}>
            <i className="ti ti-check" aria-hidden="true" /> Save changes
          </button>
        </div>

        <div className="card">
          <div className="section-title" style={{ padding: 0, marginBottom: 10 }}>Work done & parts replaced</div>
          <div className="form-group">
            <label className="form-label">Work done</label>
            <textarea rows={2} value={workDone} onChange={e => setWorkDone(e.target.value)} placeholder="e.g. Replaced thermal paste, cleaned fan" />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Parts replaced</label>
            <textarea rows={2} value={parts} onChange={e => setParts(e.target.value)} placeholder="e.g. Battery, Keyboard" />
          </div>
        </div>

        <div className="card">
          <div className="section-title" style={{ padding: 0, marginBottom: 6 }}>Service amount</div>
          <div className="amount-big">₹{fmt(svc.final > 0 ? svc.final : svc.estimate)}</div>
          <div style={{ fontSize: 12, color: 'var(--text-hint)', marginBottom: 12 }}>{svc.final > 0 ? 'Final' : 'Estimated'} · Est. ₹{fmt(svc.estimate)}</div>
          <div className="form-group" style={{ marginBottom: 8 }}>
            <label className="form-label">Update final amount (₹)</label>
            <input type="number" value={finalAmt} onChange={e => setFinalAmt(e.target.value)} placeholder="Enter final amount" />
          </div>
          <button className="btn btn-primary" onClick={handleFinal}><i className="ti ti-check" aria-hidden="true" /> Save updates</button>
        </div>

        <div className="card">
          <div className="section-title" style={{ padding: 0, marginBottom: 8 }}>Update status</div>
          <select value={svc.status} onChange={handleStatus}>
            <option value="received">Received</option>
            <option value="in-progress">In progress</option>
            <option value="completed">Completed</option>
            <option value="delivered">Delivered</option>
          </select>
        </div>

        <div className="section-title" style={{ marginTop: 4 }}>WhatsApp messages</div>
        <div style={{ padding: '0 12px', display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
          <WAButton uid={uid} svc={svc} type="intake" isSent={svc.wa_intake_sent === 1} toast={toast} />
          <WAButton uid={uid} svc={svc} type="ready"  isSent={svc.wa_ready_sent  === 1} toast={toast} />
        </div>

        <div style={{ padding: '0 12px' }}>
          <button className="btn btn-danger" onClick={handleDelete}><i className="ti ti-trash" aria-hidden="true" /> Delete entry</button>
        </div>
      </div>
    </>
  );
}

// ── App root ──────────────────────────────────────────────────────────────────
export default function App() {
  const [authState, setAuthState] = useState('loading'); // loading | out | in
  const [user,       setUser]      = useState(null);
  const [account,    setAccount]   = useState(null);
  const [screen,     setScreen]    = useState('home'); // home | add | detail | profile | admin
  const [selectedId, setSelectedId]= useState(null);
  const [toastMsg,   setToastMsg]  = useState('');
  const [exitToast,  setExitToast] = useState('');

  const toast = (msg) => { setToastMsg(msg); setTimeout(() => setToastMsg(''), 2800); };

  const reloadAccount = useCallback(async () => {
    if (!user) return;
    const acc = await getAccount(user.uid);
    setAccount(acc);
  }, [user]);

  // Watch Firebase auth state
  useEffect(() => {
    if (!isFirebaseConfigured()) { setAuthState('out'); return; }
    const unsub = watchAuthState(async (u) => {
      setUser(u);
      if (u) {
        const acc = await getAccount(u.uid);
        setAccount(acc);
        setAuthState('in');
      } else {
        setAccount(null);
        setAuthState('out');
      }
    });
    return () => unsub();
  }, []);

  // Resume auto-backup (scoped to logged in user)
  useEffect(() => {
    if (user) initAutoBackup(() => exportJSON(user.uid));
  }, [user]);

  // Hardware back button handling
  useEffect(() => {
    const goBack = () => {
      if (screen === 'add' || screen === 'detail' || screen === 'admin') { setScreen('home'); return true; }
      if (screen === 'profile') { setScreen('home'); return true; }
      return false; // on home — let exit-warning logic run
    };
    initBackButton(goBack, () => { setExitToast('Press back again to exit'); setTimeout(() => setExitToast(''), 2000); });
    return () => removeBackButton();
  }, [screen]);

  const handleLogout = async () => { await logOut(); setScreen('home'); };

  if (authState === 'loading') {
    return <div className="loading" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Loading…</div>;
  }

  if (authState === 'out') {
    return <AuthScreen onAuthed={() => {}} toast={toast} />;
  }

  if (!account) {
    return <div className="loading" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Setting up your account…</div>;
  }

  if (!isSubscriptionActive(account)) {
    return <SubscriptionBlocked account={account} onLoggedOut={() => setScreen('home')} />;
  }

  const uid = user.uid;

  return (
    <div style={{ maxWidth: 430, margin: '0 auto', minHeight: '100vh', background: '#fff', position: 'relative' }}>
      {screen === 'home' && (
        <div className="screen active">
          <HomeScreen
            uid={uid}
            onAdd={() => setScreen('add')}
            onOpen={id => { setSelectedId(id); setScreen('detail'); }}
            onOpenProfile={() => setScreen('profile')}
            toast={toast}
          />
        </div>
      )}
      {screen === 'add' && (
        <div className="screen active"><AddScreen uid={uid} onBack={() => setScreen('home')} onSaved={() => setScreen('home')} toast={toast} /></div>
      )}
      {screen === 'detail' && (
        <div className="screen active"><DetailScreen uid={uid} id={selectedId} onBack={() => setScreen('home')} onDeleted={() => setScreen('home')} toast={toast} /></div>
      )}
      {screen === 'profile' && (
        <div className="screen active">
          <ProfileSettings
            account={account}
            onBack={() => setScreen('home')}
            toast={toast}
            reload={reloadAccount}
            onOpenAdmin={() => setScreen('admin')}
            onLogout={handleLogout}
          />
        </div>
      )}
      {screen === 'admin' && (
        <div className="screen active"><AdminPanel onBack={() => setScreen('profile')} toast={toast} currentAccount={account} /></div>
      )}
      <Toast msg={toastMsg || exitToast} />
    </div>
  );
}
