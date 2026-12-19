import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  Globe,
  Image as ImageIcon,
  Pencil,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';

interface RobloxBioGuideProps {
  reason?: 'hidden' | 'tagged' | 'not_found' | null;
  challengeCode?: string;
  profileUrl?: string;
  defaultOpen?: boolean;
}

export function RobloxBioGuide({
  reason = null,
  challengeCode,
  profileUrl = 'https://www.roblox.com/home',
  defaultOpen = false,
}: RobloxBioGuideProps) {
  const [manualOpen, setManualOpen] = useState(defaultOpen);
  const autoOpen = reason !== null;
  const isOpen = autoOpen || manualOpen;

  return (
    <div
      data-testid="roblox-bio-guide"
      className={`rounded-xl border transition-colors ${
        reason === 'hidden' || reason === 'tagged'
          ? 'bg-amber-500/10 border-amber-400/50'
          : 'bg-[#080c14] border-slate-800'
      }`}
    >
      <button
        type="button"
        onClick={() => setManualOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <ImageIcon
            className={`w-4 h-4 shrink-0 ${
              reason ? 'text-amber-400' : 'text-sky-400'
            }`}
          />
          <span className="text-xs font-bold text-white leading-snug">
            {reason === 'hidden'
              ? 'Picture Guide: Set Bio Visibility to "Everyone"'
              : reason === 'tagged'
                ? 'Picture Guide: Fix Roblox "###" Tagged Bio'
                : 'Pictures: Make Bio Public (Everyone) & Avoid ###'}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 shrink-0">
          <span>{isOpen ? 'Hide Pictures' : 'Show Pictures'}</span>
          {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>

      {isOpen && (
        <div className="px-3.5 pb-3.5 pt-1 border-t border-white/[0.06] space-y-3">
          {reason === 'hidden' && (
            <div className="rounded-lg bg-amber-500/15 border border-amber-400/40 px-3 py-2 text-[11px] text-amber-100 leading-relaxed flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Roblox blocked public bio reading for this account. Follow <strong className="text-white">Picture 1</strong> below to set your Profile / About visibility to <strong className="text-emerald-300">Everyone</strong>, then click <strong className="text-white">Verify Bio &amp; Sign In</strong> again.
              </span>
            </div>
          )}

          {reason === 'tagged' && (
            <div className="rounded-lg bg-amber-500/15 border border-amber-400/40 px-3 py-2 text-[11px] text-amber-100 leading-relaxed flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Roblox turned part of your bio into <strong className="text-white">####</strong>. Look at <strong className="text-white">Picture 2</strong>: delete all old text first, click <strong className="text-white">New Phrase</strong>, paste ONLY those plain words, and click <strong className="text-white">Save</strong>.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Picture 1: Roblox Privacy Settings Screenshot Mockup */}
            <div className="rounded-xl bg-[#0c111c] border border-slate-700/80 overflow-hidden shadow-lg">
              <div className="px-2.5 py-1.5 bg-[#131b2b] border-b border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 whitespace-nowrap shrink-0">
                    Picture 1
                  </span>
                  <span className="text-[11px] font-bold text-white">
                    Make Bio Public
                  </span>
                </div>
                <Settings className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>

              {/* Visual Mockup of Roblox Settings -> Privacy */}
              <div className="p-2.5 space-y-2 text-[10px]">
                {/* Fake Roblox URL Bar */}
                <div className="flex items-center justify-between gap-1.5 bg-[#070a11] border border-slate-800 rounded-md px-2 py-1 text-slate-400 font-mono-num">
                  <span className="truncate">roblox.com/#!/privacy</span>
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-800 text-white font-sans font-bold shrink-0">
                    <Settings className="w-2.5 h-2.5 text-sky-400" />
                    Settings
                  </span>
                </div>

                {/* Mockup 2-col Roblox Settings layout */}
                <div className="grid grid-cols-12 gap-1.5 rounded-lg bg-[#111722] border border-slate-800/90 p-2">
                  {/* Left Sidebar */}
                  <div className="col-span-4 space-y-1 border-r border-slate-800 pr-1.5 text-[9px]">
                    <div className="px-1.5 py-1 rounded text-slate-500">Account Info</div>
                    <div className="px-1.5 py-1 rounded text-slate-500">Security</div>
                    <div className="px-1.5 py-1 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 font-bold leading-tight">
                      Privacy &amp; Content
                    </div>
                  </div>

                  {/* Right Panel */}
                  <div className="col-span-8 space-y-1.5 pl-0.5">
                    <p className="text-[9px] font-bold text-slate-300 uppercase tracking-wide">
                      Visibility &amp; Profile
                    </p>
                    <div className="rounded-md bg-[#0a0e17] border border-slate-700 p-1.5 space-y-1">
                      <p className="text-[9px] text-slate-300 font-medium">
                        Who can see my profile / About?
                      </p>
                      <div className="flex items-center justify-between gap-1 rounded bg-emerald-500/20 border-2 border-emerald-400 px-2 py-1 text-emerald-200 font-extrabold shadow-[0_0_10px_rgba(16,185,129,0.28)]">
                        <span className="inline-flex items-center gap-1">
                          <Globe className="w-3 h-3 text-emerald-400" />
                          Everyone
                        </span>
                        <Check className="w-3 h-3 text-emerald-400" />
                      </div>
                      <div className="flex items-center gap-1.5 text-[8.5px] text-slate-500 px-1">
                        <span className="line-through">Friends</span>
                        <span>·</span>
                        <span className="line-through">No one</span>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-[10.5px] text-slate-300 leading-snug">
                  Tap the <strong className="text-white">Gear (⚙)</strong> icon → <strong className="text-white">Settings</strong> → <strong className="text-white">Privacy &amp; Content Restrictions</strong> → set Visibility / About to <strong className="text-emerald-300">Everyone</strong>.
                </p>
              </div>
            </div>

            {/* Picture 2: Edit Bio Without Triggering #### Filter */}
            <div className="rounded-xl bg-[#0c111c] border border-slate-700/80 overflow-hidden shadow-lg">
              <div className="px-2.5 py-1.5 bg-[#131b2b] border-b border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 whitespace-nowrap shrink-0">
                    Picture 2
                  </span>
                  <span className="text-[11px] font-bold text-white">
                    Plain Words Only
                  </span>
                </div>
                <Pencil className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>

              <div className="p-2.5 space-y-2 text-[10px]">
                <div className="rounded-lg bg-[#111722] border border-slate-800/90 p-2 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-white flex items-center gap-1">
                      <Eye className="w-3 h-3 text-sky-400" />
                      About
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold">
                      ✏️ Edit Bio
                    </span>
                  </div>

                  {/* Bad example */}
                  <div className="flex items-center justify-between gap-1.5 rounded bg-rose-500/10 border border-rose-500/35 px-2 py-1 text-[9.5px] text-rose-200">
                    <span className="truncate font-mono-num line-through opacity-85">
                      add disc 123 ###
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-rose-400 font-bold shrink-0">
                      <X className="w-3 h-3" />
                      Gets ###
                    </span>
                  </div>

                  {/* Good example */}
                  <div className="flex items-center justify-between gap-1.5 rounded bg-emerald-500/15 border border-emerald-400/60 px-2 py-1.5 text-[9.5px] text-emerald-200">
                    <span className="truncate font-mono-num font-bold">
                      {challengeCode || 'apple cloud sky leaf'}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-emerald-300 font-bold shrink-0">
                      <Check className="w-3 h-3" />
                      Clean
                    </span>
                  </div>

                  <div className="flex justify-end">
                    <span className="px-2.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-extrabold text-[9.5px]">
                      Save
                    </span>
                  </div>
                </div>

                <p className="text-[10.5px] text-slate-300 leading-snug">
                  <strong className="text-white">Clear old bio text first</strong>, paste ONLY the 4 words above (no links or numbers), then tap <strong className="text-emerald-300">Save</strong>.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>If words still turn into ###, tap &ldquo;New Phrase&rdquo; first.</span>
            </span>
            <div className="flex items-center gap-2">
              <a
                href="https://www.roblox.com/my/account#!/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#111827] hover:bg-[#1a2438] border border-slate-700 text-[11px] font-semibold text-sky-300"
              >
                <span>Open Privacy Settings</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#111827] hover:bg-[#1a2438] border border-slate-700 text-[11px] font-semibold text-emerald-300"
              >
                <span>Open Profile Bio</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
