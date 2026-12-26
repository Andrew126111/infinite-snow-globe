import type * as THREE from 'three/webgpu';
import { STREET } from './space';

/** Width of the patch of street that has moon shadows, in metres. */
export const MOON_PATCH = 104;
/** The patch follows you in steps of about this many metres. */
const STEP = 2;

/**
 * Keeps the moon's shadow map around the part of the street you can see.
 *
 * Drawing it costs as much as drawing the street again, and almost nothing that throws a shadow
 * moves. So it is drawn when the patch steps along or something in it does move, and otherwise kept.
 */
export class Moonlight {
  private last = '';

  constructor(private readonly moon: THREE.DirectionalLight, private readonly from: THREE.Vector3) {
    moon.shadow.autoUpdate = false;
    moon.shadow.needsUpdate = true;
  }

  /**
   * @param z where on the street the patch should be
   * @param moving z of things that move and throw shadows; they only count near the patch
   * @param state anything else that changes which shadows there are
   */
  follow(z: number, moving: readonly number[], state: string): void {
    const { moon } = this;
    const texel = MOON_PATCH / moon.shadow.mapSize.x;
    const step = Math.round(STEP / texel) * texel; // whole texels, or the edges of shadows would crawl
    const at = Math.round(z / step) * step;
    moon.target.position.set(0, 0, at);
    moon.position.copy(moon.target.position).add(this.from);
    const now = `${at} ${state}`;
    if (now !== this.last || moving.some((m) => Math.abs(m - at) < MOON_PATCH / 2 + REACH)) moon.shadow.needsUpdate = true;
    this.last = now;
  }

  /** Still waiting to be drawn? */
  get due(): boolean {
    return this.moon.shadow.needsUpdate;
  }
}
/** Half a bus or whale, and how far a low moon stretches its shadow. */
const REACH = 14;

/** The place on the street the patch is centred on for a visitor at `z`. */
export const patchFor = (z: number, inside: boolean): number => (inside ? Math.min(40, Math.max(STREET.zFar, z - 24)) : 0);
