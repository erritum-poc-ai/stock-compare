import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import {
  appGradle,
  gradleProperties,
  mainActivity,
  projectGradle,
} from '../../apps/client/plugins/android-templates.ts';

// Read the installed SDK's actual inputs so an upgrade also upgrades the fixtures.
const archive = 'apps/client/node_modules/expo/template.tgz';
function template(file: string) {
  return execFileSync('tar', ['-xOf', archive, 'package/android/' + file], { encoding: 'utf8' });
}
const project = template('build.gradle');
const app = template('app/build.gradle');
const activity = template('app/src/main/java/com/helloworld/MainActivity.kt');

it.each(['original', 'reformatted'])('migrates the %s Expo template exactly once', (variant) => {
  const format = (input: string) =>
    variant === 'original'
      ? input
      : input
          .replaceAll('\n', '\r\n')
          .replaceAll('    ', '\t')
          .replace('plugin:', 'plugin :')
          .replaceAll('["node",', "['node',")
          .replace('url ', 'url  ');
  const root = projectGradle(format(project));
  expect(root).toContain("url = 'https://www.jitpack.io'");
  expect(projectGradle(root)).toBe(root);
  const result = appGradle(format(app) + '\n// user code\ndef keep = "untouched"\n');
  expect(result).not.toContain('org.jetbrains.kotlin.android');
  expect(result).not.toContain('.execute(');
  expect(result.match(/providers\.exec/g)).toHaveLength(5);
  expect(result).toContain('namespace = ');
  expect(result).toContain('signingConfig = signingConfigs.debug');
  expect(result).toContain('// user code\ndef keep = "untouched"');
  expect(appGradle(result)).toBe(result);
  const migrated = mainActivity(format(activity));
  expect(migrated).not.toContain('fabricEnabled');
  expect(migrated).toMatch(/DefaultReactActivityDelegate\(\s*this,\s*mainComponentName\)/);
  expect(mainActivity(migrated)).toBe(migrated);
});

it('rejects missing or ambiguous targets before Gradle runs', () => {
  expect(() => projectGradle(project.replace('jitpack.io', 'other.example'))).toThrow(
    /Expo .*build.gradle.*JitPack.*retire/,
  );
  expect(() => projectGradle(project + project)).toThrow(/JitPack/);
  expect(() => appGradle(app.replace('.execute(', '.run('))).toThrow(
    /app\/build.gradle.*entryFile/,
  );
  expect(() => appGradle(app + '\nnamespace "example"')).toThrow(/namespace/);
  expect(() => appGradle(app + '\napply plugin: "org.jetbrains.kotlin.android"')).toThrow(
    /duplicate Kotlin/,
  );
  expect(() => mainActivity(activity.replace('mainComponentName,', 'otherName,'))).toThrow(
    /MainActivity.kt/,
  );
  expect(() => mainActivity(activity + activity)).toThrow(/delegate/);
});

it('keeps a single source-build setting and preserves unrelated Gradle properties', () => {
  const property = (key: string, value: string) => ({ type: 'property' as const, key, value });
  const keep = property('android.useAndroidX', 'true');
  const source = property('expo.core.buildFromSource', 'true');
  const result = gradleProperties([
    keep,
    property('android.builtInKotlin', 'false'),
    property('android.newDsl', 'false'),
    source,
    source,
  ]);
  expect(result).toEqual([keep, source]);
  expect(gradleProperties(result)).toEqual(result);
});
