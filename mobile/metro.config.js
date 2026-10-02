// The app reuses the website's protocol guide and API types
// (frontend/src/data, frontend/src/lib/types.ts) so both stay in sync.
// Metro only watches the project folder by default, so add that one.
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, "../frontend/src/data")];

module.exports = config;
