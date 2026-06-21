# 💻 LapService v3 — Offline Android App

**No server. No PC. No internet required.**
Data stored directly on your phone using IndexedDB.
Backed up automatically to Google Drive.

---

## How it works

```
Your Phone
  ├── App (PWA / APK)
  ├── IndexedDB (your database, lives on the phone)
  └── Google Drive (automatic backup — optional)
```

---

## Quick Start

### Prerequisites
- Node.js v18+ → https://nodejs.org

### 1. Install & build

```bash
npm install
npm run build
```

### 2. Run locally (for testing)

```bash
npm run preview
```
Open: http://localhost:4173

### 3. Install on your Android phone

**Option A — PWA (recommended, no APK needed):**
1. Host the `dist/` folder anywhere (GitHub Pages, Netlify — both free)
2. Open the URL on your Android phone in Chrome
3. Tap the browser menu → "Add to Home Screen"
4. It installs like a real app — full screen, no browser bar

**Option B — Build an APK with Capacitor:**
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init LapService com.lapservice.app --web-dir dist
npx cap add android
npx cap copy
npx cap open android   # opens Android Studio → build APK
```
Requires Android Studio: https://developer.android.com/studio

---

## WhatsApp Provider

Open `src/whatsapp.js` and change:
```js
provider: 'wame',   // change to: meta | aisensy | wati
```

See the provider comments in the file for setup instructions.

---

## Google Drive Backup (setup)

1. Go to https://console.cloud.google.com
2. Create a project → Enable **Google Drive API**
3. Go to **APIs & Services → Credentials**
4. Create **OAuth 2.0 Client ID** → Web application
5. Add your app's URL to "Authorized JavaScript origins"
6. Copy the Client ID
7. Open `src/backup.js` → paste into `GOOGLE_CLIENT_ID`
8. Rebuild: `npm run build`

Once set up, tap **Backup tab → Backup to Google Drive** in the app.
Your data is saved as `lapservice-backup.json` in your Drive.

---

## Data Safety

| Risk | Protection |
|---|---|
| Phone lost/broken | Restore from Google Drive backup |
| App accidentally uninstalled | Restore from Google Drive or manual .json file |
| No internet | App works 100% offline; backup syncs when online |
| Multiple devices | Export .json → import on another phone |

**Backup habits:**
- Tap Backup → Google Drive at the end of each day
- Or export a .json file weekly and send to yourself on WhatsApp

---

## Project Structure

```
lapservice-v3/
├── src/
│   ├── App.jsx        ← All screens (Home, Add, Detail, Summary, Backup)
│   ├── db.js          ← IndexedDB database (replaces the entire backend)
│   ├── whatsapp.js    ← All WA providers (wame, meta, aisensy, wati)
│   ├── backup.js      ← Google Drive backup & restore
│   ├── index.css      ← Styles
│   └── main.jsx       ← React entry point
├── public/
│   ├── manifest.json  ← PWA manifest (makes it installable)
│   └── sw.js          ← Service worker (offline support)
├── index.html
├── package.json
└── vite.config.js
```

---

## Difference from v2

| | v2 (PC server) | v3 (this version) |
|---|---|---|
| Database | SQLite on PC | IndexedDB on phone |
| Needs PC running | ✅ Yes | ❌ No |
| Works offline | ❌ No | ✅ Yes |
| Works away from shop | ❌ No (unless deployed) | ✅ Yes |
| Backup | Manual `.db` file | Google Drive + JSON export |
| Install | Browser on PC | PWA on phone or APK |
