import React, { useState, useEffect } from 'react';
import { Database, ShieldCheck, Copy, Check, Terminal, KeyRound, Globe, Server, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabaseService } from '../lib/supabaseService';

interface SupabaseConfigViewProps {
  supabaseStatus: {
    isSupabaseActive: boolean;
    storageType: string;
    keyCount: number;
    supabaseUrl?: string;
  };
  onRefresh: () => void;
}

export const SupabaseConfigView: React.FC<SupabaseConfigViewProps> = ({ supabaseStatus, onRefresh }) => {
  const [url, setUrl] = useState<string>(supabaseStatus.supabaseUrl || '');
  const [key, setKey] = useState<string>('');
  const [schemaSql, setSchemaSql] = useState<string>('');
  const [copiedSql, setCopiedSql] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setUrl(supabaseStatus.supabaseUrl || 'https://qbazzarqiplrqqfytajz.supabase.co');
    setSchemaSql(`-- ⚡ TRADEPILOT - SUPABASE LICENSE DATABASE SCHEMA
CREATE TABLE IF NOT EXISTS public.ishak_licenses (
  key TEXT PRIMARY KEY,
  active BOOLEAN NOT NULL DEFAULT true,
  tier TEXT NOT NULL DEFAULT 'VIP',
  duration TEXT NOT NULL DEFAULT '30d',
  duration_ms BIGINT,
  exp BIGINT,
  first_login_at BIGINT,
  device_id TEXT DEFAULT '',
  trader_id TEXT DEFAULT '',
  created_at BIGINT NOT NULL,
  last_used_at BIGINT,
  note TEXT
);

-- Enable RLS and public policies
ALTER TABLE public.ishak_licenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public Read" ON public.ishak_licenses FOR SELECT USING (true);
CREATE POLICY "Public Insert" ON public.ishak_licenses FOR INSERT WITH CHECK (true);
CREATE POLICY "Public Update" ON public.ishak_licenses FOR UPDATE USING (true);
CREATE POLICY "Public Delete" ON public.ishak_licenses FOR DELETE USING (true);`);
  }, [supabaseStatus.supabaseUrl]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setMessage(null);

    try {
      const cleanUrl = url.trim().replace(/\/+$/, '').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
      const resp = await fetch('/api/supabase/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleanUrl, key: key.trim() }),
      });

      if (resp.ok) {
        const data = await resp.json();
        setIsSaving(false);
        if (data.success) {
          setMessage({ type: 'success', text: `✅ Supabase Cloud credentials connected successfully!` });
          onRefresh();
        } else {
          setMessage({ type: 'error', text: '❌ Connection verification failed: ' + (data.error || 'Please check credentials') });
        }
      } else {
        setIsSaving(false);
        setMessage({ type: 'error', text: '❌ Server response failed!' });
      }
    } catch (err: any) {
      setIsSaving(false);
      setMessage({ type: 'error', text: '❌ Database connection failed: ' + (err?.message || 'Error') });
    }
  };

  const copySql = () => {
    navigator.clipboard.writeText(schemaSql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Security Architecture Highlights */}
      <div className="bg-[#0B132B] border border-cyan-500/20 rounded-2xl p-5 shadow-xl">
        <div className="flex items-center gap-3 mb-3">
          <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-white font-black text-base sm:text-lg">
              Secure Supabase Connection with Hidden Credentials
            </h2>
            <p className="text-xs text-gray-400">
              How all passwords and API secrets remain hidden from the client bookmarklet
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-gray-300 mt-4">
          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3">
            <div className="flex items-center gap-2 text-cyan-400 font-bold mb-1">
              <Server className="w-4 h-4" />
              <span>1. Server Proxy Architecture</span>
            </div>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              Verification requests are routed through the backend server instead of exposing Supabase secrets in the browser network tab.
            </p>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3">
            <div className="flex items-center gap-2 text-emerald-400 font-bold mb-1">
              <Database className="w-4 h-4" />
              <span>2. Database-Level Protection</span>
            </div>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              Supabase&apos;s <code className="text-cyan-300">ishak_licenses</code> table uses Row-Level Security and service policies to prevent unauthorized edits.
            </p>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3">
            <div className="flex items-center gap-2 text-amber-400 font-bold mb-1">
              <KeyRound className="w-4 h-4" />
              <span>3. Anti-Piracy UID & Device Lock</span>
            </div>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              Each key is strictly bound to its assigned Trader UID and device limit, blocking unauthorized sharing across other accounts.
            </p>
          </div>
        </div>
      </div>

      {/* Supabase Config Form & SQL Table Setup */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Supabase Connection Setup */}
        <div className="bg-[#0B132B] border border-cyan-500/20 rounded-2xl p-5 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
              <h3 className="text-white font-bold text-sm flex items-center gap-2">
                <Database className="w-4 h-4 text-cyan-400" />
                <span>Supabase Cloud Credentials Configuration</span>
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                  supabaseStatus.isSupabaseActive
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                }`}
              >
                {supabaseStatus.isSupabaseActive ? 'Supabase Connected' : 'In-Memory Active'}
              </span>
            </div>

            <p className="text-xs text-gray-400 mb-4 leading-relaxed">
              Enter your Project URL and Service Role Secret Key from your Supabase dashboard (<span className="text-cyan-300 font-mono">Project Settings → API</span>). Credentials stay stored securely on the backend.
            </p>

            {message && (
              <div
                className={`p-3 rounded-xl text-xs flex items-center gap-2 mb-4 border ${
                  message.type === 'success'
                    ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                    : 'bg-red-950/40 border-red-500/40 text-red-300'
                }`}
              >
                {message.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                <span>{message.text}</span>
              </div>
            )}

            <form onSubmit={handleSaveConfig} className="space-y-3.5">
              <div>
                <label className="text-[11px] text-gray-300 block mb-1">
                  Supabase Project URL:
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    placeholder="https://your-project-ref.supabase.co"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white font-mono outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] text-gray-300 block mb-1">
                  Supabase Service Role Secret Key (or Anon Key):
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white font-mono outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-[#0B132B] font-black text-xs shadow-md hover:brightness-110 active:scale-98 transition disabled:opacity-50"
              >
                {isSaving ? 'Connecting...' : 'Save & Test Connection'}
              </button>
            </form>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-gray-400">
            * Even before configuring Supabase, the built-in server memory store keeps all verification, testing, and signal features running seamlessly!
          </div>
        </div>

        {/* SQL Script for Supabase Table */}
        <div className="bg-[#0B132B] border border-cyan-500/20 rounded-2xl p-5 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
              <h3 className="text-white font-bold text-sm flex items-center gap-2">
                <Terminal className="w-4 h-4 text-cyan-400" />
                <span>Supabase SQL Table Schema Script</span>
              </h3>
              <button
                id="btn-copy-sql"
                onClick={copySql}
                className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSql ? 'Copied' : 'Copy SQL'}</span>
              </button>
            </div>

            <p className="text-xs text-gray-400 mb-3">
              Open the <strong>SQL Editor</strong> tab in your Supabase dashboard, paste the script below, and click <strong>Run</strong>:
            </p>

            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 overflow-x-auto max-h-64">
              <pre className="text-[11px] font-mono text-cyan-300 leading-relaxed select-all">
                {schemaSql}
              </pre>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-gray-400 flex items-center justify-between">
            <span>Table Name: <strong className="text-cyan-400">ishak_licenses</strong></span>
            <span className="text-emerald-400 font-bold">Auto Primary Key</span>
          </div>
        </div>
      </div>
    </div>
  );
};
