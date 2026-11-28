# VoxelBench Roadmap — MagicaVoxel & VoxEdit Parity ("Blockbench for Voxels")

> **Vision:** VoxelBench soll die ultimative browserbasierte, plattformunabhängige Voxel-Suite werden — mit voller Feature-Parität zu **MagicaVoxel** (Modeling, Painting, Rendering) und **VoxEdit** (Rigging, Hierarchie, Game-Animation) sowie modernen Workflow-Vorteilen wie **Blockbench**.

---

## Bereits umgesetzt (Baseline)
- [x] Chunk-basiertes Greedy/Cube-Meshing & PBR-Materialien (`Matte`, `Metal`, `Glass`, `Water`, `Glow`)
- [x] Dynamische **Scene Palette** (`+ Add Color`, `Clean Unused`, eingebettete Palette im Paint-Modus)
- [x] Edit-Tools (`Brush`, kontinuierliches Click-&-Drag `Terrain`, `Box`, `Sphere`, `Line`, `Extrude`) & Symmetry (`Mirror X/Y/Z`)
- [x] Hierarchisches Rigging & Outliner (Parent/Child, Controller-Nodes, Solo/Isolate, Local/World Gizmo)
- [x] Keyframe-Animation & Timeline mit Multi-Clip-System
- [x] Greybox Rig Templates (**Human Template** 56vx & **Animal Template** Quadruped) mit 6 fertigen Animationen (`Idle`, `Walk`, `Run`, `Attack`, `Hit`, `Death`), überlappungsfreien Gelenken & geerdetem Idle
- [x] Dynamischer 3D-Scale-Ruler (passt sich automatisch an die gesamte Figur/Szene an) & stabiler ViewCube
- [x] Import/Export-Basis (`.voxbench`, `.vox`, `.obj`, `.glb`)

---

## Phase 1 — MagicaVoxel-Parität (Modeling, Painting & Visual Polish)

### MV-1: Echtzeit Per-Vertex Voxel Ambient Occlusion (AO)
- [x] **Ziel:** Sofortiger plastischer MagicaVoxel-Look direkt im Echtzeit-Viewport (weiche dunkle Kanten in Innenecken).
- [x] **Umsetzung:** 4-Nachbarn-AO-Berechnung pro Quad-Vertex direkt in `src/utils/mesher.ts` (inkl. korrekter Quad-Diagonal-Flipping-Regel gegen AO-Anisotropie) + Live-Regler `Voxel AO` im Light-Tab (`voxelMaterial.ts` GPU-Shader).

### MV-2: Orthographic & Isometric Camera Mode
- [x] **Ziel:** Umschalten zwischen `Perspective`, `Orthographic` und klassischer `Isometric` Ansicht (wie MagicaVoxel ISO-Mode).
- [x] **Umsetzung:** Zweite `THREE.OrthographicCamera` mit nahtlosem Frustum- & Zoom-Sync + Toggle-Bar (`PERSP / ORTHO / ISO`) direkt unter dem ViewCube & Shortcut `O`.

### MV-3: 3D-Selection-System (Box Select, Magic Wand, Color Select)
- [x] **Ziel:** Präzises Auswählen und Bearbeiten von Voxel-Bereichen innerhalb eines Nodes.
- [x] **Features:**
  - [x] `Box Select` (3D-Marquee aufziehen, `V`)
  - [x] `Magic Wand` (zusammenhängende Voxel gleicher Farbe, `G`)
  - [x] `Color Select` (alle Voxel einer Palettenfarbe im Node, `C`)
  - [x] `Invert Selection` / `Select All (Ctrl+A)` / `Clear Selection (Esc)` + `Shift` (Add) / `Alt` (Subtract)
  - [x] **Selection Actions:** `Move / Nudge` (Pfeiltasten + 3D-Nudge-Buttons), `Fill`, `Copy (Ctrl+C)`, `Cut (Ctrl+X)`, `Paste (Ctrl+V)`, `Duplicate (Ctrl+D)`, `Delete (Del)`

