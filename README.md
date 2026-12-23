# Rock smasher

Generates procedural rocks, renders them with parallax occlusion mapping, lets you crack and fracture them with a hammer, pick or explosive, and exports game-ready assets.

Live: https://dstewart3919.github.io/rock-smasher/

## Features
- Breaks: rough, uneven break faces that still fit together; veins, layers and mineral specks run through the stone so break faces match the outside. Physics runs on its own thread with tight convex-hull collisions. Shadows sharpen where pieces touch the ground and soften further out, and cover pieces thrown far.
- Rendering: temporal anti-aliasing (TAA) with a light sharpen, crisp distance-field cracks, shadows redrawn only when something moves, a cheap shader for pieces that are small on screen, and surfaces that load at 512 px then sharpen to 2048 px (1024 on phones). Breaking runs on background threads.
- The sun circles slowly overhead (one lap a minute, adjustable speed and height) with a small glowing halo marking it, so shadows and highlights sweep around the rock.
- Cut gems: round brilliant, emerald cut, hexagon, long hexagon, trillion, pentagon and pyramid in twelve gem colours, with brilliance and fire shading; a scattered field gives each gem its own cut and colour.
- Rock types: shale, gneiss, schist, conglomerate, breccia, pumice, tuff, diorite and gabbro, quartzite, serpentinite, boulders, pebbles, slabs, cliff faces, canyon walls, mountain slabs, spires, hoodoos, arches, fangs, lava, ice, and crystal formations (clusters, points, long crystals, druzy and split geodes, bursts, cubic crystals).
- Shading: triplanar parallax occlusion with cracks cut into the relief; ice and crystal refraction; emissive lava with bloom; glowing crystals; wetness; day, sunset, night and cave lighting.
- Smashing: hammer, pick and blast tools; fractal cracks; Voronoi fracture; pieces collide with each other (48-plane k-DOP hulls); chips, sparks and embers; per-material sounds; slow motion and replay.
- Scatter: a field of smaller smashable rocks around the main one.
- Export: GLB with LOD0 to LOD2 and UCX convex collision hulls; baked albedo, normal, ORM, 16-bit height, emissive or transmission maps; broken pieces and a pre-fractured version with textured fracture faces; batch export of variations.
- Performance: Auto, High and Low modes; Auto drops quality by itself when frames get slow.

## Files
- `index.html`, `js/main.js`: viewport, shaders, rock types, tools, replay, scatter, export.
- `js/rock.js`: rock mesh and forms, crystal formations, crack growth, Voronoi fracture with capped pieces, rigid bodies with piece-to-piece contacts. Pure JS.
- `js/texworker.js`: stone, ice, lava, crystal and metal materials written against the Parallax Texture Generator `def()` API.
- `js/fx.js`: chips, sparks and synthesized impact sounds.
- `js/sky.js`: sky dome and lighting presets.
- `vendor/parallax-texture-generator/lib.js`: the material library from `../parallax-texture-generator`, unmodified, run in Web Workers. The POM shader core in `main.js` is adapted from the same tool.
- `vendor/dynamic-plants/core/`: `tree.js` (growRecursive drives the crack fractal), `rng.js`, `zip.js`, `png.js` from DynamicPlants, unmodified.

No build step. three.js r160 loads from jsDelivr.
