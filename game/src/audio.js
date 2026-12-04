// Synthesized sound for VOIDCART: no audio files, everything is WebAudio
// oscillators and filtered noise. The context starts on the first user
// gesture; every call is guarded so headless screenshot runs stay silent
// and error-free.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let engineOsc = null;
  let engineGain = null;
  let padNodes = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      startPad();
      startEngine();
      return true;
    } catch {
      return false;
    }
  }

  function startPad() {
    // A slow two-oscillator ambient pad under everything.
    const gain = ctx.createGain();
    gain.gain.value = 0.045;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = 110;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = 164.8;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 130;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    o1.connect(filter);
    o2.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    o1.start();
    o2.start();
    lfo.start();
    padNodes = { gain };
  }

  function startEngine() {
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 52;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
  }

  function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!ensure() || ctx.state !== 'running') return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, vol, freq) {
    if (!ensure() || ctx.state !== 'running') return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start();
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() {
      return muted;
    },
    setEngine(level) {
      if (!ctx || !engineGain || ctx.state !== 'running') return;
      const target = Math.min(0.14, level * 0.14);
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.12);
      engineOsc.frequency.setTargetAtTime(52 + level * 60, ctx.currentTime, 0.12);
    },
    blip() {
      tone(660, 0.09, 'sine', 0.12, 880);
    },
    select() {
      tone(440, 0.07, 'triangle', 0.1);
      tone(660, 0.09, 'triangle', 0.08, null, 0.05);
    },
    denied() {
      tone(160, 0.18, 'square', 0.08, 110);
    },
    scan() {
      tone(300, 0.7, 'sine', 0.12, 1400);
      tone(1500, 0.12, 'sine', 0.08, null, 0.72);
    },
    collect() {
      tone(523, 0.12, 'triangle', 0.14);
      tone(784, 0.16, 'triangle', 0.12, null, 0.08);
      tone(1046, 0.22, 'triangle', 0.1, null, 0.16);
    },
    shard() {
      [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.4, 'sine', 0.14, null, i * 0.11));
    },
    jump() {
      tone(120, 1.1, 'sawtooth', 0.1, 900);
      noiseBurst(0.9, 0.06, 800);
    },
    land() {
      tone(220, 0.5, 'sine', 0.12, 90);
      noiseBurst(0.4, 0.08, 300);
    },
    alarm() {
      tone(880, 0.14, 'square', 0.07);
      tone(880, 0.14, 'square', 0.07, null, 0.2);
    },
    hit() {
      noiseBurst(0.25, 0.16, 500);
      tone(90, 0.3, 'sine', 0.18, 45);
    },
    win() {
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.6, 'triangle', 0.14, null, i * 0.14));
    },
    lose() {
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.7, 'sine', 0.13, null, i * 0.22));
    },
  };
}