### MV-4: Volume-Operationen (MagicaVoxel Edit/Tool-Panel)
- [x] **Ziel:** Ein-Klick-Transformationen für ganze Nodes oder aktive Auswahlen.
- [x] **Features:**
  - [x] **Rotate 90°** um X / Y / Z (für ganzen Node oder aktive Selection)
  - [x] **Flip / Mirror** entlang X / Y / Z (für ganzen Node oder aktive Selection)
  - [x] **Nudge / Shift** (±1 Voxel in X / Y / Z mit Auto-Bounds-Expansion)
  - [x] **Scale 2× / 0.5×** (Upscaling für Detail-Pass, Downscaling für Blockout)
  - [x] **Hollow** (alle komplett umschlossenen Innen-Voxel entfernen — spart Voxel & Polygone)
  - [x] **Crop / Fit Bounds** (leeren Grid-Rand automatisch zuschneiden ohne Positionsverschiebung)
  - [x] **Boolean-Operationen** zwischen 2 Nodes (`Union / Merge`, `Subtract`, `Intersect`)

### MV-5: Paint-Powertools (Noise/Dither & Pattern Brush)
- [x] **Ziel:** Organische, lebendige Voxel-Oberflächen ohne manuelles Einzel-Klicken.
- [x] **Features:**
  - [x] **Noise / Dither Paint Brush:** Mehrere Swatches in der Scene Palette markieren (+ `+3 Shades` Generator, `Brush Radius 1–5`, `Speckle Density 20–100%`); der Pinsel malt organisch & flimmerfrei pro Stroke aus dieser Farbgruppe.
  - [x] **Color Jitter:** Optional leichte Helligkeits-/Sättigungsvariation pro Voxel.
  - [x] **Pattern / Stamp Brush:** Eine 3D-Selection als eigenen Stempel speichern und beliebig oft platzieren (z. B. Fenster, Steine, Zäune).

### MV-6: 2D Slice / Layer Editing
- [x] **Ziel:** Innenräume von Gebäuden, Fahrzeugen oder Höhlen bequem schichtweise bauen.
- [x] **Umsetzung:** Clipping-/Slice-Slider für X, Y oder Z im Viewport (blendet Voxel oberhalb der Schnittebene temporär aus, Raycast trifft direkt die aktive Schicht).

### MV-7: Render Studio Upgrades
- [x] **Ziel:** Portfolio- und Social-Media-fertige Renders direkt aus dem Browser.
- [x] **Features:**
  - [x] **Atmospheric Fog & Sky-Dome / Gradient Horizon**
  - [x] **Depth of Field (Bokeh)** (Fokus-Distanz & Blende im Render-Tab)
  - [x] **360° Turntable Export** (automatische Dreh-Animation als WebM-Video oder GIF)
  - [x] **Progressiver GPU-Path-Tracer / Voxel-Raymarcher** (WebGL2 OBB + 3D-Atlas DDA, weiche Area-Sun-Schatten, Multi-Bounce GI, echte Metall-/Glas-/Wasser-Reflexionen & Emissive-Lichtquellen, 1:1 Editor→Render Viewport & Chromebook/Tablet-adaptiv).

---

## Phase 2 — VoxEdit-Parität (Rigging, Animation & Game-Engine-Pipeline)

### VE-1: Animations-Kurven, Copy/Paste & Mirror Pose
- [x] **Ziel:** Flüssige, professionelle Game-Animationen mit halbem Zeitaufwand.
- [x] **Features:**
  - [x] **Interpolation / Easing pro Keyframe:** `Linear`, `Ease In`, `Ease Out`, `Ease In-Out`, `Step`
  - [x] **Keyframe Copy / Paste / Duplicate** in der Timeline
  - [x] **Mirror Pose:** Linke auf rechte Körperhälfte spiegeln (z. B. für schnelle Walk-/Run-Cycles)
  - [x] **Onion Skinning / Ghost Frames:** Vorherige/nächste Pose halbtransparent im Viewport einblenden

### VE-2: Interaktives 3D-Pivot-Editing
- [x] **Ziel:** Gelenkpunkte visuell direkt am Modell platzieren statt Zahlen tippen.
- [x] **Features:**
  - [x] **Pivot-Edit-Modus** im Viewport (TransformControls verschiebt nur den Pivot, das Mesh bleibt stehen)
  - [x] Ein-Klick-Presets: `Center`, `Bottom Center` (perfekt für Füße/Bodenkontakt), `Top Center`

### VE-3: Produktionsreifer Game-Engine-Export (GLB / glTF)
- [x] **Ziel:** 100% Plug-and-Play-Import in **Godot, Unity, Unreal Engine & Blender**.
- [x] **Features:**
  - [x] Vollständiger Export aller **Animation Clips** als echte glTF-`AnimationClip`-Tracks inkl. Node-Hierarchie
  - [x] **256×1 Palette Texture Atlas + UV-Mapping** beim Export (optional neben Vertex Colors, da viele Game-Shader UVs erwarten)
  - [x] Export-Option für **Vertex-AO baking** in Vertex Colors

