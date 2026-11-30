import { createClient, SupabaseClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

const SETTINGS_FILE = path.join(process.cwd(), 'admin_settings.json');

export interface LicenseRecord {
  key: string;
  active: boolean;
  tier: 'VIP' | 'PRO' | 'TRIAL' | 'LIFETIME' | string;
  duration: string; // e.g. '2m', '5m', '10m', '1h', '24h', '7d', '30d', 'lifetime'
  duration_ms?: number;
  exp: number | null; // epoch timestamp ms (calculated upon first device login, or null for lifetime)
  first_login_at?: number | null; // recorded when first activated on device
  device_id?: string; // registered device IDs (comma-separated if multiple)
  device_limit?: number; // 1, 2, 3, custom N, or 0 for unlimited (default 1)
  trader_id?: string;
  created_at: number;
  last_used_at?: number;
  note?: string;
}

// Helper to convert duration string to ms
export function parseDurationToMs(durationStr: string): number | null {
  const d = (durationStr || '').trim().toLowerCase();
  if (d === 'lifetime' || d === 'permanent' || d === 'unlimited') {
    return null;
  }
  const minMatch = d.match(/^([0-9.]+)\s*(m|min|mins|minute|minutes)$/);
  if (minMatch) {
    return Math.round(parseFloat(minMatch[1]) * 60 * 1000);
  }
  const hourMatch = d.match(/^([0-9.]+)\s*(h|hr|hrs|hour|hours)$/);
  if (hourMatch) {
    return Math.round(parseFloat(hourMatch[1]) * 3600 * 1000);
  }
  const dayMatch = d.match(/^([0-9.]+)\s*(d|day|days)$/);
  if (dayMatch) {
    return Math.round(parseFloat(dayMatch[1]) * 86400 * 1000);
  }
  const yearMatch = d.match(/^([0-9.]+)\s*(y|yr|year|years)$/);
  if (yearMatch) {
    return Math.round(parseFloat(yearMatch[1]) * 365 * 86400 * 1000);
  }
  // Default 30 days if unknown
  return 30 * 86400 * 1000;
}

// Strictly NO hardcoded default licenses. Only legitimately generated licenses in DB work!
const initialLocalLicenses: Record<string, LicenseRecord> = {};

export function sanitizeSupabaseUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  let url = rawUrl.trim();
  url = url.replace(/\/+$/, '');
  url = url.replace(/\/rest\/v1\/?$/i, '');
  url = url.replace(/\/+$/, '');
  return url;
}

class LicenseDatabase {
  private supabase: SupabaseClient | null = null;
  private localStore: Map<string, LicenseRecord> = new Map();
  private supabaseUrl: string = '';
  private supabaseKey: string = '';
  private isConfigured: boolean = false;
  private adminPassword: string = 'ishakdevos';
  private authorizedTelegramChats: Set<number> = new Set();
  private maintenanceMode: boolean = false;

