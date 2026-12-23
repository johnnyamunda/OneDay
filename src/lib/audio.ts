"use client";

/**
 * Web Audio singing bowl & gentle chime service (ported faithfully from OneDay v1).
 */
export class BellService {
  private ctx: AudioContext | null = null;
  public enabled = true;

  public init() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  public playGentleBell() {
    if (!this.enabled || typeof window === "undefined") return;
    try {
      this.init();
      if (!this.ctx) return;

      const freqs = [432, 864, 1296];
      const now = this.ctx.currentTime;

      freqs.forEach((freq, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);

        const initialGain = 0.22 / (idx + 1);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(initialGain, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.00001, now + 3.4);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 3.5);
      });

      if ("vibrate" in navigator) navigator.vibrate([70, 40, 70]);
    } catch {
      // Ignore audio errors on locked contexts
    }
  }

  public playMeditationClosingBells() {
    if (!this.enabled || typeof window === "undefined") return;
    try {
      this.init();
      if (!this.ctx) return;

      const chimeTimes = [0, 1.2, 2.4];
      const chimeFreqs = [288, 432, 576];

      chimeTimes.forEach((delay, strikeIdx) => {
        if (!this.ctx) return;
        const strikeStart = this.ctx.currentTime + delay;
        const baseFreq = chimeFreqs[strikeIdx];

        [baseFreq, baseFreq * 2].forEach((freq, harmonicIdx) => {
          if (!this.ctx) return;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, strikeStart);

          const initialGain = 0.26 / (harmonicIdx + 1);
          gain.gain.setValueAtTime(0.0001, strikeStart);
          gain.gain.exponentialRampToValueAtTime(initialGain, strikeStart + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.00001, strikeStart + 3.2);

          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(strikeStart);
          osc.stop(strikeStart + 3.3);
        });
      });

      if ("vibrate" in navigator) navigator.vibrate([90, 80, 90, 80, 150]);
    } catch {
      // Ignore audio errors
    }
  }
}

export const bells = new BellService();

/**
 * Screen Wake Lock service with automatic re-acquire on visibility return.
 */
class WakeLockController {
  private sentinel: WakeLockSentinel | null = null;
  private wanted = false;

  private handleVisibility = async () => {
    if (document.visibilityState === "visible" && this.wanted) {
      await this.acquire();
    }
  };

  private async acquire() {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    try {
      this.sentinel = await navigator.wakeLock.request("screen");
    } catch {
      // Unavailable or denied by OS
    }
  }

  public async request() {
    if (typeof document === "undefined") return;
    this.wanted = true;
    await this.acquire();
    document.addEventListener("visibilitychange", this.handleVisibility);
  }

  public async release() {
    this.wanted = false;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibility);
    }
    if (this.sentinel) {
      try {
        await this.sentinel.release();
      } catch {
        // Ignore release errors
      }
      this.sentinel = null;
    }
  }
}

export const wakeLock = new WakeLockController();
