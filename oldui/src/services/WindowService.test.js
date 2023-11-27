import WindowService from "./WindowService";

describe("WindowService", () => {
  test("closeWindow", () => {
    const win = new WindowService();
    const { send } = window.require("electron").ipcRenderer;
    win.closeWindow();
    expect(send).toHaveBeenCalled();
  });
  test("maximizeWindow", () => {
    const win = new WindowService();
    const { send } = window.require("electron").ipcRenderer;
    win.maximizeWindow();
    expect(send).toHaveBeenCalled();
  });
  test("lowerWindow", () => {
    const win = new WindowService();
    const { send } = window.require("electron").ipcRenderer;
    win.lowerWindow();
    expect(send).toHaveBeenCalled();
  });
  test("getPosition", () => {
    const win = new WindowService();
    const { sendSync } = window.require("electron").ipcRenderer;
    win.getPosition();
    expect(sendSync).toHaveBeenCalled();
  });
  test("registerCallbacks", () => {
    const win = new WindowService();
    const { removeAllListeners, on } = window.require("electron").ipcRenderer;
    win.registerCallbacks({});
    expect(removeAllListeners).toHaveBeenCalledTimes(2);
    expect(on).toHaveBeenCalledTimes(2);
  });
});
