# Third-party assets

All downloaded assets are freely licensed. Everything else in this repo
(code, procedural models, synthesized audio) is original to Blazeroads.

| Asset | Source | License |
|---|---|---|
| Ferrari 458 GLB (`public/models/ferrari.glb`, DRACO) | three.js examples repository (`examples/models/gltf/ferrari.glb`) | MIT (repo license) |
| DRACO decoder (`public/draco/`) | three.js npm package (`examples/jsm/libs/draco/gltf`) | BSD-3-Clause (Khronos Draco) |
| Asphalt PBR set (`public/textures/asphalt_02/`) | Poly Haven `asphalt_02` | CC0 1.0 |
| Gravel PBR set (`public/textures/gravel/`) | Poly Haven `gravel` | CC0 1.0 |
| Grass PBR set (`public/textures/grass/`) | Poly Haven `grass_ground` | CC0 1.0 |
| Sky HDRI (`public/hdri/kloofendal_43d_clear_1k.hdr`) | Poly Haven `kloofendal_43d_clear` | CC0 1.0 |
| Fir tree GLB (`public/models/fir-tree.glb`, meshopt) | Poly Haven `fir_sapling` (origin sapling only, simplified to ~11k tris, WebP 1024) | CC0 1.0 |
| Pine tree GLB (`public/models/pine-tree.glb`, meshopt) | Poly Haven `pine_sapling_small` (origin sapling only, simplified to ~14k tris, WebP 1024) | CC0 1.0 |
| Broadleaf tree GLB (`public/models/broadleaf-tree.glb`, meshopt) | Poly Haven `tree_small_02` (simplified to ~7k tris, WebP 1024) | CC0 1.0 |

Poly Haven textures were resized to 1024px and re-encoded as WebP for the web;
road markings are composited onto `asphalt_02` at runtime (see
`src/world/roadMesh.js`). Poly Haven is credited on the start screen per their
API terms.
