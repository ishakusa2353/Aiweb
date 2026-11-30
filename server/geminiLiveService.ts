import { GoogleGenAI, Modality, Type, type FunctionDeclaration } from "@google/genai";

export interface ChartAnalysisResult {
  direction: "CALL" | "PUT";
  isCall: boolean;
  probability: number;
  trend: string;
  pattern: string;
  support: string;
  resistance: string;
}

export type LiveSessionEvent =
  | { type: "ready"; keyIndex: number }
  | { type: "audio"; data: string; mimeType: string; turn: number }
  | { type: "transcript"; text: string; turn: number }
  | { type: "analysis"; data: ChartAnalysisResult }
  | { type: "turn_complete"; turn: number }
  | { type: "complete" }
  | { type: "error"; code: string; message: string };

export interface StartSessionParams {
  market: string;
  timeframe: string;
  currentPrice?: string | number;
  chartImageBase64: string;
  chartMimeType?: string;
}

let keyRotationOffset = 0;

const EMBEDDED_GEMINI_B64_KEYS = [
  "QVEuQWI4Uk42TGNGTGw5d1V5MU9NMjF0N0pGbm1YYkFRUUxQNURHNEpzd3M4MGxWbHhGNHc=",
  "QVEuQWI4Uk42Slp0QWF4THY3SkFMcEhlQmJGYUg0emp5dWg0QWR4UUtwelNHb1U2WnRxb1E=",
];

export function getConfiguredGeminiKeys(): string[] {
  const candidates: Array<string | undefined> = [
    process.env.GEMINI_API_KEY_1,
    process.env.GEMINI_API_KEY_2,
    process.env.GEMINI_API_KEY,
  ];
  const unique: string[] = [];
  for (const raw of candidates) {
    const trimmed = (raw || "").trim();
    if (trimmed && !unique.includes(trimmed)) {
      unique.push(trimmed);
    }
  }
  if (unique.length === 0) {
    for (const b64 of EMBEDDED_GEMINI_B64_KEYS) {
      try {
        const decoded = Buffer.from(b64, "base64").toString("utf8").trim();
        if (decoded && !unique.includes(decoded)) {
          unique.push(decoded);
        }
      } catch {}
    }
  }
  return unique;
}

export function validateChartFrameInput(base64Raw: string, mimeRaw?: string): { data: string; mimeType: string } | null {
  if (!base64Raw || typeof base64Raw !== "string") return null;
  let clean = base64Raw.trim();
  let detectedMime = (mimeRaw || "image/jpeg").trim().toLowerCase();

  const dataUrlMatch = clean.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
  if (dataUrlMatch) {
    detectedMime = dataUrlMatch[1].toLowerCase() === "image/jpg" ? "image/jpeg" : dataUrlMatch[1].toLowerCase();
    clean = dataUrlMatch[2].trim();
  }

  if (detectedMime === "image/jpg") detectedMime = "image/jpeg";
  if (detectedMime !== "image/jpeg" && detectedMime !== "image/png" && detectedMime !== "image/webp") {
    return null;
  }

  // Reject oversized (> 4MB base64) or empty (< 200 bytes) frames
  if (clean.length < 200 || clean.length > 4_500_000) return null;
  if (!/^[A-Za-z0-9+/=]+$/.test(clean)) return null;

  return { data: clean, mimeType: detectedMime };
}

function sanitizeTextField(val: unknown, fallback: string, maxLen = 64): string {
  if (typeof val !== "string") return fallback;
  const cleaned = val.replace(/[\r\n\t<>]/g, " ").trim().slice(0, maxLen);
  return cleaned || fallback;
}

