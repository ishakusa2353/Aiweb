import React, { useState, useEffect } from 'react';
import { KeyRound, Plus, Copy, Check, Ban, CheckCircle2, Clock, Trash2, ShieldCheck, RefreshCw, Search, Smartphone, RotateCcw, AlertTriangle, Database, Settings, Server, ExternalLink, Terminal, Send, MessageSquare, Share2, Wrench, ShieldAlert, Download, LayoutGrid, List } from 'lucide-react';
import { LicenseRecord } from '../types';
import { supabaseService } from '../lib/supabaseService';

interface KeyManagerViewProps {
  keys: LicenseRecord[];
  onRefresh: () => void;
  onGenerateKey: (data: {
    key?: string;
    tier: string;
    duration: string;
    customValue?: string;
    customUnit?: string;
    traderId?: string;
    note?: string;
    deviceLimit?: number;
  }) => Promise<boolean>;
  onToggleActive: (key: string, currentActive: boolean) => Promise<boolean>;
  onExtend: (key: string, value: number, unit?: 'minutes' | 'hours' | 'days') => Promise<boolean>;
  onDeleteKey: (key: string) => Promise<boolean>;
  isSupabaseActive: boolean;
}

export const KeyManagerView: React.FC<KeyManagerViewProps> = ({
  keys,
  onRefresh,
  onGenerateKey,
  onToggleActive,
  onExtend,
  onDeleteKey,
  isSupabaseActive,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'blocked' | 'expired'>('all');
  const [mobileViewMode, setMobileViewMode] = useState<'grid2' | 'grid3' | 'compact'>('grid2');

  // Maintenance mode state
  const [maintenanceMode, setMaintenanceModeState] = useState<boolean>(false);
  const [isTogglingMaintenance, setIsTogglingMaintenance] = useState<boolean>(false);

  // PWA 1-Click App Install & Download state (100% Live DB Sync)
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isAppInstalled, setIsAppInstalled] = useState<boolean>(false);
  const [showInstallGuide, setShowInstallGuide] = useState<boolean>(false);

  useEffect(() => {
    const handleBeforeInstall = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsAppInstalled(true);
    }
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  const handleInstallApp = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setIsAppInstalled(true);
          showActionToast('✅ App installed successfully on your device!');
        }
        setDeferredPrompt(null);
      } catch (e) {
        setShowInstallGuide(true);
      }
    } else {
      setShowInstallGuide(true);
    }
  };

  // Live countdown ticker (ticks every second for real-time live expiration countdown)
  const [, setLiveTick] = useState<number>(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setLiveTick((t) => (t + 1) % 10000);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch initial maintenance status
  useEffect(() => {
    supabaseService.getMaintenanceMode().then((status) => {
      setMaintenanceModeState(Boolean(status));
    });
  }, []);

  // Flash notification toast (replaces alert popups!)
  const [toastMessage, setToastMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  const showActionToast = (text: string, isError = false) => {
    setToastMessage({ text, isError });
    setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  };

  const handleToggleMaintenance = async () => {
    setIsTogglingMaintenance(true);
    const nextState = !maintenanceMode;
    try {
      const result = await supabaseService.setMaintenanceMode(nextState);
      setMaintenanceModeState(result.maintenanceMode);
      if (result.maintenanceMode) {
        showActionToast('⚠️ Maintenance Mode enabled! Users clicking the bot will see "Bot In Maintenance".');
      } else {
        showActionToast('✅ Maintenance Mode disabled! Bot is operating normally again.');
      }
    } catch (e: any) {
      showActionToast('Failed to toggle maintenance mode', true);
    } finally {
      setIsTogglingMaintenance(false);
    }
  };

  // Custom key generation modal state
  const [customKey, setCustomKey] = useState<string>('');
  const [selectedTier, setSelectedTier] = useState<string>('VIP');
  const [timePreset, setTimePreset] = useState<'5m' | '10m' | '1h' | '2h' | '1d' | '30d' | 'lifetime' | 'custom'>('1h');
  const [customValue, setCustomValue] = useState<string>('1');
  const [customUnit, setCustomUnit] = useState<'minutes' | 'hours' | 'days' | 'lifetime'>('hours');
  
  // Device limit state
  const [deviceLimitMode, setDeviceLimitMode] = useState<'1' | '2' | '3' | '4' | '5' | 'unlimited' | 'custom'>('1');
  const [customDeviceLimit, setCustomDeviceLimit] = useState<string>('4');

  // Custom Extend Duration Modal State (User requirement: Custom minutes/hours/days extension)
  const [extendModalKey, setExtendModalKey] = useState<LicenseRecord | null>(null);
  const [extendCustomVal, setExtendCustomVal] = useState<number>(1);
  const [extendCustomUnit, setExtendCustomUnit] = useState<'minutes' | 'hours' | 'days'>('hours');
  const [isExtendingNow, setIsExtendingNow] = useState<boolean>(false);

  const [traderId, setTraderId] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);

  // Customer delivery message modal state
  const [showDeliveryModal, setShowDeliveryModal] = useState<boolean>(false);
  const [deliveryLicense, setDeliveryLicense] = useState<{
    key: string;
    tier?: string;
    duration?: string;
    exp?: number;
    first_login_at?: number;
    device_id?: string;
    device_limit?: number;
    trader_id?: string;
    note?: string;
  } | null>(null);
  const [copiedDeliveryStatus, setCopiedDeliveryStatus] = useState<boolean>(false);

  const getDeliveryMessage = (lic: {
    key: string;
    tier?: string;
    duration?: string;
    exp?: number;
    first_login_at?: number;
    device_id?: string;
    device_limit?: number;
    trader_id?: string;
    note?: string;
  }) => {
    let durLabel = '30 Days';
    if (lic.duration === 'lifetime') durLabel = 'Lifetime';
    else if (lic.duration === '5m') durLabel = '5 Minutes';
    else if (lic.duration === '10m') durLabel = '10 Minutes';
    else if (lic.duration === '1h') durLabel = '1 Hour';
    else if (lic.duration === '2h') durLabel = '2 Hours';
    else if (lic.duration === '1d' || lic.duration === '24h') durLabel = '1 Day';
    else if (lic.duration === '30d') durLabel = '30 Days';
    else if (lic.duration) durLabel = lic.duration;

    let devLimit = lic.device_limit !== undefined && lic.device_limit !== null ? Number(lic.device_limit) : 1;
    if (lic.note && lic.note.includes('[DEV_LIMIT:')) {
      const mDev = lic.note.match(/\[DEV_LIMIT:(-?\d+)\]/);
      if (mDev) devLimit = Number(mDev[1]);
    }
    if (lic.note && (lic.note.includes('UNLIMITED') || lic.note.includes('[DEV_LIMIT:0]'))) {
      devLimit = 0;
    }
    const devLimitLabel = devLimit === 0 || devLimit === -1 || devLimit >= 9999
      ? 'Unlimited Devices'
      : `${devLimit} Device${devLimit > 1 ? 's' : ''}`;

    const expiryInfo = lic.first_login_at && lic.exp
      ? `Active (Expires: ${new Date(lic.exp).toLocaleString('en-US')})`
      : lic.duration === 'lifetime'
      ? 'Lifetime Access'
      : 'Countdown starts upon first login in the bot';

    return `⚡ TRADEPILOT - LICENSE DELIVERY ⚡
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Congratulations! Your TradePilot Trading Bot License is ready.

🔑 License Key: ${lic.key}
💎 Membership Tier: ${(lic.tier || 'VIP').toUpperCase()}
⏱️ Time Limit: ${durLabel}
⌛ Expiry Status: ${expiryInfo}
📱 Device Limit: ${devLimitLabel}
${lic.trader_id ? `👤 Trader ID: ${lic.trader_id}\n` : ''}${lic.note ? `📝 Note: ${lic.note}\n` : ''}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📌 How to Activate & Trade in Quotex:
1. Open Quotex in Kiwi Browser or Chrome.
2. Launch the TradePilot Trading Bot widget on your chart.
3. Click the Bot Logo / VIP Key button.
4. Enter your VIP License Key and click "Verify & Unlock".
5. Choose your desired Timeframe to start receiving 1-trade auto signals!
━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
  };

  // Supabase quick connect modal state
  const [showSupabaseModal, setShowSupabaseModal] = useState<boolean>(false);
  const [supabaseUrlInput, setSupabaseUrlInput] = useState<string>('');
  const [supabaseKeyInput, setSupabaseKeyInput] = useState<string>('');
  const [supabaseSqlSnippet, setSupabaseSqlSnippet] = useState<string>('');
  const [copiedSqlStatus, setCopiedSqlStatus] = useState<boolean>(false);
  const [isConnectingSupabase, setIsConnectingSupabase] = useState<boolean>(false);

  const openSupabaseModal = async () => {
    setShowSupabaseModal(true);
    setSupabaseUrlInput('https://qbazzarqiplrqqfytajz.supabase.co');
    setSupabaseSqlSnippet(`-- ⚡ TRADEPILOT - SUPABASE LICENSE DATABASE SCHEMA
CREATE TABLE IF NOT EXISTS public.ishak_licenses (
  key TEXT PRIMARY KEY,
  active BOOLEAN NOT NULL DEFAULT true,
  tier TEXT NOT NULL DEFAULT 'VIP',
  duration TEXT NOT NULL DEFAULT '30d',
  duration_ms BIGINT,
  exp BIGINT,
  first_login_at BIGINT,
  device_id TEXT DEFAULT '',
  device_limit INT DEFAULT 1,
  trader_id TEXT DEFAULT '',
  created_at BIGINT NOT NULL,
  last_used_at BIGINT,
  note TEXT
);

-- If you already have the table, add the device_limit column:
ALTER TABLE public.ishak_licenses ADD COLUMN IF NOT EXISTS device_limit INT DEFAULT 1;

-- Enable RLS and public policies
ALTER TABLE public.ishak_licenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public Read" ON public.ishak_licenses FOR SELECT USING (true);
CREATE POLICY "Public Insert" ON public.ishak_licenses FOR INSERT WITH CHECK (true);
CREATE POLICY "Public Update" ON public.ishak_licenses FOR UPDATE USING (true);
CREATE POLICY "Public Delete" ON public.ishak_licenses FOR DELETE USING (true);`);
  };

  const handleConnectSupabase = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsConnectingSupabase(true);
    try {
      const cleanUrl = supabaseUrlInput.trim().replace(/\/+$/, '').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
      const resp = await fetch('/api/supabase/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleanUrl, key: supabaseKeyInput.trim() }),
      });

      setIsConnectingSupabase(false);
      if (resp.ok) {
        const data = await resp.json();
        if (data.success) {
          showActionToast('✅ Supabase cloud database connected successfully!');
          setShowSupabaseModal(false);
          onRefresh();
        } else {
          showActionToast('❌ Connection error: ' + (data.error || 'Please check credentials'), true);
        }
      } else {
        showActionToast('❌ Failed to connect to server', true);
      }
    } catch {
      setIsConnectingSupabase(false);
      showActionToast('❌ Connection check failed', true);
    }
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(supabaseSqlSnippet);
    setCopiedSqlStatus(true);
    showActionToast('Supabase SQL code copied!');
    setTimeout(() => setCopiedSqlStatus(false), 2000);
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(text);
    showActionToast(`Copied: ${text}`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTraderId = traderId.trim();
    if (!cleanTraderId) {
      showActionToast('❌ Trader ID is required to generate a bound license key!', true);
      return;
    }
    setIsSubmitting(true);

    let finalDeviceLimit = 1;
    if (deviceLimitMode === '1') finalDeviceLimit = 1;
    else if (deviceLimitMode === '2') finalDeviceLimit = 2;
    else if (deviceLimitMode === '3') finalDeviceLimit = 3;
    else if (deviceLimitMode === '4') finalDeviceLimit = 4;
    else if (deviceLimitMode === '5') finalDeviceLimit = 5;
    else if (deviceLimitMode === 'unlimited') finalDeviceLimit = 0;
    else if (deviceLimitMode === 'custom') finalDeviceLimit = Math.max(1, parseInt(customDeviceLimit || '1', 10));

    let finalDuration = '30d';
    if (timePreset === '5m') finalDuration = '5m';
    else if (timePreset === '10m') finalDuration = '10m';
    else if (timePreset === '1h') finalDuration = '1h';
    else if (timePreset === '2h') finalDuration = '2h';
    else if (timePreset === '1d') finalDuration = '1d';
    else if (timePreset === '30d') finalDuration = '30d';
    else if (timePreset === 'lifetime') finalDuration = 'lifetime';
    else if (timePreset === 'custom') {
      finalDuration = customUnit === 'lifetime' ? 'lifetime' : `${customValue}${customUnit === 'minutes' ? 'm' : customUnit === 'hours' ? 'h' : 'd'}`;
    }

    let finalNote = note.trim();
    if (finalDeviceLimit === 0) {
      if (!finalNote.includes('[DEV_LIMIT:0]')) {
        finalNote = (finalNote ? finalNote + ' ' : '') + '[DEV_LIMIT:0] [UNLIMITED_DEVICES]';
      }
    } else {
      if (!finalNote.includes('[DEV_LIMIT:')) {
        finalNote = (finalNote ? finalNote + ' ' : '') + `[DEV_LIMIT:${finalDeviceLimit}]`;
      }
    }

    const rand1 = Math.random().toString(36).substring(2, 6).toUpperCase();
    const rand2 = Math.random().toString(36).substring(2, 6).toUpperCase();
    const rand3 = Math.random().toString(36).substring(2, 6).toUpperCase();
    const timeTk = Date.now().toString(36).substring(3, 7).toUpperCase();
    const generatedKey = customKey.trim().toUpperCase() || `TP-${selectedTier.toUpperCase()}-${rand1}-${rand2}-${rand3}-${timeTk}`;

    const payload: any = {
      key: generatedKey,
      tier: selectedTier,
      duration: finalDuration,
      deviceLimit: finalDeviceLimit,
      traderId: traderId.trim() || undefined,
      note: finalNote || undefined,
    };

    if (timePreset === 'custom' && customUnit !== 'lifetime') {
      payload.customValue = customValue;
      payload.customUnit = customUnit;
    }

    const success = await onGenerateKey(payload);
    setIsSubmitting(false);

    if (success) {
      const genTraderId = traderId.trim();
      const genNote = finalNote || undefined;

      setCustomKey('');
      setTraderId('');
      setNote('');
      setShowCreateModal(false);
      showActionToast('✅ New license created! Customer delivery message ready.');

      // Auto-open Customer Delivery Modal with the exact generated TP- key
      setDeliveryLicense({
        key: generatedKey,
        tier: selectedTier,
        duration: finalDuration,
        device_limit: finalDeviceLimit,
        trader_id: genTraderId,
        note: genNote,
      });
      setShowDeliveryModal(true);
    } else {
      showActionToast('❌ Failed to create license key!', true);
    }
  };

  const handleResetDevice = async (key: string) => {
    try {
      const success = await supabaseService.resetDevice(key);
      if (success) {
        onRefresh();
        showActionToast(`Device unlocked: ${key}`);
      } else {
        showActionToast('Failed to unlock device', true);
      }
    } catch (e) {
      showActionToast('Failed to unlock device', true);
    }
  };

  const getDirectDurationLabel = (durationStr?: string, durationMs?: number): string => {
    if (!durationStr && !durationMs) return '30 Days';
    const d = (durationStr || '').toLowerCase().trim();
    if (d === 'lifetime') return 'Lifetime';
    if (d === '5m' || d === '5min' || d === '5 minutes') return '5 Minutes';
    if (d === '10m' || d === '10min' || d === '10 minutes') return '10 Minutes';
    if (d === '15m' || d === '15min' || d === '15 minutes') return '15 Minutes';
    if (d === '30m' || d === '30min' || d === '30 minutes') return '30 Minutes';
    if (d === '1h' || d === '1hour' || d === '1 hour' || d === '60m') return '1 Hour';
    if (d === '2h' || d === '2hours' || d === '2 hours') return '2 Hours';
    if (d === '3h' || d === '3hours' || d === '3 hours') return '3 Hours';
    if (d === '6h' || d === '6hours' || d === '6 hours') return '6 Hours';
    if (d === '12h' || d === '12hours' || d === '12 hours') return '12 Hours';
    if (d === '1d' || d === '24h' || d === '1 day') return '1 Day (24h)';
    if (d === '2d' || d === '2 days') return '2 Days';
    if (d === '3d' || d === '3 days') return '3 Days';
    if (d === '7d' || d === '7 days') return '7 Days';
    if (d === '15d' || d === '15 days') return '15 Days';
    if (d === '30d' || d === '1m' || d === '30 days') return '30 Days';
    if (d === '60d' || d === '60 days') return '60 Days';
    if (d === '90d' || d === '90 days') return '90 Days';
    if (d === '180d' || d === '6m') return '6 Months';
    if (d === '365d' || d === '1y') return '1 Year';

    const parts = d.split(' ');
    if (parts.length === 2) {
      const val = parts[0];
      const unit = parts[1];
      if (unit.startsWith('min')) return `${val} Minutes`;
      if (unit.startsWith('hour') || unit.startsWith('h')) return `${val} Hours`;
      if (unit.startsWith('day') || unit.startsWith('d')) return `${val} Days`;
    }

    if (durationMs && durationMs > 0) {
      if (durationMs % 86400000 === 0) return `${durationMs / 86400000} Days`;
      if (durationMs % 3600000 === 0) return `${durationMs / 3600000} Hours`;
      if (durationMs % 60000 === 0) return `${durationMs / 60000} Minutes`;
    }

    return durationStr || '30 Days';
  };

  const formatRemaining = (
    exp: number | null | undefined,
    firstLoginAt?: number | null,
    durationStr?: string,
    durationMs?: number
  ): { text: string; isExpired: boolean; notStarted?: boolean } => {
    if (durationStr === 'lifetime' || (exp === null && firstLoginAt)) {
      return { text: 'Lifetime', isExpired: false };
    }
    if (!firstLoginAt && (exp === null || exp === undefined)) {
      return { text: getDirectDurationLabel(durationStr, durationMs), isExpired: false, notStarted: true };
    }
    if (!exp) {
      return { text: 'Lifetime', isExpired: false };
    }
    const diff = exp - Date.now();
    if (diff <= 0) {
      return { text: 'Expired', isExpired: true };
    }
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    const secs = Math.floor((diff % 60000) / 1000);

    if (days > 0) return { text: `${days}d ${hours}h left`, isExpired: false };
    if (hours > 0) return { text: `${hours}h ${mins}m left`, isExpired: false };
    if (mins > 0) return { text: `${mins}m ${secs}s left`, isExpired: false };
    return { text: `${secs}s left`, isExpired: false };
  };

  // Filter keys
  const filteredKeys = keys.filter((k) => {
    const term = searchTerm.toLowerCase();
    const matchSearch =
      k.key.toLowerCase().includes(term) ||
      (k.trader_id && k.trader_id.toLowerCase().includes(term)) ||
      (k.device_id && k.device_id.toLowerCase().includes(term)) ||
      (k.note && k.note.toLowerCase().includes(term));

    if (!matchSearch) return false;

    const { isExpired } = formatRemaining(k.exp, k.first_login_at, k.duration, k.duration_ms);
    if (filterStatus === 'active') return k.active && !isExpired;
    if (filterStatus === 'blocked') return !k.active;
    if (filterStatus === 'expired') return isExpired;
    return true;
  });

  const activeCount = keys.filter((k) => k.active && !formatRemaining(k.exp, k.first_login_at, k.duration, k.duration_ms).isExpired).length;
  const lockedDeviceCount = keys.filter((k) => k.device_id && k.device_id.trim() !== '').length;

  return (
    <div className="space-y-3.5 sm:space-y-6">
      {/* Dynamic Action Notification Toast (No browser alert popups!) */}
      {toastMessage && (
        <div className="fixed top-4 sm:top-20 left-4 right-4 sm:left-auto sm:right-6 z-[999999] animate-bounce max-w-sm sm:max-w-md mx-auto sm:mx-0">
          <div
            className={`px-4 py-2.5 rounded-2xl shadow-2xl border text-xs font-black flex items-center gap-2 backdrop-blur-md ${
              toastMessage.isError
                ? 'bg-red-950/95 border-red-500 text-red-200'
                : 'bg-emerald-950/95 border-emerald-400 text-emerald-300'
            }`}
          >
            {toastMessage.isError ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span className="truncate">{toastMessage.text}</span>
          </div>
        </div>
      )}

      {/* Top 3D Stat Cards - Mobile Compact Grid (Cosmic Glassmorphism + Soft 3D + Bevel/Depth) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        <div className="bg-gradient-to-b from-[#182458]/75 via-[#0e173e]/85 to-[#080d26]/95 backdrop-blur-2xl border-t border-t-white/30 border-b-2 border-b-black/90 border-x border-cyan-400/35 rounded-2xl p-3 sm:p-4 shadow-[0_12px_32px_rgba(2,6,23,0.7),inset_0_1px_1.5px_rgba(255,255,255,0.25),inset_0_-2px_4px_rgba(0,0,0,0.5)]">
          <div className="flex items-center justify-between text-cyan-200/80 text-[11px] sm:text-xs mb-0.5 sm:mb-1 font-semibold">
            <span className="truncate">Total Keys</span>
            <div className="p-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 shadow-inner">
              <KeyRound className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-300 shrink-0" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-white font-mono tracking-tight">{keys.length}</div>
          <div className="text-[10px] sm:text-[11px] text-cyan-400/90 mt-1 flex items-center gap-1 truncate font-medium">
            <RefreshCw className="w-3 h-3 cursor-pointer hover:rotate-180 transition shrink-0 text-cyan-300" onClick={onRefresh} />
            <span className="truncate">Supabase Database</span>
          </div>
        </div>

        <div className="bg-gradient-to-b from-[#182458]/75 via-[#0e173e]/85 to-[#080d26]/95 backdrop-blur-2xl border-t border-t-white/30 border-b-2 border-b-black/90 border-x border-emerald-400/35 rounded-2xl p-3 sm:p-4 shadow-[0_12px_32px_rgba(2,6,23,0.7),inset_0_1px_1.5px_rgba(255,255,255,0.25),inset_0_-2px_4px_rgba(0,0,0,0.5)]">
          <div className="flex items-center justify-between text-emerald-200/80 text-[11px] sm:text-xs mb-0.5 sm:mb-1 font-semibold">
            <span className="truncate">Active Keys</span>
            <div className="p-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 shadow-inner">
              <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300 shrink-0" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-400 font-mono tracking-tight">{activeCount}</div>
          <div className="text-[10px] sm:text-[11px] text-emerald-300/80 mt-1 truncate font-medium">Valid & Live</div>
        </div>

        <div className="bg-gradient-to-b from-[#182458]/75 via-[#0e173e]/85 to-[#080d26]/95 backdrop-blur-2xl border-t border-t-white/30 border-b-2 border-b-black/90 border-x border-amber-400/35 rounded-2xl p-3 sm:p-4 shadow-[0_12px_32px_rgba(2,6,23,0.7),inset_0_1px_1.5px_rgba(255,255,255,0.25),inset_0_-2px_4px_rgba(0,0,0,0.5)]">
          <div className="flex items-center justify-between text-amber-200/80 text-[11px] sm:text-xs mb-0.5 sm:mb-1 font-semibold">
            <span className="truncate">Locked Devices</span>
            <div className="p-1 rounded-lg bg-amber-500/20 border border-amber-400/40 shadow-inner">
              <Smartphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300 shrink-0" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-400 font-mono tracking-tight">{lockedDeviceCount}</div>
          <div className="text-[10px] sm:text-[11px] text-amber-300/80 mt-1 truncate font-medium">Device Bound</div>
        </div>

        <div 
          onClick={openSupabaseModal}
          className="bg-gradient-to-b from-[#182458]/75 via-[#0e173e]/85 to-[#080d26]/95 backdrop-blur-2xl border-t border-t-white/30 border-b-2 border-b-black/90 border-x border-cyan-400/35 hover:border-cyan-300/80 rounded-2xl p-3 sm:p-4 shadow-[0_12px_32px_rgba(2,6,23,0.7),inset_0_1px_1.5px_rgba(255,255,255,0.25),inset_0_-2px_4px_rgba(0,0,0,0.5)] cursor-pointer transition group"
          title="Click to view Supabase database settings"
        >
          <div className="flex items-center justify-between text-cyan-200/80 text-[11px] sm:text-xs mb-0.5 sm:mb-1 font-semibold">
            <span className="truncate">Storage</span>
            <div className="flex items-center gap-1">
              <Database className="w-3.5 h-3.5 text-cyan-400 group-hover:scale-110 transition shrink-0" />
              <span className="text-[9px] sm:text-[10px] text-cyan-300 font-bold group-hover:underline">Settings</span>
            </div>
          </div>
          <div className="text-sm sm:text-base font-bold text-white truncate flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full shrink-0 ${isSupabaseActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            <span className="truncate">{isSupabaseActive ? 'Supabase' : 'Server Memory'}</span>
          </div>
          <div className="text-[10px] sm:text-[11px] text-cyan-300 mt-1 flex items-center justify-between font-medium">
            <span className="truncate">{isSupabaseActive ? 'Live Connected' : 'Connect Now'}</span>
            <ExternalLink className="w-3 h-3 text-cyan-400/70 group-hover:text-cyan-300 shrink-0" />
          </div>
        </div>
      </div>

      {/* 📱 ADMIN MOBILE APP INSTALL DOCK (Cosmic Glassmorphism + Soft 3D Bevel) */}
      <div className="bg-gradient-to-r from-[#182356]/90 via-[#0e163d]/95 to-[#162152]/90 backdrop-blur-2xl border-t border-t-white/30 border-b-2 border-b-black/90 border-x border-cyan-400/40 rounded-2xl p-3.5 sm:p-4 shadow-[0_12px_32px_rgba(2,6,23,0.7),inset_0_1px_1.5px_rgba(255,255,255,0.25)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-b from-cyan-400/20 to-blue-900/60 border-t border-t-cyan-300/60 border-b border-b-black/80 border-x border-cyan-500/30 flex items-center justify-center text-xl sm:text-2xl shadow-[0_4px_12px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.3)] shrink-0">
            🛡️
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-black text-white flex items-center gap-1.5 font-['Orbitron',sans-serif]">
                <span>Admin Control App (WebAPK)</span>
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-bold flex items-center gap-1 shadow-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Live Database</span>
              </span>
            </div>
            <p className="text-[11px] text-cyan-100/70 mt-0.5">
              Mobile admin app for creating, blocking, and extending license keys.
            </p>
          </div>
        </div>

        <div className="w-full sm:w-auto pt-1 sm:pt-0 shrink-0">
          <button
            onClick={handleInstallApp}
            className="w-full sm:w-auto py-2.5 px-5 rounded-xl bg-gradient-to-b from-cyan-400 via-teal-400 to-indigo-600 text-[#050b1e] font-black text-xs border-t border-t-white/60 border-b-2 border-b-black/80 shadow-[0_6px_20px_rgba(0,229,255,0.4),inset_0_1px_1px_rgba(255,255,255,0.5)] hover:brightness-110 active:translate-y-0.5 flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Download className="w-4 h-4 stroke-[2.5]" />
            <span>{isAppInstalled ? '✅ Admin App Installed' : '1-Click Install Admin App'}</span>
          </button>
        </div>
      </div>

      {/* 🛠️ MAINTENANCE MODE CONTROL CARD (Cosmic Glassmorphism + Soft 3D Bevel) */}
      <div className={`border-t rounded-2xl p-3.5 sm:p-5 transition-all duration-300 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 backdrop-blur-2xl border-b-2 border-b-black/90 ${
        maintenanceMode 
          ? 'bg-gradient-to-r from-red-950/90 via-rose-950/85 to-red-900/80 border-t-red-400/60 border-x-red-500/50 shadow-[0_12px_35px_rgba(239,68,68,0.35),inset_0_1px_1px_rgba(255,255,255,0.2)]' 
          : 'bg-gradient-to-r from-[#182356]/90 via-[#0e163d]/95 to-[#162152]/90 border-t-white/30 border-x-cyan-400/35 shadow-[0_12px_32px_rgba(2,6,23,0.7),inset_0_1px_1.5px_rgba(255,255,255,0.25)]'
      }`}>
        <div className="flex items-start sm:items-center gap-3 w-full sm:w-auto">
          <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center text-xl sm:text-2xl shrink-0 border-t border-b-2 border-b-black/80 transition shadow-[0_4px_12px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.3)] ${
            maintenanceMode 
              ? 'bg-red-500/25 border-t-red-300 border-x-red-500/50 text-red-400 animate-pulse' 
              : 'bg-emerald-500/15 border-t-emerald-300/60 border-x-emerald-500/40 text-emerald-400'
          }`}>
            {maintenanceMode ? '⚠️' : '🛡️'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h3 className="text-xs sm:text-sm font-black text-white font-['Orbitron',sans-serif]">
                Bot Maintenance Mode
              </h3>
              <span className={`px-2 py-0.2 rounded-full text-[9px] font-black border uppercase tracking-wider flex items-center gap-1 shadow-sm ${
                maintenanceMode
                  ? 'bg-red-500/20 text-red-300 border-red-500/60 animate-pulse'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${maintenanceMode ? 'bg-red-500 animate-ping' : 'bg-emerald-400'}`} />
                <span>{maintenanceMode ? 'ON (Maintenance)' : 'OFF (Active)'}</span>
              </span>
            </div>
            <p className="text-[11px] text-cyan-100/70 mt-0.5 leading-snug">
              {maintenanceMode
                ? '🔴 Maintenance mode is active! Clicking the bot shows "Bot In Maintenance" to users.'
                : '🟢 Normal status: Enabling this pauses bot launches and displays a maintenance notice.'}
            </p>
          </div>
        </div>

        <div className="w-full sm:w-auto shrink-0">
          <button
            type="button"
            disabled={isTogglingMaintenance}
            onClick={handleToggleMaintenance}
            className={`w-full sm:w-auto px-4 py-2.5 rounded-xl font-black text-xs flex items-center justify-center gap-2 transition active:translate-y-0.5 border-t border-t-white/40 border-b-2 border-b-black/90 cursor-pointer ${
              maintenanceMode
                ? 'bg-gradient-to-b from-emerald-400 via-emerald-500 to-emerald-700 text-slate-950 shadow-[0_6px_20px_rgba(16,185,129,0.4),inset_0_1px_1px_rgba(255,255,255,0.4)]'
                : 'bg-gradient-to-b from-rose-500 via-red-600 to-rose-800 text-white shadow-[0_6px_20px_rgba(239,68,68,0.4),inset_0_1px_1px_rgba(255,255,255,0.4)]'
            }`}
          >
            {isTogglingMaintenance ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <span>{maintenanceMode ? '🟢 Disable Maintenance' : '🔴 Enable Maintenance'}</span>
            )}
          </button>
        </div>
      </div>

      {/* Mobile-First Action & Quick Create Bar (Cosmic Glassmorphism + Soft 3D Bevel) */}
      <div className="bg-gradient-to-b from-[#182356]/85 via-[#0e173e]/90 to-[#080d26]/95 backdrop-blur-2xl border-t border-t-white/30 border-b-2 border-b-black/90 border-x border-cyan-400/35 rounded-2xl p-3 sm:p-4 shadow-[0_12px_32px_rgba(2,6,23,0.7),inset_0_1px_1.5px_rgba(255,255,255,0.25)] space-y-3">
        {/* Prominent Primary Create Key Button (3D Raised Bevel Button) */}
        <button
          id="btn-create-key-primary"
          onClick={() => setShowCreateModal(true)}
          className="w-full py-3 sm:py-2.5 px-4 rounded-xl bg-gradient-to-b from-cyan-400 via-teal-400 to-indigo-600 text-[#050b1e] font-black text-xs sm:text-xs border-t border-t-white/60 border-b-2 border-b-black/80 shadow-[0_6px_20px_rgba(0,229,255,0.45),inset_0_1px_1.5px_rgba(255,255,255,0.55),inset_0_-2px_0_rgba(0,0,0,0.35)] hover:brightness-110 active:translate-y-0.5 flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>Create New VIP Key</span>
        </button>

        {/* Search and Mobile Segmented Filter Tabs */}
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-cyan-400/80 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by key, device, or Trader UID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-8 py-2.5 rounded-xl bg-[#070b22]/95 border-t border-t-black/80 border-b border-b-cyan-400/30 border-x border-cyan-500/25 text-xs text-cyan-100 placeholder-cyan-400/40 outline-none focus:border-cyan-300 transition shadow-[inset_0_2px_6px_rgba(0,0,0,0.8),0_1px_0_rgba(255,255,255,0.08)]"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white p-1 text-xs"
              >
                ✕
              </button>
            )}
          </div>

          {/* Quick Segmented Filter Tabs & Compact Layout Switcher */}
          <div className="flex items-center justify-between gap-1 overflow-x-auto scrollbar-none py-0.5">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setFilterStatus('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition whitespace-nowrap border-t border-b-2 active:translate-y-0.5 ${
                  filterStatus === 'all'
                    ? 'bg-gradient-to-b from-cyan-400 via-teal-400 to-indigo-600 text-[#050b1e] border-t-white/60 border-b-black/80 shadow-[0_4px_12px_rgba(0,229,255,0.4),inset_0_1px_1px_rgba(255,255,255,0.5)]'
                    : 'bg-gradient-to-b from-[#182352]/80 to-[#0b112c]/90 text-cyan-100/70 hover:text-white border-t-white/15 border-b-black/80 shadow-[0_2px_6px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.15)]'
                }`}
              >
                All ({keys.length})
              </button>
              <button
                onClick={() => setFilterStatus('active')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition whitespace-nowrap border-t border-b-2 active:translate-y-0.5 ${
                  filterStatus === 'active'
                    ? 'bg-gradient-to-b from-emerald-400 via-teal-400 to-emerald-700 text-[#050b1e] border-t-white/60 border-b-black/80 shadow-[0_4px_12px_rgba(16,185,129,0.4),inset_0_1px_1px_rgba(255,255,255,0.5)]'
                    : 'bg-gradient-to-b from-[#182352]/80 to-[#0b112c]/90 text-cyan-100/70 hover:text-white border-t-white/15 border-b-black/80 shadow-[0_2px_6px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.15)]'
                }`}
              >
                Active ({activeCount})
              </button>
              <button
                onClick={() => setFilterStatus('blocked')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition whitespace-nowrap border-t border-b-2 active:translate-y-0.5 ${
                  filterStatus === 'blocked'
                    ? 'bg-gradient-to-b from-rose-400 via-red-500 to-rose-700 text-white border-t-white/60 border-b-black/80 shadow-[0_4px_12px_rgba(239,68,68,0.4),inset_0_1px_1px_rgba(255,255,255,0.5)]'
                    : 'bg-gradient-to-b from-[#182352]/80 to-[#0b112c]/90 text-cyan-100/70 hover:text-white border-t-white/15 border-b-black/80 shadow-[0_2px_6px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.15)]'
                }`}
              >
                Blocked
              </button>
              <button
                onClick={() => setFilterStatus('expired')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition whitespace-nowrap border-t border-b-2 active:translate-y-0.5 ${
                  filterStatus === 'expired'
                    ? 'bg-gradient-to-b from-amber-400 via-amber-500 to-amber-700 text-[#050b1e] border-t-white/60 border-b-black/80 shadow-[0_4px_12px_rgba(245,158,11,0.4),inset_0_1px_1px_rgba(255,255,255,0.5)]'
                    : 'bg-gradient-to-b from-[#182352]/80 to-[#0b112c]/90 text-cyan-100/70 hover:text-white border-t-white/15 border-b-black/80 shadow-[0_2px_6px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.15)]'
                }`}
              >
                Expired
              </button>
            </div>

            {/* Mobile View Toggle: 2-Col (Default) vs 3-Col vs 1-Col */}
            <div className="flex items-center gap-1.5 shrink-0 border-l border-cyan-500/30 pl-2 ml-1">
              <button
                onClick={() => setMobileViewMode('grid2')}
                title="2-Column Grid (Default Mobile Grid)"
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black transition flex items-center gap-1 border-t border-b-2 active:translate-y-0.5 ${
                  mobileViewMode === 'grid2'
                    ? 'bg-gradient-to-b from-cyan-400 to-blue-600 text-[#050b1e] border-t-white/60 border-b-black/80 shadow-md'
                    : 'bg-[#0f173d]/80 text-cyan-200/70 hover:text-white border-t-white/15 border-b-black/80'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>2 Col</span>
              </button>
              <button
                onClick={() => setMobileViewMode('grid3')}
                title="3-Column Mini Grid"
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black transition flex items-center gap-1 border-t border-b-2 active:translate-y-0.5 ${
                  mobileViewMode === 'grid3'
                    ? 'bg-gradient-to-b from-cyan-400 to-blue-600 text-[#050b1e] border-t-white/60 border-b-black/80 shadow-md'
                    : 'bg-[#0f173d]/80 text-cyan-200/70 hover:text-white border-t-white/15 border-b-black/80'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>3 Col</span>
              </button>
              <button
                onClick={() => setMobileViewMode('compact')}
                title="1-Column Full Width List"
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black transition flex items-center gap-1 border-t border-b-2 active:translate-y-0.5 ${
                  mobileViewMode === 'compact'
                    ? 'bg-gradient-to-b from-cyan-400 to-blue-600 text-[#050b1e] border-t-white/60 border-b-black/80 shadow-md'
                    : 'bg-[#0f173d]/80 text-cyan-200/70 hover:text-white border-t-white/15 border-b-black/80'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>1 Col</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* License Keys Grid - Side by Side (Cosmic Glassmorphism + Soft 3D Bevel Cards) */}
      <div
        className={`grid ${
          mobileViewMode === 'grid3'
            ? 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-1.5 sm:gap-2.5'
            : mobileViewMode === 'compact'
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3.5'
            : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3'
        }`}
      >
        {filteredKeys.length === 0 ? (
          <div className="col-span-full py-12 text-center text-cyan-200/60 text-xs bg-gradient-to-b from-[#182356]/60 via-[#0e163d]/70 to-[#080d26]/80 backdrop-blur-xl rounded-2xl border-t border-t-white/20 border-b border-b-black/80 border-x border-cyan-400/25 shadow-lg">
            No license keys found
          </div>
        ) : (
          filteredKeys.map((k) => {
            const remaining = formatRemaining(k.exp, k.first_login_at, k.duration, k.duration_ms);
            const registeredDevices = (k.device_id || '')
              .split(',')
              .map((d) => d.trim())
              .filter(Boolean);
            let devLimit = k.device_limit !== undefined && k.device_limit !== null ? Number(k.device_limit) : 1;
            if (k.note && k.note.includes('[DEV_LIMIT:')) {
              const mDev = k.note.match(/\[DEV_LIMIT:(-?\d+)\]/);
              if (mDev) devLimit = Number(mDev[1]);
            }
            if (k.note && (k.note.includes('UNLIMITED') || k.note.includes('[DEV_LIMIT:0]'))) {
              devLimit = 0;
            }
            const isUnlimitedDev = devLimit === 0 || devLimit === -1 || devLimit >= 9999;
            const isBound = registeredDevices.length > 0;

            return (
              <div
                key={k.key}
                className={`rounded-2xl p-2.5 sm:p-3 border-t border-b-2 border-b-black/90 border-x transition-all duration-200 flex flex-col justify-between shadow-[0_8px_24px_rgba(2,6,23,0.65),inset_0_1px_1px_rgba(255,255,255,0.2)] relative overflow-hidden backdrop-blur-2xl ${
                  !k.active
                    ? 'bg-gradient-to-b from-red-950/80 via-[#180a14]/90 to-[#10050c]/95 border-t-red-400/50 border-x-red-500/40'
                    : remaining.isExpired
                    ? 'bg-gradient-to-b from-amber-950/80 via-[#1c120a]/90 to-[#110904]/95 border-t-amber-400/50 border-x-amber-500/40'
                    : 'bg-gradient-to-b from-[#182356]/85 via-[#0e173e]/90 to-[#080d26]/95 border-t-white/30 border-x-cyan-400/35 hover:border-cyan-300/80 hover:shadow-[0_12px_32px_rgba(6,182,212,0.3)]'
                }`}
              >
                <div>
                  {/* Card Header: Tier Badge, Duration & Status Indicator */}
                  <div className="flex items-center justify-between gap-1 mb-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-wider shrink-0 border-t border-b border-b-black/80 shadow-sm ${
                          k.tier === 'LIFETIME'
                            ? 'bg-gradient-to-b from-purple-500/30 to-purple-900/60 text-purple-300 border-t-purple-400/50 border-x-purple-500/40'
                            : k.tier === 'TRIAL'
                            ? 'bg-gradient-to-b from-amber-500/30 to-amber-900/60 text-amber-300 border-t-amber-400/50 border-x-amber-500/40'
                            : 'bg-gradient-to-b from-cyan-500/30 to-blue-900/60 text-cyan-300 border-t-cyan-400/50 border-x-cyan-500/40'
                        }`}
                      >
                        {k.tier}
                      </span>
                      <span className="text-[9px] sm:text-[10px] text-cyan-200 font-bold truncate">
                        {getDirectDurationLabel(k.duration, k.duration_ms)}
                      </span>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[8.5px] sm:text-[9.5px] font-black flex items-center gap-1 shrink-0 border-t border-b border-b-black/80 shadow-sm ${
                        !k.active
                          ? 'bg-red-500/25 text-red-300 border-t-red-400/50 border-x-red-500/40'
                          : remaining.isExpired
                          ? 'bg-amber-500/25 text-amber-300 border-t-amber-400/50 border-x-amber-500/40'
                          : 'bg-emerald-500/25 text-emerald-300 border-t-emerald-400/50 border-x-emerald-500/40'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${!k.active ? 'bg-red-400' : remaining.isExpired ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse'}`} />
                      <span>{!k.active ? 'Blocked' : remaining.isExpired ? 'Expired' : 'Active'}</span>
                    </span>
                  </div>

                  {/* 🔑 PROMINENT LICENSE KEY BOX - Unique Monospace Tech Card, 1-Tap Copy */}
                  <div
                    onClick={() => handleCopy(k.key)}
                    className="bg-gradient-to-b from-[#0a102c]/95 via-[#070b20]/98 to-[#040714] hover:from-[#0d163d] hover:to-[#070c24] p-2 rounded-xl border-t border-t-cyan-300/40 border-b-2 border-b-black/90 border-x border-cyan-500/30 hover:border-cyan-300 flex flex-col gap-1.5 mb-2 cursor-pointer transition active:scale-[0.98] group shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_4px_12px_rgba(0,0,0,0.5)]"
                    title="Tap to copy key"
                  >
                    <div className="flex items-center justify-between gap-1 text-[8.5px] sm:text-[9.5px] text-cyan-300/70 font-semibold font-mono">
                      <span className="flex items-center gap-1 text-cyan-300">
                        <KeyRound className="w-3 h-3 text-cyan-400" />
                        <span>[AUTH KEY]</span>
                      </span>
                      <span className={`px-2 py-0.5 rounded-lg text-[8.5px] font-black flex items-center gap-1 transition border-t border-b border-b-black/80 shadow-sm ${
                        copiedKey === k.key
                          ? 'bg-emerald-500 text-[#070D1E] border-t-white/40'
                          : 'text-cyan-200 bg-cyan-500/20 border-t-cyan-400/40 border-x-cyan-500/30'
                      }`}>
                        {copiedKey === k.key ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : <Copy className="w-2.5 h-2.5" />}
                        <span>{copiedKey === k.key ? 'Copied' : 'Copy'}</span>
                      </span>
                    </div>
                    <div className="text-emerald-400 group-hover:text-cyan-200 font-mono font-black text-[11px] sm:text-[12px] tracking-wider break-all select-all leading-snug">
                      {k.key}
                    </div>
                  </div>

                  {/* Compact Info Strip: Remaining Countdown & Device Counter */}
                  <div className="flex items-center justify-between text-[9px] sm:text-[10px] text-gray-200 px-1.5 mb-2 bg-[#090e28]/80 py-1 rounded-xl border-t border-t-white/10 border-b border-b-black/80 border-x border-cyan-500/20 shadow-inner">
                    <div className="flex items-center gap-1 min-w-0 truncate mr-1">
                      <Clock className="w-3 h-3 text-cyan-400 shrink-0" />
                      <span className="text-cyan-300/70 text-[8.5px] sm:text-[9.5px]">Left:</span>
                      <b className={`font-mono text-[9px] sm:text-[10px] font-bold truncate ${remaining.isExpired ? 'text-red-400' : remaining.notStarted ? 'text-cyan-300' : 'text-emerald-400'}`}>
                        {remaining.text}
                      </b>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Smartphone className="w-3 h-3 text-amber-400 shrink-0" />
                      <span className={isBound ? 'text-amber-300 font-mono font-bold text-[8.5px] sm:text-[9.5px]' : 'text-cyan-200/60 font-mono text-[8.5px] sm:text-[9.5px]'}>
                        {isUnlimitedDev ? `${registeredDevices.length}/∞` : `${registeredDevices.length}/${devLimit}`}
                      </span>
                      {isBound && (
                        <button
                          onClick={() => handleResetDevice(k.key)}
                          title="Unlock device binding"
                          className="p-1 text-cyan-400 hover:text-white bg-slate-800/80 rounded-lg transition border border-cyan-500/30"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {(k.trader_id || k.note) && (
                    <div className="text-[8.5px] sm:text-[9.5px] text-cyan-200/70 px-1 pb-1 flex items-center gap-2 truncate font-mono">
                      {k.trader_id && <span className="text-amber-300 font-mono font-semibold truncate">UID: {k.trader_id}</span>}
                      {k.note && <span className="text-cyan-300/70 truncate italic font-sans">Note: {k.note}</span>}
                    </div>
                  )}
                </div>

                {/* 2x2 Action Buttons Grid - Soft 3D Beveled Buttons */}
                <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-cyan-500/25">
                  {/* Row 1, Col 1: Block/Unblock */}
                  <button
                    onClick={async () => {
                      await onToggleActive(k.key, k.active);
                      showActionToast(k.active ? 'Key blocked' : 'Key unblocked');
                    }}
                    className={`h-7 sm:h-8 rounded-xl font-black text-[9.5px] sm:text-[10.5px] flex items-center justify-center gap-1 transition active:translate-y-0.5 cursor-pointer border-t border-b-2 border-b-black/90 shadow-md ${
                      k.active
                        ? 'bg-gradient-to-b from-rose-500/40 via-red-950/80 to-rose-950 text-red-300 hover:brightness-110 border-t-red-400/50 border-x-red-500/40'
                        : 'bg-gradient-to-b from-emerald-500/40 via-emerald-950/80 to-emerald-950 text-emerald-300 hover:brightness-110 border-t-emerald-400/50 border-x-emerald-500/40'
                    }`}
                  >
                    <Ban className="w-3 h-3" />
                    <span>{k.active ? 'Block' : 'Unblock'}</span>
                  </button>

                  {/* Row 1, Col 2: Custom Extend Duration */}
                  <button
                    onClick={() => {
                      setExtendModalKey(k);
                      setExtendCustomVal(1);
                      setExtendCustomUnit('hours');
                    }}
                    className="h-7 sm:h-8 rounded-xl bg-gradient-to-b from-cyan-500/30 via-cyan-950/80 to-blue-950 text-cyan-200 hover:brightness-110 font-black text-[9.5px] sm:text-[10.5px] border-t border-t-cyan-300/50 border-b-2 border-b-black/90 border-x border-cyan-400/40 flex items-center justify-center gap-1 transition active:translate-y-0.5 cursor-pointer shadow-md"
                    title="Extend duration (Minutes/Hours/Days)"
                  >
                    <Clock className="w-3 h-3 text-cyan-400" />
                    <span>+Extend</span>
                  </button>

                  {/* Row 2, Col 1: Delivery Message */}
                  <button
                    onClick={() => {
                      setDeliveryLicense(k);
                      setShowDeliveryModal(true);
                    }}
                    className="h-6 sm:h-7 rounded-xl bg-gradient-to-b from-[#1b2554]/80 to-[#0e163b]/90 hover:brightness-110 text-cyan-300 font-black text-[8.5px] sm:text-[9.5px] border-t border-t-white/20 border-b-2 border-b-black/90 border-x border-cyan-500/30 flex items-center justify-center gap-1 transition active:translate-y-0.5 cursor-pointer shadow-md"
                    title="Customer Delivery Message"
                  >
                    <Send className="w-3 h-3 text-cyan-400" />
                    <span>Message</span>
                  </button>

                  {/* Row 2, Col 2: Delete */}
                  <button
                    onClick={async () => {
                      await onDeleteKey(k.key);
                      showActionToast('License key deleted');
                    }}
                    className="h-6 sm:h-7 rounded-xl bg-gradient-to-b from-rose-950/40 via-red-950/70 to-black hover:brightness-110 text-red-400 font-black text-[8.5px] sm:text-[9.5px] border-t border-t-red-400/30 border-b-2 border-b-black/90 border-x border-red-500/30 flex items-center justify-center gap-1 transition active:translate-y-0.5 cursor-pointer shadow-md"
                    title="Delete license key"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      {/* ⏱️ CUSTOM DURATION EXTENDER MODAL (Cosmic Glassmorphism + Soft 3D + Bevel/Depth) */}
      {extendModalKey && (
        <div className="fixed inset-0 bg-[#060a1e]/75 backdrop-blur-2xl z-[999997] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-gradient-to-b from-[#182356]/95 via-[#0d163c]/98 to-[#070c26] border-t-2 border-t-cyan-300/80 border-b-2 border-b-black/90 border-x border-cyan-500/40 rounded-3xl p-5 sm:p-6 shadow-[0_25px_60px_rgba(2,6,23,0.9),inset_0_1px_1.5px_rgba(255,255,255,0.3)] relative space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/30">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 shadow-inner">
                  <Clock className="w-5 h-5 text-cyan-300" />
                </div>
                <h3 className="text-sm font-black text-white font-['Orbitron',sans-serif]">Extend Custom Duration</h3>
              </div>
              <button
                onClick={() => setExtendModalKey(null)}
                className="w-7 h-7 rounded-full bg-slate-800/80 hover:bg-slate-700 text-gray-300 hover:text-white flex items-center justify-center text-xs font-bold transition border border-white/10"
              >
                ✕
              </button>
            </div>

            {/* Target License Key Display */}
            <div className="bg-[#070b22]/95 p-3 rounded-2xl border-t border-t-black/80 border-b border-b-cyan-400/30 border-x border-cyan-500/25 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85)]">
              <span className="text-[10px] text-cyan-300/70 block mb-0.5 font-mono">[TARGET KEY]:</span>
              <span className="font-mono font-black text-xs text-emerald-400 break-all select-all tracking-wider">
                {extendModalKey.key}
              </span>
            </div>

            {/* Quick 1-Tap Presets */}
            <div>
              <label className="text-cyan-200/90 text-xs block mb-1.5 font-bold">⚡ Quick Presets:</label>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: '15m', val: 15, unit: 'minutes' as const },
                  { label: '30m', val: 30, unit: 'minutes' as const },
                  { label: '1h', val: 1, unit: 'hours' as const },
                  { label: '2h', val: 2, unit: 'hours' as const },
                  { label: '6h', val: 6, unit: 'hours' as const },
                  { label: '1d', val: 1, unit: 'days' as const },
                  { label: '7d', val: 7, unit: 'days' as const },
                  { label: '30d', val: 30, unit: 'days' as const },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setExtendCustomVal(preset.val);
                      setExtendCustomUnit(preset.unit);
                    }}
                    className={`py-1.5 px-1 rounded-xl text-[10.5px] font-black border-t border-b-2 active:translate-y-0.5 transition ${
                      extendCustomVal === preset.val && extendCustomUnit === preset.unit
                        ? 'bg-gradient-to-b from-cyan-400 via-teal-400 to-indigo-600 text-[#050b1e] border-t-white/60 border-b-black/80 shadow-[0_4px_12px_rgba(0,229,255,0.4),inset_0_1px_1px_rgba(255,255,255,0.5)]'
                        : 'bg-[#0f173d]/80 text-cyan-100/70 hover:text-white border-t-white/15 border-b-black/80 shadow-sm'
                    }`}
                  >
                    +{preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Inputs: Number + Unit Selector */}
            <div className="bg-[#090e28]/90 p-3 rounded-2xl border-t border-t-white/15 border-b-2 border-b-black/90 border-x border-cyan-500/25 space-y-2 shadow-inner">
              <label className="text-cyan-200 text-xs block font-bold">🛠️ Custom Duration:</label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[10px] text-cyan-300/70 block mb-1 font-medium">Amount:</span>
                  <input
                    type="number"
                    min="1"
                    value={extendCustomVal}
                    onChange={(e) => setExtendCustomVal(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3 py-2 rounded-xl bg-[#070b22] border-t border-t-black/80 border-b border-b-cyan-400/30 border-x border-cyan-500/25 text-cyan-300 font-mono font-black text-sm outline-none focus:border-cyan-300 shadow-inner"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-cyan-300/70 block mb-1 font-medium">Unit:</span>
                  <select
                    value={extendCustomUnit}
                    onChange={(e) => setExtendCustomUnit(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-[#070b22] border-t border-t-black/80 border-b border-b-cyan-400/30 border-x border-cyan-500/25 text-white font-bold text-xs outline-none focus:border-cyan-300 shadow-inner"
                  >
                    <option value="minutes">Minutes</option>
                    <option value="hours">Hours</option>
                    <option value="days">Days</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Submit & Cancel Buttons */}
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setExtendModalKey(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-cyan-200 text-xs font-bold transition border border-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isExtendingNow}
                onClick={async () => {
                  if (!extendModalKey) return;
                  setIsExtendingNow(true);
                  const success = await onExtend(extendModalKey.key, extendCustomVal, extendCustomUnit);
                  setIsExtendingNow(false);
                  if (success) {
                    const unitName = extendCustomUnit === 'minutes' ? 'minute(s)' : extendCustomUnit === 'hours' ? 'hour(s)' : 'day(s)';
                    showActionToast(`✅ Duration extended by +${extendCustomVal} ${unitName}!`);
                    setExtendModalKey(null);
                  } else {
                    showActionToast('Failed to extend duration!', true);
                  }
                }}
                className="flex-2 py-2.5 rounded-xl bg-gradient-to-b from-cyan-400 via-teal-400 to-indigo-600 text-[#050b1e] font-black text-xs border-t border-t-white/60 border-b-2 border-b-black/80 shadow-[0_6px_20px_rgba(0,229,255,0.4),inset_0_1px_1px_rgba(255,255,255,0.5)] transition active:translate-y-0.5 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isExtendingNow ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.5]" />
                )}
                <span>Confirm Extension</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE NEW KEY MODAL (Cosmic Glassmorphism + Soft 3D + Bevel/Depth) */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-[#060a1e]/75 backdrop-blur-2xl z-[999996] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-gradient-to-b from-[#182356]/95 via-[#0d163c]/98 to-[#070c26] border-t-2 border-t-cyan-300/80 border-b-2 border-b-black/90 border-x border-cyan-500/40 rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 shadow-[0_25px_60px_rgba(2,6,23,0.9),inset_0_1px_1.5px_rgba(255,255,255,0.3)] relative max-h-[92vh] sm:max-h-[90vh] overflow-y-auto">
            {/* Mobile Sheet Handle */}
            <div className="w-12 h-1 bg-cyan-500/40 rounded-full mx-auto mb-3 sm:hidden shrink-0" />

            <div className="flex items-center justify-between pb-3 mb-3.5 border-b border-cyan-500/30">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 shadow-inner">
                  <KeyRound className="w-5 h-5 text-cyan-300" />
                </div>
                <h3 className="text-sm font-black text-white font-['Orbitron',sans-serif]">Create New VIP License</h3>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="w-7 h-7 rounded-full bg-slate-800/80 text-gray-300 hover:text-white flex items-center justify-center text-xs font-bold transition border border-white/10"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="text-cyan-200/90 block mb-1 font-bold">Custom Key Code (Optional):</label>
                <input
                  type="text"
                  placeholder="Leave blank to auto-generate TP-VIP-30D-..."
                  value={customKey}
                  onChange={(e) => setCustomKey(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-cyan-300 font-mono outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="text-gray-300 block mb-1 font-medium">License Tier:</label>
                <select
                  value={selectedTier}
                  onChange={(e) => setSelectedTier(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none focus:border-cyan-400"
                >
                  <option value="VIP">VIP (Full Features)</option>
                  <option value="PRO">PRO (Pro)</option>
                  <option value="TRIAL">TRIAL (Trial)</option>
                  <option value="LIFETIME">LIFETIME (Unlimited)</option>
                </select>
              </div>

              {/* ⏱️ TIME LIMIT SELECTION (5m, 10m, 1h, 2h, 1d, 30d, Lifetime, Custom) */}
              <div className="bg-slate-900/80 p-3 rounded-xl border border-cyan-500/30 space-y-2">
                <label className="text-gray-300 block font-medium flex items-center justify-between">
                  <span>⏱️ License Duration:</span>
                  <span className="text-[10px] text-cyan-300 font-bold">
                    {timePreset === 'custom' ? `${customValue} ${customUnit === 'minutes' ? 'Minutes' : customUnit === 'hours' ? 'Hours' : customUnit === 'days' ? 'Days' : 'Lifetime'}` : getDirectDurationLabel(timePreset)}
                  </span>
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTimePreset('5m')}
                    className={`py-1.5 px-1 rounded-lg font-bold text-[10px] sm:text-[11px] transition ${
                      timePreset === '5m' ? 'bg-cyan-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    ⚡ 5 Min
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimePreset('10m')}
                    className={`py-1.5 px-1 rounded-lg font-bold text-[10px] sm:text-[11px] transition ${
                      timePreset === '10m' ? 'bg-cyan-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    ⏱️ 10 Min
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimePreset('1h')}
                    className={`py-1.5 px-1 rounded-lg font-bold text-[10px] sm:text-[11px] transition ${
                      timePreset === '1h' ? 'bg-cyan-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    ⏳ 1 Hour
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimePreset('2h')}
                    className={`py-1.5 px-1 rounded-lg font-bold text-[10px] sm:text-[11px] transition ${
                      timePreset === '2h' ? 'bg-cyan-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    ⏳ 2 Hours
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimePreset('1d')}
                    className={`py-1.5 px-1 rounded-lg font-bold text-[10px] sm:text-[11px] transition ${
                      timePreset === '1d' ? 'bg-cyan-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    📅 1 Day
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimePreset('30d')}
                    className={`py-1.5 px-1 rounded-lg font-bold text-[10px] sm:text-[11px] transition ${
                      timePreset === '30d' ? 'bg-cyan-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    📅 30 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimePreset('lifetime')}
                    className={`py-1.5 px-1 rounded-lg font-bold text-[10px] sm:text-[11px] transition ${
                      timePreset === 'lifetime' ? 'bg-purple-500 text-white' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    ♾️ Lifetime
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimePreset('custom')}
                    className={`py-1.5 px-1 rounded-lg font-bold text-[10px] sm:text-[11px] transition ${
                      timePreset === 'custom' ? 'bg-cyan-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    🛠️ Custom
                  </button>
                </div>

                {timePreset === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {customUnit !== 'lifetime' && (
                      <input
                        type="number"
                        min="1"
                        placeholder="Value (e.g. 2, 15)"
                        value={customValue}
                        onChange={(e) => setCustomValue(e.target.value)}
                        className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono outline-none focus:border-cyan-400"
                      />
                    )}
                    <select
                      value={customUnit}
                      onChange={(e: any) => setCustomUnit(e.target.value)}
                      className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-cyan-300 font-bold outline-none focus:border-cyan-400 col-span-1"
                    >
                      <option value="minutes">Minutes</option>
                      <option value="hours">Hours</option>
                      <option value="days">Days</option>
                      <option value="lifetime">Lifetime</option>
                    </select>
                  </div>
                )}
              </div>

              {/* 📱 DEVICE LIMIT SELECTION (1, 2, 3, Custom, Unlimited) */}
              <div className="bg-slate-900/80 p-3 rounded-xl border border-cyan-500/30 space-y-2">
                <label className="text-gray-300 block font-medium flex items-center justify-between">
                  <span>📱 Device Limit:</span>
                  <span className="text-[10px] text-amber-400 font-bold">
                    {deviceLimitMode === 'unlimited' ? 'Unlimited Devices' : deviceLimitMode === 'custom' ? `${customDeviceLimit} Devices` : `${deviceLimitMode} Device`}
                  </span>
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDeviceLimitMode('1')}
                    className={`py-1.5 px-2 rounded-lg font-bold text-[11px] transition ${
                      deviceLimitMode === '1' ? 'bg-amber-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    📱 1 Device
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceLimitMode('2')}
                    className={`py-1.5 px-2 rounded-lg font-bold text-[11px] transition ${
                      deviceLimitMode === '2' ? 'bg-amber-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    📱 2 Devices
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceLimitMode('3')}
                    className={`py-1.5 px-2 rounded-lg font-bold text-[11px] transition ${
                      deviceLimitMode === '3' ? 'bg-amber-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    📱 3 Devices
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceLimitMode('4')}
                    className={`py-1.5 px-2 rounded-lg font-bold text-[11px] transition ${
                      deviceLimitMode === '4' ? 'bg-amber-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    📱 4 Devices
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceLimitMode('5')}
                    className={`py-1.5 px-2 rounded-lg font-bold text-[11px] transition ${
                      deviceLimitMode === '5' ? 'bg-amber-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    📱 5 Devices
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceLimitMode('unlimited')}
                    className={`py-1.5 px-2 rounded-lg font-bold text-[11px] transition ${
                      deviceLimitMode === 'unlimited' ? 'bg-emerald-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    🌐 Unlimited
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceLimitMode('custom')}
                    className={`py-1.5 px-2 rounded-lg font-bold text-[11px] col-span-3 transition ${
                      deviceLimitMode === 'custom' ? 'bg-amber-500 text-[#070D1E]' : 'bg-slate-950 text-gray-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    ⚙️ Custom Limit
                  </button>
                </div>

                {deviceLimitMode === 'custom' && (
                  <div className="pt-1">
                    <input
                      type="number"
                      min="1"
                      placeholder="Max allowed devices (e.g. 4, 5, 10)"
                      value={customDeviceLimit}
                      onChange={(e) => setCustomDeviceLimit(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-amber-400 font-mono outline-none focus:border-cyan-400"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="text-amber-300 block mb-1 font-bold">Trader UID (Required - Bound to Broker Account):</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 84920184"
                  value={traderId}
                  onChange={(e) => setTraderId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-amber-500/40 text-amber-400 font-mono outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="text-gray-300 block mb-1">Note / Client Name (Optional):</label>
                <input
                  type="text"
                  placeholder="e.g. Client Name - Quotex VIP"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none focus:border-cyan-400"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-[#070D1E] font-black text-xs shadow-md hover:brightness-110 active:scale-98 transition disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isSubmitting ? 'Creating...' : 'Generate Key & Delivery Message'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 🗄️ SUPABASE CLOUD DATABASE CONNECTION MODAL (Cosmic Glassmorphism + Soft 3D + Bevel/Depth) */}
      {showSupabaseModal && (
        <div className="fixed inset-0 z-50 bg-[#060a1e]/75 backdrop-blur-2xl flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-gradient-to-b from-[#182356]/95 via-[#0d163c]/98 to-[#070c26] border-t-2 border-t-cyan-300/80 border-b-2 border-b-black/90 border-x border-cyan-500/40 rounded-t-3xl sm:rounded-3xl max-w-2xl w-full p-4 sm:p-6 shadow-[0_25px_60px_rgba(2,6,23,0.9),inset_0_1px_1.5px_rgba(255,255,255,0.3)] relative max-h-[92vh] sm:max-h-[90vh] overflow-y-auto space-y-4">
            {/* Mobile Sheet Handle */}
            <div className="w-12 h-1 bg-cyan-500/40 rounded-full mx-auto mb-2 sm:hidden shrink-0" />

            <div className="flex items-center justify-between pb-3 border-b border-cyan-500/30">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 shadow-inner">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-white font-black text-sm sm:text-lg font-['Orbitron',sans-serif]">
                    Supabase Database Settings
                  </h3>
                  <p className="text-[11px] sm:text-xs text-cyan-200/70">
                    Run the SQL schema and enter your project credentials to connect permanently
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowSupabaseModal(false)}
                className="w-7 h-7 rounded-full bg-slate-800/80 hover:bg-slate-700 text-gray-300 hover:text-white flex items-center justify-center text-xs font-bold transition border border-white/10"
              >
                ✕
              </button>
            </div>

            {/* Status indicator */}
            <div className={`p-3 rounded-2xl border flex items-center justify-between text-xs ${
              isSupabaseActive
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                : 'bg-amber-950/40 border-amber-500/40 text-amber-300'
            }`}>
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${isSupabaseActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                <span className="font-bold">
                  {isSupabaseActive ? 'Supabase Cloud Database is currently connected!' : 'Currently running in local memory (connect Supabase)'}
                </span>
              </div>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-black/40">
                {isSupabaseActive ? 'Cloud Live' : 'Not Connected'}
              </span>
            </div>

            {/* 1. Supabase SQL Script Viewer with Copy */}
            <div className="bg-black/80 rounded-2xl p-4 border border-cyan-500/20 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-cyan-400 text-xs font-bold">
                  <Terminal className="w-4 h-4" />
                  <span>Step 1: Verified SQL code to run in Supabase SQL Editor:</span>
                </div>
                <button
                  onClick={handleCopySql}
                  className="px-3 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 hover:bg-cyan-500/30 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  {copiedSqlStatus ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSqlStatus ? 'SQL Copied!' : 'Copy SQL'}</span>
                </button>
              </div>

              <p className="text-[11px] text-gray-400">
                👉 Open Supabase &gt; <strong>SQL Editor</strong> &gt; <strong>New query</strong>, paste the code, and click <strong>Run</strong>.
              </p>

              <textarea
                readOnly
                rows={5}
                value={supabaseSqlSnippet || `-- 🛡️ TRADEPILOT - SUPABASE LICENSE DATABASE SCHEMA
CREATE TABLE IF NOT EXISTS public.ishak_licenses (
  key TEXT PRIMARY KEY,
  active BOOLEAN DEFAULT true,
  tier TEXT DEFAULT 'VIP',
  duration TEXT DEFAULT '30d',
  duration_ms BIGINT,
  exp BIGINT,
  first_login_at BIGINT,
  device_id TEXT DEFAULT '',
  trader_id TEXT DEFAULT '',
  created_at BIGINT,
  last_used_at BIGINT,
  note TEXT
);

ALTER TABLE public.ishak_licenses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow server service full access" ON public.ishak_licenses;
CREATE POLICY "Allow server service full access" ON public.ishak_licenses FOR ALL USING (true) WITH CHECK (true);`}
                onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                className="w-full bg-[#050A18] border border-slate-800 rounded-xl p-3 font-mono text-[11px] text-emerald-300 outline-none select-all"
              />
            </div>

            {/* 2. Connection Form */}
            <form onSubmit={handleConnectSupabase} className="space-y-3 pt-1">
              <div className="text-xs font-bold text-gray-200">
                Step 2: Enter your Supabase Project Credentials for persistent storage:
              </div>

              <div>
                <label className="text-[11px] text-gray-400 block mb-1">
                  Project URL (Settings &gt; API &gt; Project URL):
                </label>
                <input
                  type="url"
                  placeholder="https://xyzcompany.supabase.co"
                  value={supabaseUrlInput}
                  onChange={(e) => setSupabaseUrlInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-cyan-300 font-mono text-xs outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="text-[11px] text-gray-400 block mb-1">
                  Service Role Secret / Anon Key (Settings &gt; API &gt; Project API keys):
                </label>
                <input
                  type="password"
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                  value={supabaseKeyInput}
                  onChange={(e) => setSupabaseKeyInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-xs outline-none focus:border-cyan-400"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSupabaseModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-gray-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isConnectingSupabase}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-[#070D1E] font-black text-xs shadow-md hover:brightness-110 transition disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isConnectingSupabase ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
                  <span>{isConnectingSupabase ? 'Connecting...' : 'Connect & Save'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 📦 CUSTOMER DELIVERY MESSAGE MODAL (Cosmic Glassmorphism + Soft 3D + Bevel/Depth) */}
      {showDeliveryModal && deliveryLicense && (
        <div className="fixed inset-0 bg-[#060a1e]/75 backdrop-blur-2xl z-[999998] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-lg bg-gradient-to-b from-[#182356]/95 via-[#0d163c]/98 to-[#070c26] border-t-2 border-t-cyan-300/80 border-b-2 border-b-black/90 border-x border-cyan-500/40 rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 shadow-[0_25px_60px_rgba(2,6,23,0.9),inset_0_1px_1.5px_rgba(255,255,255,0.3)] relative max-h-[92vh] flex flex-col">
            {/* Mobile Sheet Handle */}
            <div className="w-12 h-1 bg-cyan-500/40 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />

            <div className="flex items-center justify-between pb-3 mb-3 border-b border-cyan-500/30">
              <div className="flex items-center gap-2">
                <span className="text-xl">📦</span>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-white font-['Orbitron',sans-serif]">Customer Delivery Message</h3>
                  <p className="text-[10px] sm:text-[11px] text-cyan-300">Copy or share directly with your client</p>
                </div>
              </div>
              <button
                onClick={() => setShowDeliveryModal(false)}
                className="w-7 h-7 rounded-full bg-slate-800/80 text-gray-300 hover:text-white flex items-center justify-center text-xs font-bold transition border border-white/10"
              >
                ✕
              </button>
            </div>

            {/* Quick Key Banner */}
            <div className="bg-[#070b22]/95 p-3 rounded-2xl border-t border-t-black/80 border-b border-b-cyan-400/30 border-x border-cyan-500/25 mb-3 flex items-center justify-between shadow-[inset_0_2px_6px_rgba(0,0,0,0.85)]">
              <div>
                <span className="text-[10px] text-cyan-300/70 block font-semibold font-mono">[DELIVERY KEY]:</span>
                <span className="text-emerald-400 font-mono font-black text-sm select-all tracking-wider">{deliveryLicense.key}</span>
              </div>
              <button
                onClick={() => handleCopy(deliveryLicense.key)}
                className="px-3 py-1.5 rounded-xl bg-gradient-to-b from-cyan-400/30 to-blue-900/60 hover:brightness-110 text-cyan-200 border-t border-t-cyan-300/40 border-b border-b-black/80 font-bold text-xs flex items-center gap-1.5 transition shadow-sm cursor-pointer"
              >
                {copiedKey === deliveryLicense.key ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy Key Only</span>
              </button>
            </div>

            {/* Message Preview Textarea */}
            <div className="flex-1 overflow-y-auto mb-3">
              <div className="relative">
                <textarea
                  readOnly
                  rows={13}
                  value={getDeliveryMessage(deliveryLicense)}
                  className="w-full p-3.5 rounded-2xl bg-[#070b22] border-t border-t-black/80 border-b border-b-cyan-400/30 border-x border-cyan-500/25 text-cyan-100 text-xs font-mono leading-relaxed outline-none focus:border-cyan-300 select-all shadow-inner"
                />
              </div>
            </div>

            {/* Action Bar */}
            <div className="space-y-2 pt-2 border-t border-cyan-500/25">
              <button
                onClick={() => {
                  const msg = getDeliveryMessage(deliveryLicense);
                  navigator.clipboard.writeText(msg);
                  setCopiedDeliveryStatus(true);
                  showActionToast('📋 Full customer message copied!');
                  setTimeout(() => setCopiedDeliveryStatus(false), 2500);
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-b from-cyan-400 via-teal-400 to-indigo-600 text-[#050b1e] font-black text-xs border-t border-t-white/60 border-b-2 border-b-black/80 shadow-[0_6px_20px_rgba(0,229,255,0.4),inset_0_1px_1px_rgba(255,255,255,0.5)] hover:brightness-110 flex items-center justify-center gap-2 transition active:translate-y-0.5 cursor-pointer"
              >
                {copiedDeliveryStatus ? <Check className="w-4 h-4 text-emerald-950" /> : <Copy className="w-4 h-4" />}
                <span>{copiedDeliveryStatus ? 'Message Copied!' : '📋 Copy Full Message in One Click'}</span>
              </button>

              {/* Direct Share Buttons */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(getDeliveryMessage(deliveryLicense))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2 px-3 rounded-xl bg-emerald-600/30 hover:bg-emerald-600/40 text-emerald-300 border-t border-t-emerald-300/40 border-b border-b-black/80 text-[11px] font-bold flex items-center justify-center gap-1.5 transition shadow-sm"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Send on WhatsApp</span>
                </a>

                <button
                  onClick={() => setShowDeliveryModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-gray-300 text-[11px] font-semibold transition border border-white/10"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 📱 DIRECT APK 1-CLICK INSTALL GUIDE MODAL (Cosmic Glassmorphism + Soft 3D Bevel) */}
      {showInstallGuide && (
        <div className="fixed inset-0 bg-[#060a1e]/75 backdrop-blur-2xl z-[999999] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-gradient-to-b from-[#182356]/95 via-[#0d163c]/98 to-[#070c26] border-t-2 border-t-cyan-300/80 border-b-2 border-b-black/90 border-x border-cyan-500/40 rounded-t-3xl sm:rounded-2xl p-4 sm:p-5 shadow-[0_25px_60px_rgba(2,6,23,0.9),inset_0_1px_1.5px_rgba(255,255,255,0.3)] relative max-h-[92vh] flex flex-col">
            <div className="w-12 h-1 bg-cyan-500/40 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />

            <div className="flex items-center justify-between pb-3 mb-3 border-b border-cyan-500/30">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-lg shadow-inner shrink-0">
                  📱
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-white font-['Orbitron',sans-serif]">Install APK on Home Screen</h3>
                  <p className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Live Supabase Sync Connected</span>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowInstallGuide(false)}
                className="w-7 h-7 rounded-full bg-slate-800/80 text-gray-300 hover:text-white flex items-center justify-center text-xs font-bold transition cursor-pointer border border-white/10"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto mb-3 text-xs text-gray-200">
              <div className="bg-[#070b22]/90 p-3 rounded-2xl border-t border-t-black/80 border-b border-b-cyan-400/30 border-x border-cyan-500/25 shadow-inner">
                <p className="text-cyan-300 font-bold mb-1">⚡ App Benefits:</p>
                <ul className="text-[11px] text-cyan-100/70 space-y-1 list-disc list-inside">
                  <li>Runs fullscreen like a native APK without browser address bars or tabs.</li>
                  <li>Always synced with your live database — create, block, or extend keys instantly.</li>
                  <li>Launch directly from your phone home screen in one tap.</li>
                </ul>
              </div>

              <div className="bg-[#090e28]/90 p-3.5 rounded-2xl border-t border-t-white/15 border-b-2 border-b-black/90 border-x border-cyan-500/25 space-y-2 shadow-inner">
                <p className="text-white font-bold text-xs flex items-center gap-1.5 font-['Orbitron',sans-serif]">
                  <span>📱 How to Install on Mobile:</span>
                </p>
                <div className="text-[11px] text-cyan-100/70 space-y-2">
                  <div className="p-2 rounded-xl bg-[#070b22] border border-cyan-500/20 flex items-start gap-2 shadow-inner">
                    <span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold flex items-center justify-center text-[10px] shrink-0 mt-0.5">1</span>
                    <span><b>Chrome / Kiwi (Android):</b> Tap <b>"Install APK Now"</b> below, or open the top-right <b>3-dot menu (⋮)</b> and choose <b>"Install app"</b> / <b>"Add to Home screen"</b>.</span>
                  </div>
                  <div className="p-2 rounded-xl bg-[#070b22] border border-cyan-500/20 flex items-start gap-2 shadow-inner">
                    <span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold flex items-center justify-center text-[10px] shrink-0 mt-0.5">2</span>
                    <span><b>Safari (iPhone):</b> Tap <b>Share (↗)</b> at the bottom of Safari and choose <b>"Add to Home Screen"</b>.</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-cyan-500/25 flex gap-2">
              <button
                onClick={() => {
                  if (deferredPrompt) {
                    handleInstallApp();
                  } else {
                    showActionToast('Please tap "Install app" from your browser 3-dot menu (⋮)');
                  }
                  setShowInstallGuide(false);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-b from-cyan-400 via-teal-400 to-indigo-600 text-[#050b1e] font-black text-xs border-t border-t-white/60 border-b-2 border-b-black/80 shadow-[0_6px_20px_rgba(0,229,255,0.4),inset_0_1px_1px_rgba(255,255,255,0.5)] hover:brightness-110 flex items-center justify-center gap-1.5 transition active:translate-y-0.5 cursor-pointer"
              >
                <Download className="w-4 h-4 stroke-[2.5]" />
                <span>Install APK Now</span>
              </button>
              <button
                onClick={() => setShowInstallGuide(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-gray-300 text-xs font-semibold transition cursor-pointer border border-white/10"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
