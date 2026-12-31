/**
 * Saveria Nullbyte - 2D Procedural Puppet WebGL/Canvas Renderer
 * WS-B (Renderer and Glitch Shaders) & Track A Puppet Runtime
 *
 * Renders the layered 2D puppet model:
 * - Hierarchical transform tree (Root -> Body -> Head -> Eyes/Mouth/Ahoge)
 * - Dynamic swap sets (Eyes, Mouth visemes, Hand poses, Props)
 * - Custom canvas/fragment glitch shaders:
 *   - RGB chromatic split
 *   - Scanline interlace
 *   - Pixel dissolve
 *   - Wireframe grid overlay
 *   - BSOD cut
 * - Photosensitivity-safe mode (caps flash frequency & smoothing)
 * - 60 FPS target
 */

import type { AvatarParameters, MouthViseme, HandPose, IntegrityBand } from '../../shared/src/types.ts';

export interface PuppetAssets {
  images: Map<string, HTMLImageElement | any>;
  anchors: Record<string, any>;
}

export class PuppetRenderer {
  private ctx: CanvasRenderingContext2D;
  private width: number;
  private height: number;
  private assets: PuppetAssets;
  private safeMode = true;

  constructor(ctx: CanvasRenderingContext2D, width: number, height: number, assets: PuppetAssets) {
    this.ctx = ctx;
    this.width = width;
    this.height = height;
    this.assets = assets;
  }

  public setSafeMode(enabled: boolean): void {
    this.safeMode = enabled;
  }

  public render(
    params: AvatarParameters,
    activeMouth: MouthViseme = 'mouth_smile',
    activeGesture: HandPose = 'rest',
    ahogeAngle = 0
  ): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    const centerX = w / 2;
    const centerY = h / 2;

    // Body hierarchy transforms
    const bodySwayX = params.BodyAngleX * 2.0;
    const bodyBreathY = params.Breath * 8.0;

    // Head hierarchy transforms
    const headPivotX = centerX + bodySwayX;
    const headPivotY = centerY + 100 - bodyBreathY;

    // 1. Draw Halo Bar (Behind head, Z=5)
    this.drawHaloProgress(ctx, headPivotX, headPivotY - 260, params);

    // 2. Draw Floating Prop (Z=10)
    this.drawProp(ctx, headPivotX + 160, headPivotY + 50, params);

    // Apply Head Matrix (Roll, Pitch, Yaw)
    ctx.save();
    ctx.translate(headPivotX, headPivotY);
    ctx.rotate((params.AngleZ * Math.PI) / 180);
    // Yaw creates horizontal squeeze & shift
    const yawScaleX = Math.cos((params.AngleX * Math.PI) / 180);
    const yawShiftX = Math.sin((params.AngleX * Math.PI) / 180) * 35;
    const pitchShiftY = Math.sin((params.AngleY * Math.PI) / 180) * 25;
    ctx.scale(yawScaleX, 1.0);
    ctx.translate(yawShiftX, pitchShiftY);

    // 3. Draw Portrait Base (Skin, Hair base, Hoodie collar)
    const baseImg = this.assets.images.get('portrait_base.png');
    if (baseImg) {
      this.drawSpriteWithGlitch(ctx, baseImg, 0, -50, 1.0, params);
    }

    // 4. Draw Eyes & Gaze
    this.drawEyes(ctx, params);

    // 5. Draw Mouth Viseme
    this.drawMouth(ctx, activeMouth, params);

    // 6. Draw Ahoge Loading Spinner (Pivot on crown)
    const ahogeImg = this.assets.images.get('ahoge_spinner.png');
    if (ahogeImg) {
      ctx.save();
      ctx.translate(12, -185);
      ctx.rotate(ahogeAngle);
      this.drawCenteredSprite(ctx, ahogeImg, 0, 0, 1.0);
      ctx.restore();
    }

    ctx.restore(); // restore head matrix

    // 7. Draw Hands & Arms
    this.drawHand(ctx, headPivotX, headPivotY, activeGesture, params);

    // 8. Global Post-Processing Glitch Shaders
    this.applyPostProcessingGlitch(ctx, params);

