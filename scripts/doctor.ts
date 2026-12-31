/**
 * Saveria Nullbyte - System Hardware, Runtime & Environment Doctor
 *
 * Checks:
 * - Operating System & Platform
 * - GPU presence (NVIDIA CUDA / DirectX / Vulkan)
 * - Node.js version (>= 20 required, 24 recommended)
 * - Git repository initialization
 * - Python environment and image tooling (Pillow, NumPy)
 * - Environment files (.env vs .env.example)
 * - Raw asset ingestion directory
 */

import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

interface DiagnosticResult {
  category: string;
  item: string;
  status: 'OK' | 'WARN' | 'MISSING';
  details: string;
  fixGuide?: string;
}

const results: DiagnosticResult[] = [];

console.log('\n=============================================================');
console.log('       SAVERIA NULLBYTE — SYSTEM HEALTH DOCTOR');
console.log('=============================================================\n');

// 1. OS & Platform Check
const platform = os.platform();
const release = os.release();
const arch = os.arch();
const cpus = os.cpus();
const totalRamGb = (os.totalmem() / (1024 ** 3)).toFixed(1);

results.push({
  category: 'OS & CPU',
  item: 'Operating System',
  status: 'OK',
  details: `${platform} (${release}) [${arch}], CPU: ${cpus[0]?.model || 'Unknown'} (${cpus.length} cores), RAM: ${totalRamGb} GB`
});

// 2. GPU Detection
let gpuDetected = false;
let gpuName = 'None detected';
let gpuDetails = '';

if (platform === 'win32') {
  try {
    const wmiOutput = execSync('powershell.exe -NoProfile -Command "Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name"', {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'ignore']
    }).trim();
    if (wmiOutput) {
      gpuDetected = true;
      gpuName = wmiOutput.replace(/\r?\n/g, ', ');
    }
  } catch {
    // Fallback if WMI fails
  }

  try {
    const nvidiaSmi = execSync('nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader', {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'ignore']
    }).trim();
    if (nvidiaSmi) {
      gpuDetails = `NVIDIA Details: ${nvidiaSmi}`;
    }
  } catch {
    // nvidia-smi not available or no nvidia card
  }
} else if (platform === 'darwin') {
  try {
    const macGpu = execSync('system_profiler SPDisplaysDataType', { encoding: 'utf-8' });
    gpuDetected = true;
    gpuName = macGpu.split('\n')[2]?.trim() || 'Apple Silicon / Integrated';
  } catch {
    gpuName = 'macOS GPU probe unavailable';
  }
} else {
  // Linux
  try {
    const lspci = execSync('lspci | grep -i vga', { encoding: 'utf-8' }).trim();
    gpuDetected = true;
    gpuName = lspci;
  } catch {
    // fallback
  }
}

results.push({
  category: 'Hardware',
  item: 'GPU Accelerator',
  status: gpuDetected ? 'OK' : 'WARN',
  details: `${gpuName}${gpuDetails ? ` | ${gpuDetails}` : ''}`,
  fixGuide: gpuDetected ? undefined : 'No discrete GPU detected. WebGL avatar will use software / integrated rendering.'
});

// 3. Node.js Runtime Check
const nodeVersion = process.version;
const majorNode = parseInt(nodeVersion.slice(1).split('.')[0] || '0', 10);
results.push({
  category: 'Runtimes',
  item: 'Node.js',
  status: majorNode >= 20 ? 'OK' : 'MISSING',
  details: `${nodeVersion} (Required: >= 20.0.0, Native SQLite & Type-Stripping enabled)`,
  fixGuide: majorNode < 20 ? 'Install Node.js 20 or Node.js 24 from https://nodejs.org/' : undefined
});

// 4. Git Repository Check
const hasGitDir = fs.existsSync(path.resolve('.git'));
results.push({
  category: 'Version Control',
  item: 'Git Repository',
  status: hasGitDir ? 'OK' : 'MISSING',
  details: hasGitDir ? 'Initialized (.git active)' : 'Repository not initialized',
  fixGuide: hasGitDir ? undefined : 'Run `git init` in the project root'
});

// 5. Python Environment & Image Processing
let pythonFound = false;
let pythonVersion = '';
let pythonPillow = false;
let pythonNumpy = false;

