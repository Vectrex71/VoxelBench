# VOXELBENCH — SYSTEM ARCHITECTURE & IMPLEMENTATION MASTER SPEC
### The Open Voxel Workbench: Model, Rig, Animate, Build & Render
**Product Suite:** SYN Creative Suite (`syn-labs.app`)  
**Target Domain:** `voxelbench.syn-labs.app`  
**Sister Application:** SYN-TRACKER  
**Runtime:** 100% Client-Side Progressive Web App (PWA), Zero-Backend, Local-First (IndexedDB / File System Access API)

---

## 1. Vision & Produkt-DNA

**VoxelBench** vereint die besten Workflows dreier wegweisender 3D- und Voxel-Werkzeuge in einer nahtlosen, schnellen Webanwendung ohne Lizenzkosten, Account-Zwang oder Cloud-Abhängigkeiten:

1. **MagicaVoxel:** Intuitiver Voxel-Modellierpinsel, Palettenverwaltung und progressiver Beauty-Shot-Renderer mit weichen Kontaktschatten.
2. **Sandbox VoxEdit:** Node-basierter Szenengraph, hierarchisches Part-Rigging (Torso, Kopf, Gliedmassen) mit Drehachsen (Pivots) und Timeline-Keyframing (Dopesheet).
3. **Minecraft:** Ein haptischer First-Person-Builder-Modus mit Fadenkreuz, PointerLock, 9-Slot-Hotbar, Klicksounds via Web Audio API und direktem Block-Platzieren/Zerstören im Raum.

---

## 2. SYN Creative Suite: Design-System & UI-Tokens

VoxelBench spiegelt visuell und ergonomisch exakt die Designsprache des **SYN-TRACKER** wider. Das Design nutzt ein edles, tiefes Slate/Navy-Farbschema mit gestochen scharfen Kontrastlinien und leuchtenden Cyan-Akzenten (`#38bdf8`).

### A. Farbpalette & Design-Tokens

| Token | Hex / Wert | Funktion in der UI |
| :--- | :--- | :--- |
| `--syn-bg` | `#070b12` | Viewport-Hintergrund, Arbeitsflächen-Basis |
| `--syn-panel` | `#0d1420` | Primäre Panels, Header, Seitenleisten |
| `--syn-panel-subtle` | `#121c2d` | Tabs, inaktive Buttons, Hotbar-Slot-Basis |
| `--syn-border` | `#1a273e` | Standard-Trennlinien und Modulbegrenzungen |
| `--syn-border-focus`| `#243555` | Hover- und aktive Fokus-Ränder |
| `--syn-cyan` | `#38bdf8` | **Primäre Akzentfarbe**, aktive Buttons, Bounding-Box, Selektion |
| `--syn-cyan-glow` | `rgba(56, 189, 248, 0.25)` | Schatten für aktive Werkzeuge und Fokus-Zustände |
| `--syn-green` | `#22c55e` | Play-Buttons in Timeline, Save/Export-Aktionen |
| `--syn-red` | `#ef4444` | Löschen / Eraser, Stop-Buttons |
| **Fonts** | `Inter` (UI) / `JetBrains Mono` (Koordinaten, Indizes, Timeline) |

### B. Logo & Branding
* **Name:** `VOXELBENCH` (`voxelbench.syn-labs.app`)
* **Monogramm (VB):**
  * **V:** Aufgebaut im Voxel-Raster. Die oberen Flügel leuchten im kräftigen Cyan-Gradienten (`#38bdf8` bis `#0284c7`) mit Studio-Noppen (Studs). Die unteren Beinchen treten als subtiles, dunkles Slate-X zurück (Aha-Effekt: Geknicktes V aus einem X).
  * **B:** Zwei aufeinandergestapelte Voxel-Blöcke im robusten Graphit-Grau mit leuchtenden Cyan-Noppenakzenten für den Werkbank-Charakter (*Bench*).

---

## 3. Benutzeroberfläche & Screen-Layout

