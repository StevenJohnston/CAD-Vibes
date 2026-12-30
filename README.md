# CAD-Vibes

A zero-build-step, browser-based **Parametric 3D CAD Studio** built with Three.js and native ES modules. Design, inspect, customize, pack onto print beds, and export watertight STL files (individual or ZIP) right from the browser.

## Projects

- **Inland Grinder Splash Shield** — Open-top, open-front 15"×13"×13" stained glass grinder splash enclosure with 4 tabletop-mating grinder foot cutouts (9.5"×7.5", Ø2"), rear 3-prong cord pass-through + 2-piece snap-in splash grommet, and zero-support modular interlocking panels.
- **Stained Glass Corner Stand** — Connected or 2-piece minimal bottom-corner stained glass display stand with auto center-of-mass anti-tip depth.
- **Tapered Inlay Tray** — Custom-fit 5° tapered hollow inlay tray with back protrusion, tunable corner radii, and pebble floor texture/swatch gauge.
- **100mm Window Exhaust Duct** — Constant-area corner & sill-offset 100 mm (4") flex duct to 2×2 window seal adapter.
- **100% Printable Angle-izer** — Max-diagonal flat-print multi-angle template tool with FDM coarse threads, flush T-bolts, star knobs, and 90° L-square.
- **Copper Foil Applicator** — Parametric stained glass tabletop dispenser & centering foiler with liner peeler, swap-in foil guides, and centering roller.
- **GT2 Belt Grooving Jig** — Zero-hardware Ring Saw companion fixture that threads directly onto a corded Mastercraft / Dremel rotary tool's removable nose shroud threads, enclosing a closed-loop 6 mm GT2 belt in a tight 4-sided anti-bow tunnel with 0.20 mm/flute printed depth barrel, tapered wedge lock pins, and a 4-in-1 nose thread finder gauge.
- **Zip Bag Vacuum Valve Tag** — Screw-in PETG/TPU umbrella check valve and gasket system that turns any zip bag into a vacuum bag.
- **Stained Glass Ring Saw** *(hidden by default in sidebar)* — Belt-driven parametric diamond ring saw with water sump, blade guides, and hardware-matched tolerances.

## Features

- **Zero build step** — Pure HTML, Tailwind CSS (CDN), and native ES modules with Three.js via import maps.
- **Parametric geometry engine** (`src/cad/`) — 2D/3D mesh builders, FDM-friendly threads, stencil text, print-bed auto-packer, and binary STL / ZIP export.
- **Interactive 3D viewport** — Multi-layer click-through part selection, piece hiding with undo/reset, per-part custom colors, exploded views, cross-sections, and tolerance gauge boards.

## Running Locally

Because the app uses native browser ES modules, serve the repository root over any local static HTTP server:

```bash
# Using Python
python -m http.server 8000

# Or using Node.js
npx serve .
```

Then open `http://localhost:8000` in your browser.

## Clip Testing (headless)

`src/cad/clip-test.js` checks whether parts interpenetrate — in the assembled
and exploded poses and across the **full** Demo / Build Guide animations
(uniform progress grid plus every clip `t0`/`t1` boundary). For each pair it
reports surface-penetration %, Monte-Carlo overlap volume as a % of the
smaller (or flexible) part, and maximum penetration depth. Tolerances are
material-aware: rigid plastics/hardware get near-zero allowances, while
flexible materials (TPU, silicone, rubber — matched by `meta.material`,
never by part id) get a bounded compression allowance, because the flexible
partner is what actually compresses. Pair overrides (e.g. modelled thread
engagement) are explicit and recorded in the report.

```bash
npm install                # installs three (devDependency, for headless tests only)
npm run test:clip          # unit tests for the clip engine
npm run clip:check         # demo + guide, 10x10 Size 00 M4 defaults
npm run clip:check -- --tour demo --config bayonet --json report.json
```

Exit code is non-zero when any pair exceeds its tolerance.

## Adding a New Project

1. Create a folder under `src/projects/<your-project-id>/` exporting a project definition object (`index.js`, `params.js`, `assembly.js`, and `parts/`).
2. Import and register it in `src/projects/registry.js`.
3. Optionally set `defaultHidden: true` to keep it tucked behind the sidebar reveal toggle.
