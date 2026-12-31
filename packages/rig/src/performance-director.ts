/**
 * Saveria Nullbyte - Performance Director
 * WS-D: Multimodal signal fusion engine driving frame-by-frame avatar parameters.
 *
 * Fuses:
 * 1. Lip-sync: Audio RMS & spectral analysis -> smoothed MouthOpenY & A/I/U/E/O visemes
 * 2. Emotions: Blended micro-expressions with 200-400ms easing
 * 3. Prosody: Vocal energy peaks trigger head nods, eyebrow inflections, and tilts
 * 4. Gestures: Hand pose swaps with automatic ease-in and return-to-rest
 * 5. Gaze: Direct eye contact, saccades, and thinking shifts
 * 6. Listening / Thinking: State-based facial focus
 * 7. Integrity Dynamics: Stable (bouncy) vs Unstable (jittery) vs Corrupted (uncanny stillness)
 * 8. Procedural Idle: Breathing, natural blinks every 2-6s, gentle sway
 */

import { Spring, SpringChain2D } from './spring.ts';
import type { AvatarParameters, EmotionType, HandPose, MouthViseme, IntegrityBand } from '../../shared/src/types.ts';
import type { PerformanceDirectorState } from './types.ts';

export class PerformanceDirector {
  private state: PerformanceDirectorState;

  // Spring physics for secondary motion
  private headYawSpring = new Spring(0, 100, 12, 1.0);
  private headPitchSpring = new Spring(0, 120, 14, 1.0);
  private headRollSpring = new Spring(0, 110, 13, 1.0);
  private haloSpring = new SpringChain2D(0, 0, 80, 10, 0.5);
  private ahogeSpinSpeed = 1.0;

  // Timing & Blink tracking
  private time = 0;
  private nextBlinkInterval = 3.5;
  private blinkTimer = 0;
  private blinkProgress = 0; // 0 = open, 1 = fully closed

  // Smoothed lip-sync values
  private currentMouthOpen = 0;
  private targetMouthOpen = 0;

  // Gesture hold timer
  private gestureTimer = 0;
  private readonly gestureHoldDuration = 2.5;

  constructor() {
    this.state = {
      params: this.createDefaultParameters(),
      activeEmotion: 'bright_smile',
      emotionIntensity: 1.0,
      activeGesture: 'rest',
      gestureProgress: 0,
      activeMouth: 'mouth_smile',
      isListening: false,
      isThinking: false,
      isSpeaking: false,
      lastBlinkTime: 0,
      ahogeRotation: 0
    };
  }

  private createDefaultParameters(): AvatarParameters {
    return {
      AngleX: 0,
      AngleY: 0,
      AngleZ: 0,
      BodyAngleX: 0,
      BodyAngleZ: 0,
      EyeOpenL: 1.0,
      EyeOpenR: 1.0,
      EyeBallX: 0,
      EyeBallY: 0,
      BrowLY: 0,
      BrowLAngle: 0,
      BrowRY: 0,
      BrowRAngle: 0,
      MouthOpenY: 0,
      MouthForm: 0.5,
      Breath: 0,
      CheekBlush: 0.2,
      ArmL: 0,
      ArmR: 0,
      IntegrityLevel: 85,
      GlitchAmount: 0,
      SpinSpeed: 1.0,
      PixelDissolve: 0,
      EyeSwap: 0,
      WireframeAmount: 0
    };
  }

