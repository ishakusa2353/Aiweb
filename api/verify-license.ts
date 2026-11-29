export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch(e) {}
    }
    const { key, traderId, deviceId } = body || {};
    const cleanKey = (key || '').trim().toUpperCase();

    if (!cleanKey) {
      return res.status(400).json({ valid: false, reason: 'No VIP License Key provided!' });
    }

    const rawSupabaseUrl = process.env.SUPABASE_URL || 'https://qbazzarqiplrqqfytajz.supabase.co';
    const SUPABASE_URL = rawSupabaseUrl.trim().replace(/\/+$/, '').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
    const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY || '';

    if (!SUPABASE_KEY) {
      return res.status(503).json({ valid: false, reason: 'Verification service temporarily unavailable. Please try again.' });
    }

    const resp = await fetch(`${SUPABASE_URL}/rest/v1/ishak_licenses?key=eq.${encodeURIComponent(cleanKey)}&select=*`, {
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      }
    });

    if (!resp.ok) {
      return res.status(503).json({ valid: false, reason: 'Service temporarily unavailable. Please try again.' });
    }

    const rows = await resp.json();
    if (!rows || !rows.length) {
      return res.status(404).json({ valid: false, reason: '❌ WRONG LICENCES! Invalid license key. Please enter a valid key and try again.' });
    }

    const row = rows[0];
    if (row.active === false) {
      return res.status(403).json({ valid: false, reason: 'This license has been deactivated.' });
    }

    // Strict Trader UID Lock check (Rejects missing, unbound, or mismatched UID BEFORE device check)
    const inputTraderId = (traderId || '').trim();
    const expectedTid = row.trader_id ? String(row.trader_id).trim() : '';
    if (!inputTraderId) {
      return res.status(403).json({
        valid: false,
        code: 'TRADER_UID_REQUIRED',
        reason: '🔒 Trader UID was not detected from your broker account. Please ensure you are logged into your broker account and try again.'
      });
    }
    if (!expectedTid) {
      return res.status(403).json({
        valid: false,
        code: 'TRADER_UID_UNBOUND',
        reason: `🔒 Access denied! This license key is not assigned to any Trader UID. Generate a license bound to Trader UID (${inputTraderId}) in the Admin Panel.`
      });
    }
    if (expectedTid !== inputTraderId) {
      return res.status(403).json({
        valid: false,
        code: 'TRADER_UID_MISMATCH',
        reason: `🔒 Trader UID mismatch! Detected Account UID: ${inputTraderId} | Authorized License UID: ${expectedTid}`
      });
    }

    // Device check
    const inputDeviceId = (deviceId || '').trim();
    const registeredDevices = (row.device_id || '')
      .split(',')
      .map((d: string) => d.trim())
      .filter(Boolean);
    if (inputDeviceId && registeredDevices.length > 0 && !registeredDevices.includes(inputDeviceId)) {
      let devLimit = row.device_limit !== undefined && row.device_limit !== null ? Number(row.device_limit) : 1;
      if (row.note && row.note.includes('[DEV_LIMIT:')) {
        const mDev = row.note.match(/\[DEV_LIMIT:(-?\d+)\]/);
        if (mDev) devLimit = Number(mDev[1]);
      }
      if (row.note && (row.note.includes('UNLIMITED') || row.note.includes('[DEV_LIMIT:0]'))) {
        devLimit = 0;
      }
      const isUnlimited = devLimit === 0 || devLimit === -1 || devLimit >= 9999;
      if (!isUnlimited && registeredDevices.length >= devLimit) {
        return res.status(403).json({ valid: false, reason: 'This license is linked to another device.' });
      }
    }

    const now = Date.now();
    const exp = row.exp ? Number(row.exp) : null;
    if (exp && now > exp) {
      return res.status(403).json({ valid: false, reason: 'This license key has expired.' });
    }

    return res.status(200).json({
      valid: true,
      exp: exp,
      tier: row.tier || 'VIP',
      duration: row.duration || '30d',
      traderId: row.trader_id || inputTraderId || ''
    });
  } catch (err: any) {
    console.error('License verification error:', err);
    return res.status(500).json({ valid: false, reason: 'Service temporarily unavailable. Please try again.' });
  }
}
