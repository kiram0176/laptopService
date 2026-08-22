import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  getAllServices, getService, createService, updateService,
  deleteService, getStats, exportJSON, importJSON, exportCSV,
  subscribeToServices, computeStats,
  subscribeToVendors, createOutsource, subscribeToOutsource,
} from './db';
import { isFirebaseConfigured } from './firebase';
import { sendWA, WA_CONFIG } from './whatsapp';
import {
  backupToDrive, restoreFromDrive, isDriveConfigured,
  startAutoBackup, stopAutoBackup, isAutoBackupEnabled,
  getLastBackupTime, getLastBackupStatus, onAutoBackupStatus,
  initAutoBackup, AUTO_BACKUP_INTERVAL_MS,
} from './backup';
import { generateCombinedExcelReport, generateCombinedPDFReport, getAvailableMonths, monthLabel } from './reports';
import { getJobIdConfig, generateJobId } from './jobid';
import { watchAuthState, getAccount, isSubscriptionActive, logOut } from './auth';
import { initBackButton, removeBackButton } from './backButton';
import AuthScreen          from './screens/AuthScreen';
import SubscriptionBlocked from './screens/SubscriptionBlocked';
import AdminPanel          from './screens/AdminPanel';
import ProfileSettings     from './screens/ProfileSettings';
import OutsourceTab        from './screens/OutsourceScreen';
import VendorManagement    from './screens/VendorManagement';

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
function HomeScreen({ uid, account, onAdd, onOpen, onOpenProfile, onAddOutsource, toast, initialTab, onTabChange }) {
  const [services, setServices] = useState([]);
  const [outsource, setOutsource] = useState([]);
  const [stats,    setStats]    = useState(null);
  const [loading,  setLoading]  = useState(true);
  const [fireErr,  setFireErr]  = useState(null);
  const [tab,      setTab]      = useState(initialTab || 0);
  const fbError = !isFirebaseConfigured();

  const handleTabChange = (t) => { setTab(t); if (onTabChange) onTabChange(t); };

  // Check if outsource feature is enabled for this account
  // Superadmin and admin always see it; customers need it enabled
  const hasOutsource = account?.role === 'superadmin' || account?.role === 'admin' || account?.features?.outsource !== false;

  // Filter & sort state
  const [statusFilter, setStatusFilter] = useState('all');
  const [showSort,     setShowSort]     = useState(false);
  const [sortBy,       setSortBy]       = useState('date');
  const [sortDir,      setSortDir]      = useState('desc');

  useEffect(() => {
    if (fbError) { setLoading(false); return; }
    const u1 = subscribeToServices(
      uid,
      svcs => { setServices(svcs); setStats(computeStats(svcs)); setLoading(false); },
      err  => { setLoading(false); setFireErr(err.code + ': ' + err.message); }
    );
    const u2 = subscribeToOutsource(uid, entries => setOutsource(entries));
    return () => { u1(); u2(); };
  }, [uid]);

  // Filter + sort
  const filtered = services
    .filter(s => statusFilter === 'all' || s.status === statusFilter)
    .sort((a, b) => {
      const da = new Date(sortBy === 'date' ? a.date : (a.created_at?.toDate?.() || a.created_at || a.date));
      const db = new Date(sortBy === 'date' ? b.date : (b.created_at?.toDate?.() || b.created_at || b.date));
      return sortDir === 'desc' ? db - da : da - db;
    });

  const STATUS_FILTERS = ['all', 'received', 'in-progress', 'completed', 'delivered'];
  const STATUS_LABELS  = { all: 'All', received: 'Received', 'in-progress': 'In Progress', completed: 'Completed', delivered: 'Delivered' };

  return (
    <>
      <div className="header">
        <i className="ti ti-device-laptop" style={{ fontSize: 22, color: 'var(--accent)' }} aria-hidden="true" />
        <h2 onClick={onOpenProfile} style={{ cursor: 'pointer' }}>LapService</h2>
        <ProviderTag />
        <button className="header-action" onClick={tab === 1 && hasOutsource ? onAddOutsource : onAdd}>+ New</button>
      </div>

      {fbError && (
        <div style={{ margin: '12px 12px 0', background: '#FFF3CD', border: '1px solid #FFEEBA', borderRadius: 10, padding: '10px 14px' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#856404' }}>⚠️ Firebase not configured</div>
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
          {/* Filter buttons */}
          <div style={{ display: 'flex', gap: 6, padding: '0 12px 8px', overflowX: 'auto', scrollbarWidth: 'none' }}>
            {STATUS_FILTERS.map(f => (
              <button key={f} onClick={() => setStatusFilter(f)} style={{
                padding: '6px 13px', borderRadius: 20, border: '1px solid', fontSize: 11, fontWeight: 600,
                whiteSpace: 'nowrap', cursor: 'pointer', flexShrink: 0, transition: 'all .15s',
                background: statusFilter === f ? 'var(--accent)' : '#fff',
                color:      statusFilter === f ? '#fff' : '#555',
                borderColor:statusFilter === f ? 'var(--accent)' : '#ddd',
              }}>{STATUS_LABELS[f]}</button>
            ))}
            <button onClick={() => setShowSort(s => !s)} style={{
              padding: '6px 13px', borderRadius: 20, border: '1px solid', fontSize: 11, fontWeight: 600,
              whiteSpace: 'nowrap', cursor: 'pointer', flexShrink: 0,
              background:  showSort ? '#E1F5EE' : '#fff',
              color:       showSort ? 'var(--accent)' : '#555',
              borderColor: showSort ? 'var(--accent)' : '#ddd',
            }}>
              <i className="ti ti-arrows-sort" style={{ fontSize: 11, marginRight: 3 }} aria-hidden="true" />Sort
            </button>
          </div>

          {/* Sort panel */}
          {showSort && (
            <div style={{ margin: '0 12px 10px', background: '#fff', borderRadius: 12, padding: '12px 14px', border: '1px solid #eee', boxShadow: '0 2px 8px rgba(0,0,0,.06)' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#555', marginBottom: 8 }}>Sort by</div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                {[['date','Service date'],['created','Created date']].map(([val,label]) => (
                  <button key={val} onClick={() => setSortBy(val)} style={{ flex:1, padding:'7px 0', borderRadius:8, border:'1px solid', fontSize:12, fontWeight:600, cursor:'pointer', background:sortBy===val?'var(--accent)':'#fff', color:sortBy===val?'#fff':'#555', borderColor:sortBy===val?'var(--accent)':'#ddd' }}>{label}</button>
                ))}
              </div>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#555', marginBottom: 8 }}>Order</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {[['desc','↓ Newest first'],['asc','↑ Oldest first']].map(([val,label]) => (
                  <button key={val} onClick={() => setSortDir(val)} style={{ flex:1, padding:'7px 0', borderRadius:8, border:'1px solid', fontSize:12, fontWeight:600, cursor:'pointer', background:sortDir===val?'var(--accent)':'#fff', color:sortDir===val?'#fff':'#555', borderColor:sortDir===val?'var(--accent)':'#ddd' }}>{label}</button>
                ))}
              </div>
            </div>
          )}

          {/* Results count */}
          <div style={{ display: 'flex', alignItems: 'center', padding: '0 12px', marginBottom: 8 }}>
            <span style={{ fontSize: 12, color: '#888' }}>
              <strong style={{ color: '#333' }}>{filtered.length}</strong> service{filtered.length !== 1 ? 's' : ''}
              {statusFilter !== 'all' && <span> · {STATUS_LABELS[statusFilter]}</span>}
            </span>
            {!loading && !fbError && <span style={{ fontSize: 10, color: 'var(--accent)', marginLeft: 'auto', fontWeight: 600 }}>● live</span>}
          </div>

          {loading && !fireErr && <div className="loading">Connecting to Firebase…</div>}
          {!loading && filtered.length === 0 && !fbError && (
            <div className="empty-state">
              <i className="ti ti-tool" aria-hidden="true" />
              <p>{statusFilter !== 'all' ? `No ${STATUS_LABELS[statusFilter]} entries.` : 'No service entries yet.'}<br />{statusFilter === 'all' ? 'Tap "+ New" to add one.' : ''}</p>
            </div>
          )}
          {filtered.map(s => (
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
              <div className="si-issue">{(s.issue || '').substring(0, 70)}{(s.issue || '').length > 70 ? '…' : ''}</div>
              <div className="si-bottom">
                <span className="si-date"><i className="ti ti-calendar" style={{ fontSize: 12, verticalAlign: -1, marginRight: 3 }} aria-hidden="true" />{s.date}</span>
                <span className="si-amount">₹{fmt(s.final > 0 ? s.final : s.estimate)}</span>
              </div>
            </div>
          ))}
        </div>
      ) : tab === 1 && hasOutsource ? (
        <OutsourceTab uid={uid} toast={toast} />
      ) : tab === 2 || (tab === 1 && !hasOutsource) ? (
        <SummaryTab uid={uid} stats={stats} services={services} outsource={outsource} loading={loading} fbError={fbError} toast={toast} />
      ) : (
        <BackupTab uid={uid} toast={toast} />
      )}

      <nav className="bottom-nav">
        <button className={`nav-item${tab === 0 ? ' active' : ''}`} onClick={() => handleTabChange(0)}>
          <i className="ti ti-clipboard-list" aria-hidden="true" /><span>Services</span>
        </button>
        {hasOutsource && (
          <button className={`nav-item${tab === 1 ? ' active' : ''}`} onClick={() => handleTabChange(1)}>
            <i className="ti ti-send" aria-hidden="true" /><span>Outsource</span>
          </button>
        )}
        <button className={`nav-item${tab === (hasOutsource ? 2 : 1) ? ' active' : ''}`} onClick={() => handleTabChange(hasOutsource ? 2 : 1)}>
          <i className="ti ti-chart-bar" aria-hidden="true" /><span>Summary</span>
        </button>
        <button className={`nav-item${tab === (hasOutsource ? 3 : 2) ? ' active' : ''}`} onClick={() => handleTabChange(hasOutsource ? 3 : 2)}>
          <i className="ti ti-cloud-upload" aria-hidden="true" /><span>Backup</span>
        </button>
      </nav>
    </>
  );
}
// ── SummaryTab ────────────────────────────────────────────────────────────────
function SummaryTab({ uid, stats, services, outsource, loading, fbError, toast }) {
  const [selMonth, setSelMonth] = useState(null);
  const months = getAvailableMonths(services);
  const activeMonth = selMonth || months[0] || today().slice(0, 7);
  const [exportBusy, setExportBusy] = useState('');

  const shopProfile = (() => {
    try { return JSON.parse(localStorage.getItem('shopProfile') || '{}'); } catch { return {}; }
  })();

  // Outsource stats
  const oTotal  = outsource.length;
  const oSent   = outsource.filter(e => e.status === 'sent').length;
  const oRecv   = outsource.filter(e => e.status === 'received').length;
  const oAmount = outsource.reduce((a, e) => a + (parseFloat(e.amount) || 0), 0);
  const oMonthAmount = outsource.filter(e => e.sentDate && e.sentDate.startsWith(activeMonth)).reduce((a,e) => a+(parseFloat(e.amount)||0), 0);

  // Top vendors
  const vendorMap = {};
  outsource.forEach(e => {
    if (!e.vendorName) return;
    vendorMap[e.vendorName] = (vendorMap[e.vendorName] || 0) + 1;
  });
  const topVendors = Object.entries(vendorMap).sort((a,b) => b[1]-a[1]).slice(0, 5);

  const handleExcel = async () => {
    setExportBusy('excel');
    try { await generateCombinedExcelReport(services, outsource, activeMonth, shopProfile); toast('Excel report ready!'); }
    catch (e) { toast('Error: ' + e.message); }
    setExportBusy('');
  };
  const handlePDF = async () => {
    setExportBusy('pdf');
    try { await generateCombinedPDFReport(services, outsource, activeMonth, shopProfile); toast('PDF report ready!'); }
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

      {/* Service stats */}
      <div className="section-title">Services</div>
      <div className="stat-grid">
        <div className="stat-card"><div className="stat-label">This month</div><div className="stat-val">{stats.monthTotal}</div><div className="stat-sub">services</div></div>
        <div className="stat-card"><div className="stat-label">Month revenue</div><div className="stat-val" style={{ fontSize: 18 }}>₹{fmt(stats.monthRev)}</div></div>
      </div>
      <div className="stat-grid">
        <div className="stat-card"><div className="stat-label">All time</div><div className="stat-val">{stats.total}</div></div>
        <div className="stat-card"><div className="stat-label">Total revenue</div><div className="stat-val" style={{ fontSize: 18 }}>₹{fmt(stats.revenue)}</div></div>
      </div>

      {/* Outsource stats */}
      <div className="section-title">Outsource</div>
      <div className="stat-grid">
        <div className="stat-card"><div className="stat-label">Total outsourced</div><div className="stat-val">{oTotal}</div><div className="stat-sub">{oSent} sent · {oRecv} received</div></div>
        <div className="stat-card"><div className="stat-label">Total sent to vendors</div><div className="stat-val" style={{ fontSize: 18 }}>₹{fmt(oAmount)}</div><div className="stat-sub">this month ₹{fmt(oMonthAmount)}</div></div>
      </div>

      {topVendors.length > 0 && (
        <>
          <div className="section-title">Top vendors</div>
          <div className="card">
            {topVendors.map(([name, count]) => (
              <div className="detail-row" key={name}>
                <span className="detail-key"><i className="ti ti-users" style={{ fontSize: 12, marginRight: 4 }} aria-hidden="true" />{name}</span>
                <span className="detail-val">{count} job{count !== 1 ? 's' : ''}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Download report */}
      {months.length > 0 && (
        <>
          <div className="section-title">Download report</div>
          <div className="card">
            <p style={{ fontSize: 12, color: 'var(--text-sec)', marginBottom: 10, lineHeight: 1.5 }}>
              Includes services + outsource data. Excel has 5 sheets: Summary, Services, Monthly Comparison, Outsource, Vendor Summary.
            </p>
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
  const [phone,       setPhone]      = useState('');
  const [issue,       setIssue]      = useState('');
  const [serviceType, setServiceType]= useState('');
  const [otherDesc,   setOtherDesc]  = useState('');
  const [workParts,   setWorkParts]  = useState(''); // combined work done + parts replaced
  const [finalAmt,    setFinalAmt]   = useState('');
  const [status,      setStatus]     = useState('received');
  const [saving,      setSaving]     = useState(false);

  const types = ['Hardware repair','Software / OS fix','Screen replacement','Battery replacement','Keyboard replacement','Motherboard service','Data recovery','Cleaning / Maintenance','Other'];

  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    const unsub = subscribeToServices(uid, services => {
      const found = services.find(s => s.id === id);
      if (found) {
        setSvc(found);
        setPhone(prev       => prev === '' ? ((found.phone || '').replace('+91', '')) : prev);
        setIssue(prev       => prev === '' ? (found.issue || '') : prev);
        setServiceType(prev => prev === '' ? (found.type || 'Hardware repair') : prev);
        setOtherDesc(prev   => prev === '' ? (found.otherDesc || '') : prev);
        // Combine workDone + partsReplaced into one field
        setWorkParts(prev   => prev === '' ? [found.workDone, found.partsReplaced].filter(Boolean).join('\n') : prev);
        setFinalAmt(prev    => prev === '' ? (found.final > 0 ? String(found.final) : '') : prev);
        setStatus(prev      => prev === 'received' && found.status ? found.status : prev);
      }
    });
    return () => unsub();
  }, [uid, id]);

  // Single save — saves ALL fields at once
  const handleSaveAll = async () => {
    if (!phone || phone.length < 10) { toast('Enter a valid 10-digit phone number'); return; }
    if (serviceType === 'Other' && !otherDesc.trim()) { toast('Please describe the service type'); return; }
    setSaving(true);
    try {
      await updateService(uid, id, {
        phone:          '+91' + phone,
        issue,
        type:           serviceType,
        otherDesc:      serviceType === 'Other' ? otherDesc : '',
        workDone:       workParts,   // stored in workDone field (combined)
        partsReplaced:  '',          // no longer separate
        final:          parseFloat(finalAmt) || 0,
        status,
      });
      toast('✅ All changes saved!');
    } catch (e) { toast('Error: ' + e.message); }
    setSaving(false);
  };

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

        {/* Job ID + Status row */}
        <div style={{ padding: '12px 16px 6px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {svc.jobId && (
            <span style={{ fontSize: 13, fontWeight: 700, color: '#0F6E56', background: '#E1F5EE', border: '1px solid #9FE1CB', borderRadius: 8, padding: '2px 10px' }}>
              {svc.jobId}
            </span>
          )}
          <Badge status={svc.status} />
          <span style={{ fontSize: 12, color: 'var(--text-hint)' }}>{svc.date}</span>
        </div>

        {/* Single card with ALL editable fields */}
        <div className="card">
          <div className="section-title" style={{ padding: 0, marginBottom: 12 }}>Customer &amp; service details</div>

          {/* Name — read only */}
          <div className="detail-row"><span className="detail-key">Customer</span><span className="detail-val">{svc.name}</span></div>
          <div className="detail-row"><span className="detail-key">Device</span><span className="detail-val">{svc.deviceType ? svc.deviceType + ' · ' : ''}{svc.brand} {svc.model}</span></div>

          {/* Phone — editable */}
          <div className="form-group" style={{ marginTop: 10 }}>
            <label className="form-label">WhatsApp number</label>
            <div className="phone-input-wrap">
              <span className="phone-prefix">+91</span>
              <input type="tel" value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="98765 43210" maxLength={10} />
            </div>
          </div>

          {/* Service type — editable */}
          <div className="form-group">
            <label className="form-label">Service type</label>
            <select value={serviceType} onChange={e => setServiceType(e.target.value)}>
              {types.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          {serviceType === 'Other' && (
            <div className="form-group">
              <label className="form-label">Describe service type *</label>
              <input value={otherDesc} onChange={e => setOtherDesc(e.target.value)} placeholder="e.g. Virus removal, BIOS update…" />
            </div>
          )}

          {/* Issue reported — editable */}
          <div className="form-group">
            <label className="form-label">Issue reported</label>
            <textarea rows={2} value={issue} onChange={e => setIssue(e.target.value)} placeholder="Describe the problem…" />
          </div>

          {/* Work done & parts — COMBINED single field */}
          <div className="form-group">
            <label className="form-label">Work done &amp; parts replaced</label>
            <textarea rows={2} value={workParts} onChange={e => setWorkParts(e.target.value)} placeholder="e.g. Replaced battery, cleaned fan, updated drivers…" />
          </div>

          {/* Final amount — bold display + editable input */}
          <div className="form-group">
            <label className="form-label">Service amount</label>
            {/* Bold amount display like before */}
            <div className="amount-big" style={{ marginBottom: 4 }}>
              ₹{fmt(finalAmt ? parseFloat(finalAmt) : (svc.final > 0 ? svc.final : svc.estimate))}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-hint)', marginBottom: 10 }}>
              {svc.final > 0 ? 'Final' : 'Estimated'} · Est. ₹{fmt(svc.estimate)}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="number" value={finalAmt} onChange={e => setFinalAmt(e.target.value)} placeholder="Update final amount" style={{ flex: 1 }} />
            </div>
          </div>

          {/* Status */}
          <div className="form-group" style={{ marginBottom: 14 }}>
            <label className="form-label">Status</label>
            <select value={status} onChange={e => setStatus(e.target.value)}>
              <option value="received">Received</option>
              <option value="in-progress">In progress</option>
              <option value="completed">Completed</option>
              <option value="delivered">Delivered</option>
            </select>
          </div>

          {/* SINGLE save button */}
          <button className="btn btn-primary" onClick={handleSaveAll} disabled={saving} style={{ fontSize: 15 }}>
            <i className="ti ti-device-floppy" aria-hidden="true" />
            {saving ? 'Saving…' : 'Save all changes'}
          </button>
        </div>

        {/* WhatsApp messages */}
        <div className="section-title" style={{ marginTop: 4 }}>WhatsApp messages</div>
        <div style={{ padding: '0 12px', display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
          <WAButton uid={uid} svc={{ ...svc, phone: '+91' + phone }} type="intake" isSent={svc.wa_intake_sent === 1} toast={toast} />
          <WAButton uid={uid} svc={{ ...svc, phone: '+91' + phone }} type="ready"  isSent={svc.wa_ready_sent  === 1} toast={toast} />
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
  const [homeTab,    setHomeTab]   = useState(0); // persist active tab across navigations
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
      if (screen === 'addOutsource') { setHomeTab(1); setScreen('home'); return true; }
      if (screen === 'profile') { setScreen('home'); return true; }
      if (screen === 'vendors') { setScreen('profile'); return true; }
      return false;
    };
    initBackButton(goBack, () => { setExitToast('Press back again to exit'); setTimeout(() => setExitToast(''), 2000); });
    return () => removeBackButton();
  }, [screen]);

  const handleLogout = async () => { await logOut(); setScreen('home'); };

  if (authState === 'loading') {
    return (
      <div style={{
        maxWidth: 430, margin: '0 auto', minHeight: '100vh',
        background: '#fff', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
      }}>
        <i className="ti ti-device-laptop" style={{ fontSize: 52, color: 'var(--accent)', marginBottom: 14 }} aria-hidden="true" />
        <div style={{ fontSize: 22, fontWeight: 700, color: '#111', marginBottom: 6 }}>LapService</div>
        <div style={{ fontSize: 13, color: 'var(--text-sec)', marginBottom: 28 }}>Laptop & device service management</div>
        <div style={{ width: 36, height: 36, border: '3px solid #e0e0e0', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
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
            account={account}
            onAdd={() => setScreen('add')}
            onAddOutsource={() => setScreen('addOutsource')}
            onOpen={id => { setSelectedId(id); setScreen('detail'); }}
            onOpenProfile={() => setScreen('profile')}
            toast={toast}
            initialTab={homeTab}
            onTabChange={t => setHomeTab(t)}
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
            onOpenVendors={() => setScreen('vendors')}
            onLogout={handleLogout}
          />
        </div>
      )}
      {screen === 'admin' && (
        <div className="screen active"><AdminPanel onBack={() => setScreen('profile')} toast={toast} currentAccount={account} /></div>
      )}
      {screen === 'vendors' && (
        <div className="screen active"><VendorManagement uid={uid} onBack={() => setScreen('profile')} toast={toast} /></div>
      )}
      {screen === 'addOutsource' && (
        <div className="screen active">
          <OutsourceAddScreen
            uid={uid}
            onBack={() => setScreen('home')}
            onSaved={() => { setHomeTab(1); setScreen('home'); }}
            toast={toast}
          />
        </div>
      )}
      <Toast msg={toastMsg || exitToast} />
    </div>
  );
}

// ── OutsourceAddScreen ────────────────────────────────────────────────────────
function OutsourceAddScreen({ uid, onBack, onSaved, toast }) {
  const [services, setServices] = useState([]);
  const [vendors,  setVendors]  = useState([]);
  const [saving,   setSaving]   = useState(false);
  const todayStr = new Date().toISOString().split('T')[0];

  const [form, setForm] = useState({
    serviceId: '', jobId: '', deviceType: '', brand: '', model: '',
    issue: '', phone: '', vendorId: '', vendorName: '', vendorPhone: '',
    amount: '', sentDate: todayStr, returnDate: '', notes: '', status: 'sent',
  });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    const u1 = subscribeToServices(uid, s => setServices(s));
    const u2 = subscribeToVendors(uid, v => setVendors(v));
    return () => { u1(); u2(); };
  }, [uid]);

  const eligible = services.filter(s => s.status === 'received' || s.status === 'in-progress');

  const handleJobSelect = (e) => {
    const svc = eligible.find(s => s.id === e.target.value);
    if (!svc) { set('serviceId', ''); return; }
    setForm(f => ({
      ...f, serviceId: svc.id, jobId: svc.jobId || '',
      deviceType: svc.deviceType || '', brand: svc.brand || '',
      model: svc.model || '', issue: svc.issue || '', phone: svc.phone || '',
    }));
  };

  const handleVendorSelect = (e) => {
    const v = vendors.find(v => v.id === e.target.value);
    setForm(f => ({
      ...f, vendorId: e.target.value,
      vendorName:  v ? `${v.name}${v.org ? ' · ' + v.org : ''}` : '',
      vendorPhone: v?.phone || '',
    }));
  };

  const handleSave = async () => {
    if (!form.serviceId) { toast('Please select a Job ID'); return; }
    if (!form.vendorId)  { toast('Please select a vendor'); return; }
    setSaving(true);
    try {
      await createOutsource(uid, form);
      toast('Outsource entry created!');
      onSaved();
    } catch (e) { toast('Error: ' + e.message); }
    setSaving(false);
  };

  const selVendor = vendors.find(v => v.id === form.vendorId);

  return (
    <>
      <div className="header">
        <button className="header-back" onClick={onBack}><i className="ti ti-arrow-left" aria-hidden="true" /></button>
        <h2>New outsource entry</h2>
      </div>
      <div className="scroll-area" style={{ paddingBottom: 24, paddingTop: 12 }}>

        {/* Job selection */}
        <div className="card" style={{ marginBottom: 10 }}>
          <div className="section-title" style={{ padding: 0, marginBottom: 10 }}>Select service job</div>
          <div className="form-group">
            <label className="form-label">Job ID (Received / In Progress only) *</label>
            <select value={form.serviceId} onChange={handleJobSelect}>
              <option value="">— Select Job ID —</option>
              {eligible.map(s => (
                <option key={s.id} value={s.id}>{s.jobId} · {s.name} · {s.brand} {s.model}</option>
              ))}
            </select>
          </div>
          {eligible.length === 0 && (
            <p style={{ fontSize: 12, color: '#e67e22', lineHeight: 1.5 }}>
              ⚠️ No Received or In Progress services found. Add a service entry first.
            </p>
          )}
          {form.serviceId && (
            <div style={{ background: '#f8fffe', borderRadius: 10, padding: '10px 12px', border: '1px solid #9FE1CB' }}>
              <div className="detail-row"><span className="detail-key">Device</span><span className="detail-val">{form.deviceType ? form.deviceType + ' · ' : ''}{form.brand} {form.model}</span></div>
              <div style={{ paddingTop: 6 }}>
                <div style={{ fontSize: 12, color: 'var(--text-sec)', marginBottom: 3 }}>Issue reported</div>
                <div style={{ fontSize: 13 }}>{form.issue}</div>
              </div>
            </div>
          )}
        </div>

        {/* Vendor selection */}
        <div className="card" style={{ marginBottom: 10 }}>
          <div className="section-title" style={{ padding: 0, marginBottom: 10 }}>Select vendor</div>
          {vendors.length === 0 ? (
            <p style={{ fontSize: 13, color: '#e67e22', lineHeight: 1.6 }}>
              ⚠️ No vendors added yet.<br/>
              Go to <strong>Profile → Vendor management</strong> to add vendors first.
            </p>
          ) : (
            <div className="form-group">
              <label className="form-label">Vendor *</label>
              <select value={form.vendorId} onChange={handleVendorSelect}>
                <option value="">— Select Vendor —</option>
                {vendors.map(v => <option key={v.id} value={v.id}>{v.name}{v.org ? ' · ' + v.org : ''}</option>)}
              </select>
            </div>
          )}
          {selVendor && (
            <div style={{ background: '#f8fffe', borderRadius: 10, padding: '8px 12px', border: '1px solid #9FE1CB', marginTop: 8 }}>
              <div className="detail-row"><span className="detail-key">WhatsApp</span><span className="detail-val" style={{ color: 'var(--accent)' }}>{selVendor.phone}</span></div>
              {selVendor.notes && <div className="detail-row"><span className="detail-key">Notes</span><span className="detail-val">{selVendor.notes}</span></div>}
            </div>
          )}
        </div>

        {/* Outsource details */}
        <div className="card" style={{ marginBottom: 10 }}>
          <div className="section-title" style={{ padding: 0, marginBottom: 10 }}>Outsource details</div>
          <div className="form-group">
            <label className="form-label">Amount sent to vendor (₹)</label>
            <input type="number" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="0" />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Sent date</label>
              <input type="date" value={form.sentDate} onChange={e => set('sentDate', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Expected return</label>
              <input type="date" value={form.returnDate} onChange={e => set('returnDate', e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Status</label>
            <select value={form.status} onChange={e => set('status', e.target.value)}>
              <option value="sent">Sent to Vendor</option>
              <option value="received">Received Back</option>
            </select>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Notes</label>
            <textarea rows={2} value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Any additional notes…" />
          </div>
        </div>

        <button className="btn btn-primary" onClick={handleSave} disabled={saving} style={{ marginBottom: 10 }}>
          <i className="ti ti-device-floppy" aria-hidden="true" />
          {saving ? 'Saving…' : 'Save outsource entry'}
        </button>
        <button className="btn btn-secondary" onClick={onBack}>Cancel</button>
      </div>
    </>
  );
}
