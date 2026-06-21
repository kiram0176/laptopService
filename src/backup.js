// ============================================================
//  backup.js — Google Drive Backup & Restore
//  With auto-backup every N minutes (configurable)
// ============================================================

const GOOGLE_CLIENT_ID = '';          // ← paste your Google OAuth Client ID here
const BACKUP_FILENAME  = 'lapservice-backup.json';
const SCOPES           = 'https://www.googleapis.com/auth/drive.file';

// ── Auto-backup config ────────────────────────────────────────────────────────
export const AUTO_BACKUP_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
const AUTO_BACKUP_KEY  = 'autoBackupEnabled';
const LAST_BACKUP_KEY  = 'lastBackupTime';
const LAST_BACKUP_STATUS_KEY = 'lastBackupStatus'; // 'ok' | 'failed'

let _accessToken    = null;
let _tokenExpiry    = 0;
let _autoTimer      = null;         // setInterval handle
let _onStatusChange = null;         // callback → UI can react

// ── OAuth ─────────────────────────────────────────────────────────────────────

function loadGsiScript() {
  return new Promise((resolve) => {
    if (window.google?.accounts?.oauth2) { resolve(); return; }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = resolve;
    document.head.appendChild(s);
  });
}

async function getAccessToken() {
  if (_accessToken && Date.now() < _tokenExpiry) return _accessToken;
  if (!GOOGLE_CLIENT_ID) throw new Error('Google Client ID not configured.');
  await loadGsiScript();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPES,
      callback: (resp) => {
        if (resp.error) { reject(new Error(resp.error)); return; }
        _accessToken = resp.access_token;
        _tokenExpiry = Date.now() + (resp.expires_in - 60) * 1000;
        resolve(_accessToken);
      },
    });
    client.requestAccessToken({ prompt: '' });
  });
}

// ── Drive API helpers ─────────────────────────────────────────────────────────

async function findBackupFile(token) {
  const q   = encodeURIComponent(`name='${BACKUP_FILENAME}' and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const data = await res.json();
  return data.files?.[0] || null;
}

async function uploadToDrive(token, jsonContent, existingFileId = null) {
  const metadata = { name: BACKUP_FILENAME, mimeType: 'application/json' };
  const form     = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file',     new Blob([jsonContent],              { type: 'application/json' }));

  const url    = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
  const method = existingFileId ? 'PATCH' : 'POST';

  const res  = await fetch(url, { method, headers: { Authorization: `Bearer ${token}` }, body: form });
  const data = await res.json();
  if (!res.ok) throw new Error(`Drive upload failed: ${data.error?.message}`);
  return data;
}

async function downloadFromDrive(token, fileId) {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error('Drive download failed');
  return res.text();
}

// ── Core backup function ──────────────────────────────────────────────────────

export async function backupToDrive(jsonContent) {
  const token    = await getAccessToken();
  const existing = await findBackupFile(token);
  const result   = await uploadToDrive(token, jsonContent, existing?.id);

  // Save last backup time and status
  const ts = new Date().toLocaleString('en-IN');
  localStorage.setItem(LAST_BACKUP_KEY, ts);
  localStorage.setItem(LAST_BACKUP_STATUS_KEY, 'ok');
  if (_onStatusChange) _onStatusChange({ time: ts, status: 'ok' });

  return { filename: BACKUP_FILENAME, fileId: result.id, isUpdate: !!existing };
}

export async function restoreFromDrive() {
  const token    = await getAccessToken();
  const existing = await findBackupFile(token);
  if (!existing) throw new Error('No backup file found in Google Drive.');
  const json = await downloadFromDrive(token, existing.id);
  return { json, modifiedTime: existing.modifiedTime };
}

export function isDriveConfigured() {
  return !!GOOGLE_CLIENT_ID;
}

// ── Auto-backup engine ────────────────────────────────────────────────────────

/**
 * Register a callback that fires whenever auto-backup status changes.
 * Called with { time, status: 'ok'|'failed', error? }
 */
export function onAutoBackupStatus(cb) {
  _onStatusChange = cb;
}

/** Returns true if auto-backup is currently enabled */
export function isAutoBackupEnabled() {
  return localStorage.getItem(AUTO_BACKUP_KEY) === 'true';
}

/** Returns last backup time string, or null */
export function getLastBackupTime() {
  return localStorage.getItem(LAST_BACKUP_KEY) || null;
}

/** Returns last backup status: 'ok' | 'failed' | null */
export function getLastBackupStatus() {
  return localStorage.getItem(LAST_BACKUP_STATUS_KEY) || null;
}

/**
 * Start the auto-backup timer.
 * getJsonFn is an async function that returns the JSON string to back up.
 */
export function startAutoBackup(getJsonFn) {
  stopAutoBackup(); // clear any existing timer first
  localStorage.setItem(AUTO_BACKUP_KEY, 'true');

  // Run once immediately, then every interval
  const run = async () => {
    if (!isDriveConfigured()) return;
    try {
      const json = await getJsonFn();
      await backupToDrive(json);
      console.log('[AutoBackup] ✅ Backup completed at', new Date().toLocaleTimeString());
    } catch (err) {
      console.warn('[AutoBackup] ❌ Failed:', err.message);
      const ts = new Date().toLocaleString('en-IN');
      localStorage.setItem(LAST_BACKUP_STATUS_KEY, 'failed');
      if (_onStatusChange) _onStatusChange({ time: ts, status: 'failed', error: err.message });
    }
  };

  run(); // immediate first run
  _autoTimer = setInterval(run, AUTO_BACKUP_INTERVAL_MS);
  console.log(`[AutoBackup] Started — every ${AUTO_BACKUP_INTERVAL_MS / 60000} minutes`);
}

/** Stop the auto-backup timer */
export function stopAutoBackup() {
  if (_autoTimer) { clearInterval(_autoTimer); _autoTimer = null; }
  localStorage.setItem(AUTO_BACKUP_KEY, 'false');
  console.log('[AutoBackup] Stopped');
}

/**
 * Call this once when the app starts.
 * If auto-backup was previously enabled, it resumes automatically.
 */
export function initAutoBackup(getJsonFn) {
  if (isAutoBackupEnabled() && isDriveConfigured()) {
    startAutoBackup(getJsonFn);
  }
}
