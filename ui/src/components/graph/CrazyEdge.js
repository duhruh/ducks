import { useTheme } from "@mui/material/styles";
import React, { Fragment, memo } from "react";
import uuid from "react-uuid";
// import { SmoothStepEdge } from "react-flow-renderer";
import SmoothStepEdge from "./SmoothStepEdge";

//https://www.toptal.com/front-end/svg-animation-guide

// const StyledEdge = styled(SmoothStepEdge)(({ theme }) => ({
//   color: "red",
//   background: "red",
//   "& > path": {
//     background: "red",
//   },
// }));
//https://codepen.io/yshlin/pen/dxGlH
//https://stackoverflow.com/questions/57541032/how-to-apply-the-svg-filter-fegaussianblur-by-avoiding-redundand-svg-elements
export default memo(({ id, data, ...props }) => {
  const theme = useTheme();
  const edgeId = uuid();
  const glowId = uuid();
  return (
    <Fragment>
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
        {...props}
        borderRadius={10}
        testId={id}
        id={edgeId}
        onContextMenu={(e) => {
          data.onRemoveLine(id);
        }}
        style={{
          stroke: theme.palette.grey[700],
          strokeWidth: "5px",
          cursor: "pointer",
        }}
      />
      <circle
        style={{
          cx: "",
          cy: "",
          r: "10",
          fill: theme.palette.warning.light,
          cursor: "pointer",
        }}
        onContextMenu={(e) => {
          data.onRemoveLine(id);
        }}
        filter={"url(#" + glowId + ")"}
      >
        <animateMotion dur="5s" repeatCount="indefinite">
          <mpath xlinkHref={"#" + edgeId}></mpath>
        </animateMotion>
      </circle>
    </Fragment>
  );
});
