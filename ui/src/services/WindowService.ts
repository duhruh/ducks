const ipcRenderer = window.require("electron").ipcRenderer;

class WindowService {
  // constructor() {
  //   this.callbacks = {
  //     onRestored: Function.prototype,
  //     onMaximized: Function.prototype,
  //   };
  // }
  closeWindow = () => {
    ipcRenderer.send("closeWindow");
  };
  maximizeWindow = () => {
    return new Promise((resolve) => {
      const cleanup = () => {
        ipcRenderer.removeAllListeners("isMaximized");
        ipcRenderer.removeAllListeners("isRestored");
      }
  
      const onIsMaximized = () => {
        resolve({state: "maximized"});
        cleanup();
      }
  
      const onIsRestored =  () => {
        resolve({state: "restored"});
        cleanup();
      }
  
      ipcRenderer.on("isMaximized", onIsMaximized);
      ipcRenderer.on("isRestored", onIsRestored);
  
      ipcRenderer.send("maximizeWindow");
    })
    
  };
  lowerWindow = () => {
    ipcRenderer.send("lowerWindow");
  };
  getPosition = () => {
    return ipcRenderer.sendSync("windowPosition");
  };
  // registerCallbacks = (callbacks = {}) => {
  //   this.callbacks = {
  //     ...this.callbacks,
  //     ...callbacks,
  //   };

  //   ipcRenderer.removeAllListeners("isMaximized");
  //   ipcRenderer.removeAllListeners("isRestored");
  //   ipcRenderer.on("isMaximized", this.callbacks.onMaximized);
  //   ipcRenderer.on("isRestored", this.callbacks.onRestored);
  // };
}

export default WindowService;
