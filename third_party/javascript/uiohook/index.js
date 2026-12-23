"use strict";

const path = require("path");
const { EventEmitter } = require("events");

const addonPath = path.join(__dirname, "uiohook.node");
const native = require(addonPath);

class Uiohook extends EventEmitter {
  constructor() {
    super();
    this._running = false;
  }

  start() {
    if (this._running) {
      return true;
    }
    const ok = native.start((event) => {
      if (event && event.type) {
        this.emit(event.type, event);
      }
    });
    this._running = Boolean(ok);
    return this._running;
  }

  stop() {
    if (!this._running) {
      return;
    }
    native.stop();
    this._running = false;
  }

  registerShortcut(keys, callback) {
    if (!Array.isArray(keys) || keys.length === 0) {
      throw new TypeError("keys must be a non-empty array of numbers");
    }
    if (typeof callback !== "function") {
      throw new TypeError("callback must be a function");
    }
    return native.registerShortcut(keys, callback);
  }

  unregisterShortcut(keysOrId) {
    return native.unregisterShortcut(keysOrId);
  }

  unregisterAllShortcuts() {
    return native.unregisterAllShortcuts();
  }
}

module.exports = new Uiohook();
module.exports.Uiohook = Uiohook;
