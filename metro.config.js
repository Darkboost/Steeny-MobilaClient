const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const defaultResolveRequest = config.resolver.resolveRequest;

// The web backend of react-native-track-player is broken in 5.0.0-alpha0: it
// needs the uninstalled shaka-player and crashes on a circular import. The app
// plays through expo-audio on web and never calls TrackPlayer there, so an
// empty backend is enough; the library's enums have built-in fallback values.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    platform === 'web' &&
    /[\\/]react-native-track-player[\\/]/.test(context.originModulePath) &&
    /\/NativeTrackPlayer$/.test(moduleName)
  ) {
    return { type: 'empty' };
  }
  return (defaultResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
