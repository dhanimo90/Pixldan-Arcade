// Synthesized sound only: no audio files, no network. A WebAudio context is created lazily on
// the first user gesture (browsers block audio before one); every call is guarded, so the game
// runs the same with sound off, in headless Chrome, or where AudioContext does not exist.

const MUSIC_BPM = 132;
const EIGHTH = 60 / MUSIC_BPM / 2;

// Bass line (A minor neon groove) and a sparkle arpeggio, one bar each, looped.
const BASS = [110, 0, 110, 0, 130.81, 0, 98, 0, 110, 0, 110, 0, 164.81, 0, 146.83, 0];
const ARP = [440, 554.37, 659.25, 880, 659.25, 554.37, 440, 554.37, 440, 554.37, 659.25, 880, 987.77, 880, 659.25, 554.37];

export function createAudio() {
  let ctx = null;
  let master = null;
  let musicGain = null;
  let muted = false;
  let musicOn = false;
  let nextNoteTime = 0;
  let stepIndex = 0;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      musicGain = ctx.createGain();
      musicGain.gain.value = 0.16;
      musicGain.connect(master);
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, dur, type, gain, when, slideTo) {
    if (!ctx || !master) return;
    const t0 = when ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, gain, when) {
    if (!ctx || !master) return;
    const t0 = when ?? ctx.currentTime;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(master);
    src.start(t0);
  }

  function play(name) {
    if (muted || !ensure()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    if (name === 'flipper') tone(300, 0.05, 'square', 0.18, now, 180);
    else if (name === 'bumper') { tone(520, 0.07, 'square', 0.24, now, 340); noiseBurst(0.05, 0.12, now); }
    else if (name === 'sling') tone(400, 0.06, 'triangle', 0.2, now, 300);
    else if (name === 'target') { tone(660, 0.08, 'square', 0.22, now); tone(880, 0.12, 'square', 0.22, now + 0.07); }
    else if (name === 'lane') tone(880, 0.1, 'sine', 0.22, now, 1320);
    else if (name === 'portal') { tone(220, 0.35, 'sine', 0.25, now, 1200); tone(440, 0.3, 'sine', 0.15, now + 0.05, 1760); }
    else if (name === 'drain') { tone(392, 0.16, 'sawtooth', 0.22, now, 196); tone(196, 0.3, 'sawtooth', 0.2, now + 0.12, 98); }
    else if (name === 'extra') { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.12, 'square', 0.2, now + i * 0.08)); }
    else if (name === 'table') { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, 'square', 0.2, now + i * 0.09)); }
    else if (name === 'launch') tone(300, 0.14, 'sine', 0.25, now, 640);
    else if (name === 'multiball') { [440, 554, 659, 880].forEach((f, i) => tone(f, 0.1, 'square', 0.2, now + i * 0.07)); }
    else if (name === 'over') { [330, 262, 208, 165].forEach((f, i) => tone(f, 0.22, 'sawtooth', 0.2, now + i * 0.16)); }
    else if (name === 'nudge') tone(180, 0.08, 'triangle', 0.2, now, 120);
  }

  /** Schedule the chiptune one eighth-note ahead; call every frame while music is on. */
  function musicStep() {
    if (!musicOn || muted || !ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    while (nextNoteTime < ctx.currentTime + 0.15) {
      const bass = BASS[stepIndex % BASS.length];
      const arp = ARP[stepIndex % ARP.length];
      if (bass) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = bass;
        g.gain.setValueAtTime(0.5, nextNoteTime);
        g.gain.exponentialRampToValueAtTime(0.001, nextNoteTime + EIGHTH * 0.95);
        osc.connect(g); g.connect(musicGain);
        osc.start(nextNoteTime); osc.stop(nextNoteTime + EIGHTH);
      }
      if (arp && stepIndex % 2 === 0) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = arp;
        g.gain.setValueAtTime(0.22, nextNoteTime);
        g.gain.exponentialRampToValueAtTime(0.001, nextNoteTime + EIGHTH * 0.9);
        osc.connect(g); g.connect(musicGain);
        osc.start(nextNoteTime); osc.stop(nextNoteTime + EIGHTH);
      }
      nextNoteTime += EIGHTH;
      stepIndex += 1;
    }
  }

  return {
    /** Call on the first gesture: builds the context and starts the music loop. */
    unlock() {
      if (!ensure()) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (!musicOn) {
        musicOn = true;
        nextNoteTime = ctx.currentTime + 0.05;
        stepIndex = 0;
      }
    },
    play,
    musicStep,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
