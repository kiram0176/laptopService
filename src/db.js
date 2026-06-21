// ============================================================
//  db.js — Firebase Firestore Database Layer
// ============================================================

import { initializeApp, getApps }  from 'firebase/app';
import {
  getFirestore, collection, doc, setDoc, updateDoc,
  deleteDoc, getDocs, getDoc, onSnapshot, query, orderBy,
  serverTimestamp, enableNetwork, disableNetwork,
} from 'firebase/firestore';

const FIREBASE_CONFIG = {
  apiKey:            'AIzaSyBoiq6E0OdEqLU-n5wmFssJlYjl0nbpwLw',
  authDomain:        'lapservice-8c039.firebaseapp.com',
  projectId:         'lapservice-8c039',
  storageBucket:     'lapservice-8c039.firebasestorage.app',
  messagingSenderId: '550597984129',
  appId:             '1:550597984129:web:0ddf6cd1ec0080597ff280',
};

// ── Init — safe against double-init (React strict mode) ──────────────────────
function getDB() {
  const app = getApps().length ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
  return getFirestore(app);
}

const COLL        = 'services';
const servicesCol = () => collection(getDB(), COLL);
const serviceDoc  = (id) => doc(getDB(), COLL, id);

// ── CRUD ──────────────────────────────────────────────────────────────────────
export async function getAllServices() {
  const snap = await getDocs(query(servicesCol(), orderBy('created_at', 'desc')));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function getService(id) {
  const snap = await getDoc(serviceDoc(id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function createService(svc) {
  const { id, ...rest } = svc;
  await setDoc(serviceDoc(id), {
    ...rest,
    id,
    created_at:     serverTimestamp(),
    wa_intake_sent: 0,
    wa_ready_sent:  0,
  });
  return id;
}

export async function updateService(id, fields) {
  await updateDoc(serviceDoc(id), fields);
}

export async function deleteService(id) {
  await deleteDoc(serviceDoc(id));
}

// ── Real-time listener ────────────────────────────────────────────────────────
export function subscribeToServices(callback, onError) {
  const q = query(servicesCol(), orderBy('created_at', 'desc'));
  return onSnapshot(
    q,
    { includeMetadataChanges: false },
    snap => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    err  => {
      console.error('[Firebase] onSnapshot error:', err.code, err.message);
      if (onError) onError(err);
    }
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
  return {
    total, revenue, byStatus, byType,
    monthTotal: monthServices.length,
    monthRev:   monthServices.reduce((a,s) => a + (s.final > 0 ? s.final : (s.estimate||0)), 0),
  };
}

export async function getStats() { return computeStats(await getAllServices()); }

// ── Export / Import ───────────────────────────────────────────────────────────
export async function exportJSON() {
  const services = await getAllServices();
  const clean = services.map(s => ({
    ...s,
    created_at: s.created_at?.toDate?.().toISOString() ?? s.created_at ?? new Date().toISOString(),
  }));
  return JSON.stringify({ version: 1, exported_at: new Date().toISOString(), services: clean }, null, 2);
}

export async function importJSON(jsonStr) {
  const data     = JSON.parse(jsonStr);
  const services = data.services || data;
  await Promise.all(services.map(svc =>
    setDoc(doc(getDB(), COLL, svc.id), { ...svc, created_at: svc.created_at || new Date().toISOString() })
  ));
  return services.length;
}

export async function exportCSV() {
  const services = await getAllServices();
  const headers  = ['id','jobId','name','phone','brand','model','serial','issue','type','estimate','final','notes','date','status','wa_intake_sent','wa_ready_sent','created_at'];
  const escape   = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows     = services.map(s => headers.map(h => {
    const val = h === 'created_at' ? (s.created_at?.toDate?.().toISOString() ?? s.created_at) : s[h];
    return escape(val);
  }).join(','));
  return [headers.join(','), ...rows].join('\n');
}

export function isFirebaseConfigured() {
  return !!FIREBASE_CONFIG.projectId;
}
