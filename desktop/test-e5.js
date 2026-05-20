const e = require("electron");
console.log("type:", typeof e, "isPath:", typeof e === "string");
if (typeof e === "string") {
  console.log("PATH:", e.slice(-40));
} else {
  console.log("app:", typeof e.app);
}
setTimeout(() => process.exit(0), 300);