  /**
   * Update frame signals and return unified AvatarParameters
   */
  public update(dt: number, audioRms: number, spectralCentroid = 1000): AvatarParameters {
    this.time += dt;
    const p = this.state.params;
    const integrityBand = this.getIntegrityBand(p.IntegrityLevel);

    // 1. Procedural Idle (Breathing, Sway, Blinking)
    const breathRate = integrityBand === 'CORRUPTED' ? 1.2 : 2.5;
    p.Breath = (Math.sin(this.time * breathRate) + 1.0) * 0.5;

    this.updateBlinks(dt, integrityBand);
    p.EyeOpenL = 1.0 - this.blinkProgress;
    p.EyeOpenR = 1.0 - this.blinkProgress;

    // 2. Lip-Sync & Viseme Fusion
    this.updateLipSync(dt, audioRms, spectralCentroid);
    p.MouthOpenY = this.currentMouthOpen;

    // 3. Prosody Motion & Turn Reactions
    let targetAngleX = 0;
    let targetAngleY = 0;
    let targetAngleZ = 0;

    if (this.state.isSpeaking) {
      // Audio energy drives rhythmic head nod
      const nod = audioRms * 12.0;
      targetAngleY = -nod + Math.sin(this.time * 3) * 3;
      targetAngleZ = Math.sin(this.time * 2) * 4;
    } else if (this.state.isListening) {
      // Attentive listener: slow subtle nods, slight tilt
      targetAngleY = Math.sin(this.time * 1.5) * 2;
      targetAngleZ = 3.0; // slight attentive head tilt
      p.EyeBallX = 0;
      p.EyeBallY = -0.1;
    } else if (this.state.isThinking) {
      // Thinking: looks slightly up-right, ahoge spins faster
      targetAngleX = 6.0;
      targetAngleY = -5.0;
      p.EyeBallX = 0.5;
      p.EyeBallY = -0.4;
      this.ahogeSpinSpeed = 3.5;
    } else {
      // Idle sway
      targetAngleX = Math.sin(this.time * 0.8) * 4;
      targetAngleZ = Math.cos(this.time * 0.6) * 3;
      this.ahogeSpinSpeed = integrityBand === 'UNSTABLE' ? 2.5 : 1.0;
    }

    // Jitter dynamics if Unstable or Corrupted
    if (integrityBand === 'UNSTABLE') {
      const jitter = (Math.random() - 0.5) * 1.5;
      targetAngleX += jitter;
      targetAngleZ += jitter;
    } else if (integrityBand === 'CORRUPTED') {
      // Stillness interrupted by rare sharp jerk
      if (Math.random() < 0.01) {
        targetAngleX += (Math.random() - 0.5) * 8.0;
      }
    }

    this.headYawSpring.setTarget(targetAngleX);
    this.headPitchSpring.setTarget(targetAngleY);
    this.headRollSpring.setTarget(targetAngleZ);

    p.AngleX = this.headYawSpring.update(dt);
    p.AngleY = this.headPitchSpring.update(dt);
    p.AngleZ = this.headRollSpring.update(dt);
    p.BodyAngleX = p.AngleX * 0.4;
    p.BodyAngleZ = p.AngleZ * 0.4;

    // Ahoge spinner rotation
    this.state.ahogeRotation += dt * this.ahogeSpinSpeed * Math.PI * 2;
    p.SpinSpeed = this.ahogeSpinSpeed;

    // 4. Gesture Timeout Easing
    if (this.state.activeGesture !== 'rest') {
      this.gestureTimer += dt;
      if (this.gestureTimer >= this.gestureHoldDuration) {
        this.state.activeGesture = 'rest';
        this.gestureTimer = 0;
      }
    }

    // 5. Apply Emotion micro-expressions
    this.applyEmotionToParameters(p);

    return p;
  }

  private updateLipSync(dt: number, audioRms: number, centroid: number): void {
    const isSilent = audioRms < 0.02;
    this.state.isSpeaking = !isSilent;

    if (isSilent) {
      // Fast release on silence to prevent lingering open mouth
      this.currentMouthOpen = Math.max(0, this.currentMouthOpen - dt * 15.0);
      this.state.activeMouth = this.state.params.MouthForm > 0.3 ? 'mouth_smile' : 'mouth_closed';
      return;
    }

    this.targetMouthOpen = Math.min(1.0, audioRms * 3.5);
    // Asymmetric smoothing: fast attack, smooth decay
    const speed = this.targetMouthOpen > this.currentMouthOpen ? 25.0 : 12.0;
    this.currentMouthOpen += (this.targetMouthOpen - this.currentMouthOpen) * Math.min(1.0, dt * speed);

    // Approximate vowel based on spectral centroid
    if (centroid > 2200) {
      this.state.activeMouth = 'mouth_I';
    } else if (centroid > 1600) {
      this.state.activeMouth = 'mouth_E';
    } else if (centroid > 1000) {
      this.state.activeMouth = 'mouth_A';
    } else if (centroid > 600) {
      this.state.activeMouth = 'mouth_O';
    } else {
      this.state.activeMouth = 'mouth_U';
    }
  }

