import type { GlobeAudio } from '../audio/audio';
import { type Cut, cutUp } from './cut';
import { secondsFor } from './script';
import type { Speaker } from './teller';

/**
 * The keeper's voice: files named after the passages, like `tokyo-3.mp3`. They were made with an AI voice;
 * a person can replace any of them with record.html (see docs/STORY.md). A passage without a recording is
 * told by its captions alone.
 */
const FILES = import.meta.glob<string>('./recordings/*.{mp3,m4a,ogg,webm,wav}', { query: '?url', import: 'default', eager: true });
const RECORDED = new Map(Object.entries(FILES).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url]));

type Take = { buffer: AudioBuffer; cut: Cut };

/** Plays the recordings and shows the captions. Muted, the captions go on at reading speed. */
export class Voice implements Speaker {
  private muted = false;
  /** seconds until the sentence is over */
  private left = 0;
  private playing: { id: string; stop(fade: number): void; ends: readonly number[]; clock: number } | null = null;
  private readonly takes = new Map<string, Take | 'loading'>();

  constructor(private readonly audio: GlobeAudio, private readonly caption: (text: string | null) => void) {}

  get busy(): boolean {
    return this.left > 0;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (m) this.hush(0.1);
  }

  /** Fetches the recordings of a chapter before they are needed. */
  prepare(chapter: { name: string; passages: readonly { text: readonly string[] }[] }): void {
    chapter.passages.forEach(({ text }, i) => {
      const id = `${chapter.name}-${i + 1}`, url = RECORDED.get(id);
      if (!url || this.takes.has(id)) return;
      this.takes.set(id, 'loading');
      void fetch(url).then((r) => r.arrayBuffer()).then((data) => this.audio.decode(data)).catch(() => null).then((buffer) => {
        if (buffer) this.takes.set(id, { buffer, cut: cutUp(buffer.getChannelData(0), buffer.sampleRate, text.map(secondsFor)) });
        else this.takes.delete(id);
      });
    });
  }

  say(id: string, sentences: readonly string[], index: number): void {
    const text = sentences[index]!;
    this.caption(text);
    if (index === 0) this.audio.omen();
    this.left = secondsFor(text);
    if (index > 0 && this.playing?.id === id) {
      this.left = Math.max(0.1, this.playing.ends[index]! - this.playing.clock);
      return;
    }
    const take = this.takes.get(id);
    if (index > 0 || this.muted || !this.audio.running || !take || take === 'loading') return;
    const { from, to, ends, gain } = take.cut;
    this.playing = { id, ...this.audio.speak(take.buffer, from, to, gain), ends, clock: 0 };
    this.left = ends[0]!;
  }

  private hush(fade: number): void {
    if (this.playing) this.left = Math.min(this.left, 1.5);
    this.playing?.stop(fade);
    this.playing = null;
  }

  stop(): void {
    this.hush(0.2);
    this.left = 0;
    this.caption(null);
  }

  update(dt: number, telling: boolean): void {
    if (this.playing && (this.playing.clock += dt) > this.playing.ends.at(-1)!) this.playing = null;
    if (this.left > 0) this.left = Math.max(0, this.left - dt);
    if (!telling) this.caption(null);
    this.audio.narrating(telling && !this.muted);
  }
}
