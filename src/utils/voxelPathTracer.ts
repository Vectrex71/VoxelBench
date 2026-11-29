/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { PaletteColor, RenderSettings, SceneNode } from '../types/voxel';
import { computeOccupiedVoxelBounds } from './units';
import { computePedestalDimensions, hdriPresetToIndex, pedestalStyleToIndex } from './studioPresets';
import { evaluateAtmosphereState } from './atmosphere';
import { GltfBvhGpuData } from './gltfBvhBuilder';

export const MAX_PT_NODES = 128;
export const MAX_PT_EMISSIVE = 16;
const NODE_DATA_TEX_WIDTH = 16;

interface PackedNodeMeta {
  nodeId: string;
  tightMin: [number, number, number];
  tightSize: [number, number, number];
  atlasOffset: [number, number, number];
  pivot: [number, number, number];
}

export interface PathTracerStatus {
  samples: number;
  targetSamples: number;
  converged: boolean;
}

const FULLSCREEN_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const PATHTRACER_FRAG = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler3D;

#define MAX_NODES ${MAX_PT_NODES}
#define MAX_EMISSIVE ${MAX_PT_EMISSIVE}
#define PI 3.14159265359

in vec2 vUv;
layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 fragGuide;

uniform sampler2D uPrevAccum;
uniform sampler3D uVoxelAtlas;
uniform sampler2D uPaletteA; // rgb = sRGB albedo, a = roughness
uniform sampler2D uPaletteB; // r = metalness, g = emissive/4, b = opacity, a = matType (0=std, 1=glass, 2=water, 3=emissive)
uniform sampler2D uBackdropTex;
uniform float uHasBackdropTex;

uniform vec2 uResolution;
uniform int uFrame;
uniform int uSampleCount;
uniform int uMaxBounces;
uniform float uIsOrtho;
uniform mat4 uCamWorld;
uniform mat4 uInvProj;
uniform float uDofEnabled;
uniform float uDofFocus;
uniform float uDofAperture;

uniform int uNodeCount;
// Packed 16 x MAX_NODES RGBA32F texture per node i:
// col 0..3: invMat cols, col 4..6: normalMat cols, col 7: tightSize, col 8: atlasOffset, col 9: worldAabbMin, col 10: worldAabbMax
uniform sampler2D uNodeDataTex;
uniform vec3 uWorldMin;
uniform vec3 uWorldMax;

uniform int uEmissiveCount;
uniform vec3 uEmissivePos[MAX_EMISSIVE];
uniform vec3 uEmissiveCol[MAX_EMISSIVE];
uniform float uEmissiveMultiplier;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform float uSunSoftness; // radians
uniform float uEnvIntensity;
uniform float uAmbientIntensity;
uniform float uEdgeDarkness;
uniform float uVoxelGrid;

uniform int uFloorMode; // 0=matte, 1=reflective, 2=shadow, 3=off
uniform vec3 uFloorColor;
uniform float uFloorRoughness;
uniform int uPedestalStyle; // 0=none, 1=cylinder, 2=bevel, 3=museum, 4=ring
uniform float uPedestalRadius;
uniform float uPedestalHeight;
uniform vec2 uPedestalCenter;
uniform float uFloorOuterRadius;
uniform vec3 uPedestalColor;
uniform int uHdriPreset; // 0=studio, 1=softbox, 2=rim, 3=golden, 4=cyberpunk, 5=arctic

uniform int uBackdropMode; // 0=solid, 1=gradient, 2=image, 3=sky
uniform int uBackdropGradStyle; // 0=vertical, 1=radial
uniform vec3 uBackdropColor1;
uniform vec3 uBackdropColor2;
uniform float uTransparentBg;
uniform float uFogEnabled;
uniform float uFogDensity;
uniform float uPtExposure;

// AV-2: Procedural Cloud Sky & Day/Night Cycle
uniform vec3 uSkySunDir;
uniform vec3 uMoonDir;
uniform float uMoonIntensity;
uniform float uCloudCoverage;
uniform float uCloudDensity;
uniform float uAnimTime;

// AV-2: Raymarched Volumetric Fog & Crepuscular God-Rays
uniform float uVolFogEnabled;
uniform float uVolFogDensity;
uniform float uVolFogAnisotropy;
uniform float uVolFogHeight;
uniform float uVolFogGodRays;
uniform vec3 uVolFogTint;

// AV-2: Procedural Water Waves
uniform float uWaterWaves;
uniform float uWaterWaveStrength;

// AV-3 & AV-4: Tiled High-Res Rendering & 360° Equirectangular Panorama Camera
uniform vec4 uTileRect; // (uMin, vMin, uMax, vMax) in global [0..1] UV space
uniform vec2 uFullResolution;
uniform int uCameraMode; // 0 = Perspective/Ortho, 1 = 360° Equirectangular Panorama
uniform float uPanoYaw; // horizontal forward yaw (radians, level Y-up horizon)

// Native glTF GPU Triangle-BVH (Chromebook-safe flat SAH BVH + Packed Albedo Atlas)
uniform float uHasGltf;
uniform mat4 uGltfInvMat;
uniform mat3 uGltfNormalMat;
uniform vec3 uGltfAabbMin;
uniform vec3 uGltfAabbMax;
uniform sampler2D uGltfBvhTex;
uniform sampler2D uGltfTriPosTex;
uniform sampler2D uGltfTriAttrTex;
uniform sampler2D uGltfMatTex;
uniform sampler2D uGltfAlbedoAtlas;
uniform sampler2D uGltfEmissiveAtlas;
uniform sampler2D uGltfPbrAtlas;

