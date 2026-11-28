/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ArrayCloneConfig,
  ProceduralGeneratorKind,
  ProceduralGeneratorParams,
  SceneNode,
  WorldBuilderSettings,
  WorldSnapGridSize,
} from '../types/voxel';
import {
  ArrowDownToLine,
  Combine,
  Dices,
  FolderPlus,
  Grid3x3,
  LayoutGrid,
  Link2,
  Magnet,
  PackagePlus,
  Sparkles,
  SplitSquareHorizontal,
  Wand2,
} from 'lucide-react';
import { sounds } from '../utils/audio';
import { KITBASH_CATEGORIES, KITBASH_ITEMS, KitbashCategory } from '../utils/kitbashLibrary';
import { PROCEDURAL_GENERATORS } from '../utils/proceduralGenerators';

interface WorldBuilderPanelProps {
  nodes: SceneNode[];
  activeNodeId: string;
  worldSettings: WorldBuilderSettings;
  onChangeWorldSettings: (updates: Partial<WorldBuilderSettings>) => void;
  onOpenImportIntoScene: () => void;
  onDropKitbashAsset?: (assetId: string) => void;
  onGenerateProceduralAsset?: (params: ProceduralGeneratorParams) => void;
  onGroundActiveNode: () => void;
  onSnapActiveToNeighbor: (axis: 'x' | 'z') => void;
  onArrayClone: (config: ArrayCloneConfig) => void;
  onGroupSceneBlocks: () => void;
  onSmartMergeBlocks: (scope: 'subtree' | 'all') => void;
  onAutoSplitActiveNode: (tileSize: 32 | 64 | 128) => void;
  feedback?: string | null;
}

const TILE_GRID_OPTIONS: { value: WorldSnapGridSize; label: string }[] = [
  { value: 0, label: 'Free' },
  { value: 16, label: '16' },
  { value: 32, label: '32' },
  { value: 64, label: '64' },
  { value: 128, label: '128' },
  { value: 256, label: '256' },
];

