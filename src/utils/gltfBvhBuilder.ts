/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

export const GLTF_BVH_TEX_WIDTH = 2048;

export interface GltfEmissiveLight {
  localPos: [number, number, number];
  color: [number, number, number];
}

export interface GltfBvhGpuData {
  triangleCount: number;
  nodeCount: number;
  materialCount: number;
  sourceTriangleCount: number;
  wasSimplified: boolean;
  localMin: [number, number, number];
  localMax: [number, number, number];
  bvhNodesTex: THREE.DataTexture;
  triPosTex: THREE.DataTexture;
  triAttrTex: THREE.DataTexture;
  matDataTex: THREE.DataTexture;
  albedoAtlasTex: THREE.Texture;
  emissiveAtlasTex: THREE.Texture;
  pbrAtlasTex: THREE.Texture;
  emissiveLights: GltfEmissiveLight[];
  /** Ultra-fast O(log N) CPU BVH raycast in glTF local space (for 60 FPS Play Mode collision) */
  raycastLocal: (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ) => { t: number; nx: number; ny: number; nz: number } | null;
  dispose: () => void;
}

interface ExtractedMaterial {
  baseColor: [number, number, number]; // linear RGB
  opacity: number;
  isTransparent: boolean;
  roughness: number;
  metalness: number;
  ior: number;
  transmission: number;
  emissive: [number, number, number]; // linear RGB * intensity
  hasEmissiveMap: boolean;
  alphaCutoff: number;
  doubleSided: boolean;
  map: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  metalnessMap: THREE.Texture | null;
  emissiveMap: THREE.Texture | null;
  aoMap: THREE.Texture | null;
  atlasRect: [number, number, number, number]; // u0, v0, u1, v1
  emissiveAtlasRect: [number, number, number, number]; // u0, v0, u1, v1
  pbrAtlasRect: [number, number, number, number]; // u0, v0, u1, v1
}

