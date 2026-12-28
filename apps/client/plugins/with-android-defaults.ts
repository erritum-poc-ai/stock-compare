import {
  type ConfigPlugin,
  withAppBuildGradle,
  withGradleProperties,
  withMainActivity,
  withProjectBuildGradle,
} from 'expo/config-plugins';

// SDK 58's template opts out of AGP 9's defaults and applies a second Kotlin plugin.
const withAndroidDefaults: ConfigPlugin = (config) => {
  config = withGradleProperties(config, (mod) => {
    mod.modResults = mod.modResults.filter(
      (entry) =>
        entry.type !== 'property' ||
        !['android.builtInKotlin', 'android.newDsl'].includes(entry.key),
    );
    return mod;
  });
  config = withProjectBuildGradle(config, (mod) => {
    mod.modResults.contents = mod.modResults.contents.replace(
      "url 'https://www.jitpack.io'",
      "url = 'https://www.jitpack.io'",
    );
    return mod;
  });
  config = withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = mod.modResults.contents.replace(
      /^apply plugin: ["']org\.jetbrains\.kotlin\.android["']\r?\n/m,
      '',
    );
    // Use Gradle's tracked process API for the SDK 58 template's Node lookups.
    mod.modResults.contents = mod.modResults.contents
      .replace(
        /(\["node", [^\n]+?\])\.execute\(null, rootDir\)\.text/g,
        'providers.exec { workingDir(rootDir); commandLine($1) }.standardOutput.asText.get()',
      )
      .replace(
        /^( +)(ndkVersion|namespace|signingConfig|shrinkResources|crunchPngs|useLegacyPackaging|ignoreAssetsPattern) (?![= ])/gm,
        '$1$2 = ',
      );
    return mod;
  });

  // React Native 0.88's two-argument constructor always enables Fabric.
  return withMainActivity(config, (mod) => {
    mod.modResults.contents = mod.modResults.contents
      .replace(
        /(DefaultReactActivityDelegate\(\s*this,\s*mainComponentName),\s*fabricEnabled\s*\)/,
        '$1)',
      )
      .replace(
        'import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled\n',
        '',
      )
      .replace(' with a single boolean flags [fabricEnabled]', '');
    return mod;
  });
};

export default withAndroidDefaults;
