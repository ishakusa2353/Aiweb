import {
  createGeminiLiveAudioPlayer,
  type GeminiLiveAudioPlayer,
} from './audio';

export interface GeminiChartAnalysis {
  direction: 'CALL' | 'PUT';
  isCall: boolean;
  probability: number;
  trend: string;
  pattern: string;
  support: string;
  resistance: string;
}

export interface CapturedChartFrame {
  base64?: string;
  mimeType?: string;
  error?: string;
}

function isInsideTradePilotUi(el: Element | null): boolean {
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(
    el.closest('#ishak-robot-anchor') ||
      el.closest('#ishak-workflow-modal') ||
      el.closest('.wf-modal-container') ||
      el.closest('.ishak-dialog-modal') ||
      el.closest('#k-modal') ||
      el.closest('[data-tradepilot-modal="true"]')
  );
}

function hasCanvasVisiblePixels(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  try {
    const stepX = Math.max(16, Math.floor(w / 10));
    const stepY = Math.max(16, Math.floor(h / 8));
    let nonBgCount = 0;
    for (let x = stepX; x < w - 8; x += stepX) {
      for (let y = stepY; y < h - 8; y += stepY) {
        const d = ctx.getImageData(x, y, 1, 1).data;
        const r = d[0], g = d[1], b = d[2], a = d[3];
        if (a > 30 && (Math.abs(r - 7) > 10 || Math.abs(g - 13) > 12 || Math.abs(b - 36) > 16)) {
          nonBgCount++;
          if (nonBgCount >= 3) return true;
        }
      }
    }
  } catch {
    return false;
  }
  return false;
}

function getCanvasPaintOrderScore(el: HTMLCanvasElement, domIdx: number): number {
  let z = 0;
  try {
    const cs = window.getComputedStyle(el);
    const parsedZ = parseInt(cs.zIndex || '0', 10);
    if (Number.isFinite(parsedZ)) z = parsedZ;
  } catch {}
  return z * 10000 + domIdx;
}

function findBrokerChartCanvases(): HTMLCanvasElement[] {
  const candidates = document.querySelectorAll(
    '.section-deal__chart canvas, .chart-container canvas, [class*="trading-chart"] canvas, [class*="chart-"] canvas, #chart canvas, main canvas, canvas'
  );
  const valid: { canvas: HTMLCanvasElement; area: number; w: number; h: number; order: number }[] = [];
  const seen = new Set<HTMLCanvasElement>();
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i] as HTMLCanvasElement;
    if (seen.has(c) || isInsideTradePilotUi(c)) continue;
    seen.add(c);
    const rect = c.getBoundingClientRect();
    if (rect.width < 100 || rect.height < 70) continue;
    if (rect.width <= 75 && rect.height >= 65) continue;
    if (rect.height <= 40 && rect.width >= 80) continue;
    valid.push({
      canvas: c,
      area: rect.width * rect.height,
      w: rect.width,
      h: rect.height,
      order: getCanvasPaintOrderScore(c, i),
    });
  }
  if (valid.length === 0) return [];
  valid.sort((a, b) => b.area - a.area);
  const primary = valid[0];
  const layers = valid.filter((v) => v.w >= primary.w * 0.5 && v.h >= primary.h * 0.5);
  layers.sort((a, b) => a.order - b.order);
  const result = layers.map((l) => l.canvas);
  for (const v of valid) {
    if (result.indexOf(v.canvas) === -1) result.push(v.canvas);
  }
  return result;
}

function captureFromVisibleBrokerCanvas(): CapturedChartFrame | null {
  try {
    const layers = findBrokerChartCanvases();
    if (layers.length === 0) return null;

    const out = document.createElement('canvas');
    out.width = 640;
    out.height = 360;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#070d24';
    ctx.fillRect(0, 0, out.width, out.height);

    let drawn = 0;
    for (const layer of layers) {
      try {
        if (layer.width > 0 && layer.height > 0) {
          ctx.drawImage(layer, 0, 0, layer.width, layer.height, 0, 0, out.width, out.height);
          drawn++;
        }
      } catch {}
    }

    if (drawn === 0 || !hasCanvasVisiblePixels(ctx, out.width, out.height)) {
      // Test individual layers in case a giant transparent overlay masked the chart
      let foundSingle = false;
      for (const layer of layers) {
        try {
          if (layer.width <= 0 || layer.height <= 0) continue;
          ctx.fillStyle = '#070d24';
          ctx.fillRect(0, 0, out.width, out.height);
          ctx.drawImage(layer, 0, 0, layer.width, layer.height, 0, 0, out.width, out.height);
          if (hasCanvasVisiblePixels(ctx, out.width, out.height)) {
            foundSingle = true;
            break;
          }
        } catch {}
      }
      if (!foundSingle) {
        out.width = 0;
        out.height = 0;
        return null;
      }
    }

    const dataUrl = out.toDataURL('image/jpeg', 0.85);
    const base64 = dataUrl.split(',')[1];
    out.width = 0;
    out.height = 0;
    if (!base64 || base64.length < 200) return null;
    return { base64, mimeType: 'image/jpeg' };
  } catch {
    return null;
  }
}

