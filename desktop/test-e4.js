console.log("process.type:", process.type);
console.log("electron version:", process.versions.electron);

// Try to access electron differently - maybe it's the new ESM way
const electronPath = require.resolve("electron");
console.log("electron resolves to:", electronPath);

// Try the binding approach (internal)
try {
  const b = process.electronBinding("app");
  console.log("binding works:", b);
} catch(e) {
  console.log("binding error:", e.message);
}

setTimeout(() => process.exit(0), 300);
