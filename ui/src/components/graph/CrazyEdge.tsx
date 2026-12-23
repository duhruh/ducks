import { useTheme } from "@mui/material/styles";
import type { EdgeProps } from "@xyflow/react";
import { memo, useId } from "react";
import type { FlowGraphEdge } from "../../types/models";
import SmoothStepEdge from "./SmoothStepEdge";

const CrazyEdge = memo(
  ({
    id,
    data,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    markerEnd,
  }: EdgeProps<FlowGraphEdge>) => {
    const theme = useTheme();
    const uid = useId().replace(/:/g, "");
    const edgeId = `edge-${uid}`;
    const glowId = `glow-${uid}`;

    return (
      <>
        <defs>
          <filter id={glowId}>
            <feGaussianBlur in="SourceGraphic" stdDeviation="2" />
            <feColorMatrix
              type="matrix"
              values="1 0 0 0 0
                      0 1 0 0 0
                      0 0 1 0 0
                      0 0 0 1.5 0"
            />
          </filter>
        </defs>
        <SmoothStepEdge
          sourceX={sourceX}
          sourceY={sourceY}
          targetX={targetX}
          targetY={targetY}
          sourcePosition={sourcePosition}
          targetPosition={targetPosition}
          markerEnd={markerEnd}
          borderRadius={10}
          testId={id}
          id={edgeId}
          onContextMenu={(e) => {
            e.preventDefault();
            data?.onRemoveLine?.(id);
          }}
          style={{
            stroke: theme.palette.grey[700],
            strokeWidth: "5px",
            cursor: "pointer",
            fill: "none",
          }}
        />
        <circle
          r="8"
          fill={theme.palette.warning.light}
          style={{ cursor: "pointer" }}
          onContextMenu={(e) => {
            e.preventDefault();
            data?.onRemoveLine?.(id);
          }}
          filter={`url(#${glowId})`}
        >
          <animateMotion dur="5s" repeatCount="indefinite">
            <mpath href={`#${edgeId}`} />
          </animateMotion>
        </circle>
      </>
    );
  }
);

CrazyEdge.displayName = "CrazyEdge";

export default CrazyEdge;
