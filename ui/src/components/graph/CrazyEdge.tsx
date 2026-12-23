import { getSmoothStepPath, Position, type EdgeProps } from "@xyflow/react";
import { memo, useId, useState, type MouseEvent } from "react";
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
    sourcePosition = Position.Right,
    targetPosition = Position.Left,
    markerEnd,
    selected,
  }: EdgeProps<FlowGraphEdge>) => {
    const [hovered, setHovered] = useState(false);
    const uid = useId().replace(/:/g, "");
    const edgeId = `edge-${uid}`;
    const glowId = `glow-${uid}`;

    const isMidi = Boolean(data?.isMidi);
    const isRunning = Boolean(data?.isRunning);
    const accentColor = isMidi ? "#22c55e" : "#ffd43b";
    const highlightColor = isMidi ? "#4ade80" : "#ffea70";
    const cableBaseColor = hovered || selected ? "#3d69aa" : "#254a84";

    const [path] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius: 12,
    });

    const handleContextMenu = (e: MouseEvent<SVGElement>) => {
      e.preventDefault();
      data?.onRemoveLine?.(id);
    };

    return (
      <g
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{ cursor: "pointer" }}
      >
        <defs>
          <filter id={glowId} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Outer dark braided cable sheath */}
        <path
          d={path}
          fill="none"
          stroke={hovered || selected ? "rgba(255, 212, 59, 0.25)" : "#071122"}
          strokeWidth={hovered || selected ? 10 : 8}
          strokeLinecap="round"
          strokeLinejoin="round"
          onContextMenu={handleContextMenu}
        />

        {/* Primary interactive cable path */}
        <SmoothStepEdge
          sourceX={sourceX}
          sourceY={sourceY}
          targetX={targetX}
          targetY={targetY}
          sourcePosition={sourcePosition}
          targetPosition={targetPosition}
          markerEnd={markerEnd}
          borderRadius={12}
          testId={id}
          id={edgeId}
          onContextMenu={handleContextMenu}
          style={{
            stroke: cableBaseColor,
            strokeWidth: hovered || selected ? 5 : 4,
            cursor: "pointer",
            fill: "none",
            transition: "stroke 140ms ease, stroke-width 140ms ease",
          }}
        />

        {/* Braided texture inner highlight */}
        <path
          d={path}
          fill="none"
          stroke={isRunning || hovered || selected ? accentColor : "rgba(148, 163, 184, 0.35)"}
          strokeWidth={isRunning ? 2 : 1.5}
          strokeDasharray={isRunning ? "10 14" : "4 6"}
          strokeLinecap="round"
          pointerEvents="none"
          opacity={isRunning ? 0.85 : hovered || selected ? 0.75 : 0.45}
          style={
            isRunning
              ? {
                  animation: "ducksCableFlow 1.1s linear infinite",
                }
              : undefined
          }
        />

        {/* Invisible wide hit target for easy right-click disconnect */}
        <path
          d={path}
          fill="none"
          stroke="transparent"
          strokeWidth={18}
          onContextMenu={handleContextMenu}
        >
          <title>Right-click to disconnect</title>
        </path>

        {/* Travelling glowing signal pulse */}
        {(isRunning || hovered) && (
          <>
            <circle
              r={isRunning ? 4.5 : 3.5}
              fill={highlightColor}
              filter={`url(#${glowId})`}
              onContextMenu={handleContextMenu}
            >
              <animateMotion dur={isRunning ? "2.4s" : "3.8s"} repeatCount="indefinite">
                <mpath href={`#${edgeId}`} />
              </animateMotion>
            </circle>
            {isRunning && (
              <circle
                r={3.5}
                fill={accentColor}
                opacity={0.75}
                filter={`url(#${glowId})`}
                onContextMenu={handleContextMenu}
              >
                <animateMotion
                  dur="2.4s"
                  begin="-1.2s"
                  repeatCount="indefinite"
                >
                  <mpath href={`#${edgeId}`} />
                </animateMotion>
              </circle>
            )}
          </>
        )}
      </g>
    );
  }
);

CrazyEdge.displayName = "CrazyEdge";

export default CrazyEdge;
