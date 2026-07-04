// ============================================================
//  whatsapp.js — Frontend WhatsApp Provider System
//  All providers work from the browser/phone.
//  Switch provider by changing WHATSAPP_PROVIDER in config below.
// ============================================================

// ── Config ────────────────────────────────────────────────────────────────────
// Change this one value to switch providers:
//   "wame"      → wa.me deep-link (free, no API key)
//   "meta"      → WhatsApp Cloud API via Meta
//   "twilio"    → Twilio BSP
//   "aisensy"   → AiSensy BSP  ← good for India
//   "wati"      → WATI BSP

export const WA_CONFIG = {
  provider: 'wame',   // ← CHANGE THIS to switch providers

  meta: {
    accessToken:      '',   // META_ACCESS_TOKEN
    phoneNumberId:    '',   // META_PHONE_NUMBER_ID
    apiVersion:       'v19.0',
    intakeTemplate:   'laptop_service_intake',
    readyTemplate:    'laptop_service_ready',
    templateLanguage: 'en',
  },

  twilio: {
    accountSid:  '',   // TWILIO_ACCOUNT_SID
    authToken:   '',   // TWILIO_AUTH_TOKEN  ⚠️ don't use in production frontend — use backend for Twilio
    fromNumber:  '',   // whatsapp:+14155238886
  },

  aisensy: {
    apiKey:          '',   // AISENSY_API_KEY
    intakeTemplate:  'laptop_service_intake',
    readyTemplate:   'laptop_service_ready',
  },

  wati: {
    apiEndpoint:    '',   // https://live-server-XXXXX.wati.io
    accessToken:    '',   // WATI_ACCESS_TOKEN
    intakeTemplate: 'laptop_service_intake',
    readyTemplate:  'laptop_service_ready',
  },
};

// ── Message templates ─────────────────────────────────────────────────────────
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');

function getSignature() {
  try {
    const saved = localStorage.getItem('shopProfile');
    if (saved) {
      const p = JSON.parse(saved);
      if (p.signature) return p.signature;
    }
  } catch {}
  return 'LapService Team';
}

function deviceLine(svc) {
  const type  = svc.deviceType ? `${svc.deviceType} — ` : '';
  const brand = `${svc.brand || ''} ${svc.model || ''}`.trim();
  return `${type}${brand}`;
}

function intakeText(svc) {
  return (
    `Hello ${svc.name}! 👋\n\n` +
    `Your device has been received at our service center.\n\n` +
    `📦 *Service Details:*\n` +
    (svc.jobId ? `• Job ID: *${svc.jobId}*\n` : '') +
    `• Device: ${deviceLine(svc)}\n` +
    `• Issue: ${svc.issue}\n` +
    `• Service type: ${svc.type}\n` +
    `• Date received: ${svc.date}\n` +
    `• Estimated cost: ₹${fmt(svc.estimate)}\n\n` +
    `We will keep you updated. Thank you for trusting us! 🙏\n\n` +
    `Regards,\n${getSignature()}`
  );
}

function readyText(svc) {
  const parts = (svc.partsReplaced || '').trim();
  const work  = (svc.workDone || svc.type || '').trim();
  return (
    `Hello ${svc.name}! 🎉\n\n` +
    `Great news! Your device is ready for pickup.\n\n` +
    `✅ *Repair Summary:*\n` +
    (svc.jobId ? `• Job ID: *${svc.jobId}*\n` : '') +
    `• Device: ${deviceLine(svc)}\n` +
    (work  ? `• Work done: ${work}\n` : '') +
    (parts ? `• Parts replaced: ${parts}\n` : '') +
    `• Service amount: ₹${fmt(svc.final > 0 ? svc.final : svc.estimate)}\n\n` +
    `Please visit our service center to collect your\n` +
    `device at your convenience. Thank you for choosing us!\n\n` +
    `Regards,\n${getSignature()}`
  );
}