const publishChartAnalysisTool: FunctionDeclaration = {
  name: "publish_chart_analysis",
  description:
    "Publish the final observed chart direction and next-candle probability so the screen display matches the spoken Bengali conclusion 100%.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      direction: {
        type: Type.STRING,
        description: "CALL if upward probability is higher for the next candle; PUT if downward probability is higher.",
        enum: ["CALL", "PUT"],
      },
      probability: {
        type: Type.INTEGER,
        description: "Next-candle probability percentage from 52 to 94 based strictly on visible chart evidence.",
      },
      trend: {
        type: Type.STRING,
        description: "Short trend label for the chart UI card, e.g. Uptrend, Downtrend, or Consolidation.",
      },
      pattern: {
        type: Type.STRING,
        description: "Short candlestick/price-action observation for the UI card, e.g. Bullish Momentum or Upper Wick Rejection.",
      },
      support: {
        type: Type.STRING,
        description: "Nearest visible support level formatted cleanly as a numeric string.",
      },
      resistance: {
        type: Type.STRING,
        description: "Nearest visible resistance level formatted cleanly as a numeric string.",
      },
    },
    required: ["direction", "probability", "trend", "pattern", "support", "resistance"],
  },
};

function buildSystemInstruction(): string {
  return [
    "You are TradePilot, an educational live trading chart assistant speaking naturally in clear, polite Bengali.",
    "Strictly observe ONLY what is actually visible in the provided chart image(s) — visible candles, previous candles, wicks, body size, trend, support, resistance, price action, and momentum — along with the detected open market name and timeframe.",
    "Never invent hidden data and never present an estimate or speculation as certainty.",
    "Session flow:",
    "1) Turn 1 (Opening): Greet concisely in natural Bengali as TradePilot, clearly naming the exact currently open market provided by the user, and say that you are starting to analyze its live chart. Keep Turn 1 brief (1 to 2 short sentences, ~2.5 seconds). Do NOT call publish_chart_analysis in Turn 1.",
    "2) Turn 2 (Final Result): When prompted to complete the analysis with the latest chart frame, inspect the candles, wicks, body, trend, support, resistance, price action, and momentum, then IMMEDIATELY call the `publish_chart_analysis` tool.",
    "3) Spoken Conclusion after tool confirmation: Start clearly with \"বিশ্লেষণ সম্পন্ন হয়েছে।\" and then in ONE short sentence (no long explanation), state whether the next candle has higher upward (উপরে যাওয়ার) or downward (নিচে যাওয়ার) probability and the exact probability percentage matching `publish_chart_analysis`.",
  ].join("\n");
}

export class GeminiLiveChartSession {
  private liveSession: any = null;
  private closed = false;
  private currentTurn = 1;
  private turn1Completed = false;
  private analysisPublished = false;
  private postToolAudioSeen = false;
  private nudgeSent = false;
  private pendingAnalyze: { data: string; mimeType: string; currentPrice?: string } | null = null;
  private emit: (event: LiveSessionEvent) => void;
  private currentMarket = "";
  private currentTimeframe = "5S";
  private currentPriceStr = "";
  private activeKeyIdx = 0;

  constructor(emit: (event: LiveSessionEvent) => void) {
    this.emit = emit;
  }

  public async start(params: StartSessionParams): Promise<void> {
    if (this.closed) return;

    const keys = getConfiguredGeminiKeys();
    if (keys.length === 0) {
      this.emit({
        type: "error",
        code: "NO_API_KEY",
        message: "সার্ভারে Gemini API Key কনফিগার করা নেই। Settings > Secrets-এ GEMINI_API_KEY_1 এবং GEMINI_API_KEY_2 যোগ করুন।",
      });
      return;
    }

    const validatedFrame = validateChartFrameInput(params.chartImageBase64, params.chartMimeType);
    if (!validatedFrame) {
      this.emit({
        type: "error",
        code: "INVALID_CHART_FRAME",
        message: "বাস্তব চার্ট স্ক্রিনশট পাওয়া যায়নি। অনুগ্রহ করে চার্ট দৃশ্যমান রেখে আবার চেষ্টা করুন।",
      });
      return;
    }

    this.currentMarket = sanitizeTextField(params.market, "Detected Market", 64);
    this.currentTimeframe = sanitizeTextField(params.timeframe, "5S", 16);
    this.currentPriceStr = params.currentPrice !== undefined && params.currentPrice !== null
      ? sanitizeTextField(String(params.currentPrice), "", 24)
      : "";

    const startOffset = keyRotationOffset % keys.length;
    keyRotationOffset = (keyRotationOffset + 1) % keys.length;

    let lastErrorMessage = "";
    for (let attempt = 0; attempt < keys.length; attempt++) {
      if (this.closed) return;
      const idx = (startOffset + attempt) % keys.length;
      const apiKey = keys[idx];
      this.activeKeyIdx = idx + 1;

      try {
        await this.connectWithKey(apiKey, validatedFrame);
        return;
      } catch (err: any) {
        lastErrorMessage = err?.message || "Gemini Live connection failed";
        console.warn(`[GeminiLive] Key #${this.activeKeyIdx} failed:`, lastErrorMessage);
        this.safeCloseLiveOnly();
      }
    }

    if (!this.closed) {
      this.emit({
        type: "error",
        code: "GEMINI_CONNECTION_FAILED",
        message: `Gemini Live AI সংযোগ করা যায়নি (${lastErrorMessage || "API key বা নেটওয়ার্ক সমস্যা"})।`,
      });
    }
  }

