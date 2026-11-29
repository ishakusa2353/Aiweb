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
      return res.status(400).json({ valid: false, code: 'KEY_REQUIRED', reason: 'অনুগ্রহ করে একটি সঠিক VIP লাইসেন্স কী দিন।' });
    }

    const rawSupabaseUrl = process.env.SUPABASE_URL || 'https://qbazzarqiplrqqfytajz.supabase.co';
    const SUPABASE_URL = rawSupabaseUrl.trim().replace(/\/+$/, '').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
    const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY || '';

    if (!SUPABASE_KEY) {
      return res.status(503).json({ valid: false, code: 'CONNECTION_ERROR', reason: '❌ লাইসেন্স যাচাই করা যায়নি! অনুগ্রহ করে একটু পরে আবার চেষ্টা করুন।' });
    }

    const resp = await fetch(`${SUPABASE_URL}/rest/v1/ishak_licenses?key=eq.${encodeURIComponent(cleanKey)}&select=*`, {
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      }
    });

    if (!resp.ok) {
      return res.status(503).json({ valid: false, code: 'CONNECTION_ERROR', reason: '❌ লাইসেন্স যাচাই করা যায়নি! অনুগ্রহ করে একটু পরে আবার চেষ্টা করুন।' });
    }

    const rows = await resp.json();
    if (!rows || !rows.length) {
      return res.status(404).json({ valid: false, code: 'INVALID_KEY', reason: '❌ লাইসেন্স কী-টি ভুল অথবা সঠিক নয়! অনুগ্রহ করে সঠিক VIP কী দিন অথবা @IshakVhai-এর সাথে যোগাযোগ করুন।' });
    }

    const row = rows[0];
    if (row.active === false) {
      return res.status(403).json({ valid: false, code: 'LICENSE_BLOCKED', reason: '⛔ এই লাইসেন্স কী-টি স্থগিত বা ব্লক করা হয়েছে! সাহায্যের জন্য @IshakVhai-এর সাথে যোগাযোগ করুন।' });
    }

    // Strict Trader UID Lock check (Rejects missing, unbound, or mismatched UID BEFORE device check)
    const inputTraderId = (traderId || '').trim();
    const expectedTid = row.trader_id ? String(row.trader_id).trim() : '';
    if (!inputTraderId) {
      return res.status(403).json({
        valid: false,
        code: 'TRADER_UID_REQUIRED',
        reason: '🔒 আপনার ট্রেডার আইডি এখনো শনাক্ত হয়নি! অনুগ্রহ করে ব্রোকারের প্রোফাইল (Profile / Settings) ওপেন করে আবার চেষ্টা করুন।'
      });
    }
    if (!expectedTid) {
      return res.status(403).json({
        valid: false,
        code: 'TRADER_UID_UNBOUND',
        reason: `🔒 এই লাইসেন্স কী-টির সাথে কোনো ট্রেডার আইডি যুক্ত করা নেই! আপনার ট্রেডার আইডি (${inputTraderId}) দিয়ে লাইসেন্স নিতে @IshakVhai-এর সাথে যোগাযোগ করুন।`
      });
    }
    if (expectedTid !== inputTraderId) {
      return res.status(403).json({
        valid: false,
        code: 'TRADER_UID_MISMATCH',
        reason: `🔒 ট্রেডার আইডি ম্যাচ করেনি! আপনার অ্যাকাউন্ট আইডি: ${inputTraderId} | অনুমোদিত আইডি: ${expectedTid}`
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
        return res.status(403).json({
          valid: false,
          code: 'DEVICE_LIMIT_REACHED',
          reason: `🔒 ডিভাইস লিমিট শেষ হয়ে গেছে! এই লাইসেন্সটি সর্বোচ্চ ${devLimit}টি ডিভাইসে ব্যবহারযোগ্য।`
        });
      }
    }

    const now = Date.now();
    const exp = row.exp ? Number(row.exp) : null;
    if (exp && now > exp) {
      return res.status(403).json({
        valid: false,
        code: 'LICENSE_EXPIRED',
        reason: '⏳ আপনার VIP লাইসেন্সের মেয়াদ শেষ হয়ে গেছে! নবায়ন করতে @IshakVhai-এর সাথে যোগাযোগ করুন।'
      });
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
    return res.status(500).json({ valid: false, code: 'CONNECTION_ERROR', reason: '❌ লাইসেন্স যাচাই করা যায়নি! অনুগ্রহ করে একটু পরে আবার চেষ্টা করুন।' });
  }
}
