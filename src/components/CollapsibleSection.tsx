/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { sounds } from '../utils/audio';

interface CollapsibleSectionProps {
  id: string;
  title: string;
  defaultOpen?: boolean;
  rightContent?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

const STORAGE_PREFIX = 'voxelbench_inspector_sec_v1_';

/**
 * Compact dark-studio accordion section that remembers its expanded/collapsed state in localStorage.
 */
export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  id,
  title,
  defaultOpen = true,
  rightContent,
  children,
  className = '',
}) => {
  const [open, setOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_PREFIX}${id}`);
      if (saved === '0') return false;
      if (saved === '1') return true;
    } catch {
      // ignore storage access issues
    }
    return defaultOpen;
  });

  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${id}`, open ? '1' : '0');
    } catch {
      // ignore
    }
  }, [id, open]);

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => {
            setOpen((prev) => !prev);
            sounds.playTick();
          }}
          className="flex items-center space-x-1 text-[10px] uppercase tracking-wider text-zinc-400 hover:text-zinc-200 font-semibold transition select-none py-0.5 text-left"
          aria-expanded={open}
        >
          {open ? (
            <ChevronDown className="w-3 h-3 text-zinc-500 shrink-0" />
          ) : (
            <ChevronRight className="w-3 h-3 text-zinc-500 shrink-0" />
          )}
          <span>{title}</span>
        </button>
        {rightContent && <div className="flex items-center shrink-0">{rightContent}</div>}
      </div>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );
};
