import { fireEvent, render } from "@testing-library/react";
import HotKeyEdit from "./HotKeyEdit";
describe("HotKeyEdit", () => {
  test("renders", async () => {
    const { getByTestId } = render(
      <HotKeyEdit currentBinding={{ sequence: "1" }} />
    );
    expect(await getByTestId("record-keybinding-button")).toBeInTheDocument();
  });

  test("records hotkey", async () => {
    const onAddKeyBinding = jest.fn();
    const { getByTestId, container } = render(
      <HotKeyEdit
        currentBinding={{ sequence: "1" }}
        onAddKeyBinding={onAddKeyBinding}
      />
    );

    const button = await getByTestId("record-keybinding-button");

    fireEvent.click(button);

    fireEvent.keyDown(container, { key: 4 });
    fireEvent.keyPress(container, { key: 4 });
    fireEvent.keyUp(container, { key: 4 });

    expect(onAddKeyBinding).toBeCalled();
  });

  test("wont record hotkey if already exists", async () => {
    const onAddKeyBinding = jest.fn();
    const { getByTestId, container } = render(
      <HotKeyEdit
        currentKeyMap={{ SOUND_0: { sequence: "4" } }}
        currentBinding={{ sequence: "4" }}
        onAddKeyBinding={onAddKeyBinding}
      />
    );

    const button = await getByTestId("record-keybinding-button");

    fireEvent.click(button);

    fireEvent.keyDown(container, { key: 4 });
    fireEvent.keyPress(container, { key: 4 });
    fireEvent.keyUp(container, { key: 4 });

    expect(onAddKeyBinding).not.toBeCalled();
  });

  test("removes the current keybinding", async () => {
    const onAddKeyBinding = jest.fn();
    const onRemoveKeyBinding = jest.fn();
    const { getByTestId, container } = render(
      <HotKeyEdit
        currentKeyMap={{ SOUND_0: { sequence: "4" } }}
        currentBinding={{ sequence: "4" }}
        onAddKeyBinding={onAddKeyBinding}
        onRemoveKeyBinding={onRemoveKeyBinding}
      />
    );

    const button = await getByTestId("delete-keybinding-button");

    fireEvent.click(button);

    expect(onRemoveKeyBinding).toBeCalled();
  });

  // test("")
});