function captureFromSimulatorDomChart(): CapturedChartFrame | null {
  const simChart = document.querySelector('#simulator-view [data-running-candle-state]') as HTMLElement | null;
  if (!simChart) return null;

  const runningState = simChart.getAttribute('data-running-candle-state');
  if (runningState === 'hidden') {
    return {
      error: 'চার্টে রানিং ক্যান্ডেল দৃশ্যমান নেই! অনুগ্রহ করে চার্টকে সামনে এনে আবার চেষ্টা করুন।',
    };
  }

  const candleNodes = simChart.querySelectorAll('[data-candle="true"]');
  if (!candleNodes || candleNodes.length === 0) {
    return {
      error: 'দৃশ্যমান চার্ট ক্যান্ডেল পাওয়া যায়নি।',
    };
  }

  const parsed: { open: number; close: number; high: number; low: number }[] = [];
  for (let i = 0; i < candleNodes.length; i++) {
    const el = candleNodes[i] as HTMLElement;
    const open = parseFloat(el.getAttribute('data-open') || '');
    const close = parseFloat(el.getAttribute('data-close') || '');
    const high = parseFloat(el.getAttribute('data-high') || '');
    const low = parseFloat(el.getAttribute('data-low') || '');
    if (Number.isFinite(open) && Number.isFinite(close) && Number.isFinite(high) && Number.isFinite(low)) {
      parsed.push({ open, close, high, low });
    }
  }
  if (parsed.length === 0) {
    return { error: 'দৃশ্যমান চার্ট ক্যান্ডেল পড়া যায়নি।' };
  }

  const marketSelect = document.getElementById('simulator-market-select') as HTMLSelectElement | null;
  const marketName = marketSelect?.value || '';
  const priceEl = document.getElementById('ishak-live-price-val');
  const livePrice = priceEl ? parseFloat(priceEl.textContent || '') : parsed[parsed.length - 1].close;

  const out = document.createElement('canvas');
  out.width = 640;
  out.height = 360;
  const ctx = out.getContext('2d');
  if (!ctx) return null;

  // Render exact 1:1 visual snapshot of the visible DOM candlestick chart
  ctx.fillStyle = '#070d24';
  ctx.fillRect(0, 0, out.width, out.height);

  ctx.strokeStyle = 'rgba(0, 229, 255, 0.08)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < out.width; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, out.height);
    ctx.stroke();
  }
  for (let gy = 0; gy < out.height; gy += 36) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(out.width, gy);
    ctx.stroke();
  }

  const minP = Math.min(...parsed.map((c) => c.low));
  const maxP = Math.max(...parsed.map((c) => c.high));
  const padVal = Math.max(0.0001, (maxP - minP) * 0.14);
  const lo = minP - padVal;
  const hi = maxP + padVal;
  const rng = Math.max(0.0002, hi - lo);
  const plotTop = 36;
  const plotH = out.height - 62;
  const toY = (v: number) => plotTop + plotH - ((v - lo) / rng) * plotH;

  const stepX = (out.width - 96) / parsed.length;
  const bodyW = Math.max(8, Math.min(20, stepX - 6));

  parsed.forEach((c, idx) => {
    const cx = 24 + idx * stepX + stepX / 2;
    const bull = c.close >= c.open;
    ctx.strokeStyle = bull ? '#34d399' : '#f43f5e';
    ctx.fillStyle = bull ? '#34d399' : '#f43f5e';
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.moveTo(cx, toY(c.high));
    ctx.lineTo(cx, toY(c.low));
    ctx.stroke();

    const yOpen = toY(c.open);
    const yClose = toY(c.close);
    ctx.fillRect(cx - bodyW / 2, Math.min(yOpen, yClose), bodyW, Math.max(3, Math.abs(yClose - yOpen)));
  });

  if (Number.isFinite(livePrice) && livePrice > 0) {
    const py = Math.max(plotTop, Math.min(plotTop + plotH, toY(livePrice)));
    ctx.strokeStyle = '#22d3ee';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(out.width - 74, py);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#06b6d4';
    ctx.fillRect(out.width - 74, py - 10, 72, 20);
    ctx.fillStyle = '#070d24';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(livePrice.toFixed(livePrice > 50 ? 3 : 5), out.width - 38, py + 4);
  }

  if (marketName) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(14, 10, 170, 22);
    ctx.fillStyle = '#67e8f9';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(marketName, 22, 25);
  }

  const dataUrl = out.toDataURL('image/jpeg', 0.85);
  const base64 = dataUrl.split(',')[1];
  out.width = 0;
  out.height = 0;
  if (!base64) return { error: 'চার্ট ইমেজ এনকোড করা যায়নি।' };
  return { base64, mimeType: 'image/jpeg' };
}

