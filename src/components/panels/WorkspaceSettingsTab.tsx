/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Box,
  Globe,
  Grid3x3,
  Layers,
  RotateCcw,
  Ruler,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { RenderSettings, WorkspaceModules } from '../../types/voxel';
import { sounds } from '../../utils/audio';
import { getUnitScaleConfig, UNIT_SCALE_PRESETS } from '../../utils/units';

interface WorkspaceSettingsTabProps {
  renderSettings: RenderSettings;
  onUpdateRenderSettings: (updates: Partial<RenderSettings>) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onResetSound: () => void;
  workspaceModules: WorkspaceModules;
  onUpdateWorkspaceModules?: (updates: Partial<WorkspaceModules>) => void;
}

export const WorkspaceSettingsTab: React.FC<WorkspaceSettingsTabProps> = ({
  renderSettings,
  onUpdateRenderSettings,
  soundEnabled,
  onToggleSound,
  onResetSound,
  workspaceModules,
  onUpdateWorkspaceModules,
}) => {
  const isGridActive = renderSettings.voxelGrid && renderSettings.edgeDarkness > 0.005;
  const gridPercent = Math.round((renderSettings.edgeDarkness / 0.8) * 100);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-[#2a2e36]">
        <div className="flex items-center space-x-1.5">
          <Settings className="w-3.5 h-3.5 text-[#4da3ff]" />
          <span className="text-[11px] uppercase tracking-wider font-semibold text-zinc-200">
            Workspace Settings
          </span>
        </div>
        <button
          onClick={() => {
            onUpdateRenderSettings({
              groundGrid: true,
              groundGridBrightness: 0.06,
              groundGridRange: 0.5,
              voxelGrid: false,
              edgeDarkness: 0,
              studs: false,
              unitScale: 'voxedit32',
              showScaleRuler: false,
              groundShadow: true,
              fov: 45,
              meshingMode: 'greedy',
              editorBgMode: 'gradient',
              editorBgColor: '#06070a',
              editorBgColor2: '#181e28',
              editorBgGradientStyle: 'vertical',
            });
            onResetSound();
            sounds.playClick();
          }}
          className="flex items-center space-x-1 px-1.5 py-0.5 bg-[#121418] hover:bg-[#1f2229] border border-[#2a2e36] text-[10px] text-zinc-400 hover:text-zinc-100 transition"
          title="Reset all settings to defaults"
        >
          <RotateCcw className="w-2.5 h-2.5" />
          <span>Reset</span>
        </button>
      </div>

      {/* Grid & Pixel Raster */}
      <div className="space-y-2.5">
        <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
          Pixel Grid &amp; Raster
        </span>

        <label className="flex items-center justify-between cursor-pointer text-[11px]">
          <span className="text-zinc-300">Floor Pixel Grid</span>
          <input
            type="checkbox"
            checked={renderSettings.groundGrid}
            onChange={(e) => onUpdateRenderSettings({ groundGrid: e.target.checked })}
            className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
          />
        </label>

        {renderSettings.groundGrid && (
          <div className="space-y-2">
            <div>
              <div className="flex justify-between text-[10px] mb-0.5">
                <span className="text-zinc-400">Floor Grid Brightness</span>
                <span className="font-mono text-zinc-200">
                  {Math.round((renderSettings.groundGridBrightness ?? 0.06) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.01"
                max="1.0"
                step="0.01"
                value={renderSettings.groundGridBrightness ?? 0.06}
                onChange={(e) =>
                  onUpdateRenderSettings({ groundGridBrightness: parseFloat(e.target.value) })
                }
                className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] mb-0.5">
                <span className="text-zinc-400">Grid Horizon Distance</span>
                <span className="font-mono text-zinc-200">
                  {(renderSettings.groundGridRange ?? 0.5).toFixed(1)}×
                </span>
              </div>
              <input
                type="range"
                min="0.5"
                max="3.0"
                step="0.1"
                value={renderSettings.groundGridRange ?? 0.5}
                onChange={(e) =>
                  onUpdateRenderSettings({ groundGridRange: parseFloat(e.target.value) })
                }
                className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
              />
            </div>
          </div>
        )}

        <div>
          <div className="flex justify-between text-[10px] mb-0.5">
            <span className="text-zinc-400">Voxel Edge Seams</span>
            <span className="font-mono text-zinc-200">{isGridActive ? `${gridPercent}%` : 'Off'}</span>
          </div>
          <input
            type="range"
            min="0"
            max="0.8"
            step="0.02"
            value={renderSettings.voxelGrid ? renderSettings.edgeDarkness : 0}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              if (val <= 0.005) onUpdateRenderSettings({ voxelGrid: false, edgeDarkness: 0 });
              else onUpdateRenderSettings({ voxelGrid: true, edgeDarkness: val });
            }}
            className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
          />
        </div>

        <label className="flex items-center justify-between cursor-pointer text-[11px]">
          <span className="text-zinc-300">Block Studs</span>
          <input
            type="checkbox"
            checked={renderSettings.studs}
            onChange={(e) => onUpdateRenderSettings({ studs: e.target.checked })}
            className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
          />
        </label>

        <div className="space-y-1.5 pt-1 border-t border-[#232730]">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-zinc-400">Unit Scale</span>
            <span className="font-mono text-[#4da3ff]">
              {getUnitScaleConfig(renderSettings.unitScale).shortLabel}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {UNIT_SCALE_PRESETS.map((preset) => {
              const active = (renderSettings.unitScale || 'voxedit32') === preset.id;
              const meta =
                preset.id === 'none'
                  ? { name: 'Voxels', badge: 'Free', Icon: Grid3x3 }
                  : preset.id === 'voxedit32'
                    ? { name: 'VoxEdit', badge: '32/m', Icon: Layers }
                    : preset.id === 'block16'
                      ? { name: 'Block', badge: '16/m', Icon: Box }
                      : preset.id === 'metric10'
                        ? { name: 'Metric', badge: '10/m', Icon: Ruler }
                        : { name: 'World', badge: '1/m', Icon: Globe };
              const PresetIcon = meta.Icon;
              return (
                <button
                  key={preset.id}
                  onClick={() => {
                    onUpdateRenderSettings({ unitScale: preset.id });
                    sounds.playClick();
                  }}
                  className={`h-7 px-2 border flex items-center justify-between whitespace-nowrap transition ${
                    preset.id === 'none' ? 'col-span-2' : ''
                  } ${
                    active
                      ? 'bg-[#253244] border-[#4da3ff] text-white'
                      : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200 hover:border-[#3c424e]'
                  }`}
                  title={`${preset.label} — ${preset.description}`}
                >
                  <span className="flex items-center space-x-1.5 min-w-0">
                    <PresetIcon
                      className={`w-3 h-3 shrink-0 ${active ? 'text-[#4da3ff]' : 'text-zinc-500'}`}
                    />
                    <span className="text-[10px] font-medium truncate">{meta.name}</span>
                  </span>
                  <span
                    className={`text-[9px] font-mono shrink-0 ml-1.5 ${
                      active ? 'text-[#7cc0ff]' : 'text-zinc-500'
                    }`}
                  >
                    {meta.badge}
                  </span>
                </button>
              );
            })}
          </div>
          <div
            className="text-[9px] font-mono text-zinc-500 truncate"
            title={getUnitScaleConfig(renderSettings.unitScale).description}
          >
            {getUnitScaleConfig(renderSettings.unitScale).description}
          </div>
        </div>

        <label className="flex items-center justify-between cursor-pointer text-[11px]">
          <span className="text-zinc-300">3D Scale Ruler</span>
          <input
            type="checkbox"
            checked={!!renderSettings.showScaleRuler}
            onChange={(e) => onUpdateRenderSettings({ showScaleRuler: e.target.checked })}
            className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
          />
        </label>
      </div>

      {/* Viewport & Engine */}
      <div className="space-y-2.5 pt-2.5 border-t border-[#2a2e36]">
        <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
          Viewport &amp; Engine
        </span>

        <label className="flex items-center justify-between cursor-pointer text-[11px]">
          <span className="text-zinc-300">Cast Shadows</span>
          <input
            type="checkbox"
            checked={renderSettings.groundShadow}
            onChange={(e) => onUpdateRenderSettings({ groundShadow: e.target.checked })}
            className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
          />
        </label>

        <div className="space-y-2 pt-1 border-t border-[#232730]">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-zinc-400">Editor Void Backdrop</span>
            <span className="font-mono text-[9px] text-zinc-500">
              {(renderSettings.editorBgMode || 'gradient') === 'gradient' ? 'GRADIENT' : 'SOLID'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1">
            {(['gradient', 'solid'] as const).map((mode) => {
              const active = (renderSettings.editorBgMode || 'gradient') === mode;
              return (
                <button
                  key={mode}
                  onClick={() => {
                    onUpdateRenderSettings({ editorBgMode: mode });
                    sounds.playClick();
                  }}
                  className={`py-1 text-[10px] font-medium border transition ${
                    active
                      ? 'bg-[#253244] border-[#4da3ff] text-white'
                      : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {mode === 'gradient' ? 'Void Gradient' : 'Solid Color'}
                </button>
              );
            })}
          </div>

          {(renderSettings.editorBgMode || 'gradient') === 'gradient' ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1">
                {(['vertical', 'radial'] as const).map((style) => {
                  const active = (renderSettings.editorBgGradientStyle || 'vertical') === style;
                  return (
                    <button
                      key={style}
                      onClick={() => {
                        onUpdateRenderSettings({ editorBgGradientStyle: style });
                        sounds.playClick();
                      }}
                      className={`py-0.5 text-[10px] font-mono border transition ${
                        active
                          ? 'bg-[#1f2735] border-[#4da3ff]/70 text-zinc-100'
                          : 'bg-[#121418] border-[#2a2e36] text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      {style === 'vertical' ? 'Vertical' : 'Radial Vignette'}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: 'Midnight Studio', c1: '#090b10', c2: '#1b2230' },
                  { label: 'Deep Slate', c1: '#0e1118', c2: '#273142' },
                  { label: 'Obsidian Horizon', c1: '#06070a', c2: '#181e28' },
                  { label: 'Cyber Dusk', c1: '#0a0b16', c2: '#231b35' },
                ].map((preset) => {
                  const active =
                    (renderSettings.editorBgColor || '#06070a').toLowerCase() === preset.c1 &&
                    (renderSettings.editorBgColor2 || '#181e28').toLowerCase() === preset.c2;
                  return (
                    <button
                      key={preset.label}
                      onClick={() => {
                        onUpdateRenderSettings({
                          editorBgMode: 'gradient',
                          editorBgColor: preset.c1,
                          editorBgColor2: preset.c2,
                        });
                        sounds.playClick();
                      }}
                      className={`h-6 border transition ${
                        active
                          ? 'border-[#4da3ff] ring-1 ring-[#4da3ff]/60'
                          : 'border-[#2a2e36] hover:border-zinc-400'
                      }`}
                      style={{
                        background:
                          (renderSettings.editorBgGradientStyle || 'vertical') === 'radial'
                            ? `radial-gradient(circle, ${preset.c2} 0%, ${preset.c1} 100%)`
                            : `linear-gradient(180deg, ${preset.c1} 0%, ${preset.c2} 100%)`,
                      }}
                      title={preset.label}
                    />
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="relative flex items-center justify-between px-1.5 py-1 bg-[#121418] border border-[#2a2e36] hover:border-[#3c424e] cursor-pointer text-[10px]">
                  <span className="text-zinc-400">Top</span>
                  <span className="flex items-center space-x-1 font-mono text-[9px] text-zinc-300">
                    <span
                      className="w-3 h-3 border border-white/20 inline-block"
                      style={{ backgroundColor: renderSettings.editorBgColor || '#06070a' }}
                    />
                    <span>{(renderSettings.editorBgColor || '#06070a').toUpperCase()}</span>
                  </span>
                  <input
                    type="color"
                    value={renderSettings.editorBgColor || '#06070a'}
                    onChange={(e) =>
                      onUpdateRenderSettings({ editorBgColor: e.target.value, editorBgMode: 'gradient' })
                    }
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </label>
                <label className="relative flex items-center justify-between px-1.5 py-1 bg-[#121418] border border-[#2a2e36] hover:border-[#3c424e] cursor-pointer text-[10px]">
                  <span className="text-zinc-400">Horizon</span>
                  <span className="flex items-center space-x-1 font-mono text-[9px] text-zinc-300">
                    <span
                      className="w-3 h-3 border border-white/20 inline-block"
                      style={{ backgroundColor: renderSettings.editorBgColor2 || '#181e28' }}
                    />
                    <span>{(renderSettings.editorBgColor2 || '#181e28').toUpperCase()}</span>
                  </span>
                  <input
                    type="color"
                    value={renderSettings.editorBgColor2 || '#181e28'}
                    onChange={(e) =>
                      onUpdateRenderSettings({ editorBgColor2: e.target.value, editorBgMode: 'gradient' })
                    }
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="flex items-center space-x-1.5">
              {['#090a0d', '#111317', '#1b1f27', '#262c38'].map((hex) => (
                <button
                  key={hex}
                  onClick={() => {
                    onUpdateRenderSettings({ editorBgColor: hex, editorBgMode: 'solid' });
                    sounds.playClick();
                  }}
                  className={`w-6 h-5 border transition ${
                    (renderSettings.editorBgColor || '#06070a').toLowerCase() === hex
                      ? 'border-[#4da3ff] ring-1 ring-[#4da3ff]/60'
                      : 'border-[#2a2e36] hover:border-zinc-400'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={hex.toUpperCase()}
                />
              ))}
              <label
                className="relative flex-1 h-5 bg-[#121418] border border-[#2a2e36] hover:border-[#3c424e] flex items-center justify-center text-[10px] text-zinc-400 hover:text-zinc-200 cursor-pointer transition"
                title="Custom Editor Void Color"
              >
                <span>Custom</span>
                <input
                  type="color"
                  value={renderSettings.editorBgColor || '#06070a'}
                  onChange={(e) =>
                    onUpdateRenderSettings({ editorBgColor: e.target.value, editorBgMode: 'solid' })
                  }
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </label>
            </div>
          )}

          <p className="text-[9px] text-zinc-500 leading-tight">
            Edit / Paint / Animate void only. Render Studio keeps its own backdrop.
          </p>
        </div>
      </div>

      {/* Audio & Interface */}
      <div className="space-y-2.5 pt-2.5 border-t border-[#2a2e36]">
        <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
          Audio &amp; Feedback
        </span>

        <button
          onClick={onToggleSound}
          className="w-full flex items-center justify-between px-2 py-1.5 bg-[#121418] hover:bg-[#1a1d24] border border-[#2a2e36] text-[11px] transition"
        >
          <span className="flex items-center space-x-2 text-zinc-300">
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-[#4da3ff]" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-zinc-500" />
            )}
            <span>UI Sound Effects</span>
          </span>
          <span className={`font-mono text-[10px] ${soundEnabled ? 'text-emerald-400' : 'text-zinc-500'}`}>
            {soundEnabled ? 'ON' : 'OFF'}
          </span>
        </button>
      </div>

      {/* Workspace Modules */}
      {onUpdateWorkspaceModules && (
        <div className="space-y-2 pt-2.5 border-t border-[#2a2e36]">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
            Workspace Modules
          </span>

          {(
            [
              { key: 'voxEditImport' as const, label: 'Sandbox VoxEdit (.vxr/.vxm)' },
              { key: 'meshAndImageImport' as const, label: 'Mesh & Image Importers' },
              { key: 'qubicleAndPrint' as const, label: 'Qubicle / STL / Sprite Export' },
              { key: 'playMode' as const, label: '1st-Person Play Mode' },
            ] as const
          ).map((item) => {
            const enabled = workspaceModules[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onUpdateWorkspaceModules({ [item.key]: !enabled });
                  sounds.playClick();
                }}
                className="w-full flex items-center justify-between px-2 py-1.5 bg-[#121418] hover:bg-[#1a1d24] border border-[#2a2e36] text-[11px] transition cursor-pointer"
              >
                <span className="text-zinc-300 truncate pr-2">{item.label}</span>
                <span
                  className={`font-mono text-[10px] shrink-0 ${
                    enabled ? 'text-emerald-400' : 'text-zinc-500'
                  }`}
                >
                  {enabled ? 'ON' : 'OFF'}
                </span>
              </button>
            );
          })}

          <p className="text-[9px] text-zinc-500 leading-tight">
            Hide optional importers, exporters, or modes to keep your studio focused.
          </p>
        </div>
      )}
    </div>
  );
};
