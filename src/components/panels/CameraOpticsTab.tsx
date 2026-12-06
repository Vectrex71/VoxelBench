/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Crosshair, Eye, EyeOff, RotateCcw } from 'lucide-react';
import type {
  RenderAspectRatio,
  RenderFocusMode,
  RenderResolutionPreset,
  RenderSettings,
} from '../../types/voxel';
import { sounds } from '../../utils/audio';

interface CameraOpticsTabProps {
  renderSettings: RenderSettings;
  exportDims: { width: number; height: number };
  onUpdateRenderSettings: (updates: Partial<RenderSettings>) => void;
  isPickingFocus?: boolean;
  onTogglePickFocus?: (active: boolean) => void;
}

export const CameraOpticsTab: React.FC<CameraOpticsTabProps> = ({
  renderSettings,
  exportDims,
  onUpdateRenderSettings,
  isPickingFocus = false,
  onTogglePickFocus,
}) => {
  const aspectRatio = renderSettings.aspectRatio || '16:9';
  const resolutionPreset = renderSettings.resolutionPreset || '1080p';

  return (
    <div className="space-y-3.5">
      {/* Frame & Resolution */}
      <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
            Frame &amp; Resolution
          </span>
          <span className="font-mono text-[10px] text-[#4da3ff]">
            {exportDims.width} × {exportDims.height}
          </span>
        </div>

        <div className="grid grid-cols-4 bg-[#121418] border border-[#2a2e36] text-[10px]">
          {(['free', '16:9', '9:16', '1:1'] as RenderAspectRatio[]).map((ratio) => (
            <button
              key={ratio}
              onClick={() => {
                onUpdateRenderSettings({ aspectRatio: ratio });
                sounds.playClick();
              }}
              className={`py-1 border-r last:border-r-0 border-[#2a2e36] font-mono transition-colors ${
                aspectRatio === ratio
                  ? 'bg-[#253244] text-white font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {ratio === 'free' ? 'Free' : ratio}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-5 bg-[#121418] border border-[#2a2e36] text-[10px]">
          {(['720p', '1080p', '1440p', '4k', '8k'] as RenderResolutionPreset[]).map((res) => (
            <button
              key={res}
              onClick={() => {
                onUpdateRenderSettings({ resolutionPreset: res });
                sounds.playClick();
              }}
              className={`py-1 border-r last:border-r-0 border-[#2a2e36] font-mono uppercase transition-colors ${
                resolutionPreset === res
                  ? 'bg-[#253244] text-white font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title={
                res === '4k' || res === '8k'
                  ? `${res.toUpperCase()} Seamless Tiled High-Res Render (timeout-safe)`
                  : res.toUpperCase()
              }
            >
              {res}
            </button>
          ))}
        </div>
        {(exportDims.width > 1920 || exportDims.height > 1920) && (
          <div className="text-[9px] text-zinc-400 flex items-center justify-between">
            <span>Auto-Tiled High-Res Export</span>
            <span className="font-mono text-[#4da3ff]">GPU-Safe Stitch</span>
          </div>
        )}
      </div>

      {/* Lens, Exposure & Optical Bloom */}
      <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
        <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
          Lens &amp; Exposure
        </span>

        <div>
          <div className="flex justify-between text-[10px] mb-0.5">
            <span className="text-zinc-400">Camera FOV</span>
            <span className="font-mono text-zinc-200">{renderSettings.fov}°</span>
          </div>
          <input
            type="range"
            min="20"
            max="85"
            step="1"
            value={renderSettings.fov}
            onChange={(e) => onUpdateRenderSettings({ fov: parseInt(e.target.value, 10) })}
            className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-[10px] mb-0.5">
            <span className="text-zinc-400">Exposure (GI)</span>
            <span className="font-mono text-zinc-200">
              {(renderSettings.ptExposure ?? 1.08).toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min="0.6"
            max="1.8"
            step="0.04"
            value={renderSettings.ptExposure ?? 1.08}
            onChange={(e) =>
              onUpdateRenderSettings({ ptExposure: parseFloat(e.target.value) })
            }
            className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
          />
        </div>

        <label className="flex items-center justify-between cursor-pointer text-[11px] pt-1 border-t border-[#232730]">
          <span className="text-zinc-300">Optical Lens Bloom</span>
          <input
            type="checkbox"
            checked={renderSettings.bloomGlow}
            onChange={(e) => onUpdateRenderSettings({ bloomGlow: e.target.checked })}
            className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
          />
        </label>

        {renderSettings.bloomGlow && (
          <div>
            <div className="flex justify-between text-[10px] mb-0.5">
              <span className="text-zinc-400">Bloom Strength</span>
              <span className="font-mono text-zinc-200">{renderSettings.bloomIntensity.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.05"
              value={renderSettings.bloomIntensity}
              onChange={(e) => onUpdateRenderSettings({ bloomIntensity: parseFloat(e.target.value) })}
              className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
            />
          </div>
        )}
      </div>

      {/* Interactive Focus & Tilt-Shift ("X" Target) */}
      <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-1.5">
            <Crosshair className="w-3 h-3 text-[#4da3ff]" />
            <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
              Focus &amp; Tilt-Shift
            </span>
          </div>
          {(renderSettings.focusMode || 'off') !== 'off' && (
            <span className="font-mono text-[9px] text-zinc-500">
              X {Math.round((renderSettings.focusPoint?.[0] ?? 0.5) * 100)}% · Y{' '}
              {Math.round((renderSettings.focusPoint?.[1] ?? 0.5) * 100)}%
            </span>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { id: 'off', label: 'Off' },
              { id: 'circle', label: 'Circle' },
              { id: 'box', label: 'Box' },
              { id: 'tiltshift', label: 'Tilt' },
            ] as { id: RenderFocusMode; label: string }[]
          ).map((m) => {
            const activeMode = renderSettings.focusMode || 'off';
            const isSelected = activeMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (m.id === 'off') {
                    onUpdateRenderSettings({ focusMode: 'off' });
                    onTogglePickFocus?.(false);
                  } else {
                    onUpdateRenderSettings({
                      focusMode: m.id,
                      focusShowGuide: activeMode === 'off' ? true : renderSettings.focusShowGuide ?? true,
                    });
                  }
                  sounds.playClick();
                }}
                className={`px-1.5 py-1 text-[10px] font-medium border transition ${
                  isSelected
                    ? 'bg-[#253244] border-[#4da3ff] text-white'
                    : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e]'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {(renderSettings.focusMode || 'off') !== 'off' && (
          <div className="space-y-2 pt-0.5">
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => {
                  onTogglePickFocus?.(!isPickingFocus);
                  sounds.playClick();
                }}
                className={`flex items-center justify-center space-x-1 px-1.5 py-1 text-[10px] font-medium border transition ${
                  isPickingFocus
                    ? 'bg-[#4da3ff] border-[#7ec0ff] text-[#090b10] font-semibold'
                    : 'bg-[#121418] border-[#2a2e36] text-zinc-200 hover:bg-[#1f2229] hover:border-[#4da3ff]'
                }`}
                title="Click anywhere in the viewport to place the Focus X target"
              >
                <Crosshair className="w-3 h-3" />
                <span>{isPickingFocus ? 'Click View' : 'Set X'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateRenderSettings({ focusPoint: [0.5, 0.5] });
                  sounds.playTick();
                }}
                className="flex items-center justify-center space-x-1 px-1.5 py-1 text-[10px] font-medium bg-[#121418] hover:bg-[#1f2229] border border-[#2a2e36] text-zinc-300 hover:text-zinc-100 transition"
                title="Reset Focus X to viewport center"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Center</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateRenderSettings({
                    focusShowGuide: renderSettings.focusShowGuide === false,
                  });
                  sounds.playTick();
                }}
                className={`flex items-center justify-center space-x-1 px-1.5 py-1 text-[10px] font-medium border transition ${
                  renderSettings.focusShowGuide !== false
                    ? 'bg-[#1d2532] border-[#3b5272] text-[#7ec0ff]'
                    : 'bg-[#121418] border-[#2a2e36] text-zinc-500 hover:text-zinc-200'
                }`}
                title="Show or hide the interactive X target & sharp-zone guide"
              >
                {renderSettings.focusShowGuide !== false ? (
                  <Eye className="w-3 h-3" />
                ) : (
                  <EyeOff className="w-3 h-3" />
                )}
                <span>Guide</span>
              </button>
            </div>

            <div>
              <div className="flex justify-between text-[10px] mb-0.5">
                <span className="text-zinc-400">Sharp Area</span>
                <span className="font-mono text-zinc-200">
                  {Math.round((renderSettings.focusSize ?? 0.18) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.04"
                max="0.55"
                step="0.01"
                value={renderSettings.focusSize ?? 0.18}
                onChange={(e) => onUpdateRenderSettings({ focusSize: parseFloat(e.target.value) })}
                className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[10px] mb-0.5">
                <span className="text-zinc-400">Soft Falloff</span>
                <span className="font-mono text-zinc-200">
                  {Math.round((renderSettings.focusFeather ?? 0.22) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.04"
                max="0.55"
                step="0.01"
                value={renderSettings.focusFeather ?? 0.22}
                onChange={(e) => onUpdateRenderSettings({ focusFeather: parseFloat(e.target.value) })}
                className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[10px] mb-0.5">
                <span className="text-zinc-400">Outer Blur</span>
                <span className="font-mono text-zinc-200">
                  {Math.round((renderSettings.focusBlur ?? 0.65) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.05"
                max="1.0"
                step="0.02"
                value={renderSettings.focusBlur ?? 0.65}
                onChange={(e) => onUpdateRenderSettings({ focusBlur: parseFloat(e.target.value) })}
                className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
              />
            </div>

            {renderSettings.focusMode === 'box' && (
              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Box Aspect</span>
                  <span className="font-mono text-zinc-200">
                    {(renderSettings.focusAspect ?? 1.35).toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min="0.4"
                  max="2.5"
                  step="0.05"
                  value={renderSettings.focusAspect ?? 1.35}
                  onChange={(e) => onUpdateRenderSettings({ focusAspect: parseFloat(e.target.value) })}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>
            )}

            {(renderSettings.focusMode === 'box' || renderSettings.focusMode === 'tiltshift') && (
              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Angle</span>
                  <span className="font-mono text-zinc-200">
                    {Math.round(renderSettings.focusAngle ?? 0)}°
                  </span>
                </div>
                <input
                  type="range"
                  min="-90"
                  max="90"
                  step="1"
                  value={renderSettings.focusAngle ?? 0}
                  onChange={(e) => onUpdateRenderSettings({ focusAngle: parseFloat(e.target.value) })}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>
            )}

            <p className="text-[10px] text-zinc-500 leading-snug">
              Drag the <span className="text-zinc-300 font-semibold">X</span> target directly on the viewport to focus any detail in real time.
            </p>
          </div>
        )}
      </div>

      {/* Physical Depth of Field (Bokeh) */}
      <div className="space-y-2">
        <label className="flex items-center justify-between cursor-pointer text-[11px]">
          <span className="text-zinc-300 font-medium">Depth of Field (Bokeh)</span>
          <input
            type="checkbox"
            checked={!!renderSettings.dofEnabled}
            onChange={(e) => onUpdateRenderSettings({ dofEnabled: e.target.checked })}
            className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
          />
        </label>

        {renderSettings.dofEnabled && (
          <div className="space-y-2">
            <div>
              <div className="flex justify-between text-[10px] mb-0.5">
                <span className="text-zinc-400">Focus Distance</span>
                <span className="font-mono text-zinc-200">{Math.round(renderSettings.dofFocus ?? 48)} vx</span>
              </div>
              <input
                type="range"
                min="10"
                max="160"
                step="1"
                value={renderSettings.dofFocus ?? 48}
                onChange={(e) => onUpdateRenderSettings({ dofFocus: parseFloat(e.target.value) })}
                className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] mb-0.5">
                <span className="text-zinc-400">Bokeh Aperture</span>
                <span className="font-mono text-zinc-200">
                  {Math.round((renderSettings.dofAperture ?? 0.25) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.05"
                max="1.0"
                step="0.05"
                value={renderSettings.dofAperture ?? 0.25}
                onChange={(e) => onUpdateRenderSettings({ dofAperture: parseFloat(e.target.value) })}
                className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