try {
  pythonVersion = execSync('python --version', { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'ignore'] }).trim();
  pythonFound = true;
  try {
    execSync('python -c "import PIL, numpy; print(PIL.__version__, numpy.__version__)"', {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'ignore']
    });
    pythonPillow = true;
    pythonNumpy = true;
  } catch {
    // Pillow or numpy missing
  }
} catch {
  // python not in PATH
}

results.push({
  category: 'Tooling',
  item: 'Python & Slicing Suite',
  status: pythonFound && pythonPillow ? 'OK' : (pythonFound ? 'WARN' : 'MISSING'),
  details: pythonFound
    ? `${pythonVersion} (Pillow: ${pythonPillow ? 'Installed' : 'Missing'}, NumPy: ${pythonNumpy ? 'Installed' : 'Missing'})`
    : 'Python not found in system PATH',
  fixGuide: !pythonPillow
    ? 'Run `python -m pip install pillow numpy` for layer slicing scripts'
    : undefined
});

// 6. Environment Files & Secrets Safety
const envExampleExists = fs.existsSync(path.resolve('.env.example'));
const envExists = fs.existsSync(path.resolve('.env'));
let apiKeyConfigured = false;

if (envExists) {
  try {
    const envContent = fs.readFileSync(path.resolve('.env'), 'utf-8');
    apiKeyConfigured = /GEMINI_API_KEY=\S+/.test(envContent) && !envContent.includes('your_gemini_api_key_here');
  } catch {
    // unreadable in sandbox (expected per R1)
  }
}

results.push({
  category: 'Configuration',
  item: '.env.example template',
  status: envExampleExists ? 'OK' : 'MISSING',
  details: envExampleExists ? 'Found and configured' : 'Missing .env.example'
});

results.push({
  category: 'Configuration',
  item: '.env and GEMINI_API_KEY',
  status: apiKeyConfigured ? 'OK' : (envExists ? 'WARN' : 'WARN'),
  details: envExists
    ? (apiKeyConfigured ? 'Key configured' : 'Present (place your key into GEMINI_API_KEY for live mode; MOCK MODE available offline)')
    : 'Not yet created (.env.example is provided; mock mode runs without keys)',
  fixGuide: !envExists ? 'Copy .env.example to .env and add your GEMINI_API_KEY when running real Gemini Live tests' : undefined
});

// 7. Assets Ingestion Check
const rawAssetsDir = fs.existsSync(path.resolve('assets/001_Raw'))
  ? path.resolve('assets/001_Raw')
  : (fs.existsSync(path.resolve('assets/flow_raw')) ? path.resolve('assets/flow_raw') : null);

let rawCount = 0;
if (rawAssetsDir) {
  rawCount = fs.readdirSync(rawAssetsDir).filter(f => /\.(png|jpg|jpeg|mp4)$/i.test(f)).length;
}

results.push({
  category: 'Assets',
  item: 'Flow Raw Generation Sheets',
  status: rawCount > 0 ? 'OK' : 'WARN',
  details: rawCount > 0 ? `Found ${rawCount} raw character generation assets in ${rawAssetsDir}` : 'No raw assets found in assets/001_Raw',
  fixGuide: rawCount === 0 ? 'Place character sheets into assets/001_Raw' : undefined
});

// Print Results Table
console.log(
  'CATEGORY'.padEnd(18) +
  'ITEM'.padEnd(26) +
  'STATUS'.padEnd(10) +
  'DETAILS'
);
console.log('-'.repeat(85));

for (const r of results) {
  const statusColor = r.status === 'OK' ? '[OK]  ' : r.status === 'WARN' ? '[WARN]' : '[MISS]';
  console.log(
    r.category.padEnd(18) +
    r.item.padEnd(26) +
    statusColor.padEnd(10) +
    r.details
  );
  if (r.fixGuide) {
    console.log(`  -> FIX: ${r.fixGuide}`);
  }
}

console.log('\n=============================================================');
const okCount = results.filter(r => r.status === 'OK').length;
const warnCount = results.filter(r => r.status === 'WARN').length;
const missCount = results.filter(r => r.status === 'MISSING').length;
console.log(`Summary: ${okCount} OK, ${warnCount} Warnings, ${missCount} Missing.`);

if (missCount === 0) {
  console.log('STATUS: System is ready for Saveria Nullbyte deployment!');
} else {
  console.log('STATUS: System requires prerequisite resolution above.');
}
console.log('=============================================================\n');
