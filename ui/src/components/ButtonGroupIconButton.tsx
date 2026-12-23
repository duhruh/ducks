import IconButton, { type IconButtonProps } from "@mui/material/IconButton";

export interface ButtonGroupIconButtonProps extends IconButtonProps {
  disableElevation?: boolean;
  fullWidth?: boolean;
  variant?: string;
}

function ButtonGroupIconButton(props: ButtonGroupIconButtonProps) {
  const {
    disableElevation: _disableElevation,
    fullWidth: _fullWidth,
    variant: _variant,
    ...iconButtonProps
  } = props;
  void _disableElevation;
  void _fullWidth;
  void _variant;
  return <IconButton {...iconButtonProps} />;
}

export default ButtonGroupIconButton;
