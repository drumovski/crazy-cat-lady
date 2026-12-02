import { getMusicVolume, subscribeMusicVolume, getSfxVolume, subscribeSfxVolume } from "./soundSettings.js";

// One shared Web Audio graph for all of the app's sound: a GainNode per
// volume channel (music, sound effects), both feeding the speakers. Volume is
// applied through these gain nodes, NOT HTMLMediaElement.volume — iOS Safari
// treats `.volume` as read-only (setting it silently does nothing, playback
// stays at full volume), which is why the volume sliders and "Mute all" had
// no effect on iPhones/iPads while working everywhere else. A GainNode is
// honored on every platform, iOS included.
const AudioContextClass =
  typeof window !== "undefined" ? window.AudioContext || window.webkitAudioContext : null;

let ctx = null;
let musicGain = null;
let sfxGain = null;

export function getAudioContext() {
  if (!ctx && AudioContextClass) {
    ctx = new AudioContextClass();
    musicGain = ctx.createGain();
    sfxGain = ctx.createGain();
    musicGain.gain.value = getMusicVolume();
    sfxGain.gain.value = getSfxVolume();
    musicGain.connect(ctx.destination);
    sfxGain.connect(ctx.destination);
    subscribeMusicVolume(volume => {
      musicGain.gain.value = volume;
    });
    subscribeSfxVolume(volume => {
      sfxGain.gain.value = volume;
    });
  }
  return ctx;
}

export function getMusicGain() {
  getAudioContext();
  return musicGain;
}

export function getSfxGain() {
  getAudioContext();
  return sfxGain;
}

// An AudioContext starts "suspended" until a user gesture resumes it (and iOS
// can drop it back to "interrupted" after a phone call or backgrounding), and
// anything routed through a non-running context is silent — including the
// music <audio> element once it's connected via createMediaElementSource.
// So resume on every real gesture, forever, not just the first one. Same
// release-style event set as music.js uses, for the same reason (pointerdown
// doesn't count as a user activation on iOS).
export function resumeAudio() {
  const context = getAudioContext();
  if (context && context.state !== "running") {
    context.resume().catch(() => {});
  }
}

if (typeof window !== "undefined") {
  // Plain <audio> elements play through the iPhone's silent switch, but Web
  // Audio respects it by default — without this, moving sound onto Web Audio
  // would have quietly made the game silent for anyone with their ringer
  // off. "playback" keeps the previous behavior. Safari 16.4+ only; older
  // versions just ignore it.
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback";
  } catch {
    // Not supported — nothing to do.
  }

  window.addEventListener("click", resumeAudio);
  window.addEventListener("touchend", resumeAudio);
  window.addEventListener("keydown", resumeAudio);
}
