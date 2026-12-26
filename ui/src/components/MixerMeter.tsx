import { Box } from "@mui/material";

export interface MixerMeterProps {
  leftDb: number;
  rightDb: number;
  height?: number;
}

function dbToPercent(db: number): number {
  if (!Number.isFinite(db) || db <= -60) return 0;
  if (db >= 0) return 100;
  return ((db + 60) / 60) * 100;
}

const MixerMeter = ({ leftDb, rightDb, height = 160 }: MixerMeterProps) => {
  const leftPct = dbToPercent(leftDb);
  const rightPct = dbToPercent(rightDb);

  const barStyle = (pct: number) => ({
    position: "relative" as const,
    width: "8px",
    height: `${height}px`,
    borderRadius: "4px",
    bgcolor: "#071122",
    border: "1px solid rgba(147, 197, 253, 0.16)",
    overflow: "hidden",
    "&::after": {
      content: '""',
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      height: `${pct}%`,
      background:
        "linear-gradient(0deg, #22c55e 0%, #4ade80 62%, #ffd43b 82%, #f43f5e 100%)",
      transition: "height 65ms linear",
    },
  });

  return (
    <Box
      aria-label="Stereo level meter"
      sx={{
        display: "flex",
        alignItems: "flex-end",
        gap: "4px",
        px: 0.25,
        flexShrink: 0,
      }}
    >
      <Box sx={barStyle(leftPct)} />
      <Box sx={barStyle(rightPct)} />
    </Box>
  );
};

export default MixerMeter;
