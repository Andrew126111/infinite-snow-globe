import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { rng } from '../core/math';
import { CameraUniforms } from '../core/gpu';
import type { Portal } from '../core/portal';
import { noise } from '../materials/noise';
import {
  type N, Break, Fn, If, Loop, cameraPosition, clamp, cross, cubeTexture, dot, float, int, interleavedGradientNoise, length, mix, normalize, positionWorld, pow, reflect, refract,
  screenCoordinate, select, smoothstep, texture, uniform, vec2, vec3, vec4,
} from '../core/tsl';

/**
 * Shader side of a portal: what light does between the room, the glass and the world inside.
 *
 * The inner world has already been drawn to a texture by a second camera. The glass bends each view
 * ray, then searches along the bent ray for the place where it meets the inner world, using that
 * picture's depth. That gives correct magnification and parallax, which a simple "shift the pixels"
 * refraction cannot.
 */
export class GlassOptics {
  readonly innerCamera = new CameraUniforms();
  readonly centre = uniform(new THREE.Vector3());
  readonly radius = uniform(0.08);
  readonly toInner = uniform(new THREE.Matrix4());
  readonly scale = uniform(1);
  readonly ior = uniform(CONFIG.globe.ior);
  /** 0 = heavy refracting glass, 1 = open hole */
  readonly open = uniform(0);
  /** strength of fingerprints and dust */
  readonly dirt = uniform(1);
  /** direction to the brightest nearby light and its colour, for dirt and caustics */
  readonly lampDir = uniform(new THREE.Vector3(-0.6, 0.7, 0.2).normalize());
  readonly lampColor = uniform(new THREE.Color(1.0, 0.62, 0.3));
  /** where the tiny air bubble floats, relative to the centre */
  readonly bubble = uniform(new THREE.Vector3(0.018, 0.052, 0.03));
  readonly bubbleRadius = uniform(0.0034);

  /** 1 = the globe is full of whirling snow; hides a world that is still loading, then clears */
  readonly veil = uniform(0);
  readonly time = uniform(0);
  /** colour of the liquid, and how quickly it swallows what is behind it */
  readonly liquid = uniform(new THREE.Vector4(1, 1, 1, 0));

  constructor(
    private readonly innerColor: THREE.Texture,
    private readonly innerDepth: THREE.Texture,
    readonly outerCube: THREE.CubeTexture,
    private readonly smudges: THREE.Texture,
    /** height of the desk under the globe centre, for reflections that hit the desk */
    private readonly deskDrop: number,
  ) {}

  update(portal: Portal, innerCamera: THREE.PerspectiveCamera): void {
    this.centre.value.copy(portal.position);
    this.radius.value = portal.outerRadius;
    this.toInner.value.copy(portal.toInner);
    this.scale.value = portal.scale;
    this.innerCamera.update(innerCamera);
  }

  /** Light arriving from the room along a direction. Rays that go down are corrected to hit the desk where it really is. */
  room(from: N, dir: N): N {
    const rel = from.sub(this.centre).toVar();
    const t = select(dir.y.lessThan(-0.02), rel.y.add(this.deskDrop).div(dir.y.negate().max(0.02)), float(3));
    return cubeTexture(this.outerCube, rel.add(dir.mul(clamp(t, 0, 3)))).rgb;
  }

  /**
   * Follows a ray (inner metres) until it meets the inner world. Returns colour and coverage.
   * First even steps along the ray looking for the moment it dips behind the picture's depth, then
   * a few halvings to find the exact spot. Dips much deeper than a building are ignored: there the
   * ray is passing behind something, not hitting it.
   */
  trace(origin: N, dir: N, maxDistance: N): N {
    const cam = this.innerCamera;
    const steps = 20;
    const thick = maxDistance.mul(0.13);
    const t = maxDistance.toVar();
    const st = vec2(0.5).toVar();
    const behind = float(0).toVar();
    const probe = (at: N): void => {
      const clip = cam.viewProjection.mul(vec4(origin.add(dir.mul(at)), 1)).toVar();
      st.assign(vec2(clip.x.div(clip.w).mul(0.5).add(0.5), float(0.5).sub(clip.y.div(clip.w).mul(0.5))));
      behind.assign(clip.w.sub(cam.viewDistance(texture(this.innerDepth, st).level(0).r)));
    };
    const jitter = interleavedGradientNoise(screenCoordinate.xy);
    Loop({ start: int(1), end: int(steps + 1), type: 'int' }, ({ i }: { i: N }) => {
      const at = float(i).sub(jitter.mul(0.5)).div(steps).mul(maxDistance);
      probe(at);
      If(behind.greaterThan(0).and(behind.lessThan(thick)), () => {
        t.assign(at);
        Break();
      });
    });
    const width = maxDistance.div(steps).mul(0.5).toVar();
    Loop({ start: int(0), end: int(5), type: 'int' }, () => {
      probe(t);
      t.addAssign(select(behind.greaterThan(0).and(behind.lessThan(thick)), width.negate(), width));
      width.mulAssign(0.5);
    });
    probe(clamp(t, 0, maxDistance));
    return texture(this.innerColor, st).level(0).min(vec4(1e4, 1e4, 1e4, 1)); // glows add to alpha too, so cap it
  }

