import "dotenv/config";
import express from "express";
import http from "http";
import crypto from "crypto";
import path from "path";
import fs from "fs";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import { licenseDb, LicenseRecord, parseDurationToMs } from "./server/db.ts";
import { generateBookmarkletCode, generateRawScriptCode, generateOfflineSignedKey } from "./server/bookmarkletTemplate.ts";
import { runCompleteMultiTimeframeSimulation } from "./src/utils/paperSimulationEngine.ts";
import { GeminiLiveChartSession, getConfiguredGeminiKeys } from "./server/geminiLiveService.ts";

// Safe directory resolver for both dev tsx and bundled CJS production
const getRootDir = () => process.cwd();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "4mb" }));

  // CORS middleware for bookmarklet execution from any trading domain (Quotex, Pocket Option, etc.)
  app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
    res.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
    if (req.method === "OPTIONS") {
      return res.sendStatus(200);
    }
    next();
  });

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", service: "TradePilot AI License Server", timestamp: Date.now() });
  });

  // 1. SECURE LICENSE VERIFICATION ENDPOINT
  // All client bookmarklets hit this endpoint. No Supabase tokens, bot secrets, or direct table credentials are leaked!
  app.post("/api/verify-license", async (req, res) => {
    try {
      const { key, traderId, deviceId } = req.body;
      const cleanKey = (key || "").trim().toUpperCase();
      const inputDeviceId = (deviceId || "").trim();
      const inputTraderId = (traderId || "").trim();

      if (!cleanKey) {
        return res.status(400).json({
          valid: false,
          code: "KEY_REQUIRED",
          reason: "অনুগ্রহ করে একটি সঠিক VIP লাইসেন্স কী দিন।"
        });
      }

      const license = await licenseDb.getLicense(cleanKey);

      if (!license) {
        return res.status(404).json({
          valid: false,
          code: "INVALID_KEY",
          reason: "❌ লাইসেন্স কী-টি ভুল অথবা সঠিক নয়! অনুগ্রহ করে সঠিক VIP কী দিন অথবা @IshakVhai-এর সাথে যোগাযোগ করুন।"
        });
      }

      if (license.active === false) {
        return res.status(403).json({
          valid: false,
          code: "LICENSE_BLOCKED",
          reason: "⛔ এই লাইসেন্স কী-টি স্থগিত বা ব্লক করা হয়েছে! সাহায্যের জন্য @IshakVhai-এর সাথে যোগাযোগ করুন।"
        });
      }

      // 🔒 STRICT TRADER ID LOCK (Anti-Sharing & Required Account Binding)
      // Validate Trader UID BEFORE device registration/limit check
      const expectedTid = license.trader_id ? String(license.trader_id).trim() : "";
      if (!inputTraderId) {
        return res.status(403).json({
          valid: false,
          code: "TRADER_UID_REQUIRED",
          reason: "🔒 আপনার ট্রেডার আইডি এখনো শনাক্ত হয়নি! অনুগ্রহ করে ব্রোকারের প্রোফাইল (Profile / Settings) ওপেন করে আবার চেষ্টা করুন।"
        });
      }
      if (!expectedTid) {
        return res.status(403).json({
          valid: false,
          code: "TRADER_UID_UNBOUND",
          reason: `🔒 এই লাইসেন্স কী-টির সাথে কোনো ট্রেডার আইডি যুক্ত করা নেই! আপনার ট্রেডার আইডি (${inputTraderId}) দিয়ে লাইসেন্স নিতে @IshakVhai-এর সাথে যোগাযোগ করুন।`
        });
      }
      if (expectedTid !== inputTraderId) {
        return res.status(403).json({
          valid: false,
          code: "TRADER_UID_MISMATCH",
          reason: `🔒 ট্রেডার আইডি ম্যাচ করেনি! আপনার অ্যাকাউন্ট আইডি: ${inputTraderId} | অনুমোদিত আইডি: ${expectedTid}`
        });
      }

      // 🔒 DEVICE LIMIT ENFORCEMENT:
      // Supports 1 Device, 2 Devices, 3 Devices, 4, 5, Custom N Devices, or 0 (Unlimited)
      const registeredDevices = (license.device_id || "")
        .split(",")
        .map((d) => d.trim())
        .filter(Boolean);

      let deviceLimit = license.device_limit !== undefined && license.device_limit !== null ? Number(license.device_limit) : 1;
      if (license.note && license.note.includes('[DEV_LIMIT:')) {
        const mDev = license.note.match(/\[DEV_LIMIT:(-?\d+)\]/);
        if (mDev) deviceLimit = Number(mDev[1]);
      }
      if (license.note && (license.note.includes('UNLIMITED') || license.note.includes('[DEV_LIMIT:0]'))) {
        deviceLimit = 0;
      }
      const isUnlimitedDevices = deviceLimit === 0 || deviceLimit === -1 || deviceLimit >= 9999;
      let needSave = false;

      if (inputDeviceId) {
        const alreadyRegistered = registeredDevices.includes(inputDeviceId);
        if (!alreadyRegistered) {
          if (!isUnlimitedDevices && registeredDevices.length >= deviceLimit) {
            return res.status(403).json({
              valid: false,
              code: "DEVICE_LIMIT_REACHED",
              reason: `🔒 ডিভাইস লিমিট শেষ হয়ে গেছে! এই লাইসেন্সটি সর্বোচ্চ ${deviceLimit}টি ডিভাইসে ব্যবহারযোগ্য।`
            });
          }
          // Register this device
          registeredDevices.push(inputDeviceId);
          license.device_id = registeredDevices.join(",");
          needSave = true;
        }
      }

      // ⏱️ FIRST LOGIN ACTIVATION:
      // License countdown starts strictly upon first device login!
      if (!license.first_login_at) {
        license.first_login_at = Date.now();
        // If not a lifetime key, calculate exp from duration_ms starting NOW
        const durMs = license.duration_ms || parseDurationToMs(license.duration || '30d');
        if (license.duration !== 'lifetime' && durMs) {
          license.duration_ms = durMs;
          license.exp = license.first_login_at + durMs;
        }
        needSave = true;
      }

      license.last_used_at = Date.now();
      needSave = true;

      if (needSave) {
        await licenseDb.saveLicense(license);
      }

      // Check Expiration: Auto-delete expired key from database immediately!
      if (license.exp && Date.now() > license.exp) {
        await licenseDb.deleteLicense(license.key);
        return res.status(403).json({
          valid: false,
          expired: true,
          code: "LICENSE_EXPIRED",
          reason: "⏳ আপনার VIP লাইসেন্সের মেয়াদ শেষ হয়ে গেছে! নবায়ন করতে @IshakVhai-এর সাথে যোগাযোগ করুন।"
        });
      }

      return res.json({
        valid: true,
        key: license.key,
        exp: license.exp,
        duration: license.duration,
        tier: license.tier || "VIP",
        traderId: license.trader_id || inputTraderId || "",
        deviceId: license.device_id || inputDeviceId || "",
        isLifetime: license.duration === 'lifetime' || license.exp === null,
        maintenanceMode: licenseDb.getMaintenanceMode(),
        serverTime: Date.now()
      });
    } catch (err: any) {
      console.error("Verification error:", err);
      return res.status(500).json({
        valid: false,
        code: "CONNECTION_ERROR",
        reason: "❌ লাইসেন্স যাচাই করা যায়নি! অনুগ্রহ করে একটু পরে আবার চেষ্টা করুন।"
      });
    }
  });

  // 🛡️ JSONP verification endpoint (bypasses browser connect-src CSP on Quotex)
  const jsonpVerificationHandler = async (req: any, res: any) => {
    const rawCallback = req.query.callback;
    const callbackName = typeof rawCallback === "string" ? rawCallback.replace(/[^a-zA-Z0-9_$.]/g, "") : "ishak_cb";
    const inputKey = typeof req.query.key === "string" ? req.query.key.trim().toUpperCase() : "";
    const inputTraderId = typeof req.query.traderId === "string" ? req.query.traderId.trim() : "";
    const inputDeviceId = typeof req.query.deviceId === "string" ? req.query.deviceId.trim() : "";

    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

    if (!inputKey) {
      return res.send(`${callbackName}(${JSON.stringify({ valid: false, code: "KEY_REQUIRED", reason: "অনুগ্রহ করে একটি সঠিক VIP লাইসেন্স কী দিন।" })});`);
    }

    try {
      const license = await licenseDb.getLicense(inputKey);
      if (!license) {
        return res.send(`${callbackName}(${JSON.stringify({ valid: false, code: "INVALID_KEY", reason: "❌ লাইসেন্স কী-টি ভুল অথবা সঠিক নয়! অনুগ্রহ করে সঠিক VIP কী দিন অথবা @IshakVhai-এর সাথে যোগাযোগ করুন।" })});`);
      }
      if (!license.active) {
        return res.send(`${callbackName}(${JSON.stringify({ valid: false, code: "LICENSE_BLOCKED", reason: "⛔ এই লাইসেন্স কী-টি স্থগিত বা ব্লক করা হয়েছে! সাহায্যের জন্য @IshakVhai-এর সাথে যোগাযোগ করুন।" })});`);
      }
      // 🔒 STRICT TRADER ID LOCK (Validate BEFORE device registration/limit check)
      const expectedJsonpTid = license.trader_id ? String(license.trader_id).trim() : "";
      if (!inputTraderId) {
        return res.send(`${callbackName}(${JSON.stringify({ valid: false, code: "TRADER_UID_REQUIRED", reason: "🔒 আপনার ট্রেডার আইডি এখনো শনাক্ত হয়নি! অনুগ্রহ করে ব্রোকারের প্রোফাইল (Profile / Settings) ওপেন করে আবার চেষ্টা করুন।" })});`);
      }
      if (!expectedJsonpTid) {
        return res.send(`${callbackName}(${JSON.stringify({ valid: false, code: "TRADER_UID_UNBOUND", reason: `🔒 এই লাইসেন্স কী-টির সাথে কোনো ট্রেডার আইডি যুক্ত করা নেই! আপনার ট্রেডার আইডি (${inputTraderId}) দিয়ে লাইসেন্স নিতে @IshakVhai-এর সাথে যোগাযোগ করুন।` })});`);
      }
      if (expectedJsonpTid !== inputTraderId) {
        return res.send(`${callbackName}(${JSON.stringify({ valid: false, code: "TRADER_UID_MISMATCH", reason: `🔒 ট্রেডার আইডি ম্যাচ করেনি! আপনার অ্যাকাউন্ট আইডি: ${inputTraderId} | অনুমোদিত আইডি: ${expectedJsonpTid}` })});`);
      }

      // 🔒 DEVICE LIMIT ENFORCEMENT:
      const registeredDevices = (license.device_id || "")
        .split(",")
        .map((d: string) => d.trim())
        .filter(Boolean);

      let deviceLimit = license.device_limit !== undefined && license.device_limit !== null ? Number(license.device_limit) : 1;
      if (license.note && license.note.includes('[DEV_LIMIT:')) {
        const mDev = license.note.match(/\[DEV_LIMIT:(-?\d+)\]/);
        if (mDev) deviceLimit = Number(mDev[1]);
      }
      if (license.note && (license.note.includes('UNLIMITED') || license.note.includes('[DEV_LIMIT:0]'))) {
        deviceLimit = 0;
      }
      const isUnlimitedDevices = deviceLimit === 0 || deviceLimit === -1 || deviceLimit >= 9999;
      let needSave = false;

      if (inputDeviceId) {
        const alreadyRegistered = registeredDevices.includes(inputDeviceId);
        if (!alreadyRegistered) {
          if (!isUnlimitedDevices && registeredDevices.length >= deviceLimit) {
            return res.send(`${callbackName}(${JSON.stringify({ valid: false, code: "DEVICE_LIMIT_REACHED", reason: `🔒 ডিভাইস লিমিট শেষ হয়ে গেছে! এই লাইসেন্সটি সর্বোচ্চ ${deviceLimit}টি ডিভাইসে ব্যবহারযোগ্য।` })});`);
          }
          registeredDevices.push(inputDeviceId);
          license.device_id = registeredDevices.join(",");
          needSave = true;
        }
      }

      if (!license.first_login_at) {
        license.first_login_at = Date.now();
        const durMs = license.duration_ms || parseDurationToMs(license.duration || '30d');
        if (license.duration !== 'lifetime' && durMs) {
          license.duration_ms = durMs;
          license.exp = license.first_login_at + durMs;
        }
        needSave = true;
      }
      license.last_used_at = Date.now();
      needSave = true;

      if (needSave) {
        await licenseDb.saveLicense(license);
      }

      if (license.exp && Date.now() > license.exp) {
        await licenseDb.deleteLicense(license.key);
        return res.send(`${callbackName}(${JSON.stringify({ valid: false, expired: true, code: "LICENSE_EXPIRED", reason: "⏳ আপনার VIP লাইসেন্সের মেয়াদ শেষ হয়ে গেছে! নবায়ন করতে @IshakVhai-এর সাথে যোগাযোগ করুন।" })});`);
      }

      return res.send(`${callbackName}(${JSON.stringify({
        valid: true,
        key: license.key,
        exp: license.exp,
        duration: license.duration,
        tier: license.tier || "VIP",
        traderId: license.trader_id || inputTraderId || "",
        deviceId: license.device_id || inputDeviceId || "",
        isLifetime: license.duration === 'lifetime' || license.exp === null,
        maintenanceMode: licenseDb.getMaintenanceMode(),
        serverTime: Date.now()
      })});`);
    } catch (err: any) {
      return res.send(`${callbackName}(${JSON.stringify({ valid: false, code: "CONNECTION_ERROR", reason: "❌ লাইসেন্স যাচাই করা যায়নি! অনুগ্রহ করে একটু পরে আবার চেষ্টা করুন।" })});`);
    }
  };

  app.get("/api/verify-jsonp", jsonpVerificationHandler);
  app.get("/api/verify-license-jsonp", jsonpVerificationHandler);

  // 1.4 MAINTENANCE MODE STATUS & TOGGLE ENDPOINTS
  app.get("/api/maintenance-status", (req, res) => {
    return res.json({
      success: true,
      maintenanceMode: licenseDb.getMaintenanceMode()
    });
  });

  app.post("/api/admin/maintenance", async (req, res) => {
    try {
      const { enabled } = req.body;
      const status = await licenseDb.setMaintenanceMode(Boolean(enabled));
      return res.json({
        success: true,
        maintenanceMode: status,
        message: status ? "Bot maintenance mode enabled!" : "Bot maintenance mode disabled!"
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 1.5 ADMIN AUTHENTICATION ENDPOINTS
  app.post("/api/admin/login", (req, res) => {
    const { password } = req.body;
    if (!password) {
      return res.status(400).json({ success: false, error: "Password is required!" });
    }
    const isValid = licenseDb.verifyAdminPassword(password);
    if (!isValid) {
      return res.status(401).json({ success: false, error: "Incorrect admin password! Please enter the valid password." });
    }
    const token = Buffer.from(`ishak_admin_session_${Date.now()}`).toString("base64");
    return res.json({ success: true, token });
  });

  app.post("/api/admin/change-password", async (req, res) => {
    const { oldPassword, newPassword } = req.body;
    if (!oldPassword || !newPassword) {
      return res.status(400).json({ success: false, error: "Both current and new passwords are required!" });
    }
    const result = await licenseDb.changeAdminPassword(oldPassword, newPassword);
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({ success: true, message: "Admin password changed successfully!" });
  });

  // 2. ADMIN LICENSE MANAGEMENT ENDPOINTS
  app.get("/api/keys", async (req, res) => {
    try {
      const keys = await licenseDb.getAllLicenses();
      res.json({ success: true, keys, isSupabaseActive: licenseDb.isSupabaseActive() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get("/api/keys/:key", async (req, res) => {
    try {
      const cleanKey = (req.params.key || "").trim().toUpperCase();
      if (!cleanKey) {
        return res.status(400).json({ valid: false, success: false, reason: "No key provided" });
      }
      const license = await licenseDb.getLicense(cleanKey);
      if (!license) {
        return res.status(404).json({
          valid: false,
          success: false,
          code: "INVALID_KEY",
          reason: "❌ লাইসেন্স কী-টি ভুল অথবা সঠিক নয়! অনুগ্রহ করে সঠিক VIP কী দিন অথবা @IshakVhai-এর সাথে যোগাযোগ করুন।"
        });
      }
      return res.json({
        valid: license.active !== false,
        success: true,
        key: license.key,
        active: license.active,
        tier: license.tier || "VIP",
        duration: license.duration || "30d",
        duration_ms: license.duration_ms,
        exp: license.exp,
        first_login_at: license.first_login_at,
        traderId: license.trader_id || "",
        deviceId: license.device_id || "",
        deviceLimit: license.device_limit !== undefined ? license.device_limit : 1,
        note: license.note || "",
        license: {
          key: license.key,
          active: license.active,
          tier: license.tier,
          duration: license.duration,
          duration_ms: license.duration_ms,
          exp: license.exp,
          first_login_at: license.first_login_at,
          trader_id: license.trader_id || '',
          device_id: license.device_id || '',
          device_limit: license.device_limit !== undefined ? license.device_limit : 1,
          note: license.note || ''
        }
      });
    } catch (err: any) {
      return res.status(500).json({ valid: false, success: false, error: err.message });
    }
  });

  app.post("/api/keys", async (req, res) => {
    try {
      const { key, tier, duration, customValue, customUnit, traderId, note, deviceLimit } = req.body;

      let finalKey = (key || "").trim().toUpperCase();
      if (!finalKey) {
        let durCode = (duration || "30D").toUpperCase();
        if (customUnit && customValue) {
          durCode = customUnit === 'lifetime' ? 'LIFE' : `${customValue}${customUnit === 'minutes' ? 'M' : customUnit === 'hours' ? 'H' : 'D'}`.toUpperCase();
        }
        finalKey = generateOfflineSignedKey(tier || "VIP", durCode);
      }

      const existing = await licenseDb.getLicense(finalKey);
      if (existing) {
        return res.status(400).json({ success: false, error: "License key already exists!" });
      }

      let parsedDurationMs: number | null = null;
      let finalDurationStr = duration || "30d";

      if (customUnit && customValue) {
        const num = Math.max(1, parseInt(customValue, 10) || 1);
        if (customUnit === 'minutes') {
          parsedDurationMs = num * 60 * 1000;
          finalDurationStr = `${num}m`;
        } else if (customUnit === 'hours') {
          parsedDurationMs = num * 3600 * 1000;
          finalDurationStr = `${num}h`;
        } else if (customUnit === 'days') {
          parsedDurationMs = num * 86400 * 1000;
          finalDurationStr = `${num}d`;
        } else if (customUnit === 'lifetime') {
          parsedDurationMs = null;
          finalDurationStr = 'lifetime';
        }
      } else {
        parsedDurationMs = parseDurationToMs(finalDurationStr);
      }

      let parsedDeviceLimit = 1;
      if (deviceLimit !== undefined && deviceLimit !== null) {
        if (deviceLimit === 'unlimited' || deviceLimit === 0 || deviceLimit === -1 || (typeof deviceLimit === 'string' && deviceLimit.toLowerCase().includes('unlimited'))) {
          parsedDeviceLimit = 0;
        } else {
          parsedDeviceLimit = Math.max(0, Number(deviceLimit));
        }
      }

      let finalNote = (note || "").trim();
      if (parsedDeviceLimit === 0 || parsedDeviceLimit === -1) {
        if (!finalNote.includes('[DEV_LIMIT:0]')) {
          finalNote = (finalNote ? finalNote + ' ' : '') + '[DEV_LIMIT:0] [UNLIMITED_DEVICES]';
        }
      } else {
        if (!finalNote.includes('[DEV_LIMIT:')) {
          finalNote = (finalNote ? finalNote + ' ' : '') + `[DEV_LIMIT:${parsedDeviceLimit}]`;
        }
      }

      const newRecord: LicenseRecord = {
        key: finalKey,
        active: true,
        tier: (tier || "VIP").toUpperCase(),
        duration: finalDurationStr,
        duration_ms: parsedDurationMs,
        exp: null, // Calculated strictly on first login!
        first_login_at: null,
        device_id: "",
        device_limit: parsedDeviceLimit,
        trader_id: (traderId || "").trim(),
        created_at: Date.now(),
        last_used_at: null,
        note: finalNote
      };

      await licenseDb.saveLicense(newRecord);
      res.status(201).json({ success: true, key: newRecord });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.patch("/api/keys/:key", async (req, res) => {
    try {
      const keyParam = req.params.key.trim().toUpperCase();
      const existing = await licenseDb.getLicense(keyParam);
      if (!existing) {
        return res.status(404).json({ success: false, error: "Key not found" });
      }

      const { active, traderId, extendDays, extendHours, extendMinutes, extendValue, extendUnit, extendMs, resetDevice, note, deviceLimit } = req.body;

      if (typeof active === "boolean") {
        existing.active = active;
      }
      if (typeof traderId === "string") {
        existing.trader_id = traderId.trim();
      }
      if (typeof note === "string") {
        existing.note = note.trim();
      }
      if (resetDevice === true) {
        existing.device_id = "";
      }
      if (deviceLimit !== undefined) {
        existing.device_limit = Number(deviceLimit);
      }

      // Calculate extension in milliseconds
      let addMs = 0;
      if (extendMs) {
        addMs = Number(extendMs);
      } else if (extendValue && extendUnit) {
        const val = Number(extendValue);
        const unit = String(extendUnit).toLowerCase();
        if (unit === 'minutes' || unit === 'minute' || unit === 'min' || unit === 'm') {
          addMs = val * 60 * 1000;
        } else if (unit === 'hours' || unit === 'hour' || unit === 'h') {
          addMs = val * 3600 * 1000;
        } else if (unit === 'days' || unit === 'day' || unit === 'd') {
          addMs = val * 86400 * 1000;
        }
      } else if (extendDays) {
        addMs = Number(extendDays) * 86400000;
      } else if (extendHours) {
        addMs = Number(extendHours) * 3600000;
      } else if (extendMinutes) {
        addMs = Number(extendMinutes) * 60000;
      }

      if (addMs > 0) {
        const now = Date.now();
        if (existing.exp !== null && existing.exp !== undefined) {
          const baseExp = existing.exp > now ? existing.exp : now;
          existing.exp = baseExp + addMs;
        } else {
          // Key has not been activated yet - increase duration_ms
          const existingMs = existing.duration_ms || parseDurationToMs(existing.duration || '30d') || (30 * 86400000);
          existing.duration_ms = existingMs + addMs;
        }
        existing.active = true;
      }

      await licenseDb.saveLicense(existing);
      res.json({ success: true, key: existing });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete("/api/keys/:key", async (req, res) => {
    try {
      const keyParam = req.params.key.trim().toUpperCase();
      await licenseDb.deleteLicense(keyParam);
      res.json({ success: true, deletedKey: keyParam });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2.5. BACKGROUND PAPER / HISTORICAL SIMULATION ACCURACY REPORT ENDPOINT
  app.get("/api/simulation-report", (req, res) => {
    try {
      const report = runCompleteMultiTimeframeSimulation();
      res.json({ success: true, report });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3. SUPABASE CONFIGURATION & STATUS ENDPOINT
  app.get("/api/supabase/status", (req, res) => {
    const status = licenseDb.getStatus();
    res.json({
      ...status,
      schemaSql: `-- ========================================================
-- 🛡️ TRADEPILOT AI VIP LICENSE DATABASE SCHEMA (SUPABASE)
-- Run this entire script in Supabase -> SQL Editor -> New query -> Run
-- ========================================================

-- 1. Create the licenses table if not exists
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

-- 2. Enable Row Level Security (RLS)
ALTER TABLE public.ishak_licenses ENABLE ROW LEVEL SECURITY;

-- 3. Drop existing policy if it already exists to avoid "policy already exists" error
DROP POLICY IF EXISTS "Allow server service full access" ON public.ishak_licenses;
DROP POLICY IF EXISTS "Public access policy" ON public.ishak_licenses;

-- 4. Create clean full access policy (for service role and backend proxy)
CREATE POLICY "Allow server service full access" 
  ON public.ishak_licenses 
  FOR ALL 
  USING (true) 
  WITH CHECK (true);

-- 5. Insert initial master keys safely (will not error if already exists)
INSERT INTO public.ishak_licenses (key, active, tier, duration, exp, created_at, note)
VALUES 
  ('TP-VIP-PRO-2025', true, 'VIP', '30d', NULL, EXTRACT(EPOCH FROM NOW()) * 1000, 'Master VIP Key'),
  ('TP-LIFETIME-DEMO', true, 'LIFETIME', 'lifetime', NULL, EXTRACT(EPOCH FROM NOW()) * 1000, 'Lifetime Key')
ON CONFLICT (key) DO NOTHING;`
    });
  });

  app.post("/api/supabase/config", (req, res) => {
    const { url, key } = req.body;
    if (!url || !key) {
      return res.status(400).json({ success: false, error: "Both url and key are required" });
    }
    const success = licenseDb.initSupabase(url, key);
    res.json({ success, status: licenseDb.getStatus() });
  });

  // 4. DIRECT JAVASCRIPT SERVING ENDPOINTS (/bot.js & /loader.js)
  // Allows loading the complete updated bot code from an external URL!
  const serveBotScript = async (req: express.Request, res: express.Response) => {
    const host = req.get("host") || "localhost:3000";
    const protocol = req.protocol === "https" || req.get("x-forwarded-proto") === "https" ? "https" : "http";
    const baseUrl = `${protocol}://${host}`;

    const supabaseUrl = licenseDb.getSupabaseUrl();
    const supabaseKey = licenseDb.getSupabaseKey();

    // Fetch active licenses to bake into the script for offline / CSP-safe instant execution
    const all = await licenseDb.getAllLicenses().catch(() => []);
    const builtinLicenses: Record<string, any> = {};
    for (const item of all) {
      if (item.active) {
        builtinLicenses[item.key.toUpperCase()] = {
          active: item.active,
          tier: item.tier,
          duration: item.duration,
          duration_ms: item.duration_ms,
          exp: item.exp,
          first_login_at: item.first_login_at,
          trader_id: item.trader_id || '',
          device_id: item.device_id || '',
          device_limit: item.device_limit !== undefined && item.device_limit !== null ? item.device_limit : 1,
          note: item.note || ''
        };
      }
    }

    const rawCode = generateRawScriptCode(baseUrl, supabaseUrl, supabaseKey, builtinLicenses);
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.send(rawCode);
  };

  app.get("/bot.js", serveBotScript);
  app.get("/loader.js", serveBotScript);

  // 4b. DIRECT TPDTOL.JS SERVING ENDPOINT (Quotex Profile & Leaderboard Tool)
  app.get("/tpdtol.js", (req: express.Request, res: express.Response) => {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    const filePath = path.join(process.cwd(), "public", "tpdtol.js");
    if (fs.existsSync(filePath)) {
      res.sendFile(filePath);
    } else {
      const rootPath = path.join(process.cwd(), "tpdtol.js");
      if (fs.existsSync(rootPath)) {
        res.sendFile(rootPath);
      } else {
        res.status(404).send("// tpdtol.js not found");
      }
    }
  });

  // 5. BOOKMARKLET GENERATION ENDPOINT
  app.get("/api/bookmarklet-code", async (req, res) => {
    const host = req.get("host") || "localhost:3000";
    const protocol = req.protocol === "https" || req.get("x-forwarded-proto") === "https" ? "https" : "http";
    const baseUrl = `${protocol}://${host}`;

    const supabaseUrl = licenseDb.getSupabaseUrl();
    const supabaseKey = licenseDb.getSupabaseKey();

    const all = await licenseDb.getAllLicenses().catch(() => []);
    const builtinLicenses: Record<string, any> = {};
    for (const item of all) {
      if (item.active) {
        builtinLicenses[item.key.toUpperCase()] = {
          active: item.active,
          tier: item.tier,
          duration: item.duration,
          duration_ms: item.duration_ms,
          exp: item.exp,
          first_login_at: item.first_login_at,
          trader_id: item.trader_id || '',
          device_id: item.device_id || '',
          device_limit: item.device_limit !== undefined && item.device_limit !== null ? item.device_limit : 1,
          note: item.note || ''
        };
      }
    }

    const code = generateBookmarkletCode(baseUrl, supabaseUrl, supabaseKey, builtinLicenses);
    const scriptUrl = `${baseUrl}/loader.js`;
    const encodedUrl = Buffer.from(scriptUrl).toString("base64");
    
    // Obfuscated Base64 Short Loader (Exact system requested by user)
    const obfuscatedLoader = `javascript:(function(){var u=atob('${encodedUrl}');var s=document.createElement('script');s.src=u+'?t='+Date.now();document.head.appendChild(s);})();`;
    const formattedObfuscatedLoader = `javascript:(function(){\\n  var u = atob('${encodedUrl}');\\n  var s = document.createElement('script');\\n  s.src = u + '?t=' + Date.now();\\n  document.head.appendChild(s);\\n})();`;

    const shortLoader = `javascript:(function(){var s=document.createElement('script');s.src='${scriptUrl}?t='+Date.now();document.body.appendChild(s);})();`;

    res.json({
      baseUrl,
      code,
      bookmarkletUrl: code.replace(/\\n\\s*/g, " "),
      scriptUrl,
      encodedUrl,
      obfuscatedLoader,
      formattedObfuscatedLoader,
      shortLoader
    });
  });

  // 6. GEMINI LIVE CHART ASSISTANT (Server-Side Only Keys + One-Click Transient Sessions)
  const sseSessions = new Map<string, GeminiLiveChartSession>();

  app.get("/api/gemini-live/status", (_req, res) => {
    const keys = getConfiguredGeminiKeys();
    res.json({ configured: keys.length > 0, keyCount: keys.length });
  });

  app.post("/api/gemini-live-sse/start", async (req, res) => {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (typeof (res as any).flushHeaders === "function") {
      (res as any).flushHeaders();
    }

    const sessionId = crypto.randomBytes(12).toString("hex");
    let closed = false;

    const writeSse = (payload: any) => {
      if (closed || res.writableEnded) return;
      try {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      } catch {}
    };

    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearTimeout(maxLifeTimer);
      const s = sseSessions.get(sessionId);
      if (s) {
        s.close();
        sseSessions.delete(sessionId);
      }
    };

    const maxLifeTimer = setTimeout(cleanup, 45000);

    const session = new GeminiLiveChartSession((ev) => {
      writeSse(ev);
      if (ev.type === "error" || ev.type === "complete") {
        // Keep stream briefly open only if complete needs final flush, then end cleanly
        if (ev.type === "error") {
          cleanup();
          if (!res.writableEnded) res.end();
        }
      }
    });
    sseSessions.set(sessionId, session);
    writeSse({ type: "session_id", sessionId });

    req.on("close", cleanup);
    res.on("close", cleanup);

    const { market, timeframe, currentPrice, chartImageBase64, chartMimeType } = req.body || {};
    await session.start({
      market,
      timeframe,
      currentPrice,
      chartImageBase64,
      chartMimeType,
    });
  });

  app.post("/api/gemini-live-sse/analyze", (req, res) => {
    const { sessionId, chartImageBase64, chartMimeType, currentPrice } = req.body || {};
    const session = typeof sessionId === "string" ? sseSessions.get(sessionId) : undefined;
    if (!session) {
      return res.status(404).json({ ok: false, error: "Session not found or expired" });
    }
    session.submitAnalyzeFrame(chartImageBase64, chartMimeType, currentPrice);
    res.json({ ok: true });
  });

  app.post("/api/gemini-live-sse/close", (req, res) => {
    const { sessionId } = req.body || {};
    const session = typeof sessionId === "string" ? sseSessions.get(sessionId) : undefined;
    if (session) {
      session.close();
      sseSessions.delete(sessionId);
    }
    res.json({ ok: true });
  });

  const httpServer = http.createServer(app);
  const geminiWss = new WebSocketServer({
    noServer: true,
    maxPayload: 4 * 1024 * 1024,
  });

  httpServer.on("upgrade", (req, socket, head) => {
    try {
      const urlPath = (req.url || "").split("?")[0];
      if (urlPath === "/api/gemini-live-ws") {
        geminiWss.handleUpgrade(req, socket, head, (ws) => {
          geminiWss.emit("connection", ws, req);
        });
      }
    } catch {
      try {
        socket.destroy();
      } catch {}
    }
  });

  geminiWss.on("connection", (ws: WebSocket) => {
    let liveController: GeminiLiveChartSession | null = null;
    const maxLifeTimer = setTimeout(() => {
      try {
        ws.close(1000, "Session timeout");
      } catch {}
    }, 45000);

    const safeSend = (payload: any) => {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(payload));
        } catch {}
      }
    };

    const cleanup = () => {
      clearTimeout(maxLifeTimer);
      if (liveController) {
        liveController.close();
        liveController = null;
      }
    };

    ws.on("message", async (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        safeSend({ type: "error", code: "BAD_JSON", message: "Invalid JSON payload" });
        return;
      }

      if (msg?.type === "start") {
        if (liveController) {
          liveController.close();
        }
        liveController = new GeminiLiveChartSession((ev) => safeSend(ev));
        await liveController.start({
          market: msg.market,
          timeframe: msg.timeframe,
          currentPrice: msg.currentPrice,
          chartImageBase64: msg.chartImageBase64,
          chartMimeType: msg.chartMimeType,
        });
      } else if (msg?.type === "analyze") {
        if (liveController) {
          liveController.submitAnalyzeFrame(msg.chartImageBase64, msg.chartMimeType, msg.currentPrice);
        }
      } else if (msg?.type === "close") {
        cleanup();
        try {
          ws.close(1000, "Client finished");
        } catch {}
      }
    });

    ws.on("close", cleanup);
    ws.on("error", cleanup);
  });

  // Vite middleware in dev or static files in production
  if (process.env.NODE_ENV !== "production") {
    const isHmrDisabled = process.env.DISABLE_HMR === "true";
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: isHmrDisabled ? false : { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 TradePilot AI Supabase Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
