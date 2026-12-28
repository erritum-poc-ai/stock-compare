import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withAppBuildGradle,
  withGradleProperties,
  withMainActivity,
  withProjectBuildGradle,
} from 'expo/config-plugins';

// SDK 58's template opts out of AGP 9's defaults and applies a second Kotlin plugin.
const withAndroidDefaults: ConfigPlugin = (config) => {
  // Expo requires SoLoader enabled. Resolve the conflicting library manifests at app level.
  config = withAndroidManifest(config, (mod) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    mod.modResults.manifest.$['xmlns:tools'] ??= 'http://schemas.android.com/tools';
    const name = 'com.facebook.soloader.enabled';
    const attrs = {
      'android:name': name,
      'android:value': 'true',
      'tools:replace': 'android:value',
    };
    app['meta-data'] = [
      ...(app['meta-data'] ?? []).filter((entry) => entry.$['android:name'] !== name),
      { $: attrs },
    ];
    return mod;
  });
  config = withGradleProperties(config, (mod) => {
    mod.modResults = mod.modResults.filter(
      (entry) =>
        entry.type !== 'property' ||
        !['android.builtInKotlin', 'android.newDsl', 'expo.core.buildFromSource'].includes(
          entry.key,
        ),
    );
    // The Kotlin and C++ buffer bindings must be built from the same sources.
    mod.modResults.push({ type: 'property', key: 'expo.core.buildFromSource', value: 'true' });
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
