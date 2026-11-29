# VoxelBench

**A cross-platform, local-first WebGL2 Voxel Workstation for sculpting, PBR painting, skeletal animation, and GPU Global Illumination path tracing — right in your browser or as an installable PWA.**

![VoxelBench Workstation](public/Screenshot.jpg)

**Try it here:** [VoxelBench](https://Voxelbench.syn-labs.app)


## Highlights

VoxelBench brings a complete pure-voxel creation pipeline to **Windows, macOS, Linux, and ChromeOS (Chromebooks)** with zero native binaries, zero cloud lock-in, and full offline PWA support.

### 1. Edit & Sculpt
- **6 Sculpting Tools:** Voxel (`B`), Terrain (`T`), Box (`R`), Sphere (`S`), Line (`L`), and Face Extrude (`X`).
- **Precision Modeling:** Live X / Y / Z Symmetry, 2D Slice Layer editing for hollow interiors, 2D Blueprint reference planes (Front / Side / Top), and real-world metric scale rulers (`32 vx/m`, `16 vx/m`, `10 vx/m`, `1 vx/m`, or custom).
- **Selections, Stamps & Booleans:** Box (`V`), Magic Wand (`G`), Color Select (`C`), 3D Copy/Cut/Paste (`Ctrl+C/X/V`), Move/Rotate Gizmo (`W/E/Q`), reusable Voxel Stamps, and Boolean operations (Union, Subtract, Intersect).
- **Scene Outliner & World Builder:** Hierarchical multi-part scenes, drag-and-drop parenting, part isolation (`I`), linked mirror duplicates, array cloning, procedural generators (trees, rocks, clouds, roads, facades), and a built-in kitbash library.

<img width="1919" height="1026" alt="Screenshot 2026-11-29 17 22 18" src="https://github.com/user-attachments/assets/00d5004f-a214-43b4-a9d3-2509d2de3e3e" />

### 2. Surface Paint & Physical PBR Materials
- **Surface Tools:** Surface Brush, Flood Fill, Color Replace, Eyedropper, and an **Auto-Biome Painter** (procedural grass, rock, snow, desert, and moss gradients by slope & height).
- **Physical Materials (`Matter`):** Assign **Matte**, **Metal**, **Glass**, **Emissive (Glow)**, or **Animated Water** to any of the 256 palette slots with per-material Roughness, Metalness, Emission Strength, IOR, and Transparency.

### 3. Rigging, Keyframe Animation & Multi-Cam Director
- **Articulated Voxel Rigs:** Set joint pivot points per part, build parent-child bone hierarchies, and manage multiple animation clips (*Idle, Walk, Attack, …*) in the bottom Timeline.
- **Animator QoL:** Keyframe easing curves (Linear, Ease In/Out, Bounce), Onion Skinning (previous/next pose ghosts), and Inverse Symmetry for walk cycles.
- **3D Camera Paths & Multi-Cam Director:** Catmull-Rom spline flythroughs, multi-camera cut tracks, time remapping, and animated atmosphere/sun keyframes exported directly to **MP4, WebM, or GIF**.

<img width="1919" height="1026" alt="Screenshot 2026-11-29 17 28 18" src="https://github.com/user-attachments/assets/4931e4e2-e75c-47d8-a734-c75e0c5e74fa" />

### 4. Studio Render, GI Path Tracer & Voxel FX
- **Dual Render Engines:** Instant **Real-Time PBR** with soft PCF shadows and studio IBL reflections, plus a progressive **WebGL2 Global Illumination Path Tracer** with Material-ID + Normal + Depth À-Trous Wavelet Denoising.
- **Atmosphere & Voxel FX:** Procedural Volumetric Sky & Clouds, Time-of-Day sun & god-rays, Volumetric Fog, Animated Water Ripples, 6 Studio HDRI Lighting Rigs, and parentable **Voxel Particle Emitters** (Fire, Smoke, Sparks, Rain, Snow).
- **Camera & Showcase:** Exposure, Bloom, Depth of Field, interactive Focus / Tilt-Shift (`Circle`, `Box`, `Tilt-Shift`), 1st-Person **Walk Mode**, full-bleed **Showcase Mode**, up to **8K tiled GI renders**, and **360° equirectangular VR panoramas**.

### 5. Native Save Workflow, Local Library & Built-In Onboarding
- **Native OS File Requester:** Uses the File System Access API (`showSaveFilePicker` / `showOpenFilePicker`) to pick folders and overwrite existing files directly — press `Ctrl+S` to overwrite a linked `.vxbn` project in place.
- **Local Project Library:** Instant browser-internal project shelf (IndexedDB) with visual thumbnails, supporting 1-click **Overwrite** or **Save Copy**.
- **Searchable Manual & Interactive VoxBot Tour:** Built-in searchable Studio Manual plus **VoxBot**, a floating hover-robot that flies across the interface to point out key panels and controls.


<img width="1919" height="1026" alt="Screenshot 2026-11-29 17 24 21" src="https://github.com/user-attachments/assets/5489e743-80a5-427e-85c4-2d9212c51608" />


## Supported Formats

| Format | Direction | Target / Notes |
| --- | --- | --- |
| **`.vxbn`** | Save & Open | Native VoxelBench project archive (parts, rig, materials, clips, camera paths, director cuts, lighting, blueprints & particle emitters). |
| **`.vox`** | Import & Export | MagicaVoxel scene graph (`nTRN`/`nGRP`/`nSHP`), 256-color palette, and PBR `MATL` chunks. |
| **`.vxr` · `.vxm` · `.vxa`** | Import | The Sandbox VoxEdit rigged characters, layered models, and 24 FPS animation clips (folder drop or `.zip`). |
| **`.qb`** | Import & Export | Qubicle Binary multi-matrix voxel scenes with RGBA palette quantization. |
| **`.obj` · `.glb` · `.gltf` · `.stl`** | Voxelizer Import & Mesh Export | Voxelize 3D meshes into editable volumes, or export greedy-meshed **glTF 2.0** (with 256×1 palette UV atlas, baked vertex AO & rig animations), **Wavefront OBJ**, or watertight **3D Print STL**. |
| **`.png` (Sprites & Heightmaps)** | Import & Export | Import 2D sprites/heightmaps, or render **Static & Animated Sprite Sheets** (1 / 4 / 8 directions × 4–16 frames, True Iso / 2:1 Dimetric / Side 0°) with optional **JSON Atlas** metadata for Godot, Unity, Phaser & PixiJS. |
| **`.png` · `.mp4` · `.webm` · `.gif`** | Render & Video Export | High-res stills (up to 8K), transparent shadow-catcher PNGs, 360° VR panoramas, 360° turntables, and Multi-Cam movies. |

---

## Essential Shortcuts

| Action | Shortcut |
| --- | --- |
| Place / Sculpt Voxel | `Left Click` |
| Erase Voxel | `Right Click` |
| Orbit / Pan Camera | `Right Drag` / `Middle Drag` or `Shift + Right Drag` |
| Toggle Perspective / Orthographic | `O` |
| Sculpt Brushes (Voxel / Terrain / Box / Sphere / Line / Face) | `B` / `T` / `R` / `S` / `L` / `X` |
| Selection (Box / Magic Wand / Color) | `V` / `G` / `C` |
| Copy / Cut / Paste Voxels | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` |
| Move / Rotate Gizmo / Off | `W` / `E` / `Q` |
| Isolate Active Part | `I` |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`) |
| Save (Overwrite Linked `.vxbn`) / Save As | `Ctrl+S` / `Ctrl+Shift+S` |
| Play / Pause Animation Timeline | `Space` |