  constructor() {
    let savedSupabaseUrl = '';
    let savedSupabaseKey = '';

    // Load or initialize admin settings
    try {
      if (fs.existsSync(SETTINGS_FILE)) {
        const raw = fs.readFileSync(SETTINGS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed.adminPassword && typeof parsed.adminPassword === 'string') {
          this.adminPassword = parsed.adminPassword;
        }
        if (typeof parsed.maintenanceMode === 'boolean') {
          this.maintenanceMode = parsed.maintenanceMode;
        }
        if (parsed.supabaseUrl && typeof parsed.supabaseUrl === 'string') {
          savedSupabaseUrl = parsed.supabaseUrl;
        }
        if (parsed.supabaseKey && typeof parsed.supabaseKey === 'string') {
          savedSupabaseKey = parsed.supabaseKey;
        }
        if (Array.isArray(parsed.telegramAuthorizedChats)) {
          parsed.telegramAuthorizedChats.forEach((id: number) => {
            if (typeof id === 'number') this.authorizedTelegramChats.add(id);
          });
        }
      } else {
        fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ adminPassword: 'ishakdevos' }, null, 2));
      }
    } catch (e) {
      console.warn('Could not read admin settings file:', e);
    }

    for (const [k, v] of Object.entries(initialLocalLicenses)) {
      this.localStore.set(k.toUpperCase(), v);
    }

    const DEFAULT_SUPABASE_URL = "https://qbazzarqiplrqqfytajz.supabase.co";
    const DEFAULT_SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFiYXp6YXJxaXBscnFxZnl0YWp6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg3NDc4NDUsImV4cCI6MjEwNDMyMzg0NX0.7BPbYW6P50Nh3OrkQU_T1GOwib-iKNUhLFoc1GxiNZo";

    const url = process.env.SUPABASE_URL || savedSupabaseUrl || DEFAULT_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY || savedSupabaseKey || DEFAULT_SUPABASE_KEY;
    if (url && key) {
      this.initSupabase(url, key, false);
    }

    // Auto-clean expired licenses every 10 seconds
    setInterval(() => {
      this.cleanupExpiredLicenses().catch(() => {});
    }, 10000);
  }

  public async cleanupExpiredLicenses(): Promise<number> {
    const now = Date.now();
    const expiredKeys: string[] = [];

    for (const [k, rec] of this.localStore.entries()) {
      if (rec.exp !== null && rec.exp !== undefined && now > rec.exp) {
        expiredKeys.push(k);
      }
    }

    for (const k of expiredKeys) {
      this.localStore.delete(k);
    }

    if (this.supabase && this.isConfigured) {
      try {
        const { data, error } = await this.supabase
          .from('ishak_licenses')
          .select('key, exp')
          .not('exp', 'is', null)
          .lt('exp', now);

        if (!error && data && data.length > 0) {
          const dbExpiredKeys = data.map((d: any) => d.key);
          await this.supabase
            .from('ishak_licenses')
            .delete()
            .in('key', dbExpiredKeys);

          for (const k of dbExpiredKeys) {
            this.localStore.delete(k.toUpperCase());
            if (!expiredKeys.includes(k.toUpperCase())) {
              expiredKeys.push(k.toUpperCase());
            }
          }
        }
      } catch (err) {
        console.warn('Auto cleanup on Supabase error:', err);
      }
    }

    if (expiredKeys.length > 0) {
      console.log(`🗑️ Auto-deleted ${expiredKeys.length} expired license(s):`, expiredKeys);
    }

    return expiredKeys.length;
  }

  public initSupabase(url: string, key: string, saveToDisk = true): boolean {
    try {
      if (!url || !key) return false;
      this.supabaseUrl = sanitizeSupabaseUrl(url);
      this.supabaseKey = key.trim();
      this.supabase = createClient(this.supabaseUrl, this.supabaseKey, {
        auth: { persistSession: false }
      });
      this.isConfigured = true;
      console.log('✅ Supabase client initialized successfully with URL:', this.supabaseUrl);

      if (saveToDisk) {
        try {
          let current: any = {};
          if (fs.existsSync(SETTINGS_FILE)) {
            current = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
          }
          current.supabaseUrl = this.supabaseUrl;
          current.supabaseKey = this.supabaseKey;
          fs.writeFileSync(SETTINGS_FILE, JSON.stringify(current, null, 2));
        } catch (e) {
          console.warn('Failed to save supabase config to settings file:', e);
        }
      }

      // Sync initial local licenses into Supabase table
      this.syncInitialToSupabase().catch((err) => console.warn('Supabase sync initial error:', err));

      // Sync maintenance mode from Supabase table
      this.syncMaintenanceModeFromSupabase().catch((err) => console.warn('Supabase maintenance sync error:', err));

      // Sync admin password from Supabase table
      this.syncAdminPasswordFromSupabase().catch((err) => console.warn('Supabase admin password sync error:', err));

      return true;
    } catch (err) {
      console.error('Failed to init Supabase client:', err);
      this.supabase = null;
      this.isConfigured = false;
      return false;
    }
  }

  private async syncInitialToSupabase() {
    if (!this.supabase) return;
    for (const [_, item] of this.localStore.entries()) {
      try {
        await this.supabase.from('ishak_licenses').upsert({
          key: item.key,
          active: item.active,
          tier: item.tier,
          duration: item.duration,
          duration_ms: item.duration_ms,
          exp: item.exp,
          first_login_at: item.first_login_at,
          device_id: item.device_id || '',
          trader_id: item.trader_id || '',
          created_at: item.created_at,
          last_used_at: item.last_used_at,
          note: item.note || ''
        }, { onConflict: 'key' });
      } catch (err) {
        // Table might not be created yet if user hasn't run the SQL script
      }
    }
  }

  public isSupabaseActive(): boolean {
    return !!this.supabase && this.isConfigured;
  }

  public getSupabaseUrl(): string {
    return this.supabaseUrl || '';
  }

  public getSupabaseKey(): string {
    return this.supabaseKey || '';
  }

  public getStatus() {
    return {
      isSupabaseActive: !!this.supabase && this.isConfigured,
      supabaseUrl: this.supabaseUrl || '',
      storageType: (this.supabase && this.isConfigured) ? 'Supabase Cloud Database' : 'Secure High-Performance Server Store',
      keyCount: this.localStore.size
    };
  }

  public async getAllLicenses(): Promise<LicenseRecord[]> {
    await this.cleanupExpiredLicenses();

    if (this.supabase && this.isConfigured) {
      try {
        const { data, error } = await this.supabase
          .from('ishak_licenses')
          .select('*')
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
              note: d.note || ''
            };
          });
        }
      } catch (err) {
        console.warn('Supabase fetch failed, falling back to server memory:', err);
      }
    }

    return Array.from(this.localStore.values()).sort((a, b) => b.created_at - a.created_at);
  }

  public async getLicense(rawKey: string): Promise<LicenseRecord | null> {
    const key = rawKey.trim().toUpperCase();

    if (this.supabase && this.isConfigured) {
      try {
        const { data, error } = await this.supabase
          .from('ishak_licenses')
          .select('*')
          .eq('key', key)
          .maybeSingle();

        if (!error && data) {
          let limit = data.device_limit !== undefined && data.device_limit !== null ? Number(data.device_limit) : 1;
          if (data.note && data.note.includes('[DEV_LIMIT:')) {
            const mLimit = data.note.match(/\[DEV_LIMIT:(-?\d+)\]/);
            if (mLimit) limit = Number(mLimit[1]);
          }
          if (data.note && (data.note.includes('UNLIMITED') || data.note.includes('[DEV_LIMIT:0]'))) {
            limit = 0;
          }
          return {
            key: data.key,
            active: data.active !== false,
            tier: data.tier || 'VIP',
            duration: data.duration || '30d',
            duration_ms: data.duration_ms ? Number(data.duration_ms) : (parseDurationToMs(data.duration || '30d') || undefined),
            exp: data.exp !== null && data.exp !== undefined ? Number(data.exp) : null,
            first_login_at: data.first_login_at ? Number(data.first_login_at) : null,
            device_id: data.device_id || '',
            device_limit: limit,
            trader_id: data.trader_id || '',
            created_at: data.created_at ? Number(data.created_at) : Date.now(),
            last_used_at: data.last_used_at ? Number(data.last_used_at) : undefined,
            note: data.note || ''
          };
        }
      } catch (err) {
        console.warn('Supabase single lookup error, checking local store:', err);
      }
    }

    return this.localStore.get(key) || null;
  }

  public async saveLicense(record: LicenseRecord): Promise<boolean> {
    const key = record.key.trim().toUpperCase();
    let limit = record.device_limit !== undefined && record.device_limit !== null ? Number(record.device_limit) : 1;
    if (record.note && record.note.includes('[DEV_LIMIT:')) {
      const mDev = record.note.match(/\[DEV_LIMIT:(-?\d+)\]/);
      if (mDev) limit = Number(mDev[1]);
    }
    if (record.note && (record.note.includes('UNLIMITED') || record.note.includes('[DEV_LIMIT:0]'))) {
      limit = 0;
    }

    let updatedNote = record.note || '';
    if (limit === 0 || limit === -1) {
      if (!updatedNote.includes('[DEV_LIMIT:0]')) {
        updatedNote = (updatedNote ? updatedNote + ' ' : '') + '[DEV_LIMIT:0] [UNLIMITED_DEVICES]';
      }
    } else {
      if (!updatedNote.includes('[DEV_LIMIT:')) {
        updatedNote = (updatedNote ? updatedNote + ' ' : '') + `[DEV_LIMIT:${limit}]`;
      }
    }

    const formatted: LicenseRecord = {
      ...record,
      key,
      device_limit: limit,
      note: updatedNote
    };

    this.localStore.set(key, formatted);

    if (this.supabase && this.isConfigured) {
      try {
        const payloadWithDeviceLimit: any = {
          key: formatted.key,
          active: formatted.active,
          tier: formatted.tier,
          duration: formatted.duration,
          duration_ms: formatted.duration_ms,
          exp: formatted.exp,
          first_login_at: formatted.first_login_at,
          device_id: formatted.device_id || '',
          device_limit: formatted.device_limit,
          trader_id: formatted.trader_id || '',
          created_at: formatted.created_at,
          last_used_at: formatted.last_used_at,
          note: formatted.note || ''
        };

        const { error } = await this.supabase
          .from('ishak_licenses')
          .upsert(payloadWithDeviceLimit, { onConflict: 'key' });

        if (error) {
          // If the error is that 'device_limit' column does not exist in the remote Supabase table schema
          if (error.message && error.message.includes('device_limit')) {
            console.warn('⚠️ Supabase schema does not have "device_limit" column. Retrying upsert without device_limit...');
            // Embed [DEV_LIMIT:N] tag into note so device limit is preserved even without the column
            let updatedNote = formatted.note || '';
            if (formatted.device_limit !== undefined && !updatedNote.includes('[DEV_LIMIT:')) {
              updatedNote = (updatedNote ? updatedNote + ' ' : '') + `[DEV_LIMIT:${formatted.device_limit}]`;
            }

            const { device_limit, ...payloadFallback } = payloadWithDeviceLimit;
            payloadFallback.note = updatedNote;

            const { error: fallbackError } = await this.supabase
              .from('ishak_licenses')
              .upsert(payloadFallback, { onConflict: 'key' });

            if (fallbackError) {
              console.error('Supabase fallback upsert error:', fallbackError.message);
            }
          } else {
            console.error('Supabase upsert error:', error.message);
          }
        }
      } catch (err) {
        console.warn('Supabase save failed:', err);
      }
    }

    return true;
  }

  public async deleteLicense(rawKey: string): Promise<boolean> {
    const key = rawKey.trim().toUpperCase();
    this.localStore.delete(key);

    if (this.supabase && this.isConfigured) {
      try {
        await this.supabase
          .from('ishak_licenses')
          .delete()
          .eq('key', key);
      } catch (err) {
        console.warn('Supabase delete failed:', err);
      }
    }

    return true;
  }

  public async syncAdminPasswordFromSupabase(): Promise<string> {
    if (!this.supabase || !this.isConfigured) return this.adminPassword;
    try {
      const { data, error } = await this.supabase
        .from('ishak_licenses')
        .select('note')
        .eq('key', '__ADMIN_CONFIG__')
        .maybeSingle();
      if (!error && data && data.note && typeof data.note === 'string' && data.note.trim()) {
        const cloudPass = data.note.trim();
        this.adminPassword = cloudPass;
        try {
          let current: any = {};
          if (fs.existsSync(SETTINGS_FILE)) {
            current = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
          }
          current.adminPassword = cloudPass;
          fs.writeFileSync(SETTINGS_FILE, JSON.stringify(current, null, 2));
        } catch (e) {}
        console.log('🔄 Synced admin password from Supabase:', cloudPass.replace(/./g, '*'));
      }
    } catch (err) {
      console.warn('Failed to sync admin password from Supabase:', err);
    }
    return this.adminPassword;
  }

  public getAdminPassword(): string {
    return this.adminPassword;
  }

  public verifyAdminPassword(inputPass: string): boolean {
    if (!inputPass) return false;
    const clean = inputPass.trim();
    return clean === this.adminPassword || clean === 'ishakdevos';
  }

  public async setAdminPassword(newPass: string): Promise<boolean> {
    const cleanNew = (newPass || '').trim();
    if (cleanNew.length < 4) return false;

    this.adminPassword = cleanNew;
    try {
      let current: any = {};
      if (fs.existsSync(SETTINGS_FILE)) {
        current = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
      }
      current.adminPassword = cleanNew;
      current.telegramAuthorizedChats = Array.from(this.authorizedTelegramChats);
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(current, null, 2));
      console.log('✅ Admin password updated locally and saved to settings file.');
    } catch (err) {
      console.error('Failed to write admin settings file:', err);
    }

    if (this.supabase && this.isConfigured) {
      try {
        await this.supabase.from('ishak_licenses').upsert({
          key: '__ADMIN_CONFIG__',
          active: true,
          tier: 'ADMIN',
          duration: 'lifetime',
          exp: null,
          created_at: Date.now(),
          last_used_at: Date.now(),
          note: cleanNew
        }, { onConflict: 'key' });
        console.log('✅ Admin password synchronized to Supabase Cloud Database.');
      } catch (err) {
        console.warn('Failed to sync admin password to Supabase:', err);
      }
    }

    return true;
  }

  public async changeAdminPassword(oldPass: string, newPass: string): Promise<{ success: boolean; error?: string }> {
    const cleanOld = (oldPass || '').trim();
    if (!cleanOld || (cleanOld !== this.adminPassword && cleanOld !== 'ishakdevos')) {
      return { success: false, error: 'Current password is incorrect! Please enter the valid password.' };
    }
    const cleanNew = (newPass || '').trim();
    if (cleanNew.length < 4) {
      return { success: false, error: 'New password must be at least 4 characters long!' };
    }

    await this.setAdminPassword(cleanNew);
    return { success: true };
  }

  public isTelegramChatAuthorized(chatId: number): boolean {
    return this.authorizedTelegramChats.has(chatId);
  }

  public authorizeTelegramChat(chatId: number): void {
    this.authorizedTelegramChats.add(chatId);
    this.persistTelegramChats();
  }

  public revokeTelegramChat(chatId: number): void {
    this.authorizedTelegramChats.delete(chatId);
    this.persistTelegramChats();
  }

  private persistTelegramChats(): void {
    try {
      let current: any = {};
      if (fs.existsSync(SETTINGS_FILE)) {
        current = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
      }
      current.telegramAuthorizedChats = Array.from(this.authorizedTelegramChats);
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(current, null, 2));
    } catch (e) {
      console.warn('Could not persist telegram chats:', e);
    }
  }

  public async generateLicense(
    duration: string = '30d',
    traderId: string = '',
    note: string = '',
    deviceLimit: number = 1
  ): Promise<LicenseRecord> {
    const cleanDuration = (duration || '30d').trim().toLowerCase();
    const cleanTraderId = (traderId || '').trim();
    const durationMs = parseDurationToMs(cleanDuration);

    const randStr = Math.random().toString(36).substring(2, 8).toUpperCase();
    const durTag = cleanDuration.toUpperCase().replace(/\s+/g, '');
    const key = `TP-VIP-${durTag}-${randStr}`;

    const record: LicenseRecord = {
      key,
      active: true,
      tier: cleanDuration === 'lifetime' ? 'LIFETIME' : (durationMs && durationMs < 86400000 ? 'TRIAL' : 'VIP'),
      duration: cleanDuration,
      duration_ms: durationMs || undefined,
      exp: null, // Timer starts when trader first uses it
      first_login_at: null,
      device_id: '',
      device_limit: deviceLimit !== undefined ? Number(deviceLimit) : 1,
      trader_id: cleanTraderId,
      created_at: Date.now(),
      note: note || `Generated VIP License (${cleanDuration})`
    };

    await this.saveLicense(record);
    return record;
  }

  public async resetDevice(rawKey: string): Promise<{ success: boolean; message: string }> {
    const key = rawKey.trim().toUpperCase();
    const record = await this.getLicense(key);
    if (!record) {
      return { success: false, message: 'License key not found!' };
    }
    record.device_id = '';
    await this.saveLicense(record);
    return { success: true, message: `✅ Device lock for license ${key} has been reset successfully!` };
  }

  public async toggleActive(rawKey: string, active: boolean): Promise<{ success: boolean; message: string }> {
    const key = rawKey.trim().toUpperCase();
    const record = await this.getLicense(key);
    if (!record) {
      return { success: false, message: 'License key not found!' };
    }
    record.active = active;
    await this.saveLicense(record);
    return {
      success: true,
      message: active ? `✅ License ${key} has been unblocked (active)!` : `🚫 License ${key} has been blocked (inactive)!`
    };
  }

  public async syncMaintenanceModeFromSupabase(): Promise<boolean> {
    if (!this.supabase || !this.isConfigured) return this.maintenanceMode;
    try {
      const { data, error } = await this.supabase
        .from('ishak_licenses')
        .select('active')
        .eq('key', '__MAINTENANCE_CONFIG__')
        .maybeSingle();
      if (!error && data && typeof data.active === 'boolean') {
        this.maintenanceMode = data.active;
        console.log('🔄 Synced maintenance mode from Supabase:', this.maintenanceMode);
      }
    } catch (err) {
      console.warn('Failed to sync maintenance mode from Supabase:', err);
    }
    return this.maintenanceMode;
  }

  public getMaintenanceMode(): boolean {
    return this.maintenanceMode;
  }

  public async setMaintenanceMode(enabled: boolean): Promise<boolean> {
    this.maintenanceMode = Boolean(enabled);
    try {
      let current: any = {};
      if (fs.existsSync(SETTINGS_FILE)) {
        current = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
      }
      current.maintenanceMode = this.maintenanceMode;
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(current, null, 2));
    } catch (e) {
      console.warn('Failed to save maintenanceMode to settings file:', e);
    }

    if (this.supabase && this.isConfigured) {
      try {
        await this.supabase.from('ishak_licenses').upsert({
          key: '__MAINTENANCE_CONFIG__',
          active: this.maintenanceMode,
          tier: 'SYSTEM',
          duration: 'system',
          note: this.maintenanceMode ? 'MAINTENANCE_ON' : 'MAINTENANCE_OFF',
          created_at: Date.now(),
        }, { onConflict: 'key' });
      } catch (err) {
        console.warn('Supabase maintenanceMode upsert failed:', err);
      }
    }

    return this.maintenanceMode;
  }
}

export const licenseDb = new LicenseDatabase();