Das Layout orientiert sich 1:1 am SYN-TRACKER, sodass sich Nutzer innerhalb der SYN Creative Suite sofort zurechtfinden:

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ [VB] VOXELBENCH syn-suite   │ [Edit] [Paint] [Builder] [Animate] [Render] │ [+ New] [Open] [Save/Export]│
├───────────────────────────────────────────────────────────────────────────┬────────────────────────────┤
│                                                                           │ TOOL PROPERTIES            │
│                                                                           │ [ Brush: 1x1 ] [ Shape: ■ ]│
│                                                                           │                            │
│                        3D VIEWPORT (Three.js Canvas)                      ├────────────────────────────┤
│                                                                           │ COLOR PALETTE (256 Colors) │
│                - OrbitControls (Edit/Paint/Animate/Render)                │ [■][■][■][■][■][■][■][■]   │
│                - PointerLock WASD (Builder)                               │ [■][■][■][■][■][■][■][■]   │
│                                                                           │ Roughness:  [───●────] 0.5 │
│                                                                           │ Metallic:   [●───────] 0.1 │
│                                                                           │ Emissive:   [●───────] 0.0 │
├───────────────────────────────────────────────────────────────────────────┴────────────────────────────┤
│ WORKSPACE FOOTER DOCK                                                                                  │
│ [Edit/Paint]:  XYZ: (12, 4, 31) | Chunk: (0, 0) | Active Voxels: 4'210 | Polys: 1'140                  │
│ [Builder]:     Centered Minecraft Hotbar [1][2][3][4][5][6][7][8][9]                                   │
│ [Animate]:     Dopesheet Timeline: [▶ Play] [■ Stop] [🔁 Loop] | 00 ──◆────◆──────◆── 60               │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Die 5 Arbeits-Personas (Workspaces)

VoxelBench trennt komplexe 3D-Aufgaben in 5 spezialisierte, übersichtliche Modi:

### 1. `EDIT` (Model- & Formwerkzeuge)
* **Steuerung:** OrbitControls (Drehen mit rechter Maustaste, Verschieben mit mittlerer Maustaste, Zoom per Rad).
* **Werkzeuge:**
  * **Voxel Brush:** Einzelne Voxel setzen oder entfernen.
  * **Box Tool:** Aufspannen quaderförmiger Blöcke per Drag & Drop.
  * **Line Tool:** Zeichnen exakter Voxel-Linien zwischen zwei Punkten im 3D-Raum (Bresenham-3D-Algorithmus).
  * **Face Extrude:** Ganze verbundene Flächen gleicher Farbe oder Höhe mit einem Klick herausziehen oder eindrücken.
* **Gizmos:** Bounding-Box im SYN-Cyan (`#38bdf8`) mit Voxel-Rastergitter.

### 2. `PAINT` (Texturierung & Materialien)
* **Palette:** 256 Paletten-Farben (kompatibel zum MagicaVoxel `.vox`-Standard).
* **Werkzeuge:**
  * **Brush / Recolor:** Existierende Voxel mit der gewählten Farbe übermalen, ohne ihre Geometrie zu verändern.
  * **Bucket Fill (3D Floodfill):** Alle zusammenhängenden Voxel derselben Farbe in einem Schritt umfärben.
  * **Pipette:** Klick auf einen Voxel im 3D-Raum übernimmt dessen Farbindex in die aktive Auswahl.
* **Material-Slider:** Zuweisung physikalischer Shader-Werte pro Palettenindex (Roughness, Metalness, Emissive Glow).

### 3. `BUILDER` (Haptischer Minecraft-First-Person-Modus)
* **Kamera:** `PointerLockControls` (Maus wird gefangen, Fadenkreuz im Zentrum).
* **Navigation:** `W`, `A`, `S`, `D` zum Laufen, `Leertaste` zum Springen/Aufsteigen, `Shift` zum Sinken.
* **Interaktion:**
  * **Linke Maustaste:** Block anvisieren und zerstören (inklusive Web-Audio-Plopp-Sound).
  * **Rechte Maustaste:** Block an die getroffene Fläche anfügen.
  * **Tasten 1–9 / Mausrad:** Schnellauswahl der Blöcke in der zentrierten 9-Slot-Hotbar am unteren Bildschirmrand.