// Fast, artifact-free PCG hash RNG
uint pcgHash(inout uint state) {
  state = state * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

float rand(inout uint state) {
  return float(pcgHash(state)) * (1.0 / 4294967296.0);
}

vec3 srgbToLinear(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

vec3 safeNormalize(vec3 v, vec3 fallback) {
  float lenSq = dot(v, v);
  return lenSq > 1e-10 ? v * inversesqrt(lenSq) : fallback;
}

void buildBasis(vec3 n, out vec3 t, out vec3 b) {
  vec3 up = abs(n.y) < 0.999 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  t = safeNormalize(cross(up, n), vec3(1.0, 0.0, 0.0));
  b = cross(n, t);
}

vec3 sampleCosineHemisphere(vec3 n, inout uint rng) {
  float r1 = rand(rng);
  float r2 = rand(rng);
  float phi = 2.0 * PI * r1;
  float r = sqrt(r2);
  float x = r * cos(phi);
  float y = r * sin(phi);
  float z = sqrt(max(0.0, 1.0 - r2));
  vec3 t, b;
  buildBasis(n, t, b);
  return normalize(t * x + b * y + n * z);
}

vec3 sampleCone(vec3 dir, float halfAngle, inout uint rng) {
  if (halfAngle <= 0.0005) return dir;
  float cosMax = cos(halfAngle);
  float cosTheta = mix(cosMax, 1.0, rand(rng));
  float sinTheta = sqrt(max(0.0, 1.0 - cosTheta * cosTheta));
  float phi = 2.0 * PI * rand(rng);
  vec3 t, b;
  buildBasis(dir, t, b);
  return safeNormalize(t * (cos(phi) * sinTheta) + b * (sin(phi) * sinTheta) + dir * cosTheta, dir);
}

vec2 sampleDisk(inout uint rng) {
  float r = sqrt(rand(rng));
  float theta = 2.0 * PI * rand(rng);
  return vec2(cos(theta), sin(theta)) * r;
}

int fetchVoxel(ivec3 atlasCoord) {
  float v = texelFetch(uVoxelAtlas, atlasCoord, 0).r;
  return int(floor(v * 255.0 + 0.5));
}

void fetchMaterial(
  int idx,
  out vec3 albedo,
  out float roughness,
  out float metalness,
  out float emissive,
  out float opacity,
  out int matType
) {
  vec4 a = texelFetch(uPaletteA, ivec2(clamp(idx, 0, 255), 0), 0);
  vec4 b = texelFetch(uPaletteB, ivec2(clamp(idx, 0, 255), 0), 0);
  albedo = srgbToLinear(a.rgb);
  roughness = clamp(a.a, 0.04, 1.0);
  metalness = clamp(b.r, 0.0, 1.0);
  emissive = b.g * 4.0;
  opacity = clamp(b.b, 0.05, 1.0);
  matType = int(floor(b.a * 255.0 + 0.5));
}

vec3 safeInvDir(vec3 d) {
  return vec3(
    abs(d.x) < 1e-6 ? (d.x >= 0.0 ? 1e6 : -1e6) : 1.0 / d.x,
    abs(d.y) < 1e-6 ? (d.y >= 0.0 ? 1e6 : -1e6) : 1.0 / d.y,
    abs(d.z) < 1e-6 ? (d.z >= 0.0 ? 1e6 : -1e6) : 1.0 / d.z
  );
}

struct HitInfo {
  bool hit;
  bool isFloor;
  bool isPedestal;
  bool isPedestalGlow;
  bool isGltf;
  float t;
  vec3 pos;
  vec3 normal;
  int colorIdx;
  vec3 localFrac;
  int gltfTriIdx;
  int gltfMatIdx;
  float gltfBaryU;
  float gltfBaryV;
};

#define FETCH_BVH(tex, idx) texelFetch(tex, ivec2((idx) & 2047, (idx) >> 11), 0)

float intersectAabbFast(vec3 ro, vec3 invD, vec3 bMin, vec3 bMax, float maxT) {
  vec3 t0 = (bMin - ro) * invD;
  vec3 t1 = (bMax - ro) * invD;
  vec3 tSmall = min(t0, t1);
  vec3 tBig = max(t0, t1);
  float tNear = max(max(tSmall.x, tSmall.y), tSmall.z);
  float tFar = min(min(tBig.x, tBig.y), tBig.z);
  return (tFar >= max(0.0, tNear) && tNear < maxT) ? max(0.0, tNear) : 1e30;
}

vec2 evalGltfTriUv(int triIdx, float u, float v) {
  vec4 a0 = FETCH_BVH(uGltfTriAttrTex, triIdx * 4);
  vec4 a1 = FETCH_BVH(uGltfTriAttrTex, triIdx * 4 + 1);
  vec4 a2 = FETCH_BVH(uGltfTriAttrTex, triIdx * 4 + 2);
  vec4 a3 = FETCH_BVH(uGltfTriAttrTex, triIdx * 4 + 3);
  float w = 1.0 - u - v;
  return vec2(a0.w, a1.w) * w + vec2(a2.w, a3.x) * u + vec2(a3.y, a3.z) * v;
}

vec2 wrapGltfUv(vec2 uv) {
  float ux = (uv.x > 1.0001 || uv.x < -0.0001) ? fract(uv.x) : clamp(uv.x, 0.0, 1.0);
  float uy = (uv.y > 1.0001 || uv.y < -0.0001) ? fract(uv.y) : clamp(uv.y, 0.0, 1.0);
  return vec2(ux, uy);
}

vec4 sampleGltfAlbedo(int matIdx, vec2 uv, vec4 m0, vec4 m3) {
  float baseAlpha = m0.w < 0.0 ? 1.0 : m0.w;
  vec4 col = vec4(m0.rgb, baseAlpha);
  if (m3.z > m3.x && m3.w > m3.y) {
    vec2 wrapped = wrapGltfUv(uv);
    vec2 atlasUv = mix(m3.xy, m3.zw, wrapped);
    vec4 texC = textureLod(uGltfAlbedoAtlas, atlasUv, 0.0);
    col.rgb *= srgbToLinear(texC.rgb);
    col.a *= texC.a;
  }
  return col;
}

// Stackless Threaded (Miss-Link) GPU Triangle-BVH Traversal:
// ZERO local arrays -> instant ANGLE/D3D11/Metal/Chromebook shader compile & zero register spills!
void traceGltfBvh(vec3 ro, vec3 rd, bool skipDielectric, inout HitInfo res) {
  if (uHasGltf < 0.5) return;

  vec3 lro = (uGltfInvMat * vec4(ro, 1.0)).xyz;
  vec3 lrdRaw = (uGltfInvMat * vec4(rd, 0.0)).xyz;
  float rdLen = length(lrdRaw);
  if (rdLen < 1e-6) return;
  vec3 lrd = lrdRaw / rdLen;
  vec3 invD = safeInvDir(lrd);
  float bestLocalT = res.t * rdLen;

  if (intersectAabbFast(lro, invD, uGltfAabbMin, uGltfAabbMax, bestLocalT) >= 1e29) {
    return;
  }

  int nodeIdx = 0;
  int hitTri = -1;
  int hitMat = 0;
  float hitU = 0.0;
  float hitV = 0.0;

  for (int iter = 0; iter < 1024; iter++) {
    if (nodeIdx < 0) break;
    vec4 n0 = FETCH_BVH(uGltfBvhTex, nodeIdx * 2);
    vec4 n1 = FETCH_BVH(uGltfBvhTex, nodeIdx * 2 + 1);
    int missNext = int(floor(n0.w + 0.5));

    if (intersectAabbFast(lro, invD, n0.xyz, n1.xyz, bestLocalT) >= 1e29) {
      nodeIdx = missNext;
      continue;
    }

    if (n1.w < 0.0) {
      int packed = int(floor(-n1.w + 0.5)) - 1;
      int firstTri = packed >> 6;
      int triCount = packed & 63;
      for (int i = 0; i < 64; i++) {
        if (i >= triCount) break;
        int tIdx = firstTri + i;
        vec4 p0 = FETCH_BVH(uGltfTriPosTex, tIdx * 3);
        vec4 p1 = FETCH_BVH(uGltfTriPosTex, tIdx * 3 + 1);
        vec4 p2 = FETCH_BVH(uGltfTriPosTex, tIdx * 3 + 2);

        vec3 h = cross(lrd, p2.xyz);
        float a = dot(p1.xyz, h);
        if (abs(a) < 1e-7) continue;
        float f = 1.0 / a;
        vec3 s = lro - p0.xyz;
        float u = f * dot(s, h);
        if (u < 0.0 || u > 1.0) continue;
        vec3 q = cross(s, p1.xyz);
        float v = f * dot(lrd, q);
        if (v < 0.0 || u + v > 1.0) continue;
        float tHit = f * dot(p2.xyz, q);
        if (tHit <= 0.0004 || tHit >= bestLocalT) continue;

        int mIdx = max(0, int(p0.w + 0.5));
        if (skipDielectric) {
          vec4 m1 = texelFetch(uGltfMatTex, ivec2(1, mIdx), 0);
          vec4 m0 = texelFetch(uGltfMatTex, ivec2(0, mIdx), 0);
          if (m1.w > 0.25 || (m0.w >= 0.0 && m0.w < 0.85)) continue;
        }
        vec4 m2 = texelFetch(uGltfMatTex, ivec2(2, mIdx), 0);
        vec4 m0Test = texelFetch(uGltfMatTex, ivec2(0, mIdx), 0);
        vec4 m1Test = texelFetch(uGltfMatTex, ivec2(1, mIdx), 0);
        bool isBlendCard = m0Test.w >= 0.0 && m1Test.w < 0.1;
        if (m2.w > 0.01 || isBlendCard) {
          vec4 m3 = texelFetch(uGltfMatTex, ivec2(3, mIdx), 0);
          vec2 uv = evalGltfTriUv(tIdx, u, v);
          vec4 alb = sampleGltfAlbedo(mIdx, uv, m0Test, m3);
          float cutoff = m2.w > 0.01 ? m2.w : 0.06;
          if (alb.a < cutoff) continue;
        }

        bestLocalT = tHit;
        hitTri = tIdx;
        hitMat = mIdx;
        hitU = u;
        hitV = v;
      }
      nodeIdx = missNext;
    } else {
      nodeIdx = nodeIdx + 1;
    }
  }

  if (hitTri >= 0) {
    vec4 a0 = FETCH_BVH(uGltfTriAttrTex, hitTri * 4);
    vec4 a1 = FETCH_BVH(uGltfTriAttrTex, hitTri * 4 + 1);
    vec4 a2 = FETCH_BVH(uGltfTriAttrTex, hitTri * 4 + 2);
    float w = 1.0 - hitU - hitV;
    vec3 localN = safeNormalize(a0.xyz * w + a1.xyz * hitU + a2.xyz * hitV, vec3(0.0, 1.0, 0.0));
    float tWorld = bestLocalT / rdLen;

    res.hit = true;
    res.isFloor = false;
    res.isPedestal = false;
    res.isPedestalGlow = false;
    res.isGltf = true;
    res.t = tWorld;
    res.pos = ro + rd * tWorld;
    res.normal = safeNormalize(uGltfNormalMat * localN, vec3(0.0, 1.0, 0.0));
    res.gltfTriIdx = hitTri;
    res.gltfMatIdx = hitMat;
    res.gltfBaryU = hitU;
    res.gltfBaryV = hitV;
  }
}

vec3 traceGltfShadow(vec3 ro, vec3 rd, float maxDist, bool ignoreEmissive, vec3 trans) {
  if (uHasGltf < 0.5) return trans;

  vec3 lro = (uGltfInvMat * vec4(ro, 1.0)).xyz;
  vec3 lrdRaw = (uGltfInvMat * vec4(rd, 0.0)).xyz;
  float rdLen = length(lrdRaw);
  if (rdLen < 1e-6) return trans;
  vec3 lrd = lrdRaw / rdLen;
  vec3 invD = safeInvDir(lrd);
  float maxLocalT = maxDist * rdLen;

  if (intersectAabbFast(lro, invD, uGltfAabbMin, uGltfAabbMax, maxLocalT) >= 1e29) {
    return trans;
  }

  int nodeIdx = 0;

  for (int iter = 0; iter < 768; iter++) {
    if (nodeIdx < 0) break;
    vec4 n0 = FETCH_BVH(uGltfBvhTex, nodeIdx * 2);
    vec4 n1 = FETCH_BVH(uGltfBvhTex, nodeIdx * 2 + 1);
    int missNext = int(floor(n0.w + 0.5));

    if (intersectAabbFast(lro, invD, n0.xyz, n1.xyz, maxLocalT) >= 1e29) {
      nodeIdx = missNext;
      continue;
    }

    if (n1.w < 0.0) {
      int packed = int(floor(-n1.w + 0.5)) - 1;
      int firstTri = packed >> 6;
      int triCount = packed & 63;
      for (int i = 0; i < 64; i++) {
        if (i >= triCount) break;
        int tIdx = firstTri + i;
        vec4 p0 = FETCH_BVH(uGltfTriPosTex, tIdx * 3);
        vec4 p1 = FETCH_BVH(uGltfTriPosTex, tIdx * 3 + 1);
        vec4 p2 = FETCH_BVH(uGltfTriPosTex, tIdx * 3 + 2);

        vec3 h = cross(lrd, p2.xyz);
        float a = dot(p1.xyz, h);
        if (abs(a) < 1e-7) continue;
        float f = 1.0 / a;
        vec3 s = lro - p0.xyz;
        float u = f * dot(s, h);
        if (u < 0.0 || u > 1.0) continue;
        vec3 q = cross(s, p1.xyz);
        float v = f * dot(lrd, q);
        if (v < 0.0 || u + v > 1.0) continue;
        float tHit = f * dot(p2.xyz, q);
        if (tHit <= 0.0005 || tHit >= maxLocalT) continue;

        int mIdx = max(0, int(p0.w + 0.5));
        vec4 m0 = texelFetch(uGltfMatTex, ivec2(0, mIdx), 0);
        vec4 m1 = texelFetch(uGltfMatTex, ivec2(1, mIdx), 0);
        vec4 m2 = texelFetch(uGltfMatTex, ivec2(2, mIdx), 0);

        bool isBlendCardS = m0.w >= 0.0 && m1.w < 0.1;
        if (m2.w > 0.01 || isBlendCardS) {
          vec4 m3 = texelFetch(uGltfMatTex, ivec2(3, mIdx), 0);
          vec2 uv = evalGltfTriUv(tIdx, u, v);
          vec4 alb = sampleGltfAlbedo(mIdx, uv, m0, m3);
          float cutoff = m2.w > 0.01 ? m2.w : 0.06;
          if (alb.a < cutoff) continue;
        }

        if (ignoreEmissive && (m2.r + m2.g + m2.b) > 0.25) {
          continue;
        }

        if (m1.w > 0.25 || (m0.w >= 0.0 && m0.w < 0.85)) {
          float glassAtten = mix(0.92, 0.72, clamp(m0.w, 0.1, 1.0));
          trans *= mix(vec3(1.0), m0.rgb, 0.28) * glassAtten;
          if (max(trans.r, max(trans.g, trans.b)) < 0.04) return vec3(0.0);
        } else {
          return vec3(0.0);
        }
      }
      nodeIdx = missNext;
    } else {
      nodeIdx = nodeIdx + 1;
    }
  }

  return trans;
}

// Analytic finite vertical cylinder intersection (centered at XZ = 0, Y in [yMin, yMax])
bool intersectCylinderY(vec3 ro, vec3 rd, float r, float yMin, float yMax, inout float bestT, out vec3 outN) {
  bool hitAny = false;
  outN = vec3(0.0, 1.0, 0.0);

  // Side wall
  float a = rd.x * rd.x + rd.z * rd.z;
  if (a > 1e-8) {
    float b = 2.0 * (ro.x * rd.x + ro.z * rd.z);
    float c = ro.x * ro.x + ro.z * ro.z - r * r;
    float disc = b * b - 4.0 * a * c;
    if (disc >= 0.0) {
      float sq = sqrt(disc);
      float t0 = (-b - sq) / (2.0 * a);
      float t1 = (-b + sq) / (2.0 * a);
      float tc = t0 > 0.001 ? t0 : (t1 > 0.001 ? t1 : -1.0);
      if (tc > 0.001 && tc < bestT) {
        float y = ro.y + rd.y * tc;
        if (y >= yMin && y <= yMax) {
          bestT = tc;
          vec3 p = ro + rd * tc;
          outN = safeNormalize(vec3(p.x, 0.0, p.z), vec3(1.0, 0.0, 0.0));
          hitAny = true;
        }
      }
    }
  }

  // Top & bottom caps
  if (abs(rd.y) > 1e-6) {
    float tTop = (yMax - ro.y) / rd.y;
    if (tTop > 0.001 && tTop < bestT) {
      vec2 p = ro.xz + rd.xz * tTop;
      if (dot(p, p) <= r * r) {
        bestT = tTop;
        outN = vec3(0.0, 1.0, 0.0);
        hitAny = true;
      }
    }
    float tBot = (yMin - ro.y) / rd.y;
    if (tBot > 0.001 && tBot < bestT) {
      vec2 p = ro.xz + rd.xz * tBot;
      if (dot(p, p) <= r * r) {
        bestT = tBot;
        outN = vec3(0.0, -1.0, 0.0);
        hitAny = true;
      }
    }
  }
  return hitAny;
}

// Analytic axis-aligned box intersection centered at XZ = 0
bool intersectBoxY(vec3 ro, vec3 rd, float halfW, float yMin, float yMax, inout float bestT, out vec3 outN) {
  vec3 bMin = vec3(-halfW, yMin, -halfW);
  vec3 bMax = vec3(halfW, yMax, halfW);
  vec3 invD = safeInvDir(rd);
  vec3 t0s = (bMin - ro) * invD;
  vec3 t1s = (bMax - ro) * invD;
  vec3 tSmall = min(t0s, t1s);
  vec3 tBig = max(t0s, t1s);
  float tEnter = max(max(tSmall.x, tSmall.y), tSmall.z);
  float tExit = min(min(tBig.x, tBig.y), tBig.z);
  if (tExit <= max(0.001, tEnter)) return false;
  float tc = tEnter > 0.001 ? tEnter : tExit;
  if (tc <= 0.001 || tc >= bestT) return false;
  bestT = tc;
  if (tEnter > 0.001) {
    if (tSmall.x >= tSmall.y && tSmall.x >= tSmall.z) outN = vec3(rd.x > 0.0 ? -1.0 : 1.0, 0.0, 0.0);
    else if (tSmall.y >= tSmall.z) outN = vec3(0.0, rd.y > 0.0 ? -1.0 : 1.0, 0.0);
    else outN = vec3(0.0, 0.0, rd.z > 0.0 ? -1.0 : 1.0);
  } else {
    outN = vec3(0.0, 1.0, 0.0);
  }
  return true;
}

bool testPedestal(vec3 ro, vec3 rd, inout HitInfo res) {
  if (uPedestalStyle <= 0 || uPedestalHeight <= 0.01) return false;
  float h = uPedestalHeight;
  float r = uPedestalRadius;
  vec3 localRo = vec3(ro.x - uPedestalCenter.x, ro.y, ro.z - uPedestalCenter.y);
  bool anyHit = false;
  vec3 n;

  if (uPedestalStyle == 1 || uPedestalStyle == 4) {
    if (intersectCylinderY(localRo, rd, r, -h, 0.0, res.t, n)) {
      res.hit = true;
      res.isFloor = false;
      res.isPedestal = true;
      res.pos = ro + rd * res.t;
      res.normal = n;
      // Glowing halo ring trim on style 4
      res.isPedestalGlow = (uPedestalStyle == 4) && abs(n.y) < 0.5 && abs(res.pos.y + h * 0.14) < max(0.24, h * 0.11);
      anyHit = true;
    }
  } else if (uPedestalStyle == 2) {
    float halfW = r * 0.86;
    float midY = -h * 0.58;
    if (intersectBoxY(localRo, rd, halfW, midY, 0.0, res.t, n)) {
      res.hit = true; res.isFloor = false; res.isPedestal = true; res.isPedestalGlow = false;
      res.pos = ro + rd * res.t; res.normal = n; anyHit = true;
    }
    if (intersectBoxY(localRo, rd, halfW * 1.08, -h, midY, res.t, n)) {
      res.hit = true; res.isFloor = false; res.isPedestal = true; res.isPedestalGlow = false;
      res.pos = ro + rd * res.t; res.normal = n; anyHit = true;
    }
  } else if (uPedestalStyle == 3) {
    float halfW = r * 0.81;
    float capH = max(1.2, h * 0.12);
    float footH = max(1.4, h * 0.14);
    if (intersectBoxY(localRo, rd, halfW, -capH, 0.0, res.t, n)) {
      res.hit = true; res.isFloor = false; res.isPedestal = true; res.isPedestalGlow = false;
      res.pos = ro + rd * res.t; res.normal = n; anyHit = true;
    }
    if (intersectBoxY(localRo, rd, halfW * 0.86, -h + footH, -capH, res.t, n)) {
      res.hit = true; res.isFloor = false; res.isPedestal = true; res.isPedestalGlow = false;
      res.pos = ro + rd * res.t; res.normal = n; anyHit = true;
    }
    if (intersectBoxY(localRo, rd, halfW * 1.08, -h, -h + footH, res.t, n)) {
      res.hit = true; res.isFloor = false; res.isPedestal = true; res.isPedestalGlow = false;
      res.pos = ro + rd * res.t; res.normal = n; anyHit = true;
    }
  }
  return anyHit;
}

// Exact World-AABB -> Per-Node World-AABB -> OBB + 3D Amanatides-Woo DDA across up to 128 city blocks
HitInfo intersectScene(vec3 ro, vec3 rd, bool includeFloor, bool skipDielectric) {
  HitInfo res;
  res.hit = false;
  res.isFloor = false;
  res.isPedestal = false;
  res.isPedestalGlow = false;
  res.isGltf = false;
  res.t = 1e20;
  res.colorIdx = 0;
  res.localFrac = vec3(0.5);
  res.gltfTriIdx = -1;
  res.gltfMatIdx = 0;
  res.gltfBaryU = 0.0;
  res.gltfBaryV = 0.0;

  float floorY = uPedestalStyle > 0 ? -uPedestalHeight : 0.0;

  // 1. Analytic Studio Floor intersection at y = floorY (expanded for 256-scale & city worlds)
  if (includeFloor && uFloorMode != 3 && abs(rd.y) > 1e-5) {
    float tf = (floorY - ro.y) / rd.y;
    if (tf > 0.001 && tf < res.t) {
      vec3 fp = ro + rd * tf;
      if (dot(fp.xz, fp.xz) < 1800.0 * 1800.0) {
        res.hit = true;
        res.isFloor = true;
        res.t = tf;
        res.pos = fp;
        res.normal = rd.y < 0.0 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, -1.0, 0.0);
      }
    }
  }

  // 1b. Analytic Studio Pedestal intersection (sits cleanly beneath Y=0 down to floorY)
  if (includeFloor && uPedestalStyle > 0) {
    testPedestal(ro, rd, res);
  }

  // 1c. Native glTF GPU Triangle-BVH intersection (runs in solo glTF & hybrid Voxel + glTF mode)
  if (uHasGltf > 0.5) {
    traceGltfBvh(ro, rd, skipDielectric, res);
  }

  if (uNodeCount <= 0) return res;

  // 2. Scene-wide world AABB fast reject (sky rays skip all 128 blocks in 1 test)
  vec3 worldInvD = safeInvDir(rd);
  {
    vec3 wt0 = (uWorldMin - ro) * worldInvD;
    vec3 wt1 = (uWorldMax - ro) * worldInvD;
    vec3 wSmall = min(wt0, wt1);
    vec3 wBig = max(wt0, wt1);
    float wEnter = max(max(wSmall.x, wSmall.y), wSmall.z);
    float wExit = min(min(wBig.x, wBig.y), wBig.z);
    if (wExit <= max(0.0005, wEnter) || max(0.0, wEnter) >= res.t) {
      return res;
    }
  }

  // 3. Per-node World-AABB fast reject + OBB + local integer DDA
  for (int i = 0; i < MAX_NODES; i++) {
    if (i >= uNodeCount) break;

    vec3 wMin = texelFetch(uNodeDataTex, ivec2(9, i), 0).xyz;
    vec3 wMax = texelFetch(uNodeDataTex, ivec2(10, i), 0).xyz;
    vec3 nt0 = (wMin - ro) * worldInvD;
    vec3 nt1 = (wMax - ro) * worldInvD;
    vec3 nSmall = min(nt0, nt1);
    vec3 nBig = max(nt0, nt1);
    float nEnter = max(max(nSmall.x, nSmall.y), nSmall.z);
    float nExit = min(min(nBig.x, nBig.y), nBig.z);
    if (nExit <= max(0.0005, nEnter) || max(0.0, nEnter) >= res.t) continue;

    mat4 invMat = mat4(
      texelFetch(uNodeDataTex, ivec2(0, i), 0),
      texelFetch(uNodeDataTex, ivec2(1, i), 0),
      texelFetch(uNodeDataTex, ivec2(2, i), 0),
      texelFetch(uNodeDataTex, ivec2(3, i), 0)
    );
    vec3 bMax = texelFetch(uNodeDataTex, ivec2(7, i), 0).xyz;

    vec3 lro = (invMat * vec4(ro, 1.0)).xyz;
    vec3 lrdRaw = (invMat * vec4(rd, 0.0)).xyz;
    float rdLen = length(lrdRaw);
    if (rdLen < 1e-6) continue;
    vec3 lrd = lrdRaw / rdLen;
    vec3 invD = safeInvDir(lrd);

    vec3 bMin = vec3(0.0);
    vec3 t0s = (bMin - lro) * invD;
    vec3 t1s = (bMax - lro) * invD;
    vec3 tSmall = min(t0s, t1s);
    vec3 tBig = max(t0s, t1s);

    float tEnter = max(max(tSmall.x, tSmall.y), tSmall.z);
    float tExit = min(min(tBig.x, tBig.y), tBig.z);

    if (tExit <= max(0.0005, tEnter)) continue;
    float tEnterWorld = max(0.0, tEnter) / rdLen;
    if (tEnterWorld >= res.t) continue;

    float tCur = max(0.0, tEnter) + 0.0004;
    vec3 startPos = lro + lrd * tCur;
    ivec3 cell = clamp(ivec3(floor(startPos)), ivec3(0), ivec3(bMax) - ivec3(1));
    ivec3 stepDir = ivec3(
      lrd.x >= 0.0 ? 1 : -1,
      lrd.y >= 0.0 ? 1 : -1,
      lrd.z >= 0.0 ? 1 : -1
    );
    vec3 nextBoundary = vec3(
      lrd.x >= 0.0 ? float(cell.x + 1) : float(cell.x),
      lrd.y >= 0.0 ? float(cell.y + 1) : float(cell.y),
      lrd.z >= 0.0 ? float(cell.z + 1) : float(cell.z)
    );
    vec3 tMax = (nextBoundary - lro) * invD;
    vec3 tDelta = abs(invD);

    // Entry face normal if ray started outside the node's AABB
    vec3 localNormal = vec3(0.0, 1.0, 0.0);
    if (tEnter > 0.0) {
      if (tSmall.x >= tSmall.y && tSmall.x >= tSmall.z) {
        localNormal = vec3(lrd.x > 0.0 ? -1.0 : 1.0, 0.0, 0.0);
      } else if (tSmall.y >= tSmall.z) {
        localNormal = vec3(0.0, lrd.y > 0.0 ? -1.0 : 1.0, 0.0);
      } else {
        localNormal = vec3(0.0, 0.0, lrd.z > 0.0 ? -1.0 : 1.0);
      }
    } else {
      localNormal = -sign(lrd);
      if (abs(localNormal.x) + abs(localNormal.y) + abs(localNormal.z) < 0.5) {
        localNormal = vec3(0.0, 1.0, 0.0);
      } else {
        localNormal = normalize(localNormal);
      }
    }

    ivec3 atlasBase = ivec3(texelFetch(uNodeDataTex, ivec2(8, i), 0).xyz);
    ivec3 maxCell = ivec3(bMax);

    for (int step = 0; step < 640; step++) {
      if (
        cell.x < 0 || cell.y < 0 || cell.z < 0 ||
        cell.x >= maxCell.x || cell.y >= maxCell.y || cell.z >= maxCell.z
      ) {
        break;
      }

      float tWorld = tCur / rdLen;
      if (tWorld >= res.t) break;

      int cIdx = fetchVoxel(atlasBase + cell);
      if (cIdx > 0) {
        bool acceptHit = true;
        if (skipDielectric) {
          vec4 bMat = texelFetch(uPaletteB, ivec2(clamp(cIdx, 0, 255), 0), 0);
          int mType = int(floor(bMat.a * 255.0 + 0.5));
          if (mType == 1 || mType == 2) {
            acceptHit = false;
          }
        }
        if (acceptHit) {
          mat3 normalMat = mat3(
            texelFetch(uNodeDataTex, ivec2(4, i), 0).xyz,
            texelFetch(uNodeDataTex, ivec2(5, i), 0).xyz,
            texelFetch(uNodeDataTex, ivec2(6, i), 0).xyz
          );
          res.hit = true;
          res.isFloor = false;
          res.isPedestal = false;
          res.isPedestalGlow = false;
          res.isGltf = false;
          res.t = tWorld;
          res.pos = ro + rd * tWorld;
          res.normal = safeNormalize(normalMat * localNormal, vec3(0.0, 1.0, 0.0));
          res.colorIdx = cIdx;
          res.localFrac = fract(lro + lrd * tCur);
          break;
        }
      }

      if (tMax.x < tMax.y) {
        if (tMax.x < tMax.z) {
          tCur = tMax.x;
          tMax.x += tDelta.x;
          cell.x += stepDir.x;
          localNormal = vec3(-float(stepDir.x), 0.0, 0.0);
        } else {
          tCur = tMax.z;
          tMax.z += tDelta.z;
          cell.z += stepDir.z;
          localNormal = vec3(0.0, 0.0, -float(stepDir.z));
        }
      } else {
        if (tMax.y < tMax.z) {
          tCur = tMax.y;
          tMax.y += tDelta.y;
          cell.y += stepDir.y;
          localNormal = vec3(0.0, -float(stepDir.y), 0.0);
        } else {
          tCur = tMax.z;
          tMax.z += tDelta.z;
          cell.z += stepDir.z;
          localNormal = vec3(0.0, 0.0, -float(stepDir.z));
        }
      }
      if (tCur > tExit + 0.001) break;
    }
  }

  return res;
}

// Fast transmittance shadow query (tints through glass/water, blocks on opaque)
vec3 traceShadowTransmittance(vec3 ro, vec3 rd, float maxDist, bool ignoreEmissive) {
  vec3 trans = vec3(1.0);
  if (uPedestalStyle > 0) {
    HitInfo pedHit;
    pedHit.hit = false;
    pedHit.isFloor = false;
    pedHit.isPedestal = false;
    pedHit.isPedestalGlow = false;
    pedHit.isGltf = false;
    pedHit.t = maxDist;
    if (testPedestal(ro, rd, pedHit)) return vec3(0.0);
  }
  if (uHasGltf > 0.5) {
    trans = traceGltfShadow(ro, rd, maxDist, ignoreEmissive, trans);
    if (max(trans.r, max(trans.g, trans.b)) < 0.04) return vec3(0.0);
  }
  if (uNodeCount <= 0) return trans;

  vec3 worldInvD = safeInvDir(rd);
  {
    vec3 wt0 = (uWorldMin - ro) * worldInvD;
    vec3 wt1 = (uWorldMax - ro) * worldInvD;
    vec3 wSmall = min(wt0, wt1);
    vec3 wBig = max(wt0, wt1);
    float wEnter = max(max(wSmall.x, wSmall.y), wSmall.z);
    float wExit = min(min(wBig.x, wBig.y), wBig.z);
    if (wExit <= max(0.0005, wEnter) || max(0.0, wEnter) >= maxDist) {
      return trans;
    }
  }

  for (int i = 0; i < MAX_NODES; i++) {
    if (i >= uNodeCount) break;

    vec3 wMin = texelFetch(uNodeDataTex, ivec2(9, i), 0).xyz;
    vec3 wMax = texelFetch(uNodeDataTex, ivec2(10, i), 0).xyz;
    vec3 nt0 = (wMin - ro) * worldInvD;
    vec3 nt1 = (wMax - ro) * worldInvD;
    vec3 nSmall = min(nt0, nt1);
    vec3 nBig = max(nt0, nt1);
    float nEnter = max(max(nSmall.x, nSmall.y), nSmall.z);
    float nExit = min(min(nBig.x, nBig.y), nBig.z);
    if (nExit <= max(0.0005, nEnter) || max(0.0, nEnter) >= maxDist) continue;

    mat4 invMat = mat4(
      texelFetch(uNodeDataTex, ivec2(0, i), 0),
      texelFetch(uNodeDataTex, ivec2(1, i), 0),
      texelFetch(uNodeDataTex, ivec2(2, i), 0),
      texelFetch(uNodeDataTex, ivec2(3, i), 0)
    );
    vec3 bMax = texelFetch(uNodeDataTex, ivec2(7, i), 0).xyz;

    vec3 lro = (invMat * vec4(ro, 1.0)).xyz;
    vec3 lrdRaw = (invMat * vec4(rd, 0.0)).xyz;
    float rdLen = length(lrdRaw);
    if (rdLen < 1e-6) continue;
    vec3 lrd = lrdRaw / rdLen;
    vec3 invD = safeInvDir(lrd);

    vec3 t0s = (vec3(0.0) - lro) * invD;
    vec3 t1s = (bMax - lro) * invD;
    vec3 tSmall = min(t0s, t1s);
    vec3 tBig = max(t0s, t1s);

    float tEnter = max(max(tSmall.x, tSmall.y), tSmall.z);
    float tExit = min(min(tBig.x, tBig.y), tBig.z);
    if (tExit <= max(0.0005, tEnter)) continue;
    if (max(0.0, tEnter) / rdLen >= maxDist) continue;

    float tCur = max(0.0, tEnter) + 0.0004;
    vec3 startPos = lro + lrd * tCur;
    ivec3 cell = clamp(ivec3(floor(startPos)), ivec3(0), ivec3(bMax) - ivec3(1));
    ivec3 stepDir = ivec3(
      lrd.x >= 0.0 ? 1 : -1,
      lrd.y >= 0.0 ? 1 : -1,
      lrd.z >= 0.0 ? 1 : -1
    );
    vec3 nextBoundary = vec3(
      lrd.x >= 0.0 ? float(cell.x + 1) : float(cell.x),
      lrd.y >= 0.0 ? float(cell.y + 1) : float(cell.y),
      lrd.z >= 0.0 ? float(cell.z + 1) : float(cell.z)
    );
    vec3 tMax = (nextBoundary - lro) * invD;
    vec3 tDelta = abs(invD);

    ivec3 atlasBase = ivec3(texelFetch(uNodeDataTex, ivec2(8, i), 0).xyz);
    ivec3 maxCell = ivec3(bMax);

    for (int step = 0; step < 512; step++) {
      if (
        cell.x < 0 || cell.y < 0 || cell.z < 0 ||
        cell.x >= maxCell.x || cell.y >= maxCell.y || cell.z >= maxCell.z
      ) break;
      if (tCur / rdLen >= maxDist) break;

      int cIdx = fetchVoxel(atlasBase + cell);
      if (cIdx > 0) {
        vec4 b = texelFetch(uPaletteB, ivec2(clamp(cIdx, 0, 255), 0), 0);
        int matType = int(floor(b.a * 255.0 + 0.5));
        if (matType == 1 || matType == 2) {
          vec4 a = texelFetch(uPaletteA, ivec2(clamp(cIdx, 0, 255), 0), 0);
          float opac = clamp(b.b, 0.15, 0.95);
          // Gentle per-voxel Beer-Lambert attenuation so deep 256-scale water & lantern glass stay luminous
          float stepAtten = (matType == 1) ? mix(0.97, 0.88, opac) : mix(0.96, 0.85, opac);
          trans *= mix(vec3(1.0), srgbToLinear(a.rgb), 0.15) * stepAtten;
          if (max(trans.r, max(trans.g, trans.b)) < 0.04) return vec3(0.0);
        } else if (ignoreEmissive && matType == 3) {
          // Do not let large emissive light volumes (e.g. lighthouse Fresnel core) self-occlude NEE rays
        } else {
          return vec3(0.0);
        }
      }

      if (tMax.x < tMax.y) {
        if (tMax.x < tMax.z) { tCur = tMax.x; tMax.x += tDelta.x; cell.x += stepDir.x; }
        else { tCur = tMax.z; tMax.z += tDelta.z; cell.z += stepDir.z; }
      } else {
        if (tMax.y < tMax.z) { tCur = tMax.y; tMax.y += tDelta.y; cell.y += stepDir.y; }
        else { tCur = tMax.z; tMax.z += tDelta.z; cell.z += stepDir.z; }
      }
      if (tCur > tExit + 0.001) break;
    }
  }

  return trans;
}

vec3 invAcesFilm(vec3 y) {
  vec3 yc = clamp(y, vec3(0.0), vec3(0.985));
  vec3 a = 2.51 - 2.43 * yc;
  vec3 b = 0.03 - 0.59 * yc;
  vec3 c = -0.14 * yc;
  vec3 disc = max(b * b - 4.0 * a * c, vec3(0.0));
  return max((-b + sqrt(disc)) / max(2.0 * a, vec3(1e-4)), vec3(0.0));
}

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float valueNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbmClouds(vec2 p) {
  float val = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    val += amp * valueNoise2D(p);
    p = rot * p * 2.04 + vec2(17.3, 9.1);
    amp *= 0.50;
  }
  return val;
}

