import { supabase, SUPABASE_URL, isSupabaseConfigured, sanitizeSupabaseUrl } from './supabaseClient';
import { LicenseRecord } from '../types';

export function parseDurationToMs(str: string): number | null {
  if (!str) return 30 * 86400 * 1000;
  const s = str.toLowerCase().trim();
  if (s === 'lifetime' || s === 'life' || s === 'permanent') return null;

  const match = s.match(/^(\d+)\s*([mhd])$/);
  if (!match) {
    const num = parseInt(s, 10);
    if (!isNaN(num)) return num * 86400 * 1000;
    return 30 * 86400 * 1000;
  }

  const val = parseInt(match[1], 10);
  const unit = match[2];
  if (unit === 'm') return val * 60 * 1000;
  if (unit === 'h') return val * 3600 * 1000;
  if (unit === 'd') return val * 86400 * 1000;
  return 30 * 86400 * 1000;
}

export const supabaseService = {
  // 0. HEALTH CHECK
  async checkConnection(): Promise<{ active: boolean; count: number; error?: string }> {
    try {
      const resp = await fetch('/api/supabase/status');
      if (resp.ok) {
        const data = await resp.json();
        return {
          active: data.isSupabaseActive,
          count: data.keyCount || 0,
        };
      }
    } catch {
      // Ignore and try direct
    }

    if (isSupabaseConfigured) {
      try {
        const { data, error, count } = await supabase
          .from('ishak_licenses')
          .select('*', { count: 'exact' });

        if (!error) {
          return { active: true, count: count || data?.length || 0 };
        }
      } catch {
        // fall through
      }
    }

    return { active: false, count: 0 };
  },

  // 1. ADMIN LOGIN
  async adminLogin(password: string): Promise<{ success: boolean; error?: string }> {
    const cleanPass = password.trim();
    if (!cleanPass) {
      return { success: false, error: 'Please enter the admin password!' };
    }

    try {
      const resp = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: cleanPass }),
      });

      if (resp.ok) {
        const data = await resp.json();
        if (data.success) {
          localStorage.setItem('ishak_admin_auth', 'authenticated');
          return { success: true };
        }
        return { success: false, error: data.error || 'Incorrect admin password!' };
      } else {
        const errData = await resp.json().catch(() => ({}));
        return { success: false, error: errData.error || 'Incorrect admin password! Please enter the valid password.' };
      }
    } catch {
      // network fallback below
    }

    // Direct Supabase fallback if server is unreachable
    if (isSupabaseConfigured) {
      try {
        const { data } = await supabase
          .from('ishak_licenses')
          .select('note')
          .eq('key', '__ADMIN_CONFIG__')
          .maybeSingle();

        const storedPass = data?.note;
        if (cleanPass === 'ishakdevos' || (storedPass && cleanPass === storedPass.trim())) {
          localStorage.setItem('ishak_admin_auth', 'authenticated');
          return { success: true };
        }
      } catch {
        // Fall through
      }
    }

    if (cleanPass === 'ishakdevos') {
      localStorage.setItem('ishak_admin_auth', 'authenticated');
      return { success: true };
    }

    return { success: false, error: 'Incorrect admin password! Please enter the valid password.' };
  },

  // 2. CHANGE ADMIN PASSWORD
  async changePassword(oldPassword: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
    const cleanOld = oldPassword.trim();
    const cleanNew = newPassword.trim();

    if (!cleanNew) {
      return { success: false, error: 'New password cannot be empty.' };
    }

    try {
      const resp = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldPassword: cleanOld, newPassword: cleanNew }),
      });

      if (resp.ok) {
        const data = await resp.json();
        if (data.success) {
          // If direct Supabase is active, sync it as well
          if (isSupabaseConfigured) {
            supabase.from('ishak_licenses').upsert({
              key: '__ADMIN_CONFIG__',
              active: true,
              tier: 'ADMIN',
              duration: 'lifetime',
              note: cleanNew,
              created_at: Date.now(),
            }, { onConflict: 'key' }).then();
          }
          return { success: true };
        }
        return { success: false, error: data.error };
      }
    } catch {
      // fallback to direct supabase
    }

    if (isSupabaseConfigured) {
      try {
        const { data } = await supabase
          .from('ishak_licenses')
          .select('note')
          .eq('key', '__ADMIN_CONFIG__')
          .maybeSingle();

        const current = data?.note ? data.note.trim() : null;
        if (current && cleanOld !== current) {
          return { success: false, error: 'Current password is incorrect!' };
        }

        const { error: upsertErr } = await supabase.from('ishak_licenses').upsert({
          key: '__ADMIN_CONFIG__',
          active: true,
          tier: 'ADMIN',
          duration: 'lifetime',
          note: cleanNew,
          created_at: Date.now(),
        }, { onConflict: 'key' });

        if (upsertErr) {
          return { success: false, error: 'Failed to update password: ' + upsertErr.message };
        }
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err.message || 'Failed to change password.' };
      }
    }

    return { success: false, error: 'Failed to change password.' };
  },

  // 3. GET ALL LICENSES (Server-First with Supabase Fallback)
  async getAllLicenses(): Promise<LicenseRecord[]> {
    // 1. Try Server API first (Fast, handles local DB + Supabase sync)
    try {
      const resp = await fetch('/api/keys');
      if (resp.ok) {
        const json = await resp.json();
        if (json.success && Array.isArray(json.keys)) {
          return json.keys.map((d: any) => ({
            key: d.key,
            active: d.active !== false,
            tier: d.tier || 'VIP',
            duration: d.duration || '30d',
            duration_ms: d.duration_ms ? Number(d.duration_ms) : (parseDurationToMs(d.duration || '30d') || undefined),
            exp: d.exp !== null && d.exp !== undefined ? Number(d.exp) : null,
            first_login_at: d.first_login_at ? Number(d.first_login_at) : null,
            device_id: d.device_id || '',
            device_limit: d.device_limit !== undefined && d.device_limit !== null ? Number(d.device_limit) : 1,
            trader_id: d.trader_id || '',
            created_at: d.created_at ? Number(d.created_at) : Date.now(),
            last_used_at: d.last_used_at ? Number(d.last_used_at) : undefined,
            note: d.note || '',
          }));
        }
      }
    } catch (err) {
      console.warn('Server /api/keys fetch error, checking direct Supabase...', err);
    }

    // 2. Direct Supabase Fallback if server failed
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('ishak_licenses')
          .select('*')
          .neq('key', '__ADMIN_CONFIG__')
          .order('created_at', { ascending: false });

        if (!error && data) {
          return data.map((d: any) => {
            let limit = d.device_limit !== undefined && d.device_limit !== null ? Number(d.device_limit) : 1;
            if (d.note && d.note.includes('[DEV_LIMIT:')) {
              const mLimit = d.note.match(/\[DEV_LIMIT:(-?\d+)\]/);
              if (mLimit) limit = Number(mLimit[1]);
            }
            if (d.note && (d.note.includes('UNLIMITED') || d.note.includes('[DEV_LIMIT:0]'))) {
              limit = 0;
            }
            return {
              key: d.key,
              active: d.active !== false,
              tier: d.tier || 'VIP',
              duration: d.duration || '30d',
              duration_ms: d.duration_ms ? Number(d.duration_ms) : (parseDurationToMs(d.duration || '30d') || undefined),
              exp: d.exp !== null && d.exp !== undefined ? Number(d.exp) : null,
              first_login_at: d.first_login_at ? Number(d.first_login_at) : null,
              device_id: d.device_id || '',
              device_limit: limit,
              trader_id: d.trader_id || '',
              created_at: d.created_at ? Number(d.created_at) : Date.now(),
              last_used_at: d.last_used_at ? Number(d.last_used_at) : undefined,
              note: d.note || '',
            };
          });
        }
      } catch (err) {
        console.warn('Supabase direct fetch failed:', err);
      }
    }

    return [];
  },

  // 4. CREATE NEW LICENSE (Dual-Safe: Server API + Supabase sync)
  async createLicense(payload: {
    key?: string;
    tier: string;
    duration: string;
    customValue?: string;
    customUnit?: string;
    traderId?: string;
    note?: string;
    deviceLimit?: number;
  }): Promise<{ success: boolean; error?: string }> {
    // 1. Send to server API first
    try {
      const resp = await fetch('/api/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (resp.ok) {
        const json = await resp.json();
        if (json.success) {
          // If direct Supabase is configured, also upsert to Supabase
          if (isSupabaseConfigured && json.key) {
            const rawItem = json.key;
            supabase.from('ishak_licenses').upsert(rawItem, { onConflict: 'key' }).then(({ error }) => {
              if (error && error.message && error.message.includes('device_limit')) {
                let note = rawItem.note || '';
                if (rawItem.device_limit !== undefined && !note.includes('[DEV_LIMIT:')) {
                  note = (note ? note + ' ' : '') + `[DEV_LIMIT:${rawItem.device_limit}]`;
                }
                const { device_limit, ...fallbackItem } = rawItem;
                fallbackItem.note = note;
                supabase.from('ishak_licenses').upsert(fallbackItem, { onConflict: 'key' }).then();
              }
            });
          }
          return { success: true };
        } else {
          return { success: false, error: json.error || 'Server error creating key' };
        }
      }
    } catch (err: any) {
      console.warn('Server /api/keys POST failed, trying direct Supabase...', err);
    }

    // 2. Direct Supabase Fallback if server is not reachable
    let finalKey = (payload.key || '').trim().toUpperCase();
    if (!finalKey) {
      const rand1 = Math.random().toString(36).substring(2, 6).toUpperCase();
      const rand2 = Math.random().toString(36).substring(2, 6).toUpperCase();
      const rand3 = Math.random().toString(36).substring(2, 6).toUpperCase();
      const timeToken = Date.now().toString(36).substring(3, 7).toUpperCase();
      finalKey = `TP-${(payload.tier || 'VIP').toUpperCase()}-${rand1}-${rand2}-${rand3}-${timeToken}`;
    }

    let finalDuration = payload.duration || '30d';
    let durationMs: number | null = parseDurationToMs(finalDuration);

    if (payload.customUnit && payload.customValue) {
      const num = Math.max(1, parseInt(payload.customValue, 10) || 1);
      if (payload.customUnit === 'minutes') {
        durationMs = num * 60 * 1000;
        finalDuration = `${num}m`;
      } else if (payload.customUnit === 'hours') {
        durationMs = num * 3600 * 1000;
        finalDuration = `${num}h`;
      } else if (payload.customUnit === 'days') {
        durationMs = num * 86400 * 1000;
        finalDuration = `${num}d`;
      } else if (payload.customUnit === 'lifetime') {
        durationMs = null;
        finalDuration = 'lifetime';
      }
    }

    let deviceLimit = 1;
    if (payload.deviceLimit !== undefined && payload.deviceLimit !== null) {
      if (payload.deviceLimit === 0 || payload.deviceLimit === -1 || String(payload.deviceLimit).toLowerCase().includes('unlimited')) {
        deviceLimit = 0;
      } else {
        deviceLimit = Math.max(0, Number(payload.deviceLimit));
      }
    }

    let finalNote = (payload.note || '').trim();
    if (deviceLimit === 0 || deviceLimit === -1) {
      if (!finalNote.includes('[DEV_LIMIT:0]')) {
        finalNote = (finalNote ? finalNote + ' ' : '') + '[DEV_LIMIT:0] [UNLIMITED_DEVICES]';
      }
    } else {
      if (!finalNote.includes('[DEV_LIMIT:')) {
        finalNote = (finalNote ? finalNote + ' ' : '') + `[DEV_LIMIT:${deviceLimit}]`;
      }
    }

    if (isSupabaseConfigured) {
      try {
        const insertObj: any = {
          key: finalKey,
          active: true,
          tier: (payload.tier || 'VIP').toUpperCase(),
          duration: finalDuration,
          duration_ms: durationMs,
          exp: null,
          first_login_at: null,
          device_id: '',
          device_limit: deviceLimit,
          trader_id: (payload.traderId || '').trim(),
          created_at: Date.now(),
          last_used_at: null,
          note: finalNote,
        };

        const { error } = await supabase.from('ishak_licenses').insert(insertObj);

        if (error) {
          if (error.message && error.message.includes('device_limit')) {
            let note = insertObj.note || '';
            if (!note.includes('[DEV_LIMIT:')) {
              note = (note ? note + ' ' : '') + `[DEV_LIMIT:${deviceLimit}]`;
            }
            const { device_limit, ...fallbackObj } = insertObj;
            fallbackObj.note = note;
            const { error: fallbackErr } = await supabase.from('ishak_licenses').insert(fallbackObj);
            if (fallbackErr) {
              return { success: false, error: fallbackErr.message };
            }
            return { success: true };
          }
          return { success: false, error: error.message };
        }
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    }

    return { success: false, error: 'Failed to create key on both server and database.' };
  },

  // 5. TOGGLE ACTIVE
  async toggleActive(key: string, currentActive: boolean): Promise<boolean> {
    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !currentActive }),
      });
      if (resp.ok) {
        if (isSupabaseConfigured) {
          supabase.from('ishak_licenses').update({ active: !currentActive }).eq('key', key).then();
        }
        return true;
      }
    } catch {
      // fallback
    }

    if (isSupabaseConfigured) {
      try {
        const { error } = await supabase
          .from('ishak_licenses')
          .update({ active: !currentActive })
          .eq('key', key);
        return !error;
      } catch {
        return false;
      }
    }

    return false;
  },

  // 6. EXTEND LICENSE (Custom Minutes, Hours, Days)
  async extendLicense(key: string, value: number, unit: 'minutes' | 'hours' | 'days' = 'days'): Promise<boolean> {
    const numVal = Number(value);
    if (!numVal || numVal <= 0) return false;

    let addMs = 0;
    if (unit === 'minutes') addMs = numVal * 60 * 1000;
    else if (unit === 'hours') addMs = numVal * 3600 * 1000;
    else addMs = numVal * 86400 * 1000;

    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extendValue: numVal, extendUnit: unit, extendMs: addMs }),
      });
      if (resp.ok) {
        // Also sync directly to supabase if configured
        if (isSupabaseConfigured) {
          try {
            const { data } = await supabase
              .from('ishak_licenses')
              .select('*')
              .eq('key', key)
              .maybeSingle();

            if (data) {
              const now = Date.now();
              if (data.exp !== null && data.exp !== undefined) {
                const base = Number(data.exp) > now ? Number(data.exp) : now;
                const newExp = base + addMs;
                await supabase.from('ishak_licenses').update({ exp: newExp, active: true }).eq('key', key);
              } else {
                const curMs = data.duration_ms ? Number(data.duration_ms) : (parseDurationToMs(data.duration || '30d') || (30 * 86400000));
                await supabase.from('ishak_licenses').update({ duration_ms: curMs + addMs, active: true }).eq('key', key);
              }
            }
          } catch {}
        }
        return true;
      }
    } catch {
      // fallback
    }

    if (isSupabaseConfigured) {
      try {
        const { data } = await supabase
          .from('ishak_licenses')
          .select('*')
          .eq('key', key)
          .maybeSingle();

        if (!data) return false;

        const now = Date.now();
        if (data.exp !== null && data.exp !== undefined) {
          const base = Number(data.exp) > now ? Number(data.exp) : now;
          const newExp = base + addMs;
          const { error } = await supabase
            .from('ishak_licenses')
            .update({ exp: newExp, active: true })
            .eq('key', key);
          return !error;
        } else {
          const curMs = data.duration_ms ? Number(data.duration_ms) : (parseDurationToMs(data.duration || '30d') || (30 * 86400000));
          const { error } = await supabase
            .from('ishak_licenses')
            .update({ duration_ms: curMs + addMs, active: true })
            .eq('key', key);
          return !error;
        }
      } catch {
        return false;
      }
    }

    return false;
  },

  // 7. DELETE LICENSE
  async deleteLicense(key: string): Promise<boolean> {
    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(key)}`, {
        method: 'DELETE',
      });
      if (resp.ok) {
        if (isSupabaseConfigured) {
          supabase.from('ishak_licenses').delete().eq('key', key).then();
        }
        return true;
      }
    } catch {
      // fallback
    }

    if (isSupabaseConfigured) {
      try {
        const { error } = await supabase.from('ishak_licenses').delete().eq('key', key);
        return !error;
      } catch {
        return false;
      }
    }

    return false;
  },

  // 8. RESET DEVICE LOCK
  async resetDevice(key: string): Promise<boolean> {
    try {
      const resp = await fetch(`/api/keys/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetDevice: true }),
      });
      if (resp.ok) {
        if (isSupabaseConfigured) {
          supabase.from('ishak_licenses').update({ device_id: '' }).eq('key', key).then();
        }
        return true;
      }
    } catch {
      // fallback
    }

    if (isSupabaseConfigured) {
      try {
        const { error } = await supabase
          .from('ishak_licenses')
          .update({ device_id: '' })
          .eq('key', key);
        return !error;
      } catch {
        return false;
      }
    }

    return false;
  },

  // 9. VERIFY LICENSE STATUS
  async verifyLicense(
    keyToTest: string,
    traderId?: string,
    deviceId?: string
  ): Promise<{
    valid: boolean;
    code?: string;
    reason?: string;
    exp?: number | null;
    duration?: string;
    tier?: string;
    traderId?: string;
    deviceId?: string;
  }> {
    const key = (keyToTest || '').trim().toUpperCase();
    if (!key) {
      return { valid: false, code: 'KEY_REQUIRED', reason: 'অনুগ্রহ করে একটি সঠিক VIP লাইসেন্স কী দিন।' };
    }

    // Try server API first
    try {
      const resp = await fetch('/api/verify-license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, traderId, deviceId }),
      });

      if (resp.ok || resp.status === 400 || resp.status === 403 || resp.status === 404) {
        const resJson = await resp.json();
        if (resJson && typeof resJson.valid === 'boolean') {
          return resJson;
        }
      }
    } catch {
      // fallback to direct verification
    }

    if (isSupabaseConfigured) {
      try {
        const { data: row, error } = await supabase
          .from('ishak_licenses')
          .select('*')
          .eq('key', key)
          .maybeSingle();

        if (error || !row) {
          return {
            valid: false,
            code: 'INVALID_KEY',
            reason: '❌ লাইসেন্স কী-টি ভুল অথবা সঠিক নয়! অনুগ্রহ করে সঠিক VIP কী দিন অথবা @IshakVhai-এর সাথে যোগাযোগ করুন।',
          };
        }

        if (row.active === false) {
          return {
            valid: false,
            code: 'LICENSE_BLOCKED',
            reason: '⛔ এই লাইসেন্স কী-টি স্থগিত বা ব্লক করা হয়েছে! সাহায্যের জন্য @IshakVhai-এর সাথে যোগাযোগ করুন।',
          };
        }

        const inputTid = (traderId || '').trim();
        const expectedTid = row.trader_id ? String(row.trader_id).trim() : '';
        if (!inputTid) {
          return {
            valid: false,
            code: 'TRADER_UID_REQUIRED',
            reason: '🔒 আপনার ট্রেডার আইডি এখনো শনাক্ত হয়নি! অনুগ্রহ করে ব্রোকারের প্রোফাইল (Profile / Settings) ওপেন করে আবার চেষ্টা করুন।',
          };
        }
        if (!expectedTid) {
          return {
            valid: false,
            code: 'TRADER_UID_UNBOUND',
            reason: `🔒 এই লাইসেন্স কী-টির সাথে কোনো ট্রেডার আইডি যুক্ত করা নেই! আপনার ট্রেডার আইডি (${inputTid}) দিয়ে লাইসেন্স নিতে @IshakVhai-এর সাথে যোগাযোগ করুন।`,
          };
        }
        if (expectedTid !== inputTid) {
          return {
            valid: false,
            code: 'TRADER_UID_MISMATCH',
            reason: `🔒 ট্রেডার আইডি ম্যাচ করেনি! আপনার অ্যাকাউন্ট আইডি: ${inputTid} | অনুমোদিত আইডি: ${expectedTid}`,
          };
        }

        const myDeviceId = deviceId || '';
        const registeredDevices = (row.device_id || '')
          .split(',')
          .map((d: string) => d.trim())
          .filter(Boolean);

        let devLimit = row.device_limit !== undefined && row.device_limit !== null ? Number(row.device_limit) : 1;
        if (row.note && row.note.includes('[DEV_LIMIT:')) {
          const mDev = row.note.match(/\[DEV_LIMIT:(-?\d+)\]/);
          if (mDev) devLimit = Number(mDev[1]);
        }
        if (row.note && (row.note.includes('UNLIMITED') || row.note.includes('[DEV_LIMIT:0]'))) {
          devLimit = 0;
        }
        const isUnlimited = devLimit === 0 || devLimit === -1 || devLimit >= 9999;
        const updates: any = {};
        let needPatch = false;

        if (myDeviceId) {
          const alreadyRegistered = registeredDevices.includes(myDeviceId);
          if (!alreadyRegistered) {
            if (!isUnlimited && registeredDevices.length >= devLimit) {
              return {
                valid: false,
                code: 'DEVICE_LIMIT_REACHED',
                reason: `🔒 ডিভাইস লিমিট শেষ হয়ে গেছে! এই লাইসেন্সটি সর্বোচ্চ ${devLimit}টি ডিভাইসে ব্যবহারযোগ্য।`,
              };
            }
            registeredDevices.push(myDeviceId);
            updates.device_id = registeredDevices.join(',');
            needPatch = true;
          }
        }

        const now = Date.now();
        let firstLogin = row.first_login_at ? Number(row.first_login_at) : null;
        let exp = row.exp !== null && row.exp !== undefined ? Number(row.exp) : null;
        const durationMs = row.duration_ms ? Number(row.duration_ms) : parseDurationToMs(row.duration || '30d');

        if (!firstLogin) {
          firstLogin = now;
          updates.first_login_at = firstLogin;
          if (row.duration !== 'lifetime' && durationMs) {
            exp = firstLogin + durationMs;
            updates.exp = exp;
          }
          needPatch = true;
        }

        updates.last_used_at = now;
        needPatch = true;

        if (exp && now > exp) {
          return {
            valid: false,
            code: 'LICENSE_EXPIRED',
            reason: '⏳ আপনার VIP লাইসেন্সের মেয়াদ শেষ হয়ে গেছে! নবায়ন করতে @IshakVhai-এর সাথে যোগাযোগ করুন।',
          };
        }

        if (needPatch) {
          supabase.from('ishak_licenses').update(updates).eq('key', key).then();
        }

        return {
          valid: true,
          exp,
          duration: row.duration || '30d',
          tier: row.tier || 'VIP',
          traderId: row.trader_id || inputTid || '',
          deviceId: row.device_id || myDeviceId,
        };
      } catch (err: any) {
        return {
          valid: false,
          code: 'CONNECTION_ERROR',
          reason: '❌ লাইসেন্স যাচাই করা যায়নি! অনুগ্রহ করে ইন্টারনেট সংযোগ চেক করে আবার চেষ্টা করুন।',
        };
      }
    }

    return {
      valid: false,
      code: 'CONNECTION_ERROR',
      reason: '❌ লাইসেন্স যাচাই করা যায়নি! অনুগ্রহ করে একটু পরে আবার চেষ্টা করুন।',
    };
  },

  // 10. MAINTENANCE MODE MANAGEMENT
  async getMaintenanceMode(): Promise<boolean> {
    try {
      const resp = await fetch('/api/maintenance-status');
      if (resp.ok) {
        const json = await resp.json();
        if (typeof json.maintenanceMode === 'boolean') {
          return json.maintenanceMode;
        }
      }
    } catch {
      // fallback
    }

    if (isSupabaseConfigured) {
      try {
        const { data } = await supabase
          .from('ishak_licenses')
          .select('active')
          .eq('key', '__MAINTENANCE_CONFIG__')
          .maybeSingle();
        if (data && typeof data.active === 'boolean') {
          return data.active;
        }
      } catch {}
    }

    return false;
  },

  async setMaintenanceMode(enabled: boolean): Promise<{ success: boolean; maintenanceMode: boolean }> {
    try {
      const resp = await fetch('/api/admin/maintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (resp.ok) {
        const json = await resp.json();
        if (isSupabaseConfigured) {
          supabase.from('ishak_licenses').upsert({
            key: '__MAINTENANCE_CONFIG__',
            active: enabled,
            tier: 'SYSTEM',
            duration: 'system',
            note: enabled ? 'MAINTENANCE_ON' : 'MAINTENANCE_OFF',
            created_at: Date.now(),
          }, { onConflict: 'key' }).then();
        }
        return { success: true, maintenanceMode: json.maintenanceMode !== false };
      }
    } catch (e) {
      console.warn('Set maintenance mode via server API failed:', e);
    }

    if (isSupabaseConfigured) {
      try {
        await supabase.from('ishak_licenses').upsert({
          key: '__MAINTENANCE_CONFIG__',
          active: enabled,
          tier: 'SYSTEM',
          duration: 'system',
          note: enabled ? 'MAINTENANCE_ON' : 'MAINTENANCE_OFF',
          created_at: Date.now(),
        }, { onConflict: 'key' });
        return { success: true, maintenanceMode: enabled };
      } catch (err) {}
    }

    return { success: false, maintenanceMode: enabled };
  },
};
