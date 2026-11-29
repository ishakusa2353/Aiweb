import React, { useState } from 'react';
import { 
  CheckCircle2, 
  Circle, 
  Copy, 
  Check, 
  ExternalLink, 
  Database, 
  Github, 
  Lock, 
  ShieldCheck, 
  Cpu, 
  Sparkles, 
  ChevronRight,
  Terminal,
  Zap
} from 'lucide-react';

interface SetupGuideViewProps {
  supabaseStatus: {
    isSupabaseActive: boolean;
    storageType: string;
    keyCount: number;
    supabaseUrl?: string;
  };
  onGoToSupabase: () => void;
  onGoToBookmarklet: () => void;
  onOpenChangePass: () => void;
}

export const SetupGuideView: React.FC<SetupGuideViewProps> = ({
  supabaseStatus,
  onGoToSupabase,
  onGoToBookmarklet,
  onOpenChangePass,
}) => {
  const [copiedIndex, setCopiedIndex] = useState<string | null>(null);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(id);
    setTimeout(() => setCopiedIndex(null), 2500);
  };

  const sqlCode = `-- Paste into Supabase SQL Editor and click Run:
CREATE TABLE IF NOT EXISTS ishak_licenses (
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

-- Enable RLS:
ALTER TABLE ishak_licenses ENABLE ROW LEVEL SECURITY;

-- Access permission policy:
CREATE POLICY "Allow server service full access" ON ishak_licenses FOR ALL USING (true);`;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Banner: Architecture & Overview */}
      <div className="bg-gradient-to-r from-[#0B132B] via-[#0F1C3F] to-[#070D1E] border-2 border-cyan-500/30 rounded-3xl p-6 sm:p-7 shadow-[0_0_40px_rgba(0,229,255,0.15)] relative overflow-hidden">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 text-xs font-black uppercase">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>TRADEPILOT MASTER ARCHITECTURE GUIDE</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white">
              Required Information & Step-by-Step Setup Guide
            </h2>
            <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
              To keep your bot system 100% secure, professional, and permanently reliable, you need the <span className="text-cyan-400 font-bold">5 essential credentials</span> below. Follow the step-by-step instructions to get started smoothly.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 w-full lg:w-auto shrink-0">
            <div className="p-3.5 rounded-2xl bg-black/40 border border-slate-700/80 space-y-1">
              <span className="text-[11px] text-gray-400 block font-medium">Database Connection</span>
              <div className="flex items-center gap-1.5 font-bold text-xs">
                <span className={`w-2 h-2 rounded-full ${supabaseStatus.isSupabaseActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                <span className={supabaseStatus.isSupabaseActive ? 'text-emerald-300' : 'text-amber-300'}>
                  {supabaseStatus.isSupabaseActive ? 'Supabase Active' : 'Local Memory'}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-black/40 border border-slate-700/80 space-y-1">
              <span className="text-[11px] text-gray-400 block font-medium">Admin Security</span>
              <div className="flex items-center gap-1.5 font-bold text-xs text-cyan-300">
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                <span>Protected (ishakdevos)</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5 Essential Information Checklist Cards */}
      <div className="bg-[#0B132B] border border-slate-800 rounded-3xl p-6 shadow-xl space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <h3 className="text-white font-bold text-base flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-cyan-400" />
            <span>5 Required Specifications Checklist</span>
          </h3>
          <span className="text-xs text-gray-400 font-mono">5 OF 5 SPECIFICATIONS</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* 1. Supabase URL */}
          <div className="p-4 rounded-2xl bg-[#070D1E] border border-cyan-500/20 space-y-2 hover:border-cyan-500/40 transition">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-cyan-400 font-bold text-xs">
                <Database className="w-4 h-4" />
                <span>1. Supabase Project URL</span>
              </div>
              {supabaseStatus.isSupabaseActive ? (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">Connected</span>
              ) : (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">Required</span>
              )}
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              Found in your Supabase project under Settings ➔ API (e.g. <code className="text-cyan-300">https://xyz.supabase.co</code>).
            </p>
            <button
              onClick={onGoToSupabase}
              className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold flex items-center gap-1 pt-1"
            >
              <span>Go to Setup Tab</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 2. Supabase Key */}
          <div className="p-4 rounded-2xl bg-[#070D1E] border border-cyan-500/20 space-y-2 hover:border-cyan-500/40 transition">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-teal-400 font-bold text-xs">
                <Lock className="w-4 h-4" />
                <span>2. Supabase API Key</span>
              </div>
              {supabaseStatus.isSupabaseActive ? (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">Saved</span>
              ) : (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">Required</span>
              )}
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              Your <code className="text-teal-300">service_role secret</code> or <code className="text-teal-300">anon public key</code> from Supabase Settings ➔ API.
            </p>
            <button
              onClick={onGoToSupabase}
              className="text-xs text-teal-400 hover:text-teal-300 font-semibold flex items-center gap-1 pt-1"
            >
              <span>Configure Key</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 3. GitHub Repository */}
          <div className="p-4 rounded-2xl bg-[#070D1E] border border-cyan-500/20 space-y-2 hover:border-cyan-500/40 transition">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-purple-400 font-bold text-xs">
                <Github className="w-4 h-4" />
                <span>3. GitHub Repository & File</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">loader.js</span>
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              A public GitHub repository (e.g. <code className="text-purple-300">ishak-bot</code>) containing your <code className="text-purple-300">loader.js</code> script.
            </p>
            <a
              href="https://github.com/new"
              target="_blank"
              rel="noreferrer"
              className="text-xs text-purple-400 hover:text-purple-300 font-semibold flex items-center gap-1 pt-1"
            >
              <span>Create New Repository ↗</span>
            </a>
          </div>

          {/* 4. jsDelivr CDN Link */}
          <div className="p-4 rounded-2xl bg-[#070D1E] border border-cyan-500/20 space-y-2 hover:border-cyan-500/40 transition">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs">
                <Zap className="w-4 h-4" />
                <span>4. jsDelivr Fast CDN Link</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">Free</span>
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              CDN URL format for your GitHub file: <br />
              <code className="text-emerald-300 break-all text-[10px]">https://cdn.jsdelivr.net/gh/USERNAME/ishak-bot@main/loader.js</code>
            </p>
            <button
              onClick={onGoToBookmarklet}
              className="text-xs text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1 pt-1"
            >
              <span>Generate atob Short Code</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 5. Admin Password */}
          <div className="p-4 rounded-2xl bg-[#070D1E] border border-cyan-500/20 space-y-2 hover:border-cyan-500/40 transition">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-xs">
                <Lock className="w-4 h-4" />
                <span>5. Admin Security Password</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">ishakdevos</span>
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              Default password: <code className="text-amber-300 font-bold">ishakdevos</code>. You can update it anytime from inside the admin dashboard.
            </p>
            <button
              onClick={onOpenChangePass}
              className="text-xs text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1 pt-1"
            >
              <span>Change Password</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 6. Device Lock Rule */}
          <div className="p-4 rounded-2xl bg-[#070D1E] border border-cyan-500/20 space-y-2 hover:border-cyan-500/40 transition">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sky-400 font-bold text-xs">
                <Cpu className="w-4 h-4" />
                <span>6. Auto Device & UID Lock</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30">Active</span>
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              Keys are locked to the assigned Trader UID and device limit. If a user switches devices, reset their device lock in 1 click from the Admin Panel.
            </p>
            <span className="text-[11px] text-sky-300/70 block pt-1 font-mono">1 Key = 1 Trader UID Protected</span>
          </div>
        </div>
      </div>

      {/* Step-by-Step Practical Walkthrough with Code Snippets */}
      <div className="space-y-4">
        <h3 className="text-white font-bold text-lg flex items-center gap-2">
          <Terminal className="w-5 h-5 text-cyan-400" />
          <span>Step-by-Step Practical Execution Guide</span>
        </h3>

        {/* Step 1: SQL Code */}
        <div className="bg-[#0B132B] border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-black text-cyan-400 uppercase tracking-wide">Step 1</span>
              <h4 className="text-white font-bold text-base">Create Database Table in Supabase (SQL Query)</h4>
            </div>
            <button
              onClick={() => handleCopy(sqlCode, 'sql')}
              className="px-4 py-2 rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/30 transition text-xs font-bold flex items-center gap-1.5"
            >
              {copiedIndex === 'sql' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span>{copiedIndex === 'sql' ? 'SQL Copied!' : 'Copy SQL Code'}</span>
            </button>
          </div>
          <p className="text-xs text-gray-400">
            Log in to <a href="https://supabase.com" target="_blank" rel="noreferrer" className="text-cyan-300 underline">Supabase.com</a>, open your project&apos;s <strong>SQL Editor</strong>, paste the code below, and click <strong>Run</strong>:
          </p>
          <pre className="p-4 rounded-2xl bg-black/70 border border-slate-800 text-cyan-300 font-mono text-xs overflow-x-auto select-all leading-relaxed">
            {sqlCode}
          </pre>
        </div>

        {/* Step 2: GitHub File */}
        <div className="bg-[#0B132B] border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-3">
          <span className="text-xs font-black text-purple-400 uppercase tracking-wide">Step 2</span>
          <h4 className="text-white font-bold text-base">Upload & Publish loader.js on GitHub</h4>
          <p className="text-xs text-gray-400 leading-relaxed">
            1. Create a public GitHub repository named <strong>ishak-bot</strong>.<br />
            2. Create a new file named <strong>loader.js</strong>, paste the full code from the server, and commit changes.<br />
            3. You can always access the latest compiled script directly at:
          </p>
          <div className="flex items-center justify-between p-3 rounded-xl bg-black/60 border border-slate-800 text-xs">
            <code className="text-emerald-400 font-mono break-all">
              {window.location.origin}/loader.js
            </code>
            <a
              href="/loader.js"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-gray-200 text-xs font-bold transition shrink-0 ml-3"
            >
              View Code ↗
            </a>
          </div>
        </div>

        {/* Step 3: atob Bookmarklet */}
        <div className="bg-[#0B132B] border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-3">
          <span className="text-xs font-black text-emerald-400 uppercase tracking-wide">Step 3</span>
          <h4 className="text-white font-bold text-base">Save 1-Line atob Shortcut to Bookmarks & Test</h4>
          <p className="text-xs text-gray-400 leading-relaxed">
            Go to the <strong>&quot;Bookmarklet &amp; GitHub Code&quot;</strong> tab, enter your URL in the generator to get a 1-line shortcut, save it as a bookmark in your browser, and click it on your Quotex trading page to launch the bot!
          </p>
        </div>
      </div>
    </div>
  );
};
