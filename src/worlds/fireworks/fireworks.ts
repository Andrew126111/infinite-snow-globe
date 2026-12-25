import * as THREE from 'three/webgpu';
import type { QualityLevel } from '../../config';
import { rng } from '../../core/math';
import {
  type N, Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, clamp, cos, cross, dot, exp, float, floor, fract, hash, instanceIndex, int, length, max, min, mix, normalize, pow, screenSize,
  select, sin, smoothstep, uint, uniform, uniformArray, uv, varyingProperty, vec2, vec3, vec4,
} from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import type { Tap } from '../types';
import { Frame, LIGHTS, SHELL_ROWS, SMOKE_ROWS } from './frame';
import { SALTS, SHELLS, type ShellType } from './shells';
import { ageOf, BLOCK, FIREWORKS, FLASH_GAP, type FireworkStyle, type Launch, makeLaunch, planShow, roundSparks, type Show, type ShowOptions, SLOTS, SMOKE_SLOTS } from './show';
import { arrives, SPEED_OF_SOUND, type SoundEvent } from './sounds';

/** Light on the surroundings, per style: big shells hang hundreds of metres away, Kingston's are among the people. */
const LIGHT_POWER: Record<FireworkStyle, number> = { 'new-york': 6, rio: 7, reykjavik: 2.4, kingston: 0.32 };
const GOLDEN = 2.39996323;
/** Keep only the newest of the visitor's own shells. */
const MAX_OWN = 8;

const vectors = (n: number): THREE.Vector4[] => Array.from({ length: n }, () => new THREE.Vector4());
const copy = (from: Float32Array, to: THREE.Vector4[], n: number): void => {
  for (let i = 0; i < n; i++) to[i]!.fromArray(from, i * 4);
};

/**
 * A firework show in two draw calls: all sparks, and all smoke.
 *
 * Nothing is simulated. `update(time)` works out which shells are in the air and hands their data to
 * the shader, which computes every spark's place from its age. Stop the clock and the sky freezes;
 * run it backwards and the balls close again, exactly the way they opened.
 */
export class Fireworks {
  /** add this to the scene */
  readonly group = new THREE.Group();
  readonly show: Show;
  /** 0..1, fades the whole show, its smoke and its light */
  readonly fade = uniform(1);
  /** brightness of the sparks */
  readonly brightness = uniform(1);
  /** strength of the light on the surroundings */
  readonly lightPower: N;
  /** metres per second */
  readonly wind = uniform(new THREE.Vector3(1.6, 0.15, 0.5));
  /** light the smoke gets from the night sky and the city */
  readonly smokeColour = uniform(new THREE.Color(0.012, 0.014, 0.02));
  /** how fast mist swallows the sparks, 1/metres */
  readonly mist = uniform(0.0006);
  /** the strongest bursts right now: position + softening², and colour x strength */
  readonly lightAt: N;
  readonly lightColour: N;
  readonly lightAmbient = uniform(new THREE.Vector3());
  /** called when a sound reaches the listener */
  onSound: ((e: SoundEvent) => void) | null = null;

  private readonly frame: Frame;
  private readonly calm = uniform(0);
  private readonly own: Launch[] = [];
  private readonly shellRows = vectors(SLOTS * SHELL_ROWS);
  private readonly blockRows: THREE.Vector4[];
  private readonly smokeRows = vectors(SMOKE_SLOTS * SMOKE_ROWS);
  private readonly lightAtRows = vectors(LIGHTS);
  private readonly lightColourRows = vectors(LIGHTS);
  private readonly sparks: THREE.Mesh;
  private readonly smoke: THREE.Mesh;
  private readonly random = rng(91);
  private last = NaN;
  private readonly lastEar = new THREE.Vector3();

