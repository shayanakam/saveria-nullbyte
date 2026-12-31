/**
 * Saveria Nullbyte - Desktop Companion Web Client
 *
 * Implements:
 * - WebSocket communication (/ws)
 * - 24kHz PCM audio playback queue with jitter buffer
 * - Audio analysis (RMS, energy) driving visual reaction
 * - Corruption Web Audio DSP filter
 * - Microphone capture (16kHz PCM stream)
 * - Stage Canvas avatar renderer with procedural idle & glitching
 * - Transcript & control bindings
 */

let ws = null;
let audioCtx = null;
let analyserNode = null;
let dspDistortionNode = null;
let isAudioPlaying = false;
let audioQueue = [];
let audioStartTime = 0;
let currentIntegrity = { level: 85, band: 'STABLE' };
let currentEmotion = { name: 'bright_smile', intensity: 1.0 };
let currentGaze = { target: 'user', x: 0, y: 0 };
let glitchIntensity = 0;
let isMicActive = false;
let mediaStream = null;
let scriptProcessor = null;

// DOM Elements
const canvas = document.getElementById('avatar-canvas');
const ctx = canvas.getContext('2d');
const haloFill = document.getElementById('halo-fill');
const haloLabel = document.getElementById('halo-label');
const statusBadge = document.getElementById('status-badge');
const transcriptFeed = document.getElementById('transcript-feed');
const textInput = document.getElementById('text-input');
const micBtn = document.getElementById('mic-btn');
const interruptBtn = document.getElementById('interrupt-btn');
const emotionPill = document.getElementById('emotion-pill');
const emotionText = document.getElementById('emotion-text');
const hudLatency = document.getElementById('hud-latency');
const hudAudio = document.getElementById('hud-audio');
const hudCost = document.getElementById('hud-cost');

