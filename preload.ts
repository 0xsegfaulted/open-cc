import { plugin } from 'bun';

// Provide MACRO global (normally injected at build time)
(globalThis as any).MACRO = {
  VERSION: '1.0.75',
  BUILD_DATE: new Date().toISOString(),
  COMMIT: 'dev',
};

// Fix: Bun always uses jsxDEV (dev JSX transform) at runtime, but React 19
// sets jsxDEV = undefined in production mode. Patch it to use the production
// jsx function instead, so JSX works regardless of NODE_ENV.
try {
  const devRuntime = require('react/jsx-dev-runtime');
  if (!devRuntime.jsxDEV) {
    const prodRuntime = require('react/jsx-runtime');
    devRuntime.jsxDEV = prodRuntime.jsx;
  }
} catch {}

plugin({
  name: 'bun-bundle-shim',
  setup(build) {
    build.onResolve({ filter: /^bun:bundle$/ }, (args) => {
      return {
        path: 'bun:bundle',
        namespace: 'bun-bundle-shim',
      };
    });

    build.onLoad({ filter: /.*/, namespace: 'bun-bundle-shim' }, () => {
      return {
        contents: `
          export function feature(name) { return false; }
        `,
        loader: 'js',
      };
    });
  },
});