### 4. `ANIMATE` (Rigging & Keyframing)
* **Szenengraph / Outliner:** Baumstruktur für Körperteile (z. B. `Root` $\rightarrow$ `Torso` $\rightarrow$ `Upper_Arm_R` $\rightarrow$ `Lower_Arm_R`).
* **Pivot Gizmo:** Jeder Node besitzt einen frei verschiebbaren Drehpunkt (Pivot-Punkt), um natürliche Gelenkbewegungen zu definieren.
* **Dopesheet / Timeline:**
  * Zeitleiste am unteren Rand (Frames 0 bis 120+).
  * Setzen von Keyframes für Translation und Quaternion-Rotationen.
  * Interpolation: Spherical Linear Interpolation (`slerp`) für ruckelfreie Drehungen ohne Gimbal-Locks.
  * Abspiel-Steuerung: Play, Stop, Loop, Framerate-Wahlschalter (24, 30, 60 FPS).

### 5. `RENDER` (Studio-Präsentation)
* **Kamera & Licht:** Frei positionierbare Key-Lights, Fill-Lights und Umgebungslicht (HDRI/Environment Light).
* **Progressive Beauty-Rendering:** Stufenweise Berechnung weicher Kontaktschatten, Depth-of-Field (Tiefenschärfe) und Bloom-Glow für emissive Voxel.
* **Export:** Hochauflösender PNG-Export mit transparentem Hintergrund oder Studio-Backdrop für Portfolios.

---

## 5. Datenarchitektur & Performance-Garantie

Der grösste Fallstrick in Web-Voxel-Editoren ist speicherineffiziente Datenverwaltung. VoxelBench nutzt ein striktes, binäres Speichersystem:

### A. Flache TypedArrays (Uint8Array)
* **Keine Einzelobjekte:** Ein Voxel existiert niemals als JavaScript-Objekt `{x, y, z, color}`.
* **Flacher Puffer:** Jeder Chunk oder Node speichert seine Blöcke in einem `Uint8Array` mit fixer Grösse $W \times H \times D$:
  $$\text{index} = x + y \cdot \text{width} + z \cdot \text{width} \cdot \text{depth}$$
* **Wertebereich:**
  * `0` = Luft (Air, leerer Voxel)
  * `1` bis `255` = Index in die 256-Farben-Palette

### B. Szenengrössen & Skalierung

| Szenen-Kategorie | Typische Grösse | Architektur-Muster | RAM-Bedarf |
| :--- | :--- | :--- | :--- |
| **Props / Einzelobjekte** | $32^3$ bis $64^3$ | 1 Node / Puffer | $\approx 32\text{ KB} - 256\text{ KB}$ |
| **Charaktere (geriggt)** | 10–30 Nodes à $32^3$ | Szenengraph-Hierarchie | $\approx 1\text{ MB}$ |
| **Diorama / Einzelbauwerk** | $128^3$ bis $256^3$ | $32^3$-Chunk-Kachelung | $\approx 2\text{ MB} - 16\text{ MB}$ |
| **Grosses Areal / Landschaft** | $512 \times 512 \times 64$ | Dynamisches Chunk-Loading | $\approx 16\text{ MB} - 32\text{ MB}$ |
| **Endlose Welten (Minecraft)** | Unbegrenzt | Render Distance (z. B. 12 Chunks) + IndexedDB Cache | Dynamisch $\le 80\text{ MB}$ |

### C. Greedy Meshing & Vertex Ambient Occlusion (Web Worker)
* **Greedy Meshing:** Verdeckte Innenflächen werden komplett verworfen. Angrenzende sichtbare Voxel-Seiten identischer Farbe werden zu minimalen Quads zusammengefasst. **Reduktion des Polygon-Budgets um 85% bis 95%.**
* **Vertex AO:** Ecken und Kanten erhalten direkt im Vertex-Color-Puffer Schattierungswerte (Faktoren 0 bis 3) für plastische Dreidimensionalität ohne teure Shader-Passes.
* **Web Worker:** Sämtliche Meshing-Berechnungen laufen im Hintergrund-Thread. Das Haupt-UI blockiert selbst bei Grossänderungen niemals.