### VE-4: Linked Instances (World-Mode / Prefabs)
- [x] **Ziel:** Szenenbau wie in MagicaVoxel World-Mode & VoxEdit.
- [x] **Umsetzung:** Ein Node kann als Instanz verknüpft dupliziert werden (`Duplicate Linked`) — Änderungen an den Voxeln aktualisieren alle Instanzen gleichzeitig.

---

## Phase 3 — „Blockbench für Voxel“-Killerfeatures

### BB-1: Smart Importers (3D-Mesh & 2D-Image to Voxel)
- [x] **3D-Mesh-to-Voxel Importer:** `.glb`, `.obj` oder `.stl` per Drag & Drop reinziehen → mit Zielauflösung (z. B. 32 / 64 / 128 vx) automatisch voxelisieren (inkl. Farben/Texturen).
- [x] **2D PNG-to-Voxel Sprite:** Pixel-Art PNG laden → automatisch als 3D-Voxel-Modell (konfigurierbare Tiefe) extrudieren.
- [x] **Heightmap-to-Terrain:** Graustufen-PNG direkt als 3D-Voxel-Landschaft importieren.
- [x] **Sandbox VoxEdit Importer (`.vxr` · `.vxm` · `.vxa` · `.zip` / Ordner):** Komplette Sandbox-Assets inkl. Multi-Part-Hierarchie, Voxel-Modellen, Emissive-Materialien und 24-FPS-Animationen importieren.

### BB-2: Erweiterte Export-Formate
- [x] **`.stl` Export** (wasserdichtes Mesh für direkten 3D-Druck)
- [x] **`.qb` Export/Import** (Qubicle-Format für viele Indie-Engines)
- [x] **Isometric Sprite-Sheet Export:** Modell automatisch aus 4 oder 8 Blickrichtungen (N, NE, E, SE, S, SW, W, NW) als transparentes PNG-Spritesheet rendern (inkl. Animations-Frames!).

### BB-3: Auto-Save & lokale Projekt-Library (IndexedDB)
- [x] Automatisches Zwischenspeichern des aktuellen Projekts in **IndexedDB** (kein Datenverlust bei Browser-Refresh).
- [x] Lokaler **Project Browser** mit Thumbnail-Vorschau zum schnellen Wechseln zwischen eigenen Projekten.

---

## Phase 4 — Bugfixes, Cinematic Camera, World Builder & UI Polish

### PT-1: Path-Tracer Re-Run & Accumulation-Reset Bugfix (Priorität Hoch)
- [x] **Problem:** Der GPU-Path-Tracer funktioniert beim ersten Durchlauf sauber, hängt bei jedem weiteren Start aber endlos im verrauschten „Schneegestöber“ fest.
- [x] **Ziel & Umsetzung:**
  - [x] Vollständiger Reset der WebGL2-Ping-Pong-Accumulation-Buffer, des Sample-Counters (`sampleCount = 0`) sowie der Uniforms/Texturen bei jedem neuen Start, Moduswechsel (`Edit ↔ Render`), Szenen-/Asset-Wechsel und bei Kamera-/Licht-Änderungen.
  - [x] Absichern gegen doppelte `requestAnimationFrame`-Schleifen, veraltete React-Refs, `OrbitControls`-Damping-Nachlauf im Render-Modus sowie WebGL-State-/NaN-Leaks nach dem ersten Durchlauf.
  - [x] Saubere Konvergenz-Anzeige, manueller `Restart Render`-Button & leichter edge-preserving Post-Denoise-Pass für ruhige frühe Samples.

