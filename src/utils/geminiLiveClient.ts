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

function captureFromVisibleBrokerCanvas(): CapturedChartFrame | null {
  try {
    const candidates = document.querySelectorAll(
      '.section-deal__chart canvas, .chart-container canvas, [class*="trading-chart"] canvas, [class*="chart-"] canvas, #chart canvas, main canvas, canvas'
    );
    const valid: { canvas: HTMLCanvasElement; area: number }[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i] as HTMLCanvasElement;
      if (isInsideTradePilotUi(c)) continue;
      const rect = c.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 80) continue;
      if (rect.width <= 75 && rect.height >= 65) continue;
      if (rect.height <= 40 && rect.width >= 80) continue;
      valid.push({ canvas: c, area: rect.width * rect.height });
    }
    if (valid.length === 0) return null;

    valid.sort((a, b) => b.area - a.area);
    const out = document.createElement('canvas');
    out.width = 640;
    out.height = 360;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#070d24';
    ctx.fillRect(0, 0, out.width, out.height);

    // Draw primary canvas cleanly (and check if readable & non-blank)
    const primary = valid[0].canvas;
    if (primary.width <= 0 || primary.height <= 0) return null;
    ctx.drawImage(primary, 0, 0, primary.width, primary.height, 0, 0, out.width, out.height);

    if (!hasCanvasVisiblePixels(ctx, out.width, out.height)) {
      return null;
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
  close: () => void;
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
  let sseController: AbortController | null = null;
  let sseSessionId = '';
  let opened = false;
  let usingSseFallback = false;

  const baseHttpUrl =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const wsUrl = baseHttpUrl.replace(/^http/i, 'ws') + '/api/gemini-live-ws';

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
      handlers.onAnalysis(ev.data as GeminiChartAnalysis);
    } else if (ev.type === 'complete') {
      handlers.onComplete?.();
    } else if (ev.type === 'error') {
      handlers.onError(ev.message || 'Gemini Live সেশন ত্রুটি ঘটেছে।');
    }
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
        handlers.onError('Gemini Live সার্ভারের সাথে সংযোগ করা যায়নি।');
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
        handlers.onError(err?.message || 'Gemini Live নেটওয়ার্ক সংযোগ বিচ্ছিন্ন হয়েছে।');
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
      if (!opened && !closed && !usingSseFallback) {
        startSseFallback();
      }
    };
  } catch {
    startSseFallback();
  }

  return {
    sendAnalyzeFrame: (base64, mimeType, currentPrice) => {
      if (closed) return;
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
    waitForAudioDrain: async (maxWaitMs = 9000) => {
      if (!audioPlayer) return;
      await audioPlayer.waitForDrain(maxWaitMs);
    },
    close: () => {
      if (closed) return;
      closed = true;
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
        audioPlayer.stop();
        audioPlayer = null;
      }
    },
  };
}
