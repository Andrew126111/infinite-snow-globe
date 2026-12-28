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

/** seconds between two captions without a voice */
const GAP = 0.3;

type Take = { buffer: AudioBuffer; cut: Cut };

/** Plays the recordings and shows the captions. Muted, the captions go on at reading speed. */
export class Voice implements Speaker {
  private muted = false;
  /** seconds until the caption has been read, where there is no recording to go by */
  private left = 0;
  /** the one recording that sounds, and the sentence it has reached */
  private playing: { id: string; index: number; ends: readonly number[]; stop(fade: number): void; clock(): number } | null = null;
  private readonly takes = new Map<string, Take | 'loading'>();

  constructor(private readonly audio: GlobeAudio, private readonly caption: (text: string | null) => void) {}

  get busy(): boolean {
    return this.playing ? this.playing.clock() < this.playing.ends[this.playing.index]! : this.left > 0;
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
    if (index > 0 && this.playing?.id === id) {
      this.playing.index = index;
      return;
    }
    this.hush(0.1);
    this.left = secondsFor(text) + GAP;
    if (index > 0) return;
    this.audio.omen();
    const take = this.takes.get(id);
    if (this.muted || !this.audio.running || !take || take === 'loading') return;
    const { from, to, ends, gain } = take.cut;
    this.playing = { id, index, ends, ...this.audio.speak(take.buffer, from, to, gain) };
  }

  /** Silence; the caption stays long enough to be read. */
  private hush(fade: number): void {
    if (!this.playing) return;
    this.left = 1.5;
    this.playing.stop(fade);
    this.playing = null;
  }

  stop(fade: number): void {
    this.hush(fade);
    this.left = 0;
    this.caption(null);
  }

  update(dt: number, telling: boolean): void {
    this.left = Math.max(0, this.left - dt);
    if (!telling) this.caption(null);
    this.audio.narrating(telling && !this.muted);
  }
}
