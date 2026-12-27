/**
 * Every tuning value lives here. Distances are metres in the space of the world they belong to,
 * times are seconds, angles are radians.
 */
export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  /** upper limit for device pixel ratio */
  maxPixelRatio: number;
  /** upper limit for the number of pixels, in millions; dense laptop screens have more than they can use */
  megapixels: number;
  msaa: number;
  bokehTaps: number;
  motionTaps: number;
  bloom: boolean;
  /** flakes inside a globe seen from outside */
  globeFlakes: number;
  /** flakes (or silt) around the camera inside a world */
  airParticles: number;
  shadowMap: number;
  shards: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: { maxPixelRatio: 1.5, megapixels: 1, msaa: 4, bokehTaps: 16, motionTaps: 5, bloom: true, globeFlakes: 7000, airParticles: 9000, shadowMap: 1024, shards: 170 },
  medium: { maxPixelRatio: 1.5, megapixels: 1.7, msaa: 4, bokehTaps: 28, motionTaps: 7, bloom: true, globeFlakes: 22000, airParticles: 40000, shadowMap: 2048, shards: 320 },
  high: { maxPixelRatio: 2, megapixels: 4, msaa: 4, bokehTaps: 44, motionTaps: 10, bloom: true, globeFlakes: 60000, airParticles: 140000, shadowMap: 2048, shards: 460 },
};

export const CONFIG = {
  /** dynamic resolution: drop below / climb above these frame times (ms) */
  adapt: { slowMs: 21, goodMs: 18.5, minScale: 0.55, step: 0.85, settleSeconds: 1.5, retrySeconds: 4, maxRetrySeconds: 120 },

  journey: {
    /** speed gained per pixel scrolled: about six good flicks on a trackpad cross a whole world */
    wheel: 0.0055,
    swipe: 0.011,
    keyThrust: 2.6,
    /** how quickly speed bleeds off when you stop pushing (1/s) */
    friction: 1.35,
    maxSpeed: 5.5,
    /** speed limit while something worth watching happens, like the whale passing */
    awe: 1.6,
    /** seconds a dive takes when it runs by itself */
    diveSeconds: 3.8,
    /** how much faster than that you can scroll through it */
    diveRush: 2,
    /** the last seconds of track in front of a globe, where it draws you in once you are moving, and how fast */
    pull: 1.6,
    pullSpeed: 1.1,
    /** how firmly the dive takes over the speed (1/s) */
    diveGrip: 2.4,
    /** the same while you scroll faster than the shot, so that your scrolling counts */
    rushGrip: 0.9,
    /** worlds move to the next pair of loaded worlds after this fraction of their track */
    handover: 0.1,
  },

  camera: {
    /** handheld drift, radians and rate */
    drift: 0.0045,
    driftRate: 0.33,
    lookYaw: 1.5,
    lookPitch: 0.95,
    lookStiffness: 26,
    /** how fast the free look returns to the track while moving */
    lookReturn: 0.35,
  },

  globe: {
    radius: 0.08,
    ior: 1.333,
    lift: 0.05,
    /** spring for picking up and putting down */
    liftStiffness: 60,
    liftDamping: 9.5,
    dragToSpin: 0.0085,
    spinDamping: 1.15,
    /** pulls the globe upright again after release */
    uprightStiffness: 7,
    uprightDamping: 3.1,
    /** how fast the liquid catches up with the glass and then calms down */
    liquidGrip: 1.9,
    liquidDecay: 0.34,
    energyGain: 0.055,
    energyDecay: 0.17,
    flakeFall: 0.055,
  },

  /** The dive. u runs 0..1 over the whole dive. */
  dive: {
    /** first hairline crack, moment of impact, end of slow motion */
    crackStart: 0.3,
    impact: 0.44,
    slowEnd: 0.74,
    /** where the camera crosses the glass. Also when the inner world becomes the main one. */
    cross: 0.56,
    /** direction from the dome centre to the point of impact, in the inner world */
    impactDir: [0.06, 0.3, 1] as const,
    slowTime: 0.13,
    /** length of the dive on the shards' own clock: how far they fly, however fast you pass through */
    shardSeconds: 5.6,
    fovPunch: 16,
    /** how much heavier the glass bends light just before the impact */
    bend: 0.3,
    shardSpeed: 0.62,
  },

  /** how fast a storm you brought with you blows itself out (1/s) */
  storm: { fade: 0.02 },

  post: {
    bloom: 0.16,
    bloomRadius: 0.62,
    bloomThreshold: 1.1,
    grain: 0.028,
    vignette: 0.34,
    shutter: 0.42,
    /** a dive is fast enough already; long streaks only hide the place you are going to */
    diveShutter: 0.2,
    maxBlurUv: 0.035,
    /** maximum circle of confusion, fraction of image height */
    maxCoc: 0.022,
  },

  audio: { master: 0.8, music: 0.34, ambience: 0.55, effects: 0.75 },

  /** the keeper of the globe: how far the worlds step back for the voice, and how loud a recording is */
  story: { duck: 0.5, duckEffects: 0.55, voice: 1.15 },

  share: { maxName: 24, maxMessage: 80 },
} as const;
