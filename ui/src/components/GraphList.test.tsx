import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AVATAR_PRESETS } from "../data/avatarPresets";
import configureTheme from "../theme";
import GraphList from "./GraphList";

describe("GraphList", () => {
  it("renders author username and avatar preset for shared graphs", () => {
    const neonPreset = AVATAR_PRESETS.find((p) => p.id === "neon-duck")!;
    render(
      <ThemeProvider theme={configureTheme()}>
        <GraphList
          graphs={[
            {
              uuid: "g-1",
              name: "Broadcast Voice",
              owner: "raw-uuid-1234",
              ownerUsername: "duhruh",
              ownerPhotoUrl: neonPreset.url,
              published: true,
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
  });
});