float waterWaveHeight(vec2 p, float t) {
  float h = 0.0;
  h += sin(p.x * 1.15 + p.y * 0.45 + t * 1.4) * 0.36;
  h += sin(p.x * -0.78 + p.y * 1.42 + t * 1.9 + 1.7) * 0.28;
  h += sin(p.x * 2.45 + p.y * -2.10 + t * 2.6 + 3.1) * 0.16;
  h += (valueNoise2D(p * 1.65 + vec2(t * 0.45, -t * 0.32)) - 0.5) * 0.42;
  h += (valueNoise2D(p * 3.85 - vec2(t * 0.72, t * 0.54)) - 0.5) * 0.20;
  return h;
}

vec3 evalWaterWaveNormal(vec3 pos, vec3 N, vec3 rd, float strength, float t) {
  float eps = 0.09;
  float amp = clamp(strength, 0.0, 1.0) * 0.24;
  vec3 perturbed = N;
  if (abs(N.y) > 0.5) {
    float h0 = waterWaveHeight(pos.xz, t);
    float hx = waterWaveHeight(pos.xz + vec2(eps, 0.0), t);
    float hz = waterWaveHeight(pos.xz + vec2(0.0, eps), t);
    vec2 grad = vec2(hx - h0, hz - h0) / eps;
    perturbed = safeNormalize(vec3(-grad.x * amp, N.y, -grad.y * amp), N);
  } else {
    // Flowing vertical waterfall / water-wall ripples
    vec2 uv = abs(N.x) > 0.5 ? vec2(pos.z, pos.y + t * 2.2) : vec2(pos.x, pos.y + t * 2.2);
    float h0 = waterWaveHeight(uv * 1.25, t);
    float hu = waterWaveHeight(uv * 1.25 + vec2(eps, 0.0), t);
    float hv = waterWaveHeight(uv * 1.25 + vec2(0.0, eps), t);
    vec2 grad = vec2(hu - h0, hv - h0) / eps * (amp * 0.55);
    vec3 tAxis, bAxis;
    buildBasis(N, tAxis, bAxis);
    perturbed = safeNormalize(N - tAxis * grad.x - bAxis * grad.y, N);
  }
  // Never invert or graze past the view ray
  if (dot(perturbed, -rd) < 0.08) {
    perturbed = safeNormalize(mix(N, perturbed, 0.35), N);
  }
  return perturbed;
}

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  float denom = max(0.08, 1.0 + g2 - 2.0 * g * cosTheta);
  return (1.0 - g2) / (4.0 * PI * denom * sqrt(denom));
}

// Physical Procedural Atmospheric Sky with FBM Clouds, Sunset Scattering, Moon & Starfield
vec3 evalAtmosphericSky(vec3 dir, bool isPrimary) {
  vec3 d = safeNormalize(dir, vec3(0.0, 1.0, 0.0));
  float sunY = uSkySunDir.y;
  float dayF = smoothstep(-0.06, 0.22, sunY);
  float sunsetF = smoothstep(-0.08, 0.04, sunY) * (1.0 - smoothstep(0.09, 0.36, sunY));
  float duskF = smoothstep(-0.32, -0.13, sunY) * (1.0 - smoothstep(-0.09, 0.04, sunY));
  float nightF = 1.0 - smoothstep(-0.30, -0.04, sunY);

  // Sky zenith / horizon / ground physical gradient (distinct Day / Golden / Dusk / Night)
  vec3 dayZenith = vec3(0.09, 0.26, 0.68);
  vec3 dayHorizon = vec3(0.62, 0.79, 0.96);
  vec3 dayGround = vec3(0.14, 0.18, 0.24);

  vec3 setZenith = vec3(0.07, 0.11, 0.29);
  vec3 setHorizon = vec3(1.18, 0.42, 0.16);
  vec3 setGround = vec3(0.11, 0.08, 0.09);

  vec3 duskZenith = vec3(0.028, 0.036, 0.135);
  vec3 duskHorizon = vec3(0.58, 0.18, 0.34);
  vec3 duskGround = vec3(0.055, 0.032, 0.070);

  vec3 nightZenith = vec3(0.004, 0.008, 0.024);
  vec3 nightHorizon = vec3(0.018, 0.032, 0.072);
  vec3 nightGround = vec3(0.006, 0.008, 0.014);

  vec3 zenith = mix(mix(mix(dayZenith, setZenith, sunsetF), nightZenith, nightF), duskZenith, duskF);
  vec3 horizon = mix(mix(mix(dayHorizon, setHorizon, sunsetF), nightHorizon, nightF), duskHorizon, duskF);
  vec3 ground = mix(mix(mix(dayGround, setGround, sunsetF), nightGround, nightF), duskGround, duskF);

  float up = max(0.0, d.y);
  vec3 skyCol = d.y >= 0.0
    ? mix(horizon, zenith, pow(up, 0.56))
    : mix(horizon * 0.52, ground, pow(clamp(-d.y, 0.0, 1.0), 0.55));

  // Mie forward horizon glow near sun (plus twilight rose-magenta afterglow at Dusk)
  float sunCos = max(0.0, dot(d, uSkySunDir));
  float sunVis = smoothstep(-0.08, 0.06, sunY);
  vec3 sunGlowCol = mix(vec3(1.0, 0.94, 0.82), vec3(1.25, 0.48, 0.18), sunsetF);
  float horizonBand = exp(-abs(d.y) * 5.2);
  skyCol += sunGlowCol * (pow(sunCos, 6.0) * 0.42 + pow(sunCos, 36.0) * 0.85) * (0.55 + horizonBand * 0.75) * sunVis;
  if (duskF > 0.01) {
    vec2 sunHoriz = safeNormalize(vec3(uSkySunDir.x, 0.0, uSkySunDir.z), vec3(1.0, 0.0, 0.0)).xz;
    vec2 dirHoriz = safeNormalize(vec3(d.x, 0.0, d.z), vec3(1.0, 0.0, 0.0)).xz;
    float azGlow = pow(max(0.0, dot(dirHoriz, sunHoriz)), 3.0);
    skyCol += vec3(0.68, 0.22, 0.42) * duskF * horizonBand * (0.28 + 0.72 * azGlow);
  }

  // Crisp Sun Disc
  if (sunVis > 0.01 && d.y > -0.02) {
    float sunDisc = smoothstep(0.9982, 0.9994, sunCos);
    float discGain = isPrimary ? 9.5 : 3.2;
    skyCol += mix(vec3(1.0, 0.97, 0.90), vec3(1.0, 0.58, 0.24), sunsetF) * sunDisc * discGain * sunVis;
  }

  // Moon Disc & Procedural Starfield at Night / Twilight
  if (nightF > 0.04 && d.y > 0.0) {
    float moonCos = max(0.0, dot(d, uMoonDir));
    float moonHalo = pow(moonCos, 18.0) * 0.16 + pow(moonCos, 180.0) * 0.42;
    float moonDisc = smoothstep(0.9985, 0.9993, moonCos) * (isPrimary ? 2.8 : 1.1);
    skyCol += vec3(0.76, 0.86, 1.0) * (moonHalo + moonDisc) * nightF * (0.45 + 0.55 * uMoonIntensity);

    if (isPrimary) {
      vec3 starCell = floor(d * 210.0);
      float starRand = hash31(starCell);
      if (starRand > 0.9945) {
        vec3 cellCenter = normalize(starCell + vec3(0.5));
        float distAng = length(d - cellCenter) * 210.0;
        float starMask = smoothstep(0.32, 0.04, distAng);
        float bright = pow((starRand - 0.9945) / 0.0055, 1.8) * 1.9;
        vec3 starTint = mix(vec3(0.78, 0.88, 1.0), vec3(1.0, 0.92, 0.78), hash31(starCell + 19.3));
        float elevFade = smoothstep(0.03, 0.26, d.y);
        skyCol += starTint * starMask * bright * nightF * elevFade;
      }
    }
  }

  // Procedural Layered FBM Clouds
  if (d.y > 0.018 && uCloudCoverage > 0.02 && uCloudDensity > 0.02) {
    vec2 cloudUv = (d.xz / (d.y + 0.14)) * 1.15 + vec2(uAnimTime * 0.04, uAnimTime * 0.018);
    float baseShape = fbmClouds(cloudUv);
    float fineDetail = valueNoise2D(cloudUv * 4.2 + vec2(3.1, -2.4)) * 0.18;
    float covThreshold = mix(0.76, 0.28, clamp(uCloudCoverage, 0.0, 1.0));
    float cloudMask = smoothstep(covThreshold, covThreshold + 0.26, baseShape + fineDetail - 0.06);

    if (cloudMask > 0.002) {
      // Cheap directional self-shadow step toward active sky light (sun by day, moon by night)
      vec3 cLightDir = (sunY > -0.02) ? uSkySunDir : uMoonDir;
      vec2 stepUv = cloudUv + cLightDir.xz * 0.14;
      float occSample = fbmClouds(stepUv);
      float lightTrans = clamp(1.0 - (occSample - baseShape + 0.22) * (1.2 + uCloudDensity * 1.1), 0.18, 1.0);
      float silverLining = pow(max(0.0, dot(d, cLightDir)), 10.0) * (1.0 - cloudMask * 0.55) * 0.95;

      vec3 dayLit = vec3(1.05, 1.03, 1.00);
      vec3 dayShade = vec3(0.46, 0.56, 0.72);
      vec3 setLit = vec3(1.38, 0.64, 0.30);
      vec3 setShade = vec3(0.26, 0.19, 0.32);
      vec3 duskLit = vec3(0.76, 0.34, 0.52);
      vec3 duskShade = vec3(0.11, 0.09, 0.22);
      vec3 nightLit = vec3(0.14, 0.19, 0.30);
      vec3 nightShade = vec3(0.022, 0.032, 0.060);

      vec3 cLit = mix(mix(mix(dayLit, setLit, sunsetF), nightLit, nightF), duskLit, duskF);
      vec3 cShade = mix(mix(mix(dayShade, setShade, sunsetF), nightShade, nightF), duskShade, duskF);
      vec3 cloudColor = mix(cShade, cLit, lightTrans) + cLit * silverLining * (0.35 + 0.65 * dayF + 0.85 * sunsetF + 0.45 * duskF);

      float horizonFade = smoothstep(0.018, 0.23, d.y);
      float alpha = clamp(cloudMask * uCloudDensity * 0.92 * horizonFade, 0.0, 0.94);
      skyCol = mix(skyCol, cloudColor, alpha);
    }
  }

  if (!isPrimary) {
    float envScale = max(0.22, uEnvIntensity * 0.88 + uAmbientIntensity * 0.38);
    skyCol *= envScale;
  }
  return max(skyCol, vec3(0.0));
}

vec3 evalStudioSky(vec3 dir);

// Raymarched Volumetric Fog & Crepuscular God-Rays with Height Falloff + Emissive Halos
void evalVolumetricFog(
  vec3 ro,
  vec3 rd,
  float maxDist,
  inout uint rng,
  out vec3 outScatter,
  out vec3 outTrans
) {
  outScatter = vec3(0.0);
  outTrans = vec3(1.0);
  float densityBase = max(0.0, uVolFogDensity);
  if (densityBase <= 0.0001 || maxDist <= 0.25) return;

  float floorY = uPedestalStyle > 0 ? -uPedestalHeight : 0.0;
  float marchEnd = min(maxDist, max(135.0, uFloorOuterRadius * 1.55));
  float tStart = 0.25;
  if (marchEnd <= tStart) return;

  const int VOL_STEPS = 10;
  float dt = (marchEnd - tStart) / float(VOL_STEPS);
  float jitter = rand(rng);

  float g = clamp(uVolFogAnisotropy, 0.0, 0.88);
  float cosSun = dot(rd, uSunDir);
  // Dual-lobe Henyey-Greenstein: vivid forward God-Rays + readable side/back atmospheric mist
  float phaseSun = 0.72 * hgPhase(cosSun, g) + 0.28 * hgPhase(cosSun, 0.14);

  vec3 fogTint = mix(vec3(0.75, 0.84, 0.96), uVolFogTint, 0.72);
  vec3 ambientSky = evalStudioSky(vec3(0.0, 0.55, 0.0));
  vec3 ambientMist = mix(ambientSky, fogTint * max(0.18, length(ambientSky) * 0.55), 0.45) * 0.26;
  vec3 sunMistLight = uSunColor * uSunIntensity * max(0.1, uVolFogGodRays) * 2.85;

  // Pick 1 emissive light cluster per ray for dreamy lantern volumetric halos
  bool hasEmHalo = (uEmissiveCount > 0 && uEmissiveMultiplier > 0.05);
  int emPick = hasEmHalo ? int(floor(rand(rng) * float(uEmissiveCount))) % uEmissiveCount : 0;
  vec3 emPos = hasEmHalo ? uEmissivePos[emPick] : vec3(0.0);
  vec3 emCol = hasEmHalo ? (uEmissiveCol[emPick] * uEmissiveMultiplier * float(uEmissiveCount)) : vec3(0.0);

  float heightCeil = max(4.0, uVolFogHeight);
  float tr = 1.0;

  for (int i = 0; i < VOL_STEPS; i++) {
    float t = tStart + (float(i) + jitter) * dt;
    vec3 p = ro + rd * t;

    // Height-exponential valley mist + subtle upper-air shaft haze
    float yAbove = max(0.0, p.y - floorY);
    float heightFactor = exp(-max(0.0, yAbove - heightCeil * 0.30) / max(3.5, heightCeil * 0.85));
    float rho = densityBase * (0.16 + 0.84 * heightFactor);

    // Light visibility along raymarch sample (true shadow-ray God-Rays!)
    vec3 sunVis = traceShadowTransmittance(p, uSunDir, 380.0, false);
    vec3 stepLight = ambientMist + sunMistLight * sunVis * phaseSun;

    // Emissive lamp volumetric halo in fog
    if (hasEmHalo) {
      vec3 toEm = emPos - p;
      float d2 = dot(toEm, toEm);
      if (d2 < 2400.0) {
        float distEm = sqrt(max(d2, 0.35));
        float atten = 1.0 / (1.0 + d2 * 0.032);
        vec3 emVis = traceShadowTransmittance(p, toEm / distEm, max(0.1, distEm - 0.85), true);
        stepLight += emCol * emVis * atten * 0.32;
      }
    }

    float sigmaT = rho;
    float stepTr = exp(-sigmaT * dt);
    float integScatter = (1.0 - stepTr);
    outScatter += tr * stepLight * fogTint * integScatter;
    tr *= stepTr;
    if (tr < 0.03) break;
  }

  outTrans = vec3(tr);
}

