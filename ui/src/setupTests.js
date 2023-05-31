// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import { Crypto } from "@peculiar/webcrypto";
import "@testing-library/jest-dom";
import { TextDecoder, TextEncoder } from "util";
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
global.crypto = new Crypto();

const electron = {
  ipcRenderer: {
    send: jest.fn(),
    removeListener: jest.fn(),
    on: jest.fn(),
    removeAllListeners: jest.fn(),
    sendSync: jest.fn(),
  },
};
const pkgLookup = {
  electron: electron,
};
window.require = (pkg) => {
  return pkgLookup[pkg];
};

window.performance.getEntriesByName = jest.fn();

global.ResizeObserver = require("resize-observer-polyfill");

window.HTMLMediaElement.prototype.setSinkId = jest.fn();
