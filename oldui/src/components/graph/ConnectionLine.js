import { useTheme } from "@emotion/react";
import React, { memo } from "react";

export default memo(
  ({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    connectionLineType,
    connectionLineStyle,
  }) => {
    const theme = useTheme();
    return (
      <g>
        <path
          fill="none"
          stroke={theme.palette.grey[700]}
          strokeWidth="5px"
          d={`M${sourceX},${sourceY} C ${sourceX} ${targetY} ${sourceX} ${targetY} ${targetX},${targetY}`}
        />
        <circle
          cx={targetX}
          cy={targetY}
          fill="#fff"
          r={3}
          stroke={theme.palette.grey[700]}
          strokeWidth="5px"
        />
      </g>
    );
  }
);