vec3 evalPrimaryBackground(vec2 uv, vec3 rd) {
  if (uBackdropMode == 3) {
    return evalAtmosphericSky(rd, true);
  }
  vec3 linBg;
  if (uBackdropMode == 2 && uHasBackdropTex > 0.5) {
    // WebGL2 SRGB8_ALPHA8 CanvasTexture/Texture is hardware-decoded to linear on sample
    linBg = textureLod(uBackdropTex, uv, 0.0).rgb;
  } else if (uBackdropMode == 1) {
    if (uBackdropGradStyle == 1) {
      float d = length((uv - vec2(0.5, 0.52)) * vec2(1.4, 1.4));
      linBg = mix(uBackdropColor2, uBackdropColor1, clamp(d, 0.0, 1.0));
    } else {
      linBg = mix(uBackdropColor2, uBackdropColor1, clamp(uv.y, 0.0, 1.0));
    }
  } else {
    linBg = uBackdropColor1;
  }
  // Pre-invert ACES + exposure so solid/gradient/image backdrop plates reproduce exact swatch & image colors
  return invAcesFilm(linBg) / max(uPtExposure, 0.05);
}

// Physically-calibrated MagicaVoxel & Lighttracer-style HDRI studio dome presets (or Physical Cloud Sky)
vec3 evalStudioSky(vec3 dir) {
  if (uBackdropMode == 3) {
    return evalAtmosphericSky(dir, false);
  }
  vec3 zenith = mix(vec3(0.52, 0.64, 0.82), uBackdropColor1 * 1.4 + vec3(0.25, 0.30, 0.38), 0.35);
  vec3 horizon = mix(vec3(0.76, 0.80, 0.86), uBackdropColor2 * 1.4 + vec3(0.32, 0.34, 0.38), 0.35);
  vec3 ground = vec3(0.14, 0.16, 0.20);
  vec3 rimTint = vec3(0.85, 0.92, 1.0);
  float rimGain = 0.65;
  float keyGain = 0.85;

  if (uHdriPreset == 1) {
    // Softbox Studio: luminous white studio cyclorama & big overhead softboxes
    zenith = vec3(0.72, 0.76, 0.84);
    horizon = vec3(0.88, 0.90, 0.94);
    ground = vec3(0.20, 0.22, 0.26);
    float overhead = pow(max(0.0, dir.y), 3.0) * 0.95;
    vec3 sideBoxDir = normalize(vec3(-0.72, 0.50, 0.48));
    float sideBox = pow(max(0.0, dot(dir, sideBoxDir)), 8.0) * 0.90;
    rimTint = vec3(0.96, 0.98, 1.0);
    vec3 dome = dir.y >= 0.0 ? mix(horizon, zenith, pow(dir.y, 0.6)) : mix(horizon * 0.55, ground, pow(-dir.y, 0.6));
    float envScale = max(0.15, uEnvIntensity * 0.92 + uAmbientIntensity * 0.45);
    return (dome + vec3(1.0, 0.99, 0.97) * (overhead + sideBox)) * envScale;
  } else if (uHdriPreset == 2) {
    // Rim Light Drama: dark velvet enclosure with razor-sharp edge kickers
    zenith = vec3(0.07, 0.10, 0.17);
    horizon = vec3(0.14, 0.19, 0.28);
    ground = vec3(0.03, 0.04, 0.06);
    rimTint = vec3(0.55, 0.82, 1.0);
    rimGain = 1.65;
    keyGain = 1.1;
  } else if (uHdriPreset == 3) {
    // Golden Hour: deep twilight zenith + blazing amber horizon
    zenith = vec3(0.22, 0.30, 0.54);
    horizon = vec3(1.0, 0.58, 0.30);
    ground = vec3(0.16, 0.10, 0.08);
    rimTint = vec3(1.0, 0.78, 0.46);
    rimGain = 0.95;
    keyGain = 1.25;
  } else if (uHdriPreset == 4) {
    // Cyberpunk Neon: dual magenta & electric cyan studio strip lights
    zenith = vec3(0.10, 0.05, 0.22);
    horizon = vec3(0.26, 0.10, 0.38);
    ground = vec3(0.05, 0.04, 0.11);
    vec3 magDir = normalize(vec3(-0.74, 0.40, 0.54));
    vec3 cyaDir = normalize(vec3(0.76, 0.44, -0.46));
    float magSpot = pow(max(0.0, dot(dir, magDir)), 8.0) * 1.65;
    float cyaSpot = pow(max(0.0, dot(dir, cyaDir)), 8.0) * 1.65;
    vec3 dome = dir.y >= 0.0 ? mix(horizon, zenith, pow(dir.y, 0.6)) : mix(horizon * 0.5, ground, pow(-dir.y, 0.6));
    float envScale = max(0.15, uEnvIntensity * 0.92 + uAmbientIntensity * 0.42);
    return (dome + vec3(1.0, 0.22, 0.66) * magSpot + vec3(0.16, 0.95, 1.0) * cyaSpot) * envScale;
  } else if (uHdriPreset == 5) {
    // Arctic HDRI: crisp glacier sky & bright snow bounce
    zenith = vec3(0.48, 0.72, 0.98);
    horizon = vec3(0.86, 0.93, 1.0);
    ground = vec3(0.62, 0.70, 0.78);
    rimTint = vec3(0.80, 0.94, 1.0);
    rimGain = 0.80;
  }

  vec3 dome = dir.y >= 0.0
    ? mix(horizon, zenith, pow(clamp(dir.y, 0.0, 1.0), 0.65))
    : mix(horizon * 0.55, ground, pow(clamp(-dir.y, 0.0, 1.0), 0.6));

  vec3 rimDir = normalize(vec3(-uSunDir.x, max(0.35, uSunDir.y * 0.85), -uSunDir.z));
  float rimSpot = pow(max(0.0, dot(dir, rimDir)), 10.0) * rimGain;
  float keyHalo = pow(max(0.0, dot(dir, uSunDir)), 28.0) * keyGain;

  float envScale = max(0.12, uEnvIntensity * 0.85 + uAmbientIntensity * 0.45);
  return (dome + uSunColor * keyHalo + rimTint * rimSpot) * envScale;
}

