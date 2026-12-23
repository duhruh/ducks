import { useTheme } from "@mui/material/styles";
import type { ConnectionLineComponentProps } from "@xyflow/react";
import { memo } from "react";

const ConnectionLine = memo(
  ({ fromX, fromY, toX, toY }: ConnectionLineComponentProps) => {
    const theme = useTheme();
    return (
      <g>
        <path
          fill="none"
          stroke={theme.palette.grey[700]}
          strokeWidth="5px"
          d={`M${fromX},${fromY} C ${fromX} ${toY} ${fromX} ${toY} ${toX},${toY}`}
        />
        <circle
          cx={toX}
          cy={toY}
          fill="#fff"
          r={3}
          stroke={theme.palette.grey[700]}
          strokeWidth="5px"
        />
      </g>
    );
  }
);

ConnectionLine.displayName = "ConnectionLine";

export default ConnectionLine;
