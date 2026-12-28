const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('metro-config').MetroConfig}
 */
const defaults = getDefaultConfig(__dirname);
const config = {
  resolver: {
    // Server-side chapter audio must stay behind the authenticated API.
    // Keep Metro from scanning or serving the voice cache and service files.
    blockList: [
      ...[defaults.resolver.blockList].flat(),
      /[/\\]server[/\\]runtime([/\\]|$)/,
    ],
  },
};

module.exports = mergeConfig(defaults, config);
