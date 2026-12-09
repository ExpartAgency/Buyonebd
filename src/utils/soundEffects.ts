// Web Audio API pure synth sound effects (no external mp3 dependency)

class AudioEngine {
  private ctx: AudioContext | null = null;
  private ringOscillator: OscillatorNode | null = null;
  private ringGain: GainNode | null = null;
  private isRinging = false;
  private ringInterval: any = null;

  private getContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) throw new Error('AudioContext unsupported');
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    try {
      this.getContext();
    } catch {
      // ignore on unsupported environments
    }
  }

  // Play standard telephone dual-tone ring cadence
  startPhoneRingtone() {
    if (this.isRinging) return;
    this.isRinging = true;

    const playRingBurst = () => {
      if (!this.isRinging) return;
      try {
        const ctx = this.getContext();
        const now = ctx.currentTime;

        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();

        osc1.frequency.value = 440; // Hz
        osc2.frequency.value = 480; // Hz

        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.15, now + 0.05);
        gain.gain.setValueAtTime(0.15, now + 1.8);
        gain.gain.linearRampToValueAtTime(0.001, now + 2.0);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);

        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 2.0);
        osc2.stop(now + 2.0);
      } catch (err) {
        console.warn('Audio ringtone error', err);
      }
    };

    playRingBurst();
    this.ringInterval = setInterval(() => {
      if (this.isRinging) {
        playRingBurst();
      } else {
        clearInterval(this.ringInterval);
      }
    }, 4000);
  }

  stopPhoneRingtone() {
    this.isRinging = false;
    if (this.ringInterval) {
      clearInterval(this.ringInterval);
      this.ringInterval = null;
    }
  }

  // DTMF keypad beep for keypress (1 or 2)
  playDtmfTone(digit: string) {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;

      let freq1 = 697;
      let freq2 = 1209;

      if (digit === '1') {
        freq1 = 697;
        freq2 = 1209;
      } else if (digit === '2') {
        freq1 = 697;
        freq2 = 1336;
      }

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.frequency.value = freq1;
      osc2.frequency.value = freq2;

      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.2);
      osc2.stop(now + 0.2);
    } catch {
      // Audio fallback
    }
  }

  // Authentic dual-tone outgoing ringback when dialing Shop Assistant
  startOutgoingRingback() {
    if (this.isRinging) return;
    this.isRinging = true;

    const playRingback = () => {
      if (!this.isRinging) return;
      try {
        const ctx = this.getContext();
        const now = ctx.currentTime;
        // Two crisp ring pulses (0..0.42s and 0.62..1.08s) like a real phone call ringback
        [
          { start: 0, dur: 0.42 },
          { start: 0.62, dur: 0.45 }
        ].forEach(({ start, dur }) => {
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const gain = ctx.createGain();
          osc1.type = 'sine';
          osc2.type = 'sine';
          osc1.frequency.value = 400;
          osc2.frequency.value = 450;

          const t0 = now + start;
          gain.gain.setValueAtTime(0, t0);
          gain.gain.linearRampToValueAtTime(0.085, t0 + 0.025);
          gain.gain.setValueAtTime(0.085, t0 + dur - 0.04);
          gain.gain.linearRampToValueAtTime(0.001, t0 + dur);

          osc1.connect(gain);
          osc2.connect(gain);
          gain.connect(ctx.destination);
          osc1.start(t0);
          osc2.start(t0);
          osc1.stop(t0 + dur + 0.02);
          osc2.stop(t0 + dur + 0.02);
        });
      } catch {}
    };

    playRingback();
    this.ringInterval = setInterval(() => {
      if (this.isRinging) {
        playRingback();
      } else {
        clearInterval(this.ringInterval);
      }
    }, 2400);
  }

  // Subtle realistic receiver pickup tone when a voice call connects
  playCallConnectedTone() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      [660, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + idx * 0.07;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(0.09, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.16);
      });
    } catch {}
  }

  // Distinct crisp double-ping for incoming customer live chat / inquiry
  playChatNotificationChime() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      [880, 1174.66].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + idx * 0.11;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(0.11, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.26);
      });
    } catch {}
  }

  // Order success chime
  playSuccessChime() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = now + idx * 0.1;

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);

        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(0.12, startTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.4);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + 0.4);
      });
    } catch {
      // Audio fallback
    }
  }
}

export const audioEngine = new AudioEngine();
