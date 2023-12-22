import IconButton from "@mui/material/IconButton";

function ButtonGroupIconButton(props: any) {
  // intercept props only implemented by `Button`
  const { disableElevation, fullWidth, variant, ...iconButtonProps } = props;
  return <IconButton {...iconButtonProps} />;
}

export default ButtonGroupIconButton;
