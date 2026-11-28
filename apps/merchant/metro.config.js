const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname)

// Cache transforms per project; the machine-wide Metro cache can serve stale transforms from other projects.
config.cacheStores = ({ FileStore }) => [
  new FileStore({ root: path.join(__dirname, 'node_modules', '.cache', 'metro') }),
]

// The web build is a preview only. Browsers have WebCrypto and base64, and these JSI modules
// would crash it, so web resolves them to empty modules. Android builds are unaffected.
const nativeOnly = /^react-native-quick-(crypto|base64)$/
config.resolver.resolveRequest = (context, moduleName, platform) =>
  platform === 'web' && nativeOnly.test(moduleName) ? { type: 'empty' } : context.resolveRequest(context, moduleName, platform)

module.exports = config
