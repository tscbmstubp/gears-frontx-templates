/// <reference types="node" />
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vitest/config';
import { defineMfeProject } from '../../vitest.mfe.base';

const here = path.dirname(fileURLToPath(import.meta.url));

// Vitest resolves the telemetry package's `development` export, whose client behaves
// differently (it always takes reports). TELEMETRY_BUILD=production runs the shipped build.
const production = process.env.TELEMETRY_BUILD === 'production';

export default mergeConfig(
  defineMfeProject(here),
  defineConfig({
    resolve: {
      alias: production
        ? [
            {
              find: /^@gears-frontx\/telemetry$/,
              replacement: path.resolve(here, '../../../node_modules/@gears-frontx/telemetry/dist/index.js'),
            },
          ]
        : [],
    },
  }),
);
