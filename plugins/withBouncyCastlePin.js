const { withProjectBuildGradle } = require('expo/config-plugins');

/**
 * expo-updates pulls in `org.bouncycastle:bcutil-jdk15to18:1.81`, whose POM
 * asks for `bcprov-jdk15to18:[1.81,1.82)`. To resolve that version range Gradle
 * fetches `maven-metadata.xml` on every build, and Maven Central rate-limits
 * those requests from EAS builders (HTTP 429). Pinning the exact version on
 * every subproject (including `:expo-updates`) skips the dynamic-version lookup.
 */
const MARKER = '// steeny: pin BouncyCastle to 1.81';
const SNIPPET = `
${MARKER}
allprojects {
    configurations.all {
        resolutionStrategy {
            force 'org.bouncycastle:bcprov-jdk15to18:1.81'
            force 'org.bouncycastle:bcutil-jdk15to18:1.81'
        }
    }
}
`;

module.exports = function withBouncyCastlePin(config) {
  return withProjectBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('withBouncyCastlePin expects a Groovy build.gradle');
    }
    if (!mod.modResults.contents.includes(MARKER)) {
      mod.modResults.contents += `\n${SNIPPET}`;
    }
    return mod;
  });
};