### CAM-1: 3D-Kamerafahrten (Camera Paths, Keyframes & Speed Curves)
- [x] **Ziel:** Filmreife Kamerafahrten (Flythroughs) auf selbst erstellten 3D-Pfaden direkt durch komplette Voxel-Szenen erstellen.
- [x] **Features:**
  - [x] **Interaktiver 3D-Kamera-Pfad (Spline Editor):** Kontrollpunkte direkt im 3D-Viewport platzieren, verschieben, hinzufügen und löschen — weiche **Catmull-Rom- / Bézier-Kurven** für **Kamera-Position** und **Look-At-Target** (Blickrichtung / Fokus-Pfad) sowie optional **FOV (Zoom)** und **Camera Roll (Neigung)**.
  - [x] **Kamera-Timeline & Keyframes:** Eigene Keyframe-Spur für Kamerapunkte, kombinierbar mit laufenden Rig-/Szenen-Animationen (z. B. laufender Charakter während einer Kamerafahrt).
  - [x] **Speed & Easing Curves (Beschleunigen & Bremsen):** Kurven-Editor pro Segment bzw. Keyframe (`Linear`, `Ease In`, `Ease Out`, `Ease In-Out`, **Custom Bézier Speed-Curves**), um die Kamera präzise anfahren, beschleunigen, abbremsen oder kurz schweben zu lassen.
  - [x] **Camera Preview & Viewport-Overlay:** Live-Vorschau aus Kamerasicht (`Camera View`), Pfad-Visualisierung mit Geschwindigkeits-Farbcodierung, Frustum-Gizmo und Scrubbing entlang des Pfades.

### CAM-2: Gerenderter Kamera-Export (AnimGIF, MP4 & WebM)
- [x] **Ziel:** Fertige Kamerafahrten direkt aus dem Browser in teilbare Video- und Animationsformate rendern.
- [x] **Features:**
  - [x] **Multi-Format-Export:** Ausgabe als **AnimGIF (`.gif`)**, **MP4 (`.mp4`, H.264 via WebCodecs / Muxer)** und **WebM (`.webm`, VP9)**.
  - [x] **Render-Engine-Auswahl:** Export sowohl aus dem schnellen **Echtzeit-PBR-Viewport** (inkl. AO, Fog & DoF) als auch Frame-für-Frame aus dem **GPU-Path-Tracer** (mit wählbarer Samples-pro-Frame-Qualität für weiche GI-Schatten & Reflexionen).
  - [x] **Export-Einstellungen:** Konfigurierbare Auflösung (`720p`, `1080p`, `1:1 Square`, `9:16 Vertical`), Framerate (`24 / 30 / 60 FPS`), Loop-Optionen, Fortschrittsanzeige & Abbruchmöglichkeit.

### UI-1: Einheitliche VoxelBench-PopUps, Import-Requester & Fehler-Dialoge
- [x] **Ziel:** Alle Browser-Standard-Abfragen und rohen Fehlermeldungen durch einheitliche, native VoxelBench-Dialoge („aus einem Guss“) ersetzen und die Oberfläche schlank & aufgeräumt halten.
- [x] **Features:**
  - [x] **Eigener Ordner-/Upload-Import-Dialog (ohne hässliches Browser-„Wirklich uploaden?“-Banner):** Einsatz der modernen **File System Access API (`showDirectoryPicker`)** + komfortablem VoxelBench-Bestätigungs-PopUp mit Datei-Vorschau (erkannte `.vxr` / `.vxm` / `.vxa`-Dateien vor dem Laden anzeigen) und sauberem Fallback für Browser ohne API-Support.
  - [x] **Gestaltete Fehler- & Hinweis-PopUps:** Einheitliches Studio-Modal-System für Hinweise und Fehler — z. B. beim Versuch, eine einzelne `.vxr`-Datei ohne zugehörige `.vxm`-Teile hochzuladen, direkt als klares VoxelBench-PopUp mit verständlicher Erklärung und Schnell-Buttons (`Open Asset Folder` / `Select Files / .zip`).
  - [x] **Vollständiger Verzicht auf Browser-Systemdialoge:** Sämtliche Bestätigungen, Warnungen und Status-Rückmeldungen im konsistenten VoxelBench-Design (`StudioDialog`).
  - [x] **Modulare Settings / Anti-Featureitis-Schalter:** In den **Settings** einzelne Integrationen & Module gezielt ein- oder ausblenden (*Sandbox VoxEdit*, *Mesh & Image Importers*, *Qubicle / STL / Sprite Export*, *1st-Person Play Mode* — erweiterbar um künftige Minecraft-/Roblox-/Director-Module).
  - [x] **Mobile Gate (Smartphone-Sperre fürs Studio im SYN-Tracker-Stil):** Die Landingpage bleibt auf Smartphones voll nutzbar — beim Öffnen des Studios auf einem Smartphone erscheint ein gestalteter, halbtransparenter **Mobile-Gate-Screen** über dem `LandingBackGround.jpg` (mit eigenem Voxel-„No Phone“-Symbol, Hinweis *„Studio Optimized for Desktop & Keyboard“*, Liste empfohlener Geräte inkl. **Tablets mit Tastatur & Maus** wie iPad/Galaxy Tab/Surface sowie `← Return to Landing Page`-Button).

