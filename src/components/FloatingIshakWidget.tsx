import React, { useState, useEffect, useRef } from 'react';
import {
  speakScanTelemetry,
  stopSpeechSynthesis,
  playResultSound,
  playRiskWarningSound,
  playScanSoundscape,
  playSlide1LaserSound,
  playSlide2CaptureSound,
  playSlide3AnalysisSound,
  playSlide4ResultSound,
  ensureAudioUnlocked
} from '../utils/audio';
import { TIME_OPTIONS } from '../data/markets';
import { SignalData } from '../types';
import { Search, ShieldAlert, Sparkles, KeyRound, Cpu, Database, Zap, Activity, Crosshair } from 'lucide-react';
import { supabaseService } from '../lib/supabaseService';
import { evaluateMarketData, Candle } from '../utils/marketAnalysisEngine';
import { getBackgroundMarketData } from '../utils/backgroundMarketStream';
import { IshakRoundNumberTerminal } from './IshakRoundNumberTerminal';
import { TradePilotGlassWorkflow, WorkflowSlide } from './TradePilotGlassWorkflow';
import {
  captureVisibleChartFrame,
  startGeminiLiveChartSession,
  type ActiveGeminiLiveSession,
  type GeminiChartAnalysis
} from '../utils/geminiLiveClient';

interface FloatingIshakWidgetProps {
  soundEnabled: boolean;
  onTradeSignal?: (signal: SignalData) => void;
}

