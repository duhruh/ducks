import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import LinkRoundedIcon from "@mui/icons-material/LinkRounded";
import RestartAltRoundedIcon from "@mui/icons-material/RestartAltRounded";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import {
  AVATAR_PRESETS,
  buildGravatarUrl,
  findAvatarPresetByUrl,
  isGravatarUrl,
  validateAvatarUrl,
} from "../data/avatarPresets";
import { DECK_COLORS } from "../theme";
import UserAvatar from "./UserAvatar";

export interface AvatarPickerDialogProps {
  open: boolean;
  currentPhotoURL: string;
  initials: string;
  userEmail?: string;
  onClose: () => void;
  onSave: (photoURL: string) => Promise<void>;
}

const AvatarPickerDialog = ({
  open,
  currentPhotoURL,
  initials,
  userEmail,
  onClose,
  onSave,
}: AvatarPickerDialogProps) => {
  const [selectedUrl, setSelectedUrl] = useState(currentPhotoURL);
  const [customUrlInput, setCustomUrlInput] = useState(
    currentPhotoURL &&
      !findAvatarPresetByUrl(currentPhotoURL) &&
      !isGravatarUrl(currentPhotoURL)
      ? currentPhotoURL
      : ""
  );
  const [previewLoadError, setPreviewLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [gravatarBusy, setGravatarBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedUrl(currentPhotoURL);
      setCustomUrlInput(
        currentPhotoURL &&
          !findAvatarPresetByUrl(currentPhotoURL) &&
          !isGravatarUrl(currentPhotoURL)
          ? currentPhotoURL
          : ""
      );
      setPreviewLoadError(false);
      setSaveError(null);
      setSaving(false);
    }
  }, [open, currentPhotoURL]);

  const customValidation = useMemo(
    () => validateAvatarUrl(customUrlInput),
    [customUrlInput]
  );

  const selectedPreset = findAvatarPresetByUrl(selectedUrl);
  const selectedSourceLabel = selectedPreset
    ? selectedPreset.label
    : isGravatarUrl(selectedUrl)
    ? "Gravatar"
    : selectedUrl
    ? "Custom Image URL"
    : "Initials";

  const hasCustomInputError =
    customUrlInput.trim().length > 0 && !customValidation.valid;
  const isUnchanged = selectedUrl.trim() === currentPhotoURL.trim();

  const handleSelectPreset = (url: string) => {
    setSelectedUrl(url);
    setPreviewLoadError(false);
    setSaveError(null);
  };

  const handleApplyCustomUrl = () => {
    if (!customValidation.valid) {
      return;
    }
    setSelectedUrl(customValidation.normalized);
    setPreviewLoadError(false);
    setSaveError(null);
  };

  const handleUseGravatar = async () => {
    if (!userEmail) {
      return;
    }
    setGravatarBusy(true);
    setSaveError(null);
    try {
      const gravatarUrl = await buildGravatarUrl(userEmail);
      setSelectedUrl(gravatarUrl);
      setPreviewLoadError(false);
    } catch {
      setSaveError("Could not generate Gravatar URL on this device.");
    } finally {
      setGravatarBusy(false);
    }
  };

  const handleResetToInitials = () => {
    setSelectedUrl("");
    setCustomUrlInput("");
    setPreviewLoadError(false);
    setSaveError(null);
  };

  const handleSave = async () => {
    const trimmed = selectedUrl.trim();
    const validation = validateAvatarUrl(trimmed);
    if (!validation.valid) {
      setSaveError(validation.error ?? "Invalid avatar URL");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(validation.normalized);
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Failed to save profile picture."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      maxWidth="sm"
      fullWidth
      data-testid="avatar-picker-dialog"
      PaperProps={{
        sx: {
          backgroundColor: DECK_COLORS.panel,
          border: `1px solid ${DECK_COLORS.borderStrong}`,
          borderRadius: "16px",
          backgroundImage: "none",
        },
      }}
    >
      <DialogTitle
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          pb: 1.5,
        }}
      >
        <Typography variant="h6" sx={{ color: "#f8fafc", fontWeight: 700 }}>
          Choose Profile Picture
        </Typography>
        <IconButton
          aria-label="Close avatar picker"
          size="small"
          onClick={onClose}
          disabled={saving}
          sx={{ color: "#94a3b8" }}
        >
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
        {/* Live Preview */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 2,
            p: 2,
            borderRadius: "12px",
            backgroundColor: DECK_COLORS.shell,
            border: `1px solid ${DECK_COLORS.border}`,
          }}
        >
          <UserAvatar
            testId="avatar-picker-preview"
            photoURL={selectedUrl}
            initials={initials}
            size={72}
            borderRadius="20px"
            border={`2px solid ${DECK_COLORS.blueLight}`}
            onImageError={() => setPreviewLoadError(true)}
            onImageLoad={() => setPreviewLoadError(false)}
          />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography
              variant="subtitle1"
              sx={{ color: "#f8fafc", fontWeight: 700 }}
            >
              {selectedSourceLabel}
            </Typography>
            <Typography variant="caption" color="text.secondary" display="block">
              Synced automatically across all your Ducks devices via Firebase Auth.
            </Typography>
            {previewLoadError && selectedUrl && !selectedPreset && (
              <Typography
                variant="caption"
                sx={{ color: DECK_COLORS.yellowLight, display: "block", mt: 0.5 }}
              >
                {isGravatarUrl(selectedUrl)
                  ? "No Gravatar found for this email yet — initials will be shown as fallback."
                  : "Preview could not load this image URL — initials will be shown if unreachable."}
              </Typography>
            )}
          </Box>
        </Box>

        {saveError && <Alert severity="error">{saveError}</Alert>}

        {/* Studio Presets */}
        <Box>
          <Typography
            variant="subtitle2"
            sx={{ color: "#e2e8f0", fontWeight: 700, mb: 1.25 }}
          >
            Ducks Studio Presets
          </Typography>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "repeat(2, minmax(0, 1fr))",
                sm: "repeat(4, minmax(0, 1fr))",
              },
              gap: 1.25,
            }}
          >
            {AVATAR_PRESETS.map((preset) => {
              const isSelected = selectedUrl.trim() === preset.url;
              return (
                <ButtonBase
                  key={preset.id}
                  data-testid={`avatar-preset-${preset.id}`}
                  aria-label={preset.label}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectPreset(preset.url)}
                  sx={{
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 0.75,
                    p: 1.25,
                    borderRadius: "12px",
                    backgroundColor: isSelected
                      ? "rgba(41, 121, 255, 0.16)"
                      : DECK_COLORS.shell,
                    border: `1.5px solid ${
                      isSelected ? DECK_COLORS.yellow : DECK_COLORS.border
                    }`,
                    transition: "border-color 0.15s ease, background-color 0.15s ease",
                    "&:hover": {
                      borderColor: isSelected
                        ? DECK_COLORS.yellow
                        : DECK_COLORS.blueLight,
                      backgroundColor: "rgba(41, 121, 255, 0.1)",
                    },
                  }}
                >
                  {isSelected && (
                    <CheckCircleRoundedIcon
                      sx={{
                        position: "absolute",
                        top: 6,
                        right: 6,
                        fontSize: 16,
                        color: DECK_COLORS.yellow,
                      }}
                    />
                  )}
                  <UserAvatar
                    photoURL={preset.url}
                    initials={initials}
                    size={52}
                    borderRadius="14px"
                  />
                  <Typography
                    variant="caption"
                    sx={{
                      color: isSelected ? "#f8fafc" : "#cbd5e1",
                      fontWeight: isSelected ? 700 : 500,
                      lineHeight: 1.1,
                      textAlign: "center",
                    }}
                  >
                    {preset.label}
                  </Typography>
                </ButtonBase>
              );
            })}
          </Box>
        </Box>

        <Divider sx={{ borderColor: DECK_COLORS.border }} />

        {/* Gravatar & Custom HTTPS URL */}
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
            }}
          >
            <Typography
              variant="subtitle2"
              sx={{ color: "#e2e8f0", fontWeight: 700 }}
            >
              Custom Image or Gravatar
            </Typography>
            {userEmail && (
              <Button
                size="small"
                variant="outlined"
                disabled={gravatarBusy || saving}
                onClick={() => void handleUseGravatar()}
                data-testid="avatar-use-gravatar"
              >
                Use Gravatar
              </Button>
            )}
          </Box>

          <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
            <TextField
              fullWidth
              size="small"
              label="Custom Image URL (HTTPS)"
              placeholder="https://github.com/username.png"
              value={customUrlInput}
              error={hasCustomInputError}
              helperText={
                hasCustomInputError
                  ? customValidation.error
                  : "Paste a direct https:// image link (GitHub, Gravatar, Imgur, etc.)."
              }
              onChange={(e) => setCustomUrlInput(e.target.value)}
              inputProps={{ "data-testid": "avatar-custom-url-input" }}
            />
            <Button
              variant="outlined"
              startIcon={<LinkRoundedIcon />}
              disabled={
                saving ||
                hasCustomInputError ||
                customUrlInput.trim().length === 0
              }
              onClick={handleApplyCustomUrl}
              data-testid="avatar-apply-url-button"
              sx={{ whiteSpace: "nowrap", height: 40, flexShrink: 0 }}
            >
              Apply URL
            </Button>
          </Box>
        </Box>
      </DialogContent>

      <DialogActions
        sx={{
          px: 3,
          pb: 2.5,
          pt: 1,
          display: "flex",
          justifyContent: "space-between",
          gap: 1,
        }}
      >
        <Button
          size="small"
          color="inherit"
          startIcon={<RestartAltRoundedIcon />}
          disabled={saving || selectedUrl === ""}
          onClick={handleResetToInitials}
          data-testid="avatar-reset-button"
          sx={{ color: "#94a3b8" }}
        >
          Reset to Initials
        </Button>

        <Box sx={{ display: "flex", gap: 1 }}>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={saving || hasCustomInputError || isUnchanged}
            onClick={() => void handleSave()}
            data-testid="avatar-save-button"
          >
            {saving ? "Saving..." : "Save Avatar"}
          </Button>
        </Box>
      </DialogActions>
    </Dialog>
  );
};

export default AvatarPickerDialog;