### WORLD-1: Large-World & City Builder (MagicaVoxel World-Mode & Kitbashing)
- [x] **Ziel:** Ganze Häuserblocks, Landschaften und komplette Städte aus beliebig vielen einzelnen Voxel-Modulen (bis 256×256×256 pro Block) nahtlos zusammensetzen, verknüpfen und als eine zusammenhängende Großszene rendern.
- [x] **Features:**
  - [x] **Import into Scene (Asset-Kitbashing):** Weitere `.voxbench`-, `.vox`- oder Sandbox-VoxEdit-Assets direkt *in die bestehende Szene hinzufügen* (statt das aktuelle Projekt zu ersetzen) — ideal, um Häuser, Fahrzeuge, Bäume und Props zu einer Stadt zusammenzubauen.
  - [x] **Edge-to-Edge & Tile-Grid Snapping:** Blöcke nahtlos Kante-an-Kante oder auf einem konfigurierbaren Welt-Raster (`16 / 32 / 64 / 128 / 256 vx`) einrasten lassen + **Array / Grid Clone** (z. B. ganze Häuserzeilen, Zäune oder Straßenlaternen in X/Y/Z ausrollen).
  - [x] **Smart Merge, Group & Auto-Split:** Mehrere Blöcke verlustfrei zu Gruppen oder einem gemeinsamen Volume verbinden (`Union / Merge`) bzw. übergroße Strukturen automatisch in handliche, nahtlose 256³-Kacheln aufteilen — ohne Größenlimit für die Gesamtszene.
  - [x] **Large-Scene Performance & Multi-Block Path-Tracing:** GPU-Instancing für Linked-Prefab-Gebäude, dynamisches Chunk-/Frustum-Culling sowie erweiterter 3D-Atlas-/BVH-Support im GPU-Path-Tracer, damit ganze Stadtblocks flüssig editierbar und vollständig renderbar bleiben.

---

## Phase 5 — Studio Ecosystem, Movie Director & Presentation

### DIR-1: Multi-Camera Director & Szenen-Designer (Movie Rendering)
- [x] **Ziel:** Komplette kleine Voxel-Kurzfilme mit mehreren Kameras und animierter Stimmung direkt in VoxelBench schneiden und rendern.
- [x] **Features:**
  - [x] **Multi-Camera Schnitt-Timeline:** Mehrere Kameras (`Cam 1`, `Cam 2`, `Cam 3` …) auf einer Director-Spur anordnen und per hartem **Cut** oder weichem **Fade / Crossfade** umschalten.
  - [x] **Animiertes Licht & Atmosphäre:** Keyframes für Sonnenstand (Tageszeit / Sonnenuntergang), Nebel und Emissive-Intensität (z. B. angehende Straßenlaternen während einer Kamerafahrt).
  - [x] **Time Remapping:** Zeitlupe / Zeitraffer für dramatische Momente im Video-Export.

### PRES-1: Lighttracer-Style Showcase & Präsentationsmodus
- [x] **Ziel:** Modelle und Szenen wie in einem High-End-Produktstudio interaktiv präsentieren oder direkt als Portfolio-Shots aufnehmen.
- [x] **Features:**
  - [x] **Fullscreen Showcase Mode:** Komplette Editor-UI ausblenden, sanfte Auto-Orbit-Kamera und klickbare **Kamera-Bookmarks** zum Durchschalten verschiedener Ansichten.
  - [x] **Shadow-Catcher-Boden & Studio-Podeste:** Unsichtbarer Boden, der nur weiche Schatten auf transparenten/farbigen Studio-Hintergrund wirft, plus optionale Turntable-Sockel.
  - [x] **1-Klick Studio-Licht-Presets:** Fertige Beleuchtungs-Rigs (`Softbox Studio`, `Rim Light`, `Golden Hour`, `Cyberpunk Neon`, `HDRI Environments`).

