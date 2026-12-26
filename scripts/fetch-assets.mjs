/**
 * Downloads the CC0 source assets from Poly Haven and turns them into small web-ready files.
 *
 *   node scripts/fetch-assets.mjs            fetch everything that is missing
 *   node scripts/fetch-assets.mjs --rebuild  re-optimise from the cached originals
 *
 * Originals are cached in .assets-src/ (git-ignored); optimised output goes to public/assets/.
 * Models are decimated, welded and meshopt-compressed. Textures become 1k WebP.
 */
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const HEADERS = { 'User-Agent': 'isg-asset-fetch/1.0' };
const SRC = '.assets-src';
const OUT = 'public/assets';
const rebuild = process.argv.includes('--rebuild');

/** id -> keep ratio for the simplifier, max texture size */
const MODELS = {
  desk_lamp_arm_01: { ratio: 0.6, tex: 1024 },
  bronze_whale_statue: { ratio: 1, tex: 1024 },
  street_lamp_01: { ratio: 0.16, tex: 512, error: 0.03 },
  covered_car: { ratio: 0.35, tex: 1024, error: 0.01 },
  fire_hydrant: { ratio: 0.25, tex: 512 },
  metal_trash_can: { ratio: 0.25, tex: 512 },
  modular_fire_escape: { ratio: 0.5, tex: 512 },
  book_encyclopedia_set_01: { ratio: 0.5, tex: 1024 },
  mantel_clock_01: { ratio: 0.4, tex: 512 },
  modern_arm_chair_01: { ratio: 0.3, tex: 512 },
  exterior_aircon_unit: { ratio: 0.3, tex: 512 },
  horse_statue_01: { ratio: 1, tex: 4 }, // only its shape is used: the sand horse of Giza
  Lantern_01: { ratio: 0.3, tex: 512, error: 0.01 },
  stone_fire_pit: { ratio: 1, tex: 512 },
  throw_pillows_01: { ratio: 0.7, tex: 512 },
  brass_pot_01: { ratio: 1, tex: 512 },
};

/** id -> output size */
const TEXTURES = {
  wood_table_worn: 1024,
  dark_wood: 1024,
  asphalt_02: 1024,
  snow_02: 1024,
  red_brick_03: 1024,
  red_bricks_04: 1024,
  factory_brick: 1024,
  painted_plaster_wall: 1024,
  worn_plaster_wall: 1024,
  sandstone_blocks_05: 1024,
  concrete_pavement_02: 1024,
  wood_floor_worn: 1024,
  coral_mud_01: 1024,
  stone_brick_wall_001: 1024,
  roof_slates_03: 1024,
  sand_03: 1024,
  sandstone_cracks: 1024,
};

const exists = (p) => stat(p).then(() => true, () => false);

async function download(url, path) {
  if (await exists(path)) return;
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, Buffer.from(await res.arrayBuffer()));
}

const listFiles = async (id) => {
  const res = await fetch(`https://api.polyhaven.com/files/${id}`, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} for ${id}`);
  return res.json();
};

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

async function model(id, { ratio, tex, error = 0.004 }) {
  const out = join(OUT, 'models', `${id}.glb`);
  if (!rebuild && (await exists(out))) return;
  const dir = join(SRC, id);
  const main = join(dir, `${id}.gltf`);
  if (!(await exists(main))) {
    const files = await listFiles(id);
    const entry = files.gltf['1k'].gltf;
    for (const [rel, f] of Object.entries(entry.include ?? {})) await download(f.url, join(dir, rel));
    await download(entry.url, main);
  }
  const doc = await io.read(main);
  const steps = [dedup(), prune(), weld()];
  if (ratio < 1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error }));
  steps.push(
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tex, tex], quality: 82 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  await doc.transform(...steps);
  await mkdir(dirname(out), { recursive: true });
  await io.write(out, doc);
  console.log('model  ', id, ((await stat(out)).size / 1024).toFixed(0) + ' KB');
}

async function texture(id, size) {
  const jobs = [
    ['Diffuse', 'diff', { quality: 80 }],
    ['nor_gl', 'nor', { quality: 88 }],
    ['arm', 'arm', { quality: 80 }],
  ];
  let files;
  for (const [key, suffix, opts] of jobs) {
    const out = join(OUT, 'tex', `${id}_${suffix}.webp`);
    if (!rebuild && (await exists(out))) continue;
    const src = join(SRC, 'tex', `${id}_${suffix}.jpg`);
    if (!(await exists(src))) {
      files ??= await listFiles(id);
      await download(files[key]['1k'].jpg.url, src);
    }
    await mkdir(dirname(out), { recursive: true });
    const buf = await sharp(await readFile(src)).resize(size, size).webp(opts).toBuffer();
    await writeFile(out, buf);
    console.log('texture', id, suffix, (buf.length / 1024).toFixed(0) + ' KB');
  }
}

for (const [id, opts] of Object.entries(MODELS)) await model(id, opts).catch((e) => console.error('FAILED', id, e.message));
for (const [id, size] of Object.entries(TEXTURES)) await texture(id, size).catch((e) => console.error('FAILED', id, e.message));
