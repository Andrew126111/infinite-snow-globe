import { Quaternion, Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import type { Pose} from '../core/math';
import { clamp, hermite, lerp, lookQuat, smoothstep } from '../core/math';

/** Everything the dive needs at one moment, worked out from its progress alone so it runs backwards perfectly. */
export interface DiveState {
  /** how far cracks have raced from the impact, radians on the glass */
  crack: number;
  /** seconds of shard flight */
  shardTime: number;
  /** 0 = refracting glass, 1 = open hole */
  open: number;
  /** extra refraction as the glass fills the view */
  bend: number;
  /** size of the inner world for the viewer: 0 model, 1 full scale */
  presence: number;
  /** speed of time inside, 1 = normal */
  timeScale: number;
  /** 0..1, sound behind glass */
  muffle: number;
  /** short bump at the impact, for camera shake and light */
  impact: number;
}

export function diveState(u: number): DiveState {
  const d = CONFIG.dive;
  const slow = smoothstep(d.impact - 0.02, d.impact + 0.03, u) * (1 - smoothstep(d.slowEnd - 0.05, d.slowEnd + 0.05, u));
  // Shard clock: a fast start at the impact, a crawl through the slow motion, then full speed.
  let shardTime = 0;
  const steps = 40;
  if (u > d.impact) {
    const h = (u - d.impact) / steps;
    for (let i = 0; i < steps; i++) {
      const x = d.impact + (i + 0.5) * h;
      const s = smoothstep(d.impact + 0.004, d.impact + 0.024, x) * (1 - smoothstep(d.slowEnd - 0.05, d.slowEnd + 0.06, x));
      shardTime += lerp(1, d.slowTime, s) * h * CONFIG.journey.diveSeconds;
    }
  }
  return {
    // cracks jump, pause and jump again, then race outwards at the impact
    crack: 0.16 * smoothstep(d.crackStart, d.crackStart + 0.012, u) + 0.3 * smoothstep(d.crackStart + 0.05, d.crackStart + 0.066, u) + 0.5 * smoothstep(d.impact - 0.045, d.impact - 0.025, u) + 0.75 * smoothstep(d.impact - 0.008, d.impact + 0.03, u),
    shardTime,
    open: smoothstep(d.impact, d.cross - 0.005, u),
    bend: d.bend * smoothstep(0.02, d.impact - 0.04, u) ** 2,
    presence: smoothstep(d.crackStart, d.cross - 0.02, u),
    timeScale: lerp(1, d.slowTime, slow),
    muffle: smoothstep(0.02, d.impact - 0.05, u) * (1 - smoothstep(d.impact, d.impact + 0.04, u)),
    impact: smoothstep(d.impact - 0.012, d.impact + 0.004, u) * (1 - smoothstep(d.impact + 0.004, d.impact + 0.12, u)),
  };
}

/**
 * The camera's path through the glass, in the INNER world's metres from start to finish.
 * The first half happens in the outer room, but because one set of coordinates covers the whole
 * move, there is no joint where speed or direction could jump.
 */
export class DivePath {
  readonly impact = new Vector3();
  private readonly ts: number[];
  private readonly points: Vector3[];
  private readonly q0 = new Quaternion();
  private readonly q1 = new Quaternion();
  private readonly qm = new Quaternion();
  private readonly target = new Vector3();

  constructor(
    private readonly start: Pose,
    private readonly end: Pose,
    centre: Vector3,
    radius: number,
    dir: Vector3,
  ) {
    const d = CONFIG.dive;
    const n = dir.clone().normalize();
    this.impact.copy(n);
    const at = (k: number): Vector3 => centre.clone().addScaledVector(n, radius * k);
    this.ts = [0, d.crackStart, d.impact, d.cross, d.slowEnd, 1];
    this.points = [start.pos.clone(), at(1.62), at(1.13), at(1.0), at(0.8), end.pos.clone()];
    // looking into the globe, slightly down at the city
    this.target.copy(centre).addScaledVector(n, -radius * 0.2);
    lookQuat(at(1.1), this.target, this.qm);
  }

  sample(u: number, out: Pose): Pose {
    const axis = (k: 'x' | 'y' | 'z'): number =>
      hermite(this.ts, this.points.map((p) => p[k]), u, true);
    out.pos.set(axis('x'), axis('y'), axis('z'));
    const d = CONFIG.dive;
    const a = smoothstep(0, d.impact, u);
    const b = smoothstep(d.cross - 0.04, 1, u);
    this.q0.slerpQuaternions(this.start.quat, this.qm, a);
    this.q1.copy(this.end.quat);
    out.quat.slerpQuaternions(this.q0, this.q1, b);
    const punch = Math.sin(clamp((u - 0.18) / 0.7) * Math.PI);
    out.fov = lerp(this.start.fov, this.end.fov, smoothstep(0.3, 0.95, u)) + CONFIG.dive.fovPunch * punch * punch;
    return out;
  }
}