function intakeParams(svc) {
  return [svc.name, deviceLine(svc), svc.issue, svc.type, svc.date, `₹${fmt(svc.estimate)}`];
}
function readyParams(svc) {
  return [svc.name, deviceLine(svc), svc.workDone || svc.type, svc.partsReplaced || '-', `₹${fmt(svc.final > 0 ? svc.final : svc.estimate)}`];
}

// ── Providers ─────────────────────────────────────────────────────────────────

function sendWame(svc, type) {
  const phone = svc.phone.replace(/\D/g, '');
  const text  = type === 'intake' ? intakeText(svc) : readyText(svc);
  const url   = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
  return { method: 'wame', url };
}

async function sendMeta(svc, type) {
  const cfg    = WA_CONFIG.meta;
  const phone  = svc.phone.replace(/\D/g, '');
  const params = type === 'intake' ? intakeParams(svc) : readyParams(svc);
  const template = type === 'intake' ? cfg.intakeTemplate : cfg.readyTemplate;

  const body = {
    messaging_product: 'whatsapp',
    to: phone,
    type: 'template',
    template: {
      name: template,
      language: { code: cfg.templateLanguage },
      components: [{
        type: 'body',
        parameters: params.map(value => ({ type: 'text', text: String(value) })),
      }],
    },
  };

  const res = await fetch(
    `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.accessToken}` },
      body: JSON.stringify(body),
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(`Meta error: ${data.error?.message || JSON.stringify(data)}`);
  return { method: 'meta', messageId: data.messages?.[0]?.id };
}

async function sendAisensy(svc, type) {
  const cfg      = WA_CONFIG.aisensy;
  const phone    = svc.phone.replace(/\D/g, '');
  const params   = type === 'intake' ? intakeParams(svc) : readyParams(svc);
  const template = type === 'intake' ? cfg.intakeTemplate : cfg.readyTemplate;

  const res = await fetch('https://backend.aisensy.com/campaign/t1/api/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apiKey: cfg.apiKey,
      campaignName: template,
      destination: phone,
      userName: 'LapService',
      templateParams: params.map(String),
      source: 'lapservice-app',
      media: {}, buttons: [],
    }),
  });
  const data = await res.json();
  if (!res.ok || data.status === 'error') throw new Error(`AiSensy error: ${data.message}`);
  return { method: 'aisensy', messageId: data.messageId };
}

async function sendWati(svc, type) {
  const cfg      = WA_CONFIG.wati;
  const phone    = svc.phone.replace(/\D/g, '');
  const params   = type === 'intake' ? intakeParams(svc) : readyParams(svc);
  const names    = type === 'intake'
    ? ['name','laptop','issue','type','date','amount']
    : ['name','laptop','type','amount'];
  const template = type === 'intake' ? cfg.intakeTemplate : cfg.readyTemplate;
  const parameters = names.map((name, i) => ({ name, value: String(params[i] || '') }));

  const res = await fetch(
    `${cfg.apiEndpoint.replace(/\/$/, '')}/api/v1/sendTemplateMessage?whatsappNumber=${phone}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.accessToken}` },
      body: JSON.stringify({
        template_name: template,
        broadcast_name: `lapservice_${template}_${Date.now()}`,
        parameters,
      }),
    }
  );
  const data = await res.json();
  if (!res.ok || data.result === false) throw new Error(`WATI error: ${data.info}`);
  return { method: 'wati' };
}

// ── Main send function ────────────────────────────────────────────────────────

/**
 * Send a WhatsApp message using the configured provider.
 * @param {object} svc  - service record
 * @param {string} type - "intake" | "ready"
 */
export async function sendWA(svc, type) {
  const provider = WA_CONFIG.provider;
  switch (provider) {
    case 'wame':    return sendWame(svc, type);
    case 'meta':    return sendMeta(svc, type);
    case 'aisensy': return sendAisensy(svc, type);
    case 'wati':    return sendWati(svc, type);
    default: throw new Error(`Unknown provider: ${provider}`);
  }
}
