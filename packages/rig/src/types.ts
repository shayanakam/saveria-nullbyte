import type { AvatarParameters, EmotionType, HandPose, MouthViseme } from '../../shared/src/types.ts';

export interface RigLayerDef {
  id: string;
  file: string;
  zOrder: number;
  parent: 'root' | 'head' | 'eye_L' | 'eye_R' | 'arm_L' | 'arm_R';
  offset: [number, number];
  pivot?: [number, number];
  scale?: [number, number];
}

export interface SpringPhysicsDef {
  stiffness: number;
  damping: number;
  mass: number;
}

export interface SaveriaRigConfig {
  name: string;
  version: string;
  track: string;
  canvas: { width: number; height: number; targetFps: number };
  layers: RigLayerDef[];
  swapSets: Record<string, string[]>;
  parameters: Record<string, { min: number; default: number; max: number }>;
  physics: Record<string, SpringPhysicsDef>;
}

export interface PerformanceDirectorState {
  params: AvatarParameters;
  activeEmotion: EmotionType;
  emotionIntensity: number;
  activeGesture: HandPose;
  gestureProgress: number; // 0 to 1
  activeMouth: MouthViseme;
  isListening: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
  lastBlinkTime: number;
  ahogeRotation: number;
}
