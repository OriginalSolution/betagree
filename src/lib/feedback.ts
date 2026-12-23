const MUTE_KEY = 'betagree-muted';

type SoundName = 'kick' | 'goal' | 'whistle' | 'click' | 'skip';

let ctx: AudioContext | null = null;
let muted = typeof localStorage === 'undefined' ? false : localStorage.getItem(MUTE_KEY) === '1';
const listeners = new Set<(muted: boolean) => void>();

export function isMuted() {
  return muted;
}

export function setMuted(next: boolean) {
  muted = next;
  try { localStorage.setItem(MUTE_KEY, next ? '1' : '0'); } catch { /* ignore quota */ }
  listeners.forEach((listener) => listener(muted));
}

export function subscribeMute(listener: (muted: boolean) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function unlockAudio() {
  const audio = getCtx();
  if (audio?.state === 'suspended') void audio.resume();
}

export function playSound(name: SoundName) {
  if (muted) return;
  const audio = getCtx();
  if (!audio) return;
  if (audio.state === 'suspended') void audio.resume();
  if (name === 'kick') thud(audio);
  else if (name === 'goal') {
    swish(audio);
    cheer(audio);
  } else if (name === 'whistle') whistle(audio);
  else click(audio);
}

export function haptic(pattern: number | number[]) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  } catch {
    /* unsupported */
  }
}

export function feedback(name: SoundName, pattern?: number | number[]) {
  unlockAudio();
  playSound(name);
  if (pattern) haptic(pattern);
}

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  return ctx;
}

function thud(audio: AudioContext) {
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(140, now);
  osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.55, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
  osc.connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + 0.2);
  noiseBurst(audio, 0.08, 0.18, 900);
}

function swish(audio: AudioContext) {
  noiseBurst(audio, 0.22, 0.22, 2400);
}

function cheer(audio: AudioContext) {
  const now = audio.currentTime;
  [392, 494, 587].forEach((freq, index) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.04 + index * 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    osc.connect(gain).connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.45);
  });
}

function whistle(audio: AudioContext) {
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(1860, now);
  osc.frequency.setValueAtTime(1480, now + 0.12);
  osc.frequency.setValueAtTime(1860, now + 0.22);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
  osc.connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + 0.36);
}

function click(audio: AudioContext) {
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = 'square';
  osc.frequency.value = 720;
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
  osc.connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + 0.06);
}

function noiseBurst(audio: AudioContext, duration: number, volume: number, cutoff: number) {
  const now = audio.currentTime;
  const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * duration), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  src.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = cutoff;
  gain.gain.value = volume;
  src.connect(filter).connect(gain).connect(audio.destination);
  src.start(now);
}