float schlickFresnel(float cosTheta, float f0) {
  return f0 + (1.0 - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec2 octEncode(vec3 n) {
  float invL1 = 1.0 / max(1e-5, abs(n.x) + abs(n.y) + abs(n.z));
  n *= invL1;
  if (n.z < 0.0) {
    vec2 s = vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
    n.xy = (1.0 - abs(n.yx)) * s;
  }
  return n.xy;
}

void main() {
  vec2 tileCenterUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
  vec2 globalCenterUv = mix(uTileRect.xy, uTileRect.zw, tileCenterUv);
  ivec2 px = ivec2(floor(globalCenterUv * max(uFullResolution, vec2(1.0))));
  uint rng = uint(px.x) * 1973u ^ uint(px.y) * 9277u ^ uint(uFrame + 1) * 26699u;
  pcgHash(rng);

  // R2 Low-Discrepancy Quasi-Monte-Carlo sub-pixel jitter (2-3x smoother convergence & AA than white noise!)
  vec2 pxBlue = fract(vec2(float(px.x) * 0.7548776662, float(px.y) * 0.5698402909));
  vec2 r2 = fract(pxBlue + vec2(0.7548776662, 0.5698402909) * float(uSampleCount));
  vec2 jitter = (uSampleCount > 1) ? ((r2 - 0.5) * 0.88) : vec2(0.0);
  vec2 tileUv = (gl_FragCoord.xy + jitter) / max(uResolution, vec2(1.0));
  vec2 uv = mix(uTileRect.xy, uTileRect.zw, tileUv);
  vec2 ndc = uv * 2.0 - 1.0;

  vec3 ro;
  vec3 rd;
  if (uCameraMode == 1) {
    // AV-4: True 360° Equirectangular VR / Skybox Camera (2:1 lon/lat, strictly level Y-up horizon!)
    ro = uCamWorld[3].xyz;
    float lon = (uv.x - 0.5) * 2.0 * PI + uPanoYaw;
    float lat = (uv.y - 0.5) * PI;
    float cosLat = cos(lat);
    rd = safeNormalize(vec3(sin(lon) * cosLat, sin(lat), -cos(lon) * cosLat), vec3(0.0, 0.0, -1.0));
  } else {
    // Exact 1:1 camera ray matching Three.js Perspective / Ortho / Isometric + setViewOffset
    vec4 nearClip = uInvProj * vec4(ndc, -1.0, 1.0);
    vec4 farClip  = uInvProj * vec4(ndc,  1.0, 1.0);
    vec3 nearView = nearClip.xyz / nearClip.w;
    vec3 farView  = farClip.xyz / farClip.w;

    if (uIsOrtho > 0.5) {
      ro = (uCamWorld * vec4(nearView, 1.0)).xyz;
      vec3 pFar = (uCamWorld * vec4(farView, 1.0)).xyz;
      rd = normalize(pFar - ro);
    } else {
      ro = uCamWorld[3].xyz;
      vec3 pFar = (uCamWorld * vec4(farView, 1.0)).xyz;
      rd = normalize(pFar - ro);

      // Physical thin-lens Bokeh Depth of Field
      if (uDofEnabled > 0.5 && uDofAperture > 0.002) {
        vec3 focalPoint = ro + rd * max(2.0, uDofFocus);
        vec2 disk = sampleDisk(rng) * (uDofAperture * 1.45);
        vec3 camRight = normalize(uCamWorld[0].xyz);
        vec3 camUp = normalize(uCamWorld[1].xyz);
        ro += camRight * disk.x + camUp * disk.y;
        rd = normalize(focalPoint - ro);
      }
    }
  }

  vec3 primaryRo = ro;
  vec3 primaryRd = rd;
  bool primaryHitAny = false;

  vec3 radiance = vec3(0.0);
  vec3 throughput = vec3(1.0);
  float outAlpha = 0.0;
  bool primaryHitWasFloor = false;
  float primaryFloorFade = 1.0;
  float primaryHitDist = 0.0;
  vec3 primaryNormal = vec3(0.0, 1.0, 0.0);
  float primaryGuideDepth = 0.0;
  float primaryMatId = -1.0;

  bool skipDielectric = false;
  int diffuseBounces = 0;

  for (int bounce = 0; bounce < 7; bounce++) {
    if (diffuseBounces > uMaxBounces) break;

    HitInfo hit = intersectScene(ro, rd, true, skipDielectric);
    skipDielectric = false;

    if (!hit.hit) {
      if (bounce == 0) {
        if (uTransparentBg < 0.5) {
          radiance += throughput * evalPrimaryBackground(globalCenterUv, rd);
          outAlpha = 1.0;
        } else {
          outAlpha = 0.0;
        }
      } else {
        radiance += throughput * evalStudioSky(rd);
      }
      break;
    }

    vec3 N = hit.normal;
    if (dot(N, rd) > 0.0) N = -N;

    if (bounce == 0) {
      outAlpha = 1.0;
      primaryHitAny = true;
      primaryHitWasFloor = hit.isFloor;
      primaryHitDist = hit.t;
      primaryNormal = N;
      primaryGuideDepth = hit.isFloor ? -log2(1.0 + hit.t) : log2(1.0 + hit.t);
    }

    // Fetch material properties (Studio Floor vs Native glTF PBR vs Voxel Palette)
    vec3 albedo;
    float roughness;
    float metalness;
    float emissive;
    vec3 gltfEmissiveCol = vec3(0.0);
    float opacity;
    float dielectricIor = 1.48;
    int matType;

    if (hit.isPedestal) {
      if (hit.isPedestalGlow) {
        albedo = vec3(0.32, 0.68, 1.0);
        roughness = 0.2;
        metalness = 0.0;
        emissive = 1.65;
        opacity = 1.0;
        matType = 3;
      } else {
        albedo = uPedestalColor;
        roughness = clamp(uFloorRoughness * 0.9 + 0.08, 0.08, 0.92);
        metalness = 0.16;
        emissive = 0.0;
        opacity = 1.0;
        matType = 0;
      }
    } else if (hit.isFloor) {
      float floorDist = length(hit.pos.xz - uPedestalCenter);
      float fadeEnd = max(78.0, uFloorOuterRadius);
      float fadeStart = fadeEnd * 0.42;
      float floorFade = 1.0 - smoothstep(fadeStart, fadeEnd, floorDist);

      if (uFloorMode == 2) {
        // Shadow-catcher studio floor: evaluate direct soft sun + GI occlusion cleanly
        if (bounce == 0) {
          vec3 shadowOrigin = hit.pos + N * 0.005;
          vec3 sunSampleDir = sampleCone(uSunDir, uSunSoftness, rng);
          float ndl = max(0.0, dot(N, sunSampleDir));
          vec3 sunTrans = ndl > 0.001 ? traceShadowTransmittance(shadowOrigin, sunSampleDir, 600.0, false) : vec3(0.0);
          float shadowOcc = 1.0 - (sunTrans.r * 0.33 + sunTrans.g * 0.34 + sunTrans.b * 0.33);
          float shadowAlpha = shadowOcc * 0.52 * floorFade;
          if (uTransparentBg > 0.5) {
            radiance = vec3(0.0);
            outAlpha = shadowAlpha;
          } else {
            vec3 bg = evalPrimaryBackground(globalCenterUv, primaryRd);
            radiance = bg * (1.0 - shadowAlpha);
            outAlpha = 1.0;
          }
        } else {
          radiance += throughput * evalStudioSky(rd) * 0.5;
        }
        break;
      }

      // Matte or Glossy Cyclorama Floor with deterministic smooth radial horizon feathering (zero static dithering!)
      if (bounce == 0 && floorFade <= 0.001) {
        if (uTransparentBg < 0.5) {
          radiance += throughput * evalPrimaryBackground(globalCenterUv, primaryRd);
          outAlpha = 1.0;
        } else {
          outAlpha = 0.0;
        }
        primaryHitAny = false;
        primaryHitWasFloor = false;
        primaryGuideDepth = 0.0;
        primaryNormal = vec3(0.0);
        break;
      }

      albedo = uFloorColor;
      roughness = (uFloorMode == 1) ? clamp(uFloorRoughness, 0.05, 0.75) : 0.88;
      metalness = (uFloorMode == 1) ? 0.35 : 0.0;
      emissive = 0.0;
      opacity = 1.0;
      matType = 0;

      if (bounce == 0) {
        primaryFloorFade = floorFade;
        primaryMatId = 0.0;
      }
    } else if (hit.isGltf) {
      vec4 m0 = texelFetch(uGltfMatTex, ivec2(0, hit.gltfMatIdx), 0);
      vec4 m1 = texelFetch(uGltfMatTex, ivec2(1, hit.gltfMatIdx), 0);
      vec4 m2 = texelFetch(uGltfMatTex, ivec2(2, hit.gltfMatIdx), 0);
      vec4 m3 = texelFetch(uGltfMatTex, ivec2(3, hit.gltfMatIdx), 0);
      vec4 m4 = texelFetch(uGltfMatTex, ivec2(4, hit.gltfMatIdx), 0);
      vec4 m5 = texelFetch(uGltfMatTex, ivec2(5, hit.gltfMatIdx), 0);
      vec2 uv = evalGltfTriUv(hit.gltfTriIdx, hit.gltfBaryU, hit.gltfBaryV);
      vec2 wUv = wrapGltfUv(uv);
      vec4 sampledAlb = sampleGltfAlbedo(hit.gltfMatIdx, uv, m0, m3);

      albedo = clamp(sampledAlb.rgb, vec3(0.004), vec3(1.0));
      roughness = clamp(m1.x, 0.04, 0.99);
      metalness = clamp(m1.y, 0.0, 1.0);
      dielectricIor = clamp(m1.z, 1.05, 2.4);
      float transFactor = clamp(m1.w, 0.0, 1.0);
      gltfEmissiveCol = max(m2.rgb, vec3(0.0));

      // Per-texel PBR atlas (G = roughness, B = metalness, A = AO)
      if (m4.z > m4.x && m4.w > m4.y) {
        vec2 pbrUv = mix(m4.xy, m4.zw, wUv);
        vec4 pbrC = textureLod(uGltfPbrAtlas, pbrUv, 0.0);
        roughness = clamp(pbrC.g, 0.04, 0.99);
        metalness = clamp(pbrC.b, 0.0, 1.0);
        albedo *= mix(1.0, pbrC.a, 0.72);
      }

      // Exact per-texel RGB emissive map (dedicated lossless native-res atlas preserves every 1-texel LED!)
      if (m5.z > m5.x && m5.w > m5.y) {
        vec2 emUv = mix(m5.xy, m5.zw, wUv);
        vec3 emTex = srgbToLinear(textureLod(uGltfEmissiveAtlas, emUv, 0.0).rgb);
        gltfEmissiveCol *= emTex;
      }

      bool gltfOpaque = m0.w < 0.0;
      opacity = gltfOpaque ? 1.0 : clamp(sampledAlb.a, 0.05, 1.0);
      emissive = 0.0;
      matType = (!gltfOpaque && (transFactor > 0.25 || opacity < 0.85)) ? 1 : 0;

      if (bounce == 0) {
        // Pack quantized perceptual surface+emissive color bin (300..811, exact integer in Float16 & Float32)
        // so the À-Trous denoiser & firefly filter NEVER smear crisp texture lines, letters, or pixel art!
        vec3 surfVis = sqrt(clamp(albedo + gltfEmissiveCol * 0.65, vec3(0.0), vec3(1.0)));
        float qR = floor(surfVis.r * 7.0 + 0.5);
        float qG = floor(surfVis.g * 7.0 + 0.5);
        float qB = floor(surfVis.b * 7.0 + 0.5);
        primaryMatId = 300.0 + qR * 64.0 + qG * 8.0 + qB;
      }
    } else {
      fetchMaterial(hit.colorIdx, albedo, roughness, metalness, emissive, opacity, matType);

      // Subtle crisp voxel edge seam matching Editor preference
      float primarySeam = 0.0;
      if (uVoxelGrid > 0.5 && uEdgeDarkness > 0.005 && bounce == 0) {
        vec3 dEdge = min(hit.localFrac, 1.0 - hit.localFrac);
        // Ignore the axis along the hit normal (it's ~0 or ~1 on the face itself)
        vec3 absN = abs(N);
        float e1 = absN.x > 0.5 ? min(dEdge.y, dEdge.z) : (absN.y > 0.5 ? min(dEdge.x, dEdge.z) : min(dEdge.x, dEdge.y));
        float seam = 1.0 - smoothstep(0.015, 0.055, e1);
        albedo *= (1.0 - seam * uEdgeDarkness * 0.72);
        primarySeam = seam;
      }
      if (bounce == 0) {
        // Pack exact palette color index + seam flag into G-Buffer so denoiser NEVER blurs across color or grid boundaries!
        primaryMatId = float(hit.colorIdx) + (primarySeam > 0.25 ? 0.5 : 0.0);
      }
    }
    if (bounce == 0 && hit.isPedestal) {
      primaryMatId = hit.isPedestalGlow ? 261.0 : 260.0;
    }

    // Native glTF RGB Self-Emission (faithful PBR color saturation on primary hits + vivid colored GI bounce!)
    if (hit.isGltf && (gltfEmissiveCol.r + gltfEmissiveCol.g + gltfEmissiveCol.b) > 0.005) {
      float emScale = (bounce == 0)
        ? clamp(uEmissiveMultiplier, 0.0, 2.0) * 0.95
        : clamp(uEmissiveMultiplier, 0.0, 4.0) * 1.65;
      vec3 emContrib = throughput * gltfEmissiveCol * emScale;
      if (bounce > 0) {
        emContrib = min(emContrib, vec3(4.5));
      }
      radiance += emContrib;
    }

    // Emissive Voxel Self-Emission (respects exact Emission Power slider from 0.0 to 4.0!)
    if (emissive > 0.005) {
      float emPower = emissive * 2.85 * max(0.0, uEmissiveMultiplier);
      if (bounce > 0) {
        emPower = min(emPower, 6.2);
      }
      vec3 emContrib = throughput * albedo * emPower;
      if (bounce > 0) {
        emContrib = min(emContrib, vec3(4.8));
      }
      radiance += emContrib;
      if (matType == 3 && emissive >= 0.45 && uEmissiveMultiplier > 0.1) {
        break;
      }
    }

    vec3 hitOrigin = hit.pos + N * 0.004;

    // Dielectric Glass & Water Refraction / Reflection / Procedural Water Waves
    if (matType == 1 || matType == 2) {
      vec3 surfN = N;
      if (matType == 2 && uWaterWaves > 0.5 && uWaterWaveStrength > 0.01) {
        surfN = evalWaterWaveNormal(hit.pos, N, rd, uWaterWaveStrength, uAnimTime);
      }

      float ior = (matType == 2) ? 1.33 : dielectricIor;
      float f0 = pow((1.0 - ior) / (1.0 + ior), 2.0);
      float cosI = clamp(dot(-rd, surfN), 0.0, 1.0);
      float fresnel = schlickFresnel(cosI, f0);

      // Direct sun/moon specular glints & sparkling water highlights
      vec3 sunSampleDir = sampleCone(uSunDir, uSunSoftness, rng);
      vec3 H = safeNormalize(sunSampleDir - rd, surfN);
      float ndh = max(0.0, dot(surfN, H));
      float specGlint = (matType == 2)
        ? (pow(ndh, mix(280.0, 48.0, roughness)) * 2.35 + pow(ndh, 36.0) * 0.42)
        : (pow(ndh, mix(140.0, 24.0, roughness)) * 1.4);
      if (specGlint > 0.002) {
        vec3 trans = traceShadowTransmittance(hitOrigin, sunSampleDir, 400.0, false);
        radiance += throughput * uSunColor * uSunIntensity * specGlint * trans;
      }

      float waterScatterProb = (matType == 2) ? clamp((opacity - 0.44) * 1.55, 0.14, 0.78) : 0.0;
      float rDielectric = rand(rng);

      if (rDielectric < fresnel) {
        vec3 reflDir = reflect(rd, surfN);
        rd = sampleCone(reflDir, roughness * (matType == 2 ? 0.18 : 0.35), rng);
        if (dot(rd, N) <= 0.02) rd = reflect(rd, N);
        ro = hitOrigin;
        diffuseBounces++;
        continue;
      } else if (matType == 2 && rDielectric < fresnel + (1.0 - fresnel) * waterScatterProb) {
        // Frothy white seafoam & turquoise volumetric water body scatter -> fall through to diffuse shading
        N = surfN;
        metalness = 0.0;
        roughness = max(roughness, 0.38);
      } else {
        // Transmit cleanly through contiguous glass/water voxels without self-trapping
        vec3 refrDir = refract(rd, surfN, 1.0 / ior);
        if (length(refrDir) < 0.01) {
          rd = reflect(rd, N);
          ro = hitOrigin;
          diffuseBounces++;
        } else {
          // Thin architectural glass uses gentle refraction so hollow lanterns/windows reveal interiors cleanly
          float refrBlend = (matType == 2) ? 0.65 : 0.18;
          rd = safeNormalize(mix(rd, refrDir, refrBlend), rd);
          ro = hit.pos - N * 0.015;
          float tintAmt = (matType == 2)
            ? clamp(opacity * 0.62, 0.24, 0.72)
            : clamp(opacity * 0.36, 0.06, 0.32);
          throughput *= mix(vec3(1.0), albedo, tintAmt);
          skipDielectric = true;
        }
        continue;
      }
    }

    // Direct Soft Area Sun Light (Next Event Estimation — super clean soft MagicaVoxel shadows!)
    vec3 sunSampleDir = sampleCone(uSunDir, uSunSoftness, rng);
    float ndl = dot(N, sunSampleDir);
    if (ndl > 0.001) {
      vec3 sunTrans = traceShadowTransmittance(hitOrigin, sunSampleDir, 400.0, false);
      if (max(sunTrans.r, max(sunTrans.g, sunTrans.b)) > 0.001) {
        vec3 diffuseContrib = albedo * (1.0 - metalness) * (ndl / PI);
        // Blinn-Phong / GGX approximation for crisp sun specular
        vec3 H = safeNormalize(sunSampleDir - rd, N);
        float ndh = max(0.0, dot(N, H));
        float shininess = mix(180.0, 6.0, roughness * roughness);
        vec3 f0Color = mix(vec3(0.04), albedo, metalness);
        vec3 specContrib = f0Color * pow(ndh, shininess) * ((shininess + 8.0) / (8.0 * PI)) * ndl;
        vec3 sunContrib = throughput * (diffuseContrib + specContrib) * uSunColor * (uSunIntensity * 1.45) * sunTrans;
        if (bounce > 0) {
          sunContrib = min(sunContrib, vec3(4.5));
        }
        radiance += sunContrib;
      }
    }

    // Direct Emissive Voxel Cluster NEE (2-sample stratified to cut floor glow variance & fireflies!)
    if (uEmissiveCount > 0 && uEmissiveMultiplier > 0.01) {
      int numSamples = min(uEmissiveCount, 2);
      int basePick = uEmissiveCount <= 2 ? 0 : int(floor(rand(rng) * float(uEmissiveCount)));
      int halfStride = max(1, uEmissiveCount / 2);
      float lightWeight = float(uEmissiveCount) / float(numSamples);

      for (int ls = 0; ls < 2; ls++) {
        if (ls >= numSamples) break;
        int pick = (basePick + ls * halfStride) % uEmissiveCount;
        vec3 ePos = uEmissivePos[pick];
        vec3 eCol = uEmissiveCol[pick] * uEmissiveMultiplier;
        // Slight jitter inside emitter cluster for soft glow shadows
        ePos += (vec3(rand(rng), rand(rng), rand(rng)) - 0.5) * 1.1;
        vec3 toLight = ePos - hitOrigin;
        float distSq = dot(toLight, toLight);
        float dist = sqrt(max(distSq, 0.25));
        vec3 lDir = toLight / dist;
        float eNdl = dot(N, lDir);
        if (eNdl > 0.001 && dist > 0.6) {
          vec3 eTrans = traceShadowTransmittance(hitOrigin, lDir, max(0.1, dist - 0.9), true);
          if (max(eTrans.r, max(eTrans.g, eTrans.b)) > 0.001) {
            float sceneScale = max(1.0, uPedestalRadius / 38.0);
            float scaledDist = dist / sceneScale;
            float atten = 1.0 / (1.0 + scaledDist * scaledDist * 0.055);
            vec3 neeContrib = throughput * albedo * (1.0 - metalness * 0.5) * eCol * eNdl * atten * lightWeight * 0.75 * eTrans;
            if (bounce > 0) {
              neeContrib = min(neeContrib, vec3(2.8));
            } else {
              neeContrib = min(neeContrib, vec3(7.5));
            }
            radiance += neeContrib;
          }
        }
      }
    }

    // Indirect Bounce Direction Selection (Energy-Conserving Cook-Torrance Fresnel Specular vs Diffuse GI)
    float cosV = clamp(dot(-rd, N), 0.0, 1.0);
    vec3 F0 = mix(vec3(0.04), albedo, metalness);
    vec3 F = F0 + (vec3(1.0) - F0) * pow(clamp(1.0 - cosV, 0.0, 1.0), 5.0);
    // Rough surfaces attenuate grazing Fresnel so dark matte floors & models stay rich without milky haze
    F = mix(F, F0, roughness * roughness * 0.58);
    float specProb = clamp(mix(max(F.r, max(F.g, F.b)), 0.88, metalness), 0.04, 0.96);

    if (rand(rng) < specProb) {
      vec3 reflDir = reflect(rd, N);
      vec3 glossDir = sampleCone(reflDir, roughness * roughness * 1.15, rng);
      if (dot(glossDir, N) <= 0.001) {
        glossDir = sampleCosineHemisphere(N, rng);
      }
      throughput *= min(F / specProb, vec3(1.15));
      rd = glossDir;
    } else {
      vec3 kD = (vec3(1.0) - F) * (1.0 - metalness);
      if (max(kD.r, max(kD.g, kD.b)) < 0.002) break;
      throughput *= albedo * min(kD / max(0.04, 1.0 - specProb), vec3(1.25));
      rd = sampleCosineHemisphere(N, rng);
    }

    ro = hitOrigin;
    diffuseBounces++;

    // Russian roulette termination for deep bounces
    if (diffuseBounces >= 2) {
      float pSurvive = clamp(max(throughput.r, max(throughput.g, throughput.b)), 0.15, 0.95);
      if (rand(rng) > pSurvive) break;
      throughput /= pSurvive;
    }
  }

  // Deterministic smooth cyclorama fade at outer studio floor edge (silky-smooth even at 1 SPP!)
  if (primaryHitWasFloor && primaryFloorFade < 0.999) {
    if (uTransparentBg > 0.5) {
      outAlpha *= primaryFloorFade;
    } else {
      radiance = mix(evalPrimaryBackground(globalCenterUv, primaryRd), radiance, primaryFloorFade);
      outAlpha = 1.0;
    }
  }

  // AV-2: True Raymarched Volumetric Fog & Crepuscular God-Rays
  if (uVolFogEnabled > 0.5 && uTransparentBg < 0.5) {
    float volMaxDist = primaryHitAny ? primaryHitDist : max(145.0, uFloorOuterRadius * 1.55);
    vec3 volScatter;
    vec3 volTrans;
    evalVolumetricFog(primaryRo, primaryRd, volMaxDist, rng, volScatter, volTrans);
    radiance = radiance * volTrans + volScatter;
    outAlpha = 1.0;
  } else if (uFogEnabled > 0.5 && outAlpha > 0.01 && uTransparentBg < 0.5) {
    // Lightweight Distance Fog
    float fogFactor = 1.0 - exp(-pow(primaryHitDist * uFogDensity, 2.0));
    vec3 fogCol = evalPrimaryBackground(globalCenterUv, primaryRd);
    radiance = mix(radiance, fogCol, clamp(fogFactor, 0.0, 0.92));
  }

  // NaN / Inf immunity + soft firefly clamp for clean progressive convergence
  if (any(isnan(radiance)) || any(isinf(radiance))) {
    radiance = vec3(0.0);
  }
  radiance = clamp(radiance, vec3(0.0), vec3(14.0));
  outAlpha = clamp(outAlpha, 0.0, 1.0);

  vec4 curSample = vec4(radiance, outAlpha);
  if (uSampleCount <= 1) {
    fragColor = curSample;
  } else {
    vec4 prev = texture(uPrevAccum, vUv);
    if (any(isnan(prev)) || any(isinf(prev))) {
      prev = curSample;
    }
    float weight = 1.0 / float(uSampleCount);
    fragColor = mix(prev, curSample, weight);
  }
  fragGuide = vec4(octEncode(primaryNormal), primaryMatId, primaryGuideDepth);
}
`;

const DENOISE_FRAG = /* glsl */ `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSourceTex;
uniform sampler2D uGuideTex;
uniform int uSampleCount;
uniform float uStepSize;
uniform int uFireflyPass;
uniform vec2 uInvResolution;
uniform float uDenoiseSky;

vec3 toPerceptual(vec3 c) {
  return log(vec3(1.0) + max(c, vec3(0.0)) * 2.2);
}

float luma(vec3 c) {
  return dot(max(c, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
}

vec3 octDecode(vec2 f) {
  vec3 n = vec3(f.x, f.y, 1.0 - abs(f.x) - abs(f.y));
  if (n.z < 0.0) {
    vec2 s = vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
    n.xy = (1.0 - abs(n.yx)) * s;
  }
  return normalize(n);
}

void main() {
  vec4 center = texture(uSourceTex, vUv);
  if (any(isnan(center)) || any(isinf(center))) {
    center = vec4(0.0, 0.0, 0.0, 1.0);
  }

  vec4 cGuide = texture(uGuideTex, vUv);
  float cD = cGuide.a;

  // Sky / backdrop pixels: bypass cleanly unless volumetric god-rays need sky-only bilateral smoothing
  if (abs(cD) < 0.0001 || uSampleCount <= 0) {
    if (uDenoiseSky > 0.5 && uSampleCount > 0) {
      vec3 pCenterSky = toPerceptual(center.rgb);
      float skySigma = mix(0.45, 0.18, clamp(log2(max(1.0, float(uSampleCount))) / 7.0, 0.0, 1.0));
      float invSky2 = 1.0 / max(0.001, 2.0 * skySigma * skySigma);
      vec4 sSum = center * 0.25;
      float sW = 0.25;
      for (int dy = -1; dy <= 1; dy++) {
        for (int dx = -1; dx <= 1; dx++) {
          if (dx == 0 && dy == 0) continue;
          vec2 suv = clamp(vUv + vec2(float(dx), float(dy)) * uStepSize * uInvResolution, vec2(0.0), vec2(1.0));
          vec4 sG = texture(uGuideTex, suv);
          if (abs(sG.a) >= 0.0001) continue; // never bleed across voxel silhouettes
          vec4 s = texture(uSourceTex, suv);
          if (any(isnan(s)) || any(isinf(s))) continue;
          float sp = (dx == 0 || dy == 0) ? 0.125 : 0.0625;
          vec3 pd = toPerceptual(s.rgb) - pCenterSky;
          float w = sp * exp(-dot(pd, pd) * invSky2);
          sSum += s * w;
          sW += w;
        }
      }
      fragColor = mix(center, sSum / max(sW, 0.0001), 0.85);
      return;
    }
    fragColor = center;
    return;
  }

  bool isFloor = cD < 0.0;
  vec3 cN = octDecode(cGuide.rg);
  float cMatId = cGuide.b;
  float sampleT = clamp(log2(max(1.0, float(uSampleCount))) / 7.5, 0.0, 1.0);

  // Pass 0: Geometry + Material-ID aware isolated firefly outlier suppression
  if (uFireflyPass == 1) {
    float cL = luma(center.rgb);
    float maxNbr1 = 0.0;
    float maxNbr2 = 0.0;
    vec3 nbrAvg = vec3(0.0);
    float nbrCount = 0.0;
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        if (dx == 0 && dy == 0) continue;
        vec2 suv = clamp(vUv + vec2(float(dx), float(dy)) * uInvResolution, vec2(0.0), vec2(1.0));
        vec4 sG = texture(uGuideTex, suv);
        float sD = sG.a;
        if (isFloor ? (sD >= -0.0001) : (sD <= 0.0001)) continue;
        if (!isFloor) {
          if (abs(cMatId - sG.b) > 0.22) continue;
          vec3 sN = octDecode(sG.rg);
          if (dot(cN, sN) < 0.92 || abs(cD - sD) > 0.035) continue;
        }
        vec4 s = texture(uSourceTex, suv);
        if (any(isnan(s)) || any(isinf(s))) continue;
        float sL = luma(s.rgb);
        if (sL > maxNbr1) {
          maxNbr2 = maxNbr1;
          maxNbr1 = sL;
        } else if (sL > maxNbr2) {
          maxNbr2 = sL;
        }
        nbrAvg += max(s.rgb, vec3(0.0));
        nbrCount += 1.0;
      }
    }
    if (nbrCount >= 2.0) {
      float spikeCeiling = max(maxNbr2 * 1.45 + 0.16, (nbrAvg.r + nbrAvg.g + nbrAvg.b) / (nbrCount * 3.0) * 2.1 + 0.18);
      if (cL > spikeCeiling && cL > 0.30) {
        float scale = spikeCeiling / max(cL, 0.0001);
        float tameAmt = mix(0.94, 0.72, sampleT);
        center.rgb = mix(center.rgb, center.rgb * scale, tameAmt);
      }
    }
  }

  // Exact G-Buffer Material-ID + Normal + Depth Edge-Stopping À-Trous Wavelet Denoiser:
  // Because different colors, grid seams, 90-degree faces, and depth edges are 100% hard-gated out,
  // we can smoothly denoise lighting noise INSIDE every flat voxel face & studio floor with ZERO edge blur!
  bool isGltfSurf = !isFloor && cMatId >= 299.5;
  float sigma = isFloor
    ? mix(0.65, 0.26, sampleT) * (uStepSize > 1.5 ? 0.92 : 1.0)
    : isGltfSurf
      ? mix(0.32, 0.12, sampleT) * (uStepSize > 1.5 ? 0.85 : 1.0)
      : mix(0.52, 0.20, sampleT) * (uStepSize > 1.5 ? 0.90 : 1.0);
  float invTwoSigmaSq = 1.0 / max(0.001, 2.0 * sigma * sigma);

  vec3 pCenter = toPerceptual(center.rgb);
  vec4 sum = center * 0.25;
  float wSum = 0.25;

  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      if (dx == 0 && dy == 0) continue;
      vec2 suv = clamp(vUv + vec2(float(dx), float(dy)) * uStepSize * uInvResolution, vec2(0.0), vec2(1.0));
      vec4 sG = texture(uGuideTex, suv);
      float sD = sG.a;

      // Never mix floor with voxels or sky
      if (isFloor ? (sD >= -0.0001) : (sD <= 0.0001)) continue;

      if (!isFloor) {
        // Hard Material-ID (color + seam), Normal & Depth locks -> 100% RAZOR-SHARP edges & textures!
        if (abs(cMatId - sG.b) > 0.22) continue;
        vec3 sN = octDecode(sG.rg);
        if (dot(cN, sN) < 0.94) continue;
        if (abs(cD - sD) > 0.025) continue;
      }

      vec4 s = texture(uSourceTex, suv);
      if (any(isnan(s)) || any(isinf(s))) continue;

      float spatial = (dx == 0 || dy == 0) ? 0.125 : 0.0625;
      vec3 pDiff = toPerceptual(s.rgb) - pCenter;
      float aDiff = s.a - center.a;
      float distSq = dot(pDiff, pDiff) + aDiff * aDiff * 18.0;
      float w = spatial * exp(-distSq * invTwoSigmaSq);
      sum += s * w;
      wSum += w;
    }
  }

  vec4 filtered = sum / max(wSum, 0.0001);
  float blend = isFloor
    ? mix(0.98, 0.90, sampleT)
    : mix(0.94, 0.80, sampleT);
  fragColor = mix(center, filtered, blend);
}
`;

const DISPLAY_FRAG = /* glsl */ `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uAccumTex;
uniform sampler2D uGuideTex;
uniform float uExposure;
uniform int uSampleCount;
uniform vec2 uInvResolution;
uniform float uTransparentBg;
uniform int uFocusMode;      // 0 = off, 1 = circle, 2 = box, 3 = tiltshift
uniform vec2 uFocusPoint;    // UV space [0..1, 0..1] (bottom-left origin)
uniform float uFocusSize;    // Sharp region radius / half-height
uniform float uFocusFeather; // Soft falloff width
uniform float uFocusBlur;    // Outer bokeh blur strength (0..1)
uniform float uFocusAngle;   // Rotation radians (for box & tilt-shift)
uniform float uFocusAspect;  // Box width / height ratio
uniform vec4 uTileRect;      // (uMin, vMin, uMax, vMax) for seamless tiled focus/dither
uniform vec2 uFullResolution;
uniform int uIsPanorama;