  constructor(style: FireworkStyle, private readonly level: QualityLevel, options: ShowOptions = {}) {
    this.show = planShow(style, level, options);
    this.lightPower = uniform(LIGHT_POWER[style]);
    const q = FIREWORKS[level];
    this.frame = new Frame(q.sparks);
    this.blockRows = vectors(this.frame.blocks.length / 4);
    this.lightAt = uniformArray(this.lightAtRows, 'vec4');
    this.lightColour = uniformArray(this.lightColourRows, 'vec4');
    this.smoke = this.buildSmoke(q.puffs);
    this.sparks = this.buildSparks(q.rows);
    this.group.add(this.smoke, this.sparks);
  }

  /** How much is being drawn right now. */
  get stats(): { shells: number; sparks: number; puffs: number } {
    return { shells: this.frame.shellCount, sparks: this.frame.blockCount * BLOCK, puffs: this.frame.smokeCount * FIREWORKS[this.level].puffs };
  }

  /**
   * Shows the sky at `time`. Time may stand still, jump or run backwards.
   * @param eye camera and ear, in world metres
   * @param calm nothing may blink: bursts swell up slowly and nothing crackles
   */
  update(time: number, eye: THREE.Vector3, calm = false): void {
    const f = this.frame;
    f.fill([{ launches: this.own, period: Infinity }, { launches: this.show.launches, period: this.show.period }], time, calm, eye);
    copy(f.shells, this.shellRows, f.shellCount * SHELL_ROWS);
    copy(f.blocks, this.blockRows, f.blockCount);
    copy(f.smoke, this.smokeRows, f.smokeCount * SMOKE_ROWS);
    copy(f.lightAt, this.lightAtRows, LIGHTS);
    copy(f.lightColour, this.lightColourRows, LIGHTS);
    this.lightAmbient.value.set(...f.ambient);
    this.calm.value = calm ? 1 : 0;
    const on = this.fade.value > 0.001;
    this.sparks.visible = on && f.blockCount > 0;
    this.smoke.visible = on && f.smokeCount > 0;
    (this.sparks as unknown as { count: number }).count = f.blockCount * BLOCK;
    (this.smoke as unknown as { count: number }).count = f.smokeCount * FIREWORKS[this.level].puffs;
    this.listen(time, eye);
  }

  /** Fires one shell that bursts at `at`, shortly after `time`. It belongs to the show from then on, also when time runs backwards. */
  launchAt(at: THREE.Vector3, time: number, o: { type?: ShellType; radius?: number; from?: THREE.Vector3 } = {}): Launch {
    const same = this.show.launches.filter((m) => m.type === o.type);
    const looks = same.length ? same : this.show.launches;
    const like = looks[Math.floor(this.random() * looks.length)]!;
    const type = o.type ?? like.type;
    const from = o.from ?? new THREE.Vector3(at.x, like.from[1], at.z);
    const l = makeLaunch(type, from.toArray(), at.toArray(), 0, o.radius ?? like.radius, Math.floor(this.random() * 2 ** 20), like);
    l.climb = Math.min(l.climb, 1); // whoever tapped should not have to wait
    l.burst = time + l.climb;
    l.sparks = roundSparks(l, SHELLS[type].sparks * FIREWORKS[this.level].density * 0.7);
    // the visitor may not make the sky blink too often either
    l.flash = this.own.some((m) => m.flash > 0 && Math.abs(m.burst - l.burst) < FLASH_GAP) ? 0 : 1;
    this.own.unshift(l);
    this.own.length = Math.min(this.own.length, MAX_OWN);
    return l;
  }

  /** The point in the sky under the visitor's finger, `distance` metres away. Null when they tapped below the horizon. */
  static aim(tap: Tap, distance: number, lowest = 6): THREE.Vector3 | null {
    const eye = new THREE.Vector3().setFromMatrixPosition(tap.camera.matrixWorld);
    const way = new THREE.Vector3(tap.x, tap.y, 0.5).unproject(tap.camera).sub(eye).normalize();
    if (way.y < 0.03) return null;
    const p = eye.addScaledVector(way, distance);
    p.y = Math.max(p.y, lowest);
    return p;
  }

