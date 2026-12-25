import * as THREE from 'three/webgpu';
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { breathe } from '../core/slices';
import { type N, float, normalMap, texture, uv, vec2 } from '../core/tsl';

const base = import.meta.env.BASE_URL + 'assets/';
// pictures are unpacked on another thread, already turned the way the graphics chip wants them
const pictureLoader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
const modelLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

let upload: ((t: THREE.Texture) => void) | null = null;
/** Lets loaders send textures to the graphics chip one at a time instead of all at once on first use. */
export function setUploader(f: (t: THREE.Texture) => void): void {
  upload = f;
}
async function send(t: THREE.Texture): Promise<void> {
  await breathe();
  upload?.(t);
}

export interface TextureSet {
  map: THREE.Texture;
  normal: THREE.Texture;
  /** ambient occlusion, roughness, metalness in r, g, b */
  arm: THREE.Texture;
}

/**
 * Loads files for one world and frees them together when that world is thrown away.
 * The browser's HTTP cache makes coming back cheap.
 */
export class AssetScope {
  private readonly models = new Map<string, Promise<THREE.Group>>();
  private readonly trash: { dispose(): void }[] = [];

  own<T extends { dispose(): void }>(thing: T): T {
    this.trash.push(thing);
    return thing;
  }

  async textures(id: string): Promise<TextureSet> {
    const load = async (suffix: string, srgb: boolean): Promise<THREE.Texture> => {
      const t = new THREE.Texture(await pictureLoader.loadAsync(`${base}tex/${id}_${suffix}.webp`));
      t.flipY = false; // the loader did that
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      await send(t);
      return this.own(t);
    };
    const [map, normal, arm] = await Promise.all([load('diff', true), load('nor', false), load('arm', false)]);
    return { map, normal, arm };
  }

  /** A scanned model. Loaded once per scope: asking again returns the same object. */
  model(id: string): Promise<THREE.Group> {
    let model = this.models.get(id);
    if (!model) {
      model = modelLoader.loadAsync(`${base}models/${id}.glb`).then(async (gltf: GLTF) => {
        gltf.scene.updateMatrixWorld(true);
        // Its parts end up in other meshes with other materials, so free them here and not with the scene.
        this.own({ dispose: () => disposeTree(gltf.scene) });
        const pictures = new Set<THREE.Texture>();
        gltf.scene.traverse((o) => {
          const m = (o as THREE.Mesh).material;
          if (m && !Array.isArray(m)) for (const v of Object.values(m)) if (v instanceof THREE.Texture) pictures.add(v);
        });
        for (const t of pictures) await send(t);
        return gltf.scene;
      });
      this.models.set(id, model);
    }
    return model;
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
    this.trash.length = 0;
  }
}

/** Frees every geometry, material and texture under an object. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
    (o as THREE.Light).dispose?.();
  });
}

export interface PbrOptions {
  /** metres covered by one repeat of the texture */
  size?: number;
  tint?: THREE.ColorRepresentation;
  /** scales the scanned roughness */
  roughness?: number;
  metalness?: number;
  normal?: number;
  /** clear varnish on top */
  coat?: number;
}

export interface PbrNodes {
  albedo: N;
  roughness: N;
  ao: N;
  normal: N;
}

/** The shader nodes for a scanned surface. Geometry UVs are in metres everywhere in this project. */
export function pbrNodes(set: TextureSet, o: PbrOptions = {}): PbrNodes {
  const st = uv().div(o.size ?? 1);
  const tint = new THREE.Color(o.tint ?? 0xffffff);
  const arm = texture(set.arm, st);
  return {
    albedo: texture(set.map, st).rgb.mul(tint),
    roughness: arm.g.mul(o.roughness ?? 1).clamp(0.04, 1),
    ao: arm.r,
    normal: normalMap(texture(set.normal, st), vec2(float(o.normal ?? 1))),
  };
}

export function pbr(set: TextureSet, o: PbrOptions = {}): THREE.MeshPhysicalNodeMaterial {
  const n = pbrNodes(set, o);
  const m = new THREE.MeshPhysicalNodeMaterial();
  m.colorNode = n.albedo;
  m.roughnessNode = n.roughness;
  m.aoNode = n.ao;
  m.normalNode = n.normal;
  m.metalness = o.metalness ?? 0;
  if (o.coat) {
    m.clearcoat = o.coat;
    m.clearcoatRoughness = 0.25;
  }
  return m;
}
