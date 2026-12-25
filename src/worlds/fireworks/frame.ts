import { ageOf, BLOCK, blocksOf, type Launch, SLOTS, SMOKE_SLOTS } from './show';
import { burstColour, burstGlow, muzzle, SHELLS } from './shells';

/** vec4s per shell, per smoke cloud, and how many bursts light the surroundings. */
export const SHELL_ROWS = 9;
export const SMOKE_ROWS = 3;
export const LIGHTS = 4;

/**
 * Everything the shaders need to know about one moment of a show.
 *
 * `fill` is a plain function of the time: no state is carried from one frame to the next. That is
 * what makes slow motion, a frozen sky and running backwards exact.
 */
export class Frame {
  readonly shells = new Float32Array(SLOTS * SHELL_ROWS * 4);
  /** for each block of sparks: which shell, number of its first spark, 1 = climbing part */
  readonly blocks: Float32Array;
  readonly smoke = new Float32Array(SMOKE_SLOTS * SMOKE_ROWS * 4);
  /** x, y, z, softening² | r, g, b, unused */
  readonly lightAt = new Float32Array(LIGHTS * 4);
  readonly lightColour = new Float32Array(LIGHTS * 4);
  /** light of all the weaker bursts together, arriving from everywhere */
  readonly ambient: [number, number, number] = [0, 0, 0];
  shellCount = 0;
  blockCount = 0;
  smokeCount = 0;

  private readonly glowing: { l: Launch; age: number; power: number; weight: number }[] = [];
  private readonly rgb: [number, number, number] = [0, 0, 0];

  constructor(sparks: number) {
    this.blocks = new Float32Array(Math.floor(sparks / BLOCK) * 4);
  }

  /**
   * @param lists the visitor's shells first, then the planned show: whoever comes first gets the room
   * @param calm no blinks anywhere
   * @param eye bursts are ranked by how bright they look from here
   */
  fill(lists: readonly { launches: readonly Launch[]; period: number }[], time: number, calm: boolean, eye: { x: number; y: number; z: number }): void {
    this.shellCount = this.blockCount = this.smokeCount = 0;
    this.glowing.length = 0;
    const room = this.blocks.length / 4;
    for (const { launches, period } of lists)
      for (const l of launches) {
        const age = ageOf(l, time, period);
        if (age < -l.climb) continue;
        const flash = calm ? 0 : l.flash;
        if (age < l.smoke && this.smokeCount < SMOKE_SLOTS) this.putSmoke(l, age);
        const { climb, ball } = blocksOf(l, age);
        if (climb + ball === 0 || this.shellCount >= SLOTS || this.blockCount + climb + ball > room) continue;
        this.putShell(l, age, flash);
        for (let i = 0; i < climb; i++) this.putBlock(0, 1);
        for (let i = 0; i < ball; i++) this.putBlock(i * BLOCK, 0);
        this.shellCount++;
        const glow = burstGlow(SHELLS[l.type], age, flash);
        if (glow <= 0) continue;
        // a ball twice as wide holds bigger stars and more of them
        const power = glow * l.radius * l.radius;
        const d2 = (l.at[0] - eye.x) ** 2 + (l.at[1] - eye.y) ** 2 + (l.at[2] - eye.z) ** 2;
        this.glowing.push({ l, age, power, weight: power / (d2 + l.radius * l.radius) });
      }
    this.pickLights(calm);
  }

  private putBlock(first: number, climbing: number): void {
    this.blocks.set([this.shellCount, first, climbing, 0], this.blockCount++ * 4);
  }

  private putShell(l: Launch, age: number, flash: number): void {
    const k = SHELLS[l.type];
    // bigger shells carry bigger stars
    const size = 0.075 + l.radius * (l.type === 'rocket' ? 0.007 : 0.0032);
    this.shells.set(
      [
        ...l.at, age,
        ...l.from, l.climb,
        muzzle(l.radius, k), k.drag, k.fall, k.life,
        ...l.a, l.change,
        ...l.b, k.gold,
        ...l.core, Math.floor(l.sparks * k.pistil),
        l.seed, l.sparks, k.trail, size,
        k.arms, k.jitter, k.slowest, k.split,
        flash, k.cooling, 0, 0,
      ],
      this.shellCount * SHELL_ROWS * 4,
    );
  }

  private putSmoke(l: Launch, age: number): void {
    this.smoke.set([...l.at, age, ...l.from, l.climb, l.radius, l.seed, l.smoke, 0], this.smokeCount++ * SMOKE_ROWS * 4);
  }

  /**
   * The four strongest bursts become lights; the rest is summed up as ambient light.
   *
   * When a burst drops from fourth to fifth place its light must not jump. So every light only
   * gets what it has MORE than the fifth. At the moment two bursts swap places they are equally
   * strong, both get zero, and nobody sees the swap. What is cut off goes into the ambient light.
   */
  private pickLights(calm: boolean): void {
    const g = this.glowing.sort((a, b) => b.weight - a.weight);
    const floor = g[LIGHTS]?.weight ?? 0;
    this.lightAt.fill(0);
    this.lightColour.fill(0);
    this.ambient.fill(0);
    g.forEach(({ l, age, power, weight }, i) => {
      burstColour(SHELLS[l.type], l.a, l.b, l.change, age, calm ? 0 : l.flash, this.rgb);
      const own = i < LIGHTS ? 1 - floor / weight : 0;
      if (i < LIGHTS) {
        this.lightAt.set([...l.at, l.radius * l.radius * 0.5], i * 4);
        this.lightColour.set([this.rgb[0] * power * own, this.rgb[1] * power * own, this.rgb[2] * power * own, 0], i * 4);
      }
      for (let c = 0; c < 3; c++) this.ambient[c]! += this.rgb[c]! * weight * (1 - own) * 0.35;
    });
  }
}
