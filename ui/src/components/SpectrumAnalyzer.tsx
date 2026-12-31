import GraphicEqRoundedIcon from "@mui/icons-material/GraphicEqRounded";
import { Box, Button, Chip, MenuItem, Select, Typography } from "@mui/material";
import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ReactReduxContext } from "react-redux";
import { sampleDemoSpectrum } from "../data/demoData";
import type AudioService from "../services/AudioService";
import type { SpectrumData } from "../services/AudioService";
import type { RootState } from "../store/types";
import { DECK_COLORS } from "../theme";
import type { AudioDevice } from "../types/models";

const NUM_BANDS = 32;
const NUM_SEGMENTS = 28;
const REFLECTION_SEGMENTS = 3;
const PEAK_HOLD_SECONDS = 0.36;
const PEAK_GRAVITY_PER_SEC = 1.8;
const LIVE_FRAME_TIMEOUT_MS = 300;
const ATTACK_TIME_CONSTANT_SEC = 0.018;
const RELEASE_TIME_CONSTANT_SEC = 0.14;
const UNLIT_COLOR = "rgba(255, 255, 255, 0.055)";

export const SPECTRUM_MIN_DB = -72;

// Frequency tick positions along the 32 log-spaced columns (63 Hz .. 18 kHz)
const FREQ_LABELS: { band: number; label: string }[] = [
  { band: 0, label: "63" },
  { band: 4, label: "125" },
  { band: 8, label: "250" },
  { band: 12, label: "500" },
  { band: 15, label: "1k" },
  { band: 19, label: "2k" },
  { band: 23, label: "4k" },
  { band: 27, label: "8k" },
  { band: 31, label: "18k" },
];

function getSegmentColor(segIndex: number, total: number): string {
  const ratio = (segIndex + 1) / total;
  if (ratio <= 0.5) return DECK_COLORS.ledGreen;
  if (ratio <= 0.65) return DECK_COLORS.ledLime;
  if (ratio <= 0.78) return DECK_COLORS.yellow;
  if (ratio <= 0.9) return DECK_COLORS.ledOrange;
  return DECK_COLORS.ledRed;
}

function getSegmentGlow(segIndex: number, total: number): string {
  const ratio = (segIndex + 1) / total;
  if (ratio <= 0.5) return "rgba(0, 230, 57, 0.28)";
  if (ratio <= 0.65) return "rgba(163, 230, 53, 0.28)";
  if (ratio <= 0.78) return "rgba(255, 212, 59, 0.36)";
  if (ratio <= 0.9) return "rgba(255, 123, 0, 0.42)";
  return "rgba(255, 23, 68, 0.52)";
}

/**
 * Maps a linear FFT magnitude array (e.g. 1024 bins spanning 0..Nyquist from gRPC)
 * into 32 logarithmic buckets spanning ~63 Hz to 18 kHz.
 */
export function resampleToLogBands(raw: number[], targetCount: number, sampleRate: number): number[] {
  const result = new Array<number>(targetCount).fill(0);
  const len = raw.length;
  if (len <= 1 || targetCount <= 0 || sampleRate <= 0) {
    return result;
  }

  const minFreq = 63;
  const nyquist = sampleRate / 2;
  const maxFreq = Math.min(18000, nyquist);
  const logMin = Math.log10(minFreq);
  const logMax = Math.log10(maxFreq);

  for (let i = 0; i < targetCount; i++) {
    const f0 = Math.pow(10, logMin + (logMax - logMin) * (i / targetCount));
    const f1 = Math.pow(10, logMin + (logMax - logMin) * ((i + 1) / targetCount));
    const exactB0 = (f0 / nyquist) * len;
    const exactB1 = (f1 / nyquist) * len;
    const b0 = Math.max(1, Math.min(len - 1, Math.floor(exactB0)));
    const b1 = Math.max(b0, Math.min(len - 1, Math.floor(exactB1)));

    if (b1 <= b0) {
      // Narrow low-frequency band: linearly interpolate adjacent bins to avoid flat duplicates
      const exactMid = Math.max(1, Math.min(len - 1, (exactB0 + exactB1) * 0.5));
      const lo = Math.floor(exactMid);
      const hi = Math.min(len - 1, lo + 1);
      const frac = exactMid - lo;
      const vLo = Math.max(0, raw[lo] ?? 0);
      const vHi = Math.max(0, raw[hi] ?? 0);
      result[i] = Math.max(0, Math.min(1, vLo + (vHi - vLo) * frac));
      continue;
    }

    let peak = 0;
    let sum = 0;
    let count = 0;
    for (let b = b0; b <= b1; b++) {
      const v = Math.max(0, raw[b] ?? 0);
      if (v > peak) peak = v;
      sum += v;
      count++;
    }
    const avg = count > 0 ? sum / count : 0;
    // Blend peak and average so transients pop without losing musical body
    result[i] = Math.max(0, Math.min(1, peak * 0.65 + avg * 0.35));
  }

  return result;
}

