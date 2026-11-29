import React, { useState, useEffect } from 'react';
import { Code2, Copy, Check, ShieldCheck, AlertTriangle, Sparkles, Zap, Globe, FileCode, Lock, ArrowRight, Wand2, Download } from 'lucide-react';

export const BookmarkletView: React.FC = () => {
  const [bookmarkletCode, setBookmarkletCode] = useState<string>('');
  const [minifiedCode, setMinifiedCode] = useState<string>('');
  const [shortLoader, setShortLoader] = useState<string>('');
  const [obfuscatedLoader, setObfuscatedLoader] = useState<string>('');
  const [formattedObfuscated, setFormattedObfuscated] = useState<string>('');
  const [encodedUrl, setEncodedUrl] = useState<string>('');
  const [scriptUrl, setScriptUrl] = useState<string>('');
  const [baseUrl, setBaseUrl] = useState<string>('');
  const [copiedType, setCopiedType] = useState<string | null>(null);
  const [customInputUrl, setCustomInputUrl] = useState<string>('');
  const [customGeneratedCode, setCustomGeneratedCode] = useState<string>('');
  const [ghUsername, setGhUsername] = useState<string>('ishakdevos');
  const [ghRepo, setGhRepo] = useState<string>('ishak-bot');

  const ghJsdelivrUrl = `https://cdn.jsdelivr.net/gh/${ghUsername || 'USER'}/${ghRepo || 'REPO'}@main/loader.js`;
  const ghEncoded = btoa(ghJsdelivrUrl);
  const generatedGhAtob = `javascript:(function(){var u=atob('${ghEncoded}');var s=document.createElement('script');s.src=u+'?t='+Date.now();document.head.appendChild(s);})();`;
  const generatedGhDirect = `javascript:(function(){var s=document.createElement('script');s.src='${ghJsdelivrUrl}?t='+Date.now();document.head.appendChild(s);})();`;

  useEffect(() => {
    const domain = window.location.origin;
    const defaultScriptUrl = `${domain}/loader.js`;
    const defaultB64 = btoa(defaultScriptUrl);

    setBaseUrl(domain);
    setScriptUrl(defaultScriptUrl);
    setEncodedUrl(defaultB64);
    setShortLoader(`javascript:(function(){var s=document.createElement('script');s.src='${defaultScriptUrl}?t='+Date.now();document.body.appendChild(s);})();`);
    const defaultObf = `javascript:(function(){var u=atob('${defaultB64}');var s=document.createElement('script');s.src=u+'?t='+Date.now();document.head.appendChild(s);})();`;
    setObfuscatedLoader(defaultObf);
    setFormattedObfuscated(`javascript:(function(){\n  var u = atob('${defaultB64}');\n  var s = document.createElement('script');\n  s.src = u + '?t=' + Date.now();\n  document.head.appendChild(s);\n})();`);
    setCustomInputUrl(defaultScriptUrl);
    setCustomGeneratedCode(defaultObf);

    fetch('/api/bookmarklet-code')
      .then((res) => {
        if (!res.ok) throw new Error('API not available');
        return res.json();
      })
      .then((data) => {
        const liveDomain = data.baseUrl || domain;
        const liveScriptUrl = data.scriptUrl || `${liveDomain}/loader.js`;
        const b64 = data.encodedUrl || btoa(liveScriptUrl);

        setBaseUrl(liveDomain);
        setBookmarkletCode(data.code || '');
        setMinifiedCode(data.bookmarkletUrl || (data.code || '').replace(/\n\s*/g, ' '));
        setScriptUrl(liveScriptUrl);
        setEncodedUrl(b64);
        setShortLoader(data.shortLoader || `javascript:(function(){var s=document.createElement('script');s.src='${liveScriptUrl}?t='+Date.now();document.body.appendChild(s);})();`);

        const obf = `javascript:(function(){var u=atob('${b64}');var s=document.createElement('script');s.src=u+'?t='+Date.now();document.head.appendChild(s);})();`;
        setObfuscatedLoader(obf);
        setFormattedObfuscated(`javascript:(function(){\n  var u = atob('${b64}');\n  var s = document.createElement('script');\n  s.src = u + '?t=' + Date.now();\n  document.head.appendChild(s);\n})();`);

        setCustomInputUrl(liveScriptUrl);
        setCustomGeneratedCode(obf);
      })
      .catch((err) => {
        console.log('Using static loader fallback:', err);
      });
  }, []);

  const handleCopy = (text: string, type: string) => {
    navigator.clipboard.writeText(text);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2500);
  };

  const handleDownloadLoader = () => {
    const raw = bookmarkletCode.replace(/^javascript:/, '');
    const blob = new Blob([raw], { type: 'application/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'loader.js';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCustomUrlChange = (url: string) => {
    setCustomInputUrl(url);
    try {
      const trimmed = url.trim();
      if (!trimmed) {
        setCustomGeneratedCode('');
        return;
      }
      const b64 = btoa(trimmed);
      setCustomGeneratedCode(
        `javascript:(function(){\n  var u = atob('${b64}');\n  var s = document.createElement('script');\n  s.src = u + '?t=' + Date.now();\n  document.head.appendChild(s);\n})();`
      );
    } catch (e) {
      // Invalid chars for btoa fallback
    }
  };

  return (
    <div className="space-y-6">
      {/* 🌟 EXACT atob() SHORTCUT LOADER (User Requested Pattern) */}
      <div className="bg-gradient-to-r from-[#070D1E] via-[#0B132B] to-[#111F43] border-2 border-cyan-400 rounded-3xl p-5 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.8)] relative overflow-hidden">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-4 border-b border-cyan-500/30">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/20 text-cyan-300 text-xs font-black tracking-wide border border-cyan-400/40">
              <Lock className="w-3.5 h-3.5 text-cyan-400" />
              <span>ENCAPSULATED atob() SHORT LOADER (PROTECTED FORMAT)</span>
            </div>
            <h3 className="text-white font-black text-base sm:text-xl">
              TradePilot Ultra-Short Hidden URL Loader
            </h3>
            <p className="text-xs text-gray-300 leading-relaxed max-w-2xl">
              Built with an encapsulated <code className="text-cyan-300 font-mono">atob()</code> loader that keeps your server script URL hidden and dynamically loads the full bot payload inside the browser upon execution.
            </p>
          </div>

          <button
            id="btn-copy-atob-loader"
            onClick={() => handleCopy(obfuscatedLoader, 'atob')}
            className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 text-[#070D1E] font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/30 hover:brightness-110 active:scale-95 transition shrink-0"
          >
            {copiedType === 'atob' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copiedType === 'atob' ? 'Copied Successfully!' : 'Copy Short Code'}</span>
          </button>
        </div>

        {/* Code Visual Box */}
        <div className="mt-4 bg-black/80 rounded-2xl p-4 border border-cyan-500/40 relative font-mono text-xs text-cyan-300 select-all leading-relaxed shadow-inner">
          <div className="text-gray-500 text-[10px] mb-1">// ⚡ 1-line protected bookmarklet shortcut code for your browser bookmark bar:</div>
          <div className="break-all text-emerald-400 font-bold">
            {obfuscatedLoader || 'Loading...'}
          </div>
        </div>

        {/* Explanatory 3-Step Card */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-gray-300">
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
            <div className="text-cyan-400 font-bold flex items-center gap-1.5">
              <span>1. atob() Decode Mechanism</span>
            </div>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              Using <code className="text-cyan-300">atob('{encodedUrl.substring(0, 14)}...')</code> conceals the underlying script domain and endpoint URL from casual inspection in bookmarks.
            </p>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
            <div className="text-emerald-400 font-bold flex items-center gap-1.5">
              <span>2. Live Memory Injection</span>
            </div>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              <code className="text-emerald-300">document.head.appendChild(s)</code> injects a live script tag directly into the active Quotex tab for instant 1-click bot launch.
            </p>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
            <div className="text-amber-400 font-bold flex items-center gap-1.5">
              <span>3. Cache-Bypass Real-Time Updates</span>
            </div>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              Appending <code className="text-amber-300">?t=Date.now()</code> prevents stale browser caching so every server update is reflected immediately for all users.
            </p>
          </div>
        </div>

        {/* Live Serving Endpoints */}
        <div className="mt-4 p-3.5 rounded-xl bg-slate-900/90 border border-cyan-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-gray-300">Active Script Endpoint:</span>
            <code className="text-emerald-400 font-mono font-bold break-all">{scriptUrl}</code>
          </div>
          <a
            href={scriptUrl}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 hover:bg-cyan-500/30 transition text-[11px] font-bold shrink-0"
          >
            View Live Script ↗
          </a>
        </div>
      </div>

      {/* 🚀 GITHUB PUBLISHING WORKFLOW & DEDICATED LOADER.JS GENERATOR */}
      <div className="bg-gradient-to-br from-[#070D1E] via-[#0B132B] to-[#0A1A3A] border-2 border-emerald-500/40 rounded-3xl p-5 sm:p-7 shadow-[0_15px_40px_rgba(0,0,0,0.6)] space-y-5">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-4 border-b border-emerald-500/20">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-black tracking-wide border border-emerald-400/40">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>GITHUB LOADER.JS WORKFLOW & SHORT SCRIPT GENERATOR</span>
            </div>
            <h3 className="text-white font-black text-lg sm:text-xl">
              Full GitHub Repository loader.js &amp; Shortcut Code Generator
            </h3>
            <p className="text-xs text-gray-300 leading-relaxed max-w-3xl">
              Use this full bundle to create <code className="text-emerald-300 font-mono">loader.js</code> in your GitHub repository. Enter your GitHub username below to automatically generate an <strong>atob() encrypted shortcut bookmarklet</strong> ready to run on Quotex.
            </p>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              id="btn-copy-gh-loader"
              onClick={() => handleCopy(bookmarkletCode.replace(/^javascript:/, ''), 'gh-raw')}
              className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 text-[#070D1E] font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/30 hover:brightness-110 active:scale-95 transition"
            >
              {copiedType === 'gh-raw' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copiedType === 'gh-raw' ? 'Full Code Copied!' : 'Copy GitHub Full Code'}</span>
            </button>
          </div>
        </div>

        {/* 3 Step Instruction Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-1.5 shadow-md">
            <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-black text-[10px]">STEP 1</span>
            <h4 className="text-white font-bold text-sm">Create GitHub Repository</h4>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              Create a new <strong>Public</strong> repository on GitHub (for example, name it <code className="text-cyan-300 font-mono">ishak-bot</code>).
            </p>
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-1.5 shadow-md">
            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-black text-[10px]">STEP 2</span>
            <h4 className="text-white font-bold text-sm">Upload loader.js Code</h4>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              Click <strong>Add file &gt; Create new file</strong>, name it <code className="text-emerald-300 font-mono">loader.js</code>, paste the full code below, and click <strong>Commit changes</strong>.
            </p>
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-1.5 shadow-md">
            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-black text-[10px]">STEP 3</span>
            <h4 className="text-white font-bold text-sm">Use Shortcut Bookmarklet</h4>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              Enter your GitHub username below to generate your personal shortcut snippet. Save it as a browser bookmark and click it on Quotex to launch your bot.
            </p>
          </div>
        </div>

        {/* Full Long Code Box Preview with Expand/Collapse */}
        <div className="bg-black/90 border border-emerald-500/30 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <FileCode className="w-4 h-4 text-emerald-400" />
              <span className="text-white font-bold text-xs">
                Complete Source Bundle for GitHub loader.js ({Math.round((bookmarkletCode.length / 1024) * 10) / 10} KB)
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <a
                href="/standalone-admin.html"
                download="index.html"
                className="px-3 py-1.5 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 hover:bg-indigo-500/30 transition text-xs font-bold flex items-center gap-1.5"
                title="Download standalone index.html for GitHub Pages"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download GitHub index.html</span>
              </a>
              <button
                onClick={handleDownloadLoader}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 transition text-xs font-bold flex items-center gap-1.5"
                title="Download loader.js file directly"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download loader.js</span>
              </button>
              <button
                onClick={() => handleCopy(bookmarkletCode.replace(/^javascript:/, ''), 'gh-raw')}
                className="px-3 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30 transition text-xs font-bold flex items-center gap-1.5 font-mono"
              >
                {copiedType === 'gh-raw' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedType === 'gh-raw' ? 'Copied!' : 'Copy Code'}</span>
              </button>
            </div>
          </div>

          <div className="relative">
            <textarea
              readOnly
              rows={8}
              value={bookmarkletCode.replace(/^javascript:/, '')}
              onClick={(e) => (e.target as HTMLTextAreaElement).select()}
              className="w-full bg-[#050A18] border border-slate-800 rounded-xl p-3 font-mono text-[11px] text-gray-300 leading-relaxed outline-none focus:border-emerald-400 shadow-inner select-all"
            />
            <div className="text-[10px] text-gray-500 mt-1">
              💡 Tip: Click inside the box and press <strong>Ctrl + A</strong> to select all, or click the Copy button above.
            </div>
          </div>
        </div>

        {/* Live GitHub Shortcut Code Generator */}
        <div className="bg-[#070D1E] border border-cyan-500/40 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2 text-cyan-400 font-bold text-sm">
            <Wand2 className="w-4 h-4" />
            <span>1-Line Shortcut Generator for Your GitHub Repository:</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-gray-300 font-semibold block mb-1">
                GitHub Username:
              </label>
              <input
                type="text"
                value={ghUsername}
                onChange={(e) => setGhUsername(e.target.value.trim())}
                placeholder="e.g. ishakdevos"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-slate-700 text-white font-mono text-xs outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="text-[11px] text-gray-300 font-semibold block mb-1">
                GitHub Repository Name:
              </label>
              <input
                type="text"
                value={ghRepo}
                onChange={(e) => setGhRepo(e.target.value.trim())}
                placeholder="e.g. ishak-bot"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-slate-700 text-white font-mono text-xs outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          {/* Generated GitHub Short Bookmarklet */}
          {ghUsername && ghRepo && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              {/* Option A: atob Encrypted (Most Secure) */}
              <div className="bg-black/80 rounded-xl p-3.5 border border-cyan-500/50 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="text-white font-bold text-xs">
                      1. atob() Encrypted Short Script (Hides your source URL from users):
                    </span>
                  </div>
                  <button
                    onClick={() => handleCopy(generatedGhAtob, 'gh-atob')}
                    className="px-3 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 hover:bg-cyan-500/30 transition text-xs font-bold flex items-center gap-1"
                  >
                    {copiedType === 'gh-atob' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedType === 'gh-atob' ? 'Copied!' : 'Copy Short Code'}</span>
                  </button>
                </div>

                <div className="p-2.5 bg-[#050A18] rounded-lg font-mono text-xs text-cyan-300 break-all select-all">
                  {generatedGhAtob}
                </div>
              </div>

              {/* Option B: Standard jsDelivr CDN Shortcut */}
              <div className="bg-black/60 rounded-xl p-3.5 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-gray-300 font-bold text-xs">
                      2. Standard Direct jsDelivr CDN Shortcut (Open URL):
                    </span>
                  </div>
                  <button
                    onClick={() => handleCopy(generatedGhDirect, 'gh-direct')}
                    className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 hover:bg-emerald-500/30 transition text-xs font-bold flex items-center gap-1"
                  >
                    {copiedType === 'gh-direct' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedType === 'gh-direct' ? 'Copied!' : 'Copy Direct Code'}</span>
                  </button>
                </div>

                <div className="p-2.5 bg-[#050A18] rounded-lg font-mono text-xs text-emerald-400 break-all select-all">
                  {generatedGhDirect}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 🛠️ CUSTOM DOMAIN / GITHUB atob() GENERATOR TOOL */}
      <div className="bg-[#0B132B] border border-cyan-500/20 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex items-center gap-2.5 pb-2 border-b border-slate-800">
          <Wand2 className="w-5 h-5 text-cyan-400" />
          <h3 className="text-white font-bold text-sm sm:text-base">
            Custom Domain / GitHub URL to atob() Short Code Generator
          </h3>
        </div>

        <p className="text-xs text-gray-400 leading-relaxed">
          If you host <code className="text-cyan-300 font-mono">loader.js</code> on your own custom domain (e.g. <code className="text-cyan-300 font-mono">https://mkt-trader.shop/loader.js</code>), GitHub Raw, Gist, or jsDelivr CDN, paste that URL below to generate an instant encrypted shortcut:
        </p>

        <div className="space-y-3">
          <div>
            <label className="text-[11px] text-gray-300 block mb-1 font-semibold">
              Script URL:
            </label>
            <input
              type="text"
              value={customInputUrl}
              onChange={(e) => handleCustomUrlChange(e.target.value)}
              placeholder="https://your-custom-domain.com/loader.js"
              className="w-full px-4 py-2.5 rounded-xl bg-[#070D1E] border border-slate-700 text-cyan-300 font-mono text-xs outline-none focus:border-cyan-400"
            />
          </div>

          {customGeneratedCode && (
            <div className="p-4 rounded-2xl bg-[#070D1E] border border-cyan-500/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-gray-400 font-bold">Generated atob() Short Code:</span>
                <button
                  onClick={() => handleCopy(customGeneratedCode.replace(/\n\s*/g, ' '), 'custom-gen')}
                  className="px-3 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 hover:bg-cyan-500/30 transition text-xs font-bold flex items-center gap-1"
                >
                  {copiedType === 'custom-gen' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedType === 'custom-gen' ? 'Copied!' : 'Copy'}</span>
                </button>
              </div>
              <pre className="font-mono text-xs text-emerald-400 overflow-x-auto p-2 bg-black/60 rounded-xl leading-relaxed select-all">
                {customGeneratedCode}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Full Standalone Script Section (Optional Offline / Direct Copy) */}
      <div className="bg-[#0B132B] border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-white font-bold text-sm flex items-center gap-2">
              <Code2 className="w-4 h-4 text-gray-400" />
              <span>Alternative: Full Self-Contained Script (Standalone Bookmarklet)</span>
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Save the entire standalone bot script inside a bookmark with zero external loader requests:
            </p>
          </div>

          <button
            onClick={() => handleCopy(minifiedCode, 'full-mini')}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-gray-200 font-bold text-xs flex items-center gap-1.5 transition shrink-0"
          >
            {copiedType === 'full-mini' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            <span>{copiedType === 'full-mini' ? 'Copied!' : 'Copy Full Code'}</span>
          </button>
        </div>

        {/* Drag to Bookmarks Bar Pill (PC only) */}
        <div className="bg-cyan-500/10 border border-cyan-400/30 rounded-xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-cyan-300">
            <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>
              <strong>Desktop Shortcut:</strong> Drag the button on the right directly into your browser bookmarks bar!
            </span>
          </div>
          <a
            href={obfuscatedLoader || '#'}
            onClick={(e) => {
              if (!obfuscatedLoader) e.preventDefault();
            }}
            className="px-4 py-2 rounded-xl bg-[#0B132B] border-2 border-cyan-400 text-cyan-300 font-black text-xs shadow-[0_0_12px_rgba(0,229,255,0.4)] hover:scale-105 transition cursor-grab active:cursor-grabbing shrink-0 flex items-center gap-2"
          >
            <span>⚡ TradePilot</span>
          </a>
        </div>
      </div>

      {/* 👑 DEDICATED QUOTEX CUSTOMIZER & LEADERBOARD TOOL (tpdtol.js) */}
      <div className="bg-gradient-to-br from-[#120B24] via-[#1A0E38] to-[#25104B] border-2 border-purple-500/40 rounded-3xl p-5 sm:p-7 shadow-[0_15px_40px_rgba(131,51,255,0.25)] space-y-5">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-4 border-b border-purple-500/20">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/20 text-purple-300 text-xs font-black tracking-wide border border-purple-400/40">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span>QUOTEX PROFILE & LEADERBOARD TOOL (tpdtol.js)</span>
            </div>
            <h3 className="text-white font-black text-lg sm:text-xl flex items-center gap-2">
              <span>Quotex Profile &amp; Balance Customization Tool</span>
              <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40">Direct Workflow Ready</span>
            </h3>
            <p className="text-xs text-gray-300 leading-relaxed max-w-3xl">
              Official Quotex Profile &amp; Leaderboard customization script by <strong>@IshakVhai</strong>. Once your license key is verified, clicking <strong>SAVE SETTINGS</strong> activates the full workflow immediately.
            </p>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <a
              href="/tpdtol.js"
              download="tpdtol.user.js"
              className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-500 to-pink-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-purple-500/30 hover:brightness-110 active:scale-95 transition"
            >
              <Download className="w-4 h-4" />
              <span>Download tpdtol.js</span>
            </a>
          </div>
        </div>

        {/* Feature Highlights */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="bg-black/40 border border-purple-500/20 rounded-2xl p-4 space-y-1.5">
            <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-bold text-[10px]">1. ZERO PAYMENT PROMPTS</span>
            <h4 className="text-white font-bold text-sm">Direct Main Workflow</h4>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              After license verification, clicking SAVE SETTINGS bypasses intermediate prompts and launches the Quotex customization engine directly.
            </p>
          </div>
          <div className="bg-black/40 border border-purple-500/20 rounded-2xl p-4 space-y-1.5">
            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold text-[10px]">2. LICENSE REQUIRED</span>
            <h4 className="text-white font-bold text-sm">Supabase Verification</h4>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              Requires an active TradePilot VIP license key. Once verified, all save controls and customization settings unlock automatically.
            </p>
          </div>
          <div className="bg-black/40 border border-purple-500/20 rounded-2xl p-4 space-y-1.5">
            <span className="px-2 py-0.5 rounded bg-pink-500/20 text-pink-300 font-bold text-[10px]">3. BRANDED AVATAR</span>
            <h4 className="text-white font-bold text-sm">Custom Profile Badge</h4>
            <p className="text-gray-400 text-[11px] leading-relaxed">
              Displays the embedded developer @IshakVhai avatar across the floating header and customization interface.
            </p>
          </div>
        </div>

        {/* Direct Link Endpoint */}
        <div className="p-3.5 rounded-xl bg-black/50 border border-purple-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-purple-400 shrink-0" />
            <span className="text-gray-300">Direct tpdtol Script URL:</span>
            <code className="text-purple-300 font-mono font-bold break-all">{`${baseUrl || window.location.origin}/tpdtol.js`}</code>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              onClick={() => handleCopy(`${baseUrl || window.location.origin}/tpdtol.js`, 'tpdtol-url')}
              className="px-3 py-1.5 rounded-lg bg-purple-500/20 text-purple-300 border border-purple-400/40 hover:bg-purple-500/30 transition text-[11px] font-bold flex items-center gap-1"
            >
              {copiedType === 'tpdtol-url' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedType === 'tpdtol-url' ? 'Link Copied!' : 'Copy Link'}</span>
            </button>
            <a
              href="/tpdtol.js"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-pink-500/20 text-pink-300 border border-pink-400/40 hover:bg-pink-500/30 transition text-[11px] font-bold"
            >
              View Code ↗
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
