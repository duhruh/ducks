import { EdgeText, getSmoothStepPath, Position } from "@xyflow/react";
import { memo, type CSSProperties, type MouseEventHandler } from "react";

export interface SmoothStepEdgeProps {
  id: string;
  testId?: string;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition?: Position;
  targetPosition?: Position;
  borderRadius?: number;
  style?: CSSProperties;
  className?: string;
  markerEnd?: string;
  label?: string;
  onContextMenu?: MouseEventHandler<SVGPathElement>;
  onMouseEnter?: MouseEventHandler<SVGPathElement>;
  onMouseLeave?: MouseEventHandler<SVGPathElement>;
}

const SmoothStepEdge = memo(
  ({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition = Position.Right,
    targetPosition = Position.Left,
    borderRadius = 12,
    style,
    className,
    markerEnd,
    label,
    id,
    onContextMenu,
    onMouseEnter,
    onMouseLeave,
    testId,
  }: SmoothStepEdgeProps) => {
    const [path, labelX, labelY] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius,
    });

    return (
      <>
        <path
          id={id}
          style={style}
          className={className ? `react-flow__edge-path ${className}` : "react-flow__edge-path"}
          d={path}
          markerEnd={markerEnd}
          onContextMenu={onContextMenu}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
          data-testid={`connection-line-${testId ?? id}`}
        />
        {label ? <EdgeText x={labelX} y={labelY} label={label} /> : null}
      </>
    );
  }
);

SmoothStepEdge.displayName = "SmoothStepEdge";

export default SmoothStepEdge;