export const WorldBuilderPanel: React.FC<WorldBuilderPanelProps> = ({
  nodes,
  activeNodeId,
  worldSettings,
  onChangeWorldSettings,
  onOpenImportIntoScene,
  onDropKitbashAsset,
  onGenerateProceduralAsset,
  onGroundActiveNode,
  onSnapActiveToNeighbor,
  onArrayClone,
  onGroupSceneBlocks,
  onSmartMergeBlocks,
  onAutoSplitActiveNode,
  feedback,
}) => {
  const [kitbashCategory, setKitbashCategory] = useState<KitbashCategory>('nature');
  const [procKind, setProcKind] = useState<ProceduralGeneratorKind>('tree');
  const [procStyle, setProcStyle] = useState<string>('oak');
  const [procSeed, setProcSeed] = useState<number>(42);
  const [procScale, setProcScale] = useState<number>(2);
  const [procDetail, setProcDetail] = useState<number>(1.0);
  const [arrayCfg, setArrayCfg] = useState<ArrayCloneConfig>({
    countX: 3,
    countY: 1,
    countZ: 1,
    gapX: 0,
    gapY: 0,
    gapZ: 0,
    linked: true,
  });
  const [splitTileSize, setSplitTileSize] = useState<32 | 64 | 128>(64);

  const activeProcMeta = useMemo(
    () => PROCEDURAL_GENERATORS.find((g) => g.kind === procKind) || PROCEDURAL_GENERATORS[0],
    [procKind]
  );

  const visibleKitbashItems = useMemo(
    () => KITBASH_ITEMS.filter((item) => item.category === kitbashCategory),
    [kitbashCategory]
  );

  const activeNode = useMemo(
    () => nodes.find((n) => n.id === activeNodeId) || nodes[0],
    [nodes, activeNodeId]
  );

  const { blockCount, linkedCount } = useMemo(() => {
    let blocks = 0;
    let linked = 0;
    for (const n of nodes) {
      if (n.isController) continue;
      blocks++;
      if (n.linkedGroupId) linked++;
    }
    return { blockCount: blocks, linkedCount: linked };
  }, [nodes]);

  const totalArrayAdditions = Math.max(
    0,
    Math.min(64, arrayCfg.countX * arrayCfg.countY * arrayCfg.countZ) - 1
  );

  return (
    <div className="space-y-3">
      {/* Header & Kitbash Import Into Scene */}
      <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
            <LayoutGrid className="w-3 h-3 text-[#4da3ff]" />
            <span>World &amp; City Builder</span>
          </span>
          <span className="font-mono tabular-nums text-[9px] text-zinc-400">
            {blockCount} blk{blockCount === 1 ? '' : 's'}
            {linkedCount > 0 ? ` · ${linkedCount} inst` : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            onOpenImportIntoScene();
            sounds.playClick();
          }}
          className="w-full py-1.5 px-2 bg-[#253244] hover:bg-[#2d3d52] text-white border border-[#3b5272] text-[11px] font-medium flex items-center justify-center space-x-1.5 transition"
          title="Import .vxbn, .vox, .qb, VoxEdit, or 3D meshes directly into the current scene"
        >
          <PackagePlus className="w-3.5 h-3.5 text-[#4da3ff]" />
          <span>Import Asset Into Scene (Kitbash)</span>
        </button>
      </div>

      {/* LIB-1: Built-in Kitbash Library (1-Click Drop Into Scene) */}
      {onDropKitbashAsset && (
        <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>Kitbash Library</span>
            </span>
            <span className="font-mono text-[9px] text-zinc-500">1-Click Drop</span>
          </div>

          <div className="grid grid-cols-4 bg-[#121418] border border-[#2a2e36] text-[9px]">
            {KITBASH_CATEGORIES.map((cat, idx) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setKitbashCategory(cat.id);
                  sounds.playTick();
                }}
                className={`py-1 transition-colors ${
                  idx < KITBASH_CATEGORIES.length - 1 ? 'border-r border-[#2a2e36]' : ''
                } ${
                  kitbashCategory === cat.id
                    ? 'bg-[#253244] text-white font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {visibleKitbashItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onDropKitbashAsset(item.id);
                }}
                title={`${item.name} (${item.sizeLabel}) — ${item.description}`}
                className="p-1.5 bg-[#121418] hover:bg-[#1c2330] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition group flex flex-col space-y-0.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center space-x-1.5 min-w-0">
                    <span
                      className="w-2 h-2 shrink-0 border border-white/20"
                      style={{ backgroundColor: item.accentHex }}
                    />
                    <span className="text-[10px] font-medium text-zinc-100 group-hover:text-white truncate">
                      {item.name}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[9px] text-zinc-500 font-mono">
                  <span>{item.sizeLabel}</span>
                  <span className="text-[#4da3ff] opacity-80 group-hover:opacity-100">+ Drop</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* FX-1: Seeded Procedural 1-Click Generators */}
      {onGenerateProceduralAsset && (
        <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
              <Wand2 className="w-3 h-3 text-emerald-400" />
              <span>Procedural Generator</span>
            </span>
            <span className="font-mono text-[9px] text-zinc-500">Seed #{procSeed}</span>
          </div>

          <div className="grid grid-cols-5 bg-[#121418] border border-[#2a2e36] text-[9px]">
            {PROCEDURAL_GENERATORS.map((gen, idx) => (
              <button
                key={gen.kind}
                type="button"
                onClick={() => {
                  setProcKind(gen.kind);
                  setProcStyle(gen.styles[0]?.id || '');
                  setProcScale((prev) =>
                    Math.max(gen.minScale, Math.min(gen.maxScale, prev))
                  );
                  sounds.playTick();
                }}
                className={`py-1 transition-colors ${
                  idx < PROCEDURAL_GENERATORS.length - 1 ? 'border-r border-[#2a2e36]' : ''
                } ${
                  procKind === gen.kind
                    ? 'bg-[#253244] text-white font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {gen.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1">
            {activeProcMeta.styles.map((st) => {
              const active = procStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setProcStyle(st.id);
                    sounds.playTick();
                  }}
                  className={`px-1.5 py-1 border text-[10px] flex items-center space-x-1.5 transition ${
                    active
                      ? 'bg-[#1c2838] border-[#4da3ff] text-white font-medium'
                      : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span
                    className="w-2 h-2 shrink-0 border border-white/20"
                    style={{ backgroundColor: st.accentHex }}
                  />
                  <span className="truncate">{st.label}</span>
                </button>
              );
            })}
          </div>

          <div className="bg-[#121418] border border-[#2a2e36] p-1.5 space-y-1.5 text-[10px]">
            <div className="flex items-center space-x-1.5">
              <span className="text-[9px] text-zinc-400 w-10 shrink-0">Seed</span>
              <input
                type="range"
                min={1}
                max={999}
                step={1}
                value={procSeed}
                onChange={(e) => setProcSeed(parseInt(e.target.value, 10) || 1)}
                className="flex-1 accent-emerald-400 h-1 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => {
                  setProcSeed(Math.floor(Math.random() * 999) + 1);
                  sounds.playTick();
                }}
                title="Randomize seed"
                className="px-1.5 py-0.5 bg-[#1b2029] hover:bg-[#253244] border border-[#2a2e36] text-zinc-300 hover:text-white transition"
              >
                <Dices className="w-3 h-3" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[9px]">
                  <span className="text-zinc-400">{activeProcMeta.scaleLabel}</span>
                  <span className="font-mono tabular-nums text-zinc-200">{procScale}</span>
                </div>
                <input
                  type="range"
                  min={activeProcMeta.minScale}
                  max={activeProcMeta.maxScale}
                  step={1}
                  value={Math.max(activeProcMeta.minScale, Math.min(activeProcMeta.maxScale, procScale))}
                  onChange={(e) => setProcScale(parseInt(e.target.value, 10))}
                  className="w-full accent-[#4da3ff] h-1 cursor-pointer"
                />
              </div>

              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[9px]">
                  <span className="text-zinc-400">Detail</span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {Math.round(procDetail * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.5}
                  step={0.1}
                  value={procDetail}
                  onChange={(e) => setProcDetail(parseFloat(e.target.value))}
                  className="w-full accent-[#4da3ff] h-1 cursor-pointer"
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const clampedScale = Math.max(
                activeProcMeta.minScale,
                Math.min(activeProcMeta.maxScale, procScale)
              );
              onGenerateProceduralAsset({
                kind: procKind,
                style: procStyle || activeProcMeta.styles[0]?.id || '',
                seed: procSeed,
                scale: clampedScale,
                detail: procDetail,
              });
              sounds.playClick();
            }}
            className="w-full py-1.5 px-2 bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-100 border border-emerald-500/50 text-[10px] font-medium flex items-center justify-center space-x-1.5 transition"
          >
            <Wand2 className="w-3 h-3 text-emerald-400" />
            <span>Generate {activeProcMeta.label} &amp; Drop</span>
          </button>
        </div>
      )}

      {/* Edge-to-Edge & Tile-Grid Snapping */}
      <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
            <Magnet className="w-3 h-3 text-emerald-400" />
            <span>Tile &amp; Edge Snapping</span>
          </span>
          <span className="font-mono text-[9px] text-zinc-500">
            {worldSettings.tileGridSize > 0 ? `${worldSettings.tileGridSize} vx` : 'Free'}
          </span>
        </div>

        <div className="grid grid-cols-6 bg-[#121418] border border-[#2a2e36] text-[9px] font-mono">
          {TILE_GRID_OPTIONS.map((opt, idx) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                onChangeWorldSettings({
                  tileGridSize: opt.value,
                  showTileGrid: opt.value >= 16 ? true : worldSettings.showTileGrid,
                });
                sounds.playTick();
              }}
              className={`py-1 transition-colors ${
                idx < TILE_GRID_OPTIONS.length - 1 ? 'border-r border-[#2a2e36]' : ''
              } ${
                worldSettings.tileGridSize === opt.value
                  ? 'bg-[#253244] text-white font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title={opt.value === 0 ? 'Free placement' : `Snap to ${opt.value}×${opt.value} world tile grid`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
          <button
            type="button"
            onClick={() => {
              onChangeWorldSettings({ edgeSnapEnabled: !worldSettings.edgeSnapEnabled });
              sounds.playTick();
            }}
            className={`py-1 px-2 border flex items-center justify-center space-x-1 transition ${
              worldSettings.edgeSnapEnabled
                ? 'bg-emerald-950/50 border-emerald-500/60 text-emerald-200 font-medium'
                : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
            }`}
            title="Magnetically snap dragged blocks flush edge-to-edge against neighbors"
          >
            <Magnet className="w-3 h-3 shrink-0" />
            <span>Edge Snap</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onChangeWorldSettings({ showTileGrid: !worldSettings.showTileGrid });
              sounds.playTick();
            }}
            className={`py-1 px-2 border flex items-center justify-center space-x-1 transition ${
              worldSettings.showTileGrid
                ? 'bg-[#253244] border-[#4da3ff] text-sky-200 font-medium'
                : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
            }`}
            title="Show major world tile grid overlay on ground plane"
          >
            <Grid3x3 className="w-3 h-3 shrink-0" />
            <span>Tile Grid</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 text-[10px]">
          <button
            type="button"
            onClick={() => {
              onGroundActiveNode();
              sounds.playClick();
            }}
            className="py-1 px-1.5 bg-[#121418] hover:bg-[#1f2430] border border-[#2a2e36] text-zinc-300 hover:text-white flex items-center justify-center space-x-1 transition"
            title="Drop active block flush to Y = 0"
          >
            <ArrowDownToLine className="w-3 h-3 text-amber-400 shrink-0" />
            <span>Y=0</span>
          </button>
          <button
            type="button"
            disabled={blockCount < 2}
            onClick={() => {
              onSnapActiveToNeighbor('x');
              sounds.playClick();
            }}
            className={`py-1 px-1.5 border flex items-center justify-center transition ${
              blockCount >= 2
                ? 'bg-[#121418] hover:bg-[#1f2430] border-[#2a2e36] text-zinc-300 hover:text-white'
                : 'bg-[#121418] border-[#23262d] text-zinc-600 cursor-not-allowed'
            }`}
            title="Snap active block flush against nearest neighbor along +X"
          >
            <span>Snap +X</span>
          </button>
          <button
            type="button"
            disabled={blockCount < 2}
            onClick={() => {
              onSnapActiveToNeighbor('z');
              sounds.playClick();
            }}
            className={`py-1 px-1.5 border flex items-center justify-center transition ${
              blockCount >= 2
                ? 'bg-[#121418] hover:bg-[#1f2430] border-[#2a2e36] text-zinc-300 hover:text-white'
                : 'bg-[#121418] border-[#23262d] text-zinc-600 cursor-not-allowed'
            }`}
            title="Snap active block flush against nearest neighbor along +Z"
          >
            <span>Snap +Z</span>
          </button>
        </div>
      </div>

      {/* Array / Grid Clone */}
      <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
            Array / Grid Clone
          </span>
          <span className="font-mono tabular-nums text-[9px] text-[#4da3ff]">
            +{totalArrayAdditions} {arrayCfg.linked ? 'linked' : 'copies'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[10px]">
          {([
            { key: 'countX', gapKey: 'gapX', axis: 'X', color: 'text-red-400' },
            { key: 'countY', gapKey: 'gapY', axis: 'Y', color: 'text-emerald-400' },
            { key: 'countZ', gapKey: 'gapZ', axis: 'Z', color: 'text-sky-400' },
          ] as const).map((item) => (
            <div key={item.axis} className="bg-[#121418] border border-[#2a2e36] p-1.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className={`font-mono font-semibold text-[9px] ${item.color}`}>
                  {item.axis} Count
                </span>
                <span className="font-mono tabular-nums text-[10px] text-zinc-100">
                  {arrayCfg[item.key]}×
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={6}
                step={1}
                value={arrayCfg[item.key]}
                onChange={(e) =>
                  setArrayCfg((prev) => ({ ...prev, [item.key]: parseInt(e.target.value, 10) }))
                }
                className="w-full accent-[#4da3ff] h-1 cursor-pointer"
              />
              <div className="flex items-center justify-between text-[9px]">
                <span className="text-zinc-500">Gap</span>
                <input
                  type="number"
                  min={-32}
                  max={128}
                  step={1}
                  value={arrayCfg[item.gapKey]}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    setArrayCfg((prev) => ({
                      ...prev,
                      [item.gapKey]: Number.isFinite(v) ? v : 0,
                    }));
                  }}
                  className="w-10 bg-[#0e1014] border border-[#2a2e36] focus:border-[#4da3ff] px-1 py-0 text-right font-mono tabular-nums text-[9px] text-zinc-200 outline-none"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center space-x-1.5 text-[10px] text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={arrayCfg.linked}
              onChange={(e) => setArrayCfg((prev) => ({ ...prev, linked: e.target.checked }))}
              className="accent-cyan-400 w-3 h-3 cursor-pointer"
            />
            <Link2 className="w-3 h-3 text-cyan-400" />
            <span>Linked Prefabs</span>
          </label>

          <button
            type="button"
            disabled={totalArrayAdditions <= 0}
            onClick={() => {
              onArrayClone(arrayCfg);
              sounds.playClick();
            }}
            className={`px-2.5 py-1 border text-[10px] font-medium transition ${
              totalArrayAdditions > 0
                ? 'bg-[#253244] hover:bg-[#2d3d52] border-[#3b5272] text-white'
                : 'bg-[#121418] border-[#23262d] text-zinc-600 cursor-not-allowed'
            }`}
            title="Roll out active block or group into an X×Y×Z array"
          >
            Generate Array
          </button>
        </div>
      </div>

      {/* Smart Merge, Group & Auto-Split */}
      <div className="space-y-2">
        <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
          Merge, Group &amp; Auto-Split
        </span>

        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
          <button
            type="button"
            onClick={() => {
              onGroupSceneBlocks();
              sounds.playClick();
            }}
            className="py-1.5 px-2 bg-[#121418] hover:bg-[#1f2430] border border-[#2a2e36] text-zinc-200 flex items-center justify-center space-x-1 transition"
            title="Wrap top-level blocks into a movable City Block Controller group"
          >
            <FolderPlus className="w-3 h-3 text-[#4da3ff]" />
            <span>Group Block</span>
          </button>

          <button
            type="button"
            disabled={blockCount < 2}
            onClick={() => {
              onSmartMergeBlocks(activeNode?.isController ? 'subtree' : 'all');
              sounds.playClick();
            }}
            className={`py-1.5 px-2 border flex items-center justify-center space-x-1 transition ${
              blockCount >= 2
                ? 'bg-[#121418] hover:bg-[#1f2430] border-[#2a2e36] text-zinc-200'
                : 'bg-[#121418] border-[#23262d] text-zinc-600 cursor-not-allowed'
            }`}
            title="Losslessly merge visible blocks into 1 volume (auto-tiles into 256³ blocks if oversized)"
          >
            <Combine className="w-3 h-3 text-emerald-400" />
            <span>{activeNode?.isController ? 'Merge Group' : 'Smart Merge'}</span>
          </button>
        </div>

        <div className="flex items-center space-x-1.5 bg-[#121418] border border-[#2a2e36] p-1.5">
          <span className="text-[9px] text-zinc-400 shrink-0">Tile</span>
          <div className="flex border border-[#2a2e36] text-[9px] font-mono">
            {([32, 64, 128] as const).map((sz, i) => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  setSplitTileSize(sz);
                  sounds.playTick();
                }}
                className={`px-1.5 py-0.5 transition ${
                  i < 2 ? 'border-r border-[#2a2e36]' : ''
                } ${
                  splitTileSize === sz
                    ? 'bg-[#253244] text-white font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {sz}³
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!activeNode || activeNode.isController}
            onClick={() => {
              onAutoSplitActiveNode(splitTileSize);
              sounds.playClick();
            }}
            className={`flex-1 py-0.5 px-2 border text-[10px] font-medium flex items-center justify-center space-x-1 transition ${
              activeNode && !activeNode.isController
                ? 'bg-[#1b222e] hover:bg-[#253244] border-[#3b5272] text-zinc-100'
                : 'bg-[#14161b] border-[#23262d] text-zinc-600 cursor-not-allowed'
            }`}
            title="Split active large volume into seamless edge-to-edge world tiles"
          >
            <SplitSquareHorizontal className="w-3 h-3 text-amber-400" />
            <span>Auto-Split</span>
          </button>
        </div>
      </div>
    </div>
  );
};
