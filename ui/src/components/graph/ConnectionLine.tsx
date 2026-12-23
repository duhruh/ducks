import { getSmoothStepPath, Position, type ConnectionLineComponentProps } from "@xyflow/react";
import { memo } from "react";

const ConnectionLine = memo(
  ({ fromX, fromY, toX, toY, fromPosition = Position.Right, toPosition = Position.Left }: ConnectionLineComponentProps) => {
    const [path] = getSmoothStepPath({
      sourceX: fromX,
      sourceY: fromY,
      sourcePosition: fromPosition,
      targetX: toX,
      targetY: toY,
      targetPosition: toPosition,
      borderRadius: 12,
    });

    return (
      <g>
        <path
          fill="none"
          stroke="#070b12"
          strokeWidth={8}
          strokeLinecap="round"
          d={path}
        />
        <path
          fill="none"
          stroke="#ffd43b"
          strokeWidth={3}
          strokeDasharray="7 6"
          strokeLinecap="round"
          d={path}
          style={{ animation: "ducksCableFlow 0.8s linear infinite" }}
        />
        <circle
          cx={toX}
          cy={toY}
          fill="#ffd43b"
          r={5}
          stroke="#070b12"
          strokeWidth={2}
        />
      </g>
    );
  }
);

ConnectionLine.displayName = "ConnectionLine";

export default ConnectionLine;
