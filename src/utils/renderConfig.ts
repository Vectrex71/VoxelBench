/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PanoramaResolutionPreset, RenderAspectRatio, RenderResolutionPreset } from '../types/voxel';

export function getPanoramaDimensions(
  preset: PanoramaResolutionPreset = '4k'
): { width: number; height: number } {
  if (preset === '2k') return { width: 2048, height: 1024 };
  if (preset === '8k') return { width: 8192, height: 4096 };
  return { width: 4096, height: 2048 };
}

export function getRenderExportDimensions(
  aspectRatio: RenderAspectRatio = '16:9',
  resolutionPreset: RenderResolutionPreset = '1080p',
  viewportWidth = 1280,
  viewportHeight = 720
): { width: number; height: number } {
  const heightMap: Record<RenderResolutionPreset, number> = {
    '720p': 720,
    '1080p': 1080,
    '1440p': 1440,
    '4k': 2160,
    '8k': 4320,
  };
  const base = heightMap[resolutionPreset] || 1080;

  if (aspectRatio === '16:9') {
    return {
      width: Math.round((base * 16) / 9),
      height: base,
    };
  }
  if (aspectRatio === '9:16') {
    return {
      width: base,
      height: Math.round((base * 16) / 9),
    };
  }
  if (aspectRatio === '1:1') {
    return {
      width: base,
      height: base,
    };
  }

  // 'free' keeps live viewport aspect ratio scaled cleanly to target height
  const safeW = Math.max(1, viewportWidth);
  const safeH = Math.max(1, viewportHeight);
  const aspect = safeW / safeH;
  return {
    width: Math.min(8192, Math.max(256, Math.round(base * aspect))),
    height: Math.min(8192, Math.max(256, base)),
  };
}

export function getAspectRatioNumber(aspectRatio: RenderAspectRatio = '16:9'): number | null {
  if (aspectRatio === '16:9') return 16 / 9;
  if (aspectRatio === '9:16') return 9 / 16;
  if (aspectRatio === '1:1') return 1;
  return null;
}

export const GRADIENT_PRESETS: Array<{
  label: string;
  top: string;
  bottom: string;
  style: 'vertical' | 'radial';
}> = [
  { label: 'Obsidian', top: '#0c0e12', bottom: '#232834', style: 'vertical' },
  { label: 'Nordic Dusk', top: '#141c2b', bottom: '#334155', style: 'vertical' },
  { label: 'Studio Slate', top: '#181a1f', bottom: '#373e4c', style: 'radial' },
  { label: 'Warm Clay', top: '#1f1916', bottom: '#44362c', style: 'radial' },
  { label: 'Daylight', top: '#cbd5e1', bottom: '#f1f5f9', style: 'vertical' },
];
