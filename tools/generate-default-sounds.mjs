#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const outDir = path.join(repoRoot, "ui", "public", "sounds");

const SAMPLE_RATE = 48000;
const SOFT_CLIP_CEILING = 0.92;

function expRamp(start, end, t, duration) {
  if (t <= 0) return start;
  if (t >= duration) return end;
  return start * Math.pow(end / start, t / duration);
}

function linearAttack(t, attackSec) {
  if (attackSec <= 0 || t >= attackSec) return 1;
  return Math.max(0, t / attackSec);
}

function softClamp(sample) {
  if (sample > SOFT_CLIP_CEILING) return SOFT_CLIP_CEILING;
  if (sample < -SOFT_CLIP_CEILING) return -SOFT_CLIP_CEILING;
  return sample;
}

function createBandpassFilter() {
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (x, fc, q) => {
    const clampedFc = Math.max(20, Math.min(SAMPLE_RATE * 0.48, fc));
    const w0 = (2 * Math.PI * clampedFc) / SAMPLE_RATE;
    const alpha = Math.sin(w0) / (2 * q);
    const invA0 = 1 / (1 + alpha);
    const b0 = alpha * invA0;
    const b1 = 0;
    const b2 = -alpha * invA0;
    const a1 = -2 * Math.cos(w0) * invA0;
    const a2 = (1 - alpha) * invA0;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

function bandLimitedSaw(phase, freq) {
  const maxHarmonic = Math.max(1, Math.floor((SAMPLE_RATE * 0.48) / Math.max(20, freq)));
  let sum = 0;
  for (let k = 1; k <= maxHarmonic; k++) {
    sum += (k % 2 === 1 ? 1 : -1) * (Math.sin(k * phase) / k);
  }
  return (2 / Math.PI) * sum;
}

function triangle(phase) {
  return (2 / Math.PI) * Math.asin(Math.sin(phase));
}

function xorshift32(seed = 0x51a7b3d9) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 0x100000000) * 2 - 1;
  };
}

function renderBuffer(durationSec, fn, targetPeak) {
  const count = Math.round(durationSec * SAMPLE_RATE);
  const samples = new Float32Array(count);
  let peak = 0;
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    const val = fn(t, i);
    samples[i] = val;
    const abs = Math.abs(val);
    if (abs > peak) peak = abs;
  }
  const scale = peak > 1e-6 ? targetPeak / peak : 1;
  for (let i = 0; i < count; i++) {
    samples[i] = softClamp(samples[i] * scale);
  }
  return samples;
}

function writeWav16Mono(filePath, samples) {
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);

  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    sumSq += s * s;
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
    const int16 = Math.round(s < 0 ? s * 32768 : s * 32767);
    buf.writeInt16LE(int16, 44 + i * 2);
  }

  fs.writeFileSync(filePath, buf);
  const rms = Math.sqrt(sumSq / samples.length);
  return { bytes: buf.length, samples: samples.length, rms, peak };
}

function generateSubDrop(targetPeak) {
  let phase = 0;
  return renderBuffer(
    0.54,
    (t) => {
      if (t >= 0.52) return 0;
      const freq = expRamp(140, 38, t, 0.45);
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      const env = linearAttack(t, 0.0015) * expRamp(0.28, 0.001, t, 0.5);
      const fadeOut = t > 0.5 ? Math.max(0, 1 - (t - 0.5) / 0.02) : 1;
      return Math.sin(phase) * env * fadeOut;
    },
    targetPeak
  );
}

function generateQuackAlert(targetPeak) {
  let phase = 0;
  const bp = createBandpassFilter();
  return renderBuffer(
    0.2,
    (t) => {
      if (t >= 0.18) return 0;
      const freq = expRamp(520, 280, t, 0.14);
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      const raw = bandLimitedSaw(phase, freq);
      const fc = expRamp(1100, 540, t, 0.14);
      const filtered = bp(raw, fc, 5);
      const env = linearAttack(t, 0.001) * expRamp(0.2, 0.001, t, 0.16);
      const fadeOut = t > 0.16 ? Math.max(0, 1 - (t - 0.16) / 0.02) : 1;
      return filtered * env * fadeOut;
    },
    targetPeak
  );
}

function generateRimshot(targetPeak) {
  let phase = 0;
  return renderBuffer(
    0.1,
    (t) => {
      if (t >= 0.08) return 0;
      const freq = expRamp(920, 240, t, 0.06);
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      const env = linearAttack(t, 0.0005) * expRamp(0.24, 0.001, t, 0.075);
      const fadeOut = t > 0.072 ? Math.max(0, 1 - (t - 0.072) / 0.008) : 1;
      return triangle(phase) * env * fadeOut;
    },
    targetPeak
  );
}

function generateStabHit(targetPeak) {
  const freqs = [261.6, 329.6, 392.0, 493.9];
  const phases = new Float64Array(freqs.length);
  return renderBuffer(
    0.4,
    (t) => {
      if (t >= 0.38) return 0;
      const env = linearAttack(t, 0.0015) * expRamp(0.07, 0.001, t, 0.36);
      const fadeOut = t > 0.36 ? Math.max(0, 1 - (t - 0.36) / 0.02) : 1;
      let sum = 0;
      for (let i = 0; i < freqs.length; i++) {
        phases[i] += (2 * Math.PI * freqs[i]) / SAMPLE_RATE;
        sum += triangle(phases[i]);
      }
      return sum * env * fadeOut;
    },
    targetPeak
  );
}

function generateSwoosh(targetPeak) {
  const rand = xorshift32(0x1f2e3d4c);
  const bp = createBandpassFilter();
  return renderBuffer(
    0.36,
    (t) => {
      if (t >= 0.35) return 0;
      const noise = rand();
      const fc = expRamp(300, 3200, t, 0.28);
      const filtered = bp(noise, fc, 3);
      const env = linearAttack(t, 0.002) * expRamp(0.16, 0.001, t, 0.34);
      const fadeOut = t > 0.335 ? Math.max(0, 1 - (t - 0.335) / 0.015) : 1;
      return filtered * env * fadeOut;
    },
    targetPeak
  );
}

function generatePing(targetPeak) {
  let phase = 0;
  return renderBuffer(
    0.36,
    (t) => {
      if (t >= 0.34) return 0;
      phase += (2 * Math.PI * 1046.5) / SAMPLE_RATE;
      const env = linearAttack(t, 0.001) * expRamp(0.16, 0.001, t, 0.32);
      const fadeOut = t > 0.32 ? Math.max(0, 1 - (t - 0.32) / 0.02) : 1;
      return Math.sin(phase) * env * fadeOut;
    },
    targetPeak
  );
}

const CUES = [
  ["sub-drop.wav", generateSubDrop, 0.68],
  ["quack-alert.wav", generateQuackAlert, 0.56],
  ["rimshot.wav", generateRimshot, 0.56],
  ["stab-hit.wav", generateStabHit, 0.52],
  ["swoosh.wav", generateSwoosh, 0.5],
  ["ping.wav", generatePing, 0.46],
];

fs.mkdirSync(outDir, { recursive: true });

for (const [filename, generator, targetPeak] of CUES) {
  const samples = generator(targetPeak);
  const target = path.join(outDir, filename);
  const stats = writeWav16Mono(target, samples);
  console.log(
    `${filename}: ${stats.bytes} bytes (${(stats.samples / SAMPLE_RATE).toFixed(2)}s), rms=${stats.rms.toFixed(4)}, peak=${stats.peak.toFixed(4)}`
  );
}
