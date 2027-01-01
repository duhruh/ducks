import { ThemeProvider } from "@mui/material/styles";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AVATAR_PRESETS } from "../data/avatarPresets";
import configureTheme from "../theme";
import GraphList from "./GraphList";

describe("GraphList", () => {
  it("renders author avatar, description, tags, favorite count, and actions", () => {
    const neonPreset = AVATAR_PRESETS.find((p) => p.id === "neon-duck")!;
    const onClone = vi.fn();
    const onShare = vi.fn();
    const onSelectCreator = vi.fn();
    render(
      <ThemeProvider theme={configureTheme()}>
        <GraphList
          onClone={onClone}
          onShare={onShare}
          onSelectCreator={onSelectCreator}
          graphs={[
            {
              uuid: "g-1",
              name: "Broadcast Voice",
              owner: "raw-uuid-1234",
              ownerUsername: "duhruh",
              ownerPhotoUrl: neonPreset.url,
              published: true,
              description: "Warm broadcast voice chain",
              tags: ["vocal", "podcast"],
              favoriteCount: 12,
              graph: {
                id: "broadcast-voice",
                nodes: [],
                connections: [],
              },
            },
          ]}
        />
      </ThemeProvider>
    );

    const author = screen.getByTestId("graph-author-g-1");
    expect(author).toHaveTextContent("by duhruh");
    expect(
      author.querySelector('[data-avatar-preset="neon-duck"]')
    ).not.toBeNull();
    expect(screen.getByText("Warm broadcast voice chain")).toBeInTheDocument();
    expect(screen.getByText("vocal")).toBeInTheDocument();
    expect(screen.getByText("podcast")).toBeInTheDocument();
    expect(screen.getByTestId("favorite-count-g-1")).toHaveTextContent("12");

    fireEvent.click(screen.getByTestId("graph-author-button-g-1"));
    expect(onSelectCreator).toHaveBeenCalledWith({
      key: "raw-uuid-1234",
      name: "duhruh",
      photoUrl: neonPreset.url,
    });

    fireEvent.click(screen.getByTestId("share-graph-g-1"));
    expect(onShare).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("clone-graph-g-1"));
    expect(onClone).toHaveBeenCalledTimes(1);
  });
});
