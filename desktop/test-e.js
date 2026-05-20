try {
  const e = require("electron");
  console.log("type:", typeof e);
  if (typeof e === "object") {
    console.log("has app:", "app" in e);
    console.log("keys:", Object.keys(e).slice(0,5).join(","));
  } else {
    console.log("value:", String(e).slice(0, 100));
  }
} catch(ex) { console.log("error:", ex.message); }
setTimeout(() => process.exit(0), 500);
