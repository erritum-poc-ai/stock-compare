import type { AndroidConfig } from 'expo/config-plugins';
import { createRequire } from 'node:module';

// Expo exposes these three templates as text. Check semantic landmarks before
// editing and accept the migrated form so rerunning prebuild is safe.
function incompatible(file: string, reason: string): never {
  const { version } = createRequire(import.meta.url)('expo/package.json') as { version: string };
  throw new Error(
    `Expo ${version} ${file}: ${reason}. Compare expo/template.tgz with android-templates.ts and update or retire the transform (patches/README.md).`,
  );
}

export function projectGradle(source: string): string {
  const repository = /\burl[ \t]*(?:=[ \t]*)?(['"])https:\/\/www\.jitpack\.io\1/g;
  const active = source.replace(/^[ \t]*\/\/.*$/gm, '');
  if (active.match(repository)?.length !== 1) {
    incompatible('build.gradle', 'expected one JitPack repository');
  }
  return source.replace(
    /^(?![ \t]*\/\/)(.*?\burl)[ \t]+(?=['"]https:\/\/www\.jitpack\.io['"])/gm,
    '$1 = ',
  );
}

const appFile = 'app/build.gradle';

export function appGradle(source: string): string {
  const kotlin =
    /^[ \t]*apply[ \t]+plugin[ \t]*:[ \t]*['"]org\.jetbrains\.kotlin\.android['"][ \t]*;?[ \t]*(?:\r?\n|$)/gm;
  if ((source.match(kotlin)?.length ?? 0) > 1) incompatible(appFile, 'duplicate Kotlin plugin');
  const result = source
    .replace(kotlin, '')
    .replace(
      /^([ \t]*(?:entryFile|reactNativeDir|hermesCommand|codegenDir|cliFile)[ \t]*=[^\n]*?)(\[[ \t]*["']node["'][ \t]*,[^\n]+?\])[ \t]*\.execute\(\s*null\s*,\s*rootDir\s*\)\.text/gm,
      '$1providers.exec { workingDir(rootDir); commandLine($2) }.standardOutput.asText.get()',
    )
    .replace(
      /^([ \t]*)(ndkVersion|namespace|signingConfig|shrinkResources|crunchPngs|useLegacyPackaging|ignoreAssetsPattern)[ \t]+(?=[^=\s])/gm,
      '$1$2 = ',
    );
  if (/^(?![ \t]*\/\/).*['"](?:org\.jetbrains\.kotlin\.android|kotlin-android)['"]/m.test(result)) {
    incompatible(appFile, 'unsupported Kotlin plugin declaration');
  }
  for (const key of ['entryFile', 'reactNativeDir', 'hermesCommand', 'codegenDir', 'cliFile']) {
    const assignments = result.match(new RegExp(`^[ \\t]*${key}[ \\t]*=.*`, 'gm'));
    if (
      assignments?.length !== 1 ||
      !/\bproviders\.exec\b/.test(assignments[0]) ||
      /\.execute\s*\(/.test(assignments[0])
    ) {
      incompatible(appFile, `expected one tracked Node lookup for ${key}`);
    }
  }
  if (result.match(/^[ \t]*namespace[ \t]*=/gm)?.length !== 1) {
    incompatible(appFile, 'expected one namespace assignment');
  }
  return result;
}

export function mainActivity(source: string): string {
  // React Native's two-argument constructor always enables Fabric.
  const delegate =
    /\bDefaultReactActivityDelegate\(\s*this\s*,\s*mainComponentName\s*(?:,\s*fabricEnabled\s*)?,?\s*\)/g;
  const active = source.replace(/^[ \t]*\/\/.*$/gm, '');
  if (
    active.match(delegate)?.length !== 1 ||
    active.match(/\bDefaultReactActivityDelegate\s*\(/g)?.length !== 1
  ) {
    incompatible('MainActivity.kt', 'expected one supported React activity delegate');
  }
  return source
    .replace(
      /^(?![ \t]*\/\/)(.*\bDefaultReactActivityDelegate\(\s*this\s*,\s*mainComponentName)\s*,\s*fabricEnabled\s*,?\s*\)/gm,
      '$1)',
    )
    .replace(
      /^[ \t]*import[ \t]+com\.facebook\.react\.defaults\.DefaultNewArchitectureEntryPoint\.fabricEnabled[ \t]*;?[ \t]*\r?\n/gm,
      '',
    )
    .replace(' with a single boolean flags [fabricEnabled]', '');
}

export function gradleProperties(properties: AndroidConfig.Properties.PropertiesItem[]) {
  const result = properties.filter(
    (entry) =>
      entry.type !== 'property' ||
      !['android.builtInKotlin', 'android.newDsl', 'expo.core.buildFromSource'].includes(entry.key),
  );
  // The Kotlin and C++ buffer bindings must be built from the same sources.
  result.push({ type: 'property', key: 'expo.core.buildFromSource', value: 'true' });
  return result;
}