---

## 6. Datei-Formate & Schnittstellen

* **Natives Format:** `.voxbench` (JSON-Metadaten für Szenengraph und Animationen + binäre Voxel-Blobs).
* **MagicaVoxel `.vox`:** Vollständiger Import und Export inklusive Farbpalette und Transformations-Chunks (`MAIN`, `SIZE`, `XYZI`, `RGBA`, `nTRN`, `nGRP`, `nSHP`).
* **glTF / `.glb`:** Industriestandard für Game-Engines (Godot, Three.js, Unity, Unreal):
  * Greedy-optimierte Geometrie.
  * Hierarchische Nodes mit eingebetteten Skeleton/Node-Transform-Animationen.
  * Paletten-Texturatlas ($256 \times 1$ PNG) mit Material-Flags.
* **Wavefront `.obj`:** Export inkl. `.mtl` für klassische 3D-Programme.

---

## 7. Meilenstein-Fahrplan für Google AI Studio

Dieser Phasenplan dient als exakte Arbeitsanleitung, um VoxelBench im AI Studio ohne Kontextverlust und ohne Ruckler iterativ aufzubauen:

```
[Phase 1: Foundation] ──► [Phase 2: Mesh Worker] ──► [Phase 3: Builder Mode]
         │                          │                          │
         ▼                          ▼                          ▼
[Phase 4: Rig & Pivot] ──► [Phase 5: Timeline]   ──► [Phase 6: IO & Render]
```

### Meilenstein 1: Canvas & Voxel-Kern
* Initialisierung des Three.js-Viewports mit Slate/Navy-Design und Beleuchtungs-Grundsetup.
* Implementierung des $32^3$ `Uint8Array`-Puffers und der Farbpalette.
* Raycasting auf das Voxel-Grid: Ermittlung von Trefferfläche und Nachbarposition zum Platzieren und Entfernen von Blöcken.

### Meilenstein 2: Worker & Meshing-Pipeline
* Auslagerung des Greedy-Meshing-Algorithmus in einen Web Worker.
* Berechnung der Vertex Ambient Occlusion (AO).
* Nahtloses Ersetzen des Three.js `BufferGeometry`-Meshes per Transferable ArrayBuffer ohne Frame-Drops.

### Meilenstein 3: SYN UI & Builder-Persona
* Aufbau der SYN-TRACKER-Kopfzeile, Modus-Tabs (`Edit`, `Paint`, `Builder`, `Animate`, `Render`) und Aktionen (`New`, `Open`, `Save`).
* Einbindung der `PointerLockControls` für den First-Person-Builder-Modus (WASD, Springen, Fadenkreuz, Klicksounds via Web Audio Synthesizer).
* 9-Slot-Hotbar am unteren Rand mit synchroner Palettenauswahl.

### Meilenstein 4: Node-Hierarchie & Pivot-Gizmo
* Aufbau des Szenengraphen für mehrteilige Charaktere (Torso $\rightarrow$ Arm $\rightarrow$ Hand).
* Verschiebbare Pivot-Punkte für Gelenkachsen über interaktive 3D-Gizmos.
* TransformControls zur Rotation einzelner Gliedmassen.

### Meilenstein 5: Dopesheet & Animations-Engine
* Implementierung des Timelines-Panels im SYN-Design am unteren Bildschirmrand.
* Hinzufügen, Löschen und Verschieben von Keyframes auf der Zeitachse.
* Quaternion-Slerp-Interpolation und Abspiel-Loop.

### Meilenstein 6: I/O & Studio-Export
* Parser für MagicaVoxel `.vox`-Dateien (Up- und Download).
* GLTF-Exporter für animierte `.glb`-Modelle.
* Render-Workspace mit Tiefenschärfe, Bloom und transparentem PNG-Export.