const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// allow require('...car.glb') and the bundled three.js text files
config.resolver.assetExts.push('glb', 'txt');

module.exports = config;