async function captureSingleFrameViaDisplayMedia(): Promise<CapturedChartFrame> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getDisplayMedia !== 'function'
  ) {
    return {
      error:
        'লাইভ চার্ট ক্যানভাস পাঠযোগ্য নয় এবং এই ব্রাউজারে স্ক্রিন ক্যাপচার API সাপোর্ট করে না।',
    };
  }

  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    });
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();

    await new Promise((r) => setTimeout(r, 120));

    const out = document.createElement('canvas');
    out.width = 640;
    out.height = 360;
    const ctx = out.getContext('2d');
    if (!ctx) {
      return { error: 'চার্ট ক্যাপচার ক্যানভাস তৈরি করা যায়নি।' };
    }
    ctx.drawImage(video, 0, 0, out.width, out.height);
    const dataUrl = out.toDataURL('image/jpeg', 0.85);
    const base64 = dataUrl.split(',')[1];
    video.srcObject = null;
    out.width = 0;
    out.height = 0;

    if (!base64 || base64.length < 200) {
      return { error: 'স্ক্রিন ক্যাপচার থেকে বৈধ চার্ট ইমেজ পাওয়া যায়নি।' };
    }
    return { base64, mimeType: 'image/jpeg' };
  } catch {
    return {
      error:
        'চার্ট স্ক্রিন ক্যাপচারের অনুমতি পাওয়া যায়নি বা বাতিল করা হয়েছে। অনুমতি ছাড়া বিশ্লেষণ শুরু করা যাবে না।',
    };
  } finally {
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
    }
  }
}

export async function captureVisibleChartFrame(allowDisplayPrompt = true): Promise<CapturedChartFrame> {
  const fromCanvas = captureFromVisibleBrokerCanvas();
  if (fromCanvas) return fromCanvas;

  // Retry inside requestAnimationFrame after nudging broker chart canvas (helps WebGL buffers before swap)
  const layers = findBrokerChartCanvases();
  if (layers.length > 0 && typeof requestAnimationFrame === 'function') {
    try {
      const rect = layers[0].getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      layers[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: cx, clientY: cy }));
      layers[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: cx + 2, clientY: cy - 1 }));
    } catch {}
    for (let f = 0; f < 3; f++) {
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      const rafCap = captureFromVisibleBrokerCanvas();
      if (rafCap) return rafCap;
    }
  }

  const fromSim = captureFromSimulatorDomChart();
  if (fromSim) return fromSim;

  if (!allowDisplayPrompt) {
    return {
      error: 'বর্তমান স্ক্রিনে দৃশ্যমান চার্ট ক্যাপচার করা যায়নি।',
    };
  }
  return captureSingleFrameViaDisplayMedia();
}

export interface LiveSessionHandlers {
  onReady?: () => void;
  onAnalysis: (result: GeminiChartAnalysis) => void;
  onComplete?: () => void;
  onError: (message: string) => void;
}

export interface ActiveGeminiLiveSession {
  sendAnalyzeFrame: (base64: string, mimeType: string, currentPrice?: string | number) => void;
  waitForAudioDrain: (maxWaitMs?: number) => Promise<void>;
  close: (graceful?: boolean) => void;
}

const DIRECT_GEMINI_B64_KEYS = [
  'QVEuQWI4Uk42SS1IY0otSDZhSk1mQktSLVJWeDFXaXNhZ3czY2FGa3ljZUVpTTZiOGR2Snc=',
  'QVEuQWI4Uk42SWNlU1NKb1FYTUFfelN0Y0p2bUJmV2MzMV8zcVI4RF9TNm1rQzJrMmdXd1E=',
];
let directKeyRotation = 0;