vec3 toPerceptual(vec3 c) {
  return log(vec3(1.0) + max(c, vec3(0.0)) * 2.2);
}

vec3 octDecodeDisplay(vec2 f) {
  vec3 n = vec3(f.x, f.y, 1.0 - abs(f.x) - abs(f.y));
  if (n.z < 0.0) {
    vec2 s = vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
    n.xy = (1.0 - abs(n.yx)) * s;
  }
  return normalize(n);
}

// ACES Filmic Tone Mapping (matches Three.js ACESFilmicToneMapping!)
vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

// Subtle triangular blue-noise-like dither to eliminate 8-bit dark studio floor banding
float screenDither(vec2 fragCoord) {
  float n = fract(sin(dot(fragCoord, vec2(12.9898, 78.233))) * 43758.5453);
  return (n - 0.5) / 255.0;
}

float evalFocusBlurAmount(vec2 tileUv) {
  if (uIsPanorama == 1 || uFocusMode == 0 || uFocusBlur <= 0.001) return 0.0;
  vec2 uv = mix(uTileRect.xy, uTileRect.zw, tileUv);
  float aspect = uFullResolution.x / max(uFullResolution.y, 1.0);
  vec2 delta = (uv - uFocusPoint) * vec2(aspect, 1.0);
  float ca = cos(uFocusAngle);
  float sa = sin(uFocusAngle);
  vec2 p = vec2(delta.x * ca - delta.y * sa, delta.x * sa + delta.y * ca);

  float dist = 0.0;
  if (uFocusMode == 1) {
    // Circled radial focus zone
    dist = length(p) - uFocusSize;
  } else if (uFocusMode == 2) {
    // Boxed rectangular focus zone (exact signed distance for smooth rounded falloff)
    vec2 halfExt = vec2(uFocusSize * max(0.3, uFocusAspect), uFocusSize);
    vec2 q = abs(p) - halfExt;
    dist = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0);
  } else {
    // Tilt-Shift linear focus band
    dist = abs(p.y) - uFocusSize * 0.55;
  }

  float t = smoothstep(0.0, max(0.02, uFocusFeather), dist);
  return t * t;
}