export function levelToDbString(level: number): string {
  if (level <= 0.004) return "-inf dB";
  const clamped = Math.max(0, Math.min(1, level));
  const db = SPECTRUM_MIN_DB * (1 - clamped);
  return `${db >= -0.05 ? "0.0" : db.toFixed(1)} dB`;
}

export interface SpectrumTapOption {
  value: string;
  label: string;
}

export interface SpectrumAnalyzerProps {
  audio: AudioService;
  isRunning: boolean;
  isDemo?: boolean;
  developerMode?: boolean;
  currentAudioDevice?: AudioDevice;
  debug?: boolean;
  tapOptions?: SpectrumTapOption[];
  tapSource?: string;
  onTapSourceChange?: (sourceId: string) => void;
}

const SpectrumAnalyzer = ({
  audio,
  isRunning,
  isDemo = false,
  developerMode,
  currentAudioDevice,
  debug = false,
  tapOptions,
  tapSource = "",
  onTapSourceChange,
}: SpectrumAnalyzerProps) => {
  const reduxContext = useContext(ReactReduxContext);
  const storeDeveloperMode = useSyncExternalStore(
    useCallback(
      (onStoreChange) =>
        reduxContext?.store ? reduxContext.store.subscribe(onStoreChange) : () => {},
      [reduxContext]
    ),
    () =>
      Boolean(
        (reduxContext?.store?.getState() as RootState | undefined)?.settings?.ducks
          ?.developerMode
      ),
    () => false
  );
  const isDeveloperMode = developerMode ?? storeDeveloperMode;

  const [demoSignalOn, setDemoSignalOn] = useState<boolean>(isDemo);
  const [peakDbText, setPeakDbText] = useState<string>("-inf dB");

  useEffect(() => {
    setDemoSignalOn(isDemo);
  }, [isDemo]);

  useEffect(() => {
    if (!isDeveloperMode && !isDemo) {
      setDemoSignalOn(false);
    }
  }, [isDeveloperMode, isDemo]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bandsRef = useRef<number[]>(new Array(NUM_BANDS).fill(0));
  const targetRef = useRef<number[]>(new Array(NUM_BANDS).fill(0));
  const peakRef = useRef<number[]>(new Array(NUM_BANDS).fill(0));
  const peakHoldRef = useRef<number[]>(new Array(NUM_BANDS).fill(0));
  const peakVelRef = useRef<number[]>(new Array(NUM_BANDS).fill(0));
  const lastDbUpdateRef = useRef<number>(0);
  const lastLiveFrameMsRef = useRef<number>(0);
  const lastRafMsRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const hasLiveFrameRef = useRef<boolean>(false);

  const sampleRate = currentAudioDevice?.sampleRate || 48000;
  const sampleRateRef = useRef<number>(sampleRate);
  sampleRateRef.current = sampleRate;
  const shouldAnimateDemo = isDeveloperMode ? demoSignalOn : isDemo;

  const shouldAnimateDemoRef = useRef(shouldAnimateDemo);
  shouldAnimateDemoRef.current = shouldAnimateDemo;
  const isRunningRef = useRef(isRunning);
  isRunningRef.current = isRunning;

  const drawFrame = useCallback((nowMs: number) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 720;
    const height = canvas.clientHeight || 176;
    const targetW = Math.floor(width * dpr);
    const targetH = Math.floor(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const dt =
      lastRafMsRef.current > 0
        ? Math.min(0.05, Math.max(0.001, (nowMs - lastRafMsRef.current) / 1000))
        : 1 / 60;
    lastRafMsRef.current = nowMs;

    // Update target levels from demo generator when demo mode/toggle is active
    const useDemo = shouldAnimateDemoRef.current;
    if (useDemo) {
      const sample = sampleDemoSpectrum(nowMs * 0.001, NUM_BANDS);
      for (let i = 0; i < NUM_BANDS; i++) {
        targetRef.current[i] = sample[i];
      }
    } else if (
      !isRunningRef.current ||
      !hasLiveFrameRef.current ||
      nowMs - lastLiveFrameMsRef.current > LIVE_FRAME_TIMEOUT_MS
    ) {
      for (let i = 0; i < NUM_BANDS; i++) {
        targetRef.current[i] = 0;
      }
    }

    // Frame-rate-independent smooth ballistics & peak-hold physics
    const alphaUp = 1 - Math.exp(-dt / ATTACK_TIME_CONSTANT_SEC);
    const alphaDown = 1 - Math.exp(-dt / RELEASE_TIME_CONSTANT_SEC);
    let frameMax = 0;
    for (let i = 0; i < NUM_BANDS; i++) {
      const cur = bandsRef.current[i];
      const tgt = targetRef.current[i];
      const alpha = tgt > cur ? alphaUp : alphaDown;
      const next = cur + (tgt - cur) * alpha;
      bandsRef.current[i] = next < 0.002 ? 0 : next;
      if (bandsRef.current[i] > frameMax) {
        frameMax = bandsRef.current[i];
      }

      if (bandsRef.current[i] >= peakRef.current[i]) {
        peakRef.current[i] = bandsRef.current[i];
        peakHoldRef.current[i] = PEAK_HOLD_SECONDS;
        peakVelRef.current[i] = 0;
      } else if (peakHoldRef.current[i] > 0) {
        peakHoldRef.current[i] = Math.max(0, peakHoldRef.current[i] - dt);
      } else {
        peakVelRef.current[i] += PEAK_GRAVITY_PER_SEC * dt;
        peakRef.current[i] = Math.max(
          bandsRef.current[i],
          peakRef.current[i] - peakVelRef.current[i] * dt
        );
      }
    }

    // Throttled dB readout update (~8 fps)
    if (nowMs - lastDbUpdateRef.current > 120) {
      lastDbUpdateRef.current = nowMs;
      setPeakDbText(levelToDbString(frameMax));
    }

    // Paint OLED background
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = DECK_COLORS.oled;
    ctx.fillRect(0, 0, width, height);

    const padX = 12;
    const padTop = 8;
    const labelAreaH = 20;
    const reflectionGap = 3;
    const colGap = Math.max(3, Math.floor((width - padX * 2) * 0.007));
    const segGap = 1.5;

    const totalBarWidth = width - padX * 2 - colGap * (NUM_BANDS - 1);
    const colWidth = Math.max(4, totalBarWidth / NUM_BANDS);

    const usableHeight = height - padTop - labelAreaH - reflectionGap;
    const totalRows = NUM_SEGMENTS + REFLECTION_SEGMENTS;
    const segHeight = Math.max(
      2,
      (usableHeight - segGap * (totalRows - 1)) / totalRows
    );
    const baselineY = padTop + NUM_SEGMENTS * (segHeight + segGap);

    // Subtle horizontal top separator hairline inside OLED viewport
    ctx.fillStyle = "rgba(148, 163, 184, 0.08)";
    ctx.fillRect(padX, padTop - 4, width - padX * 2, 1);

    for (let col = 0; col < NUM_BANDS; col++) {
      const x = padX + col * (colWidth + colGap);
      const level = bandsRef.current[col];
      const litCount = Math.round(level * NUM_SEGMENTS);
      const peakVal = peakRef.current[col];
      const peakSeg = peakVal > 0.02 ? Math.min(NUM_SEGMENTS - 1, Math.round(peakVal * (NUM_SEGMENTS - 1))) : -1;

      // Draw all discrete LED segments bottom-to-top
      for (let seg = 0; seg < NUM_SEGMENTS; seg++) {
        const y = baselineY - (seg + 1) * segHeight - seg * segGap;
        const isLit = seg < litCount;
        const isPeak = seg === peakSeg && peakVal > 0.02;

        if (isLit || isPeak) {
          const color = getSegmentColor(seg, NUM_SEGMENTS);
          ctx.fillStyle = color;
          if (seg >= Math.floor(NUM_SEGMENTS * 0.65) || isPeak) {
            ctx.shadowColor = getSegmentGlow(seg, NUM_SEGMENTS);
            ctx.shadowBlur = isPeak ? 8 : 5;
          } else {
            ctx.shadowBlur = 0;
          }
          ctx.fillRect(x, y, colWidth, segHeight);
          ctx.shadowBlur = 0;
        } else {
          ctx.fillStyle = UNLIT_COLOR;
          ctx.fillRect(x, y, colWidth, segHeight);
        }
      }

      // Draw 3-segment faded mirror reflection underneath baseline
      const reflectionAlphas = [0.24, 0.12, 0.05];
      for (let r = 0; r < REFLECTION_SEGMENTS; r++) {
        const y = baselineY + reflectionGap + r * (segHeight + segGap);
        if (r < litCount) {
          ctx.globalAlpha = reflectionAlphas[r] ?? 0.05;
          ctx.fillStyle = getSegmentColor(Math.min(r, NUM_SEGMENTS - 1), NUM_SEGMENTS);
          ctx.fillRect(x, y, colWidth, segHeight);
          ctx.globalAlpha = 1;
        }
      }
    }

    // Draw crisp bottom frequency labels
    ctx.font = '600 10px "JetBrains Mono", "Cascadia Code", Consolas, monospace';
    ctx.fillStyle = "rgba(226, 232, 240, 0.78)";
    ctx.textBaseline = "bottom";
    for (const tick of FREQ_LABELS) {
      const x = padX + tick.band * (colWidth + colGap) + colWidth / 2;
      if (tick.band === 0) {
        ctx.textAlign = "left";
        ctx.fillText(tick.label, padX, height - 4);
      } else if (tick.band === NUM_BANDS - 1) {
        ctx.textAlign = "right";
        ctx.fillText(tick.label, width - padX, height - 4);
      } else {
        ctx.textAlign = "center";
        ctx.fillText(tick.label, x, height - 4);
      }
    }

    rafRef.current = window.requestAnimationFrame(drawFrame);
  }, []);

  const startStream = useCallback(() => {
    audio.registerStreamCallbacks({
      onData: (payload: SpectrumData) => {
        if (payload?.data && payload.data.length > 0) {
          hasLiveFrameRef.current = true;
          lastLiveFrameMsRef.current = performance.now();
          const mapped = resampleToLogBands(payload.data, NUM_BANDS, sampleRateRef.current);
          for (let i = 0; i < NUM_BANDS; i++) {
            targetRef.current[i] = mapped[i];
          }
        }
      },
    });
    if (isRunning) {
      audio.SpectrumAnalyser(tapSource ? { sourceId: tapSource } : {});
    }
  }, [audio, isRunning, tapSource]);

  const stopStream = useCallback(() => {
    audio.SpectrumAnalyserStop();
    hasLiveFrameRef.current = false;
    lastLiveFrameMsRef.current = 0;
  }, [audio]);

  useEffect(() => {
    startStream();
    rafRef.current = window.requestAnimationFrame(drawFrame);

    return () => {
      stopStream();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [startStream, stopStream, drawFrame]);

  const badgeMode =
    isRunning && !shouldAnimateDemo ? "LIVE" : shouldAnimateDemo ? "DEMO" : "IDLE";
  const badgeColor =
    badgeMode === "LIVE"
      ? DECK_COLORS.ledGreen
      : badgeMode === "DEMO"
      ? DECK_COLORS.yellow
      : "#64748b";

  return (
    <Box data-testid="spectrum" sx={{ width: "100%" }}>
      {debug && (
        <Box sx={{ display: "flex", gap: 1, mb: 1 }}>
          <Button size="small" variant="outlined" onClick={stopStream}>
            Stop
          </Button>
          <Button size="small" variant="outlined" onClick={startStream}>
            Start
          </Button>
        </Box>
      )}
      <Box
        sx={{
          backgroundColor: DECK_COLORS.shell,
          border: "1px solid rgba(148, 163, 184, 0.16)",
          borderRadius: "14px",
          overflow: "hidden",
          boxShadow: "0 10px 28px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255,255,255,0.03)",
        }}
      >
        <Box
          sx={{
            height: "34px",
            px: 2,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "1px solid rgba(148, 163, 184, 0.1)",
            background:
              "linear-gradient(180deg, rgba(24, 35, 58, 0.65) 0%, rgba(12, 19, 34, 0.9) 100%)",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            <Box
              sx={{
                width: "7px",
                height: "7px",
                borderRadius: "50%",
                backgroundColor: badgeColor,
                boxShadow:
                  badgeMode === "IDLE" ? "none" : `0 0 8px ${badgeColor}`,
              }}
            />
            <Typography
              className="font-mono"
              sx={{
                fontSize: "0.7rem",
                fontWeight: 700,
                letterSpacing: "0.12em",
                color: "#cbd5e1",
              }}
            >
              SPECTRUM ANALYZER
            </Typography>
            <Chip
              size="small"
              label={badgeMode}
              sx={{
                height: "20px",
                fontSize: "0.62rem",
                fontWeight: 800,
                letterSpacing: "0.08em",
                color: badgeColor,
                backgroundColor:
                  badgeMode === "LIVE"
                    ? "rgba(0, 230, 57, 0.12)"
                    : badgeMode === "DEMO"
                    ? "rgba(255, 212, 59, 0.12)"
                    : "rgba(100, 116, 139, 0.14)",
                border: `1px solid ${badgeColor}44`,
              }}
            />
          </Box>

          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            {tapOptions && tapOptions.length > 0 && onTapSourceChange && (
              <Select
                size="small"
                value={
                  tapOptions.some((o) => o.value === tapSource) ? tapSource : ""
                }
                onChange={(e) => onTapSourceChange(String(e.target.value))}
                data-testid="spectrum-tap-select"
                displayEmpty
                inputProps={{ "aria-label": "Spectrum Tap Source" }}
                sx={{
                  height: "24px",
                  minWidth: 160,
                  maxWidth: 230,
                  bgcolor: "rgba(5, 8, 13, 0.8)",
                  color: "#e2e8f0",
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  borderRadius: "6px",
                  "& .MuiSelect-select": {
                    py: 0.25,
                    pl: 1,
                    pr: "26px !important",
                  },
                  "& .MuiOutlinedInput-notchedOutline": {
                    borderColor: "rgba(147, 197, 253, 0.24)",
                  },
                  "&:hover .MuiOutlinedInput-notchedOutline": {
                    borderColor: "#60a5fa",
                  },
                  "& .MuiSvgIcon-root": {
                    color: "#94a3b8",
                    fontSize: 16,
                  },
                }}
              >
                {tapOptions.map((opt) => (
                  <MenuItem
                    key={opt.value || "__auto__"}
                    value={opt.value}
                    sx={{ fontSize: "0.75rem" }}
                  >
                    {opt.label}
                  </MenuItem>
                ))}
              </Select>
            )}
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.75,
                px: 1,
                py: 0.25,
                borderRadius: "6px",
                backgroundColor: "rgba(5, 8, 13, 0.75)",
                border: "1px solid rgba(148, 163, 184, 0.14)",
              }}
            >
              <Typography
                className="font-mono"
                sx={{ fontSize: "0.62rem", color: "#64748b", fontWeight: 600 }}
              >
                PEAK
              </Typography>
              <Typography
                className="font-mono"
                sx={{
                  fontSize: "0.68rem",
                  color: badgeMode === "IDLE" ? "#94a3b8" : DECK_COLORS.yellowLight,
                  fontWeight: 700,
                  minWidth: "52px",
                  textAlign: "right",
                }}
              >
                {peakDbText}
              </Typography>
            </Box>

            <Chip
              size="small"
              label={`${(sampleRate / 1000).toFixed(1)} kHz`}
              variant="outlined"
              sx={{
                height: "22px",
                fontSize: "0.65rem",
                fontFamily: '"JetBrains Mono", Consolas, monospace',
                color: "#94a3b8",
                borderColor: "rgba(148, 163, 184, 0.2)",
              }}
            />

            {isDeveloperMode && (
              <Chip
                size="small"
                clickable
                data-testid="spectrum-demo-signal-toggle"
                icon={
                  <GraphicEqRoundedIcon
                    sx={{
                      fontSize: "14px !important",
                      color: `${
                        shouldAnimateDemo ? DECK_COLORS.shell : "#94a3b8"
                      } !important`,
                    }}
                  />
                }
                label="Demo Signal"
                onClick={() => setDemoSignalOn((prev) => !prev)}
                sx={{
                  height: "22px",
                  fontSize: "0.66rem",
                  fontWeight: 700,
                  backgroundColor: shouldAnimateDemo
                    ? DECK_COLORS.yellow
                    : "rgba(148, 163, 184, 0.12)",
                  color: shouldAnimateDemo ? DECK_COLORS.shell : "#cbd5e1",
                  border: shouldAnimateDemo
                    ? `1px solid ${DECK_COLORS.yellowLight}`
                    : "1px solid rgba(148, 163, 184, 0.22)",
                  "&:hover": {
                    backgroundColor: shouldAnimateDemo
                      ? DECK_COLORS.yellowLight
                      : "rgba(148, 163, 184, 0.2)",
                  },
                }}
              />
            )}
          </Box>
        </Box>

        <Box sx={{ height: "176px", width: "100%", backgroundColor: DECK_COLORS.oled }}>
          <canvas
            ref={canvasRef}
            style={{ width: "100%", height: "100%", display: "block" }}
            aria-label="Audio spectrum analyzer"
          />
        </Box>
      </Box>
    </Box>
  );
};

export default SpectrumAnalyzer;