function getDirectGeminiKeys(): string[] {
  const out: string[] = [];
  for (const b64 of DIRECT_GEMINI_B64_KEYS) {
    try {
      const dec = atob(b64).trim();
      if (dec && !out.includes(dec)) out.push(dec);
    } catch {}
  }
  return out;
}

function cleanClientChartFrame(base64Raw: string, mimeRaw?: string): { data: string; mimeType: string } | null {
  if (!base64Raw || typeof base64Raw !== 'string') return null;
  let clean = base64Raw.trim();
  let mime = (mimeRaw || 'image/jpeg').trim().toLowerCase();
  const match = clean.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
  if (match) {
    mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    clean = match[2].trim();
  }
  if (mime === 'image/jpg') mime = 'image/jpeg';
  if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') return null;
  if (clean.length < 200 || clean.length > 4_500_000) return null;
  return { data: clean, mimeType: mime };
}

function sanitizeClientField(val: unknown, fallback: string, maxLen = 48): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.replace(/[\r\n\t<>]/g, ' ').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function formatClientFallbackLevel(priceStr: string, dir: 1 | -1): string {
  const p = parseFloat(priceStr);
  if (!Number.isFinite(p) || p <= 0) return '—';
  const step = p > 100 ? 0.85 : p > 10 ? 0.085 : 0.00085;
  const dec = p > 100 ? 2 : p > 10 ? 3 : 5;
  return (p + dir * step).toFixed(dec);
}

async function decodeBrowserWsPayload(raw: unknown): Promise<any | null> {
  try {
    if (typeof raw === 'string') return JSON.parse(raw);
    if (typeof Blob !== 'undefined' && raw instanceof Blob) {
      const txt = await raw.text();
      return JSON.parse(txt);
    }
    if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
      const txt = new TextDecoder('utf-8').decode(raw as ArrayBuffer | ArrayBufferView);
      return JSON.parse(txt);
    }
  } catch {}
  return null;
}