### PRES-2: Native glTF Showcase Stage („Lighttracer-Modus“) & Multi-File glTF Import/Export
- [x] **Ziel:** Hochwertige `.gltf`/`.glb`-3D-Modelle (inkl. Texturen, PBR-Materialien & Animationen) nicht nur voxelisiert importieren, sondern auch nativ unvoxelisiert auf der VoxelBench-Studio-Bühne ausleuchten, drehen und rendern — als schnelle Browser-Alternative zu Light Tracer Render.
- [x] **Features:**
  - [x] **Self-Contained `.gltf` (JSON) Export** direkt neben `.glb` (inkl. 256×1 Palette-Atlas, Vertex-AO & aller Animations-Clips).
  - [x] **Multi-File `.gltf` + `.bin` + Texturen Ordner-Import:** Komplette `.gltf`-Ordner oder `.zip`-Archive lokal laden (analog zum VoxEdit-Ordner-Importer).
  - [x] **Native glTF Showcase Stage:** Externe `.gltf`/`.glb`-Dateien unvoxelisiert mit HDRI-Licht-Presets, Shadow-Catcher-Boden, Studio-Podesten, Turntable-Video & PNG-Logo-Branding präsentieren — inkl. **Chromebook-freundlichem GPU-Triangle-BVH GI Path Tracing** (live, 4K/8K, 360° & Video) sowie **echter BVH-Oberflächenkollision im Walk-Modus**.

### LIB-1: Integrierte Kitbash-Bibliothek & Community Asset Store
- [ ] **Ziel:** Schneller Szenenbau mit fertigen Bausteinen — ausbaubar zum Community-Hub.
- [ ] **Features:**
  - [x] **Built-in Kitbash Library:** Kuratierte Basis-Bibliothek (12 handgefertigte Multi-Material-Assets in `Nature`, `Buildings`, `Props`, `Vehicles`) mit **1-Klick-Drop direkt in die aktive Szene** (perfekt in Kombi mit `WORLD-1`).
  - [ ] **Community Asset Hub / Store (Ausbaustufe):** Teilen, Bewerten, Filtern nach Kategorien/Tags und direktes Remixen von Community-Modellen.

### FX-1: Voxel-Partikel & Prozedurale Generatoren
- [x] **Ziel:** Lebendige Welten und blitzschneller Umgebungsbau ohne mühsames Einzelsetzen.
- [x] **Features:**
  - [x] **Voxel-Partikel-Emitter:** Animierbares Voxel-Feuer, Rauch, Funken, Regen und Schnee — live im Viewport und vollständig sichtbar im Video-/GIF-Export (inkl. Director-Time-Remapping & `.vxbn`-Persistenz).
  - [x] **Prozedurale 1-Klick-Generatoren:** Parametrisierbare Generatoren mit Seed-Slider für **Bäume, Felsen, Wolken, Straßen und Gebäude-Fassaden**.

### MOD-1: Blueprint / Referenzbild-Overlay
- [x] **Ziel:** Exaktes Nachbauen nach eigenen Skizzen, Concept Art oder Fotos.
- [x] **Features:**
  - [x] **2D-Referenz-Ebenen (Front / Side / Top):** Eigene PNG/JPG-Bilder halbtransparent (Deckkraft, Skalierung, Flip-H & X/Y/Z-Offset regelbar) hinter oder auf das Grid legen — automatisch unsichtbar im Render-/Play-/Showcase-Modus und nicht blockierend beim Voxel-Bauen.

### IO-1: Vollständiges `.vxbn` v1.6 Studio-Archiv (Render-Setup, Logos, Blueprints & Backdrops)
- [x] **Ziel:** Ein `.vxbn`-Projekt öffnet sich überall 1:1 mit exakt demselben Studio-Look, Licht, Hintergrund und Branding *(inkl. **Kamerapfade**, **Multi-Cam Director** & **Kamera-Bookmarks**; ältere `.voxbench`-Dateien bleiben abwärtskompatibel lesbar)*.
- [x] **Features:**
  - [x] **Render- & Studio-Settings einbetten:** Aktives HDRI-Licht-Preset, Sonnenstand, Fokus/Tilt-Shift-Punkt, Podest, Boden-Modus, Nebel und Backdrop-Farben/Verläufe direkt im `.vxbn` speichern.
  - [x] **Logos, Blueprints & Backdrop-Bilder direkt einbetten:** Hochgeladene **PNG-Logo-Overlays** (inkl. Position, Größe & Deckkraft aus den Video-/Turntable-Settings), **2D-Blueprint-Referenzbilder** sowie benutzerdefinierte **Backdrop-Bilder** als Data-URLs im `.vxbn` und im IndexedDB-Autosave mitführen.

