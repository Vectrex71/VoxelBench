/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { AlertTriangle, Boxes, FolderOpen, Info, Upload, X } from 'lucide-react';

export interface StudioDialogAction {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
  icon?: 'folder' | 'upload';
}

export interface StudioDialogState {
  tone: 'error' | 'warning' | 'info' | 'confirm-folder';
  title: string;
  message: string;
  detail?: string;
  stats?: { label: string; value: string }[];
  actions?: StudioDialogAction[];
  dismissLabel?: string;
}

interface StudioDialogProps {
  dialog: StudioDialogState | null;
  onClose: () => void;
}

export const StudioDialog: React.FC<StudioDialogProps> = ({ dialog, onClose }) => {
  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dialog, onClose]);

  if (!dialog) return null;

  const Icon =
    dialog.tone === 'confirm-folder'
      ? Boxes
      : dialog.tone === 'info'
        ? Info
        : AlertTriangle;

  const iconToneClass =
    dialog.tone === 'error'
      ? 'text-rose-400 bg-rose-500/10 border-rose-500/25'
      : dialog.tone === 'warning'
        ? 'text-amber-400 bg-amber-500/10 border-amber-500/25'
        : 'text-[#4da3ff] bg-[#4da3ff]/10 border-[#4da3ff]/25';

  const headerKicker =
    dialog.tone === 'error'
      ? 'Import & Studio Notice'
      : dialog.tone === 'warning'
        ? 'Action Needed'
        : dialog.tone === 'confirm-folder'
          ? 'Folder Asset Preview'
          : 'VoxelBench';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 select-none"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-dialog-title"
    >
      <div
        className="w-full max-w-md rounded-xl bg-[#161920] border border-[#2d3340] shadow-[0_28px_80px_rgba(0,0,0,0.75)] overflow-hidden text-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="h-10 px-4 border-b border-[#262b36] bg-[#12151b] flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
            {headerKicker}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#4da3ff]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className={`w-10 h-10 shrink-0 rounded-lg border flex items-center justify-center ${iconToneClass}`}>
              <Icon className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <h3
                id="studio-dialog-title"
                className="text-sm font-semibold text-white leading-snug"
              >
                {dialog.title}
              </h3>
              <p className="text-xs text-zinc-300 leading-relaxed">
                {dialog.message}
              </p>
              {dialog.detail && (
                <p className="text-[11px] text-zinc-400 leading-relaxed pt-0.5">
                  {dialog.detail}
                </p>
              )}
            </div>
          </div>

          {/* Optional clean tabular metadata summary (e.g., detected .vxr / .vxm / .vxa counts) */}
          {dialog.stats && dialog.stats.length > 0 && (
            <div className="rounded-lg bg-[#111318] border border-[#262b36] px-3.5 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
              {dialog.stats.map((st, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <span className="text-zinc-500">{st.label}</span>
                  <span className="font-mono tabular-nums font-semibold text-zinc-100">
                    {st.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Action Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#232732]">
            {dialog.actions && dialog.actions.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-md bg-[#1c2029] hover:bg-[#242936] border border-[#2d3340] text-xs font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#4da3ff]"
                >
                  {dialog.dismissLabel || 'Cancel'}
                </button>
                {dialog.actions.map((action, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={action.onClick}
                    className={`px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#4da3ff] ${
                      action.variant === 'primary'
                        ? 'bg-[#253244] hover:bg-[#2f4158] border-[#4da3ff]/70 text-white'
                        : 'bg-[#1c2029] hover:bg-[#253244] border-[#333a49] hover:border-[#4da3ff]/60 text-zinc-100'
                    }`}
                  >
                    {action.icon === 'folder' && <FolderOpen className="w-3.5 h-3.5 text-[#4da3ff]" />}
                    {action.icon === 'upload' && <Upload className="w-3.5 h-3.5 text-[#4da3ff]" />}
                    <span>{action.label}</span>
                  </button>
                ))}
              </>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md bg-[#253244] hover:bg-[#2f4158] border border-[#4da3ff]/70 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#4da3ff]"
              >
                {dialog.dismissLabel || 'Got It'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
