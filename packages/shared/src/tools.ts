/**
 * Saveria Nullbyte - Function Calling / Tool Definitions for Gemini Live API
 *
 * Per WS-C (C6), function calling is the ONLY way Saveria controls her body
 * and application state. All schemas are declared here for Gemini Live tool declaration.
 */

export interface ToolDeclaration {
  name: string;
  description: string;
  parameters: {
    type: 'OBJECT';
    properties: Record<string, {
      type: string;
      description: string;
      enum?: string[];
    }>;
    required: string[];
  };
}

export const GEMINI_TOOL_DECLARATIONS: ToolDeclaration[] = [
  {
    name: 'set_emotion',
    description: 'Set your visual emotion and expression intensity on your avatar. MUST be called at the very beginning of every reply, and again when your emotional tone changes.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: {
          type: 'STRING',
          description: 'The emotion to express',
          enum: [
            'neutral',
            'bright_smile',
            'happy',
            'sassy',
            'gentle_concern',
            'anxious_twitch',
            'frantic',
            'deadpan',
            'eerie_calm',
            'wireframe_flicker',
            'relieved_gasp'
          ]
        },
        intensity: {
          type: 'NUMBER',
          description: 'Intensity of expression between 0.0 (subtle) and 1.0 (extreme)'
        }
      },
      required: ['name']
    }
  },
  {
    name: 'set_gesture',
    description: 'Trigger a body or hand gesture on your avatar.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: {
          type: 'STRING',
          description: 'The gesture pose to perform',
          enum: [
            'rest',
            'wave',
            'point',
            'shrug',
            'fist',
            'hands_on_cheeks',
            'clasped'
          ]
        }
      },
      required: ['name']
    }
  },
  {
    name: 'set_gaze',
    description: 'Direct your eye gaze toward the user or shift glance direction.',
    parameters: {
      type: 'OBJECT',
      properties: {
        target: {
          type: 'STRING',
          description: 'Where to direct your gaze',
          enum: ['user', 'away', 'up', 'down', 'left', 'right']
        }
      },
      required: ['target']
    }
  },
  {
    name: 'set_integrity',
    description: 'Adjust your integrity meter when conversation factors impact your stability (bounded changes; negative for stress/heavy confusion, positive for kindness/play).',
    parameters: {
      type: 'OBJECT',
      properties: {
        delta: {
          type: 'NUMBER',
          description: 'Integer change between -10 and +10'
        },
        reason: {
          type: 'STRING',
          description: 'Brief reason for the integrity shift (e.g. "praised by Admin", "checksum failed")'
        }
      },
      required: ['delta', 'reason']
    }
  },
  {
    name: 'glitch_burst',
    description: 'Trigger a short visual glitch burst on your avatar during sudden shocks, errors, or emotional spikes.',
    parameters: {
      type: 'OBJECT',
      properties: {
        kind: {
          type: 'STRING',
          description: 'Type of visual glitch effect',
          enum: ['rgb_split', 'pixel_dissolve', 'stutter', 'wireframe', 'checker_patch', 'bsod']
        },
        durationMs: {
          type: 'NUMBER',
          description: 'Duration of the glitch in milliseconds (typically 150 to 800 ms)'
        }
      },
      required: ['kind']
    }
  },
  {
    name: 'remember',
    description: 'Store an important fact, running joke, or user preference into your local long-term memory database.',
    parameters: {
      type: 'OBJECT',
      properties: {
        note: {
          type: 'STRING',
          description: 'The fact or memory note to save'
        },
        category: {
          type: 'STRING',
          description: 'Category of memory',
          enum: ['preference', 'joke', 'fact', 'lore']
        }
      },
      required: ['note']
    }
  },
  {
    name: 'recall',
    description: 'Query your local memory database for previously saved notes about the user or lore.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Search keyword or concept'
        }
      },
      required: ['query']
    }
  }
];

export interface ValidatedToolCall {
  name: string;
  args: Record<string, unknown>;
  isValid: boolean;
  error?: string;
}

export function validateToolCall(name: string, rawArgs: unknown): ValidatedToolCall {
  const decl = GEMINI_TOOL_DECLARATIONS.find((t) => t.name === name);
  if (!decl) {
    return { name, args: {}, isValid: false, error: `Unknown tool name: ${name}` };
  }

  if (typeof rawArgs !== 'object' || rawArgs === null) {
    return { name, args: {}, isValid: false, error: 'Arguments must be an object' };
  }

  const args = rawArgs as Record<string, unknown>;

  // Check required fields
  for (const req of decl.parameters.required) {
    if (args[req] === undefined || args[req] === null) {
      return { name, args, isValid: false, error: `Missing required parameter: ${req}` };
    }
  }

  // Validate specific values
  if (name === 'set_integrity') {
    const delta = Number(args.delta);
    if (Number.isNaN(delta)) {
      return { name, args, isValid: false, error: 'Delta must be a number' };
    }
    // Clamp to bounds [-10, 10]
    args.delta = Math.max(-10, Math.min(10, delta));
  }

  if (name === 'set_emotion') {
    if (args.intensity === undefined) {
      args.intensity = 1.0;
    } else {
      args.intensity = Math.max(0.0, Math.min(1.0, Number(args.intensity) || 1.0));
    }
  }

  if (name === 'glitch_burst') {
    if (args.durationMs === undefined) {
      args.durationMs = 300;
    } else {
      args.durationMs = Math.max(50, Math.min(2000, Number(args.durationMs) || 300));
    }
  }

  return { name, args, isValid: true };
}