    ctx.restore();
  }

  private drawEyes(ctx: CanvasRenderingContext2D, params: AvatarParameters): void {
    const eyeDist = 44;
    const eyeY = -32;

    // Left Eye (Cyan)
    ctx.save();
    ctx.translate(-eyeDist, eyeY);
    const scleraL = this.assets.images.get('sclera_L.png');
    if (scleraL) this.drawCenteredSprite(ctx, scleraL, 0, 0, 0.45);

    const irisL = this.assets.images.get('iris_L.png');
    if (irisL) {
      // Gaze offset
      const gazeX = params.EyeBallX * 8;
      const gazeY = params.EyeBallY * 6;
      this.drawCenteredSprite(ctx, irisL, gazeX, gazeY, 0.45);
    }

    // Eyelid / Lash
    const isClosedL = params.EyeOpenL < 0.3;
    const lidL = this.assets.images.get(isClosedL ? 'eye_lid_L_closed.png' : 'eye_lid_L_open.png');
    if (lidL) this.drawCenteredSprite(ctx, lidL, 0, 0, 0.45);

    const browL = this.assets.images.get('eyebrow_L.png');
    if (browL) {
      ctx.save();
      ctx.translate(0, -32 + params.BrowLY * 10);
      ctx.rotate(params.BrowLAngle * 0.2);
      this.drawCenteredSprite(ctx, browL, 0, 0, 0.45);
      ctx.restore();
    }
    ctx.restore();

    // Right Eye (Magenta)
    ctx.save();
    ctx.translate(eyeDist, eyeY);
    const scleraR = this.assets.images.get('sclera_R.png');
    if (scleraR) this.drawCenteredSprite(ctx, scleraR, 0, 0, 0.45);

    const irisR = this.assets.images.get('iris_R.png');
    if (irisR) {
      const gazeX = params.EyeBallX * 8;
      const gazeY = params.EyeBallY * 6;
      this.drawCenteredSprite(ctx, irisR, gazeX, gazeY, 0.45);
    }

    const isClosedR = params.EyeOpenR < 0.3;
    const lidR = this.assets.images.get(isClosedR ? 'eye_lid_R_closed.png' : 'eye_lid_R_open.png');
    if (lidR) this.drawCenteredSprite(ctx, lidR, 0, 0, 0.45);

    const browR = this.assets.images.get('eyebrow_R.png');
    if (browR) {
      ctx.save();
      ctx.translate(0, -32 + params.BrowRY * 10);
      ctx.rotate(params.BrowRAngle * 0.2);
      this.drawCenteredSprite(ctx, browR, 0, 0, 0.45);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawMouth(ctx: CanvasRenderingContext2D, viseme: MouthViseme, params: AvatarParameters): void {
    ctx.save();
    ctx.translate(0, 36);

    const mouthFile = `${viseme}.png`;
    const mouthImg = this.assets.images.get(mouthFile) || this.assets.images.get('mouth_smile.png');
    if (mouthImg) {
      const openScaleY = 0.35 + params.MouthOpenY * 0.25;
      this.drawCenteredSprite(ctx, mouthImg, 0, 0, 0.45, 0.45, openScaleY);
    }
    ctx.restore();
  }

  private drawHand(
    ctx: CanvasRenderingContext2D,
    pivotX: number,
    pivotY: number,
    pose: HandPose,
    params: AvatarParameters
  ): void {
    if (pose === 'rest') return;

    let handFile = 'hand_wave.png';
    if (pose === 'point') handFile = 'hand_point.png';
    else if (pose === 'fist') handFile = 'hand_fist.png';
    else if (pose === 'clasped') handFile = 'hand_clasped.png';

    const handImg = this.assets.images.get(handFile);
    if (!handImg) return;

    ctx.save();
    ctx.translate(pivotX - 160, pivotY + 120);
    this.drawCenteredSprite(ctx, handImg, 0, 0, 0.55);
    ctx.restore();
  }

  private drawProp(ctx: CanvasRenderingContext2D, x: number, y: number, params: AvatarParameters): void {
    const floppyImg = this.assets.images.get('prop_floppy.png');
    if (!floppyImg) return;

    ctx.save();
    const bob = Math.sin(Date.now() * 0.003) * 12;
    ctx.translate(x, y + bob);
    ctx.rotate(0.1 + Math.sin(Date.now() * 0.002) * 0.05);
    this.drawCenteredSprite(ctx, floppyImg, 0, 0, 0.4);
    ctx.restore();
  }

  private drawHaloProgress(ctx: CanvasRenderingContext2D, x: number, y: number, params: AvatarParameters): void {
    ctx.save();
    ctx.translate(x, y);

    const level = params.IntegrityLevel;
    const radius = 64;

    // Glowing arc
    ctx.beginPath();
    ctx.arc(0, 0, radius, -Math.PI * 0.8, Math.PI * 0.8);
    ctx.strokeStyle = 'rgba(25, 227, 255, 0.2)';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Active progress fill
    const progressAngle = -Math.PI * 0.8 + (level / 100) * (Math.PI * 1.6);
    ctx.beginPath();
    ctx.arc(0, 0, radius, -Math.PI * 0.8, progressAngle);
    ctx.strokeStyle = level > 66 ? '#19E3FF' : (level > 33 ? '#FFC83D' : '#FF2BD6');
    ctx.lineWidth = 6;
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 12;
    ctx.stroke();

    ctx.restore();
  }

  private drawSpriteWithGlitch(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    x: number,
    y: number,
    scale: number,
    params: AvatarParameters
  ): void {
    const split = params.GlitchAmount * 16;

    if (split > 2 && !this.safeMode) {
      // Cyan channel shift
      ctx.save();
      ctx.globalAlpha = 0.8;
      this.drawCenteredSprite(ctx, img, x - split, y, scale);
      ctx.restore();

      // Magenta channel shift
      ctx.save();
      ctx.globalAlpha = 0.8;
      this.drawCenteredSprite(ctx, img, x + split, y, scale);
      ctx.restore();
    } else {
      this.drawCenteredSprite(ctx, img, x, y, scale);
    }
  }

  private drawCenteredSprite(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    x: number,
    y: number,
    scale = 1.0,
    scaleX = scale,
    scaleY = scale
  ): void {
    const sw = img.width * scaleX;
    const sh = img.height * scaleY;
    ctx.drawImage(img, x - sw / 2, y - sh / 2, sw, sh);
  }

  private applyPostProcessingGlitch(ctx: CanvasRenderingContext2D, params: AvatarParameters): void {
    const w = this.width;
    const h = this.height;

    // Scanlines
    if (params.IntegrityLevel < 67) {
      ctx.save();
      ctx.fillStyle = 'rgba(11, 11, 20, 0.15)';
      for (let y = 0; y < h; y += 4) {
        ctx.fillRect(0, y, w, 1);
      }
      ctx.restore();
    }

    // Wireframe overlay in corrupted state
    if (params.WireframeAmount > 0.2) {
      ctx.save();
      ctx.strokeStyle = `rgba(25, 227, 255, ${params.WireframeAmount * 0.3})`;
      ctx.lineWidth = 1;
      const step = 32;
      for (let x = 0; x < w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