### ECO-1: Freiwilliger Spenden-/Support-Button & Community-Exporte
- [ ] **Ziel:** VoxelBench bleibt 100 % kostenlos & stressfrei ohne Support-Zwang — wer das Tool schätzt, kann das Projekt komplett freiwillig unterstützen.
- [ ] **Features:**
  - [x] **Dezenter Spenden-/Support-Button (Priorität):** Sympathischer, unaufdringlicher Support-Button (Ko-fi / Buy Me a Coffee / GitHub Sponsors) auf der Landingpage und im Studio-Header mit eigenem VoxelBench-Support-Dialog — 100 % kostenlos, ohne Paywall, ohne Nerven.
  - [ ] **Community-Exporte (optional):** Minecraft-Baupläne (`.schem`, automatisches Farb-Mapping auf Minecraft-Blöcke) sowie vorkonfigurierte Roblox-Studio-Exporte (`.obj` / `.glb` mit optimierter Textur-Atlas-PNG).

### DOC-1: Wasserdichtes In-App Manual (mit Volltextsuche) & Interaktive Tutorials
- [ ] **Ziel:** Niemand soll vor einem Tool ratlos sitzen — lückenlose Dokumentation und schneller Einstieg direkt in der App.
- [ ] **Features:**
  - [ ] **Durchsuchbares Studio-Manual:** Übersichtlich gegliedertes Handbuch zu allen 4 Modi (`Edit`, `Paint`, `Animate`, `Render`), sämtlichen Werkzeugen, Materialien, Path-Tracer-Optionen, Import/Export-Workflows (inkl. MagicaVoxel & VoxEdit) sowie komplettem **Shortcut-Cheat-Sheet** — mit **sofortiger Live-Suchfunktion** nach Begriffen, Tasten und Problemen.
  - [ ] **Interaktive Schritt-für-Schritt-Tutorials & Quick-Tour:** Geführte Mini-Kurse direkt auf der echten Oberfläche (z. B. *„Erstes Modell in 3 Minuten“*, *„Charakter riggen & animieren“*, *„Path-Tracing-Render“*, *„Kamerafahrt exportieren“*) plus optionale `?`-Kontexthilfen an komplexeren Panels.

---

## Phase 6 — Avoyd-Parität (Minecraft Worlds, Atmosphere & High-Res Rendering)

> **Killer-Synergie:** Importierte Minecraft-Welten & riesige Voxel-Städte direkt mit **Phase 4 (`CAM-1`/`CAM-2`)** kombinieren — für filmreife, Path-Tracing-gerenderte Kamerafahrten durch komplette Welten mit volumetrischem Nebel, God-Rays, Wasser-Reflexionen und echten Leuchtblöcken!

### AV-1: Minecraft World & Schematic Importer (`.schem` · `.litematic` · `.mca`)
- [ ] **Ziel:** Minecraft-Bauwerke und ganze Weltausschnitte direkt im Browser laden und in echtes PBR-/Path-Tracing-Material verwandeln.
- [ ] **Features:**
  - [ ] **Direkt-Import:** WorldEdit-Schematics (`.schem` / `.schematic`), Litematica (`.litematic`) sowie auswählbare Region-Boxen aus Minecraft-Savegames (`.mca`).
  - [ ] **Smart Material Mapping:** Automatische Umwandlung von Minecraft-Blöcken in passende VoxelBench-Materialien — z. B. `Glowstone`, `Sea Lantern`, `Lava`, `Redstone Lamp` → echtes **`Glow`**-Emissive, `Water` → **`Water`**, `Glass` / `Ice` → **`Glass`**, Metallerze → **`Metal`**.

### AV-2: Atmosphärischer Path-Tracer (Volumetric Fog, God-Rays, Wolken & Tag/Nacht)
- [x] **Ziel:** Kino-Stimmung für Außen- und Innen-Szenen direkt im WebGL2-Path-Tracer.
- [x] **Features:**
  - [x] **Volumetric Fog & God-Rays:** Lichtstrahlen durch Nebel, Fenster, Schluchten und Wälder (echtes Raymarching mit Henyey-Greenstein-Streuung, Höhenabfall, Shadow-Transmittance & Emissive-Laternen-Halos).
  - [x] **Prozeduraler Wolken-Himmel & Tag/Nacht-Zyklus:** Weiche FBM-Wolken-Schichten mit Eigenbeschattung, physikalischer Sonnenauf-/untergang sowie Nachthimmel mit Mond, Mondlicht & Sternenfeld.
  - [x] **Erweitertes Wasser:** Prozedurale Wellen-Normalen, realistische Brechung und funkelnde Reflexionen.