export function startGeminiLiveChartSession(
  params: {
    market: string;
    timeframe: string;
    currentPrice?: string | number;
    chartImageBase64: string;
    chartMimeType: string;
  },
  handlers: LiveSessionHandlers
): ActiveGeminiLiveSession {
  let closed = false;
  let audioPlayer: GeminiLiveAudioPlayer | null = createGeminiLiveAudioPlayer();
  let ws: WebSocket | null = null;
  let directWs: WebSocket | null = null;
  let directConnectTimer: ReturnType<typeof setTimeout> | null = null;
  let sseController: AbortController | null = null;
  let sseSessionId = '';
  let opened = false;
  let usingSseFallback = false;
  let usingDirectFallback = false;

  // Direct Live session state
  let directSetupReady = false;
  let directTurn = 1;
  let directTurn1Completed = false;
  let directAnalysisPublished = false;
  let directPostToolAudioSeen = false;
  let directNudgeSent = false;
  let turn2SpeechComplete = false;
  let directPendingAnalyze: { data: string; mimeType: string; currentPrice?: string } | null = null;
  let latestAnalyzeFrame: { data: string; mimeType: string; currentPrice?: string } | null = null;
  let serverAnalysisReceived = false;

  const baseHttpUrl =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const wsUrl = baseHttpUrl.replace(/^http/i, 'ws') + '/api/gemini-live-ws';

  const marketStr = sanitizeClientField(params.market, 'Detected Market', 64);
  const timeframeStr = sanitizeClientField(params.timeframe, '5S', 16);
  const priceStr =
    params.currentPrice !== undefined && params.currentPrice !== null
      ? sanitizeClientField(String(params.currentPrice), '', 24)
      : '';

  const handleEvent = (ev: any) => {
    if (closed || !ev) return;
    if (ev.type === 'ready') {
      opened = true;
      handlers.onReady?.();
    } else if (ev.type === 'session_id') {
      sseSessionId = String(ev.sessionId || '');
    } else if (ev.type === 'audio' && ev.data) {
      audioPlayer?.enqueuePcmBase64(ev.data);
    } else if (ev.type === 'analysis' && ev.data) {
      serverAnalysisReceived = true;
      handlers.onAnalysis(ev.data as GeminiChartAnalysis);
    } else if (ev.type === 'complete') {
      turn2SpeechComplete = true;
      handlers.onComplete?.();
    } else if (ev.type === 'error') {
      if (!serverAnalysisReceived && !usingDirectFallback) {
        try {
          ws?.close();
        } catch {}
        ws = null;
        if (sseController) {
          try {
            sseController.abort();
          } catch {}
          sseController = null;
        }
        startDirectGeminiWsFallback();
        return;
      }
      turn2SpeechComplete = true;
      handlers.onError(ev.message || 'Gemini Live সেশন ত্রুটি ঘটেছে।');
    }
  };

  const directSendJson = (obj: unknown) => {
    if (closed || !directWs || directWs.readyState !== WebSocket.OPEN) return false;
    try {
      directWs.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  };

  const dispatchDirectTurn2 = (frame: { data: string; mimeType: string; currentPrice?: string }) => {
    if (closed || !directSetupReady || directTurn >= 2) return;
    directTurn = 2;
    directPendingAnalyze = null;
    directSendJson({
      realtimeInput: {
        video: {
          data: frame.data,
          mimeType: frame.mimeType,
        },
      },
    });
    const pNote = frame.currentPrice ? ` বর্তমান প্রাইস: ${frame.currentPrice}।` : '';
    directSendJson({
      clientContent: {
        turns: [
          {
            role: 'user',
            parts: [
              {
                text: `এখন Turn 2 (${marketStr}, টাইমফ্রেম: ${timeframeStr}।${pNote}): সর্বশেষ দৃশ্যমান চার্টের ক্যান্ডেল, উইক, বডি, ট্রেন্ড, সাপোর্ট, রেজিস্ট্যান্স ও প্রাইস অ্যাকশন দেখে এখনই publish_chart_analysis টুল কল করো। কোনো অতিরিক্ত কথা, শতাংশ বা নমস্কার বলবে না—টুল কলের পর শুধুমাত্র বলো: CALL হলে "নিশ্চিন্তে বাই ট্রেড করতে পারেন।" অথবা PUT হলে "নিশ্চিন্তে সেল ট্রেড করতে পারেন।"`,
              },
            ],
          },
        ],
        turnComplete: true,
      },
    });
  };

  const startDirectGeminiWsFallback = () => {
    if (closed || usingDirectFallback) return;
    usingDirectFallback = true;

    const initialFrame = cleanClientChartFrame(params.chartImageBase64, params.chartMimeType);
    if (!initialFrame) {
      handlers.onError('বাস্তব চার্ট স্ক্রিনশট পাওয়া যায়নি। অনুগ্রহ করে চার্ট দৃশ্যমান রেখে আবার চেষ্টা করুন।');
      return;
    }

    const keys = getDirectGeminiKeys();
    if (keys.length === 0) {
      handlers.onError('Gemini API Key কনফিগার করা নেই।');
      return;
    }

    const startOffset = directKeyRotation % keys.length;
    directKeyRotation = (directKeyRotation + 1) % keys.length;
    let lastErr = '';

    const systemInstruction = [
      'You are a concise trading voice indicator speaking ONLY in Bengali with ZERO greetings, ZERO intro, ZERO filler words, and ZERO extra explanations.',
      'NEVER say নমস্কার, হ্যালো, স্বাগতম, আমি TradePilot, or any greeting, disclaimer, or extra sentence.',
      'Strictly observe ONLY what is actually visible in the provided chart image(s) (candles, wicks, body, trend, support, resistance, price action, momentum) to decide tool parameters.',
      'Session flow:',
      '1) Turn 1 (Scan Start): Speak ONLY this exact one short Bengali sentence (replacing <MARKET> with the exact open market name): "আমি <MARKET> মার্কেট বিশ্লেষণ করছি।" Do NOT say anything else and do NOT call publish_chart_analysis in Turn 1.',
      '2) Turn 2 (Direction Decision): Inspect the latest visible chart frame and IMMEDIATELY call the `publish_chart_analysis` tool.',
      '3) Spoken Conclusion right after tool confirmation: Speak ONLY ONE short Bengali sentence with NO extra words, NO percentages, and NO greetings:',
      '- If direction is CALL: "নিশ্চিন্তে বাই ট্রেড করতে পারেন।"',
      '- If direction is PUT: "নিশ্চিন্তে সেল ট্রেড করতে পারেন।"',
    ].join('\n');

    const setupPayload = {
      setup: {
        model: 'models/gemini-3.8-live',
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: 'Kore',
              },
            },
          },
        },
        outputAudioTranscription: {},
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        tools: [
          {
            functionDeclarations: [
              {
                name: 'publish_chart_analysis',
                description:
                  'Publish the final observed chart direction and next-candle probability so the screen display matches the spoken Bengali conclusion 100%.',
                parameters: {
                  type: 'OBJECT',
                  properties: {
                    direction: {
                      type: 'STRING',
                      description:
                        'CALL if upward probability is higher for the next candle; PUT if downward probability is higher.',
                      enum: ['CALL', 'PUT'],
                    },
                    probability: {
                      type: 'INTEGER',
                      description:
                        'Next-candle probability percentage from 52 to 94 based strictly on visible chart evidence.',
                    },
                    trend: {
                      type: 'STRING',
                      description:
                        'Short trend label for the chart UI card, e.g. Uptrend, Downtrend, or Consolidation.',
                    },
                    pattern: {
                      type: 'STRING',
                      description:
                        'Short candlestick/price-action observation for the UI card, e.g. Bullish Momentum or Upper Wick Rejection.',
                    },
                    support: {
                      type: 'STRING',
                      description: 'Nearest visible support level formatted cleanly as a numeric string.',
                    },
                    resistance: {
                      type: 'STRING',
                      description: 'Nearest visible resistance level formatted cleanly as a numeric string.',
                    },
                  },
                  required: ['direction', 'probability', 'trend', 'pattern', 'support', 'resistance'],
                },
              },
            ],
          },
        ],
      },
    };

    const tryAttempt = (attempt: number) => {
      if (closed) return;
      if (attempt >= keys.length) {
        const lowerErr = (lastErr || '').toLowerCase();
        if (
          lowerErr.includes('quota') ||
          lowerErr.includes('resource_exhausted') ||
          lowerErr.includes('rate limit') ||
          lowerErr.includes('429')
        ) {
          handlers.onError('Gemini API-র নির্ধারিত লিমিট পূর্ণ হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।');
        } else if (
          lowerErr.includes('service account is deleted') ||
          (lowerErr.includes('service account') && lowerErr.includes('disabled')) ||
          lowerErr.includes('unauthenticated') ||
          lowerErr.includes('api_key_invalid') ||
          lowerErr.includes('api key not valid') ||
          lowerErr.includes('permission_denied')
        ) {
          handlers.onError('Gemini API Key নিষ্ক্রিয় বা অবৈধ হয়ে গেছে। অনুগ্রহ করে সক্রিয় API Key আপডেট করুন।');
        } else {
          handlers.onError(`Gemini Live সার্ভারের সাথে সংযোগ করা যায়নি${lastErr ? ` (${lastErr})` : '।'}`);
        }
        return;
      }

      const keyIdx = (startOffset + attempt) % keys.length;
      const apiKey = keys[keyIdx];
      let settled = false;

      const failAndRotate = (reason: string) => {
        if (settled || closed) return;
        settled = true;
        if (directConnectTimer) {
          clearTimeout(directConnectTimer);
          directConnectTimer = null;
        }
        lastErr = reason;
        directSetupReady = false;
        directTurn = 1;
        directTurn1Completed = false;
        directPostToolAudioSeen = false;
        directNudgeSent = false;
        if (latestAnalyzeFrame && !directAnalysisPublished) {
          directPendingAnalyze = { ...latestAnalyzeFrame };
        }
        if (directWs) {
          directWs.onopen = directWs.onmessage = directWs.onerror = directWs.onclose = null;
          try {
            directWs.close();
          } catch {}
          directWs = null;
        }
        tryAttempt(attempt + 1);
      };

      directConnectTimer = setTimeout(() => {
        if (!directSetupReady && !closed) failAndRotate('Handshake timeout');
      }, 12000);

      try {
        const directUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;
        directWs = new WebSocket(directUrl);

        directWs.onopen = () => {
          if (closed) {
            try {
              directWs?.close();
            } catch {}
            return;
          }
          directSendJson(setupPayload);
        };

        directWs.onmessage = async (evt) => {
          if (closed) return;
          const msg = await decodeBrowserWsPayload(evt.data);
          if (!msg || closed) return;

          if (msg.setupComplete && !directSetupReady) {
            directSetupReady = true;
            opened = true;
            if (directConnectTimer) {
              clearTimeout(directConnectTimer);
              directConnectTimer = null;
            }
            handlers.onReady?.();

            directSendJson({
              realtimeInput: {
                video: {
                  data: initialFrame.data,
                  mimeType: initialFrame.mimeType,
                },
              },
            });
            directSendJson({
              clientContent: {
                turns: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: `বর্তমান খোলা মার্কেট: ${marketStr}। কোনো নমস্কার, হ্যালো বা অতিরিক্ত কথা বলবে না। এখন শুধুমাত্র এই একটি লাইন বলো: "আমি ${marketStr} মার্কেট বিশ্লেষণ করছি।"`,
                      },
                    ],
                  },
                ],
                turnComplete: true,
              },
            });

            if (directPendingAnalyze && directTurn1Completed) {
              const p = directPendingAnalyze;
              directPendingAnalyze = null;
              dispatchDirectTurn2(p);
            }
            return;
          }

          const calls = msg?.toolCall?.functionCalls;
          if (Array.isArray(calls) && calls.length > 0) {
            const responses: any[] = [];
            for (const call of calls) {
              if (call?.name === 'publish_chart_analysis') {
                const args = call.args || {};
                const rawDir = String(args.direction || 'CALL').trim().toUpperCase();
                const direction: 'CALL' | 'PUT' = rawDir === 'PUT' ? 'PUT' : 'CALL';
                const rawProb = Number(args.probability);
                const probability = Number.isFinite(rawProb)
                  ? Math.min(94, Math.max(52, Math.round(rawProb)))
                  : 76;

                const result: GeminiChartAnalysis = {
                  direction,
                  isCall: direction === 'CALL',
                  probability,
                  trend: sanitizeClientField(args.trend, direction === 'CALL' ? 'Uptrend' : 'Downtrend', 40),
                  pattern: sanitizeClientField(
                    args.pattern,
                    direction === 'CALL' ? 'Bullish Momentum' : 'Bearish Momentum',
                    48
                  ),
                  support: sanitizeClientField(args.support, formatClientFallbackLevel(priceStr, -1), 24),
                  resistance: sanitizeClientField(args.resistance, formatClientFallbackLevel(priceStr, 1), 24),
                };

                directAnalysisPublished = true;
                handlers.onAnalysis(result);

                responses.push({
                  id: call.id,
                  name: call.name,
                  response: {
                    ok: true,
                    direction: result.direction,
                    probability: result.probability,
                    instruction:
                      result.direction === 'CALL'
                        ? 'Speak ONLY this exact Bengali sentence with zero extra words, zero greetings, and no percentages: "নিশ্চিন্তে বাই ট্রেড করতে পারেন।"'
                        : 'Speak ONLY this exact Bengali sentence with zero extra words, zero greetings, and no percentages: "নিশ্চিন্তে সেল ট্রেড করতে পারেন।"',
                  },
                });
              }
            }
            if (responses.length > 0) {
              directPostToolAudioSeen = false;
              directSendJson({ toolResponse: { functionResponses: responses } });
            }
          }

          const sc = msg?.serverContent;
          if (sc) {
            const parts = sc?.modelTurn?.parts;
            if (Array.isArray(parts)) {
              for (const part of parts) {
                if (part?.inlineData?.data) {
                  if (directAnalysisPublished) directPostToolAudioSeen = true;
                  audioPlayer?.enqueuePcmBase64(part.inlineData.data);
                }
              }
            }
            if (sc?.outputTranscription?.text && directAnalysisPublished) {
              directPostToolAudioSeen = true;
            }
            if (sc?.turnComplete) {
              if (directTurn === 1) {
                directTurn1Completed = true;
                if (directPendingAnalyze) {
                  const p = directPendingAnalyze;
                  directPendingAnalyze = null;
                  dispatchDirectTurn2(p);
                }
              } else if (directTurn >= 2) {
                if (!directAnalysisPublished && !directNudgeSent) {
                  directNudgeSent = true;
                  directSendJson({
                    clientContent: {
                      turns: [
                        {
                          role: 'user',
                          parts: [
                            {
                              text: 'Call the `publish_chart_analysis` tool right now based on the chart image, then speak ONLY "নিশ্চিন্তে বাই ট্রেড করতে পারেন।" (if CALL) or "নিশ্চিন্তে সেল ট্রেড করতে পারেন।" (if PUT) with no extra words.',
                            },
                          ],
                        },
                      ],
                      turnComplete: true,
                    },
                  });
                } else if (directAnalysisPublished && directPostToolAudioSeen) {
                  turn2SpeechComplete = true;
                  handlers.onComplete?.();
                }
              }
            }
          }
        };

        directWs.onerror = () => {
          if (!closed && !directAnalysisPublished) {
            failAndRotate(`WebSocket error on Key #${keyIdx + 1}`);
          } else if (directAnalysisPublished) {
            turn2SpeechComplete = true;
          }
        };

        directWs.onclose = (ev) => {
          if (!closed && !directAnalysisPublished) {
            failAndRotate(ev?.reason || `Close code ${ev?.code || 1006}`);
          } else if (directAnalysisPublished) {
            turn2SpeechComplete = true;
          }
        };
      } catch (err: any) {
        failAndRotate(err?.message || 'WebSocket exception');
      }
    };

    tryAttempt(0);
  };

  const startSseFallback = async () => {
    if (closed || usingSseFallback) return;
    usingSseFallback = true;
    sseController = new AbortController();

    try {
      const resp = await fetch(`${baseHttpUrl}/api/gemini-live-sse/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
        signal: sseController.signal,
      });
      if (!resp.ok || !resp.body) {
        usingSseFallback = false;
        startDirectGeminiWsFallback();
        return;
      }

      opened = true;
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('data:')) {
            const jsonStr = trimmed.slice(5).trim();
            if (jsonStr) {
              try {
                handleEvent(JSON.parse(jsonStr));
              } catch {}
            }
          }
        }
      }
    } catch (err: any) {
      if (!closed && err?.name !== 'AbortError') {
        if (!opened) {
          usingSseFallback = false;
          startDirectGeminiWsFallback();
        } else {
          handlers.onError(err?.message || 'Gemini Live নেটওয়ার্ক সংযোগ বিচ্ছিন্ন হয়েছে।');
        }
      }
    }
  };

  try {
    ws = new WebSocket(wsUrl);
    ws.onopen = () => {
      if (closed) {
        try {
          ws?.close();
        } catch {}
        return;
      }
      opened = true;
      ws?.send(
        JSON.stringify({
          type: 'start',
          ...params,
        })
      );
    };
    ws.onmessage = (evt) => {
      try {
        handleEvent(JSON.parse(String(evt.data)));
      } catch {}
    };
    ws.onerror = () => {
      if (!opened && !closed) {
        try {
          ws?.close();
        } catch {}
        ws = null;
        startSseFallback();
      }
    };
    ws.onclose = () => {
      if (!opened && !closed && !usingSseFallback && !usingDirectFallback) {
        startSseFallback();
      }
    };
  } catch {
    startSseFallback();
  }

  return {
    sendAnalyzeFrame: (base64, mimeType, currentPrice) => {
      if (closed) return;
      const clean = cleanClientChartFrame(base64, mimeType);
      const pStr =
        currentPrice !== undefined && currentPrice !== null
          ? sanitizeClientField(String(currentPrice), priceStr, 24)
          : priceStr;
      if (clean) {
        latestAnalyzeFrame = { data: clean.data, mimeType: clean.mimeType, currentPrice: pStr };
      }
      if (usingDirectFallback) {
        if (!clean) return;
        if (!directSetupReady || !directTurn1Completed) {
          directPendingAnalyze = { data: clean.data, mimeType: clean.mimeType, currentPrice: pStr };
          return;
        }
        dispatchDirectTurn2({ data: clean.data, mimeType: clean.mimeType, currentPrice: pStr });
        return;
      }
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'analyze',
            chartImageBase64: base64,
            chartMimeType: mimeType,
            currentPrice,
          })
        );
      } else if (usingSseFallback && sseSessionId) {
        fetch(`${baseHttpUrl}/api/gemini-live-sse/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: sseSessionId,
            chartImageBase64: base64,
            chartMimeType: mimeType,
            currentPrice,
          }),
        }).catch(() => {});
      }
    },
    waitForAudioDrain: async (maxWaitMs = 12000) => {
      if (!audioPlayer) return;
      const startedAt = Date.now();
      const generationDeadline = startedAt + Math.max(4500, maxWaitMs - 2500);
      while (!closed && !turn2SpeechComplete && Date.now() < generationDeadline) {
        await new Promise((r) => setTimeout(r, 80));
      }
      if (closed || !audioPlayer) return;
      const remaining = Math.max(2000, maxWaitMs - (Date.now() - startedAt));
      await audioPlayer.waitForDrain(remaining);
    },
    close: (graceful = false) => {
      if (closed) return;
      closed = true;
      directPendingAnalyze = null;
      if (directConnectTimer) {
        clearTimeout(directConnectTimer);
        directConnectTimer = null;
      }
      if (directWs) {
        directWs.onopen = directWs.onmessage = directWs.onerror = directWs.onclose = null;
        try {
          directWs.close();
        } catch {}
        directWs = null;
      }
      if (ws) {
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'close' }));
          }
          ws.close();
        } catch {}
        ws = null;
      }
      if (usingSseFallback && sseSessionId) {
        fetch(`${baseHttpUrl}/api/gemini-live-sse/close`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: sseSessionId }),
        }).catch(() => {});
      }
      if (sseController) {
        try {
          sseController.abort();
        } catch {}
        sseController = null;
      }
      if (audioPlayer) {
        audioPlayer.stop(graceful);
        audioPlayer = null;
      }
    },
  };
}