---

## Getting Started (Local Development)

### Prerequisites
- **Node.js** 18+ (or **Bun**)

### Install & Run

```bash
git clone https://github.com/Vectrex71/VoxelBench.git
cd VoxelBench
npm install
npm run dev
```

Open **http://localhost:3000** in Chrome, Edge, Firefox, or Safari.

### Build & Type-Check

```bash
npm run lint    # TypeScript check (tsc --noEmit)
npm run build   # Production Vite bundle in dist/
npm run preview # Preview production build locally
```

### Install as Desktop / Chromebook App (PWA)
Open VoxelBench in Chrome or Edge and click the **Install VoxelBench** icon in the address bar. Running as an installed PWA unlocks full native OS folder selection and direct file overwriting via the File System Access API.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **3D & Rendering:** Three.js (WebGL2), Custom Chunked Greedy Mesher, Custom WebGL2 GI Path Tracer + À-Trous Wavelet Denoiser
- **Export & Encoding:** `mp4-muxer`, `webm-muxer`, `gifenc`, `fflate`
- **Local Persistence:** IndexedDB (Autosave + Local Project Library) & File System Access API

---

## Support

VoxelBench is 100% free. If it helps your projects and you would like to support development:

- **GitHub:** [github.com/Vectrex71/VoxelBench](https://github.com/Vectrex71/VoxelBench)
- **Buy Me a Coffee:** [buymeacoffee.com/hj_wuethrich](https://buymeacoffee.com/hj_wuethrich)

## Give it a try!

- **Directly in YOUR Browser:** [VoxelBench](https://Voxelbench.syn-labs.app)

## License

Released under the [MIT License](LICENSE) — completely free for personal and commercial use.
