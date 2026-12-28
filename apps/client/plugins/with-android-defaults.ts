import {
  type ConfigPlugin,
  withAppBuildGradle,
  withGradleProperties,
  withMainActivity,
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
  config = withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = mod.modResults.contents.replace(
      /^apply plugin: ["']org\.jetbrains\.kotlin\.android["']\r?\n/m,
      '',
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
