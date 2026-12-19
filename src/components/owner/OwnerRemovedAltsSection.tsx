import React from 'react';
import {
  AlertTriangle,
  Check,
  RotateCcw,
  ShieldAlert,
  Trash2,
  UserX,
} from 'lucide-react';
import type { AltLoginAlert, RemovedUserEntry } from '../../types';
import { AvatarImage } from '../Icons';

interface OwnerRemovedAltsSectionProps {
  removedUsers: RemovedUserEntry[];
  altAlerts: AltLoginAlert[];
  busy: boolean;
  onRestoreRemoved: (uid: string, username: string) => Promise<void>;
  onDismissAlert: (id: string) => Promise<void>;
  onClearAllAlerts: () => Promise<void>;
}

const MATCH_LABEL: Record<AltLoginAlert['matchType'], string> = {
  device_and_ip: 'Same Device + IP',
  device: 'Same Device',
  ip: 'Same Network IP',
  account: 'Same Account',
};

function formatTime(ms: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function OwnerRemovedAltsSection({
  removedUsers,
  altAlerts,
  busy,
  onRestoreRemoved,
  onDismissAlert,
  onClearAllAlerts,
}: OwnerRemovedAltsSectionProps) {
  const activeRemoved = removedUsers.filter((r) => !r.restored);

  return (
    <div className="space-y-4">
      {/* Alt Login Alerts */}
      <div className="rounded-xl bg-[#080c14] border border-amber-500/30 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-extrabold text-white">
              Alt Login Alerts ({altAlerts.length})
            </h3>
          </div>
          {altAlerts.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onClearAllAlerts()}
              className="text-[11px] font-bold text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All
            </button>
          )}
        </div>

        <p className="text-[11px] text-slate-400">
          When someone you removed from the site logs back in using another username on the same device or network, it gets registered here automatically.
        </p>

        {altAlerts.length === 0 ? (
          <div className="rounded-lg bg-[#0d1322] border border-white/[0.06] py-4 px-3 text-center text-xs text-slate-400">
            No alt logins from removed users detected yet.
          </div>
        ) : (
          <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
            {altAlerts.map((alert) => (
              <div
                key={alert.id}
                className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AvatarImage
                    src={alert.newAvatarUrl}
                    username={alert.newUsername}
                    sizeClass="w-8 h-8"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-extrabold text-white">
                        @{alert.newUsername}
                      </span>
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-200">
                        {MATCH_LABEL[alert.matchType]}
                      </span>
                      {alert.seenCount > 1 && (
                        <span className="text-[10px] font-mono-num text-amber-300">
                          ×{alert.seenCount}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Matches removed user{' '}
                      <strong className="text-rose-300">@{alert.matchedRemovedUsername}</strong>
                      {alert.matchedRemovedReason ? ` (${alert.matchedRemovedReason})` : ''} ·{' '}
                      <span className="text-slate-400">{formatTime(alert.lastSeenAtMs)}</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onDismissAlert(alert.id)}
                  className="btn-surface px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Dismiss
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Removed Users Blacklist */}
      <div className="rounded-xl bg-[#080c14] border border-rose-500/25 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <UserX className="w-4 h-4 text-rose-400" />
          <h3 className="text-sm font-extrabold text-white">
            Removed Users ({activeRemoved.length})
          </h3>
        </div>

        {activeRemoved.length === 0 ? (
          <div className="rounded-lg bg-[#0d1322] border border-white/[0.06] py-4 px-3 text-center text-xs text-slate-400">
            No users have been removed from the site.
          </div>
        ) : (
          <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
            {activeRemoved.map((entry) => (
              <div
                key={entry.uid}
                className="rounded-xl bg-[#0d1322] border border-white/[0.07] p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AvatarImage
                    src={entry.avatarUrl}
                    username={entry.username}
                    sizeClass="w-8 h-8"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-white">@{entry.username}</span>
                      <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 font-mono-num">
                        <ShieldAlert className="w-3 h-3 text-rose-400" />
                        {entry.deviceHashes.length} dev · {entry.ipHashes.length} IP
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">
                      {entry.reason} · Removed {formatTime(entry.removedAtMs)} by @{entry.removedBy}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onRestoreRemoved(entry.uid, entry.username)}
                  className="btn-surface px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Allow Back
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
