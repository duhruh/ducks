import { Box, Button, Paper } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { useCallback, useEffect, useRef } from "react";
import type AudioService from "../services/AudioService";
import type { SpectrumData } from "../services/AudioService";
import type { AudioDevice } from "../types/models";

const DEFAULT_BINS = 128;

export interface SpectrumAnalyzerProps {
  audio: AudioService;
  isRunning: boolean;
  currentAudioDevice?: AudioDevice;
  debug?: boolean;
}

const SpectrumAnalyzer = ({
  audio,
  isRunning,
  debug = false,
}: SpectrumAnalyzerProps) => {
  const theme = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dataRef = useRef<number[]>(new Array(DEFAULT_BINS).fill(0));
  const rafRef = useRef<number | null>(null);

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 600;
    const height = canvas.clientHeight || 150;
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const bins = dataRef.current;
    const count = bins.length;
    if (count === 0) {
      return;
    }

    const gradient = ctx.createLinearGradient(0, height, 0, 0);
    gradient.addColorStop(0, alpha(theme.palette.primary.main, 0.12));
    gradient.addColorStop(1, alpha(theme.palette.primary.main, 0.85));

    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let i = 0; i < count; i++) {
      const value = Math.max(0, Math.min(1, bins[i] ?? 0));
      const x = count === 1 ? width : (i / (count - 1)) * width;
      const y = height - value * (height - 8);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const value = Math.max(0, Math.min(1, bins[i] ?? 0));
      const x = count === 1 ? width : (i / (count - 1)) * width;
      const y = height - value * (height - 8);
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = theme.palette.primary.dark;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Gentle decay between incoming gRPC spectrum frames
    for (let i = 0; i < count; i++) {
      dataRef.current[i] = Math.max(0, dataRef.current[i] * 0.92);
    }

    rafRef.current = window.requestAnimationFrame(drawFrame);
  }, [theme]);

  const startStream = useCallback(() => {
    audio.registerStreamCallbacks({
      onData: (payload: SpectrumData) => {
        if (payload?.data && payload.data.length > 0) {
          dataRef.current = payload.data.slice();
        }
      },
    });
    if (isRunning) {
      audio.SpectrumAnalyser();
    }
  }, [audio, isRunning]);

  const stopStream = useCallback(() => {
    audio.SpectrumAnalyserStop();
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

  return (
    <Box data-testid="spectrum" sx={{ width: "100%" }}>
      {debug && (
        <Box sx={{ display: "flex", gap: 1, mb: 1 }}>
          <Button size="small" onClick={stopStream}>
            Stop
          </Button>
          <Button size="small" onClick={startStream}>
            Start
          </Button>
        </Box>
      )}
      <Paper sx={{ height: "150px", width: "100%", overflow: "hidden" }}>
        <canvas
          ref={canvasRef}
          style={{ width: "100%", height: "100%", display: "block" }}
          aria-label="Audio spectrum analyzer"
        />
      </Paper>
    </Box>
  );
};

export default SpectrumAnalyzer;
