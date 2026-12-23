const { withGradleProperties } = require('expo/config-plugins');

const TARGET_ANDROID_ARCHITECTURES = 'armeabi-v7a,arm64-v8a';

/**
 * Restreint les architectures natives Android aux smartphones ARM (32-bit et 64-bit)
 * en excluant x86 et x86_64 (émulateurs) afin d'alléger nettement l'APK et l'espace
 * requis à l'installation.
 */
function applyAndroidPhoneArchitectures(gradleProperties) {
  const existing = gradleProperties.find(
    item => item && item.type === 'property' && item.key === 'reactNativeArchitectures',
  );
  if (existing) {
    existing.value = TARGET_ANDROID_ARCHITECTURES;
    return gradleProperties;
  }
  gradleProperties.push({
    type: 'property',
    key: 'reactNativeArchitectures',
    value: TARGET_ANDROID_ARCHITECTURES,
  });
  return gradleProperties;
}

function withAndroidPhoneArchitectures(config) {
  return withGradleProperties(config, modConfig => {
    modConfig.modResults = applyAndroidPhoneArchitectures(modConfig.modResults);
    return modConfig;
  });
}

module.exports = withAndroidPhoneArchitectures;
module.exports.applyAndroidPhoneArchitectures = applyAndroidPhoneArchitectures;
module.exports.TARGET_ANDROID_ARCHITECTURES = TARGET_ANDROID_ARCHITECTURES;
