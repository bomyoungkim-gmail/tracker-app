const e = require("electron");
console.log("type:", typeof e, "hasApp:", typeof e === "object" && "app" in e);
console.log("process.type:", process.type);
if (typeof e === "object" && e.app) {
  e.app.whenReady().then(() => {
    console.log("APP_READY! Electron is working!");
    e.app.quit();
  });
} else {
  console.log("NOT OBJECT, value:", String(e).slice(-40));
  setTimeout(() => process.exit(0), 300);
}
