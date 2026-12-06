/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Mountain } from 'lucide-react';
import {
  AutoBiomeConfig,
  BiomePresetId,
} from '../../types/voxel';
import { BIOME_PRESETS, DEFAULT_AUTO_BIOME_CONFIG } from '../../utils/biomePainter';
import { sounds } from '../../utils/audio';

interface AutoBiomeSectionProps {
  onApply: (config: AutoBiomeConfig) => void;
}

export const AutoBiomeSection: React.FC<AutoBiomeSectionProps> = ({ onApply }) => {
  const [config, setConfig] = useState<AutoBiomeConfig>(DEFAULT_AUTO_BIOME_CONFIG);
  const activePreset = BIOME_PRESETS.find((p) => p.id === config.preset) || BIOME_PRESETS[0];

  const selectPreset = (presetId: BiomePresetId) => {
    const found = BIOME_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setConfig({ preset: found.id, ...found.defaults });
    sounds.playClick();
  };

  return (
    <div className="pt-2.5 mt-1 border-t border-[#2a2e36] space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
          Auto-Biome Paint
        </span>
        <span className="text-[9px] font-mono text-emerald-400">Height + Slope</span>
      </div>

      {/* 5 Biome Presets */}
      <div className="grid grid-cols-5 gap-1">
        {BIOME_PRESETS.map((p) => {
          const active = config.preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPreset(p.id)}
              title={`${p.name} — ${p.subtitle}`}
              className={`p-1 border text-center transition ${
                active
                  ? 'bg-[#253244] border-[#4da3ff] text-white'
                  : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:border-[#3c424e] hover:text-zinc-200'
              }`}
            >
              <div className="grid grid-cols-4 h-2 mb-1 overflow-hidden border border-black/40">
                {p.previewHexes.map((hex, idx) => (
                  <span key={idx} style={{ backgroundColor: hex }} />
                ))}
              </div>
              <div className="text-[9px] leading-none truncate">
                {p.name.split(' ')[0]}
              </div>
            </button>
          );
        })}
      </div>

      <p className="text-[9px] text-zinc-500 leading-tight">{activePreset.subtitle}</p>

      {/* Water / Lava Level */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-zinc-400">
            {config.preset === 'volcanic' ? 'Lava Level' : 'Water Level'}
          </span>
          <div className="flex items-center space-x-2">
            <label className="flex items-center space-x-1 text-[9px] text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={config.fillWater}
                onChange={(e) => setConfig((prev) => ({ ...prev, fillWater: e.target.checked }))}
                className="accent-[#4da3ff] w-2.5 h-2.5 cursor-pointer"
              />
              <span>Fill</span>
            </label>
            <span className="font-mono text-zinc-200">{config.waterLevel}%</span>
          </div>
        </div>
        <input
          type="range"
          min="0"
          max="80"
          step="2"
          value={config.waterLevel}
          onChange={(e) => setConfig((prev) => ({ ...prev, waterLevel: parseInt(e.target.value, 10) }))}
          className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
        />
      </div>

      {/* Snow / Peak Line */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-zinc-400">
            {config.preset === 'alpine' ? 'Snow Line' : 'Peak Cap Line'}
          </span>
          <span className="font-mono text-zinc-200">{config.snowLine}%</span>
        </div>
        <input
          type="range"
          min="20"
          max="100"
          step="2"
          value={config.snowLine}
          onChange={(e) => setConfig((prev) => ({ ...prev, snowLine: parseInt(e.target.value, 10) }))}
          className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
        />
      </div>

      {/* Cliff Slope Threshold */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-zinc-400">Cliff Slope</span>
          <span className="font-mono text-zinc-200">{config.cliffSlope.toFixed(2)}</span>
        </div>
        <input
          type="range"
          min="0.45"
          max="2.2"
          step="0.05"
          value={config.cliffSlope}
          onChange={(e) => setConfig((prev) => ({ ...prev, cliffSlope: parseFloat(e.target.value) }))}
          className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
        />
      </div>

      <button
        type="button"
        onClick={() => onApply(config)}
        className="w-full py-1.5 px-2 bg-[#253244] hover:bg-[#2d3e54] border border-[#3b5272] hover:border-[#4da3ff] text-[10px] font-semibold text-white transition flex items-center justify-center space-x-1.5"
      >
        <Mountain className="w-3.5 h-3.5 text-[#4da3ff]" />
        <span>Auto-Paint {activePreset.name}</span>
      </button>
    </div>
  );
};
