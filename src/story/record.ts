/** The recording page: shows a passage, records it, saves it. Not part of the built site. */
import { PLACES } from '../places';
import { EPILOGUE, STORY } from './script';

const SAY: readonly (readonly [string, string])[] = [['Hội An', 'hoy ahn'], ['Iemanjá', 'yeh-mahn-ZHAH'], ['Umbanda', 'oom-BAHN-dah'], ['Candomblé', 'cahn-dome-BLEH'], ['Hongyadong', 'hong-yah-dong'], ['Chongqing', 'chong-ching'], ['Senso-ji', 'sen-so-jee'], ['Asakusa', 'ah-SAHK-sah'], ['Giza', 'GEE-zah, with a hard G'], ['Copacabana', 'coh-pah-cah-BAH-nah']];
const { drowned, desk, ...places } = STORY;
const chapters = [
  { name: 'desk', title: 'The desk', passages: desk },
  ...(['city', 'tokyo', 'kingston', 'rio', 'chongqing', 'hoian', 'egypt', 'home'] as const).map((id) => ({ name: id, title: PLACES[id]!.name, passages: places[id] })),
  { name: 'epilogue', title: 'Back at the desk', passages: EPILOGUE },
  { name: 'drowned', title: 'Drowned city (old links only)', passages: drowned },
];
const all = chapters.flatMap((c) => c.passages.map((p, i) => ({ id: `${c.name}-${i + 1}`, title: `${c.title}, ${i + 1} of ${c.passages.length}`, text: p.text })));

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const record = $<HTMLButtonElement>('record'), listen = $<HTMLButtonElement>('listen'), next = $<HTMLButtonElement>('next'), level = $<HTMLMeterElement>('level');
const say = (text: string): void => void ($('status').textContent = text);
const saved = new Map<string, string>();
let at = 0;
let recorder: MediaRecorder | null = null;
let stream: MediaStream | null = null;
let player: HTMLAudioElement | null = null;

function keep(files: readonly string[]): void {
  saved.clear();
  for (const f of files) saved.set(f.replace(/\.\w+$/, ''), f);
}
function show(): void {
  const p = all[at]!;
  $('where').textContent = p.title;
  $('words').replaceChildren(...p.text.map((t) => Object.assign(document.createElement('span'), { textContent: t })));
  const hard = SAY.filter(([word]) => p.text.some((t) => t.includes(word)));
  $('say').hidden = !hard.length;
  $('say').textContent = `Roughly how to say it: ${hard.map(([w, s]) => `${w}: “${s}”`).join('; ')}`;
  record.textContent = recorder ? 'Stop' : saved.has(p.id) ? 'Record again' : 'Record';
  record.classList.toggle('on', !!recorder);
  listen.disabled = !saved.has(p.id) || !!recorder;
  next.disabled = !!recorder;
  $('list').replaceChildren(...chapters.flatMap((c) => [
    Object.assign(document.createElement('h2'), { textContent: c.title }),
    ...c.passages.map((_, i) => {
      const id = `${c.name}-${i + 1}`;
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: String(i + 1), disabled: !!recorder, className: `${saved.has(id) ? 'done' : ''} ${id === p.id ? 'now' : ''}` });
      b.setAttribute('aria-label', `${c.title} ${i + 1}${saved.has(id) ? ', recorded' : ''}`);
      b.addEventListener('click', () => go(all.findIndex((x) => x.id === id)));
      return b;
    }),
  ]));
}
function go(to: number): void {
  if (recorder) return;
  player?.pause();
  at = (to + all.length) % all.length;
  say(`${all.filter((p) => saved.has(p.id)).length} of ${all.length} recorded`);
  show();
}

/** Asks for the microphone once and shows how loud it is. */
async function microphone(): Promise<MediaStream> {
  if (stream) return stream;
  // no clean-up by the browser: it makes a voice thin and watery
  stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const c = new AudioContext(), ear = c.createAnalyser(), data = new Float32Array(ear.fftSize);
  c.createMediaStreamSource(stream).connect(ear);
  const look = (): void => {
    ear.getFloatTimeDomainData(data);
    level.value = Math.max(level.value * 0.9, data.reduce((m, x) => Math.max(m, Math.abs(x)), 0));
    requestAnimationFrame(look);
  };
  look();
  return stream;
}

async function toggle(): Promise<void> {
  if (recorder) return recorder.stop();
  player?.pause();
  const { id } = all[at]!;
  let mic: MediaStream;
  try {
    mic = await microphone();
  } catch {
    return say('The browser did not allow the microphone. Click the icon beside the address to allow it.');
  }
  const type = ['audio/mp4', 'audio/webm', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
  const parts: Blob[] = [];
  recorder = new MediaRecorder(mic, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 128000 });
  recorder.ondataavailable = (e) => void parts.push(e.data);
  recorder.onstop = async () => {
    const kind = recorder!.mimeType;
    recorder = null;
    try {
      const r = await fetch(`/__takes/${id}`, { method: 'POST', headers: { 'content-type': kind, 'x-story': 'take' }, body: new Blob(parts) });
      if (!r.ok) throw new Error(String(r.status));
      keep((await r.json()) as string[]);
      say('Saved. Listen to it, or go on with Next');
    } catch {
      say('This take could not be saved. Is the dev server (npm run dev) still running?');
    }
    show();
  };
  recorder.start();
  say('Recording. Press Space when you are done');
  show();
}

record.addEventListener('click', () => void toggle());
listen.addEventListener('click', () => {
  player?.pause();
  player = new Audio(`/src/story/recordings/${saved.get(all[at]!.id)}?${Date.now()}`);
  void player.play();
});
next.addEventListener('click', () => go(at + 1));
window.addEventListener('keydown', (e) => {
  if (e.key === ' ') {
    e.preventDefault();
    if (!e.repeat) void toggle();
  }
  if (e.key === 'ArrowRight') go(at + 1);
  if (e.key === 'ArrowLeft') go(at - 1);
});
window.addEventListener('keyup', (e) => e.key === ' ' && e.preventDefault()); // or the button under the focus is pressed too

void fetch('/__takes').then((r) => r.json()).then((files: string[]) => {
  keep(files);
  const open = all.findIndex((p) => !saved.has(p.id));
  go(Math.max(0, open));
}).catch(() => say('Open this page from the dev server: npm run dev'));