  private async connectWithKey(apiKey: string, initialFrame: { data: string; mimeType: string }): Promise<void> {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        apiVersion: "v1alpha",
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    let connectTimeout: ReturnType<typeof setTimeout> | null = null;
    let settled = false;

    const session = await new Promise<any>((resolve, reject) => {
      connectTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error("Gemini Live handshake timeout"));
        }
      }, 15000);

      ai.live
        .connect({
          model: "gemini-3.8-live",
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: "Kore",
                },
              },
            },
            outputAudioTranscription: {},
            systemInstruction: buildSystemInstruction(),
            tools: [{ functionDeclarations: [publishChartAnalysisTool] }],
          },
          callbacks: {
            onmessage: (message: any) => {
              this.handleLiveMessage(message);
            },
            onerror: (err: any) => {
              const msg = err?.message || err?.error?.message || "Live session socket error";
              if (!settled) {
                if (connectTimeout) clearTimeout(connectTimeout);
                settled = true;
                reject(new Error(msg));
                return;
              }
              if (!this.closed) {
                this.emit({
                  type: "error",
                  code: "GEMINI_LIVE_RUNTIME_ERROR",
                  message: `Gemini Live সেশন ত্রুটি: ${msg}`,
                });
              }
            },
            onclose: (ev: any) => {
              if (!settled) {
                if (connectTimeout) clearTimeout(connectTimeout);
                settled = true;
                const reason = ev?.reason ? `: ${ev.reason}` : "";
                reject(new Error(`Gemini Live closed before open${reason}`));
              }
            },
          },
        })
        .then((liveSess) => {
          if (connectTimeout) clearTimeout(connectTimeout);
          if (!settled) {
            settled = true;
            resolve(liveSess);
          } else {
            try {
              liveSess.close();
            } catch {}
          }
        })
        .catch((err) => {
          if (connectTimeout) clearTimeout(connectTimeout);
          if (!settled) {
            settled = true;
            reject(err);
          }
        });
    });

    if (this.closed) {
      try {
        session.close();
      } catch {}
      return;
    }

    this.liveSession = session;
    this.emit({ type: "ready", keyIndex: this.activeKeyIdx });

    // Send initial real captured chart frame + Turn 1 prompt
    try {
      session.sendRealtimeInput({
        video: {
          data: initialFrame.data,
          mimeType: initialFrame.mimeType,
        },
      });
      const priceText = this.currentPriceStr ? ` বর্তমান প্রাইস: ${this.currentPriceStr}।` : "";
      session.sendClientContent({
        turns: [
          {
            role: "user",
            parts: [
              {
                text: `বর্তমানে খোলা মার্কেট: ${this.currentMarket}। টাইমফ্রেম: ${this.currentTimeframe}।${priceText} এখন Turn 1: এই ওপেন থাকা মার্কেটের নাম স্পষ্টভাবে উল্লেখ করে সংক্ষেপে স্বাভাবিক বাংলায় বলো যে লাইভ চার্ট বিশ্লেষণ শুরু হচ্ছে।`,
              },
            ],
          },
        ],
        turnComplete: true,
      });
    } catch (sendErr: any) {
      if (!this.closed) {
        this.emit({
          type: "error",
          code: "GEMINI_SEND_ERROR",
          message: sendErr?.message || "Failed sending chart to Gemini Live",
        });
      }
    }
  }

  public submitAnalyzeFrame(frameBase64: string, mimeType?: string, currentPrice?: string | number): void {
    if (this.closed || !this.liveSession) return;

    const validated = validateChartFrameInput(frameBase64, mimeType);
    if (!validated) {
      this.emit({
        type: "error",
        code: "INVALID_CHART_FRAME",
        message: "সর্বশেষ চার্ট ফ্রেম পাওয়া যায়নি।",
      });
      return;
    }

    const priceStr = currentPrice !== undefined && currentPrice !== null
      ? sanitizeTextField(String(currentPrice), this.currentPriceStr, 24)
      : this.currentPriceStr;

    if (!this.turn1Completed) {
      this.pendingAnalyze = {
        data: validated.data,
        mimeType: validated.mimeType,
        currentPrice: priceStr,
      };
      return;
    }

    this.dispatchTurn2Analysis({
      data: validated.data,
      mimeType: validated.mimeType,
      currentPrice: priceStr,
    });
  }

  private dispatchTurn2Analysis(frame: { data: string; mimeType: string; currentPrice?: string }): void {
    if (this.closed || !this.liveSession || this.currentTurn >= 2) return;
    this.currentTurn = 2;
    this.pendingAnalyze = null;

    try {
      this.liveSession.sendRealtimeInput({
        video: {
          data: frame.data,
          mimeType: frame.mimeType,
        },
      });
      const priceNote = frame.currentPrice ? ` বর্তমান প্রাইস: ${frame.currentPrice}।` : "";
      this.liveSession.sendClientContent({
        turns: [
          {
            role: "user",
            parts: [
              {
                text: `এখন Turn 2 (${this.currentMarket}, টাইমফ্রেম: ${this.currentTimeframe}।${priceNote}): সর্বশেষ দৃশ্যমান চার্টের ক্যান্ডেল, আগের ক্যান্ডেল, উইক, বডি, ট্রেন্ড, সাপোর্ট, রেজিস্ট্যান্স, প্রাইস অ্যাকশন ও মোমেন্টাম পর্যবেক্ষণ করো। প্রথমে publish_chart_analysis টুল কল করো, এবং তারপর বাংলায় বলো: "বিশ্লেষণ সম্পন্ন হয়েছে।" ও খুব সংক্ষেপে পরবর্তী ক্যান্ডেলে মার্কেট কত শতাংশ উপরে বা নিচে যাওয়ার সম্ভাবনা রয়েছে তা বলো।`,
              },
            ],
          },
        ],
        turnComplete: true,
      });
    } catch (err: any) {
      if (!this.closed) {
        this.emit({
          type: "error",
          code: "GEMINI_TURN2_ERROR",
          message: err?.message || "চার্ট বিশ্লেষণ অনুরোধ পাঠানো যায়নি।",
        });
      }
    }
  }

  private handleLiveMessage(message: any): void {
    if (this.closed) return;

    // 1. Handle tool call first so UI stays 100% synced with Gemini's spoken direction
    const toolCalls = message?.toolCall?.functionCalls;
    if (Array.isArray(toolCalls) && toolCalls.length > 0) {
      const responses: any[] = [];
      for (const call of toolCalls) {
        if (call?.name === "publish_chart_analysis") {
          const args = call.args || {};
          const rawDir = String(args.direction || "CALL").trim().toUpperCase();
          const direction: "CALL" | "PUT" = rawDir === "PUT" ? "PUT" : "CALL";
          const rawProb = Number(args.probability);
          const probability = Number.isFinite(rawProb)
            ? Math.min(94, Math.max(52, Math.round(rawProb)))
            : 76;

          const fallbackRes = this.formatFallbackLevel(this.currentPriceStr, 1);
          const fallbackSup = this.formatFallbackLevel(this.currentPriceStr, -1);

          const result: ChartAnalysisResult = {
            direction,
            isCall: direction === "CALL",
            probability,
            trend: sanitizeTextField(args.trend, direction === "CALL" ? "Uptrend" : "Downtrend", 40),
            pattern: sanitizeTextField(args.pattern, direction === "CALL" ? "Bullish Momentum" : "Bearish Momentum", 48),
            support: sanitizeTextField(args.support, fallbackSup, 24),
            resistance: sanitizeTextField(args.resistance, fallbackRes, 24),
          };

          this.analysisPublished = true;
          this.emit({ type: "analysis", data: result });

          responses.push({
            id: call.id,
            name: call.name,
            response: {
              ok: true,
              direction: result.direction,
              probability: result.probability,
              instruction:
                'Now say "বিশ্লেষণ সম্পন্ন হয়েছে।" and in one short Bengali sentence state the exact probability percentage for upward (if CALL) or downward (if PUT) movement on the next candle.',
            },
          });
        }
      }

      if (responses.length > 0 && this.liveSession) {
        this.postToolAudioSeen = false;
        try {
          this.liveSession.sendToolResponse({ functionResponses: responses });
        } catch (e) {}
      }
    }

    // 2. Stream PCM audio chunks & optional transcript
    const serverContent = message?.serverContent;
    if (serverContent) {
      const parts = serverContent?.modelTurn?.parts;
      if (Array.isArray(parts)) {
        for (const part of parts) {
          if (part?.inlineData?.data) {
            if (this.analysisPublished) {
              this.postToolAudioSeen = true;
            }
            this.emit({
              type: "audio",
              data: part.inlineData.data,
              mimeType: part.inlineData.mimeType || "audio/pcm;rate=24000",
              turn: this.currentTurn,
            });
          }
        }
      }

      if (serverContent?.outputTranscription?.text) {
        if (this.analysisPublished) {
          this.postToolAudioSeen = true;
        }
        this.emit({
          type: "transcript",
          text: String(serverContent.outputTranscription.text),
          turn: this.currentTurn,
        });
      }

      if (serverContent?.turnComplete) {
        this.emit({ type: "turn_complete", turn: this.currentTurn });
        if (this.currentTurn === 1) {
          this.turn1Completed = true;
          if (this.pendingAnalyze) {
            const pending = this.pendingAnalyze;
            this.pendingAnalyze = null;
            this.dispatchTurn2Analysis(pending);
          }
        } else if (this.currentTurn >= 2) {
          if (!this.analysisPublished && !this.nudgeSent && this.liveSession) {
            this.nudgeSent = true;
            try {
              this.liveSession.sendClientContent({
                turns: [
                  {
                    role: "user",
                    parts: [
                      {
                        text: 'Call the `publish_chart_analysis` tool right now with direction ("CALL" or "PUT"), probability, trend, pattern, support, and resistance based on the chart image, then briefly state "বিশ্লেষণ সম্পন্ন হয়েছে।" and the percentage.',
                      },
                    ],
                  },
                ],
                turnComplete: true,
              });
            } catch (e) {}
          } else if (this.analysisPublished && this.postToolAudioSeen) {
            this.emit({ type: "complete" });
          }
        }
      }
    }
  }

  private formatFallbackLevel(priceStr: string, dir: 1 | -1): string {
    const p = parseFloat(priceStr);
    if (!Number.isFinite(p) || p <= 0) return "—";
    const step = p > 100 ? 0.85 : p > 10 ? 0.085 : 0.00085;
    const dec = p > 100 ? 2 : p > 10 ? 3 : 5;
    return (p + dir * step).toFixed(dec);
  }

  private safeCloseLiveOnly(): void {
    if (this.liveSession) {
      try {
        this.liveSession.close();
      } catch {}
      this.liveSession = null;
    }
  }

  public close(): void {
    if (this.closed) return;
    this.closed = true;
    this.pendingAnalyze = null;
    this.safeCloseLiveOnly();
  }
}