void main() {
  vec4 center = texture(uAccumTex, vUv);
  if (any(isnan(center)) || any(isinf(center))) {
    center = vec4(0.0, 0.0, 0.0, 1.0);
  }

  vec4 cGuide = texture(uGuideTex, vUv);
  float cD = cGuide.a;
  vec4 accum = center;

  // Final wide À-Trous pass (stride = 4px) runs on BOTH studio floor AND strictly Material-ID + Normal + Depth-locked voxels
  // -> silky-smooth film-grade lighting & shadows with ZERO blur across any voxel edge, bevel, seam, or color change!
  if (uSampleCount > 0 && abs(cD) > 0.0001) {
    bool isFloor = cD < 0.0;
    vec3 cN = isFloor ? vec3(0.0, 1.0, 0.0) : octDecodeDisplay(cGuide.rg);
    float cMatId = cGuide.b;
    float sampleT = clamp(log2(max(1.0, float(uSampleCount))) / 7.5, 0.0, 1.0);
    bool isGltfSurf = !isFloor && cMatId >= 299.5;
    float sigma = isFloor
      ? mix(0.54, 0.22, sampleT)
      : isGltfSurf
        ? mix(0.24, 0.09, sampleT)
        : mix(0.42, 0.15, sampleT);
    float invTwoSigmaSq = 1.0 / max(0.001, 2.0 * sigma * sigma);
    vec3 pCenter = toPerceptual(center.rgb);
    vec4 sum = center * 0.25;
    float wSum = 0.25;

    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        if (dx == 0 && dy == 0) continue;
        vec2 suv = clamp(vUv + vec2(float(dx), float(dy)) * 4.0 * uInvResolution, vec2(0.0), vec2(1.0));
        vec4 sG = texture(uGuideTex, suv);
        float sD = sG.a;
        if (isFloor ? (sD >= -0.0001) : (sD <= 0.0001)) continue;
        if (!isFloor) {
          if (abs(cMatId - sG.b) > 0.22) continue;
          vec3 sN = octDecodeDisplay(sG.rg);
          if (dot(cN, sN) < 0.94) continue;
          if (abs(cD - sD) > 0.025) continue;
        }

        vec4 s = texture(uAccumTex, suv);
        if (any(isnan(s)) || any(isinf(s))) continue;

        float spatial = (dx == 0 || dy == 0) ? 0.125 : 0.0625;
        vec3 pDiff = toPerceptual(s.rgb) - pCenter;
        float aDiff = s.a - center.a;
        float distSq = dot(pDiff, pDiff) + aDiff * aDiff * 16.0;
        float w = spatial * exp(-distSq * invTwoSigmaSq);
        sum += s * w;
        wSum += w;
      }
    }
    vec4 filtered = sum / max(wSum, 0.0001);
    float blend = isFloor
      ? mix(0.95, 0.85, sampleT)
      : isGltfSurf
        ? mix(0.68, 0.32, sampleT)
        : mix(0.88, 0.72, sampleT);
    accum = mix(center, filtered, blend);
  }

  // Selective Focus / Tilt-Shift 24-tap Golden-Angle HDR Vogel-Disc Bokeh
  // 0-tap exact passthrough inside the Focus zone so focused details stay 100% razor-sharp!
  float blurFactor = evalFocusBlurAmount(vUv);
  if (blurFactor > 0.002) {
    float resScale = clamp(uFullResolution.y / 900.0, 0.55, 2.5);
    float radiusPx = blurFactor * uFocusBlur * 18.0 * resScale;
    if (radiusPx > 0.35) {
      vec3 bRgb = max(accum.rgb, vec3(0.0));
      float bAlpha = clamp(accum.a, 0.0, 1.0);
      float wRgb = 1.0;
      float wAlpha = 1.0;
      const float GOLDEN_ANGLE = 2.39996323;
      const int TAPS = 24;
      for (int i = 1; i <= TAPS; i++) {
        float fi = float(i);
        float rNorm = sqrt((fi - 0.5) / float(TAPS));
        float theta = fi * GOLDEN_ANGLE;
        vec2 offset = vec2(cos(theta), sin(theta)) * (rNorm * radiusPx) * uInvResolution;
        vec2 suv = clamp(vUv + offset, vec2(0.001), vec2(0.999));
        vec4 s = texture(uAccumTex, suv);
        if (any(isnan(s)) || any(isinf(s))) continue;
        vec3 sRgb = max(s.rgb, vec3(0.0));
        float sA = clamp(s.a, 0.0, 1.0);
        // Subtle HDR highlight bokeh boost for glowing emissive voxel orbs
        float sLuma = dot(sRgb, vec3(0.2126, 0.7152, 0.0722));
        float bokehW = 1.0 + clamp(sLuma * 0.24, 0.0, 1.4);
        float effW = bokehW * (uTransparentBg > 0.5 ? max(0.02, sA) : 1.0);
        bRgb += sRgb * effW;
        wRgb += effW;
        bAlpha += sA;
        wAlpha += 1.0;
      }
      accum.rgb = bRgb / max(wRgb, 0.0001);
      accum.a = bAlpha / max(wAlpha, 0.0001);
    }
  }

  vec3 col = max(accum.rgb, vec3(0.0)) * uExposure;
  col = acesFilm(col);
  // Linear to sRGB + micro-dither for buttery-smooth dark studio gradients
  col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
  col = clamp(col + vec3(screenDither(gl_FragCoord.xy)), vec3(0.0), vec3(1.0));
  float finalAlpha = uTransparentBg > 0.5 ? clamp(accum.a, 0.0, 1.0) : 1.0;
  fragColor = vec4(col, finalAlpha);
}
`;

export class VoxelPathTracer {
  private quadGeo: THREE.PlaneGeometry;
  private ptScene: THREE.Scene;
  private denoiseScene: THREE.Scene;
  private displayScene: THREE.Scene;
  private orthoCam: THREE.OrthographicCamera;

  private ptMat: THREE.ShaderMaterial;
  private denoiseMat: THREE.ShaderMaterial;
  private displayMat: THREE.ShaderMaterial;

  private accumRTs: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private denoiseRTs: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private pingPong = 0;

  private voxelAtlasTex: THREE.Data3DTexture | null = null;
  private nodeDataTex: THREE.DataTexture;
  private nodeDataArray: Float32Array;
  private paletteTexA: THREE.DataTexture;
  private paletteTexB: THREE.DataTexture;
  private dummyBackdropTex: THREE.DataTexture;
  private dummyFloatTex: THREE.DataTexture;
  private dummyWhiteTex: THREE.DataTexture;
  private externalGltfBvh: GltfBvhGpuData | null = null;
  private readonly gltfWorldMat = new THREE.Matrix4();

  private packedNodes: PackedNodeMeta[] = [];
  private voxelSignature = '';
  private paletteSignature = '';
  private rtWidth = 2;
  private rtHeight = 2;
  private useHalfFloat = true;

  public sampleCount = 0;
  public frameCounter = 0;
  public targetSamples = 128;

  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpMat2 = new THREE.Matrix4();
  private readonly tmpInvMat = new THREE.Matrix4();
  private readonly tmpNormalMat = new THREE.Matrix3();
  private readonly tmpVec3 = new THREE.Vector3();
  private readonly tmpBoxMin = new THREE.Vector3();
  private readonly tmpBoxMax = new THREE.Vector3();

  constructor(renderer: THREE.WebGLRenderer) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const hasColorFloat =
      renderer.capabilities.isWebGL2 &&
      Boolean(gl.getExtension('EXT_color_buffer_float'));
    const hasFloatLinear = Boolean(gl.getExtension('OES_texture_float_linear'));
    const hasFullFloat = hasColorFloat && hasFloatLinear;
    const hasHalfFloat =
      renderer.capabilities.isWebGL2 &&
      Boolean(hasColorFloat || gl.getExtension('EXT_color_buffer_half_float'));
    this.useHalfFloat = hasHalfFloat;

    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);

    // Default 1x1x1 empty 3D atlas
    const emptyVol = new Uint8Array(1);
    this.voxelAtlasTex = new THREE.Data3DTexture(emptyVol, 1, 1, 1);
    this.voxelAtlasTex.format = THREE.RedFormat;
    this.voxelAtlasTex.type = THREE.UnsignedByteType;
    this.voxelAtlasTex.minFilter = THREE.NearestFilter;
    this.voxelAtlasTex.magFilter = THREE.NearestFilter;
    this.voxelAtlasTex.generateMipmaps = false;
    this.voxelAtlasTex.unpackAlignment = 1;
    this.voxelAtlasTex.needsUpdate = true;

    // 256x1 Palette lookup textures
    this.paletteTexA = new THREE.DataTexture(new Uint8Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.paletteTexA.minFilter = THREE.NearestFilter;
    this.paletteTexA.magFilter = THREE.NearestFilter;
    this.paletteTexA.generateMipmaps = false;
    this.paletteTexA.needsUpdate = true;

    this.paletteTexB = new THREE.DataTexture(new Uint8Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.paletteTexB.minFilter = THREE.NearestFilter;
    this.paletteTexB.magFilter = THREE.NearestFilter;
    this.paletteTexB.generateMipmaps = false;
    this.paletteTexB.needsUpdate = true;

    this.dummyBackdropTex = new THREE.DataTexture(new Uint8Array([17, 19, 23, 255]), 1, 1, THREE.RGBAFormat);
    this.dummyBackdropTex.needsUpdate = true;

    this.dummyFloatTex = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
    this.dummyFloatTex.minFilter = THREE.NearestFilter;
    this.dummyFloatTex.magFilter = THREE.NearestFilter;
    this.dummyFloatTex.generateMipmaps = false;
    this.dummyFloatTex.needsUpdate = true;

    this.dummyWhiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    this.dummyWhiteTex.colorSpace = THREE.SRGBColorSpace;
    this.dummyWhiteTex.needsUpdate = true;

    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: hasFullFloat
        ? THREE.FloatType
        : hasHalfFloat
          ? THREE.HalfFloatType
          : THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    };
    const accumRtOpts: THREE.RenderTargetOptions = {
      ...rtOpts,
      count: 2,
    };
    this.accumRTs = [
      new THREE.WebGLRenderTarget(2, 2, accumRtOpts),
      new THREE.WebGLRenderTarget(2, 2, accumRtOpts),
    ];
    // Guide G-Buffer attachment (normal + signed log-depth) MUST use NearestFilter so edges never interpolate
    for (const rt of this.accumRTs) {
      if (rt.textures[1]) {
        rt.textures[1].minFilter = THREE.NearestFilter;
        rt.textures[1].magFilter = THREE.NearestFilter;
      }
    }
    this.denoiseRTs = [
      new THREE.WebGLRenderTarget(2, 2, rtOpts),
      new THREE.WebGLRenderTarget(2, 2, rtOpts),
    ];

    this.nodeDataArray = new Float32Array(NODE_DATA_TEX_WIDTH * MAX_PT_NODES * 4);
    this.nodeDataTex = new THREE.DataTexture(
      this.nodeDataArray,
      NODE_DATA_TEX_WIDTH,
      MAX_PT_NODES,
      THREE.RGBAFormat,
      THREE.FloatType
    );
    this.nodeDataTex.minFilter = THREE.NearestFilter;
    this.nodeDataTex.magFilter = THREE.NearestFilter;
    this.nodeDataTex.generateMipmaps = false;
    this.nodeDataTex.needsUpdate = true;

    const emPos = Array.from({ length: MAX_PT_EMISSIVE }, () => new THREE.Vector3());
    const emCol = Array.from({ length: MAX_PT_EMISSIVE }, () => new THREE.Vector3());

    this.ptMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: PATHTRACER_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: false,
      uniforms: {
        uPrevAccum: { value: this.accumRTs[0].textures[0] },
        uVoxelAtlas: { value: this.voxelAtlasTex },
        uNodeDataTex: { value: this.nodeDataTex },
        uWorldMin: { value: new THREE.Vector3(-1, -1, -1) },
        uWorldMax: { value: new THREE.Vector3(1, 1, 1) },
        uPaletteA: { value: this.paletteTexA },
        uPaletteB: { value: this.paletteTexB },
        uBackdropTex: { value: this.dummyBackdropTex },
        uHasBackdropTex: { value: 0.0 },
        uResolution: { value: new THREE.Vector2(2, 2) },
        uFrame: { value: 0 },
        uSampleCount: { value: 1 },
        uMaxBounces: { value: 3 },
        uIsOrtho: { value: 0.0 },
        uCamWorld: { value: new THREE.Matrix4() },
        uInvProj: { value: new THREE.Matrix4() },
        uDofEnabled: { value: 0.0 },
        uDofFocus: { value: 48.0 },
        uDofAperture: { value: 0.25 },
        uNodeCount: { value: 0 },
        uEmissiveCount: { value: 0 },
        uEmissivePos: { value: emPos },
        uEmissiveCol: { value: emCol },
        uEmissiveMultiplier: { value: 1.0 },
        uSunDir: { value: new THREE.Vector3(0.5, 0.75, 0.45).normalize() },
        uSunColor: { value: new THREE.Color('#ffffff') },
        uSunIntensity: { value: 1.9 },
        uSunSoftness: { value: 0.095 },
        uEnvIntensity: { value: 0.55 },
        uAmbientIntensity: { value: 0.7 },
        uEdgeDarkness: { value: 0.08 },
        uVoxelGrid: { value: 1.0 },
        uFloorMode: { value: 0 },
        uFloorColor: { value: new THREE.Color('#1a1d24') },
        uFloorRoughness: { value: 0.24 },
        uPedestalStyle: { value: 0 },
        uPedestalRadius: { value: 28.0 },
        uPedestalHeight: { value: 0.0 },
        uPedestalCenter: { value: new THREE.Vector2(0, 0) },
        uFloorOuterRadius: { value: 96.0 },
        uPedestalColor: { value: new THREE.Color('#1e222b') },
        uHdriPreset: { value: 0 },
        uBackdropMode: { value: 0 },
        uBackdropGradStyle: { value: 0 },
        uBackdropColor1: { value: new THREE.Color('#111317') },
        uBackdropColor2: { value: new THREE.Color('#232834') },
        uTransparentBg: { value: 0.0 },
        uFogEnabled: { value: 0.0 },
        uFogDensity: { value: 0.008 },
        uPtExposure: { value: 1.08 },
        // AV-2 uniforms
        uSkySunDir: { value: new THREE.Vector3(0.5, 0.75, 0.45).normalize() },
        uMoonDir: { value: new THREE.Vector3(-0.5, 0.65, -0.45).normalize() },
        uMoonIntensity: { value: 0.0 },
        uCloudCoverage: { value: 0.48 },
        uCloudDensity: { value: 0.68 },
        uAnimTime: { value: 0.0 },
        uVolFogEnabled: { value: 0.0 },
        uVolFogDensity: { value: 0.014 },
        uVolFogAnisotropy: { value: 0.72 },
        uVolFogHeight: { value: 22.0 },
        uVolFogGodRays: { value: 1.4 },
        uVolFogTint: { value: new THREE.Color('#c8def6') },
        uWaterWaves: { value: 1.0 },
        uWaterWaveStrength: { value: 0.42 },
        // AV-3 & AV-4 uniforms
        uTileRect: { value: new THREE.Vector4(0, 0, 1, 1) },
        uFullResolution: { value: new THREE.Vector2(2, 2) },
        uCameraMode: { value: 0 },
        uPanoYaw: { value: 0.0 },
        // Native glTF GPU Triangle-BVH uniforms
        uHasGltf: { value: 0.0 },
        uGltfInvMat: { value: new THREE.Matrix4() },
        uGltfNormalMat: { value: new THREE.Matrix3() },
        uGltfAabbMin: { value: new THREE.Vector3(-1, -1, -1) },
        uGltfAabbMax: { value: new THREE.Vector3(1, 1, 1) },
        uGltfBvhTex: { value: this.dummyFloatTex },
        uGltfTriPosTex: { value: this.dummyFloatTex },
        uGltfTriAttrTex: { value: this.dummyFloatTex },
        uGltfMatTex: { value: this.dummyFloatTex },
        uGltfAlbedoAtlas: { value: this.dummyWhiteTex },
        uGltfEmissiveAtlas: { value: this.dummyWhiteTex },
        uGltfPbrAtlas: { value: this.dummyWhiteTex },
      },
    });

    this.denoiseMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: DENOISE_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: false,
      uniforms: {
        uSourceTex: { value: this.accumRTs[0].textures[0] },
        uGuideTex: { value: this.accumRTs[0].textures[1] },
        uSampleCount: { value: 1 },
        uStepSize: { value: 1.0 },
        uFireflyPass: { value: 1 },
        uInvResolution: { value: new THREE.Vector2(0.5, 0.5) },
        uDenoiseSky: { value: 0.0 },
      },
    });

    this.displayMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: DISPLAY_FRAG,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
      uniforms: {
        uAccumTex: { value: this.denoiseRTs[1].texture },
        uGuideTex: { value: this.accumRTs[0].textures[1] },
        uExposure: { value: 1.08 },
        uSampleCount: { value: 1 },
        uInvResolution: { value: new THREE.Vector2(0.5, 0.5) },
        uTransparentBg: { value: 0.0 },
        uFocusMode: { value: 0 },
        uFocusPoint: { value: new THREE.Vector2(0.5, 0.5) },
        uFocusSize: { value: 0.18 },
        uFocusFeather: { value: 0.22 },
        uFocusBlur: { value: 0.65 },
        uFocusAngle: { value: 0.0 },
        uFocusAspect: { value: 1.35 },
        uTileRect: { value: new THREE.Vector4(0, 0, 1, 1) },
        uFullResolution: { value: new THREE.Vector2(2, 2) },
        uIsPanorama: { value: 0 },
      },
    });

    this.ptScene = new THREE.Scene();
    this.ptScene.add(new THREE.Mesh(this.quadGeo, this.ptMat));

    this.denoiseScene = new THREE.Scene();
    this.denoiseScene.add(new THREE.Mesh(this.quadGeo, this.denoiseMat));

    this.displayScene = new THREE.Scene();
    this.displayScene.add(new THREE.Mesh(this.quadGeo, this.displayMat));
  }

  public resetAccumulation(renderer?: THREE.WebGLRenderer): void {
    this.sampleCount = 0;
    this.pingPong = 0;
    this.ptMat.uniforms.uSampleCount.value = 0;
    this.displayMat.uniforms.uSampleCount.value = 0;
    if (renderer) {
      const prevTarget = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;
      const prevClearColor = new THREE.Color();
      renderer.getClearColor(prevClearColor);
      const prevClearAlpha = renderer.getClearAlpha();
      renderer.autoClear = false;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(this.accumRTs[0]);
      renderer.clear(true, false, false);
      renderer.setRenderTarget(this.accumRTs[1]);
      renderer.clear(true, false, false);
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.autoClear = prevAutoClear;
    }
  }

  public invalidateCache(): void {
    this.voxelSignature = '';
    this.paletteSignature = '';
  }

  public setTileRegion(
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    fullW: number,
    fullH: number,
    cameraMode: 0 | 1 = 0,
    panoYaw = 0
  ): void {
    this.ptMat.uniforms.uTileRect.value.set(u0, v0, u1, v1);
    this.ptMat.uniforms.uFullResolution.value.set(Math.max(2, fullW), Math.max(2, fullH));
    this.ptMat.uniforms.uCameraMode.value = cameraMode;
    this.ptMat.uniforms.uPanoYaw.value = panoYaw;
    this.displayMat.uniforms.uTileRect.value.set(u0, v0, u1, v1);
    this.displayMat.uniforms.uFullResolution.value.set(Math.max(2, fullW), Math.max(2, fullH));
    this.displayMat.uniforms.uIsPanorama.value = cameraMode;
  }

  public resetTileRegion(): void {
    this.ptMat.uniforms.uTileRect.value.set(0, 0, 1, 1);
    this.ptMat.uniforms.uFullResolution.value.set(this.rtWidth, this.rtHeight);
    this.ptMat.uniforms.uCameraMode.value = 0;
    this.ptMat.uniforms.uPanoYaw.value = 0;
    this.displayMat.uniforms.uTileRect.value.set(0, 0, 1, 1);
    this.displayMat.uniforms.uFullResolution.value.set(this.rtWidth, this.rtHeight);
    this.displayMat.uniforms.uIsPanorama.value = 0;
  }

  public resize(width: number, height: number): void {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    if (w === this.rtWidth && h === this.rtHeight) return;
    this.rtWidth = w;
    this.rtHeight = h;
    this.accumRTs[0].setSize(w, h);
    this.accumRTs[1].setSize(w, h);
    this.denoiseRTs[0].setSize(w, h);
    this.denoiseRTs[1].setSize(w, h);
    this.ptMat.uniforms.uResolution.value.set(w, h);
    this.denoiseMat.uniforms.uInvResolution.value.set(1 / w, 1 / h);
    this.displayMat.uniforms.uInvResolution.value.set(1 / w, 1 / h);
    const tr = this.ptMat.uniforms.uTileRect.value as THREE.Vector4;
    if (tr.x === 0 && tr.y === 0 && tr.z === 1 && tr.w === 1) {
      this.ptMat.uniforms.uFullResolution.value.set(w, h);
      this.displayMat.uniforms.uFullResolution.value.set(w, h);
    }
    this.resetAccumulation();
  }

  public syncPalette(palette: PaletteColor[]): boolean {
    let sig = '';
    for (let i = 0; i < Math.min(256, palette.length); i++) {
      const p = palette[i];
      if (!p) continue;
      sig += `${p.r},${p.g},${p.b},${p.roughness},${p.metalness},${p.emissive},${p.opacity ?? 1},${p.materialType || ''}|`;
    }
    if (sig === this.paletteSignature) return false;
    this.paletteSignature = sig;

    const dataA = this.paletteTexA.image.data as Uint8Array;
    const dataB = this.paletteTexB.image.data as Uint8Array;
    dataA.fill(0);
    dataB.fill(0);

    for (let i = 0; i < Math.min(256, palette.length); i++) {
      const p = palette[i];
      if (!p) continue;
      const o = i * 4;
      dataA[o] = Math.max(0, Math.min(255, Math.round(p.r)));
      dataA[o + 1] = Math.max(0, Math.min(255, Math.round(p.g)));
      dataA[o + 2] = Math.max(0, Math.min(255, Math.round(p.b)));
      dataA[o + 3] = Math.max(10, Math.min(255, Math.round((p.roughness ?? 0.55) * 255)));

      const matType =
        p.materialType === 'glass'
          ? 1
          : p.materialType === 'water'
            ? 2
            : p.materialType === 'emissive' || (p.emissive ?? 0) > 0.05
              ? 3
              : 0;
      dataB[o] = Math.max(0, Math.min(255, Math.round((p.metalness ?? 0) * 255)));
      dataB[o + 1] = Math.max(0, Math.min(255, Math.round(Math.min(1, (p.emissive ?? 0) / 4.0) * 255)));
      dataB[o + 2] = Math.max(12, Math.min(255, Math.round((p.opacity ?? 1.0) * 255)));
      dataB[o + 3] = matType;
    }

    this.paletteTexA.needsUpdate = true;
    this.paletteTexB.needsUpdate = true;
    this.resetAccumulation();
    return true;
  }

  public syncSceneVoxels(
    nodes: SceneNode[],
    isolatedNodeId: string | null | undefined,
    renderer: THREE.WebGLRenderer
  ): boolean {
    const visibleNodes = nodes.filter(
      n => !n.isController && n.visible && (!isolatedNodeId || n.id === isolatedNodeId) && n.voxels.length > 0
    );

    const sig = visibleNodes
      .map(
        (n) =>
          `${n.id}:${n.linkedGroupId || ''}:${n.voxelVersion ?? 0}:${n.size.join(',')}:${n.pivot.join(',')}`
      )
      .join(';');
    if (sig === this.voxelSignature) return false;
    this.voxelSignature = sig;

    const gl = renderer.getContext() as WebGL2RenderingContext;
    const maxTex3D = Math.min(512, (gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) as number) || 256);

    interface Candidate {
      node: SceneNode;
      dedupKey: string | null;
      minX: number;
      minY: number;
      minZ: number;
      w: number;
      h: number;
      d: number;
      volume: number;
    }

    // Deduplicate tight-bounds calculation for linked prefab groups
    const boundsByDedup = new Map<
      string,
      { minX: number; minY: number; minZ: number; w: number; h: number; d: number; volume: number } | null
    >();

    const candidates: Candidate[] = [];
    for (const node of visibleNodes) {
      const dedupKey = node.linkedGroupId
        ? `${node.linkedGroupId}:${node.voxelVersion ?? 0}:${node.size.join(',')}`
        : null;
      let b:
        | { minX: number; minY: number; minZ: number; w: number; h: number; d: number; volume: number }
        | null
        | undefined = dedupKey ? boundsByDedup.get(dedupKey) : undefined;

      if (b === undefined) {
        const occ = computeOccupiedVoxelBounds(node.voxels, node.size);
        b = occ
          ? {
              minX: occ.minX,
              minY: occ.minY,
              minZ: occ.minZ,
              w: Math.min(occ.width, maxTex3D),
              h: Math.min(occ.height, maxTex3D),
              d: Math.min(occ.depth, maxTex3D),
              volume: occ.width * occ.height * occ.depth,
            }
          : null;
        if (dedupKey) boundsByDedup.set(dedupKey, b);
      }

      if (!b) continue;
      candidates.push({
        node,
        dedupKey,
        minX: b.minX,
        minY: b.minY,
        minZ: b.minZ,
        w: b.w,
        h: b.h,
        d: b.d,
        volume: b.volume,
      });
    }

    // Prioritize largest occupied volumes if scene exceeds MAX_PT_NODES (128)
    candidates.sort((a, b) => b.volume - a.volume);
    const chosen = candidates.slice(0, MAX_PT_NODES);

    // 3D shelf-packing with Linked-Prefab Atlas Deduplication (cloned city blocks share 1 atlas entry!)
    const packed: PackedNodeMeta[] = [];
    const uniqueAtlasCopies: {
      node: SceneNode;
      tightMin: [number, number, number];
      tightSize: [number, number, number];
      atlasOffset: [number, number, number];
    }[] = [];
    const packedOffsetByDedup = new Map<string, [number, number, number]>();

    let curX = 0;
    let curY = 0;
    let curZ = 0;
    let rowMaxH = 0;
    let sliceMaxD = 0;
    let atlasW = 1;
    let atlasH = 1;
    let atlasD = 1;

    for (const c of chosen) {
      if (c.dedupKey && packedOffsetByDedup.has(c.dedupKey)) {
        const sharedOffset = packedOffsetByDedup.get(c.dedupKey)!;
        packed.push({
          nodeId: c.node.id,
          tightMin: [c.minX, c.minY, c.minZ],
          tightSize: [c.w, c.h, c.d],
          atlasOffset: [...sharedOffset],
          pivot: [...c.node.pivot],
        });
        continue;
      }

      if (curX + c.w > maxTex3D) {
        curX = 0;
        curY += rowMaxH;
        rowMaxH = 0;
      }
      if (curY + c.h > maxTex3D) {
        curX = 0;
        curY = 0;
        curZ += sliceMaxD;
        rowMaxH = 0;
        sliceMaxD = 0;
      }
      if (curZ + c.d > maxTex3D) {
        // Out of 3D atlas capacity
        break;
      }

      const offset: [number, number, number] = [curX, curY, curZ];
      if (c.dedupKey) packedOffsetByDedup.set(c.dedupKey, offset);

      packed.push({
        nodeId: c.node.id,
        tightMin: [c.minX, c.minY, c.minZ],
        tightSize: [c.w, c.h, c.d],
        atlasOffset: offset,
        pivot: [...c.node.pivot],
      });
      uniqueAtlasCopies.push({
        node: c.node,
        tightMin: [c.minX, c.minY, c.minZ],
        tightSize: [c.w, c.h, c.d],
        atlasOffset: offset,
      });

      atlasW = Math.max(atlasW, curX + c.w);
      atlasH = Math.max(atlasH, curY + c.h);
      atlasD = Math.max(atlasD, curZ + c.d);

      curX += c.w;
      rowMaxH = Math.max(rowMaxH, c.h);
      sliceMaxD = Math.max(sliceMaxD, c.d);
    }

    // Copy unique tight sub-volumes into the flat 3D atlas buffer
    const atlasData = new Uint8Array(atlasW * atlasH * atlasD);
    for (const copy of uniqueAtlasCopies) {
      const node = copy.node;
      const [sx, sy] = node.size;
      const [minX, minY, minZ] = copy.tightMin;
      const [tw, th, td] = copy.tightSize;
      const [ox, oy, oz] = copy.atlasOffset;
      const srcXY = sx * sy;
      const dstXY = atlasW * atlasH;

      for (let z = 0; z < td; z++) {
        const srcZBase = (minZ + z) * srcXY;
        const dstZBase = (oz + z) * dstXY;
        for (let y = 0; y < th; y++) {
          const srcRow = srcZBase + (minY + y) * sx + minX;
          const dstRow = dstZBase + (oy + y) * atlasW + ox;
          atlasData.set(node.voxels.subarray(srcRow, srcRow + tw), dstRow);
        }
      }
    }

    this.voxelAtlasTex?.dispose();
    const tex = new THREE.Data3DTexture(atlasData, atlasW, atlasH, atlasD);
    tex.format = THREE.RedFormat;
    tex.type = THREE.UnsignedByteType;
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    this.voxelAtlasTex = tex;
    this.ptMat.uniforms.uVoxelAtlas.value = tex;

    this.packedNodes = packed;

    // Write tightSize & atlasOffset into uNodeDataTex immediately
    const data = this.nodeDataArray;
    for (let i = 0; i < packed.length; i++) {
      const rowBase = i * NODE_DATA_TEX_WIDTH * 4;
      const szBase = rowBase + 7 * 4;
      data[szBase] = packed[i].tightSize[0];
      data[szBase + 1] = packed[i].tightSize[1];
      data[szBase + 2] = packed[i].tightSize[2];
      data[szBase + 3] = 0;
      const offBase = rowBase + 8 * 4;
      data[offBase] = packed[i].atlasOffset[0];
      data[offBase + 1] = packed[i].atlasOffset[1];
      data[offBase + 2] = packed[i].atlasOffset[2];
      data[offBase + 3] = 0;
    }
    this.nodeDataTex.needsUpdate = true;
    this.ptMat.uniforms.uNodeCount.value = packed.length;

    this.resetAccumulation();
    return true;
  }

  public syncNodeTransformsAndLights(
    nodes: SceneNode[],
    nodeGroups: Map<string, THREE.Group>,
    palette: PaletteColor[]
  ): void {
    const data = this.nodeDataArray;
    const emPos = this.ptMat.uniforms.uEmissivePos.value as THREE.Vector3[];
    const emCol = this.ptMat.uniforms.uEmissiveCol.value as THREE.Vector3[];

    const nodeById = new Map<string, SceneNode>();
    nodes.forEach((n) => nodeById.set(n.id, n));

    let emCount = 0;
    let worldMinX = Infinity;
    let worldMinY = Infinity;
    let worldMinZ = Infinity;
    let worldMaxX = -Infinity;
    let worldMaxY = -Infinity;
    let worldMaxZ = -Infinity;

    for (let i = 0; i < this.packedNodes.length; i++) {
      const meta = this.packedNodes[i];
      const grp = nodeGroups.get(meta.nodeId);
      const rowBase = i * NODE_DATA_TEX_WIDTH * 4;

      if (grp) {
        grp.updateMatrixWorld(true);
        // Tight local voxel space [0..tw, 0..th, 0..td] sits at (tightMin - pivot) in node group space
        this.tmpMat2.makeTranslation(
          meta.tightMin[0] - meta.pivot[0],
          meta.tightMin[1] - meta.pivot[1],
          meta.tightMin[2] - meta.pivot[2]
        );
        this.tmpMat.multiplyMatrices(grp.matrixWorld, this.tmpMat2);
        this.tmpInvMat.copy(this.tmpMat).invert();
        this.tmpNormalMat.setFromMatrix4(this.tmpMat);

        // Compute tight world-space AABB of the 8 corners of [0..tw, 0..th, 0..td]
        const [tw, th, td] = meta.tightSize;
        this.tmpBoxMin.set(Infinity, Infinity, Infinity);
        this.tmpBoxMax.set(-Infinity, -Infinity, -Infinity);
        for (let cx = 0; cx <= 1; cx++) {
          for (let cy = 0; cy <= 1; cy++) {
            for (let cz = 0; cz <= 1; cz++) {
              this.tmpVec3.set(cx * tw, cy * th, cz * td).applyMatrix4(this.tmpMat);
              this.tmpBoxMin.min(this.tmpVec3);
              this.tmpBoxMax.max(this.tmpVec3);
            }
          }
        }
        // Slight epsilon padding for floating-point ray stability
        this.tmpBoxMin.addScalar(-0.05);
        this.tmpBoxMax.addScalar(0.05);

        if (this.tmpBoxMin.x < worldMinX) worldMinX = this.tmpBoxMin.x;
        if (this.tmpBoxMin.y < worldMinY) worldMinY = this.tmpBoxMin.y;
        if (this.tmpBoxMin.z < worldMinZ) worldMinZ = this.tmpBoxMin.z;
        if (this.tmpBoxMax.x > worldMaxX) worldMaxX = this.tmpBoxMax.x;
        if (this.tmpBoxMax.y > worldMaxY) worldMaxY = this.tmpBoxMax.y;
        if (this.tmpBoxMax.z > worldMaxZ) worldMaxZ = this.tmpBoxMax.z;

        // Pack invMat (16 floats -> cols 0..3)
        const ie = this.tmpInvMat.elements;
        for (let k = 0; k < 16; k++) {
          data[rowBase + k] = ie[k];
        }
        // Pack normalMat (9 floats -> cols 4..6 as 3 vec4s)
        const ne = this.tmpNormalMat.elements;
        const nBase = rowBase + 4 * 4;
        data[nBase] = ne[0]; data[nBase + 1] = ne[1]; data[nBase + 2] = ne[2]; data[nBase + 3] = 0;
        data[nBase + 4] = ne[3]; data[nBase + 5] = ne[4]; data[nBase + 6] = ne[5]; data[nBase + 7] = 0;
        data[nBase + 8] = ne[6]; data[nBase + 9] = ne[7]; data[nBase + 10] = ne[8]; data[nBase + 11] = 0;

        // Pack worldAabbMin (col 9) & worldAabbMax (col 10)
        const minBase = rowBase + 9 * 4;
        data[minBase] = this.tmpBoxMin.x;
        data[minBase + 1] = this.tmpBoxMin.y;
        data[minBase + 2] = this.tmpBoxMin.z;
        data[minBase + 3] = 0;
        const maxBase = rowBase + 10 * 4;
        data[maxBase] = this.tmpBoxMax.x;
        data[maxBase + 1] = this.tmpBoxMax.y;
        data[maxBase + 2] = this.tmpBoxMax.z;
        data[maxBase + 3] = 0;

        // Extract up to 1 dominant emissive light cluster per node (capped at MAX_PT_EMISSIVE)
        if (emCount < MAX_PT_EMISSIVE) {
          const node = nodeById.get(meta.nodeId);
          if (node) {
            let sumX = 0;
            let sumY = 0;
            let sumZ = 0;
            let sumR = 0;
            let sumG = 0;
            let sumB = 0;
            let count = 0;
            const [sx, sy, sz] = node.size;
            const xy = sx * sy;
            const vox = node.voxels;
            const stride = vox.length > 65536 ? 2 : 1;
            for (let z = 0; z < sz; z += stride) {
              const zBase = z * xy;
              for (let y = 0; y < sy; y += stride) {
                const row = zBase + y * sx;
                for (let x = 0; x < sx; x += stride) {
                  const cIdx = vox[row + x];
                  if (cIdx === 0) continue;
                  const p = palette[cIdx];
                  if (!p) continue;
                  const power = p.emissive ?? 0;
                  if (power <= 0.01) continue;
                  sumX += x + 0.5 - meta.pivot[0];
                  sumY += y + 0.5 - meta.pivot[1];
                  sumZ += z + 0.5 - meta.pivot[2];
                  sumR += Math.pow(p.r / 255, 2.2) * power;
                  sumG += Math.pow(p.g / 255, 2.2) * power;
                  sumB += Math.pow(p.b / 255, 2.2) * power;
                  count++;
                }
              }
            }
            if (count > 0) {
              this.tmpVec3.set(sumX / count, sumY / count, sumZ / count).applyMatrix4(grp.matrixWorld);
              emPos[emCount].copy(this.tmpVec3);
              const boost = Math.min(8.5, Math.sqrt(count) * 0.72);
              emCol[emCount].set(
                (sumR / count) * boost,
                (sumG / count) * boost,
                (sumB / count) * boost
              );
              emCount++;
            }
          }
        }
      } else {
        // Fallback identity + empty AABB
        for (let k = 0; k < 16; k++) data[rowBase + k] = k % 5 === 0 ? 1 : 0;
        const minBase = rowBase + 9 * 4;
        data[minBase] = 1e6; data[minBase + 1] = 1e6; data[minBase + 2] = 1e6;
        const maxBase = rowBase + 10 * 4;
        data[maxBase] = -1e6; data[maxBase + 1] = -1e6; data[maxBase + 2] = -1e6;
      }
    }

    if (Number.isFinite(worldMinX)) {
      this.ptMat.uniforms.uWorldMin.value.set(worldMinX, worldMinY, worldMinZ);
      this.ptMat.uniforms.uWorldMax.value.set(worldMaxX, worldMaxY, worldMaxZ);
    } else {
      this.ptMat.uniforms.uWorldMin.value.set(-1, -1, -1);
      this.ptMat.uniforms.uWorldMax.value.set(1, 1, 1);
    }

    // Append Native glTF emissive lights into NEE pool so glowing glTF accents illuminate the stage
    if (this.externalGltfBvh && this.externalGltfBvh.emissiveLights.length > 0 && emCount < MAX_PT_EMISSIVE) {
      for (const glLight of this.externalGltfBvh.emissiveLights) {
        if (emCount >= MAX_PT_EMISSIVE) break;
        this.tmpVec3.set(glLight.localPos[0], glLight.localPos[1], glLight.localPos[2]).applyMatrix4(this.gltfWorldMat);
        emPos[emCount].copy(this.tmpVec3);
        emCol[emCount].set(glLight.color[0], glLight.color[1], glLight.color[2]);
        emCount++;
      }
    }

    this.nodeDataTex.needsUpdate = true;
    this.ptMat.uniforms.uEmissiveCount.value = emCount;
  }

  public setGltfBvh(bvh: GltfBvhGpuData | null): void {
    if (this.externalGltfBvh === bvh) return;
    this.externalGltfBvh = bvh;
    const u = this.ptMat.uniforms;
    if (bvh && bvh.triangleCount > 0) {
      u.uHasGltf.value = 1.0;
      u.uGltfAabbMin.value.set(bvh.localMin[0], bvh.localMin[1], bvh.localMin[2]);
      u.uGltfAabbMax.value.set(bvh.localMax[0], bvh.localMax[1], bvh.localMax[2]);
      u.uGltfBvhTex.value = bvh.bvhNodesTex;
      u.uGltfTriPosTex.value = bvh.triPosTex;
      u.uGltfTriAttrTex.value = bvh.triAttrTex;
      u.uGltfMatTex.value = bvh.matDataTex;
      u.uGltfAlbedoAtlas.value = bvh.albedoAtlasTex;
      u.uGltfEmissiveAtlas.value = bvh.emissiveAtlasTex;
      u.uGltfPbrAtlas.value = bvh.pbrAtlasTex;
    } else {
      u.uHasGltf.value = 0.0;
      u.uGltfAabbMin.value.set(-1, -1, -1);
      u.uGltfAabbMax.value.set(1, 1, 1);
      u.uGltfBvhTex.value = this.dummyFloatTex;
      u.uGltfTriPosTex.value = this.dummyFloatTex;
      u.uGltfTriAttrTex.value = this.dummyFloatTex;
      u.uGltfMatTex.value = this.dummyFloatTex;
      u.uGltfAlbedoAtlas.value = this.dummyWhiteTex;
      u.uGltfEmissiveAtlas.value = this.dummyWhiteTex;
      u.uGltfPbrAtlas.value = this.dummyWhiteTex;
    }
    this.resetAccumulation();
  }

  public syncGltfTransform(mountObj: THREE.Object3D | null): void {
    const u = this.ptMat.uniforms;
    if (!mountObj || !this.externalGltfBvh) {
      this.gltfWorldMat.identity();
      u.uGltfInvMat.value.identity();
      u.uGltfNormalMat.value.identity();
      return;
    }
    mountObj.updateMatrixWorld(true);
    this.gltfWorldMat.copy(mountObj.matrixWorld);
    this.tmpInvMat.copy(mountObj.matrixWorld).invert();
    u.uGltfInvMat.value.copy(this.tmpInvMat);
    this.tmpNormalMat.getNormalMatrix(mountObj.matrixWorld);
    u.uGltfNormalMat.value.copy(this.tmpNormalMat);
  }

  public syncSettings(
    renderSettings: RenderSettings,
    camera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
    backdropTex: THREE.Texture | null,
    transparentBg = false,
    sceneRadius = 28,
    pedestalCenter: [number, number] = [0, 0],
    animTime = 0
  ): void {
    const u = this.ptMat.uniforms;

    camera.updateMatrixWorld(true);
    u.uIsOrtho.value = camera instanceof THREE.OrthographicCamera ? 1.0 : 0.0;
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uInvProj.value.copy(camera.projectionMatrixInverse);

    const atmo = evaluateAtmosphereState(renderSettings);
    u.uSunDir.value.copy(atmo.activeLightDir);
    u.uSkySunDir.value.copy(atmo.trueSunDir);
    u.uMoonDir.value.copy(atmo.moonDir);
    u.uMoonIntensity.value = atmo.moonIntensity;

    // Three.js ColorManagement already decodes CSS hex strings to Linear-sRGB on .set()
    u.uSunColor.value.set(atmo.activeLightColorHex);
    u.uSunIntensity.value = (renderSettings.keyLightIntensity ?? 1.9) * atmo.activeLightIntensityScale;
    u.uSunSoftness.value = THREE.MathUtils.degToRad(renderSettings.ptSunSoftness ?? 5.5);
    u.uEnvIntensity.value = renderSettings.envIntensity ?? 0.55;
    u.uAmbientIntensity.value = renderSettings.ambientIntensity ?? 0.7;
    u.uEmissiveMultiplier.value = Math.max(0, renderSettings.emissiveMultiplier ?? 1.0);
    u.uVoxelGrid.value = renderSettings.voxelGrid ? 1.0 : 0.0;
    u.uEdgeDarkness.value = renderSettings.edgeDarkness ?? 0.08;

    const quality = renderSettings.ptQuality || 'balanced';
    const defaultBounces = quality === 'fast' ? 2 : quality === 'ultra' ? 4 : 3;
    u.uMaxBounces.value = Math.max(1, Math.min(4, renderSettings.ptBounces ?? defaultBounces));
    this.targetSamples = quality === 'fast' ? 64 : quality === 'ultra' ? 256 : 128;

    u.uDofEnabled.value = renderSettings.dofEnabled ? 1.0 : 0.0;
    u.uDofFocus.value = renderSettings.dofFocus ?? 48;
    u.uDofAperture.value = renderSettings.dofAperture ?? 0.25;

    const floorMode = renderSettings.studioFloorMode || 'matte';
    // On Alpha PNG cutout, hide solid matte/reflective floor disc so only voxel subject (+ optional shadow catcher) exports
    u.uFloorMode.value = transparentBg
      ? (floorMode === 'shadow' ? 2 : 3)
      : (floorMode === 'matte' ? 0 : floorMode === 'reflective' ? 1 : floorMode === 'shadow' ? 2 : 3);
    u.uFloorColor.value.set(renderSettings.studioFloorColor || '#1a1d24');
    u.uFloorRoughness.value = renderSettings.studioFloorRoughness ?? 0.24;

    const pedStyle = renderSettings.studioPedestal || 'none';
    const pedDims = computePedestalDimensions(pedStyle, sceneRadius);
    u.uPedestalStyle.value = pedestalStyleToIndex(pedStyle);
    u.uPedestalRadius.value = pedDims.radius;
    u.uPedestalHeight.value = pedDims.height;
    u.uPedestalCenter.value.set(pedestalCenter[0] || 0, pedestalCenter[1] || 0);
    u.uFloorOuterRadius.value = Math.max(96, sceneRadius * 3.1);
    u.uPedestalColor.value.set(renderSettings.studioPedestalColor || '#1e222b');
    u.uHdriPreset.value = hdriPresetToIndex(renderSettings.studioHdriPreset);

    const bMode = renderSettings.backdropMode || 'solid';
    u.uBackdropMode.value = bMode === 'sky' ? 3 : bMode === 'image' ? 2 : bMode === 'gradient' ? 1 : 0;
    u.uBackdropGradStyle.value = (renderSettings.backdropGradientStyle || 'vertical') === 'radial' ? 1 : 0;
    u.uBackdropColor1.value.set(renderSettings.backdropColor || '#111317');
    u.uBackdropColor2.value.set(renderSettings.backdropColor2 || '#232834');
    u.uTransparentBg.value = transparentBg ? 1.0 : 0.0;

    if (bMode === 'image' && backdropTex) {
      u.uBackdropTex.value = backdropTex;
      u.uHasBackdropTex.value = 1.0;
    } else {
      u.uBackdropTex.value = this.dummyBackdropTex;
      u.uHasBackdropTex.value = 0.0;
    }

    u.uFogEnabled.value = renderSettings.fogEnabled ? 1.0 : 0.0;
    u.uFogDensity.value = renderSettings.fogDensity ?? 0.008;
    u.uPtExposure.value = renderSettings.ptExposure ?? 1.08;

    // AV-2 Atmosphere, Volumetric Fog & Water Waves
    const volOn = Boolean(renderSettings.volumetricFog);
    u.uVolFogEnabled.value = volOn ? 1.0 : 0.0;
    u.uVolFogDensity.value = renderSettings.volFogDensity ?? 0.014;
    u.uVolFogAnisotropy.value = renderSettings.volFogAnisotropy ?? 0.72;
    u.uVolFogHeight.value = renderSettings.volFogHeight ?? 22;
    u.uVolFogGodRays.value = renderSettings.volFogGodRays ?? 1.4;
    u.uVolFogTint.value.set(renderSettings.volFogColor || '#c8def6');
    u.uCloudCoverage.value = renderSettings.skyCloudCoverage ?? 0.48;
    u.uCloudDensity.value = renderSettings.skyCloudDensity ?? 0.68;
    u.uAnimTime.value = animTime;
    u.uWaterWaves.value = renderSettings.waterWaves !== false ? 1.0 : 0.0;
    u.uWaterWaveStrength.value = renderSettings.waterWaveStrength ?? 0.42;
    this.denoiseMat.uniforms.uDenoiseSky.value = volOn && !transparentBg ? 1.0 : 0.0;

    const du = this.displayMat.uniforms;
    du.uExposure.value = renderSettings.ptExposure ?? 1.08;
    du.uTransparentBg.value = transparentBg ? 1.0 : 0.0;
    const fMode = renderSettings.focusMode || 'off';
    du.uFocusMode.value = fMode === 'circle' ? 1 : fMode === 'box' ? 2 : fMode === 'tiltshift' ? 3 : 0;
    const fp = renderSettings.focusPoint || [0.5, 0.5];
    du.uFocusPoint.value.set(fp[0], 1.0 - fp[1]);
    du.uFocusSize.value = renderSettings.focusSize ?? 0.18;
    du.uFocusFeather.value = renderSettings.focusFeather ?? 0.22;
    du.uFocusBlur.value = renderSettings.focusBlur ?? 0.65;
    du.uFocusAngle.value = THREE.MathUtils.degToRad(renderSettings.focusAngle ?? 0);
    du.uFocusAspect.value = renderSettings.focusAspect ?? 1.35;
  }

  public renderSample(renderer: THREE.WebGLRenderer, displayToScreen = true): PathTracerStatus {
    const readRT = this.accumRTs[this.pingPong];
    const writeRT = this.accumRTs[1 - this.pingPong];

    if (this.sampleCount < this.targetSamples) {
      this.sampleCount++;
      this.frameCounter++;

      this.ptMat.uniforms.uPrevAccum.value = readRT.textures[0];
      this.ptMat.uniforms.uSampleCount.value = this.sampleCount;
      this.ptMat.uniforms.uFrame.value = this.frameCounter;

      const prevTarget = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(writeRT);
      renderer.render(this.ptScene, this.orthoCam);
      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = prevAutoClear;

      this.pingPong = 1 - this.pingPong;
    }

    if (displayToScreen) {
      this.displayToCanvas(renderer);
    }

    return {
      samples: this.sampleCount,
      targetSamples: this.targetSamples,
      converged: this.sampleCount >= this.targetSamples,
    };
  }

  public displayToCanvas(renderer: THREE.WebGLRenderer): void {
    const activeRT = this.accumRTs[this.pingPong];
    const colorTex = activeRT.textures[0];
    const guideTex = activeRT.textures[1];

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevClearColor = new THREE.Color();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    // Geometry-Guided Multi-Scale À-Trous Wavelet Denoiser (Normal + Signed Depth + Color edge-stopping)
    renderer.autoClear = false;
    this.denoiseMat.uniforms.uSampleCount.value = this.sampleCount;
    this.denoiseMat.uniforms.uGuideTex.value = guideTex;

    // Pass 0 -> denoiseRTs[0] (Firefly suppression + stride 1)
    this.denoiseMat.uniforms.uSourceTex.value = colorTex;
    this.denoiseMat.uniforms.uStepSize.value = 1.0;
    this.denoiseMat.uniforms.uFireflyPass.value = 1;
    renderer.setRenderTarget(this.denoiseRTs[0]);
    renderer.render(this.denoiseScene, this.orthoCam);

    // Pass 1 -> denoiseRTs[1] (stride 2; auto-bypassed on converged voxels to preserve 100% micro-detail)
    this.denoiseMat.uniforms.uSourceTex.value = this.denoiseRTs[0].texture;
    this.denoiseMat.uniforms.uStepSize.value = 2.0;
    this.denoiseMat.uniforms.uFireflyPass.value = 0;
    renderer.setRenderTarget(this.denoiseRTs[1]);
    renderer.render(this.denoiseScene, this.orthoCam);

    // Final Pass 2 (stride 4 floor polish + ACES Filmic Tone Mapping + sRGB) -> Canvas
    this.displayMat.uniforms.uAccumTex.value = this.denoiseRTs[1].texture;
    this.displayMat.uniforms.uGuideTex.value = guideTex;
    this.displayMat.uniforms.uSampleCount.value = this.sampleCount;
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.displayScene, this.orthoCam);

    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevTarget);
  }

  public dispose(): void {
    this.quadGeo.dispose();
    this.ptMat.dispose();
    this.denoiseMat.dispose();
    this.displayMat.dispose();
    this.accumRTs[0].dispose();
    this.accumRTs[1].dispose();
    this.denoiseRTs[0].dispose();
    this.denoiseRTs[1].dispose();
    this.voxelAtlasTex?.dispose();
    this.nodeDataTex.dispose();
    this.paletteTexA.dispose();
    this.paletteTexB.dispose();
    this.dummyBackdropTex.dispose();
    this.dummyFloatTex.dispose();
    this.dummyWhiteTex.dispose();
  }
}
