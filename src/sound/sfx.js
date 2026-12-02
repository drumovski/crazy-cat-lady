import { getSfxVolume } from "./soundSettings.js";
import { getAudioContext, getSfxGain, resumeAudio } from "./audioGraph.js";

// One sound file per card/event, served statically from public/sounds/. Maps
// the engine's sfxEvents keys (see engine.js) to filenames. mp3 (not the
// original wav exports) to keep the deployed bundle small.
const SOUND_FILES = {
  shuffle: "Shuffle.mp3",
  dealCard: "Deal Card.mp3",
  wakeCat: "Wake Cat.mp3",
  gingerTomBackToSleep: "Ginger Tom Back to Sleep.mp3",
  fish: "Fish.mp3",
  seagull: "Seagull.mp3",
  catnip: "Catnip.mp3",
  snail: "Snail.mp3",
  laser: "Laser Pointer2.mp3",
  win: "Applause.mp3"
};

// Each sound is fetched and decoded once into an AudioBuffer, then played
// through the shared sound-effects GainNode (audioGraph.js) — not via
// <audio> elements with `.volume`, which iOS Safari ignores (the volume
// slider and "Mute all" had no effect on iPhones). A fresh
// AudioBufferSourceNode per play lets the same sound overlap with itself
// (e.g. a burst of "dealCard" plays). Holds the in-flight Promise until the
// decode lands, so concurrent requests share one fetch.
const bufferCache = new Map();

function loadBuffer(file) {
  if (!bufferCache.has(file)) {
    const context = getAudioContext();
    if (!context) return null;
    const pending = fetch(encodeURI(`/sounds/${file}`))
      .then(res => res.arrayBuffer())
      // Callback form, not just the returned Promise — older Safari only
      // supports the callback signature of decodeAudioData.
      .then(data => new Promise((resolve, reject) => context.decodeAudioData(data, resolve, reject)))
      .then(buffer => {
        bufferCache.set(file, buffer);
        return buffer;
      })
      .catch(() => {
        // Let a later play retry instead of caching the failure forever.
        bufferCache.delete(file);
        return null;
      });
    bufferCache.set(file, pending);
  }
  return bufferCache.get(file);
}

function startBuffer(file, { loop = false } = {}) {
  const context = getAudioContext();
  const buffer = loadBuffer(file);
  // Still decoding (a cold first play right after load): skip rather than
  // play late, out of sync with the action that triggered it.
  if (!context || !(buffer instanceof AudioBuffer)) return null;
  resumeAudio();
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = loop;
  source.connect(getSfxGain());
  source.start();
  return source;
}

export function playSfx(key) {
  if (!SOUND_FILES[key] || getSfxVolume() === 0) return;
  startBuffer(SOUND_FILES[key]);
}

// Plays a whole batch of events in order, staggered slightly so repeats
// (e.g. three "dealCard" events from one math discard) read as distinct
// dings instead of one overlapping blob, and a "shuffle" followed by several
// "dealCard"s sounds like an actual shuffle-then-deal instead of firing at
// once.
export function playSfxBatch(events, staggerMs = 150) {
  events.forEach((key, i) => {
    setTimeout(() => playSfx(key), i * staggerMs);
  });
}

// The block-timer countdown's ticking clock — a single persistent looping
// instance (not a one-shot like the events above) that GameBoard starts and
// stops to bracket exactly the countdown window: it loops if the clip is
// shorter than the remaining count, and gets cut off immediately (even
// mid-clip) the moment the countdown ends, whichever comes first.
// Started even at volume 0: it plays through the same sound-effects GainNode
// as everything else, so a live volume change mid-countdown (either way,
// including up from 0) applies immediately.
const CLOCK_FILE = "Clock.mp3";
let clockSource = null;

export function startClockTick() {
  stopClockTick();
  clockSource = startBuffer(CLOCK_FILE, { loop: true });
}

export function stopClockTick() {
  if (!clockSource) return;
  try {
    clockSource.stop();
  } catch {
    // Already stopped — nothing to do.
  }
  clockSource = null;
}

// Warms the browser's cache for every sound effect (and the clock tick) as
// soon as the app loads, so the first real play of each doesn't have to wait
// on a fresh network fetch + decode. "dealCard" plays constantly, so it's
// always warm by the time it matters regardless — but most other sounds
// (Fish, Seagull, Laser Pointer2, the very first "shuffle" of a session,
// etc.) only play occasionally, each considerably bigger than the tiny
// Deal Card clip, so a cold first play noticeably lags behind the action
// that triggered it without this.
export function preloadSfx() {
  Object.values(SOUND_FILES).forEach(loadBuffer);
  loadBuffer(CLOCK_FILE);
}