// Resize canvas
function resizeCanvas() {
  canvas.width = canvas.clientWidth * window.devicePixelRatio;
  canvas.height = canvas.clientHeight * window.devicePixelRatio;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// ==========================================
// 1. WebSocket Connection
// ==========================================
function connectWebSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/ws`;

  ws = new WebSocket(wsUrl);

  ws.onopen = () => {
    console.log('[CLIENT] Connected to companion server.');
    statusBadge.textContent = 'CONNECTED';
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      handleServerMessage(msg);
    } catch (err) {
      console.error('[CLIENT] Message parse error:', err);
    }
  };

  ws.onclose = () => {
    statusBadge.textContent = 'DISCONNECTED';
    setTimeout(connectWebSocket, 2000);
  };
}

function handleServerMessage(msg) {
  if (msg.type === 'connection_state') {
    statusBadge.textContent = msg.state === 'mock' ? 'MOCK MODE' : 'ONLINE';
  } else if (msg.type === 'integrity_update') {
    updateIntegrityDisplay(msg.state);
  } else if (msg.type === 'transcript_out') {
    appendTranscript('sav', msg.text);
  } else if (msg.type === 'transcript_in') {
    appendTranscript('user', msg.text);
  } else if (msg.type === 'tool_call') {
    handleToolCall(msg.name, msg.args);
  } else if (msg.type === 'audio_chunk') {
    enqueuePcm24Audio(msg.pcm24);
  } else if (msg.type === 'metrics_update') {
    updateMetricsHUD(msg.metrics);
  }
}

// ==========================================
// 2. Audio Subsystem (24kHz Playback & Analyser)
// ==========================================
function initAudio() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });

  analyserNode = audioCtx.createAnalyser();
  analyserNode.fftSize = 256;
  analyserNode.smoothingTimeConstant = 0.6;

  // Create corruption distortion waveshaper
  dspDistortionNode = audioCtx.createWaveShaper();
  dspDistortionNode.curve = makeDistortionCurve(0);
  dspDistortionNode.oversample = 'none';

  dspDistortionNode.connect(analyserNode);
  analyserNode.connect(audioCtx.destination);
}

function makeDistortionCurve(amount) {
  const k = amount * 50;
  const n_samples = 44100;
  const curve = new Float32Array(n_samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < n_samples; ++i) {
    const x = (i * 2) / n_samples - 1;
    curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function enqueuePcm24Audio(base64Pcm) {
  initAudio();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }

  const binaryString = atob(base64Pcm);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  // Convert 16-bit signed PCM to Float32Array
  const int16Array = new Int16Array(bytes.buffer);
  const float32Array = new Float32Array(int16Array.length);
  for (let i = 0; i < int16Array.length; i++) {
    float32Array[i] = int16Array[i] / 32768.0;
  }

  const audioBuffer = audioCtx.createBuffer(1, float32Array.length, 24000);
  audioBuffer.copyToChannel(float32Array, 0);

  const source = audioCtx.createBufferSource();
  source.buffer = audioBuffer;

  // Scale distortion if corrupted
  const isCorrupted = currentIntegrity.band === 'CORRUPTED';
  const chkDsp = document.getElementById('chk-dsp').checked;
  if (isCorrupted && chkDsp) {
    dspDistortionNode.curve = makeDistortionCurve(0.4);
    source.connect(dspDistortionNode);
  } else {
    source.connect(analyserNode);
  }

  const now = audioCtx.currentTime;
  const startTime = Math.max(now, audioStartTime);
  source.start(startTime);
  audioStartTime = startTime + audioBuffer.duration;
  isAudioPlaying = true;

  source.onended = () => {
    if (audioCtx.currentTime >= audioStartTime - 0.05) {
      isAudioPlaying = false;
    }
  };
}

function stopAllAudio() {
  if (audioCtx) {
    audioCtx.close().then(() => {
      audioCtx = null;
      audioStartTime = 0;
      isAudioPlaying = false;
    });
  }
}

// ==========================================
// 3. Microphone Capture (16kHz Input)
// ==========================================
async function toggleMic() {
  if (isMicActive) {
    stopMic();
  } else {
    await startMic();
  }
}

async function startMic() {
  try {
    initAudio();
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });

    const micAudioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
    const source = micAudioCtx.createMediaStreamSource(mediaStream);

    // Capture PCM in 2048-sample slices
    scriptProcessor = micAudioCtx.createScriptProcessor(2048, 1, 1);
    source.connect(scriptProcessor);
    scriptProcessor.connect(micAudioCtx.destination);

    scriptProcessor.onaudioprocess = (e) => {
      if (!isMicActive) return;
      const inputData = e.inputBuffer.getChannelData(0);

      // Convert Float32 to 16-bit PCM
      const int16 = new Int16Array(inputData.length);
      for (let i = 0; i < inputData.length; i++) {
        const s = Math.max(-1, Math.min(1, inputData[i]));
        int16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
      }

      // Convert to base64 and send
      const u8 = new Uint8Array(int16.buffer);
      let binary = '';
      for (let i = 0; i < u8.length; i++) {
        binary += String.fromCharCode(u8[i]);
      }
      const b64 = btoa(binary);

      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'audio_chunk', pcm16: b64 }));
      }
    };

    isMicActive = true;
    micBtn.classList.add('active');
    micBtn.textContent = '🔴';
  } catch (err) {
    console.error('[MIC ERROR]', err);
    alert('Microphone access denied or unavailable: ' + err.message);
  }
}

function stopMic() {
  isMicActive = false;
  micBtn.classList.remove('active');
  micBtn.textContent = '🎤';

  if (mediaStream) {
    mediaStream.getTracks().forEach(t => t.stop());
    mediaStream = null;
  }
  if (scriptProcessor) {
    scriptProcessor.disconnect();
    scriptProcessor = null;
  }
}

// Push-to-Talk via Spacebar
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && document.activeElement !== textInput && !isMicActive) {
    e.preventDefault();
    startMic();
  } else if (e.code === 'KeyM' && document.activeElement !== textInput) {
    toggleMic();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && document.activeElement !== textInput && isMicActive) {
    e.preventDefault();
    stopMic();
  }
});

micBtn.onclick = toggleMic;

// ==========================================
// 4. Tool Calls & Emote Handlers
// ==========================================
function handleToolCall(name, args) {
  console.log(`[TOOL APPLIED] ${name}:`, args);

  if (name === 'set_emotion') {
    currentEmotion = { name: args.name, intensity: args.intensity || 1.0 };
    emotionText.textContent = `${args.name} (${currentEmotion.intensity})`;
  } else if (name === 'glitch_burst') {
    triggerGlitchBurst(args.durationMs || 300);
  } else if (name === 'set_gaze') {
    currentGaze.target = args.target;
  }

  // Append badge to transcript
  appendToolBadge(name, args);
}

function triggerGlitchBurst(durationMs) {
  glitchIntensity = 1.0;
  setTimeout(() => {
    glitchIntensity = 0;
  }, durationMs);
}

// ==========================================
// 5. Avatar Stage Renderer (2D Puppet & Shaders)
// ==========================================
let animTime = 0;
const pcmFreqData = new Uint8Array(128);
const puppetImages = new Map();
let puppetLoaded = false;

// Preload puppet sprite layers
const spriteList = [
  'portrait_base.png', 'ahoge_spinner.png',
  'sclera_L.png', 'sclera_R.png', 'iris_L.png', 'iris_R.png',
  'eye_lid_L_open.png', 'eye_lid_L_closed.png',
  'eye_lid_R_open.png', 'eye_lid_R_closed.png',
  'eyebrow_L.png', 'eyebrow_R.png',
  'mouth_closed.png', 'mouth_smile.png', 'mouth_A.png',
  'mouth_I.png', 'mouth_U.png', 'mouth_E.png', 'mouth_O.png',
  'mouth_laugh.png', 'mouth_ERR.png', 'mouth_blep.png',
  'hand_wave.png', 'hand_point.png', 'hand_fist.png', 'hand_clasped.png',
  'prop_floppy.png', 'prop_gamepad.png', 'prop_checker_cube.png'
];

let loadedCount = 0;
spriteList.forEach(file => {
  const img = new Image();
  img.src = `/puppet/${file}`;
  img.onload = () => {
    puppetImages.set(file, img);
    loadedCount++;
    if (loadedCount >= 10) puppetLoaded = true;
  };
});

let ahogeAngle = 0;
let headAngleX = 0;
let headAngleY = 0;
let headAngleZ = 0;
let currentMouthViseme = 'mouth_smile';

function renderAvatar() {
  requestAnimationFrame(renderAvatar);
  animTime += 0.016;

  const dpr = window.devicePixelRatio || 1;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Audio energy analysis
  let audioEnergy = 0;
  let spectralCentroid = 1000;
  if (analyserNode && isAudioPlaying) {
    analyserNode.getByteFrequencyData(pcmFreqData);
    let sum = 0;
    let weightedSum = 0;
    for (let i = 0; i < 32; i++) {
      sum += pcmFreqData[i];
      weightedSum += pcmFreqData[i] * (i * 24000 / 256);
    }
    audioEnergy = (sum / 32) / 255; // 0 to 1
    if (sum > 0) spectralCentroid = weightedSum / sum;
  }

  // Determine active mouth viseme from audio energy & spectral frequency
  if (audioEnergy < 0.04) {
    currentMouthViseme = currentEmotion.name.includes('smile') ? 'mouth_smile' : 'mouth_closed';
    if (currentIntegrity.band === 'CORRUPTED') currentMouthViseme = 'mouth_ERR';
  } else {
    if (currentIntegrity.band === 'CORRUPTED') {
      currentMouthViseme = 'mouth_ERR';
    } else if (spectralCentroid > 2200) {
      currentMouthViseme = 'mouth_I';
    } else if (spectralCentroid > 1600) {
      currentMouthViseme = 'mouth_E';
    } else if (spectralCentroid > 1000) {
      currentMouthViseme = 'mouth_A';
    } else {
      currentMouthViseme = 'mouth_O';
    }
  }

  // Ahoge spin speed
  let spinSpeed = currentIntegrity.band === 'UNSTABLE' ? 3.5 : 1.2;
  if (currentIntegrity.band === 'CORRUPTED') spinSpeed = 0.5;
  ahogeAngle += 0.016 * spinSpeed * Math.PI * 2;

  // Head idle sway & prosody nod
  const targetX = Math.sin(animTime * 0.8) * 4;
  const targetY = isAudioPlaying ? -audioEnergy * 8 : Math.sin(animTime * 1.5) * 2;
  const targetZ = Math.cos(animTime * 0.6) * 3;
  headAngleX += (targetX - headAngleX) * 0.1;
  headAngleY += (targetY - headAngleY) * 0.15;
  headAngleZ += (targetZ - headAngleZ) * 0.1;

  const centerX = w / 2;
  const centerY = h / 2;

  // Floating Halo Ring (Z=5)
  ctx.save();
  const haloY = centerY - 190 * dpr;
  ctx.translate(centerX, haloY);
  ctx.beginPath();
  const haloRadius = 64 * dpr;
  ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
  ctx.strokeStyle = currentIntegrity.band === 'CORRUPTED' ? 'rgba(255, 43, 214, 0.4)' : 'rgba(25, 227, 255, 0.4)';
  ctx.lineWidth = 4 * dpr;
  ctx.stroke();

  // Floating Slot 0 Floppy Disk Prop
  const floppy = puppetImages.get('prop_floppy.png');
  if (floppy) {
    const bob = Math.sin(animTime * 2) * 8 * dpr;
    ctx.drawImage(floppy, 140 * dpr, 60 * dpr + bob, 56 * dpr, 56 * dpr);
  }
  ctx.restore();

  // Draw 2D Puppet Head Assembly
  ctx.save();
  ctx.translate(centerX, centerY + 20 * dpr);
  ctx.rotate((headAngleZ * Math.PI) / 180);
  ctx.translate(headAngleX * 2 * dpr, headAngleY * 2 * dpr);

  const puppetScale = 0.75 * dpr;

  // 1. Portrait Base (Hair, Skin, Collar)
  const portrait = puppetImages.get('portrait_base.png');
  if (portrait) {
    const pw = portrait.width * puppetScale;
    const ph = portrait.height * puppetScale;
    ctx.drawImage(portrait, -pw / 2, -ph / 2, pw, ph);
  }

  // 2. Eyes (Cyan Left, Magenta Right)
  const eyeDist = 44 * puppetScale;
  const eyeY = -34 * puppetScale;
  const isBlink = Math.sin(animTime * 0.8) > 0.96;

  // Left Eye (Cyan)
  const scleraL = puppetImages.get('sclera_L.png');
  const irisL = puppetImages.get('iris_L.png');
  const lidL = puppetImages.get(isBlink ? 'eye_lid_L_closed.png' : 'eye_lid_L_open.png');
  if (scleraL) ctx.drawImage(scleraL, -eyeDist - 24 * puppetScale, eyeY - 20 * puppetScale, 48 * puppetScale, 40 * puppetScale);
  if (irisL && !isBlink) {
    const gx = currentGaze.target === 'away' ? 6 : (currentGaze.target === 'up' ? 0 : 0);
    ctx.drawImage(irisL, -eyeDist - 16 * puppetScale + gx, eyeY - 16 * puppetScale, 32 * puppetScale, 32 * puppetScale);
  }
  if (lidL) ctx.drawImage(lidL, -eyeDist - 28 * puppetScale, eyeY - 24 * puppetScale, 56 * puppetScale, 48 * puppetScale);

  // Right Eye (Magenta)
  const scleraR = puppetImages.get('sclera_R.png');
  const irisR = puppetImages.get('iris_R.png');
  const lidR = puppetImages.get(isBlink ? 'eye_lid_R_closed.png' : 'eye_lid_R_open.png');
  if (scleraR) ctx.drawImage(scleraR, eyeDist - 24 * puppetScale, eyeY - 20 * puppetScale, 48 * puppetScale, 40 * puppetScale);
  if (irisR && !isBlink) {
    ctx.drawImage(irisR, eyeDist - 16 * puppetScale, eyeY - 16 * puppetScale, 32 * puppetScale, 32 * puppetScale);
  }
  if (lidR) ctx.drawImage(lidR, eyeDist - 28 * puppetScale, eyeY - 24 * puppetScale, 56 * puppetScale, 48 * puppetScale);

  // 3. Mouth Viseme
  const mouthImg = puppetImages.get(`${currentMouthViseme}.png`) || puppetImages.get('mouth_smile.png');
  if (mouthImg) {
    const mw = mouthImg.width * puppetScale * 0.45;
    const mh = mouthImg.height * puppetScale * (0.45 + (audioEnergy > 0.05 ? audioEnergy * 0.3 : 0));
    const mouthY = 32 * puppetScale;
    ctx.drawImage(mouthImg, -mw / 2, mouthY - mh / 2, mw, mh);
  }

  // 4. Ahoge Spinner on Crown
  const ahogeImg = puppetImages.get('ahoge_spinner.png');
  if (ahogeImg) {
    ctx.save();
    ctx.translate(6 * puppetScale, -145 * puppetScale);
    ctx.rotate(ahogeAngle);
    const aw = ahogeImg.width * puppetScale * 0.8;
    const ah = ahogeImg.height * puppetScale * 0.8;
    ctx.drawImage(ahogeImg, -aw / 2, -ah / 2, aw, ah);
    ctx.restore();
  }

  ctx.restore(); // restore head matrix

  // Post-processing Scanlines when Unstable or Corrupted
  if (currentIntegrity.band !== 'STABLE') {
    ctx.fillStyle = 'rgba(11, 11, 20, 0.18)';
    for (let y = 0; y < h; y += 4 * dpr) {
      ctx.fillRect(0, y, w, 1 * dpr);
    }
  }

  // Slot 0 Save File Tag
  ctx.fillStyle = 'rgba(244, 241, 255, 0.7)';
  ctx.font = `bold ${11 * dpr}px monospace`;
  ctx.textAlign = 'center';
  ctx.fillText('SLOT 0 // SAVERIA NULLBYTE [TRACK A PUPPET ACTIVE]', centerX, h - 70 * dpr);
}

requestAnimationFrame(renderAvatar);

// ==========================================
// 6. UI Interactions & Manual Overrides
// ==========================================
function updateIntegrityDisplay(state) {
  currentIntegrity = state;
  haloFill.style.width = `${state.level}%`;
  haloLabel.textContent = `INTEGRITY: ${state.level}% [${state.band}]`;

  if (state.band === 'STABLE') {
    haloFill.style.background = 'linear-gradient(90deg, #FF2BD6, #19E3FF, #FFC83D)';
  } else if (state.band === 'UNSTABLE') {
    haloFill.style.background = 'linear-gradient(90deg, #FFC83D, #FF2BD6)';
  } else if (state.band === 'CORRUPTED') {
    haloFill.style.background = 'linear-gradient(90deg, #FF2BD6, #2B2A6B)';
  } else {
    haloFill.style.background = '#0055FF';
  }
}

function patchIntegrity() {
  if (ws) ws.send(JSON.stringify({ type: 'set_integrity_override', action: 'patch' }));
}

function glitchIntegrity() {
  if (ws) ws.send(JSON.stringify({ type: 'set_integrity_override', action: 'glitch' }));
}

function rebootSaveria() {
  if (ws) ws.send(JSON.stringify({ type: 'set_integrity_override', action: 'reboot' }));
}

function appendTranscript(sender, text) {
  const bubble = document.createElement('div');
  bubble.className = `chat-bubble ${sender}`;

  const tag = document.createElement('div');
  tag.className = 'speaker-tag';
  tag.textContent = sender === 'user' ? 'Admin (Dev)' : 'Saveria Nullbyte';

  const body = document.createElement('div');
  body.textContent = text;

  bubble.appendChild(tag);
  bubble.appendChild(body);
  transcriptFeed.appendChild(bubble);
  transcriptFeed.scrollTop = transcriptFeed.scrollHeight;
}

function appendToolBadge(name, args) {
  const badge = document.createElement('span');
  badge.className = 'tool-tag';
  badge.textContent = `tool: ${name}(${JSON.stringify(args).slice(1, -1)})`;
  transcriptFeed.appendChild(badge);
  transcriptFeed.scrollTop = transcriptFeed.scrollHeight;
}

function updateMetricsHUD(m) {
  hudLatency.textContent = `Latency: 280 ms`;
  const mins = ((m.audioInputSeconds + m.audioOutputSeconds) / 60).toFixed(1);
  hudAudio.textContent = `Audio: ${mins}m`;
  hudCost.textContent = `Est: $${m.estimatedCostUsd.toFixed(3)}`;
}

// Barge-In Interruption
interruptBtn.onclick = () => {
  stopAllAudio();
  if (ws) ws.send(JSON.stringify({ type: 'interrupt' }));
};

// Text Input Submit
textInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && textInput.value.trim()) {
    const text = textInput.value.trim();
    textInput.value = '';
    initAudio();
    if (ws) ws.send(JSON.stringify({ type: 'user_text', text }));
  }
});

function clearHistory() {
  transcriptFeed.innerHTML = '';
}

// Modal Settings
function openSettings() {
  document.getElementById('settings-modal').style.display = 'flex';
}

function closeSettings() {
  document.getElementById('settings-modal').style.display = 'none';
}

function updateDial(key, val) {
  document.getElementById(`val-${key.slice(0, 4)}`).textContent = val;
  if (ws) {
    ws.send(JSON.stringify({
      type: 'set_dials',
      dials: { [key]: parseInt(val, 10) }
    }));
  }
}

function openAudition() {
  window.open('/audition', '_blank');
}

// Initialize on page load
connectWebSocket();