function createFloatDataTex(
  data: Float32Array,
  width: number,
  height: number
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function getDrawableImageSource(tex: THREE.Texture): CanvasImageSource | null {
  const img = (tex.image ?? (tex as unknown as { source?: { data?: unknown } }).source?.data) as unknown;
  if (!img) return null;
  if (
    typeof HTMLImageElement !== 'undefined' &&
    img instanceof HTMLImageElement &&
    img.complete &&
    img.naturalWidth > 0
  ) {
    return img;
  }
  if (
    typeof HTMLCanvasElement !== 'undefined' &&
    img instanceof HTMLCanvasElement &&
    img.width > 0
  ) {
    return img;
  }
  if (
    typeof ImageBitmap !== 'undefined' &&
    img instanceof ImageBitmap &&
    img.width > 0
  ) {
    return img;
  }
  if (
    typeof OffscreenCanvas !== 'undefined' &&
    img instanceof OffscreenCanvas &&
    img.width > 0
  ) {
    return img as unknown as CanvasImageSource;
  }
  // Support DataTexture with raw RGBA pixel array
  const raw = img as { data?: Uint8Array | Uint8ClampedArray; width?: number; height?: number };
  if (raw.data && raw.width && raw.height && raw.width > 0 && raw.height > 0) {
    const c = document.createElement('canvas');
    c.width = raw.width;
    c.height = raw.height;
    const ctx = c.getContext('2d');
    if (ctx) {
      const clamped = new Uint8ClampedArray(raw.width * raw.height * 4);
      if (raw.data.length === clamped.length) {
        clamped.set(raw.data);
      } else {
        const pxCount = raw.width * raw.height;
        const ch = Math.max(1, Math.floor(raw.data.length / pxCount));
        for (let i = 0; i < pxCount; i++) {
          clamped[i * 4 + 0] = raw.data[i * ch] ?? 255;
          clamped[i * 4 + 1] = raw.data[i * ch + Math.min(1, ch - 1)] ?? 255;
          clamped[i * 4 + 2] = raw.data[i * ch + Math.min(2, ch - 1)] ?? 255;
          clamped[i * 4 + 3] = ch >= 4 ? (raw.data[i * ch + 3] ?? 255) : 255;
        }
      }
      ctx.putImageData(new ImageData(clamped, raw.width, raw.height), 0, 0);
      return c;
    }
  }
  return null;
}

function getSourceDimensions(src: CanvasImageSource): { w: number; h: number } {
  const s = src as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  return {
    w: s.naturalWidth || s.width || 0,
    h: s.naturalHeight || s.height || 0,
  };
}

function isPixelArtTexture(tex: THREE.Texture, src: CanvasImageSource): boolean {
  if (tex.magFilter === THREE.NearestFilter || tex.minFilter === THREE.NearestFilter) {
    return true;
  }
  const { w, h } = getSourceDimensions(src);
  // Small palette/pixel-art textures (e.g. VoxEdit/Sandbox <= 256px) must stay razor sharp
  return w > 0 && h > 0 && w <= 256 && h <= 256;
}

function makeDummyColorTex(r: number, g: number, b: number, a: number): THREE.DataTexture {
  const dummy = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  dummy.colorSpace = THREE.NoColorSpace;
  dummy.minFilter = THREE.LinearFilter;
  dummy.magFilter = THREE.LinearFilter;
  dummy.generateMipmaps = false;
  dummy.needsUpdate = true;
  return dummy;
}

function hasNonBlackPixelsInRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  if (w <= 0 || h <= 0) return false;
  try {
    const data = ctx.getImageData(x, y, w, h).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 10 || data[i + 1] > 10 || data[i + 2] > 10) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

/**
 * Packs either diffuse albedo maps or RGB emissive maps into a dedicated GPU atlas.
 * - Single unique texture: exact 1:1 native resolution passthrough (zero padding, zero scaling, zero dropped texels).
 * - Multi-texture: keeps 1:1 native texels whenever they fit in 4096px, and NEVER uses nearest-neighbor downscaling.
 */
function packColorAtlas(
  materials: ExtractedMaterial[],
  channel: 'albedo' | 'emissive',
  maxAtlasSize: number
): THREE.Texture {
  const uniqueTextures: THREE.Texture[] = [];
  const texToIndex = new Map<string, number>();

  for (const m of materials) {
    const tex = channel === 'albedo' ? m.map : m.emissiveMap;
    if (!tex) continue;
    const src = getDrawableImageSource(tex);
    if (!src) {
      if (channel === 'albedo') {
        m.map = null;
      } else {
        m.emissiveMap = null;
        m.hasEmissiveMap = false;
        m.emissive = [0, 0, 0];
      }
      continue;
    }
    if (!texToIndex.has(tex.uuid)) {
      texToIndex.set(tex.uuid, uniqueTextures.length);
      uniqueTextures.push(tex);
    }
  }

  if (uniqueTextures.length === 0) {
    for (const m of materials) {
      if (channel === 'albedo') m.atlasRect = [0, 0, -1, -1];
      else m.emissiveAtlasRect = [0, 0, -1, -1];
    }
    return channel === 'albedo'
      ? makeDummyColorTex(255, 255, 255, 255)
      : makeDummyColorTex(0, 0, 0, 255);
  }

  // Fast path: 1 unique texture -> exact 1:1 native resolution passthrough (bit-exact with Three.js PBR!)
  if (uniqueTextures.length === 1) {
    const tex = uniqueTextures[0];
    const src = getDrawableImageSource(tex)!;
    const { w: srcW, h: srcH } = getSourceDimensions(src);
    const maxSingleDim = 4096;
    let dstW = Math.max(1, srcW);
    let dstH = Math.max(1, srcH);
    let isDownscaled = false;
    if (dstW > maxSingleDim || dstH > maxSingleDim) {
      const sc = Math.min(maxSingleDim / dstW, maxSingleDim / dstH);
      dstW = Math.max(1, Math.round(dstW * sc));
      dstH = Math.max(1, Math.round(dstH * sc));
      isDownscaled = true;
    }

    const canvas = document.createElement('canvas');
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext('2d');
    let hasEmission = true;

    if (ctx) {
      ctx.clearRect(0, 0, dstW, dstH);
      ctx.save();
      ctx.imageSmoothingEnabled = isDownscaled || !isPixelArtTexture(tex, src);
      if (ctx.imageSmoothingEnabled) {
        ctx.imageSmoothingQuality = 'high';
      }
      if (tex.flipY !== false) {
        ctx.translate(0, dstH);
        ctx.scale(1, -1);
      }
      ctx.drawImage(src, 0, 0, dstW, dstH);
      ctx.restore();

      if (channel === 'emissive') {
        hasEmission = hasNonBlackPixelsInRect(ctx, 0, 0, dstW, dstH);
      }
    }

    if (channel === 'emissive' && !hasEmission) {
      for (const m of materials) {
        if (m.emissiveMap && m.emissiveMap.uuid === tex.uuid) {
          m.emissive = [0, 0, 0];
          m.hasEmissiveMap = false;
          m.emissiveAtlasRect = [0, 0, -1, -1];
        }
      }
      return makeDummyColorTex(0, 0, 0, 255);
    }

    for (const m of materials) {
      if (channel === 'albedo') {
        m.atlasRect = m.map && m.map.uuid === tex.uuid ? [0, 0, 1, 1] : [0, 0, -1, -1];
      } else {
        if (m.emissiveMap && m.emissiveMap.uuid === tex.uuid) {
          m.emissiveAtlasRect = [0, 0, 1, 1];
          m.hasEmissiveMap = true;
        } else {
          m.emissiveAtlasRect = [0, 0, -1, -1];
        }
      }
    }

    const useNearest = !isDownscaled && isPixelArtTexture(tex, src);
    const atlasTex = new THREE.CanvasTexture(canvas);
    atlasTex.colorSpace = THREE.NoColorSpace;
    atlasTex.flipY = false;
    atlasTex.minFilter = useNearest ? THREE.NearestFilter : THREE.LinearFilter;
    atlasTex.magFilter = useNearest ? THREE.NearestFilter : THREE.LinearFilter;
    atlasTex.wrapS = THREE.ClampToEdgeWrapping;
    atlasTex.wrapT = THREE.ClampToEdgeWrapping;
    atlasTex.generateMipmaps = false;
    atlasTex.needsUpdate = true;
    return atlasTex;
  }

  // Multi-texture packing: preserve 1:1 native texels whenever they fit within 4096px, never nearest-downscale
  let allPixelArt = true;
  let maxSrcDim = 64;
  for (const tex of uniqueTextures) {
    const src = getDrawableImageSource(tex);
    if (!src) continue;
    const { w, h } = getSourceDimensions(src);
    if (w > maxSrcDim) maxSrcDim = w;
    if (h > maxSrcDim) maxSrcDim = h;
    if (!isPixelArtTexture(tex, src)) {
      allPixelArt = false;
    }
  }

  const gridSide = Math.ceil(Math.sqrt(uniqueTextures.length));
  const pad = 2;
  const maxPackedBudget = Math.max(2048, Math.min(4096, Math.max(maxAtlasSize, 4096)));
  const idealCell = maxSrcDim + pad * 2;
  const cellSize =
    idealCell * gridSide <= maxPackedBudget
      ? idealCell
      : Math.max(32, Math.floor(maxPackedBudget / gridSide));
  const finalSize = cellSize * gridSide;
  const innerSize = cellSize - pad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = finalSize;
  canvas.height = finalSize;
  const ctx = canvas.getContext('2d');
  const rects: [number, number, number, number][] = [];
  const texHasEmission: boolean[] = [];
  let anyDownscaled = false;

  // Pre-check if any texture will be downscaled so filter choice & inset stay consistent
  for (const tex of uniqueTextures) {
    const src = getDrawableImageSource(tex);
    if (!src) continue;
    const { w, h } = getSourceDimensions(src);
    if (w > innerSize || h > innerSize) {
      anyDownscaled = true;
      break;
    }
  }
  const useNearest = allPixelArt && !anyDownscaled;
  const inset = useNearest ? 0.001 : 0.5;

  if (ctx) {
    ctx.clearRect(0, 0, finalSize, finalSize);

    for (let i = 0; i < uniqueTextures.length; i++) {
      const tex = uniqueTextures[i];
      const src = getDrawableImageSource(tex);
      const gx = i % gridSide;
      const gy = Math.floor(i / gridSide);
      const x0 = gx * cellSize;
      const y0 = gy * cellSize;
      const ix = x0 + pad;
      const iy = y0 + pad;

      let drawW = innerSize;
      let drawH = innerSize;
      let isDownscaled = false;
      let nonBlack = true;

      if (src) {
        const { w: srcW, h: srcH } = getSourceDimensions(src);
        if (srcW > 0 && srcH > 0) {
          if (srcW <= innerSize && srcH <= innerSize) {
            // Exact 1:1 native texels (preserves non-square aspect ratio and every single 1-texel line!)
            drawW = srcW;
            drawH = srcH;
          } else {
            const sc = Math.min(innerSize / srcW, innerSize / srcH);
            drawW = Math.max(1, Math.round(srcW * sc));
            drawH = Math.max(1, Math.round(srcH * sc));
            isDownscaled = true;
          }
        }

        const pixelArt = isPixelArtTexture(tex, src);
        ctx.save();
        // NEVER use nearest-neighbor when downscaling or 1-texel lines will vanish!
        ctx.imageSmoothingEnabled = isDownscaled || !pixelArt;
        if (ctx.imageSmoothingEnabled) {
          ctx.imageSmoothingQuality = 'high';
        }
        if (tex.flipY === false) {
          ctx.drawImage(src, ix - pad, iy - pad, drawW + pad * 2, drawH + pad * 2);
          ctx.drawImage(src, ix, iy, drawW, drawH);
        } else {
          ctx.translate(0, iy * 2 + drawH);
          ctx.scale(1, -1);
          ctx.drawImage(src, ix - pad, iy - pad, drawW + pad * 2, drawH + pad * 2);
          ctx.drawImage(src, ix, iy, drawW, drawH);
        }
        ctx.restore();

        if (channel === 'emissive') {
          nonBlack = hasNonBlackPixelsInRect(ctx, ix, iy, drawW, drawH);
        }
      }

      texHasEmission.push(nonBlack);
      const u0 = (ix + inset) / finalSize;
      const v0 = (iy + inset) / finalSize;
      const u1 = (ix + drawW - inset) / finalSize;
      const v1 = (iy + drawH - inset) / finalSize;
      rects.push([u0, v0, u1, v1]);
    }
  }

  for (const m of materials) {
    if (channel === 'albedo') {
      if (m.map && texToIndex.has(m.map.uuid)) {
        const idx = texToIndex.get(m.map.uuid)!;
        m.atlasRect = rects[idx] || [0, 0, -1, -1];
      } else {
        m.atlasRect = [0, 0, -1, -1];
      }
    } else {
      if (m.emissiveMap && texToIndex.has(m.emissiveMap.uuid)) {
        const idx = texToIndex.get(m.emissiveMap.uuid)!;
        if (texHasEmission[idx]) {
          m.emissiveAtlasRect = rects[idx] || [0, 0, -1, -1];
          m.hasEmissiveMap = true;
        } else {
          m.emissive = [0, 0, 0];
          m.hasEmissiveMap = false;
          m.emissiveAtlasRect = [0, 0, -1, -1];
        }
      } else {
        m.emissiveAtlasRect = [0, 0, -1, -1];
      }
    }
  }

  const atlasTex = new THREE.CanvasTexture(canvas);
  // Upload raw sRGB bytes and decode explicitly with srgbToLinear() in GLSL for 100% consistent WebGL2 color accuracy
  atlasTex.colorSpace = THREE.NoColorSpace;
  atlasTex.flipY = false;
  atlasTex.minFilter = useNearest ? THREE.NearestFilter : THREE.LinearFilter;
  atlasTex.magFilter = useNearest ? THREE.NearestFilter : THREE.LinearFilter;
  atlasTex.wrapS = THREE.ClampToEdgeWrapping;
  atlasTex.wrapT = THREE.ClampToEdgeWrapping;
  atlasTex.generateMipmaps = false;
  atlasTex.needsUpdate = true;
  return atlasTex;
}

function readTexturePixels(tex: THREE.Texture, width: number, height: number): Uint8ClampedArray | null {
  const src = getDrawableImageSource(tex);
  if (!src) return null;
  const { w: srcW, h: srcH } = getSourceDimensions(src);
  const isDownscaled = width < srcW || height < srcH;
  const pixelArt = isPixelArtTexture(tex, src);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = isDownscaled || !pixelArt;
  if (ctx.imageSmoothingEnabled) {
    ctx.imageSmoothingQuality = 'high';
  }
  ctx.save();
  if (tex.flipY !== false) {
    ctx.translate(0, height);
    ctx.scale(1, -1);
  }
  ctx.drawImage(src, 0, 0, width, height);
  ctx.restore();
  try {
    return ctx.getImageData(0, 0, width, height).data;
  } catch {
    return null;
  }
}

/**
 * Packs per-texel glTF PBR maps (roughnessMap.g, metalnessMap.b, aoMap.r)
 * into a single linear RGBA8 atlas (R=255, G=roughness, B=metalness, A=ao).
 * Prevents glTF 2.0's default metallicFactor=1 / roughnessFactor=1 from distorting PBR shading.
 */
function packPbrAtlas(
  materials: ExtractedMaterial[],
  maxAtlasSize: number
): THREE.Texture {
  const pbrMatIndices: number[] = [];

  for (let i = 0; i < materials.length; i++) {
    const m = materials[i];
    const hasAnyMap = Boolean(m.roughnessMap || m.metalnessMap || m.aoMap);
    if (!hasAnyMap) {
      m.pbrAtlasRect = [0, 0, -1, -1];
      continue;
    }
    const rSrc = m.roughnessMap ? getDrawableImageSource(m.roughnessMap) : null;
    const mSrc = m.metalnessMap ? getDrawableImageSource(m.metalnessMap) : null;
    const aSrc = m.aoMap ? getDrawableImageSource(m.aoMap) : null;

    if (!rSrc && !mSrc && !aSrc) {
      // Unreadable GPU-only PBR textures: apply safe dielectric fallbacks
      if (m.metalnessMap && m.metalness >= 0.9) m.metalness = 0.12;
      if (m.roughnessMap && m.roughness >= 0.95) m.roughness = 0.62;
      m.pbrAtlasRect = [0, 0, -1, -1];
      continue;
    }

    pbrMatIndices.push(i);
  }

  if (pbrMatIndices.length === 0) {
    return makeDummyColorTex(255, 140, 0, 255);
  }

  // Fast path: 1 PBR material -> exact native resolution (up to 2048px, zero padding)
  if (pbrMatIndices.length === 1) {
    const m = materials[pbrMatIndices[0]];
    const refTex = m.roughnessMap || m.metalnessMap || m.aoMap;
    const refSrc = refTex ? getDrawableImageSource(refTex) : null;
    const refDims = refSrc ? getSourceDimensions(refSrc) : { w: 256, h: 256 };
    const maxSingle = Math.max(256, Math.min(maxAtlasSize, 2048));
    let w = Math.max(1, refDims.w || 256);
    let h = Math.max(1, refDims.h || 256);
    let isDownscaled = false;
    if (w > maxSingle || h > maxSingle) {
      const sc = Math.min(maxSingle / w, maxSingle / h);
      w = Math.max(1, Math.round(w * sc));
      h = Math.max(1, Math.round(h * sc));
      isDownscaled = true;
    }

    const roughPix = m.roughnessMap ? readTexturePixels(m.roughnessMap, w, h) : null;
    const metalPix = m.metalnessMap ? readTexturePixels(m.metalnessMap, w, h) : null;
    const aoPix = m.aoMap ? readTexturePixels(m.aoMap, w, h) : null;

    const pxCount = w * h;
    const outData = new Uint8ClampedArray(pxCount * 4);
    let sumRough = 0;
    let sumMetal = 0;
    const baseR = m.roughness;
    const baseM = m.metalness;

    for (let p = 0; p < pxCount; p++) {
      const o = p * 4;
      const rVal = roughPix ? Math.max(0.04, Math.min(0.99, baseR * (roughPix[o + 1] / 255))) : baseR;
      const mVal = metalPix ? Math.max(0.0, Math.min(1.0, baseM * (metalPix[o + 2] / 255))) : baseM;
      const aoVal = aoPix ? aoPix[o + 0] : 255;
      sumRough += rVal;
      sumMetal += mVal;
      outData[o + 0] = 255;
      outData[o + 1] = Math.round(rVal * 255);
      outData[o + 2] = Math.round(mVal * 255);
      outData[o + 3] = aoVal;
    }

    m.roughness = Math.max(0.04, Math.min(0.99, sumRough / pxCount));
    m.metalness = Math.max(0.0, Math.min(1.0, sumMetal / pxCount));
    m.pbrAtlasRect = [0, 0, 1, 1];

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.putImageData(new ImageData(outData, w, h), 0, 0);
    }

    const useNearest = !isDownscaled && Boolean(refTex && refSrc && isPixelArtTexture(refTex, refSrc));
    const pbrTex = new THREE.CanvasTexture(canvas);
    pbrTex.colorSpace = THREE.NoColorSpace;
    pbrTex.flipY = false;
    pbrTex.minFilter = useNearest ? THREE.NearestFilter : THREE.LinearFilter;
    pbrTex.magFilter = useNearest ? THREE.NearestFilter : THREE.LinearFilter;
    pbrTex.wrapS = THREE.ClampToEdgeWrapping;
    pbrTex.wrapT = THREE.ClampToEdgeWrapping;
    pbrTex.generateMipmaps = false;
    pbrTex.needsUpdate = true;
    return pbrTex;
  }

  const gridSide = Math.ceil(Math.sqrt(pbrMatIndices.length));
  const atlasDim = Math.max(256, Math.min(maxAtlasSize, 2048));
  const cellSize = Math.max(32, Math.min(512, Math.floor(atlasDim / gridSide)));
  const finalSize = cellSize * gridSide;
  const pad = cellSize >= 64 ? 2 : 1;
  const innerSize = cellSize - pad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = finalSize;
  canvas.height = finalSize;
  const ctx = canvas.getContext('2d');

  // Cache decoded pixel arrays by texture uuid so shared metallicRoughnessTexture is read once
  const pixCache = new Map<string, Uint8ClampedArray | null>();
  const getCachedPix = (tex: THREE.Texture | null): Uint8ClampedArray | null => {
    if (!tex) return null;
    const key = `${tex.uuid}:${innerSize}`;
    if (pixCache.has(key)) return pixCache.get(key)!;
    const data = readTexturePixels(tex, innerSize, innerSize);
    pixCache.set(key, data);
    return data;
  };

  let allPbrPixelArt = true;
  let anyPbrDownscaled = false;
  for (const matIdx of pbrMatIndices) {
    const m = materials[matIdx];
    const checkTex = m.roughnessMap || m.metalnessMap || m.aoMap;
    if (checkTex) {
      const src = getDrawableImageSource(checkTex);
      if (!src || !isPixelArtTexture(checkTex, src)) {
        allPbrPixelArt = false;
      }
      if (src) {
        const { w, h } = getSourceDimensions(src);
        if (w > innerSize || h > innerSize) anyPbrDownscaled = true;
      }
    }
  }
  const usePbrNearest = allPbrPixelArt && !anyPbrDownscaled;

  if (ctx) {
    ctx.clearRect(0, 0, finalSize, finalSize);
    ctx.imageSmoothingEnabled = !usePbrNearest;
    const cellCanvas = document.createElement('canvas');
    cellCanvas.width = innerSize;
    cellCanvas.height = innerSize;
    const cellCtx = cellCanvas.getContext('2d');

    for (let k = 0; k < pbrMatIndices.length; k++) {
      const matIdx = pbrMatIndices[k];
      const m = materials[matIdx];
      const gx = k % gridSide;
      const gy = Math.floor(k / gridSide);
      const x0 = gx * cellSize;
      const y0 = gy * cellSize;
      const ix = x0 + pad;
      const iy = y0 + pad;

      const roughPix = getCachedPix(m.roughnessMap);
      const metalPix = getCachedPix(m.metalnessMap);
      const aoPix = getCachedPix(m.aoMap);

      const outData = new Uint8ClampedArray(innerSize * innerSize * 4);
      const pxCount = innerSize * innerSize;
      let sumRough = 0;
      let sumMetal = 0;

      const baseR = m.roughness;
      const baseM = m.metalness;

      for (let p = 0; p < pxCount; p++) {
        const o = p * 4;
        const rVal = roughPix ? Math.max(0.04, Math.min(0.99, baseR * (roughPix[o + 1] / 255))) : baseR;
        const mVal = metalPix ? Math.max(0.0, Math.min(1.0, baseM * (metalPix[o + 2] / 255))) : baseM;
        const aoVal = aoPix ? aoPix[o + 0] : 255;

        sumRough += rVal;
        sumMetal += mVal;

        outData[o + 0] = 255;
        outData[o + 1] = Math.round(rVal * 255);
        outData[o + 2] = Math.round(mVal * 255);
        outData[o + 3] = aoVal;
      }

      // Store average roughness/metalness as accurate scalar fallbacks
      m.roughness = Math.max(0.04, Math.min(0.99, sumRough / pxCount));
      m.metalness = Math.max(0.0, Math.min(1.0, sumMetal / pxCount));

      if (cellCtx) {
        cellCtx.putImageData(new ImageData(outData, innerSize, innerSize), 0, 0);
        ctx.drawImage(cellCanvas, x0, y0, cellSize, cellSize);
        ctx.drawImage(cellCanvas, ix, iy, innerSize, innerSize);
      }

      const inset = usePbrNearest ? 0.001 : 0.5;
      const u0 = (ix + inset) / finalSize;
      const v0 = (iy + inset) / finalSize;
      const u1 = (ix + innerSize - inset) / finalSize;
      const v1 = (iy + innerSize - inset) / finalSize;
      m.pbrAtlasRect = [u0, v0, u1, v1];
    }
  }

  const pbrTex = new THREE.CanvasTexture(canvas);
  pbrTex.colorSpace = THREE.NoColorSpace;
  pbrTex.flipY = false;
  pbrTex.minFilter = usePbrNearest ? THREE.NearestFilter : THREE.LinearFilter;
  pbrTex.magFilter = usePbrNearest ? THREE.NearestFilter : THREE.LinearFilter;
  pbrTex.wrapS = THREE.ClampToEdgeWrapping;
  pbrTex.wrapT = THREE.ClampToEdgeWrapping;
  pbrTex.generateMipmaps = false;
  pbrTex.needsUpdate = true;
  return pbrTex;
}