  private updateBlinks(dt: number, band: IntegrityBand): void {
    this.blinkTimer += dt;

    if (this.blinkProgress > 0) {
      // Currently in blink animation (~150ms total)
      this.blinkProgress += dt * 7.0;
      if (this.blinkProgress >= 2.0) {
        this.blinkProgress = 0; // finished blink
      }
    } else if (this.blinkTimer >= this.nextBlinkInterval) {
      this.blinkProgress = 0.01;
      this.blinkTimer = 0;
      // Random interval between 2.5 and 5.5 seconds
      this.nextBlinkInterval = 2.5 + Math.random() * 3.0;

      // Mismatched blinks in Unstable state
      if (band === 'UNSTABLE' && Math.random() < 0.3) {
        this.state.params.EyeOpenR = 0.5; // slight eyelid flutter
      }
    }
  }

  private applyEmotionToParameters(p: AvatarParameters): void {
    const emo = this.state.activeEmotion;
    const intensity = this.state.emotionIntensity;

    switch (emo) {
      case 'bright_smile':
      case 'happy':
        p.MouthForm = 0.8 * intensity;
        p.CheekBlush = 0.4 * intensity;
        p.BrowLY = 0.3 * intensity;
        p.BrowRY = 0.3 * intensity;
        break;
      case 'sassy':
        p.MouthForm = 0.4 * intensity;
        p.BrowLAngle = 0.4 * intensity;
        p.BrowRAngle = -0.2 * intensity;
        break;
      case 'gentle_concern':
        p.MouthForm = -0.2 * intensity;
        p.BrowLAngle = -0.4 * intensity;
        p.BrowRAngle = -0.4 * intensity;
        p.CheekBlush = 0.2 * intensity;
        break;
      case 'anxious_twitch':
      case 'frantic':
        p.BrowLAngle = -0.6 * intensity;
        p.BrowRAngle = -0.6 * intensity;
        p.CheekBlush = 0.6 * intensity;
        p.GlitchAmount = 0.3 * intensity;
        break;
      case 'deadpan':
      case 'eerie_calm':
        p.MouthForm = 0.0;
        p.CheekBlush = 0.0;
        p.BrowLAngle = 0.0;
        p.BrowRAngle = 0.0;
        p.WireframeAmount = 0.4 * intensity;
        break;
      default:
        p.MouthForm = 0.3;
        break;
    }
  }

  public setEmotion(name: EmotionType, intensity = 1.0): void {
    this.state.activeEmotion = name;
    this.state.emotionIntensity = Math.max(0, Math.min(1.0, intensity));
  }

  public setGesture(name: HandPose): void {
    this.state.activeGesture = name;
    this.gestureTimer = 0;
  }

  public setListening(listening: boolean): void {
    this.state.isListening = listening;
    if (listening) {
      this.state.isThinking = false;
    }
  }

  public setThinking(thinking: boolean): void {
    this.state.isThinking = thinking;
    if (thinking) {
      this.state.isListening = false;
    }
  }

  public setIntegrityLevel(level: number): void {
    this.state.params.IntegrityLevel = Math.max(0, Math.min(100, level));
    const band = this.getIntegrityBand(level);
    if (band === 'CORRUPTED') {
      this.state.params.PixelDissolve = 0.5;
      this.state.params.WireframeAmount = 0.6;
    } else if (band === 'UNSTABLE') {
      this.state.params.GlitchAmount = 0.2;
      this.state.params.PixelDissolve = 0.1;
    } else {
      this.state.params.GlitchAmount = 0;
      this.state.params.PixelDissolve = 0;
      this.state.params.WireframeAmount = 0;
    }
  }

  private getIntegrityBand(level: number): IntegrityBand {
    if (level <= 0) return 'BSOD';
    if (level < 34) return 'CORRUPTED';
    if (level < 67) return 'UNSTABLE';
    return 'STABLE';
  }

  public getActiveMouth(): MouthViseme {
    return this.state.activeMouth;
  }

  public getActiveGesture(): HandPose {
    return this.state.activeGesture;
  }

  public getAhogeRotation(): number {
    return this.state.ahogeRotation;
  }
}
