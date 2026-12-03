import { readFileSync, rmSync } from 'node:fs';
import json from '@rollup/plugin-json';
import nodeResolve from '@rollup/plugin-node-resolve';
import replace from '@rollup/plugin-replace';
import terser from '@rollup/plugin-terser';
import typescript from '@rollup/plugin-typescript';
import serve from 'rollup-plugin-serve';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const dev = !!process.env.DEV;

// Production builds start from an empty dist/ so no dev sourcemaps leak into a release.
if (!dev) rmSync('dist', { recursive: true, force: true });

/** @type {import('rollup').RollupOptions} */
export default {
  input: 'src/view-assist-card.ts',
  output: {
    // Single self-contained ES module - View Assist serves it from js_modules/.
    file: 'dist/view_assist_card.js',
    format: 'es',
    sourcemap: dev,
    inlineDynamicImports: true,
  },
  plugins: [
    replace({
      preventAssignment: true,
      values: { __CARD_VERSION__: JSON.stringify(pkg.version) },
    }),
    nodeResolve({ browser: true }),
    json(),
    typescript({ noEmit: false, outDir: 'dist', sourceMap: dev, inlineSources: dev }),
    !dev &&
      terser({
        ecma: 2022,
        module: true,
        compress: { passes: 2 },
        format: { comments: false },
      }),
    dev &&
      serve({
        contentBase: 'dist',
        host: '0.0.0.0',
        port: 5000,
        headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' },
      }),
  ],
  onwarn(warning, warn) {
    // Lit ships `this` at module top-level in some helpers; harmless.
    if (warning.code === 'THIS_IS_UNDEFINED') return;
    warn(warning);
  },
};