function extractMaterialInfo(mat: THREE.Material | undefined): ExtractedMaterial {
  const std = mat as THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | undefined;
  const col = new THREE.Color(0xcccccc);
  if (std && 'color' in std && std.color instanceof THREE.Color) {
    col.copy(std.color);
  }
  const emCol = new THREE.Color(0x000000);
  let emInt = 0;
  if (std && 'emissive' in std && std.emissive instanceof THREE.Color) {
    emCol.copy(std.emissive);
    emInt = typeof (std as THREE.MeshStandardMaterial).emissiveIntensity === 'number'
      ? (std as THREE.MeshStandardMaterial).emissiveIntensity
      : 1.0;
  }

  const roughness =
    std && 'roughness' in std && typeof std.roughness === 'number'
      ? Math.max(0.04, Math.min(1.0, std.roughness))
      : 0.55;
  const metalness =
    std && 'metalness' in std && typeof std.metalness === 'number'
      ? Math.max(0.0, Math.min(1.0, std.metalness))
      : 0.0;
  const rawOpacity =
    mat && typeof mat.opacity === 'number'
      ? Math.max(0.02, Math.min(1.0, mat.opacity))
      : 1.0;
  const rawTransmission =
    std && 'transmission' in std && typeof (std as THREE.MeshPhysicalMaterial).transmission === 'number'
      ? Math.max(0.0, Math.min(1.0, (std as THREE.MeshPhysicalMaterial).transmission))
      : 0.0;
  const isTransparent = Boolean(mat && (mat.transparent || rawTransmission > 0.05));
  const opacity = isTransparent ? rawOpacity : 1.0;
  const transmission = isTransparent
    ? rawTransmission > 0.05
      ? rawTransmission
      : rawOpacity < 0.88
        ? Math.max(0.35, 1.0 - rawOpacity)
        : 0.0
    : 0.0;
  const ior =
    std && 'ior' in std && typeof (std as THREE.MeshPhysicalMaterial).ior === 'number'
      ? Math.max(1.05, Math.min(2.4, (std as THREE.MeshPhysicalMaterial).ior))
      : 1.5;
  const alphaCutoff =
    mat && typeof mat.alphaTest === 'number' && mat.alphaTest > 0
      ? Math.min(0.95, mat.alphaTest)
      : 0.0;
  const map =
    std && 'map' in std && std.map instanceof THREE.Texture ? std.map : null;
  const roughnessMap =
    std && 'roughnessMap' in std && (std as THREE.MeshStandardMaterial).roughnessMap instanceof THREE.Texture
      ? (std as THREE.MeshStandardMaterial).roughnessMap
      : null;
  const metalnessMap =
    std && 'metalnessMap' in std && (std as THREE.MeshStandardMaterial).metalnessMap instanceof THREE.Texture
      ? (std as THREE.MeshStandardMaterial).metalnessMap
      : null;
  const emissiveMap =
    std && 'emissiveMap' in std && (std as THREE.MeshStandardMaterial).emissiveMap instanceof THREE.Texture
      ? (std as THREE.MeshStandardMaterial).emissiveMap
      : null;
  const aoMap =
    std && 'aoMap' in std && (std as THREE.MeshStandardMaterial).aoMap instanceof THREE.Texture
      ? (std as THREE.MeshStandardMaterial).aoMap
      : null;

  return {
    baseColor: [col.r, col.g, col.b],
    opacity,
    isTransparent,
    roughness,
    metalness,
    ior,
    transmission,
    emissive: [emCol.r * emInt, emCol.g * emInt, emCol.b * emInt],
    hasEmissiveMap: Boolean(emissiveMap),
    alphaCutoff,
    doubleSided: mat ? mat.side === THREE.DoubleSide : false,
    map,
    roughnessMap,
    metalnessMap,
    emissiveMap,
    aoMap,
    atlasRect: [0, 0, -1, -1],
    emissiveAtlasRect: [0, 0, -1, -1],
    pbrAtlasRect: [0, 0, -1, -1],
  };
}