  /**
   * Light of the bursts at a point, for any material: `emissive = emissive + albedo * light(p, n)`.
   * @param n surface direction; leave it out for things without one (flakes, steam)
   * @param wrap how far light creeps round the edge: 0 for walls, about 0.4 for snow and people
   */
  light(p: N, n: N | null = null, wrap = 0.15): N {
    return Fn(() => {
      const total = vec3(this.lightAmbient).toVar();
      for (let i = 0; i < LIGHTS; i++) {
        const at = this.lightAt.element(int(i));
        const to = at.xyz.sub(p).toVar();
        const d2 = dot(to, to).toVar();
        const facing = n ? clamp(dot(n, to).div(d2.sqrt().max(0.01)).mul(1 - wrap).add(wrap), 0, 1) : float(0.5);
        // the ball is wide, so close by its light stops growing
        total.addAssign(this.lightColour.element(int(i)).rgb.mul(facing).div(d2.add(at.w).max(0.01)));
      }
      total.mulAssign(this.lightPower);
      // Bends over instead of growing for ever, as an eye or a film would, so a shell right overhead
      // does not bleach the street.
      return total.div(max(max(total.r, total.g), total.b).mul(0.45).add(1)).mul(this.fade);
    })();
  }

  /** Finds the sounds whose wave front passed the listener since the last frame. */
  private listen(time: number, ear: THREE.Vector3): void {
    const dt = time - this.last;
    if (this.onSound && dt > 0 && dt < 0.5) {
      for (const [list, period] of [[this.own, Infinity], [this.show.launches, this.show.period]] as const)
        for (const l of list) {
          const age = ageOf(l, time, period);
          const [x, y, z] = l.at;
          const distance = Math.hypot(x - ear.x, y - ear.y, z - ear.z);
          const before = Math.hypot(x - this.lastEar.x, y - this.lastEar.y, z - this.lastEar.z);
          const small = l.type === 'rocket';
          const say = (name: SoundEvent['name'], made: number, strength: number): void => {
            const now = age - made;
            if (arrives(now - dt, now, before, distance)) this.onSound?.({ name, position: { x, y, z }, strength, distance, delay: distance / SPEED_OF_SOUND });
          };
          const strength = Math.min(1, 0.3 + l.radius / 75);
          say(small ? 'fw-pop' : 'fw-bang', 0, strength);
          if (l.type === 'crackle') say('fw-crackle', SHELLS.crackle.life * 0.6, 0.6 * strength);
          // roughly every third rocket has a whistle in it
          if (small && l.seed % 3 === 0) say('fw-whistle', -l.climb * 0.95, 0.35);
        }
    }
    this.last = time;
    this.lastEar.copy(ear);
  }

  // ---------------------------------------------------------------- sparks