  /** Full look of the filled globe at a point on its surface (outer world position and normal). */
  readonly surface = (point: N, normal: N): N => {
    const wobble = noise(normal.xy.mul(0.35)).rg.sub(0.5);
    const n = normalize(normal.add(vec3(wobble, 0).mul(0.012))).toVar();
    const view = normalize(point.sub(cameraPosition)).toVar();
    const facing = clamp(dot(view.negate(), n), 0.001, 1).toVar();
    const fresnel = float(0.04).add(float(0.96).mul(pow(float(1).sub(facing), 5))).toVar();

    const bent = normalize(refract(view, n, float(1).div(this.ior)));
    const inside = normalize(mix(bent, view, this.open)).toVar();
    const chord = dot(inside.negate(), n).max(0).mul(2).mul(this.radius).toVar();
    const seen = this.trace(this.toInner.mul(vec4(point, 1)).xyz, normalize(this.toInner.mul(vec4(inside, 0)).xyz), chord.mul(this.scale)).toVar();

    // whatever the inner world does not cover shows the room behind, flipped by the ball of water
    const exit = point.add(inside.mul(chord)).toVar();
    const exitNormal = normalize(exit.sub(this.centre)).negate();
    const out = refract(inside, exitNormal, this.ior).toVar();
    const behindDir = select(length(out).lessThan(0.1), reflect(inside, exitNormal), out);
    const behind = this.room(exit, normalize(behindDir)).mul(vec3(0.9, 0.95, 0.96));
    const through = seen.rgb.add(behind.mul(float(1).sub(seen.a))).toVar();

    // coloured water: the further light travels through it, the more it takes on its colour
    const soak = float(1).sub(this.liquid.w.mul(chord).div(this.radius).negate().exp());
    const glow = dot(n, this.lampDir).mul(0.35).add(0.65);
    through.assign(mix(through, this.liquid.xyz.mul(glow), soak.mul(this.open.oneMinus())));

    // blizzard
    const whirl = inside.xy.mul(0.4).add(n.xy.mul(0.35)).toVar();
    const gust = noise(whirl.mul(0.8).add(vec2(this.time.mul(0.05), this.time.mul(-0.03)))).r.mul(0.6).add(noise(whirl.mul(2.3).add(vec2(this.time.mul(-0.09), this.time.mul(0.06)))).g.mul(0.5));
    const flurry = smoothstep(0.83, 0.95, noise(whirl.mul(1.9).add(vec2(this.time.mul(0.11), this.time.mul(-0.17)))).b).mul(0.35);
    const storm = mix(vec3(0.3, 0.34, 0.42), this.lampColor.mul(0.62), clamp(dot(n, this.lampDir).mul(0.6).add(0.25), 0, 1)).mul(gust.mul(0.9).add(flurry).add(0.1));
    through.assign(mix(through, storm, smoothstep(gust.mul(0.6), gust.mul(0.6).add(0.4), this.veil)));

    // the air bubble: a tiny ball that bends light the other way
    const toBubble = this.bubble.add(this.centre).sub(point).toVar();
    const along = dot(toBubble, inside);
    const miss = length(toBubble.sub(inside.mul(along))).div(this.bubbleRadius).toVar();
    const rim = smoothstep(0.55, 0.96, miss).mul(smoothstep(1.06, 0.98, miss));
    const glint = smoothstep(0.32, 0.0, length(toBubble.sub(inside.mul(along)).div(this.bubbleRadius).add(vec3(0.3, 0.38, 0))));
    through.assign(mix(through, behind.mul(0.35), rim.mul(0.75)).add(this.lampColor.mul(glint.mul(1.6))).mul(1));

    // reflections: the sharp outer face, plus a fainter, slightly offset one from the inner face
    const bounce = reflect(view, n);
    const second = reflect(view, normalize(n.add(vec3(0.03, -0.02, 0))));
    const mirror = this.room(point, bounce).mul(fresnel).add(this.room(point, second).mul(fresnel.mul(0.35)));

    // fingerprints and dust scatter lamp light instead of letting it through
    const dirt = texture(this.smudges, n.xy.mul(0.5).add(0.5)).rgb.toVar();
    const lit = clamp(dot(n, this.lampDir).mul(0.6).add(0.4), 0, 1);
    const grime = dirt.r.mul(0.05).add(dirt.g.mul(0.3)).add(dirt.b.mul(0.12)).mul(this.dirt);
    const solid = float(1).sub(this.open);
    return through
      .mul(float(1).sub(fresnel.mul(solid)))
      .add(mirror.mul(solid))
      .add(this.lampColor.mul(grime).mul(lit).mul(solid).mul(0.55));
  };

