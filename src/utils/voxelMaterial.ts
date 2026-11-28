/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

export interface VoxelMaterialOptions {
  gridEnabled?: boolean;
  gridDarkness?: number;
  studsEnabled?: boolean;
  aoIntensity?: number;
  emissiveMultiplier?: number;
  isSoftwareGl?: boolean;
}

/**
 * Opaque PBR Voxel Material:
 * Reads per-vertex `aPbr` attribute: vec4(roughness, metalness, emissive, aoNorm)
 * so every palette color renders with authentic roughness, metallic reflection,
 * selective HDR emissive bloom radiance, and live GPU Voxel Ambient Occlusion.
 */
export function createVoxelMaterial(options: VoxelMaterialOptions = {}): THREE.MeshStandardMaterial {
  const {
    gridEnabled = true,
    gridDarkness = 0.4,
    studsEnabled = false,
    aoIntensity = 0.65,
    emissiveMultiplier = 1.0,
  } = options;

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1.0, // Multiplied in shader by aPbr.x
    metalness: 1.0, // Multiplied in shader by aPbr.y
    envMapIntensity: 1.15,
  });

  const uniforms = {
    uGridEnabled: { value: gridEnabled ? 1.0 : 0.0 },
    uGridDarkness: { value: gridDarkness },
    uStudsEnabled: { value: studsEnabled ? 1.0 : 0.0 },
    uAoIntensity: { value: aoIntensity },
    uEmissiveMultiplier: { value: emissiveMultiplier },
  };

  material.userData = { voxelUniforms: uniforms };
  material.customProgramCacheKey = () => 'voxelbench-opaque-pbr-v4';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGridEnabled = uniforms.uGridEnabled;
    shader.uniforms.uGridDarkness = uniforms.uGridDarkness;
    shader.uniforms.uStudsEnabled = uniforms.uStudsEnabled;
    shader.uniforms.uAoIntensity = uniforms.uAoIntensity;
    shader.uniforms.uEmissiveMultiplier = uniforms.uEmissiveMultiplier;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_pars_vertex>',
      `#include <uv_pars_vertex>
      attribute vec4 aPbr;
      varying vec2 vVoxelUv;
      varying vec3 vVoxelNormal;
      varying vec4 vPbr;`
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      vVoxelUv = uv;
      vVoxelNormal = normal;
      vPbr = aPbr;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <uv_pars_fragment>',
      `#include <uv_pars_fragment>
      varying vec2 vVoxelUv;
      varying vec3 vVoxelNormal;
      varying vec4 vPbr;
      uniform float uGridEnabled;
      uniform float uGridDarkness;
      uniform float uStudsEnabled;
      uniform float uAoIntensity;
      uniform float uEmissiveMultiplier;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>

      // Real-time MagicaVoxel-style Per-Vertex Voxel Ambient Occlusion
      {
        float rawAo = clamp(vPbr.w, 0.0, 1.0);
        float shapedAo = mix(0.22, 1.0, pow(rawAo, 0.72));
        float emissiveProtect = 1.0 - clamp(vPbr.z * 0.85, 0.0, 1.0);
        float aoFactor = mix(1.0, shapedAo, clamp(uAoIntensity, 0.0, 1.0) * emissiveProtect);
        diffuseColor.rgb *= aoFactor;
      }

      if (uGridEnabled > 0.5) {
        vec2 localUv = fract(vVoxelUv);
        vec2 dist = min(localUv, vec2(1.0) - localUv);
        float edgeDist = min(dist.x, dist.y);

        vec2 dUv = fwidth(vVoxelUv);
        vec2 screenDist = dist / max(dUv, vec2(0.001));
        float minScreenDist = min(screenDist.x, screenDist.y);
        float seam = 1.0 - clamp(minScreenDist - 0.25, 0.0, 1.0);

        float uvSeam = 1.0 - smoothstep(0.02, 0.075, edgeDist);
        float combinedSeam = max(seam, uvSeam * 0.78);

        // Keep emissive glowing voxels slightly cleaner on seams
        float seamAttenuation = mix(1.0, 0.25, clamp(vPbr.z, 0.0, 1.0));
        diffuseColor.rgb = mix(
          diffuseColor.rgb,
          vec3(0.015, 0.02, 0.028),
          combinedSeam * clamp(uGridDarkness * 1.45, 0.0, 0.92) * seamAttenuation
        );

        if (uStudsEnabled > 0.5 && vVoxelNormal.y > 0.7) {
          vec2 centerDist = localUv - vec2(0.5);
          float r = length(centerDist);
          float studTop = 1.0 - smoothstep(0.24, 0.27, r);
          float studRim = smoothstep(0.29, 0.26, r) * (1.0 - smoothstep(0.23, 0.26, r));
          diffuseColor.rgb += vec3(studTop * 0.12 + studRim * 0.22);
        }
      }`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      roughnessFactor = clamp(vPbr.x, 0.05, 1.0);`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
      metalnessFactor = clamp(vPbr.y, 0.0, 1.0);`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      if (vPbr.z > 0.01) {
        totalEmissiveRadiance += diffuseColor.rgb * (vPbr.z * 1.15 * max(0.0, uEmissiveMultiplier));
      }`
    );
  };

  return material;
}

/**
 * Physical Glass & Animated Water Voxel Material:
 * Reads `aPbr` as vec4(roughness, opacity, ior, isWater)
 * - Glass: Crisp physical specular reflection, refraction/transmission, tinted transparency
 * - Water: Animated surface wave ripples, gentle water caustic highlight shimmer, depth transparency
 */
export function createVoxelFluidMaterial(options: VoxelMaterialOptions = {}): THREE.MeshPhysicalMaterial {
  const {
    gridEnabled = true,
    gridDarkness = 0.25,
    isSoftwareGl = false,
  } = options;

  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 1.0,
    roughness: 0.06,
    metalness: 0.0,
    ior: 1.42,
    reflectivity: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.5,
    transmission: isSoftwareGl ? 0.0 : 0.48,
    thickness: 1.4,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const uniforms = {
    uTime: { value: 0.0 },
    uGridEnabled: { value: gridEnabled ? 1.0 : 0.0 },
    uGridDarkness: { value: gridDarkness },
  };

  material.userData = { fluidUniforms: uniforms };
  material.customProgramCacheKey = () => `voxelbench-fluid-pbr-v2-${isSoftwareGl ? 'sw' : 'hw'}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uGridEnabled = uniforms.uGridEnabled;
    shader.uniforms.uGridDarkness = uniforms.uGridDarkness;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_pars_vertex>',
      `#include <uv_pars_vertex>
      attribute vec4 aPbr;
      varying vec2 vVoxelUv;
      varying vec3 vVoxelNormal;
      varying vec3 vFluidLocalPos;
      varying vec4 vFluid;`
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      vVoxelUv = uv;
      vVoxelNormal = normal;
      vFluidLocalPos = position;
      vFluid = aPbr;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <uv_pars_fragment>',
      `#include <uv_pars_fragment>
      varying vec2 vVoxelUv;
      varying vec3 vVoxelNormal;
      varying vec3 vFluidLocalPos;
      varying vec4 vFluid;
      uniform float uTime;
      uniform float uGridEnabled;
      uniform float uGridDarkness;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>

      // vFluid = (roughness, opacity, ior, isWater)
      float baseOpacity = clamp(vFluid.y, 0.12, 0.96);
      float isWater = vFluid.w;

      if (isWater > 0.5) {
        // Animated subtle surface ripples & caustic glint on Water voxels
        float w1 = sin(vFluidLocalPos.x * 3.1 + uTime * 2.4 + vFluidLocalPos.z * 1.9);
        float w2 = cos(vFluidLocalPos.z * 2.7 - uTime * 1.9 + vFluidLocalPos.y * 2.2);
        float ripple = (w1 * w2) * 0.5 + 0.5;

        // Top surfaces get gentle sun glint ripples; vertical waterfalls get streaming foam streaks
        if (abs(vVoxelNormal.y) > 0.7) {
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.25 + vec3(0.08, 0.16, 0.22), ripple * 0.35);
        } else {
          float stream = sin(vFluidLocalPos.y * 3.8 + uTime * 5.2 + vFluidLocalPos.x * 2.0) * 0.5 + 0.5;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb + vec3(0.14, 0.22, 0.28), stream * 0.32);
        }
        diffuseColor.a = clamp(baseOpacity + ripple * 0.08, 0.2, 0.94);
      } else {
        // Refractive Glass voxels: crisp glass seam lines and clean translucent tint
        if (uGridEnabled > 0.5) {
          vec2 localUv = fract(vVoxelUv);
          vec2 dist = min(localUv, vec2(1.0) - localUv);
          float edgeDist = min(dist.x, dist.y);
          float edgeHighlight = 1.0 - smoothstep(0.01, 0.05, edgeDist);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb + vec3(0.25), edgeHighlight * clamp(uGridDarkness, 0.0, 0.6));
        }
        diffuseColor.a = baseOpacity;
      }`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      float rBase = clamp(vFluid.x, 0.02, 0.85);
      if (vFluid.w > 0.5) {
        float wSparkle = sin(vFluidLocalPos.x * 4.0 + uTime * 2.8) * cos(vFluidLocalPos.z * 4.0 - uTime * 2.1);
        rBase = clamp(rBase + wSparkle * 0.03, 0.02, 0.35);
      }
      roughnessFactor = rBase;`
    );
  };

  return material;
}