/**
 * Builds a Chromebook-friendly, SAH-binned GPU Triangle-BVH + Packed Albedo Atlas
 * from any Three.js glTF scene root (including SkinnedMesh bone poses & morph targets).
 */
export function buildGltfBvhGpuData(
  rootGroup: THREE.Object3D,
  options?: { maxTriangles?: number; atlasSize?: number }
): GltfBvhGpuData | null {
  const maxTriangles = Math.max(2000, options?.maxTriangles ?? 120000);
  const atlasSize = Math.max(256, Math.min(4096, options?.atlasSize ?? 2048));

  rootGroup.updateMatrixWorld(true);
  const invRootMat = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();

  // Pass 1: Collect meshes & total triangle count
  interface MeshJob {
    mesh: THREE.Mesh;
    geometry: THREE.BufferGeometry;
    localMat: THREE.Matrix4;
    normalMat: THREE.Matrix3;
    flippedWinding: boolean;
    triCount: number;
    groups: { start: number; count: number; materialIndex: number }[];
    materials: THREE.Material[];
  }

  const jobs: MeshJob[] = [];
  let sourceTriangleCount = 0;

  rootGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    // Verify ancestor visibility up to rootGroup
    let p: THREE.Object3D | null = mesh.parent;
    while (p && p !== rootGroup) {
      if (!p.visible) return;
      p = p.parent;
    }

    const geom = mesh.geometry as THREE.BufferGeometry | undefined;
    if (!geom) return;
    const posAttr = geom.getAttribute('position');
    if (!posAttr || posAttr.count < 3) return;

    const index = geom.getIndex();
    const vertCount = index ? index.count : posAttr.count;
    const triCount = Math.floor(vertCount / 3);
    if (triCount <= 0) return;

    const localMat = new THREE.Matrix4().multiplyMatrices(invRootMat, mesh.matrixWorld);
    const det = localMat.determinant();
    const normalMat = new THREE.Matrix3().getNormalMatrix(localMat);
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    const groups =
      geom.groups && geom.groups.length > 0
        ? geom.groups.map((g) => ({
            start: g.start,
            count: g.count,
            materialIndex: g.materialIndex ?? 0,
          }))
        : [{ start: 0, count: triCount * 3, materialIndex: 0 }];

    jobs.push({
      mesh,
      geometry: geom,
      localMat,
      normalMat,
      flippedWinding: det < 0,
      triCount,
      groups,
      materials: mats,
    });
    sourceTriangleCount += triCount;
  });

  if (sourceTriangleCount === 0) return null;

  const wasSimplified = sourceTriangleCount > maxTriangles;
  const strideRatio = wasSimplified ? sourceTriangleCount / maxTriangles : 1;

  // Deduplicate materials
  const extractedMaterials: ExtractedMaterial[] = [];
  const matKeyToIdx = new Map<string, number>();

  const registerMaterial = (mat: THREE.Material | undefined, hasVColorTint?: [number, number, number]): number => {
    // Only split material by vertex color when quantized tint differs significantly
    const vcSuffix = hasVColorTint
      ? `|vc:${Math.round(hasVColorTint[0] * 12)},${Math.round(hasVColorTint[1] * 12)},${Math.round(hasVColorTint[2] * 12)}`
      : '';
    const key = `${mat?.uuid ?? 'default'}${vcSuffix}`;
    const existing = matKeyToIdx.get(key);
    if (existing !== undefined) return existing;
    if (extractedMaterials.length >= 255) return 0;

    const info = extractMaterialInfo(mat);
    if (hasVColorTint) {
      info.baseColor = [
        info.baseColor[0] * hasVColorTint[0],
        info.baseColor[1] * hasVColorTint[1],
        info.baseColor[2] * hasVColorTint[2],
      ];
    }
    const idx = extractedMaterials.length;
    extractedMaterials.push(info);
    matKeyToIdx.set(key, idx);
    return idx;
  };

  // Pre-allocate flat triangle arrays
  const estCount = Math.min(sourceTriangleCount, maxTriangles + jobs.length + 16);
  const v0Arr = new Float32Array(estCount * 3);
  const e1Arr = new Float32Array(estCount * 3);
  const e2Arr = new Float32Array(estCount * 3);
  const n0Arr = new Float32Array(estCount * 3);
  const n1Arr = new Float32Array(estCount * 3);
  const n2Arr = new Float32Array(estCount * 3);
  const uvArr = new Float32Array(estCount * 6);
  const matIdxArr = new Int32Array(estCount);
  const dsArr = new Uint8Array(estCount);
  const triMinX = new Float32Array(estCount);
  const triMinY = new Float32Array(estCount);
  const triMinZ = new Float32Array(estCount);
  const triMaxX = new Float32Array(estCount);
  const triMaxY = new Float32Array(estCount);
  const triMaxZ = new Float32Array(estCount);
  const triCenX = new Float32Array(estCount);
  const triCenY = new Float32Array(estCount);
  const triCenZ = new Float32Array(estCount);

  // Emissive cluster accumulator (group emissive triangles by material into up to 8 point lights)
  const emAccum = new Map<
    number,
    { sumX: number; sumY: number; sumZ: number; count: number; col: [number, number, number] }
  >();

  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceN = new THREE.Vector3();
  const vn0 = new THREE.Vector3();
  const vn1 = new THREE.Vector3();
  const vn2 = new THREE.Vector3();

  let triWrite = 0;

  for (const job of jobs) {
    const { mesh, geometry, localMat, normalMat, flippedWinding, groups, materials } = job;
    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const uvAttr = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const colAttr = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    const index = geometry.getIndex();
    const isSkinned = Boolean((mesh as THREE.SkinnedMesh).isSkinnedMesh);
    if (isSkinned) {
      const skinned = mesh as THREE.SkinnedMesh;
      skinned.skeleton?.update();
    }
    const hasMorphs = Boolean(
      mesh.morphTargetInfluences &&
      mesh.morphTargetInfluences.some((w) => Math.abs(w) > 1e-4)
    );
    const useDeformedPos = isSkinned || hasMorphs;

    const readVertexPos = (vi: number, out: THREE.Vector3) => {
      if (useDeformedPos && typeof mesh.getVertexPosition === 'function') {
        mesh.getVertexPosition(vi, out);
      } else {
        out.fromBufferAttribute(posAttr, vi);
      }
      out.applyMatrix4(localMat);
    };

    const readVertexNorm = (vi: number, fallback: THREE.Vector3, out: THREE.Vector3) => {
      if (normAttr && !isSkinned) {
        out.fromBufferAttribute(normAttr, vi).applyMatrix3(normalMat);
        if (out.lengthSq() > 1e-8) {
          out.normalize();
          return;
        }
      }
      out.copy(fallback);
    };

    for (const grp of groups) {
      const grpMat = materials[grp.materialIndex] ?? materials[0];
      const stdMat = grpMat as THREE.MeshStandardMaterial | undefined;
      const uvTex = stdMat?.map ?? stdMat?.emissiveMap ?? stdMat?.roughnessMap ?? null;
      const uvRepeatX = uvTex ? uvTex.repeat.x : 1;
      const uvRepeatY = uvTex ? uvTex.repeat.y : 1;
      const uvOffsetX = uvTex ? uvTex.offset.x : 0;
      const uvOffsetY = uvTex ? uvTex.offset.y : 0;

      const baseMatIdx = colAttr ? -1 : registerMaterial(grpMat);
      const grpStart = Math.max(0, grp.start);
      const grpEnd = Math.min(index ? index.count : posAttr.count, grp.start + grp.count);
      const grpTris = Math.floor((grpEnd - grpStart) / 3);
      if (grpTris <= 0) continue;

      // Only stride large meshes when over the Chromebook/desktop triangle budget
      const localStride = wasSimplified && job.triCount > 1200 ? strideRatio : 1;

      for (let tFloat = 0; tFloat < grpTris; tFloat += localStride) {
        if (triWrite >= estCount) break;
        const tLocal = Math.floor(tFloat);
        const baseI = grpStart + tLocal * 3;
        let i0 = index ? index.getX(baseI) : baseI;
        let i1 = index ? index.getX(baseI + 1) : baseI + 1;
        let i2 = index ? index.getX(baseI + 2) : baseI + 2;
        if (flippedWinding) {
          const tmp = i1;
          i1 = i2;
          i2 = tmp;
        }

        readVertexPos(i0, p0);
        readVertexPos(i1, p1);
        readVertexPos(i2, p2);

        e1.subVectors(p1, p0);
        e2.subVectors(p2, p0);
        faceN.crossVectors(e1, e2);
        const areaSq = faceN.lengthSq();
        if (areaSq < 1e-20 || !Number.isFinite(areaSq)) continue;
        faceN.multiplyScalar(1 / Math.sqrt(areaSq));

        readVertexNorm(i0, faceN, vn0);
        readVertexNorm(i1, faceN, vn1);
        readVertexNorm(i2, faceN, vn2);

        // Keep vertex normals oriented consistently with geometric face normal
        if (vn0.dot(faceN) < 0) vn0.negate();
        if (vn1.dot(faceN) < 0) vn1.negate();
        if (vn2.dot(faceN) < 0) vn2.negate();

        let matIdx = baseMatIdx;
        if (colAttr) {
          const vr = (colAttr.getX(i0) + colAttr.getX(i1) + colAttr.getX(i2)) / 3;
          const vg = (colAttr.getY(i0) + colAttr.getY(i1) + colAttr.getY(i2)) / 3;
          const vb = (colAttr.getZ(i0) + colAttr.getZ(i1) + colAttr.getZ(i2)) / 3;
          matIdx = registerMaterial(grpMat, [vr, vg, vb]);
        }

        const k3 = triWrite * 3;
        v0Arr[k3 + 0] = p0.x;
        v0Arr[k3 + 1] = p0.y;
        v0Arr[k3 + 2] = p0.z;
        e1Arr[k3 + 0] = e1.x;
        e1Arr[k3 + 1] = e1.y;
        e1Arr[k3 + 2] = e1.z;
        e2Arr[k3 + 0] = e2.x;
        e2Arr[k3 + 1] = e2.y;
        e2Arr[k3 + 2] = e2.z;

        n0Arr[k3 + 0] = vn0.x;
        n0Arr[k3 + 1] = vn0.y;
        n0Arr[k3 + 2] = vn0.z;
        n1Arr[k3 + 0] = vn1.x;
        n1Arr[k3 + 1] = vn1.y;
        n1Arr[k3 + 2] = vn1.z;
        n2Arr[k3 + 0] = vn2.x;
        n2Arr[k3 + 1] = vn2.y;
        n2Arr[k3 + 2] = vn2.z;

        const k6 = triWrite * 6;
        if (uvAttr) {
          uvArr[k6 + 0] = uvAttr.getX(i0) * uvRepeatX + uvOffsetX;
          uvArr[k6 + 1] = uvAttr.getY(i0) * uvRepeatY + uvOffsetY;
          uvArr[k6 + 2] = uvAttr.getX(i1) * uvRepeatX + uvOffsetX;
          uvArr[k6 + 3] = uvAttr.getY(i1) * uvRepeatY + uvOffsetY;
          uvArr[k6 + 4] = uvAttr.getX(i2) * uvRepeatX + uvOffsetX;
          uvArr[k6 + 5] = uvAttr.getY(i2) * uvRepeatY + uvOffsetY;
        }

        matIdxArr[triWrite] = matIdx;
        dsArr[triWrite] = extractedMaterials[matIdx]?.doubleSided ? 1 : 0;

        const minX = Math.min(p0.x, p1.x, p2.x);
        const minY = Math.min(p0.y, p1.y, p2.y);
        const minZ = Math.min(p0.z, p1.z, p2.z);
        const maxX = Math.max(p0.x, p1.x, p2.x);
        const maxY = Math.max(p0.y, p1.y, p2.y);
        const maxZ = Math.max(p0.z, p1.z, p2.z);
        triMinX[triWrite] = minX;
        triMinY[triWrite] = minY;
        triMinZ[triWrite] = minZ;
        triMaxX[triWrite] = maxX;
        triMaxY[triWrite] = maxY;
        triMaxZ[triWrite] = maxZ;

        const cx = (p0.x + p1.x + p2.x) * (1 / 3);
        const cy = (p0.y + p1.y + p2.y) * (1 / 3);
        const cz = (p0.z + p1.z + p2.z) * (1 / 3);
        triCenX[triWrite] = cx;
        triCenY[triWrite] = cy;
        triCenZ[triWrite] = cz;

        triWrite++;
      }
    }
  }

  const triCount = triWrite;
  if (triCount === 0) return null;

  // Pack diffuse albedo, RGB emissive, and PBR maps into dedicated lossless native-resolution atlases
  const albedoAtlasTex = packColorAtlas(extractedMaterials, 'albedo', atlasSize);
  const emissiveAtlasTex = packColorAtlas(extractedMaterials, 'emissive', atlasSize);
  const pbrAtlasTex = packPbrAtlas(extractedMaterials, Math.min(atlasSize, 2048));

  // Build emissive point lights ONLY after packPbrAtlas has verified real non-black emission
  for (let i = 0; i < triCount; i++) {
    const mIdx = matIdxArr[i];
    const mInfo = extractedMaterials[mIdx];
    if (
      mInfo &&
      !mInfo.hasEmissiveMap &&
      (mInfo.emissive[0] + mInfo.emissive[1] + mInfo.emissive[2]) > 0.35
    ) {
      const acc = emAccum.get(mIdx);
      if (acc) {
        acc.sumX += triCenX[i];
        acc.sumY += triCenY[i];
        acc.sumZ += triCenZ[i];
        acc.count++;
      } else {
        emAccum.set(mIdx, {
          sumX: triCenX[i],
          sumY: triCenY[i],
          sumZ: triCenZ[i],
          count: 1,
          col: [...mInfo.emissive] as [number, number, number],
        });
      }
    }
  }

  // Build Iterative Binned-SAH BVH (8 bins, leaf <= 4 triangles)
  const triOrder = new Int32Array(triCount);
  for (let i = 0; i < triCount; i++) triOrder[i] = i;

  const maxNodes = Math.max(2, triCount * 2);
  const bMinX = new Float32Array(maxNodes);
  const bMinY = new Float32Array(maxNodes);
  const bMinZ = new Float32Array(maxNodes);
  const bMaxX = new Float32Array(maxNodes);
  const bMaxY = new Float32Array(maxNodes);
  const bMaxZ = new Float32Array(maxNodes);
  const bLeftOrFirst = new Int32Array(maxNodes);
  const bRightOrNegCount = new Int32Array(maxNodes); // < 0 => leaf (-count), >= 0 => right child index

  const computeNodeBounds = (nodeIdx: number, start: number, count: number) => {
    let mnX = Infinity, mnY = Infinity, mnZ = Infinity;
    let mxX = -Infinity, mxY = -Infinity, mxZ = -Infinity;
    for (let i = start; i < start + count; i++) {
      const ti = triOrder[i];
      if (triMinX[ti] < mnX) mnX = triMinX[ti];
      if (triMinY[ti] < mnY) mnY = triMinY[ti];
      if (triMinZ[ti] < mnZ) mnZ = triMinZ[ti];
      if (triMaxX[ti] > mxX) mxX = triMaxX[ti];
      if (triMaxY[ti] > mxY) mxY = triMaxY[ti];
      if (triMaxZ[ti] > mxZ) mxZ = triMaxZ[ti];
    }
    const eps = 1e-4;
    bMinX[nodeIdx] = mnX - eps;
    bMinY[nodeIdx] = mnY - eps;
    bMinZ[nodeIdx] = mnZ - eps;
    bMaxX[nodeIdx] = mxX + eps;
    bMaxY[nodeIdx] = mxY + eps;
    bMaxZ[nodeIdx] = mxZ + eps;
  };

  const BINS = 8;
  const binCounts = new Int32Array(BINS);
  const binMinX = new Float32Array(BINS);
  const binMinY = new Float32Array(BINS);
  const binMinZ = new Float32Array(BINS);
  const binMaxX = new Float32Array(BINS);
  const binMaxY = new Float32Array(BINS);
  const binMaxZ = new Float32Array(BINS);
  const leftArea = new Float32Array(BINS - 1);
  const leftCount = new Int32Array(BINS - 1);

  const surfaceArea = (
    mnX: number, mnY: number, mnZ: number,
    mxX: number, mxY: number, mxZ: number
  ) => {
    const dx = Math.max(0, mxX - mnX);
    const dy = Math.max(0, mxY - mnY);
    const dz = Math.max(0, mxZ - mnZ);
    return dx * dy + dy * dz + dz * dx;
  };

  let nodesUsed = 1;
  computeNodeBounds(0, 0, triCount);

  // Iterative build stack: [nodeIdx, start, count, depth]
  const buildStack: number[] = [0, 0, triCount, 0];

  while (buildStack.length > 0) {
    const depth = buildStack.pop()!;
    const count = buildStack.pop()!;
    const start = buildStack.pop()!;
    const nodeIdx = buildStack.pop()!;

    if (count <= 4 || (depth >= 26 && count <= 60) || nodesUsed + 2 >= maxNodes) {
      bLeftOrFirst[nodeIdx] = start;
      bRightOrNegCount[nodeIdx] = -count;
      continue;
    }

    // Centroid bounds
    let cMinX = Infinity, cMinY = Infinity, cMinZ = Infinity;
    let cMaxX = -Infinity, cMaxY = -Infinity, cMaxZ = -Infinity;
    for (let i = start; i < start + count; i++) {
      const ti = triOrder[i];
      const x = triCenX[ti], y = triCenY[ti], z = triCenZ[ti];
      if (x < cMinX) cMinX = x;
      if (y < cMinY) cMinY = y;
      if (z < cMinZ) cMinZ = z;
      if (x > cMaxX) cMaxX = x;
      if (y > cMaxY) cMaxY = y;
      if (z > cMaxZ) cMaxZ = z;
    }

    const parentArea = surfaceArea(
      bMinX[nodeIdx], bMinY[nodeIdx], bMinZ[nodeIdx],
      bMaxX[nodeIdx], bMaxY[nodeIdx], bMaxZ[nodeIdx]
    );

    let bestAxis = -1;
    let bestSplitPos = 0;
    let bestCost = count * parentArea;

    for (let axis = 0; axis < 3; axis++) {
      const cMin = axis === 0 ? cMinX : axis === 1 ? cMinY : cMinZ;
      const cMax = axis === 0 ? cMaxX : axis === 1 ? cMaxY : cMaxZ;
      const extent = cMax - cMin;
      if (extent < 1e-6) continue;

      for (let b = 0; b < BINS; b++) {
        binCounts[b] = 0;
        binMinX[b] = Infinity; binMinY[b] = Infinity; binMinZ[b] = Infinity;
        binMaxX[b] = -Infinity; binMaxY[b] = -Infinity; binMaxZ[b] = -Infinity;
      }

      const scale = BINS / extent;
      for (let i = start; i < start + count; i++) {
        const ti = triOrder[i];
        const c = axis === 0 ? triCenX[ti] : axis === 1 ? triCenY[ti] : triCenZ[ti];
        let b = Math.floor((c - cMin) * scale);
        if (b >= BINS) b = BINS - 1;
        if (b < 0) b = 0;
        binCounts[b]++;
        if (triMinX[ti] < binMinX[b]) binMinX[b] = triMinX[ti];
        if (triMinY[ti] < binMinY[b]) binMinY[b] = triMinY[ti];
        if (triMinZ[ti] < binMinZ[b]) binMinZ[b] = triMinZ[ti];
        if (triMaxX[ti] > binMaxX[b]) binMaxX[b] = triMaxX[ti];
        if (triMaxY[ti] > binMaxY[b]) binMaxY[b] = triMaxY[ti];
        if (triMaxZ[ti] > binMaxZ[b]) binMaxZ[b] = triMaxZ[ti];
      }

      // Sweep left-to-right
      let lMnX = Infinity, lMnY = Infinity, lMnZ = Infinity;
      let lMxX = -Infinity, lMxY = -Infinity, lMxZ = -Infinity;
      let lSum = 0;
      for (let b = 0; b < BINS - 1; b++) {
        lSum += binCounts[b];
        if (binCounts[b] > 0) {
          if (binMinX[b] < lMnX) lMnX = binMinX[b];
          if (binMinY[b] < lMnY) lMnY = binMinY[b];
          if (binMinZ[b] < lMnZ) lMnZ = binMinZ[b];
          if (binMaxX[b] > lMxX) lMxX = binMaxX[b];
          if (binMaxY[b] > lMxY) lMxY = binMaxY[b];
          if (binMaxZ[b] > lMxZ) lMxZ = binMaxZ[b];
        }
        leftCount[b] = lSum;
        leftArea[b] = lSum > 0 ? surfaceArea(lMnX, lMnY, lMnZ, lMxX, lMxY, lMxZ) : 0;
      }

      // Sweep right-to-left & evaluate SAH
      let rMnX = Infinity, rMnY = Infinity, rMnZ = Infinity;
      let rMxX = -Infinity, rMxY = -Infinity, rMxZ = -Infinity;
      let rSum = 0;
      for (let b = BINS - 2; b >= 0; b--) {
        const rb = b + 1;
        rSum += binCounts[rb];
        if (binCounts[rb] > 0) {
          if (binMinX[rb] < rMnX) rMnX = binMinX[rb];
          if (binMinY[rb] < rMnY) rMnY = binMinY[rb];
          if (binMinZ[rb] < rMnZ) rMnZ = binMinZ[rb];
          if (binMaxX[rb] > rMxX) rMxX = binMaxX[rb];
          if (binMaxY[rb] > rMxY) rMxY = binMaxY[rb];
          if (binMaxZ[rb] > rMxZ) rMxZ = binMaxZ[rb];
        }
        const lC = leftCount[b];
        if (lC === 0 || rSum === 0) continue;
        const rArea = surfaceArea(rMnX, rMnY, rMnZ, rMxX, rMxY, rMxZ);
        const cost = 0.25 * parentArea + lC * leftArea[b] + rSum * rArea;
        if (cost < bestCost) {
          bestCost = cost;
          bestAxis = axis;
          bestSplitPos = cMin + ((b + 1) / BINS) * extent;
        }
      }
    }

    // Fallback median split when SAH didn't beat leaf cost but count is still large
    let splitIdx = start;
    if (bestAxis >= 0) {
      let i = start;
      let j = start + count - 1;
      while (i <= j) {
        const ti = triOrder[i];
        const c = bestAxis === 0 ? triCenX[ti] : bestAxis === 1 ? triCenY[ti] : triCenZ[ti];
        if (c < bestSplitPos) {
          i++;
        } else {
          const tmp = triOrder[i];
          triOrder[i] = triOrder[j];
          triOrder[j] = tmp;
          j--;
        }
      }
      splitIdx = i;
    }

    let leftCnt = splitIdx - start;
    if (leftCnt <= 0 || leftCnt >= count) {
      if (count <= 8) {
        bLeftOrFirst[nodeIdx] = start;
        bRightOrNegCount[nodeIdx] = -count;
        continue;
      }
      leftCnt = count >> 1;
    }
    const rightCnt = count - leftCnt;

    const leftIdx = nodesUsed++;
    const rightIdx = nodesUsed++;
    bLeftOrFirst[nodeIdx] = leftIdx;
    bRightOrNegCount[nodeIdx] = rightIdx;

    computeNodeBounds(leftIdx, start, leftCnt);
    computeNodeBounds(rightIdx, start + leftCnt, rightCnt);

    buildStack.push(rightIdx, start + leftCnt, rightCnt, depth + 1);
    buildStack.push(leftIdx, start, leftCnt, depth + 1);
  }

  // Pack GPU Textures (RGBA32F, width = GLTF_BVH_TEX_WIDTH)
  const W = GLTF_BVH_TEX_WIDTH;

  // 1) BVH Nodes in DFS-Preorder Stackless Threaded (Miss-Link) GPU layout: 2 texels per node
  //    t0: (minX, minY, minZ, missNext)  (-1 = end of traversal)
  //    t1: (maxX, maxY, maxZ, 0.0 for internal -> hit goes to p+1 | -(firstTri*64 + count + 1) for leaf)
  const dfsOrder: number[] = [];
  const dfsStack: number[] = [0];
  while (dfsStack.length > 0) {
    const ni = dfsStack.pop()!;
    dfsOrder.push(ni);
    if (bRightOrNegCount[ni] >= 0) {
      dfsStack.push(bRightOrNegCount[ni]);
      dfsStack.push(bLeftOrFirst[ni]);
    }
  }
  const subtreeSize = new Int32Array(nodesUsed);
  for (let k = dfsOrder.length - 1; k >= 0; k--) {
    const ni = dfsOrder[k];
    if (bRightOrNegCount[ni] < 0) {
      subtreeSize[ni] = 1;
    } else {
      subtreeSize[ni] = 1 + subtreeSize[bLeftOrFirst[ni]] + subtreeSize[bRightOrNegCount[ni]];
    }
  }

  const nodeTexels = dfsOrder.length * 2;
  const nodeH = Math.max(1, Math.ceil(nodeTexels / W));
  const nodeBuf = new Float32Array(W * nodeH * 4);
  for (let p = 0; p < dfsOrder.length; p++) {
    const ni = dfsOrder[p];
    const nextAfterSubtree = p + subtreeSize[ni];
    const missNext = nextAfterSubtree < dfsOrder.length ? nextAfterSubtree : -1;
    const o0 = p * 8;
    nodeBuf[o0 + 0] = bMinX[ni];
    nodeBuf[o0 + 1] = bMinY[ni];
    nodeBuf[o0 + 2] = bMinZ[ni];
    nodeBuf[o0 + 3] = missNext;
    nodeBuf[o0 + 4] = bMaxX[ni];
    nodeBuf[o0 + 5] = bMaxY[ni];
    nodeBuf[o0 + 6] = bMaxZ[ni];
    if (bRightOrNegCount[ni] < 0) {
      const firstTri = bLeftOrFirst[ni];
      const leafCnt = Math.min(63, -bRightOrNegCount[ni]);
      nodeBuf[o0 + 7] = -(firstTri * 64 + leafCnt + 1);
    } else {
      nodeBuf[o0 + 7] = 0;
    }
  }

  // 2) Triangle Positions (reordered by BVH leaf order): 3 texels per tri
  //    t0: (v0.xyz, matIdx), t1: (e1.xyz, doubleSided), t2: (e2.xyz, 0)
  const posTexels = triCount * 3;
  const posH = Math.max(1, Math.ceil(posTexels / W));
  const posBuf = new Float32Array(W * posH * 4);

  // 3) Triangle Attributes (fetched ONLY once per winning hit): 4 texels per tri
  //    t0: (n0.xyz, uv0.x), t1: (n1.xyz, uv0.y), t2: (n2.xyz, uv1.x), t3: (uv1.y, uv2.x, uv2.y, 0)
  const attrTexels = triCount * 4;
  const attrH = Math.max(1, Math.ceil(attrTexels / W));
  const attrBuf = new Float32Array(W * attrH * 4);

  for (let i = 0; i < triCount; i++) {
    const ti = triOrder[i];
    const s3 = ti * 3;
    const s6 = ti * 6;

    const pOff = i * 12;
    posBuf[pOff + 0] = v0Arr[s3 + 0];
    posBuf[pOff + 1] = v0Arr[s3 + 1];
    posBuf[pOff + 2] = v0Arr[s3 + 2];
    posBuf[pOff + 3] = matIdxArr[ti];

    posBuf[pOff + 4] = e1Arr[s3 + 0];
    posBuf[pOff + 5] = e1Arr[s3 + 1];
    posBuf[pOff + 6] = e1Arr[s3 + 2];
    posBuf[pOff + 7] = dsArr[ti];

    posBuf[pOff + 8] = e2Arr[s3 + 0];
    posBuf[pOff + 9] = e2Arr[s3 + 1];
    posBuf[pOff + 10] = e2Arr[s3 + 2];
    posBuf[pOff + 11] = 0;

    const aOff = i * 16;
    attrBuf[aOff + 0] = n0Arr[s3 + 0];
    attrBuf[aOff + 1] = n0Arr[s3 + 1];
    attrBuf[aOff + 2] = n0Arr[s3 + 2];
    attrBuf[aOff + 3] = uvArr[s6 + 0];

    attrBuf[aOff + 4] = n1Arr[s3 + 0];
    attrBuf[aOff + 5] = n1Arr[s3 + 1];
    attrBuf[aOff + 6] = n1Arr[s3 + 2];
    attrBuf[aOff + 7] = uvArr[s6 + 1];

    attrBuf[aOff + 8] = n2Arr[s3 + 0];
    attrBuf[aOff + 9] = n2Arr[s3 + 1];
    attrBuf[aOff + 10] = n2Arr[s3 + 2];
    attrBuf[aOff + 11] = uvArr[s6 + 2];

    attrBuf[aOff + 12] = uvArr[s6 + 3];
    attrBuf[aOff + 13] = uvArr[s6 + 4];
    attrBuf[aOff + 14] = uvArr[s6 + 5];
    attrBuf[aOff + 15] = 0;
  }

  // 4) Material Table: 6 texels wide x matCount rows
  //    col 0 (m0): baseColor.rgb, opacity (negative -1.0 encodes strictly OPAQUE material!)
  //    col 1 (m1): roughness, metalness, ior, transmission
  //    col 2 (m2): emissive.rgb, alphaCutoff
  //    col 3 (m3): albedo atlasRect (u0, v0, u1, v1)
  //    col 4 (m4): pbr atlasRect (u0, v0, u1, v1) — G=roughness, B=metalness, A=ao
  //    col 5 (m5): emissive RGB atlasRect (u0, v0, u1, v1) inside emissiveAtlasTex
  const matCount = Math.max(1, extractedMaterials.length);
  const matBuf = new Float32Array(6 * matCount * 4);
  for (let m = 0; m < extractedMaterials.length; m++) {
    const info = extractedMaterials[m];
    const o = m * 24;
    matBuf[o + 0] = info.baseColor[0];
    matBuf[o + 1] = info.baseColor[1];
    matBuf[o + 2] = info.baseColor[2];
    matBuf[o + 3] = info.isTransparent ? info.opacity : -1.0;

    matBuf[o + 4] = info.roughness;
    matBuf[o + 5] = info.metalness;
    matBuf[o + 6] = info.ior;
    matBuf[o + 7] = info.transmission;

    matBuf[o + 8] = info.emissive[0];
    matBuf[o + 9] = info.emissive[1];
    matBuf[o + 10] = info.emissive[2];
    matBuf[o + 11] = info.alphaCutoff;

    matBuf[o + 12] = info.atlasRect[0];
    matBuf[o + 13] = info.atlasRect[1];
    matBuf[o + 14] = info.atlasRect[2];
    matBuf[o + 15] = info.atlasRect[3];

    matBuf[o + 16] = info.pbrAtlasRect[0];
    matBuf[o + 17] = info.pbrAtlasRect[1];
    matBuf[o + 18] = info.pbrAtlasRect[2];
    matBuf[o + 19] = info.pbrAtlasRect[3];

    matBuf[o + 20] = info.emissiveAtlasRect[0];
    matBuf[o + 21] = info.emissiveAtlasRect[1];
    matBuf[o + 22] = info.emissiveAtlasRect[2];
    matBuf[o + 23] = info.emissiveAtlasRect[3];
  }

  const bvhNodesTex = createFloatDataTex(nodeBuf, W, nodeH);
  const triPosTex = createFloatDataTex(posBuf, W, posH);
  const triAttrTex = createFloatDataTex(attrBuf, W, attrH);
  const matDataTex = createFloatDataTex(matBuf, 6, matCount);

  const emissiveLights: GltfEmissiveLight[] = Array.from(emAccum.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .map((acc) => ({
      localPos: [acc.sumX / acc.count, acc.sumY / acc.count, acc.sumZ / acc.count],
      color: acc.col,
    }));

  const cpuStack = new Int32Array(64);
  const raycastLocal = (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ): { t: number; nx: number; ny: number; nz: number } | null => {
    const invX = Math.abs(dx) < 1e-8 ? (dx >= 0 ? 1e8 : -1e8) : 1 / dx;
    const invY = Math.abs(dy) < 1e-8 ? (dy >= 0 ? 1e8 : -1e8) : 1 / dy;
    const invZ = Math.abs(dz) < 1e-8 ? (dz >= 0 ? 1e8 : -1e8) : 1 / dz;

    let bestT = maxDist;
    let hitNx = 0;
    let hitNy = 1;
    let hitNz = 0;
    let found = false;

    const hitAabb = (ni: number): number => {
      const t0x = (bMinX[ni] - ox) * invX;
      const t1x = (bMaxX[ni] - ox) * invX;
      const t0y = (bMinY[ni] - oy) * invY;
      const t1y = (bMaxY[ni] - oy) * invY;
      const t0z = (bMinZ[ni] - oz) * invZ;
      const t1z = (bMaxZ[ni] - oz) * invZ;
      const sX = t0x < t1x ? t0x : t1x;
      const bX = t0x > t1x ? t0x : t1x;
      const sY = t0y < t1y ? t0y : t1y;
      const bY = t0y > t1y ? t0y : t1y;
      const sZ = t0z < t1z ? t0z : t1z;
      const bZ = t0z > t1z ? t0z : t1z;
      const enter = sX > sY ? (sX > sZ ? sX : sZ) : (sY > sZ ? sY : sZ);
      const exit = bX < bY ? (bX < bZ ? bX : bZ) : (bY < bZ ? bY : bZ);
      if (exit < 0 || enter > exit || enter >= bestT) return -1;
      return enter > 0 ? enter : 0;
    };

    if (hitAabb(0) < 0) return null;

    let sp = 0;
    cpuStack[sp++] = 0;

    while (sp > 0) {
      const ni = cpuStack[--sp];
      const rightOrNeg = bRightOrNegCount[ni];
      if (rightOrNeg < 0) {
        const first = bLeftOrFirst[ni];
        const count = -rightOrNeg;
        for (let k = 0; k < count; k++) {
          const pOff = (first + k) * 12;
          const v0x = posBuf[pOff + 0], v0y = posBuf[pOff + 1], v0z = posBuf[pOff + 2];
          const e1x = posBuf[pOff + 4], e1y = posBuf[pOff + 5], e1z = posBuf[pOff + 6];
          const e2x = posBuf[pOff + 8], e2y = posBuf[pOff + 9], e2z = posBuf[pOff + 10];

          // Möller-Trumbore (double-sided for rock-solid collision even on thin tabletops)
          const px = dy * e2z - dz * e2y;
          const py = dz * e2x - dx * e2z;
          const pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < 1e-8) continue;
          const invDet = 1 / det;
          const tx = ox - v0x, ty = oy - v0y, tz = oz - v0z;
          const u = (tx * px + ty * py + tz * pz) * invDet;
          if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y;
          const qy = tz * e1x - tx * e1z;
          const qz = tx * e1y - ty * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * invDet;
          if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
          if (t > 1e-4 && t < bestT) {
            bestT = t;
            const fnx = e1y * e2z - e1z * e2y;
            const fny = e1z * e2x - e1x * e2z;
            const fnz = e1x * e2y - e1y * e2x;
            const fl = Math.hypot(fnx, fny, fnz) || 1;
            hitNx = fnx / fl;
            hitNy = fny / fl;
            hitNz = fnz / fl;
            found = true;
          }
        }
      } else {
        const leftIdx = bLeftOrFirst[ni];
        const rightIdx = rightOrNeg;
        const tL = hitAabb(leftIdx);
        const tR = hitAabb(rightIdx);
        if (tL >= 0 && tR >= 0) {
          if (tL <= tR) {
            if (sp < 62) { cpuStack[sp++] = rightIdx; cpuStack[sp++] = leftIdx; }
          } else {
            if (sp < 62) { cpuStack[sp++] = leftIdx; cpuStack[sp++] = rightIdx; }
          }
        } else if (tL >= 0) {
          if (sp < 63) cpuStack[sp++] = leftIdx;
        } else if (tR >= 0) {
          if (sp < 63) cpuStack[sp++] = rightIdx;
        }
      }
    }

    return found ? { t: bestT, nx: hitNx, ny: hitNy, nz: hitNz } : null;
  };

  const dispose = () => {
    bvhNodesTex.dispose();
    triPosTex.dispose();
    triAttrTex.dispose();
    matDataTex.dispose();
    albedoAtlasTex.dispose();
    emissiveAtlasTex.dispose();
    pbrAtlasTex.dispose();
  };

  return {
    triangleCount: triCount,
    nodeCount: nodesUsed,
    materialCount: matCount,
    sourceTriangleCount,
    wasSimplified,
    localMin: [bMinX[0], bMinY[0], bMinZ[0]],
    localMax: [bMaxX[0], bMaxY[0], bMaxZ[0]],
    bvhNodesTex,
    triPosTex,
    triAttrTex,
    matDataTex,
    albedoAtlasTex,
    emissiveAtlasTex,
    pbrAtlasTex,
    emissiveLights,
    raycastLocal,
    dispose,
  };
}
