const { Arch, Platform, build } = require("electron-builder");
const target = process.argv.includes("--dir") ? "dir" : "nsis";
build({
  targets: Platform.WINDOWS.createTarget([target], Arch.x64),
  config: { publish: null },
  publish: "never"
}).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