  /**
   * Every spark is a ribbon laid along the path it has just flown. Row 0 sits half a width ahead of the
   * spark, the last row half a width behind the end of the trail, and the rows between are the spark's
   * own position a little earlier. The formula is simply evaluated again for each row, so trails bend
   * exactly as the spark flew, and there is no history to store.
   */
  private buildSparks(rows: number): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    const place: number[] = [];
    const index: number[] = [];
    const last = rows + 1;
    for (let j = 0; j <= last; j++) {
      // rows are closer together near the head, where the path bends and the eye looks
      const back = Math.max(0, Math.min(1, (j - 1) / (rows - 1))) ** 1.35;
      for (const side of [-1, 1]) place.push(side, back, j === 0 ? 1 : j === last ? -1 : 0);
      if (j) index.push(j * 2 - 2, j * 2 - 1, j * 2, j * 2, j * 2 - 1, j * 2 + 1);
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(place), 3));
    g.setIndex(index);

    const shells = uniformArray(this.shellRows, 'vec4');
    const blocks = uniformArray(this.blockRows, 'vec4');
    const m = new THREE.MeshBasicNodeMaterial({ ...GLOW, side: THREE.DoubleSide });
    m.fog = false;
    m.forceSinglePass = true; // light adds up in any order, so back and front need no separate draw
    const vColour = varyingProperty('vec3', 'vSparkColour');
    const vHead = varyingProperty('vec3', 'vSparkHead');
    /** metres ahead of the head, -1..1 across, half width, age the star had when it lost this ember */
    const vShape = varyingProperty('vec4', 'vSparkShape');
    /** speed there (m/s), size of a pixel (m), radius of the glow (m), random number */
    const vScale = varyingProperty('vec4', 'vSparkScale');
    const calm = this.calm;

    m.positionNode = Fn(() => {
      const corner = attribute('position', 'vec3');
      const block = blocks.element(int(instanceIndex.div(uint(BLOCK)))).toVar();
      const base = int(block.x).mul(SHELL_ROWS).toVar();
      const row = (i: number): N => shells.element(base.add(i)).toVar();
      const [at, from, move, colA, colB, colC, some, form, style] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(row) as [N, N, N, N, N, N, N, N, N];
      const k = block.y.add(float(instanceIndex.mod(uint(BLOCK)))).toVar();
      const climbing = block.z.greaterThan(0.5).toVar();
      const key = uint(some.x).mul(uint(4096)).add(uint(k).mul(uint(8))).toVar();
      const h = (i: number): N => hash(key.add(uint(i)));
      const [h0, h1, h2, h3] = [0, 1, 2, 3].map((i) => h(i).toVar()) as [N, N, N, N];
      const [life, drag, tau] = [move.w, move.y, some.z];
      const age = at.w;
      const wind = this.wind;

      // --- the ball: which way does this star fly?
      const split = form.w;
      const inPistil = k.lessThan(colC.w).toVar();
      const armed = form.x.greaterThan(0.5).toVar();
      const count = select(armed, form.x, select(inPistil, colC.w, some.y.sub(colC.w)).div(split)).toVar();
      const nth = select(armed, k.mod(max(form.x, 1)), floor(select(inPistil, k, k.sub(colC.w)).div(split))).toVar();
      const starKey = uint(some.x).mul(uint(4096)).add(uint(nth).mul(uint(8))).add(uint(60000)).toVar();
      const s0 = hash(starKey).toVar();
      const s1 = hash(starKey.add(uint(1))).toVar();
      // Points on a sunflower spiral wrapped round a ball are evenly spread. Real shells are packed
      // by hand, star by star, so theirs are nearly even too; `jitter` adds the "nearly".
      const y = mix(select(armed, float(0.9), float(1)), select(armed, float(-0.45), float(-1)), nth.add(0.5).div(count)).toVar();
      const turn = nth.mul(GOLDEN).add(some.x.mod(6.2832));
      const ring = y.mul(y).oneMinus().max(0).sqrt().toVar();
      const flat = vec3(cos(turn).mul(ring), y, sin(turn).mul(ring)).toVar();
      // tip the spiral over by a random angle, so its pole never shows in the same place
      const tip = select(armed, float(0), hash(uint(some.x)).mul(3)).toVar();
      const tipped = vec3(flat.x, flat.y.mul(cos(tip)).sub(flat.z.mul(sin(tip))), flat.y.mul(sin(tip)).add(flat.z.mul(cos(tip))));
      // pieces of one star share its random numbers until they split; palm sparks each have their own
      const own = select(armed, vec3(h0, h1, h2), vec3(s0, s1, hash(starKey.add(uint(2))))).sub(0.5).mul(2);
      const way = normalize(tipped.add(own.mul(form.y))).toVar();
      const speedLuck = select(armed, h3.sqrt(), s1);
      const v0 = way.mul(move.x).mul(mix(form.z, 1, speedLuck)).mul(select(inPistil, float(0.45), float(1))).toVar();
      const drift = vec3(0, move.z.negate(), 0).add(wind).toVar();
      /** stars go out one by one, not all at once */
      const starLife = life.mul(mix(0.68, 1.04, select(armed, h1, s0))).toVar();
      const popAt = starLife.mul(0.8).toVar();
      const popWay = normalize(vec3(h0, h1, h2).sub(0.5).add(0.001)).mul(h3.mul(9).add(5)).toVar();
      const coast = (t: N, rate: N): N => float(1).sub(exp(t.mul(rate).negate())).div(rate);
      const ballAt = (t: N): N => {
        const s = coast(t, drag);
        const after = max(t.sub(popAt), 0);
        const pop = popWay.mul(coast(after, float(5))).mul(select(split.greaterThan(1.5), float(1), float(0)));
        return at.xyz.add(v0.mul(s)).add(drift.mul(t.sub(s))).add(pop);
      };

      // --- the climb: spark 0 is the shell itself, the others are embers it loses on the way
      const climbTime = from.w;
      const swing = mix(9, 26, hash(uint(some.x).add(uint(5)))).toVar();
      const riseAt = (t: N): N => {
        const u = clamp(t.div(climbTime), 0, 1);
        const wobble = sin(u.mul(swing)).mul(u).mul(u.oneMinus()).mul(0.012);
        return mix(from.xyz, at.xyz, u.mul(float(2).sub(u))).add(vec3(wobble, 0, wobble.negate()).mul(at.y.sub(from.y)));
      };
      const isShell = k.lessThan(0.5).toVar();
      // An ember is dark after less than one `round`, so its number is used again for a new one: that
      // keeps the tail dense however long the climb is. Which round we are in follows from the time.
      const round = 0.85;
      const turnAt = k.sub(1).add(h0).div(BLOCK - 1).mul(round);
      const lit = min(age.add(climbTime), climbTime.mul(0.985));
      const born = select(isShell, float(0), floor(lit.sub(turnAt).div(round)).mul(round).add(turnAt)).toVar();
      const emberLife = mix(0.35, 0.85, h1).toVar();
      const start = riseAt(born).toVar();
      const kick = vec3(h1, h2.sub(0.2), h3).sub(0.5).mul(4.5).toVar();
      const climbAt = (t: N): N => {
        const s = coast(t, float(3.5));
        return select(isShell, riseAt(t), start.add(kick.mul(s)).add(vec3(wind.x, wind.y.sub(2.6), wind.z).mul(t.sub(s))));
      };

      // --- this spark's own clock, and the moment this row of the ribbon left it
      const clock = select(climbing, age.add(climbTime).sub(born), age).toVar();
      const lifetime = select(climbing, select(isShell, climbTime, emberLife), starLife).toVar();
      const trail = select(climbing, select(isShell, float(0.3), float(0.05)), tau.mul(mix(0.7, 1.1, h2))).toVar();
      const where = (t: N): N => select(climbing, climbAt(t), ballAt(t));
      // embers left behind sink and drift too, so a long trail sags like a curtain
      const sag = vec3(wind.x, wind.y.sub(0.8), wind.z);
      const since = max(clock.sub(trail.mul(corner.y)), 0).toVar();
      const head = where(max(clock, 0)).toVar();
      const there = where(since).toVar();
      const here = there.add(sag.mul(max(clock, 0).sub(since))).toVar();
      const e = float(0.012);
      const pace = where(since.add(e)).sub(there).div(e).toVar();
      const heading = where(max(clock, 0).add(e)).sub(head).toVar();

      // --- turn the ribbon towards the camera
      const toEye = cameraPosition.sub(head).toVar();
      const away = length(toEye).toVar();
      const view = toEye.div(max(away, 0.001)).toVar();
      // The part of the direction you can see. A spark flying straight at you has none, and any will do.
      const along = normalize(heading.sub(view.mul(dot(heading, view))).add(vec3(0.0004, 0.001, 0.0002))).toVar();
      const localView = normalize(cameraPosition.sub(here)).toVar();
      const seenHere = pace.sub(localView.mul(dot(pace, localView))).add(along.mul(0.02));
      const side = normalize(cross(normalize(seenHere), localView)).toVar();

      const pixel = away.mul(2).div(cameraProjectionMatrix.element(int(1)).element(int(1)).mul(screenSize.y)).toVar();
      const popped = split.greaterThan(1.5).and(climbing.not()).toVar();
      const glow = some.w.mul(select(climbing, select(isShell, float(1), float(0.4)), mix(0.75, 1.15, h3))).mul(select(popped.and(clock.greaterThan(popAt)), float(0.7), float(1))).toVar();
      // a newly lit star is still small: single rays instead of one solid disc
      glow.mulAssign(select(climbing, float(1), smoothstep(0, 0.45, clock).mul(0.6).add(0.4)));
      // never thinner than the screen can show, or sparks would flicker as they cross pixels
      const wide = max(glow, pixel.mul(select(climbing, float(2.1), smoothstep(0, 0.45, clock).mul(0.7).add(1.4)))).toVar();

      // --- how bright was the star when this ember left it, and how far has the ember cooled?
      const u = since.div(lifetime).toVar();
      const burning = smoothstep(1, 0.86, u).mul(smoothstep(0, 0.03, clock)).mul(select(climbing, float(0.55), mix(1.15, 0.6, u)));
      const cooled = exp(corner.y.mul(style.y).negate()).mul(corner.y.oneMinus());
      // A star near its end splutters. Built from its age, so it splutters the same way every time.
      const splutter = hash(key.add(uint(floor(max(clock, 0).mul(24))).mul(uint(977)))).mul(1.5).add(0.15);
      const shaky = smoothstep(0.55, 0.95, u).mul(calm.oneMinus());
      const lum = burning.mul(mix(float(1), splutter, shaky)).mul(cooled).toVar();
      // crackle: pieces are packed on top of each other until the pop, then each gives one white snap
      const popAge = clock.sub(popAt).sub(h1.mul(0.35)).toVar();
      const snap = smoothstep(0, 0.02, popAge).mul(exp(max(popAge, 0).mul(-9))).mul(3.2);
      lum.mulAssign(select(popped, select(clock.lessThan(popAt), float(0.34), mix(snap, 0.5, calm)), float(1)));

      // --- colour
      const luck = s1.sub(0.5).mul(0.12);
      const star = mix(select(inPistil, colC.rgb, colA.rgb), select(inPistil, colC.rgb, colB.rgb), smoothstep(-0.05, 0.05, u.sub(colA.w).sub(luck)));
      const [gold, white] = [SALTS.charcoal, SALTS.titanium].map((c) => vec3(...c)) as [N, N];
      const hot = exp(since.mul(-9)).mul(style.x).toVar();
      const headTint = mix(star, white, hot).toVar();
      vHead.assign(select(climbing, white.mul(0.8), headTint.mul(hot.mul(0.8).add(1))).mul(lum));
      vColour.assign(select(climbing, gold.mul(0.7), mix(headTint, gold.mul(0.75), colB.w)).mul(lum));

      // Just after the burst all stars sit in one spot and their light adds up. Dimming them there keeps
      // the small ball from turning into a flat white disc.
      const crowd = select(climbing, float(1), smoothstep(0.02, tau.mul(1.3).add(0.4), clock).mul(0.78).add(0.22));
      // Calm mode has no sudden opening: stars fade in while they are already spreading.
      const dim = mix(float(1), smoothstep(0, 0.6, clock), calm.mul(select(climbing, float(0), float(1))))
        .mul(exp(away.mul(this.mist).negate())).mul(smoothstep(0.2, 0.7, away)).mul(this.brightness).mul(this.fade).mul(crowd).toVar();
      vColour.mulAssign(dim);
      vHead.mulAssign(dim);

      const ahead = dot(here.sub(head), along).add(corner.z.mul(wide));
      vShape.assign(vec4(ahead, corner.x, wide, since));
      vScale.assign(vec4(length(pace), pixel, glow, h0));
      const spot = here.add(side.mul(corner.x).mul(wide)).add(along.mul(corner.z).mul(wide));
      // dark sparks shrink to a point and cost no pixels
      const alive = clock.greaterThan(0).and(born.greaterThanEqual(0)).and(clock.lessThan(lifetime.add(trail))).and(away.greaterThan(0.2)).and(climbing.not().or(isShell.not()).or(age.lessThan(0.02)));
      return select(alive, spot, at.xyz);
    })();

    m.colorNode = Fn(() => {
      const [ahead, across, wide, since] = [vShape.x, vShape.y, vShape.z, vShape.w];
      const [pace, pixel, glow, luck] = [vScale.x, vScale.y, vScale.z, vScale.w];
      const metres = across.mul(wide).toVar();
      /** 1 when the spark is big on screen and deserves detail */
      const near = smoothstep(5, 16, glow.div(pixel)).toVar();

      // --- the star: a burning drop, white-hot inside, with a soft flame round it
      const r = length(vec2(ahead.mul(select(ahead.lessThan(0), mix(1, 0.62, near), float(1))), metres)).div(wide).toVar();
      const inside = smoothstep(1, 0.55, r);
      const far = exp(r.mul(r).mul(-6)).mul(2.6);
      const drop = smoothstep(0.17, 0.1, r);
      const flame = exp(r.mul(-7.5)).mul(2.1).add(exp(r.mul(r).mul(-5)).mul(0.1));
      const bead = vHead.mul(flame).add(mix(vHead, vec3(vHead.r.max(vHead.g).max(vHead.b)), 0.62).mul(drop).mul(5));
      const star = mix(vHead.mul(far), bead, near).mul(inside);

      // --- the trail: a faint streak full of single glowing embers. An ember stays where the star
      // lost it: its place is fixed by the moment it was lost (`since`), not by where the star is now.
      const behind = smoothstep(0, wide.mul(-0.3), ahead);
      const slim = min(wide.mul(0.5), glow.mul(0.5).add(pixel)).toVar();
      const streak = exp(metres.mul(metres).div(slim.mul(slim)).mul(-3.2)).mul(mix(0.8, 0.13, near));
      const embers = float(0).toVar();
      for (const [layer, rate, size] of [[0, 62, 0.055], [1, 147, 0.034]] as const) {
        const cell = since.mul(rate).add(luck.mul(97)).toVar();
        const id = uint(floor(cell).add(floor(luck.mul(4096)).mul(7)).add(layer * 131071)).toVar();
        const a = hash(id).toVar();
        const b = hash(id.add(uint(7919))).toVar();
        const dx = fract(cell).sub(a.mul(0.6).add(0.2)).mul(pace).div(rate);
        const dy = metres.sub(b.sub(0.5).mul(slim).mul(1.15));
        const radius = max(glow.mul(size).mul(a.mul(0.9).add(0.5)), pixel.mul(0.62));
        const d2 = dx.mul(dx).add(dy.mul(dy)).div(radius.mul(radius)).toVar();
        embers.addAssign(exp(d2.negate()).mul(b.mul(b).mul(2.4).add(0.35)).add(exp(d2.mul(-0.14)).mul(0.1).mul(near)));
      }
      const trail = vColour.mul(streak.add(embers.mul(mix(0.9, 1.7, near)))).mul(behind).mul(smoothstep(1, 0.7, abs(across)));
      return vec4(star.add(trail).mul(1.5), 1);
    })();

    return this.instanced(g, m, 8);
  }

  // ---------------------------------------------------------------- smoke

  /** Soft cards that grow and drift with the wind. In the dark you hardly see them, until the next burst lights them up. */
  private buildSmoke(puffs: number): THREE.Mesh {
    const clouds = uniformArray(this.smokeRows, 'vec4');
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    m.fog = false;
    const vLight = varyingProperty('vec3', 'vSmokeLight');
    const vPuff = varyingProperty('vec3', 'vSmokePuff');
    m.positionNode = Fn(() => {
      const corner = attribute('position', 'vec3');
      const base = int(instanceIndex.div(uint(puffs))).mul(SMOKE_ROWS).toVar();
      const nth = float(instanceIndex.mod(uint(puffs))).toVar();
      const [at, from, some] = [0, 1, 2].map((i) => clouds.element(base.add(i)).toVar()) as [N, N, N];
      const key = uint(some.y).mul(uint(64)).add(uint(nth).mul(uint(4))).toVar();
      const [h0, h1, h2, h3] = [0, 1, 2, 3].map((i) => hash(key.add(uint(i))).toVar()) as [N, N, N, N];
      const radius = some.x;
      // the last puff of each shell hangs in the upper part of the climb, the others fill the ball
      const onPath = nth.greaterThan(puffs - 1.5).toVar();
      const part = h0.mul(0.3).add(0.55).toVar();
      const born = select(onPath, from.w.mul(part.sub(1)), float(0));
      const age = at.w.sub(born).max(0).toVar();
      const spread = normalize(vec3(h0, h1, h2).sub(0.5).add(0.001)).mul(radius).mul(0.62).mul(float(1).sub(exp(age.mul(-1.5))));
      const place = select(onPath, mix(from.xyz, at.xyz, part.mul(float(2).sub(part))), at.xyz.add(spread)).add(this.wind.mul(age)).toVar();
      const size = radius.mul(select(onPath, float(0.15), float(0.31))).mul(h3.mul(0.7).add(0.65)).mul(float(2.1).sub(exp(age.mul(-0.55)).mul(1.5))).toVar();
      const toEye = cameraPosition.sub(place).toVar();
      const away = length(toEye).toVar();
      const view = toEye.div(max(away, 0.01)).toVar();
      const right = normalize(cross(vec3(0, 1, 0), view).add(vec3(0.0001, 0, 0))).toVar();
      const span = right.mul(corner.x).add(cross(view, right).mul(corner.y)).mul(size).mul(2).toVar();
      const old = age.div(some.z);
      // cards close to the lens would cover the whole picture for nothing: they fade, then shrink away
      const thick = smoothstep(0, 0.35, age).mul(pow(clamp(old.oneMinus(), 0, 1), 1.5)).mul(smoothstep(1.2, 3.2, away.div(size))).mul(select(onPath, float(0.09), float(0.3))).toVar(); // the climb leaves only a faint wisp
      vPuff.assign(vec3(h0.mul(7).add(age.mul(0.006)), h1.mul(7), thick));
      // lit at its corners, so one side of a cloud is brighter: the side towards the burst
      vLight.assign(this.light(place.add(span.mul(0.8)).add(view.mul(size).mul(0.4))).mul(0.3).add(this.smokeColour));
      return select(thick.greaterThan(0.004), place.add(span), place);
    })();
    m.colorNode = Fn(() => {
      const st = uv();
      const d = length(st.sub(0.5)).mul(2).toVar();
      const n = noise(st.mul(0.3).add(vPuff.xy)).r.mul(0.62).add(noise(st.mul(0.62).sub(vPuff.yx)).g.mul(0.38));
      // the edge is eaten away by the noise, so no card shows its round shape
      const body = smoothstep(0.3, 0.75, n.mul(1.5).sub(d.mul(0.62)).add(0.02)).mul(smoothstep(1, 0.6, d));
      return vec4(vLight, body.mul(vPuff.z).mul(this.fade));
    })();
    return this.instanced(new THREE.PlaneGeometry(1, 1), m, 7);
  }

  /** One mesh drawn many times; the shader tells the copies apart by their number. */
  private instanced(g: THREE.BufferGeometry, m: THREE.Material, order: number): THREE.Mesh {
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false; // the shader decides where things are, so the box around the geometry means nothing
    mesh.renderOrder = order;
    (mesh as unknown as { count: number }).count = BLOCK;
    mesh.visible = false;
    return mesh;
  }

  dispose(): void {
    this.onSound = null;
    this.group.removeFromParent();
    this.group.clear();
    for (const m of [this.sparks, this.smoke]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
