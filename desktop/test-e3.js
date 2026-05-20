// Try different ways to access electron API in main process
const ways = [
  ["process.versions", () => process.versions.electron],
  ["process.type", () => process.type],
  ["global.electron", () => global.electron],
];
for (const [name, fn] of ways) {
  try { console.log(name + ":", fn()); } catch(e) { console.log(name + ": error", e.message); }
}
setTimeout(() => process.exit(0), 300);
