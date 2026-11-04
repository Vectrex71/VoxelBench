/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

export interface VoxelMaterialOptions {
  gridEnabled?: boolean;
  gridDarkness?: number;
  studsEnabled?: boolean;
  roughness?: number;
  metalness?: number;
}

export function createVoxelMaterial(options: VoxelMaterialOptions = {}): THREE.MeshStandardMaterial {
  const {
    gridEnabled = true,
    gridDarkness = 0.4,
    studsEnabled = false,
    roughness = 0.6,
    metalness = 0.1,
  } = options;

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness,
    metalness,
  });

  const uniforms = {
    uGridEnabled: { value: gridEnabled ? 1.0 : 0.0 },
    uGridDarkness: { value: gridDarkness },
    uStudsEnabled: { value: studsEnabled ? 1.0 : 0.0 },
  };

  material.userData = { voxelUniforms: uniforms };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGridEnabled = uniforms.uGridEnabled;
    shader.uniforms.uGridDarkness = uniforms.uGridDarkness;
    shader.uniforms.uStudsEnabled = uniforms.uStudsEnabled;

    // Vertex Shader: pass vVoxelUv and vVoxelNormal
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_pars_vertex>',
      `#include <uv_pars_vertex>
      varying vec2 vVoxelUv;
      varying vec3 vVoxelNormal;`
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      vVoxelUv = uv;
      vVoxelNormal = normal;`
    );

    // Fragment Shader: parse 1x1 block seams
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <uv_pars_fragment>',
      `#include <uv_pars_fragment>
      varying vec2 vVoxelUv;
      varying vec3 vVoxelNormal;
      uniform float uGridEnabled;
      uniform float uGridDarkness;
      uniform float uStudsEnabled;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      
      if (uGridEnabled > 0.5) {
        // Fract maps to [0, 1] for every 1x1 voxel cube face
        vec2 localUv = fract(vVoxelUv);
        
        // Distance to 1x1 voxel cube edge
        vec2 dist = min(localUv, vec2(1.0) - localUv);
        float edgeDist = min(dist.x, dist.y);
        
        // Screen-space antialiased block seam
        vec2 dUv = fwidth(vVoxelUv);
        vec2 screenDist = dist / max(dUv, vec2(0.001));
        float minScreenDist = min(screenDist.x, screenDist.y);
        float seam = 1.0 - clamp(minScreenDist - 0.25, 0.0, 1.0);
        
        // UV edge softness for close-up view
        float uvSeam = 1.0 - smoothstep(0.02, 0.08, edgeDist);
        float combinedSeam = max(seam, uvSeam * 0.8);
        
        // Distinct dark grooves outlining every 1x1 voxel cube
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.04, 0.07), combinedSeam * clamp(uGridDarkness * 1.5, 0.0, 0.95));
        
        // Lego-style studs on top-facing faces (+Y)
        if (uStudsEnabled > 0.5 && vVoxelNormal.y > 0.7) {
          vec2 centerDist = localUv - vec2(0.5);
          float r = length(centerDist);
          float studTop = 1.0 - smoothstep(0.24, 0.27, r);
          float studRim = smoothstep(0.29, 0.26, r) * (1.0 - smoothstep(0.23, 0.26, r));
          diffuseColor.rgb += vec3(studTop * 0.14 + studRim * 0.28);
        }
      }`
    );
  };

  return material;
}
