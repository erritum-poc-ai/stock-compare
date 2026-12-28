import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withAppBuildGradle,
  withGradleProperties,
  withMainActivity,
  withProjectBuildGradle,
} from 'expo/config-plugins';

import { gradleProperties, appGradle, projectGradle, mainActivity } from './android-templates.ts';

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
    mod.modResults = gradleProperties(mod.modResults);
    return mod;
  });
  config = withProjectBuildGradle(config, (mod) => {
    mod.modResults.contents = projectGradle(mod.modResults.contents);
    return mod;
  });
  config = withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = appGradle(mod.modResults.contents);
    return mod;
  });
  return withMainActivity(config, (mod) => {
    mod.modResults.contents = mainActivity(mod.modResults.contents);
    return mod;
  });
};

export default withAndroidDefaults;
