// Sound made entirely in code with WebAudio: an engine hum whose pitch follows
// the player's speed, countdown beeps, a lap chime, a finish fanfare and a
// scrape burst. No audio files, nothing loaded. The context starts on the
// first user gesture (browser rule); M mutes everything.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 700;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, seconds, type = 'square', volume = 0.12, delay = 0) {
    if (!ensure() || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  return {
    /** Call from a click/keypress so the browser lets audio start. */
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      if (engineGain && ctx) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      return muted;
    },
    isMuted() {
      return muted;
    },
    /** Engine hum: pitch and volume follow speed (0..1 of top speed). */
    engine(speed01, racing) {
      if (!ctx || !engineOsc) return;
      const target = muted || !racing ? 0 : 0.03 + speed01 * 0.05;
      engineOsc.frequency.setTargetAtTime(55 + speed01 * 165, ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.1);
    },
    light() {
      beep(440, 0.14);
    },
    go() {
      beep(880, 0.4, 'square', 0.14);
    },
    lap() {
      beep(660, 0.12, 'sine', 0.12);
      beep(990, 0.18, 'sine', 0.12, 0.12);
    },
    scrape(strength) {
      if (!ensure() || muted || strength <= 0) return;
      const t0 = ctx.currentTime;
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.12), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = 0.05 + strength * 0.12;
      src.connect(gain).connect(ctx.destination);
      src.start(t0);
    },
    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.22, 'triangle', 0.14, i * 0.14));
    },
  };
}
