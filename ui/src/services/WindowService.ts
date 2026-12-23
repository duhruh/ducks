class WindowService {
  closeWindow = (): void => {
    window.ducksApi?.window.close();
  };

  maximizeWindow = async (): Promise<{ state: "maximized" | "restored" }> => {
    if (!window.ducksApi) {
      return { state: "restored" };
    }
    return window.ducksApi.window.maximize();
  };

  lowerWindow = (): void => {
    window.ducksApi?.window.minimize();
  };

  getPosition = (): [number, number] => {
    if (!window.ducksApi) {
      return [0, 0];
    }
    return window.ducksApi.window.getPosition();
  };
}

export default WindowService;
