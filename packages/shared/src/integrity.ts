/**
 * Saveria Nullbyte - Integrity State Machine & Engine
 *
 * Implements 0-100 stability scale, hysteresis around threshold boundaries,
 * passive regeneration, tool clamping, and manual overrides.
 */

import type { IntegrityBand, IntegrityState } from './types.ts';

export class IntegrityEngine {
  private level: number;
  private band: IntegrityBand;
  private lastUpdated: number;
  private regenRatePerMin: number;
  private minHistoryDelta: number = 0;
  private lastDeltaTimestamp: number = 0;

  // Hysteresis margins to prevent threshold flicker
  // Upward threshold requires crossing threshold + margin
  // Downward threshold requires crossing threshold - margin
  private static readonly MARGIN = 1.5;

  constructor(initialLevel = 85, regenRatePerMin = 2.0) {
    this.level = Math.max(0, Math.min(100, initialLevel));
    this.band = this.calculateBand(this.level, null);
    this.lastUpdated = Date.now();
    this.regenRatePerMin = regenRatePerMin;
  }

  public getState(): IntegrityState {
    this.applyPassiveRegen();
    return {
      level: Math.round(this.level * 10) / 10,
      band: this.band,
      lastUpdated: this.lastUpdated,
      regenRatePerMin: this.regenRatePerMin
    };
  }

  public getLevel(): number {
    return this.getState().level;
  }

  public getBand(): IntegrityBand {
    return this.getState().band;
  }

  /**
   * Apply natural regeneration toward baseline (Stable: 80)
   */
  private applyPassiveRegen(): void {
    const now = Date.now();
    const elapsedMinutes = (now - this.lastUpdated) / (1000 * 60);
    if (elapsedMinutes <= 0.05) return;

    // Only regenerate passively if level is between 10 and 80
    // (doesn't auto-heal if critically corrupted without user patch, but recovers from minor stress)
    const targetBaseline = 80;
    if (this.level < targetBaseline && this.level > 25) {
      const delta = this.regenRatePerMin * elapsedMinutes;
      this.level = Math.min(targetBaseline, this.level + delta);
      this.band = this.calculateBand(this.level, this.band);
    }
    this.lastUpdated = now;
  }

  /**
   * Apply delta with rate-limiting and bounding
   */
  public applyDelta(delta: number, isUserOverride = false): IntegrityState {
    this.applyPassiveRegen();

    const now = Date.now();
    let effectiveDelta = delta;

    if (!isUserOverride) {
      // Bound AI-driven delta to [-10, 10]
      effectiveDelta = Math.max(-10, Math.min(10, delta));

      // Rate limit AI tool changes to at most once every 3 seconds
      if (now - this.lastDeltaTimestamp < 3000) {
        effectiveDelta = effectiveDelta * 0.5; // Dampen rapid successive calls
      }
    }

    this.lastDeltaTimestamp = now;
    this.level = Math.max(0, Math.min(100, this.level + effectiveDelta));

    if (this.level === 0) {
      this.band = 'BSOD';
      // Automated reboot sequence triggers
    } else {
      this.band = this.calculateBand(this.level, this.band);
    }

    this.lastUpdated = now;
    return this.getState();
  }

  /**
   * Manual Reboot button (resets to 100 with New Game+ energy)
   */
  public reboot(): IntegrityState {
    this.level = 100;
    this.band = 'STABLE';
    this.lastUpdated = Date.now();
    return this.getState();
  }

  /**
   * Manual Set Level override
   */
  public setLevel(target: number): IntegrityState {
    this.level = Math.max(0, Math.min(100, target));
    if (this.level === 0) {
      this.band = 'BSOD';
    } else {
      this.band = this.calculateBand(this.level, null);
    }
    this.lastUpdated = Date.now();
    return this.getState();
  }

  /**
   * Calculate band with hysteresis:
   * STABLE: 67-100
   * UNSTABLE: 34-66
   * CORRUPTED: 1-33
   * BSOD: 0
   */
  private calculateBand(level: number, currentBand: IntegrityBand | null): IntegrityBand {
    if (level <= 0) return 'BSOD';

    const m = IntegrityEngine.MARGIN;

    if (currentBand === 'STABLE') {
      if (level < 67 - m) {
        return level <= 33 ? 'CORRUPTED' : 'UNSTABLE';
      }
      return 'STABLE';
    }

    if (currentBand === 'UNSTABLE') {
      if (level >= 67 + m) return 'STABLE';
      if (level < 34 - m) return 'CORRUPTED';
      return 'UNSTABLE';
    }

    if (currentBand === 'CORRUPTED') {
      if (level >= 34 + m) {
        return level >= 67 ? 'STABLE' : 'UNSTABLE';
      }
      return 'CORRUPTED';
    }

    // Default without prior band
    if (level >= 67) return 'STABLE';
    if (level >= 34) return 'UNSTABLE';
    return 'CORRUPTED';
  }
}
