(function () {
  'use strict';

  const FL = (globalThis.Foglight = globalThis.Foglight || {});

  function createAudioEngine() {
    let ctx = null;
    let masterGain = null;
    let engineGain = null;
    let engineOsc1 = null;
    let engineOsc2 = null;
    let engineFilter = null;
    let propLfo = null;
    let windGain = null;
    let windFilter = null;
    let muted = false;
    let started = false;

    function ensureStarted() {
      if (started) {
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        return true;
      }
      const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AudioCtx) return false;
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : 0.42;
        masterGain.connect(ctx.destination);

        // Propeller & piston engine hum (dual detuned oscillators + warm low-pass + prop pulse)
        engineFilter = ctx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 260;
        engineFilter.Q.value = 1.6;

        engineGain = ctx.createGain();
        engineGain.gain.value = 0.0001;

        engineOsc1 = ctx.createOscillator();
        engineOsc1.type = 'sawtooth';
        engineOsc1.frequency.value = 62;

        engineOsc2 = ctx.createOscillator();
        engineOsc2.type = 'triangle';
        engineOsc2.frequency.value = 31;

        // Subtle prop-blade flutter modulation
        propLfo = ctx.createOscillator();
        const lfoDepth = ctx.createGain();
        propLfo.frequency.value = 14;
        lfoDepth.gain.value = 0.035;
        propLfo.connect(lfoDepth);
        lfoDepth.connect(engineGain.gain);

        engineOsc1.connect(engineFilter);
        engineOsc2.connect(engineFilter);
        engineFilter.connect(engineGain);
        engineGain.connect(masterGain);

        engineOsc1.start();
        engineOsc2.start();
        propLfo.start();

        // Wind rush (looping white noise through bandpass filter)
        const bufLen = ctx.sampleRate * 2;
        const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        const windSrc = ctx.createBufferSource();
        windSrc.buffer = noiseBuf;
        windSrc.loop = true;

        windFilter = ctx.createBiquadFilter();
        windFilter.type = 'bandpass';
        windFilter.frequency.value = 420;
        windFilter.Q.value = 0.9;

        windGain = ctx.createGain();
        windGain.gain.value = 0.0001;

        windSrc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(masterGain);
        windSrc.start();

        started = true;
        return true;
      } catch (_err) {
        return false;
      }
    }

    function setMuted(next) {
      muted = !!next;
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, ctx.currentTime, 0.04);
      }
    }

    function toggleMute() {
      setMuted(!muted);
      return muted;
    }

    function isMuted() {
      return muted;
    }

    function tone(freq, dur, type, vol, delay, endFreq) {
      if (!started || muted || !ctx) return;
      const now = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq != null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
      }
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol || 0.2, now + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }

    function noiseBurst(dur, freq, vol) {
      if (!started || muted || !ctx) return;
      const now = ctx.currentTime;
      const len = Math.max(128, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = freq || 380;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol || 0.25, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(masterGain);
      src.start(now);
    }

    function playClick() {
      if (!ensureStarted() || muted) return;
      tone(680, 0.055, 'triangle', 0.14, 0, 480);
    }

    function playRingChime(perfect) {
      const notes = perfect ? [587.33, 739.99, 880.0, 1174.66] : [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notes.length; i++) {
        tone(notes[i], 0.34, 'triangle', 0.18, i * 0.055);
        tone(notes[i] * 2, 0.22, 'sine', 0.07, i * 0.055);
      }
    }

    function playFuelChime() {
      tone(440, 0.22, 'sine', 0.18, 0);
      tone(659.25, 0.28, 'triangle', 0.2, 0.08);
      tone(880, 0.35, 'sine', 0.16, 0.16);
    }

    function playTouchdown(hardness) {
      const h = Math.max(0.2, Math.min(1, hardness || 0.4));
      tone(115, 0.22, 'sine', 0.26 * h, 0, 38);
      noiseBurst(0.18 + h * 0.12, 260 + h * 260, 0.28 * h);
    }

    function playScrape(intensity) {
      const k = Math.max(0.3, Math.min(1, intensity || 0.7));
      noiseBurst(0.24, 900, 0.3 * k);
      tone(190, 0.16, 'sawtooth', 0.16 * k, 0, 95);
    }

    function playStallBeep() {
      tone(920, 0.11, 'square', 0.09, 0, 880);
    }

    function playCompleteStinger() {
      const chord = [392.0, 493.88, 587.33, 783.99, 987.77];
      for (let i = 0; i < chord.length; i++) {
        tone(chord[i], 0.85, 'triangle', 0.14, i * 0.08);
      }
    }

    function playFailStinger() {
      tone(280, 0.32, 'sawtooth', 0.16, 0, 195);
      tone(195, 0.55, 'triangle', 0.2, 0.16, 98);
      noiseBurst(0.35, 320, 0.25);
    }

    function updateContinuous(state) {
      if (!started || !ctx) return;
      const now = ctx.currentTime;
      const active = state.mode === 'playing';
      const p = state.plane;

      if (!active || muted) {
        engineGain.gain.setTargetAtTime(0.0001, now, 0.12);
        windGain.gain.setTargetAtTime(0.0001, now, 0.12);
      } else {
        const hasFuel = p.fuel > 0;
        const thr = hasFuel ? p.throttle : 0;
        const baseFreq = 46 + thr * 68 + p.speed * 0.35;
        engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.08);
        engineOsc2.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.08);
        propLfo.frequency.setTargetAtTime(10 + thr * 22, now, 0.08);
        engineFilter.frequency.setTargetAtTime(190 + thr * 360 + p.speed * 3.5, now, 0.1);
        engineGain.gain.setTargetAtTime(hasFuel ? 0.075 + thr * 0.115 : 0.008, now, 0.1);

        const spdNorm = Math.max(0, Math.min(1, p.speed / 72));
        windFilter.frequency.setTargetAtTime(260 + spdNorm * 950, now, 0.1);
        windGain.gain.setTargetAtTime(spdNorm * spdNorm * 0.16, now, 0.1);
      }

      // Consume discrete mission events
      for (let i = 0; i < state.events.length; i++) {
        const ev = state.events[i];
        if (ev.type === 'ring') playRingChime(ev.data.perfect);
        else if (ev.type === 'fuel') playFuelChime();
        else if (ev.type === 'touchdown') playTouchdown(ev.data.hardness);
        else if (ev.type === 'scrape') playScrape(ev.data.intensity);
        else if (ev.type === 'stall') playStallBeep();
        else if (ev.type === 'complete') playCompleteStinger();
        else if (ev.type === 'fail') playFailStinger();
      }
    }

    return {
      ensureStarted,
      setMuted,
      toggleMute,
      isMuted,
      playClick,
      updateContinuous
    };
  }

  FL.createAudioEngine = createAudioEngine;
})();
