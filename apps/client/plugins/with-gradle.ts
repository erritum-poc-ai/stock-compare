import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type ConfigPlugin, withDangerousMod } from 'expo/config-plugins';

// Expo SDK 58 regenerates the Android wrapper on clean prebuilds. Leave newer templates alone.
const checksum = 'b2e9488498a2495d12f499d55c9a16fc48b1961ef051d384e13276e333de9f9b';

const withGradle: ConfigPlugin = (config) => {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const root = mod.modRequest.platformProjectRoot;
      const file = join(root, 'gradle', 'wrapper', 'gradle-wrapper.properties');
      const properties = await readFile(file, 'utf8');
      const template = /^distributionUrl=.*\/gradle-9\.4\.1-bin\.zip$/m;
      if (template.test(properties)) {
        const updated = properties
          .replace(/^distributionSha256Sum=.*\r?\n?/m, '')
          .replace(template, (url) => url.replace('9.4.1-bin.zip', '9.9.4-bin.zip'));
        await writeFile(file, `${updated.trimEnd()}\ndistributionSha256Sum=${checksum}\n`);
      }
      return mod;
    },
  ]);
};

export default withGradle;
