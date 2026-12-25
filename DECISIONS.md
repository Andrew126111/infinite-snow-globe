# Decisions

- **New `infinite-snow-globe` folder**: `~/Dev` already holds other projects.
- **One WebGPURenderer, TSL shaders only**: the same shader code compiles to WGSL and GLSL, so WebGL2 is a real fallback and not a second codebase.
- **CC0 Poly Haven assets, optimised by a script**: real scanned brick, wood and snow look better than code-made ones. `scripts/fetch-assets.mjs` makes it repeatable.
- **System Chrome for Playwright** (`playwright-core`): no browser download, nothing written outside the project folder.
