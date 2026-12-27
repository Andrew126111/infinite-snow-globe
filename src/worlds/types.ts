import type * as THREE from 'three/webgpu';
import type { Gpu } from '../core/gpu';
import type { Pose, Rail } from '../core/math';
import type { N } from '../core/tsl';
import type { GlobeCard } from '../share/link';
import type { CardSpot } from '../globe/postcard';
import type { Giant } from './giant';

export type WorldId = 'desk' | 'city' | 'drowned' | 'egypt' | 'chongqing' | 'kingston' | 'tokyo' | 'hoian' | 'home' | 'rio';

export interface WorldContext {
  gpu: Gpu;
  card: GlobeCard | null;
  reducedMotion: boolean;
  /** lets the page draw a frame between heavy building steps, so loading never freezes the shot */
  breathe: () => Promise<void>;
}

/** How the camera and film treat a world. The engine blends these from one world into the next. */
export interface Look {
  exposure: number;
  aperture: number;
  saturation: number;
  tint: readonly [number, number, number];
}

export interface FrameInfo {
  /** real seconds since the last frame */
  dt: number;
  /** world seconds: slowed during the dive */
  simDt: number;
  /** running world time */
  time: number;
  /** camera in this world's metres */
  pose: Pose;
  /** 0 = tiny model in a globe, 1 = you are inside at full size */
  presence: number;
  /** position on this world's own track, 0..1 (0 while nested) */
  t: number;
  /** how hard the globe was shaken, 0..1.6 */
  storm: number;
  /** reduced motion: nothing may flash or stutter */
  calm: boolean;
}

export interface Tap {
  /** pointer in -1..1 screen space */
  x: number;
  y: number;
  camera: THREE.PerspectiveCamera;
  aspect: number;
}

/** Something that happened in a world and should be heard. */
export type SoundCue = (name: string, position?: THREE.Vector3, strength?: number) => void;

/** Every world is a module with this shape. */
export interface World {
  readonly id: WorldId;
  readonly scene: THREE.Scene;
  /** the glass this world sits in, in its own metres */
  readonly dome: { centre: THREE.Vector3; radius: number };
  readonly look: Look;
  readonly rail: Rail;
  /** where the next world waits */
  readonly gate: { kind: 'globe' | 'bubble'; stand: THREE.Vector3; radius: number; yaw?: number };
  /** where to stand when photographing the surroundings for glass reflections */
  readonly probe: THREE.Vector3;
  /** the same for the globe in this world, when that is somewhere else */
  readonly gateProbe?: THREE.Vector3;
  /** colour of the liquid in the globe this world sits in, and its density */
  readonly liquid?: readonly [number, number, number, number];
  /** ground and roof height, so flakes in the globe can land */
  heightAt(x: number, z: number): number;
  /** light on a flake inside the globe */
  flakeLight(p: N): N;
  cue?: SoundCue;
  /** something worth turning your head for; the camera leans towards it by `weight` */
  attention?: { point: THREE.Vector3; weight: number };

  /** whole seconds to midnight while the crowd counts (10..1), 0 from the stroke on, null before the count */
  countdown?: number | null;
  /** where the postcard stands next to the globe, when the usual spot is taken */
  readonly cardSpot?: CardSpot;

  /** the glass sky and your own giant hand, for worlds under an open sky */
  readonly giant?: Giant;
  /** things that sound all the time */
  readonly hums?: { kind: 'clock' | 'tram'; point: THREE.Vector3; loud: number }[];

  preload(ctx: WorldContext): Promise<void>;
  /** the camera has just come through the glass */
  enter(): void;
  update(f: FrameInfo): void;
  /** the camera has left */
  exit(): void;
  dispose(): void;
  /** something was tapped; returns true when it reacted */
  tap?(tap: Tap): boolean;
  /** is there something to tap here? */
  touchable?(tap: Tap): boolean;
}
