import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import PublicRoundedIcon from "@mui/icons-material/PublicRounded";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { DECK_COLORS } from "../theme";

export const SUGGESTED_CHAIN_TAGS = [
  "vocal",
  "podcast",
  "streaming",
  "synth",
  "mastering",
  "gaming",
  "broadcast",
  "denoise",
] as const;

export interface PublishChainPayload {
  name: string;
  description: string;
  tags: string[];
  published: boolean;
}

export interface PublishChainDialogProps {
  open: boolean;
  initialName: string;
  initialDescription?: string;
  initialTags?: string[];
  initialPublished?: boolean;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (payload: PublishChainPayload) => Promise<void>;
}

const PublishChainDialog = ({
  open,
  initialName,
  initialDescription = "",
  initialTags = [],
  initialPublished = true,
  busy = false,
  onClose,
  onSubmit,
}: PublishChainDialogProps) => {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [tags, setTags] = useState<string[]>(initialTags);
  const [customTag, setCustomTag] = useState("");
  const [published, setPublished] = useState(initialPublished);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(initialName);
      setDescription(initialDescription);
      setTags(initialTags.map((t) => t.toLowerCase()));
      setCustomTag("");
      setPublished(initialPublished);
      setError(null);
    }
  }, [open, initialName, initialDescription, initialTags, initialPublished]);

  const toggleTag = (tag: string) => {
    const normalized = tag.trim().toLowerCase();
    if (!normalized) return;
    setTags((prev) => {
      if (prev.includes(normalized)) {
        return prev.filter((t) => t !== normalized);
      }
      if (prev.length >= 6) {
        return prev;
      }
      return [...prev, normalized];
    });
  };

  const handleAddCustomTag = () => {
    const normalized = customTag.trim().toLowerCase().slice(0, 24);
    if (!normalized) return;
    if (!tags.includes(normalized) && tags.length < 6) {
      setTags((prev) => [...prev, normalized]);
    }
    setCustomTag("");
  };

  const handleSubmit = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Chain name is required.");
      return;
    }
    setError(null);
    try {
      await onSubmit({
        name: trimmedName,
        description: description.trim().slice(0, 300),
        tags,
        published,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save listing.");
    }
  };

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      maxWidth="sm"
      fullWidth
      data-testid="publish-chain-dialog"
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
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <PublicRoundedIcon sx={{ color: DECK_COLORS.blueLight }} />
          <Typography variant="h6" sx={{ color: "#f8fafc", fontWeight: 700 }}>
            Discover Listing
          </Typography>
        </Box>
        <IconButton
          size="small"
          aria-label="Close publish dialog"
          disabled={busy}
          onClick={onClose}
          sx={{ color: "#94a3b8" }}
        >
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {error && <Alert severity="error">{error}</Alert>}

        <TextField
          label="Chain Name"
          size="small"
          fullWidth
          value={name}
          onChange={(e) => setName(e.target.value)}
          inputProps={{ "data-testid": "publish-name-input" }}
        />

        <TextField
          label="Description"
          placeholder="Describe the voice/synth sound, recommended mic distance, or plugins used..."
          size="small"
          fullWidth
          multiline
          minRows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value.slice(0, 300))}
          helperText={`${description.length}/300 characters`}
          inputProps={{ "data-testid": "publish-description-input" }}
        />

        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <Typography variant="subtitle2" sx={{ color: "#e2e8f0", fontWeight: 700 }}>
            Tags ({tags.length}/6)
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            {SUGGESTED_CHAIN_TAGS.map((tag) => {
              const selected = tags.includes(tag);
              return (
                <Chip
                  key={tag}
                  size="small"
                  clickable
                  label={tag}
                  data-testid={`publish-tag-${tag}`}
                  onClick={() => toggleTag(tag)}
                  sx={{
                    fontWeight: 600,
                    backgroundColor: selected
                      ? DECK_COLORS.blue
                      : "rgba(148, 163, 184, 0.1)",
                    color: selected ? "#ffffff" : "#cbd5e1",
                    border: selected
                      ? `1px solid ${DECK_COLORS.blueLight}`
                      : `1px solid ${DECK_COLORS.border}`,
                  }}
                />
              );
            })}
            {tags
              .filter(
                (t) =>
                  !(SUGGESTED_CHAIN_TAGS as readonly string[]).includes(t)
              )
              .map((tag) => (
                <Chip
                  key={tag}
                  size="small"
                  label={tag}
                  onDelete={() => toggleTag(tag)}
                  sx={{
                    fontWeight: 600,
                    backgroundColor: DECK_COLORS.blue,
                    color: "#ffffff",
                  }}
                />
              ))}
          </Box>
          <Box sx={{ display: "flex", gap: 1, mt: 0.5 }}>
            <TextField
              size="small"
              fullWidth
              placeholder="Add custom tag..."
              value={customTag}
              onChange={(e) => setCustomTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCustomTag();
                }
              }}
              inputProps={{ "data-testid": "publish-custom-tag-input" }}
            />
            <Button
              variant="outlined"
              disabled={!customTag.trim() || tags.length >= 6}
              onClick={handleAddCustomTag}
            >
              Add
            </Button>
          </Box>
        </Box>

        <FormControlLabel
          control={
            <Switch
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
              data-testid="publish-visibility-switch"
            />
          }
          label={
            published
              ? "Published (visible in Discover)"
              : "Private (only visible to your account)"
          }
        />
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={busy || !name.trim()}
          onClick={() => void handleSubmit()}
          data-testid="publish-save-button"
        >
          {busy ? "Saving..." : "Save Listing"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default PublishChainDialog;
