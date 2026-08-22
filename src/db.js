// ============================================================
//  db.js — Firebase Firestore Database Layer (Multi-tenant)
//  Each shop's data lives under /shops/{uid}/services/{id}
//  Completely isolated per shop. Real-time sync per shop.
// ============================================================
import {
  collection, doc, setDoc, updateDoc, deleteDoc,
  getDocs, getDoc, onSnapshot, query, orderBy, serverTimestamp,
} from 'firebase/firestore';
import { getDB, isFirebaseConfigured } from './firebase';

export { isFirebaseConfigured };

const servicesCol = (uid) => collection(getDB(), 'shops', uid, 'services');
const serviceDoc  = (uid, id) => doc(getDB(), 'shops', uid, 'services', id);

// ── CRUD ──────────────────────────────────────────────────────────────────────
export async function getAllServices(uid) {
  const snap = await getDocs(query(servicesCol(uid), orderBy('created_at', 'desc')));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function getService(uid, id) {
  const snap = await getDoc(serviceDoc(uid, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function createService(uid, svc) {
  const { id, ...rest } = svc;
  await setDoc(serviceDoc(uid, id), {
    ...rest, id,
    created_at:     serverTimestamp(),
    wa_intake_sent: 0,
    wa_ready_sent:  0,
  });
  return id;
}

export async function updateService(uid, id, fields) {
  await updateDoc(serviceDoc(uid, id), fields);
}

export async function deleteService(uid, id) {
  await deleteDoc(serviceDoc(uid, id));
}

// ── Real-time listener (scoped to this shop only) ─────────────────────────────
export function subscribeToServices(uid, callback, onError) {
  const q = query(servicesCol(uid), orderBy('created_at', 'desc'));
  return onSnapshot(
    q,
    snap => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    err  => { console.error('[Firebase] onSnapshot error:', err.code, err.message); if (onError) onError(err); }
  );
}

// ── Stats ─────────────────────────────────────────────────────────────────────
export function computeStats(services) {
  const now = new Date();
  const ym  = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const total   = services.length;
  const revenue = services.reduce((a, s) => a + (s.final > 0 ? s.final : (s.estimate || 0)), 0);
  const byStatus = ['received','in-progress','completed','delivered'].map(status => ({
    status, c: services.filter(s => s.status === status).length,
  }));
  const typeMap = {};
  services.forEach(s => { if (s.type) typeMap[s.type] = (typeMap[s.type] || 0) + 1; });
  const byType = Object.entries(typeMap).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([type,c])=>({type,c}));
  const monthServices = services.filter(s => s.date && s.date.startsWith(ym));

  // Month-wise breakdown (for Excel export / monthly comparison)
  const monthMap = {};
  services.forEach(s => {
    if (!s.date) return;
    const m = s.date.slice(0, 7);
    if (!monthMap[m]) monthMap[m] = { month: m, count: 0, revenue: 0 };
    monthMap[m].count += 1;
    monthMap[m].revenue += (s.final > 0 ? s.final : (s.estimate || 0));
  });
  const byMonth = Object.values(monthMap).sort((a, b) => b.month.localeCompare(a.month));

  return {
    total, revenue, byStatus, byType, byMonth,
    monthTotal: monthServices.length,
    monthRev:   monthServices.reduce((a,s) => a + (s.final > 0 ? s.final : (s.estimate||0)), 0),
  };
}

export async function getStats(uid) { return computeStats(await getAllServices(uid)); }

// ── Export / Import ───────────────────────────────────────────────────────────
export async function exportJSON(uid) {
  const services = await getAllServices(uid);
  const clean = services.map(s => ({
    ...s,
    created_at: s.created_at?.toDate?.().toISOString() ?? s.created_at ?? new Date().toISOString(),
  }));
  return JSON.stringify({ version: 2, exported_at: new Date().toISOString(), services: clean }, null, 2);
}

export async function importJSON(uid, jsonStr) {
  const data     = JSON.parse(jsonStr);
  const services = data.services || data;
  await Promise.all(services.map(svc =>
    setDoc(serviceDoc(uid, svc.id), { ...svc, created_at: svc.created_at || new Date().toISOString() })
  ));
  return services.length;
}

export async function exportCSV(uid) {
  const services = await getAllServices(uid);
  const headers  = ['id','jobId','name','phone','deviceType','brand','model','serial','issue','type','partsReplaced','workDone','estimate','final','notes','date','status','wa_intake_sent','wa_ready_sent','created_at'];
  const escape   = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows     = services.map(s => headers.map(h => {
    const val = h === 'created_at' ? (s.created_at?.toDate?.().toISOString() ?? s.created_at) : s[h];
    return escape(val);
  }).join(','));
  return [headers.join(','), ...rows].join('\n');
}

// ── Vendor management (per shop) ─────────────────────────────────────────────
const vendorsCol = (uid) => collection(getDB(), 'shops', uid, 'vendors');
const vendorDoc  = (uid, id) => doc(getDB(), 'shops', uid, 'vendors', id);

export async function getVendors(uid) {
  const snap = await getDocs(query(vendorsCol(uid), orderBy('created_at', 'asc')));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
export async function createVendor(uid, vendor) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  await setDoc(vendorDoc(uid, id), { ...vendor, id, created_at: serverTimestamp() });
  return id;
}
export async function updateVendor(uid, id, fields) {
  await updateDoc(vendorDoc(uid, id), fields);
}
export async function deleteVendor(uid, id) {
  await deleteDoc(vendorDoc(uid, id));
}
export function subscribeToVendors(uid, callback, onError) {
  const q = query(vendorsCol(uid), orderBy('created_at', 'asc'));
  return onSnapshot(q,
    snap => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    err  => { if (onError) onError(err); }
  );
}

// ── Outsource entries (per shop) ──────────────────────────────────────────────
const outsourceCol = (uid) => collection(getDB(), 'shops', uid, 'outsource');
const outsourceDoc = (uid, id) => doc(getDB(), 'shops', uid, 'outsource', id);

export function subscribeToOutsource(uid, callback, onError) {
  const q = query(outsourceCol(uid), orderBy('created_at', 'desc'));
  return onSnapshot(q,
    snap => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    err  => { if (onError) onError(err); }
  );
}
export async function createOutsource(uid, entry) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  await setDoc(outsourceDoc(uid, id), { ...entry, id, created_at: serverTimestamp() });
  return id;
}
export async function updateOutsource(uid, id, fields) {
  await updateDoc(outsourceDoc(uid, id), fields);
}
export async function deleteOutsource(uid, id) {
  await deleteDoc(outsourceDoc(uid, id));
}
