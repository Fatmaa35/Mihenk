const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)

// Gradle derlerken bu klasörleri sürekli değiştirir; Metro izlerse kilitlenir ve
// uygulama siyah ekranda kalır. Desen hem mutlak hem göreli yollarla eşleşmeli.
const androidBuildOutputs =
  /(^|[\\/])(\.cxx|\.gradle|android[\\/](app[\\/])?build)([\\/]|$)/

config.resolver.blockList = [config.resolver.blockList ?? []].flat().concat(androidBuildOutputs)

module.exports = config