  /** The heavy glass ball. */
  glassMaterial(): THREE.NodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial();
    m.colorNode = Fn(() => {
      const p = positionWorld;
      return vec4(this.surface(p, normalize(p.sub(this.centre))), 1);
    })();
    m.fog = false;
    return m;
  }

  /** What you see where the glass is gone: the inner world, straight on. */
  holeMaterial(): THREE.NodeMaterial {
    // drawn after the room but without depth, so shards that fly into the globe are not hidden by it
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    m.colorNode = Fn(() => {
      const clip = this.innerCamera.viewProjection.mul(this.toInner.mul(vec4(positionWorld, 1)));
      const st = vec2(clip.x.div(clip.w).mul(0.5).add(0.5), float(0.5).sub(clip.y.div(clip.w).mul(0.5)));
      const c = texture(this.innerColor, st).level(0).min(vec4(1e4, 1e4, 1e4, 1));
      const view = normalize(positionWorld.sub(cameraPosition));
      return vec4(c.rgb.add(cubeTexture(this.outerCube, view).rgb.mul(float(1).sub(c.a))), 1);
    })();
    m.fog = false;
    return m;
  }
}


/** Rotates a vector around a unit axis (Rodrigues). */
export const rotateAround = (v: N, axis: N, angle: N): N => {
  const c = angle.cos();
  return v.mul(c).add(cross(axis, v).mul(angle.sin())).add(axis.mul(dot(axis, v).mul(float(1).sub(c))));
};

/**
 * Dirt map for the glass: r = finger grease with ridges, g = dust specks, b = hairline scratches.
 * Drawn once on a canvas and shared by every globe.
 */
let smudges: THREE.CanvasTexture | null = null;
export const smudgeTexture = (): THREE.CanvasTexture => (smudges ??= drawSmudges());
function drawSmudges(seed = 5): THREE.CanvasTexture {
  const S = 1024;
  const random = rng(seed);
  const layer = (draw: (g: CanvasRenderingContext2D) => void): Uint8ClampedArray => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, S, S);
    draw(g);
    return g.getImageData(0, 0, S, S).data;
  };
  const prints = layer((g) => {
    const print = (x: number, y: number, size: number, angle: number, strength: number): void => {
      g.save();
      g.translate(x, y);
      g.rotate(angle);
      g.scale(1, 1.38);
      g.beginPath();
      g.arc(0, 0, size, 0, Math.PI * 2);
      g.clip();
      g.lineWidth = 1.7;
      for (let r = 2; r < size * 1.5; r += 4.1) {
        g.strokeStyle = `rgba(255,255,255,${strength * (0.45 + 0.55 * random())})`;
        g.beginPath();
        for (let a = 0; a <= 6.4; a += 0.16) {
          const w = r + Math.sin(a * 2 + r * 0.05) * 5 + Math.sin(a * 5) * 1.4;
          const px = Math.cos(a) * w;
          const py = Math.sin(a) * w * 0.86 + size * 0.22;
          if (a === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.stroke();
      }
      g.restore();
    };
    // a hand that picked it up: thumb low on one side, four fingers on the other
    print(S * 0.71, S * 0.43, 34, 0.5, 0.42);
    print(S * 0.76, S * 0.53, 32, 0.62, 0.34);
    print(S * 0.735, S * 0.625, 28, 0.75, 0.25);
    print(S * 0.27, S * 0.56, 40, -0.55, 0.36);
    print(S * 0.42, S * 0.24, 30, 0.1, 0.16);
    g.filter = 'blur(26px)';
    for (let i = 0; i < 7; i++) {
      g.fillStyle = `rgba(255,255,255,${0.05 + random() * 0.08})`;
      g.beginPath();
      g.ellipse(S * (0.2 + random() * 0.6), S * (0.2 + random() * 0.6), 60 + random() * 90, 20 + random() * 40, random() * 3, 0, 7);
      g.fill();
    }
  });
  const dust = layer((g) => {
    for (let i = 0; i < 620; i++) {
      g.fillStyle = `rgba(255,255,255,${0.15 + random() * 0.6})`;
      g.beginPath();
      g.arc(random() * S, random() * S, 0.5 + random() * random() * 1.8, 0, 7);
      g.fill();
    }
    for (let i = 0; i < 16; i++) {
      const x = random() * S;
      const y = random() * S;
      g.strokeStyle = `rgba(255,255,255,${0.2 + random() * 0.3})`;
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x + random() * 30 - 15, y + random() * 30, x + random() * 40 - 20, y + random() * 40, x + random() * 50 - 25, y + random() * 50 - 25);
      g.stroke();
    }
  });
  const scratches = layer((g) => {
    for (let i = 0; i < 26; i++) {
      const x = random() * S;
      const y = random() * S;
      const a = random() * 6.28;
      const l = 30 + random() * 160;
      g.strokeStyle = `rgba(255,255,255,${0.12 + random() * 0.4})`;
      g.lineWidth = 0.6 + random() * 0.6;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 6, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  });
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    img.data[i * 4] = prints[i * 4]!;
    img.data[i * 4 + 1] = dust[i * 4]!;
    img.data[i * 4 + 2] = scratches[i * 4]!;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