### AV-3: 4K / 8K Tiled High-Res Path-Tracer Export
- [x] **Ziel:** Druck- und Poster-reife Ultra-HD-Renders direkt aus dem Browser ohne GPU-Timeout.
- [x] **Features:**
  - [x] **Automatisches Kachel-Rendering (Tiled Rendering):** Das Zielbild wird in optimierte Kacheln (mit nahtlosem Denoiser-/Bokeh-Überlappungsrand) zerlegt, sauber mit voller Sample-Zahl gerendert und verlustfrei als **4K / 8K PNG** (Blob-Download & Abbruch-Option) zusammengesetzt — stabil auch auf Laptops & Chromebooks.

### AV-4: 360°-Panorama-Export (VR & Skybox)
- [x] **Ziel:** Voxel-Welten immersiv erlebbar machen oder als eigene Umgebungs-Map weiterverwenden.
- [x] **Features:**
  - [x] **Equirectangular 360°-Kamera im Path-Tracer:** Nahtloses 2:1-Panorama (`2K` / `4K` / `8K`, automatisch gekachelt & exakt nivellierter Horizont) für VR-Brillen, 360°-Web-Viewer, YouTube-360° oder als eigene Skybox in Unity, Godot, Unreal & Blender.

### AV-5: Landschafts-Sculpting-Brushes & Auto-Biome Painting
- [ ] **Ziel:** Organische Berge, Inseln, Täler und Höhlen in Sekunden formen und automatisch realistisch bemalen.
- [ ] **Features:**
  - [ ] **3D-Terrain-Brushes:** `Raise`, `Lower / Carve`, `Smooth` und `Erode` mit regelbarem Radius & Stärke.
  - [ ] **Auto-Biome / Slope-Painting:** Automatisches Einfärben anhand von Höhe und Hangneigung (z. B. Sand am Ufer, Gras auf Ebenen, Fels an steilen Klippen, Schnee auf Gipfeln).

---

## Empfohlene Umsetzungs-Reihenfolge (Quick Wins zuerst)
1. **Sprint 1 — Visual Leap:** `MV-1` (Echtzeit Voxel-AO) + `MV-2` (Ortho / Isometric Kamera)
2. **Sprint 2 — Core Modeling Power:** `MV-3` (3D-Selection + Move/Copy/Paste) + `MV-4` (Rotate 90°, Flip, Hollow, Scale 2×, Crop)
3. **Sprint 3 — Painter's Joy:** `MV-5` (Noise/Dither Paint Brush + Pattern Stamp) + `MV-6` (2D Slice Mode)
4. **Sprint 4 — Animator & Engine Ready:** `VE-1` (Easing + Mirror Pose) + `VE-2` (3D Pivot Gizmo) + `VE-3` (Animated GLB + Texture Atlas)
5. **Sprint 5 — Next-Gen Suite:** `BB-1` (Mesh/PNG/VoxEdit Importer) + `MV-7` (Turntable Export + Fog/DoF + Path Tracer) + `BB-3` (IndexedDB Auto-Save)
6. **Sprint 6 — Stabilization, Cinematic Showcase & World Builder:** `PT-1` (Path-Tracer Re-Run/Schneegestöber-Fix) + `UI-1` (Eigene VoxelBench-PopUps & Modul-Settings) + `CAM-1` / `CAM-2` (3D-Kamerafahrten & AnimGIF/MP4/WebM-Export) + `WORLD-1` (Large-World & City Builder)
7. **Sprint 7 — Studio Ecosystem, Manual & Director Mode:** `DOC-1` (Durchsuchbares Manual & Interaktive Tutorials) + `DIR-1` (Multi-Camera Director) + `PRES-1` (Lighttracer-Showcase-Modus) + `LIB-1` (Kitbash-Library / Asset Store) + `FX-1` (Partikel & Generatoren) + `MOD-1` (Blueprints) + `ECO-1` (Support-Button & Community-Exporte)
8. **Sprint 8 — Avoyd Parity & Mega-World Cinematics:** `AV-1` (Minecraft `.schem`/`.litematic`/`.mca` Importer) + `AV-2` (Volumetric Fog, God-Rays & Wolken) + `AV-3` (4K/8K Tiled Render) + `AV-4` (360° VR/Skybox Panorama) + `AV-5` (Terrain Sculpting & Auto-Biome)
