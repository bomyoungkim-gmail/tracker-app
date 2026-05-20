// Before the normal require resolution, check if electron is accessible
const Module = require("module");
const orig = Module._load;
Module._load = function(request, ...args) {
  if (request === "electron") console.log("[intercepted] require('electron') called!");
  return orig(request, ...args);
};
const e = require("electron");
console.log("type:", typeof e);
console.log("has app:", typeof e === "object" && e !== null && "app" in e);
setTimeout(() => process.exit(0), 300);