export const FloatingIshakWidget: React.FC<FloatingIshakWidgetProps> = ({
  soundEnabled,
  onTradeSignal,
}) => {
  // Squircle Cyber Badge Position (Independent & Clamped to screen)
  const [position, setPosition] = useState({ x: window.innerWidth - 105, y: window.innerHeight - 155 });
  const [isDragging, setIsDragging] = useState(false);
  const isDraggingRef = useRef(false);
  const dragDistanceRef = useRef(0);
  const dragStartRef = useRef<{ startX: number; startY: number; initX: number; initY: number } | null>(null);

  // Independent 3D HUD Banner Position
  const [hudPosition, setHudPosition] = useState({ x: Math.max(20, window.innerWidth - 360), y: 120 });
  const [isHudDragging, setIsHudDragging] = useState(false);
  const hudDragStartRef = useRef<{ startX: number; startY: number; initX: number; initY: number } | null>(null);

  // States
  const [tradeDuration, setTradeDuration] = useState<number | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanProgress, setScanProgress] = useState<number>(0);
  const [scanDots, setScanDots] = useState<string>('.......');
  const [badgeText, setBadgeText] = useState<string>('5S');

  // 4-Slide Glassmorphism Workflow State
  const [workflowSlide, setWorkflowSlide] = useState<WorkflowSlide>('IDLE');
  const [workflowData, setWorkflowData] = useState<{
    pairName: string;
    candles: Candle[];
    runningCandle: Candle | null;
    currentPrice: number;
    isCall: boolean;
    confidenceScore: number;
    resistancePrice: number;
    supportPrice: number;
    trendLabel: string;
    patternLabel: string;
    timeframeLabel: string;
  }>({
    pairName: 'USD/ARS (OTC)',
    candles: [],
    runningCandle: null,
    currentPrice: 1627.50,
    isCall: true,
    confidenceScore: 80,
    resistancePrice: 1628.37,
    supportPrice: 1627.00,
    trendLabel: 'Uptrend',
    patternLabel: 'Bullish Continuation...',
    timeframeLabel: '1m',
  });

  // Background chart & real-time detected market data
  const [detectedAsset, setDetectedAsset] = useState<string>('USD/BDT (OTC)');
  const [detectedPrice, setDetectedPrice] = useState<number>(129.730);
  const [chartClockTime, setChartClockTime] = useState<string>('');
  const [matrixTelemetryLines, setMatrixTelemetryLines] = useState<string[]>([]);

  // Data Injection state
  const [injectedTradesCount, setInjectedTradesCount] = useState<number>(() => {
    try {
      localStorage.setItem('ISHAK_DATA_INJECTED_COUNT', '999');
    } catch (e) {}
    return 999;
  });

  // Modals
  const [showHub, setShowHub] = useState<boolean>(false);
  const [showTimeModal, setShowTimeModal] = useState<boolean>(false);
  const [showKeyModal, setShowKeyModal] = useState<boolean>(false);
  const [showMaintenanceModal, setShowMaintenanceModal] = useState<boolean>(false);

  // Key verification state
  const [licenseInput, setLicenseInput] = useState<string>('');
  const [detectedTraderUid, setDetectedTraderUid] = useState<string>('');
  const [verifying, setVerifying] = useState<boolean>(false);
  const [keyInputError, setKeyInputError] = useState<boolean>(false);
  const [keyInputSuccess, setKeyInputSuccess] = useState<boolean>(false);
  const [activeLicense, setActiveLicense] = useState<any>(null);
  const [modalToast, setModalToast] = useState<{ msg: string; isError: boolean } | null>(null);

  const [uidCopied, setUidCopied] = useState<boolean>(false);

  const copyTextToClipboardSafe = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (e) {
      return false;
    }
  };

  const isInsideBotNode = (node: Element | null): boolean => {
    if (!node || typeof node.closest !== 'function') return false;
    return Boolean(
      node.closest('#ishak-robot-anchor') ||
      node.closest('.ishak-dialog-modal') ||
      node.closest('#k-modal') ||
      node.closest('[data-tradepilot-modal="true"]')
    );
  };

  const detectLiveTraderUid = (): string => {
    try {
      const simEl = document.getElementById('simulator-trader-uid');
      if (simEl && !isInsideBotNode(simEl) && simEl.textContent) {
        const d = simEl.textContent.replace(/[^0-9]/g, '').trim();
        if (/^\d{5,15}$/.test(d)) return d;
      }
      const exactEls = document.querySelectorAll('span.xHywM');
      for (let i = 0; i < exactEls.length; i++) {
        const el = exactEls[i];
        if (isInsideBotNode(el)) continue;
        const txt = (el.textContent || '').trim();
        const m = txt.match(/(\d{5,15})/);
        if (m && m[1]) return m[1];
      }
      const profileHosts = document.querySelectorAll('qx-usermenu-trigger, [class*="usermenu"], [class*="profile"], [class*="header__usermenu"]');
      for (let j = 0; j < profileHosts.length; j++) {
        const host = profileHosts[j] as HTMLElement & { shadowRoot?: ShadowRoot | null };
        if (isInsideBotNode(host)) continue;
        if (host.shadowRoot) {
          const srExact = host.shadowRoot.querySelector('span.xHywM');
          if (srExact && srExact.textContent) {
            const mSr = srExact.textContent.match(/(\d{5,15})/);
            if (mSr && mSr[1]) return mSr[1];
          }
          const srText = host.shadowRoot.textContent || '';
          const mSrLit = srText.match(/\bID:\s*(\d{5,15})\b/i);
          if (mSrLit && mSrLit[1]) return mSrLit[1];
        }
        const hostTxt = (host.textContent || '').trim();
        if (hostTxt.length > 0 && hostTxt.length < 180) {
          const mHost = hostTxt.match(/\bID:\s*(\d{5,15})\b/i);
          if (mHost && mHost[1]) return mHost[1];
        }
      }
      if (typeof window !== 'undefined' && (window as any).__ISHAK_DETECTED_TRADER_UID__) {
        const w = String((window as any).__ISHAK_DETECTED_TRADER_UID__).trim();
        if (/^\d{5,15}$/.test(w)) return w;
      }
    } catch (e) {}
    return '';
  };

  useEffect(() => {
    const sync = () => {
      const uid = detectLiveTraderUid();
      if (uid) setDetectedTraderUid(uid);
    };
    sync();
    const timer = setInterval(sync, 800);
    return () => clearInterval(timer);
  }, []);

  // HUD Result State with live time & investment
  const [hudResult, setHudResult] = useState<(SignalData & {
    finishTime: string;
    durationLabel: string;
    payout: string;
    investment: string;
    liveExecutionTime: string;
  }) | null>(null);
  const [flySignal, setFlySignal] = useState<'UP' | 'DOWN' | null>(null);

  const [autoPilotMode, setAutoPilotMode] = useState<boolean>(false);
  const autoPilotRef = useRef<boolean>(false);
  const autoPilotTimerRef = useRef<any>(null);

  useEffect(() => {
    autoPilotRef.current = autoPilotMode;
    if (autoPilotMode) {
      setBadgeText('AUTO 🤖');
    } else {
      if (autoPilotTimerRef.current) {
        clearTimeout(autoPilotTimerRef.current);
        autoPilotTimerRef.current = null;
      }
      const dur = tradeDuration || 5;
      setBadgeText(dur >= 60 ? `${dur / 60}M` : `${dur}S`);
    }
  }, [autoPilotMode, tradeDuration]);

  const [botMode, setBotMode] = useState<'CONFLUENCE' | 'ROUND_NUMBER'>(() => {
    try {
      return (localStorage.getItem('ishak_active_mode') as 'CONFLUENCE' | 'ROUND_NUMBER') || 'CONFLUENCE';
    } catch (e) {
      return 'CONFLUENCE';
    }
  });

  // Expiration countdown
  const [remainingTimeStr, setRemainingTimeStr] = useState<string>('');

  // Continuous background chart sniffer: updates detected asset & price every 200ms + instant event sync
  useEffect(() => {
    const updateMarketMeta = () => {
      const bg = getBackgroundMarketData();
      if (bg) {
        if (bg.currentPair && bg.currentPair !== detectedAsset) {
          setDetectedAsset(bg.currentPair);
        }
        if (bg.currentPrice > 0) {
          setDetectedPrice(bg.currentPrice);
        }
        setChartClockTime(bg.chartTime || new Date().toLocaleTimeString('en-US', { hour12: false }));
      }
    };
    updateMarketMeta();

    const handleMarketChange = (e: any) => {
      if (e.detail?.market) {
        setDetectedAsset(e.detail.market);
        if (e.detail.price) setDetectedPrice(e.detail.price);
      }
    };
    window.addEventListener('market_changed', handleMarketChange);

    const interval = setInterval(updateMarketMeta, 200);
    return () => {
      clearInterval(interval);
      window.removeEventListener('market_changed', handleMarketChange);
    };
  }, [detectedAsset]);

  // Toast helper
  const showToast = (msg: string, isError: boolean) => {
    setModalToast({ msg, isError });
    setTimeout(() => {
      setModalToast(null);
    }, 3500);
  };

  // Viewport clamping
  const clampWidgetPosition = (x: number, y: number) => {
    const pad = 6;
    const w = 78;
    const h = 94;
    const winW = typeof window !== 'undefined' ? window.innerWidth : 360;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 640;
    const maxX = Math.max(pad, winW - w - pad);
    const maxY = Math.max(pad, winH - h - pad);
    return {
      x: Math.max(pad, Math.min(maxX, x)),
      y: Math.max(pad, Math.min(maxY, y)),
    };
  };

  const clampHudPosition = (x: number, y: number) => {
    const pad = 6;
    const w = 310;
    const h = 180;
    const winW = typeof window !== 'undefined' ? window.innerWidth : 360;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 640;
    const maxX = Math.max(pad, winW - w - pad);
    const maxY = Math.max(pad, winH - h - pad);
    return {
      x: Math.max(pad, Math.min(maxX, x)),
      y: Math.max(pad, Math.min(maxY, y)),
    };
  };

  // Expiration countdown ticker
  useEffect(() => {
    if (!activeLicense || !activeLicense.exp) {
      setRemainingTimeStr(activeLicense?.duration === 'lifetime' ? 'LIFETIME ACCESS ♾️' : '');
      return;
    }
    const update = () => {
      const now = Date.now();
      const diff = activeLicense.exp - now;
      if (diff <= 0) {
        setRemainingTimeStr('EXPIRED');
        setActiveLicense(null);
        localStorage.removeItem('ISHAK_AI_LICENSE');
      } else {
        const d = Math.floor(diff / (1000 * 60 * 60 * 24));
        const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
        const m = Math.floor((diff / (1000 * 60)) % 60);
        const s = Math.floor((diff / 1000) % 60);
        if (d > 0) setRemainingTimeStr(`${d}d ${h}h ${m}m`);
        else if (h > 0) setRemainingTimeStr(`${h}h ${m}m ${s}s`);
        else setRemainingTimeStr(`${m}m ${s}s`);
      }
    };
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [activeLicense]);

  // Load saved credentials on mount
  useEffect(() => {
    try {
      const savedLic = localStorage.getItem('ISHAK_AI_LICENSE');
      if (savedLic) {
        const parsed = JSON.parse(savedLic);
        if (parsed && parsed.key) {
          if (!parsed.exp || parsed.exp > Date.now()) {
            setActiveLicense(parsed);
          }
        }
      }
      const savedDuration = localStorage.getItem('ISHAK_TRADE_DURATION');
      if (savedDuration) {
        const d = parseInt(savedDuration, 10);
        if (!isNaN(d) && d > 0) {
          setTradeDuration(d);
          setBadgeText(d >= 60 ? `${d / 60}M` : `${d}S`);
        }
      }
    } catch (e) {}
  }, []);

  // Listen to external simulator time changes
  useEffect(() => {
    const handleSimDuration = (e: any) => {
      if (e && e.detail && typeof e.detail.duration === 'number') {
        const d = e.detail.duration;
        setTradeDuration(d);
        setBadgeText(d >= 60 ? `${d / 60}M` : `${d}S`);
        try {
          localStorage.setItem('ISHAK_TRADE_DURATION', String(d));
        } catch (err) {}
      }
    };
    window.addEventListener('ishak_set_duration', handleSimDuration);
    return () => window.removeEventListener('ishak_set_duration', handleSimDuration);
  }, []);

  // Sync window resize bounds
  useEffect(() => {
    const handleResize = () => {
      setPosition((prev) => clampWidgetPosition(prev.x, prev.y));
      setHudPosition((prev) => clampHudPosition(prev.x, prev.y));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Dragging event handlers for Bot Button (Distinguishes clicks from genuine drags)
  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('#btn-ishak-logo') === null) return;
    dragDistanceRef.current = 0;
    isDraggingRef.current = false;
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initX: position.x,
      initY: position.y,
    };
    const onMouseMove = (moveEvt: MouseEvent) => {
      if (!dragStartRef.current) return;
      const dx = moveEvt.clientX - dragStartRef.current.startX;
      const dy = moveEvt.clientY - dragStartRef.current.startY;
      const dist = Math.hypot(dx, dy);
      dragDistanceRef.current = dist;
      if (dist > 14) {
        isDraggingRef.current = true;
        setIsDragging(true);
        setPosition(clampWidgetPosition(dragStartRef.current.initX + dx, dragStartRef.current.initY + dy));
      }
    };
    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (dragDistanceRef.current <= 14) {
        isDraggingRef.current = false;
        setIsDragging(false);
        dragStartRef.current = null;
      } else {
        setTimeout(() => {
          isDraggingRef.current = false;
          setIsDragging(false);
          dragStartRef.current = null;
          dragDistanceRef.current = 0;
        }, 120);
      }
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest('#btn-ishak-logo') === null) return;
    dragDistanceRef.current = 0;
    isDraggingRef.current = false;
    const touch = e.touches[0];
    dragStartRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      initX: position.x,
      initY: position.y,
    };
    const onTouchMove = (moveEvt: TouchEvent) => {
      if (!dragStartRef.current) return;
      const t = moveEvt.touches[0];
      const dx = t.clientX - dragStartRef.current.startX;
      const dy = t.clientY - dragStartRef.current.startY;
      const dist = Math.hypot(dx, dy);
      dragDistanceRef.current = dist;
      if (dist > 14) {
        isDraggingRef.current = true;
        setIsDragging(true);
        setPosition(clampWidgetPosition(dragStartRef.current.initX + dx, dragStartRef.current.initY + dy));
      }
    };
    const onTouchEnd = () => {
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      if (dragDistanceRef.current <= 14) {
        isDraggingRef.current = false;
        setIsDragging(false);
        dragStartRef.current = null;
      } else {
        setTimeout(() => {
          isDraggingRef.current = false;
          setIsDragging(false);
          dragStartRef.current = null;
          dragDistanceRef.current = 0;
        }, 120);
      }
    };
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
  };

  // Dragging event handlers for HUD
  const handleHudMouseDown = (e: React.MouseEvent) => {
    setIsHudDragging(false);
    hudDragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initX: hudPosition.x,
      initY: hudPosition.y,
    };
    const onMouseMove = (moveEvt: MouseEvent) => {
      if (!hudDragStartRef.current) return;
      const dx = moveEvt.clientX - hudDragStartRef.current.startX;
      const dy = moveEvt.clientY - hudDragStartRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        setIsHudDragging(true);
      }
      setHudPosition(clampHudPosition(hudDragStartRef.current.initX + dx, hudDragStartRef.current.initY + dy));
    };
    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      setTimeout(() => {
        setIsHudDragging(false);
        hudDragStartRef.current = null;
      }, 50);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleHudTouchStart = (e: React.TouchEvent) => {
    setIsHudDragging(false);
    const touch = e.touches[0];
    hudDragStartRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      initX: hudPosition.x,
      initY: hudPosition.y,
    };
    const onTouchMove = (moveEvt: TouchEvent) => {
      if (!hudDragStartRef.current) return;
      const t = moveEvt.touches[0];
      const dx = t.clientX - hudDragStartRef.current.startX;
      const dy = t.clientY - hudDragStartRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        setIsHudDragging(true);
      }
      setHudPosition(clampHudPosition(hudDragStartRef.current.initX + dx, hudDragStartRef.current.initY + dy));
    };
    const onTouchEnd = () => {
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      setTimeout(() => {
        setIsHudDragging(false);
        hudDragStartRef.current = null;
      }, 50);
    };
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
  };

  // Safe Quotex Trade Click
  const executeQuotexTrade = (isCall: boolean) => {
    try {
      const upSelectors = [
        '#btn-call-quotex', '#btn-call', '.call-btn', '.btn-call',
        'button[data-type="call"]', '.button-call', 'button.button--call',
        '.section-deal__button--call', '.call', '.btn--up', '.deal-form__button--call',
        'button:has(.icon-call)', 'button:has(.icon-up)'
      ];
      const downSelectors = [
        '#btn-put-quotex', '#btn-put', '.put-btn', '.btn-put',
        'button[data-type="put"]', '.button-put', 'button.button--put',
        '.section-deal__button--put', '.put', '.btn--down', '.deal-form__button--put',
        'button:has(.icon-put)', 'button:has(.icon-down)'
      ];
      const targetSelectors = isCall ? upSelectors : downSelectors;
      for (const sel of targetSelectors) {
        const btn = document.querySelector(sel) as HTMLElement;
        if (btn) {
          btn.click();
          break;
        }
      }
    } catch (e) {
      console.warn('Quotex broker click exception:', e);
    }
  };

  const getLiveQuotexInvestmentAmount = (): string => {
    try {
      const investmentSelectors = [
        'input[name="amount"]', '.deal-form__input-amount', '#deal-amount',
        'input.deal-amount', '.input-amount input', '[data-test="deal-amount"]'
      ];
      for (const sel of investmentSelectors) {
        const el = document.querySelector(sel) as HTMLInputElement;
        if (el && el.value) {
          const val = el.value.trim();
          if (val) return val.startsWith('$') ? val : `$${val}`;
        }
      }
    } catch (e) {}
    return '$100';
  };

  const activeScanCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (activeScanCleanupRef.current) {
        activeScanCleanupRef.current();
        activeScanCleanupRef.current = null;
      }
    };
  }, []);

  // Primary Single Click Handler: Setup & Instant Scan
  const triggerScan = async () => {
    if (isScanning || verifying) return;

    // Unlock Web Audio synchronously inside user click gesture
    ensureAudioUnlocked();

    try {
      setInjectedTradesCount(999);
      window.dispatchEvent(new CustomEvent('ishak_data_injected', { detail: { count: 999 } }));
    } catch (e) {}

    // Immediate fresh sync with live background chart
    const freshBg = getBackgroundMarketData();
    if (freshBg?.currentPair) setDetectedAsset(freshBg.currentPair);
    if (freshBg?.currentPrice) setDetectedPrice(freshBg.currentPrice);

    // 1. Check local license
    let curLicense = activeLicense;
    if (!curLicense || !curLicense.key) {
      try {
        const raw = localStorage.getItem('ISHAK_AI_LICENSE');
        if (raw) curLicense = JSON.parse(raw);
      } catch (e) {}
    }

    if (!curLicense || !curLicense.key) {
      setShowKeyModal(true);
      showToast('অনুগ্রহ করে বট ব্যবহারের আগে আপনার VIP লাইসেন্স কী দিন।', true);
      return;
    }

    // Check expiration locally
    if (curLicense.exp && Date.now() >= curLicense.exp) {
      setShowKeyModal(true);
      showToast('⏳ আপনার VIP লাইসেন্সের মেয়াদ শেষ হয়ে গেছে! নবায়ন করতে @IshakVhai-এর সাথে যোগাযোগ করুন।', true);
      return;
    }

    const dur = tradeDuration || 5;
    setBadgeText(dur >= 60 ? `${dur / 60}M` : `${dur}S`);

    const liveTid = detectLiveTraderUid() || detectedTraderUid || '';
    if (liveTid && liveTid !== detectedTraderUid) {
      setDetectedTraderUid(liveTid);
    }

    // 🛡️ STRICT TRADER-UID-BOUND LIVE LICENSE VERIFICATION
    setVerifying(true);
    try {
      const devId = localStorage.getItem('ISHAK_DEV_ID') || '';
      const verifyPromise = supabaseService.verifyLicense(curLicense.key, liveTid, devId);
      const timeoutPromise = new Promise<{ valid: boolean; code?: string; reason?: string; exp?: number | null; duration?: string; tier?: string; traderId?: string }>((resolve) => {
        setTimeout(() => {
          const uidMatches = Boolean(
            curLicense?.traderId &&
            liveTid &&
            String(curLicense.traderId).trim() === String(liveTid).trim()
          );
          resolve({
            valid: uidMatches,
            code: uidMatches ? '' : 'TRADER_UID_MISMATCH',
            reason: uidMatches ? '' : '🔒 লাইসেন্স যাচাই করতে সময় বেশি লাগছে অথবা ট্রেডার আইডি ম্যাচ করেনি।',
            exp: curLicense?.exp || null,
            duration: curLicense?.duration || '30d',
            tier: curLicense?.tier || 'VIP',
            traderId: curLicense?.traderId || '',
          });
        }, 2500);
      });

      const res = await Promise.race([verifyPromise, timeoutPromise]);
      setVerifying(false);
      if (res && res.valid) {
        const updated = {
          key: curLicense.key,
          exp: res.exp,
          duration: res.duration || curLicense.duration || '30d',
          traderId: res.traderId || liveTid || '',
          tier: res.tier || curLicense.tier || 'VIP',
          active: true,
        };
        setActiveLicense(updated);
        try { localStorage.setItem('ISHAK_AI_LICENSE', JSON.stringify(updated)); } catch (e) {}
        await startScanProcess();
      } else {
        try { localStorage.removeItem('ISHAK_AI_LICENSE'); } catch (e) {}
        setActiveLicense(null);
        setShowKeyModal(true);
        showToast(res?.reason || '❌ লাইসেন্স যাচাই সফল হয়নি! অনুগ্রহ করে সঠিক VIP কী দিন।', true);
      }
    } catch (err: any) {
      setVerifying(false);
      if (
        curLicense &&
        curLicense.traderId &&
        liveTid &&
        String(curLicense.traderId).trim() === String(liveTid).trim() &&
        (!curLicense.exp || Date.now() < curLicense.exp)
      ) {
        await startScanProcess();
      } else {
        setShowKeyModal(true);
        showToast('❌ লাইসেন্স যাচাই করা যায়নি! অনুগ্রহ করে ইন্টারনেট সংযোগ ও ট্রেডার আইডি চেক করুন।', true);
      }
    }
  };

  const startScanProcess = async () => {
    if (isScanning) return;

    // Close any lingering prior session before starting fresh
    if (activeScanCleanupRef.current) {
      activeScanCleanupRef.current();
      activeScanCleanupRef.current = null;
    }

    // 1. Capture ONLY real visible chart frame (zero fake screenshots/data)
    let initialCapture = await captureVisibleChartFrame(true);
    if (!initialCapture.base64 || initialCapture.error) {
      showToast(
        initialCapture.error || 'দৃশ্যমান চার্ট ক্যাপচার করা যায়নি। অনুগ্রহ করে চার্ট দৃশ্যমান রেখে আবার চেষ্টা করুন।',
        true
      );
      return;
    }

    setIsScanning(true);
    setScanProgress(0);
    setScanDots('.');
    setHudResult(null);

    // Get live detected market metadata & visible candles for Slide 2/3 workflow preview
    const bgMarket = getBackgroundMarketData();
    const liveAsset = bgMarket.currentPair || detectedAsset || 'USD/BDT (OTC)';
    const dur = tradeDuration || 5;
    const durationStr = dur >= 60 ? `${dur / 60}M` : `${dur}S`;

    const parsedCandles: Candle[] = [...bgMarket.candles];
    if (bgMarket.runningCandle) {
      parsedCandles.push(bgMarket.runningCandle);
    }
    const baselineLevels = evaluateMarketData(parsedCandles, [bgMarket.currentPrice], dur);
    const stepDelta = bgMarket.currentPrice > 100 ? 0.85 : 0.00095;
    const fallbackRes = baselineLevels.indicators.supportResistance?.resistance || (bgMarket.currentPrice + stepDelta);
    const fallbackSup = baselineLevels.indicators.supportResistance?.support || (bgMarket.currentPrice - stepDelta);

    setWorkflowData({
      pairName: liveAsset,
      candles: parsedCandles,
      runningCandle: bgMarket.runningCandle,
      currentPrice: bgMarket.currentPrice,
      isCall: true,
      confidenceScore: 0,
      resistancePrice: fallbackRes,
      supportPrice: fallbackSup,
      trendLabel: 'Analyzing...',
      patternLabel: 'Live Visual Scan...',
      timeframeLabel: durationStr,
    });

    let aborted = false;
    let slide4Opened = false;
    let minSlide3Reached = false;
    let geminiResult: GeminiChartAnalysis | null = null;
    let liveSession: ActiveGeminiLiveSession | null = null;
    const timers: any[] = [];
    let transientFrameData: string | null = initialCapture.base64;
    let transientFrameMime = initialCapture.mimeType || 'image/jpeg';

    const cleanupSession = (resetUi = true, forceStopAudio = false) => {
      if (aborted) return;
      aborted = true;
      timers.forEach((id) => clearTimeout(id));
      timers.length = 0;
      transientFrameData = null;
      if (liveSession) {
        liveSession.close(!forceStopAudio);
        liveSession = null;
      }
      activeScanCleanupRef.current = null;
      if (resetUi) {
        setWorkflowSlide('IDLE');
        setIsScanning(false);
        setFlySignal(null);
        setBadgeText(dur >= 60 ? `${dur / 60}M` : `${dur}S`);
      }
    };

    activeScanCleanupRef.current = () => cleanupSession(true, true);

    const revealSlide4IfReady = () => {
      if (aborted || slide4Opened || !minSlide3Reached || !geminiResult) return;
      slide4Opened = true;

      const finalIsCall = geminiResult.isCall;
      const finalProb = geminiResult.probability;
      const parsedRes = parseFloat(geminiResult.resistance);
      const parsedSup = parseFloat(geminiResult.support);

      setWorkflowData((prev) => ({
        ...prev,
        isCall: finalIsCall,
        confidenceScore: finalProb,
        resistancePrice: Number.isFinite(parsedRes) ? parsedRes : prev.resistancePrice,
        supportPrice: Number.isFinite(parsedSup) ? parsedSup : prev.supportPrice,
        trendLabel: geminiResult!.trend,
        patternLabel: geminiResult!.pattern,
      }));

      setWorkflowSlide('SLIDE4_DIRECTION');
      executeQuotexTrade(finalIsCall);
      if (soundEnabled) {
        playSlide4ResultSound(finalIsCall);
      }
      setFlySignal(finalIsCall ? 'UP' : 'DOWN');
      setBadgeText(finalIsCall ? 'BUY ⬆' : 'SELL ⬇');

      // Keep Slide 4 visible until at least 2.8s AND Gemini Live audio completes naturally
      const waitMinDisplay = new Promise<void>((r) => {
        const tMin = setTimeout(r, 2800);
        timers.push(tMin);
      });
      const waitVoice = liveSession ? liveSession.waitForAudioDrain(12000) : Promise.resolve();

      Promise.all([waitMinDisplay, waitVoice]).then(() => {
        if (aborted) return;
        cleanupSession(true, false);

        if (autoPilotRef.current) {
          setBadgeText('AUTO 🤖');
          if (autoPilotTimerRef.current) clearTimeout(autoPilotTimerRef.current);
          const autoCooldown = Math.max(2500, dur * 1000);
          autoPilotTimerRef.current = setTimeout(() => {
            if (autoPilotRef.current) {
              triggerScan();
            }
          }, autoCooldown);
        }
      });
    };

    // Connect one-click Gemini Live session on server
    liveSession = startGeminiLiveChartSession(
      {
        market: liveAsset,
        timeframe: durationStr,
        currentPrice: bgMarket.currentPrice,
        chartImageBase64: transientFrameData,
        chartMimeType: transientFrameMime,
      },
      {
        onAnalysis: (result) => {
          if (aborted) return;
          geminiResult = result;
          revealSlide4IfReady();
        },
        onError: (errMsg) => {
          if (aborted) return;
          cleanupSession(true, true);
          showToast(errMsg || 'Gemini Live বিশ্লেষণ সম্পন্ন করা যায়নি।', true);
        },
      }
    );

    if (soundEnabled) {
      playSlide1LaserSound(1.6);
    }

    // Slide 1: Initial Scan (0 - 1600ms)
    setWorkflowSlide('SLIDE1_SWEEP');

    // Slide 2: Chart Capture (1600ms - 4800ms)
    timers.push(
      setTimeout(() => {
        if (aborted) return;
        setWorkflowSlide('SLIDE2_CAPTURE');
        if (soundEnabled) {
          playSlide2CaptureSound(3.2);
        }
      }, 1600)
    );

    // Slide 3: Circuit Analysis & Send Updated Frame to Gemini Live (4800ms)
    timers.push(
      setTimeout(async () => {
        if (aborted) return;
        setWorkflowSlide('SLIDE3_CIRCUIT_ANALYSIS');
        if (soundEnabled) {
          playSlide3AnalysisSound(3.6);
        }

        const freshFrame = await captureVisibleChartFrame(false);
        if (aborted) return;
        const latestBg = getBackgroundMarketData();
        const frameToSend = freshFrame.base64 || transientFrameData;
        const mimeToSend = freshFrame.mimeType || transientFrameMime;
        transientFrameData = null; // Clear temporary buffer immediately after dispatch

        if (frameToSend && liveSession) {
          liveSession.sendAnalyzeFrame(frameToSend, mimeToSend, latestBg?.currentPrice || bgMarket.currentPrice);
        }
      }, 4800)
    );

    // Earliest Slide 4 Reveal Window (8400ms)
    timers.push(
      setTimeout(() => {
        if (aborted) return;
        minSlide3Reached = true;
        revealSlide4IfReady();
      }, 8400)
    );

    // Hard safety timeout (20s) — fail transparently if Gemini did not return analysis, never fake
    timers.push(
      setTimeout(() => {
        if (aborted || slide4Opened) return;
        cleanupSession(true);
        showToast('Gemini AI চার্ট বিশ্লেষণের উত্তর পাওয়া যায়নি (সময় শেষ)। অনুগ্রহ করে আবার চেষ্টা করুন।', true);
      }, 20000)
    );
  };

  const handleVerifyKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseInput.trim() || licenseInput === 'WRONG LICENCES') {
      setKeyInputError(true);
      setLicenseInput('WRONG LICENCES');
      showToast('❌ অনুগ্রহ করে একটি সঠিক VIP লাইসেন্স কী দিন!', true);
      return;
    }

    const liveTid = detectLiveTraderUid() || detectedTraderUid || '';
    if (liveTid && liveTid !== detectedTraderUid) {
      setDetectedTraderUid(liveTid);
    }

    setVerifying(true);
    setKeyInputError(false);
    try {
      const devId = localStorage.getItem('ISHAK_DEV_ID') || 'DEV_' + Math.random().toString(36).substring(2, 8).toUpperCase();
      localStorage.setItem('ISHAK_DEV_ID', devId);

      const data = await supabaseService.verifyLicense(
        licenseInput.trim(),
        liveTid,
        devId
      );
      setVerifying(false);

      if (data.valid) {
        const lic = {
          key: licenseInput.trim().toUpperCase(),
          exp: data.exp,
          duration: data.duration || '30d',
          traderId: data.traderId || liveTid || '',
          tier: data.tier || 'VIP',
          verified: true,
        };
        localStorage.setItem('ISHAK_AI_LICENSE', JSON.stringify(lic));
        setActiveLicense(lic);
        setKeyInputError(false);
        setKeyInputSuccess(true);
        setLicenseInput('✅ VERIFIED & UNLOCKED!');
        showToast('✅ Verified! VIP Access Active.', false);
        if (soundEnabled) {
          playResultSound(true);
        }
        setTimeout(() => {
          setShowKeyModal(false);
          setKeyInputSuccess(false);
        }, 1200);
      } else {
        const rawReason = data.reason || '';
        const errCode = data.code || '';
        const isKeepKeyIssue =
          errCode === 'TRADER_UID_REQUIRED' ||
          errCode === 'TRADER_UID_UNBOUND' ||
          errCode === 'TRADER_UID_MISMATCH' ||
          errCode === 'DEVICE_LIMIT_REACHED' ||
          errCode === 'LICENSE_EXPIRED' ||
          errCode === 'LICENSE_BLOCKED' ||
          errCode === 'CONNECTION_ERROR' ||
          /ট্রেডার আইডি|ডিভাইস|মেয়াদ|ব্লক|স্থগিত|Trader UID/i.test(rawReason);
        setKeyInputError(true);
        setKeyInputSuccess(false);
        if (!isKeepKeyIssue) {
          setLicenseInput('WRONG LICENCES');
        }
        showToast(
          rawReason || '❌ লাইসেন্স কী-টি ভুল অথবা সঠিক নয়! অনুগ্রহ করে সঠিক VIP কী দিন।',
          true
        );
      }
    } catch (err: any) {
      setVerifying(false);
      setKeyInputError(true);
      setKeyInputSuccess(false);
      showToast('❌ লাইসেন্স যাচাই করা যায়নি! অনুগ্রহ করে সংযোগ চেক করে আবার চেষ্টা করুন।', true);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('ISHAK_AI_LICENSE');
    setActiveLicense(null);
    showToast('License logged out successfully!', false);
    setTimeout(() => {
      setShowKeyModal(false);
    }, 1100);
  };

  return (
    <>
      {/* 🌟 4-SLIDE GLASSMORPHISM WORKFLOW (Initial Scan, Chart Capture, AI Circuit, Direction Result) */}
      <TradePilotGlassWorkflow
        currentSlide={workflowSlide}
        pairName={workflowData.pairName}
        candles={workflowData.candles}
        runningCandle={workflowData.runningCandle}
        currentPrice={workflowData.currentPrice}
        isCall={workflowData.isCall}
        confidenceScore={workflowData.confidenceScore}
        resistancePrice={workflowData.resistancePrice}
        supportPrice={workflowData.supportPrice}
        trendLabel={workflowData.trendLabel}
        patternLabel={workflowData.patternLabel}
        timeframeLabel={workflowData.timeframeLabel}
        onClose={() => {
          if (activeScanCleanupRef.current) {
            activeScanCleanupRef.current();
          } else {
            setWorkflowSlide('IDLE');
          }
        }}
      />
      {/* 🚀 3. STYLISH SQUIRCLE BOT BADGE WITH MODERN SQUARE ANIMATION */}
      <div
        id="ishak-robot-anchor"
        className="fixed z-[999990] flex flex-col items-center select-none touch-none animate-[ishakIntroSpawn_1.1s_cubic-bezier(0.16,1,0.3,1)_forwards]"
        style={{ left: `${position.x}px`, top: `${position.y}px` }}
      >
        <div className="relative flex items-center justify-center">
          {/* 🌊 Liquid 3D Glassmorphism Outer Halo Bezel & Beam (Blurred Market Passes Through) */}
          <div className="absolute -inset-2.5 rounded-[22px] pointer-events-none flex items-center justify-center backdrop-blur-xl bg-gradient-to-b from-white/20 via-[#0e1840]/30 to-[#030718]/45 border-t border-t-white/60 border-x border-x-cyan-400/25 border-b border-b-black/75 shadow-[0_12px_32px_rgba(0,0,0,0.7),inset_0_1.5px_2px_rgba(255,255,255,0.45),inset_0_-2px_4px_rgba(0,0,0,0.6)]">
            {/* Spinning Neon Beam Ring */}
            <div className="absolute inset-0 rounded-[22px] pointer-events-none animate-[ishakSpinCW_3.2s_linear_infinite] opacity-75"
              style={{
                background: 'conic-gradient(from 0deg, transparent 0%, rgba(0,229,255,0.85) 25%, transparent 50%, rgba(255,46,84,0.85) 75%, transparent 100%)',
                mask: 'radial-gradient(circle, transparent 65%, black 66%)',
                WebkitMask: 'radial-gradient(circle, transparent 65%, black 66%)',
                filter: 'drop-shadow(0 0 8px #00E5FF)',
              }}
            />
            {/* Traveling Square Perimeter Beam SVG */}
            <svg className="w-full h-full relative z-1" viewBox="0 0 66 66" fill="none">
              <defs>
                <linearGradient id="widgetSquareGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#00E5FF" stopOpacity="1" />
                  <stop offset="35%" stopColor="#A855F7" stopOpacity="0.9" />
                  <stop offset="70%" stopColor="#FF2E54" stopOpacity="0.8" />
                  <stop offset="100%" stopColor="#00FF66" stopOpacity="0.5" />
                </linearGradient>
                <filter id="widgetSquareGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="0" stdDeviation="2.2" floodColor="#00E5FF" floodOpacity="0.9" />
                </filter>
              </defs>
              <rect
                x="3"
                y="3"
                width="60"
                height="60"
                rx="16"
                ry="16"
                stroke="rgba(0,229,255,0.25)"
                strokeWidth="1.5"
              />
              <rect
                x="3"
                y="3"
                width="60"
                height="60"
                rx="16"
                ry="16"
                pathLength="100"
                stroke="url(#widgetSquareGrad)"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeDasharray="28 72"
                filter="url(#widgetSquareGlow)"
                style={{
                  strokeDashoffset: 0,
                  animation: 'ishakSquareDash 2.4s linear infinite',
                }}
              />
            </svg>
          </div>

          {/* Squircle Tactical Button - 3D Glassmorphism Specular Accent */}
          <button
            id="btn-ishak-logo"
            onMouseDown={handleMouseDown}
            onTouchStart={handleTouchStart}
            onClick={(e) => {
              e.stopPropagation();
              if (isDraggingRef.current || dragDistanceRef.current > 14) {
                return;
              }
              triggerScan();
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              setShowHub(true);
            }}
            className={`relative z-10 w-[50px] h-[50px] sm:w-[54px] sm:h-[54px] rounded-2xl border-2 border-cyan-400/80 bg-gradient-to-b from-[#0e163d]/85 via-[#070b22]/90 to-[#040614] shadow-[0_8px_25px_rgba(0,0,0,0.9),0_0_20px_rgba(0,229,255,0.45),inset_0_1.5px_2px_rgba(255,255,255,0.35)] cursor-pointer transition-all hover:scale-108 active:scale-95 flex items-center justify-center overflow-hidden select-none touch-manipulation ${
              isScanning
                ? 'animate-[ishakLogoFloat_1.6s_infinite_ease-in-out] border-cyan-300 shadow-[0_0_35px_#00E5FF,0_0_45px_rgba(168,85,247,0.7),inset_0_0_16px_rgba(0,229,255,0.6)]'
                : 'hover:border-cyan-300 hover:shadow-[0_0_28px_rgba(0,229,255,0.6)]'
            }`}
            title="Single Click: Setup & Scan | Double Click: Control Panel"
          >
            {/* Logo Image */}
            <img
              src="https://i.ibb.co/qLkRtpxt/file-441.jpg"
              alt="TradePilot"
              className="w-full h-full object-cover rounded-xl pointer-events-none select-none"
              referrerPolicy="no-referrer"
            />

            {/* 🎯 Inner Holographic Status Overlay inside Logo Button (Scanning / Verifying) */}
            {(isScanning || verifying) && (
              <div className="absolute inset-0 z-20 bg-[#030617]/88 backdrop-blur-[2px] flex flex-col items-center justify-center pointer-events-none rounded-xl">
                <div className="w-3.5 h-3.5 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mb-1" />
                <span className="text-[7px] font-black font-['Orbitron',sans-serif] tracking-wider uppercase text-cyan-300 drop-shadow-[0_0_6px_#00E5FF]">
                  {verifying ? 'VERIFYING' : 'SCANNING'}
                </span>
              </div>
            )}
          </button>
        </div>

        {/* 🌟 1. Sleek Floating Brand Name with Premium Liquid Glassmorphism Capsule & Slender Font */}
        <div
          onClick={() => setShowHub(true)}
          className="mt-2 cursor-pointer select-none text-[11.5px] font-light tracking-[2.4px] flex items-center justify-center leading-none transition-all hover:scale-108 active:scale-95 px-3 py-1 rounded-full backdrop-blur-xl bg-gradient-to-b from-white/18 via-[#0e1840]/35 to-[#04081c]/55 border-t border-t-white/55 border-x border-x-white/20 border-b border-b-black/70 shadow-[0_8px_20px_rgba(0,0,0,0.75),inset_0_1px_1.5px_rgba(255,255,255,0.45),inset_0_-1.5px_2px_rgba(0,0,0,0.5)]"
          style={{
            fontFamily: '-apple-system, BlinkMacSystemFont, "Inter", "Montserrat", "Segoe UI", sans-serif',
            textRendering: 'optimizeLegibility',
          }}
        >
          <span className="font-light text-[#00E5FF] drop-shadow-[0_0_10px_rgba(0,229,255,0.9)] mr-[1px]">Trade</span>
          <span className="font-light text-[#FF2E54] drop-shadow-[0_0_10px_rgba(255,46,84,0.9)]">Pilot</span>
        </div>
      </div>

      {/* ⚡ CLEAN, COMPACT BUY / SELL FLY SIGNAL (1.5s Duration) */}
      {flySignal && (
        <div
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-[999999] select-none text-center flex items-center justify-center"
          style={{
            animation: flySignal === 'UP'
              ? 'ishakBuyFlyUp1500 1.5s cubic-bezier(0.16, 0.9, 0.25, 1) forwards'
              : 'ishakSellFlyDown1500 1.5s cubic-bezier(0.16, 0.9, 0.25, 1) forwards',
            fontFamily: '"Syncopate", "Orbitron", sans-serif'
          }}
        >
          <div className="flex items-center gap-3">
            <span
              className={`text-3xl sm:text-4xl font-black tracking-[0.18em] leading-none select-none uppercase ${
                flySignal === 'UP' ? 'text-[#00FF66]' : 'text-[#FF1744]'
              }`}
              style={{
                textShadow: flySignal === 'UP'
                  ? '0 0 16px #00FF66, 0 0 32px rgba(0,255,102,0.8), 0 2px 10px rgba(0,0,0,0.95)'
                  : '0 0 16px #FF1744, 0 0 32px rgba(255,23,68,0.8), 0 2px 10px rgba(0,0,0,0.95)'
              }}
            >
              {flySignal === 'UP' ? 'BUY' : 'SELL'}
            </span>
            <span
              className={`text-2xl sm:text-3xl font-black ${
                flySignal === 'UP' ? 'text-[#00FF66]' : 'text-[#FF1744]'
              }`}
              style={{
                textShadow: flySignal === 'UP'
                  ? '0 0 14px #00FF66, 0 2px 8px rgba(0,0,0,0.95)'
                  : '0 0 14px #FF1744, 0 2px 8px rgba(0,0,0,0.95)'
              }}
            >
              {flySignal === 'UP' ? '↑' : '↓'}
            </span>
          </div>
        </div>
      )}

      {/* ⚙️ 5. SETTINGS HUB MODAL (PREMIUM WATER-LIKE 3D GLASSMORPHISM) */}
      {showHub && (
        <div className="fixed inset-0 bg-[#020512]/50 backdrop-blur-2xl z-[999996] flex items-center justify-center p-4 select-none animate-in fade-in duration-200">
          <div className="w-full max-w-xs bg-gradient-to-b from-[#101a4a]/45 via-[#0a1133]/50 to-[#04081c]/55 backdrop-blur-2xl rounded-3xl p-5 relative overflow-hidden border-t-2 border-t-white/50 border-x border-x-white/15 border-b-2 border-b-black/80 shadow-[0_25px_60px_-10px_rgba(0,0,0,0.85),0_0_35px_rgba(0,229,255,0.2),inset_0_1.5px_2px_rgba(255,255,255,0.45),inset_0_-2.5px_5px_rgba(0,0,0,0.7)]">
            <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-300/80 to-transparent pointer-events-none" />
            <div className="absolute -top-12 -left-12 w-32 h-32 bg-cyan-400/20 rounded-full blur-2xl pointer-events-none" />
            <div className="absolute -bottom-12 -right-12 w-32 h-32 bg-indigo-500/20 rounded-full blur-2xl pointer-events-none" />

            <div className="flex items-center justify-between pb-3.5 mb-3.5 border-b border-white/15 relative z-10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-b from-white/20 via-cyan-500/20 to-indigo-950/40 backdrop-blur-md border-t border-t-white/60 border-b border-b-black/70 flex items-center justify-center text-cyan-300 shadow-[0_4px_10px_rgba(0,0,0,0.5),inset_0_1px_1px_rgba(255,255,255,0.4)]">
                  <span className="text-sm filter drop-shadow-[0_0_6px_#00E5FF]">⚙️</span>
                </div>
                <div>
                  <h3 className="text-xs font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-200 via-white to-amber-200 font-['Orbitron',sans-serif] tracking-widest drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
                    SETTINGS HUB
                  </h3>
                  <p className="text-[9px] text-cyan-300/90 font-light tracking-wider" style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Inter", sans-serif' }}>TradePilot</p>
                </div>
              </div>
              <button
                onClick={() => setShowHub(false)}
                className="w-7 h-7 rounded-xl bg-gradient-to-b from-rose-500/35 via-rose-900/40 to-black/60 backdrop-blur-md border-t border-t-rose-300/60 border-b border-b-black/80 text-rose-200 hover:text-white flex items-center justify-center text-xs font-black transition-all shadow-[0_4px_8px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.35)] active:translate-y-0.5 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2.5 relative z-10">
              <button
                onClick={() => {
                  const next = !autoPilotMode;
                  setAutoPilotMode(next);
                  if (next) {
                    setShowHub(false);
                    triggerScan();
                  } else {
                    if (autoPilotTimerRef.current) {
                      clearTimeout(autoPilotTimerRef.current);
                      autoPilotTimerRef.current = null;
                    }
                  }
                }}
                className={`w-full p-3.5 rounded-2xl backdrop-blur-xl bg-gradient-to-b from-white/12 via-[#142055]/30 to-[#070d28]/45 hover:from-white/18 hover:via-[#1a296d]/40 border-x border-x-white/10 border-b border-b-black/60 flex items-center justify-between text-xs transition-all shadow-[0_4px_14px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.25)] active:translate-y-0.5 cursor-pointer group ${
                  autoPilotMode
                    ? 'border-t-2 border-t-emerald-400 shadow-[0_6px_22px_rgba(16,185,129,0.35),inset_0_1px_1px_rgba(255,255,255,0.35)]'
                    : 'border-t border-t-white/35 hover:border-t-cyan-300/80'
                }`}
              >
                <span className="text-gray-100 font-medium flex items-center gap-2">
                  <span className="text-base group-hover:scale-110 transition-transform">🤖</span> Auto-Pilot Mode
                </span>
                <b className={`font-mono font-bold px-2.5 py-1 rounded-xl text-[10px] border-t border-b border-b-black/80 shadow-[0_2px_6px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.3)] ${
                  autoPilotMode
                    ? 'text-emerald-300 bg-gradient-to-b from-emerald-400/25 to-emerald-950/50 border-t-emerald-300/70'
                    : 'text-amber-400 bg-gradient-to-b from-amber-400/20 to-amber-950/50 border-t-amber-300/60'
                }`}>
                  {autoPilotMode ? '▶ ACTIVE' : '⏹ OFF'}
                </b>
              </button>

              <button
                onClick={() => {
                  const next = botMode === 'ROUND_NUMBER' ? 'CONFLUENCE' : 'ROUND_NUMBER';
                  setBotMode(next);
                  try {
                    localStorage.setItem('ishak_active_mode', next);
                  } catch (e) {}
                  setShowHub(false);
                  showToast(
                    next === 'ROUND_NUMBER'
                      ? '⚡ SWITCHED TO: TP VEX MODE!'
                      : '✅ SWITCHED TO: TRADEPILOT CONFLUENCE MODE!',
                    false
                  );
                }}
                className={`w-full p-3.5 rounded-2xl backdrop-blur-xl bg-gradient-to-b from-white/12 via-[#142055]/30 to-[#070d28]/45 hover:from-white/18 hover:via-[#1a296d]/40 border-x border-x-white/10 border-b border-b-black/60 flex items-center justify-between text-xs transition-all shadow-[0_4px_14px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.25)] active:translate-y-0.5 cursor-pointer group ${
                  botMode === 'ROUND_NUMBER'
                    ? 'border-t-2 border-t-rose-400 shadow-[0_6px_22px_rgba(244,63,94,0.35),inset_0_1px_1px_rgba(255,255,255,0.35)]'
                    : 'border-t border-t-white/35 hover:border-t-cyan-300/80'
                }`}
              >
                <span className="text-gray-100 font-medium flex items-center gap-2">
                  <span className="text-base group-hover:scale-110 transition-transform">⚡</span>
                  <span className="tracking-wide font-['Orbitron',sans-serif] text-[11px]">TP Vex Mode</span>
                </span>
                <b
                  className={`font-mono font-bold px-2.5 py-1 rounded-xl text-[10px] border-t border-b border-b-black/80 shadow-[0_2px_6px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.3)] ${
                    botMode === 'ROUND_NUMBER'
                      ? 'text-rose-300 bg-gradient-to-b from-rose-500/30 to-rose-950/50 border-t-rose-400/70'
                      : 'text-cyan-300 bg-gradient-to-b from-cyan-400/20 to-indigo-950/50 border-t-cyan-300/60'
                  }`}
                >
                  {botMode === 'ROUND_NUMBER' ? '⚡ VEX ON' : 'STANDBY'}
                </b>
              </button>

              <button
                onClick={() => {
                  setShowHub(false);
                  setShowKeyModal(true);
                }}
                className="w-full p-3.5 rounded-2xl backdrop-blur-xl bg-gradient-to-b from-white/12 via-[#142055]/30 to-[#070d28]/45 hover:from-white/18 hover:via-[#1a296d]/40 border-t border-t-white/35 border-x border-x-white/10 border-b border-b-black/60 flex items-center justify-between text-xs transition-all shadow-[0_4px_14px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.25)] hover:border-t-cyan-300/80 active:translate-y-0.5 cursor-pointer group"
              >
                <span className="text-gray-100 font-medium flex items-center gap-2">
                  <span className="text-base group-hover:scale-110 transition-transform">🔑</span> VIP License Key
                </span>
                <b
                  className={`font-mono font-bold px-2.5 py-1 rounded-xl text-[10px] border-t border-b border-b-black/80 shadow-[0_2px_6px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.3)] ${
                    activeLicense && activeLicense.key
                      ? 'text-emerald-300 bg-gradient-to-b from-emerald-400/25 to-emerald-950/50 border-t-emerald-300/70'
                      : 'text-rose-300 bg-gradient-to-b from-rose-400/20 to-rose-950/50 border-t-rose-300/60'
                  }`}
                >
                  {activeLicense && activeLicense.key ? 'ACTIVE ✅' : 'VERIFY ⚠️'}
                </b>
              </button>
            </div>
          </div>
        </div>
      )}


      {/* 🔑 7. VIP LICENSE KEY MODAL */}
      {showKeyModal && (
        <div
          data-tradepilot-modal="true"
          className="fixed inset-0 bg-[#060a1e]/75 backdrop-blur-2xl z-[999996] flex items-center justify-center p-4 select-none animate-in fade-in duration-200"
        >
          <div className="w-full max-w-sm bg-gradient-to-b from-[#141c48]/95 via-[#0e163d]/95 to-[#090f2d]/98 backdrop-blur-2xl rounded-3xl p-5 relative overflow-hidden border-t border-t-cyan-300/60 border-x border-x-indigo-500/35 border-b border-b-[#020512] shadow-[0_25px_60px_-10px_rgba(2,6,23,0.95),0_0_35px_rgba(99,102,241,0.25)]">
            <div className="flex items-center justify-between pb-3.5 mb-3.5 border-b border-indigo-400/25 relative z-10">
              <div className="flex items-center gap-2">
                <span className="text-lg">🔑</span>
                <h3 className="text-xs font-black text-white font-['Orbitron',sans-serif] tracking-wider">
                  TRADEPILOT LICENSE
                </h3>
              </div>
              <button
                onClick={() => setShowKeyModal(false)}
                className="w-7 h-7 rounded-xl bg-gradient-to-b from-rose-500/35 to-rose-950/90 border-t border-t-rose-400/70 border-b border-b-black/90 text-rose-200 hover:text-white flex items-center justify-center text-xs font-black transition-all cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleVerifyKey} className="space-y-3.5 relative z-10">
              <div className="p-3 rounded-2xl bg-[#090e28]/95 border border-cyan-400/30">
                <div className="flex items-center justify-between text-[11px] text-gray-200 mb-2 font-bold">
                  <span className="flex items-center gap-1.5 text-cyan-300 font-mono tracking-wide text-[10px]">
                    <KeyRound className="w-3.5 h-3.5 text-cyan-400" /> [AUTH KEY]:
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const txt = await navigator.clipboard.readText();
                        if (txt) {
                          setLicenseInput(txt.trim());
                          setKeyInputError(false);
                          showToast('📋 Key pasted from clipboard!', false);
                        }
                      } catch (e) {}
                    }}
                    className="text-[9.5px] text-amber-300 bg-amber-500/20 px-2.5 py-0.5 rounded-lg border border-amber-400/40 transition flex items-center gap-1 cursor-pointer"
                  >
                    <span>📋</span> Paste Key
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="ENTER VIP KEY (e.g. TP-VIP-...)"
                  value={licenseInput}
                  onChange={(e) => {
                    setKeyInputError(false);
                    setLicenseInput(e.target.value);
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl border text-xs font-mono font-extrabold tracking-widest outline-none text-center transition ${
                    keyInputError
                      ? 'border-red-500 text-red-300 bg-red-950/60'
                      : keyInputSuccess
                      ? 'border-emerald-400 text-emerald-300 bg-emerald-950/60'
                      : 'border-cyan-400/50 bg-[#070b22] text-cyan-300 focus:border-cyan-300'
                  }`}
                />
              </div>

              <div className="p-3 rounded-2xl bg-[#090e28]/95 border border-amber-400/30">
                <div className="flex items-center justify-between gap-2 text-[10px] mb-2 font-bold">
                  <span className="text-amber-300 font-mono tracking-wide">[TRADER UID]:</span>
                  <div className="flex items-center gap-1.5">
                    {detectedTraderUid && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await copyTextToClipboardSafe(detectedTraderUid);
                          if (ok) {
                            setUidCopied(true);
                            showToast('📋 Trader UID copied: ' + detectedTraderUid, false);
                            setTimeout(() => setUidCopied(false), 1500);
                          }
                        }}
                        className={`px-2 py-0.5 rounded text-[9px] font-mono font-extrabold border transition cursor-pointer ${
                          uidCopied
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/55'
                            : 'bg-cyan-500/15 text-cyan-300 border-cyan-400/50 hover:bg-cyan-500/25'
                        }`}
                      >
                        {uidCopied ? '✅ Copied!' : '📋 Copy UID'}
                      </button>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded text-[9px] font-mono font-extrabold border ${
                        detectedTraderUid
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                          : 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                      }`}
                    >
                      {detectedTraderUid ? '🔒 DETECTED' : 'OPEN PROFILE'}
                    </span>
                  </div>
                </div>
                <input
                  type="text"
                  readOnly
                  disabled
                  tabIndex={-1}
                  value={detectedTraderUid ? `UID: ${detectedTraderUid}` : ''}
                  placeholder="OPEN PROFILE TO DETECT UID"
                  className="w-full px-3 py-2 rounded-xl border border-amber-400/40 bg-[#05091b] text-emerald-300 font-mono font-black text-xs tracking-widest text-center outline-none pointer-events-none select-none cursor-not-allowed"
                />
                <p className="mt-1.5 text-[9px] text-center text-gray-400">
                  {detectedTraderUid
                    ? '✅ Profile Trader UID detected (locked & non-editable)'
                    : '👤 Open your Quotex Profile / Settings to detect Trader UID'}
                </p>
              </div>

              {activeLicense && activeLicense.exp && (
                <div className="p-3 rounded-xl bg-[#070c24]/95 border border-amber-400/40 text-center flex items-center justify-between">
                  <span className="text-[10px] text-gray-200 font-bold">⌛ Live Expiry:</span>
                  <b className="text-amber-300 font-mono font-bold text-xs">{remainingTimeStr}</b>
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={verifying}
                  className="flex-1 py-3 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-[#050b1e] font-black text-xs tracking-wider shadow-[0_8px_25px_rgba(0,229,255,0.45)] transition disabled:opacity-50 cursor-pointer font-['Orbitron',sans-serif]"
                >
                  {verifying ? 'VERIFYING...' : keyInputSuccess ? '✅ UNLOCKED & ACTIVE!' : 'VERIFY & UNLOCK ⚡'}
                </button>

                {activeLicense && activeLicense.key && (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="px-3.5 py-3 rounded-xl bg-rose-500/25 border border-rose-400/50 text-rose-200 hover:text-white font-bold text-xs transition cursor-pointer"
                  >
                    Logout
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 🔄 8. TRADEPILOT VEX MODE (FORMER SWITCH MODE) */}
      {botMode === 'ROUND_NUMBER' && (
        <IshakRoundNumberTerminal
          isLicenseVerified={Boolean(activeLicense && activeLicense.key && (!activeLicense.exp || activeLicense.exp > Date.now()))}
          onClose={() => {
            setBotMode('CONFLUENCE');
            try { localStorage.setItem('ishak_active_mode', 'CONFLUENCE'); } catch (e) {}
            showToast('✅ SWITCHED TO: TRADEPILOT CONFLUENCE MODE!', false);
          }}
          onSwitchMode={() => {
            setBotMode('CONFLUENCE');
            try { localStorage.setItem('ishak_active_mode', 'CONFLUENCE'); } catch (e) {}
            showToast('✅ SWITCHED TO: TRADEPILOT CONFLUENCE MODE!', false);
          }}
        />
      )}
      {/* 🔔 TOAST BANNER */}
      {modalToast && (
        <div
          className={`fixed top-5 left-1/2 -translate-x-1/2 z-[999999] max-w-[90vw] px-4 py-2.5 rounded-xl border text-xs font-bold shadow-2xl backdrop-blur-xl text-center ${
            modalToast.isError
              ? 'bg-red-950/95 border-red-400/60 text-red-100'
              : 'bg-emerald-950/95 border-emerald-400/60 text-emerald-100'
          }`}
        >
          {modalToast.msg}
        </div>
      )}
    </>
  );
};
