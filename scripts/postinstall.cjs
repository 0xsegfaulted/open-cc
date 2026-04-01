#!/usr/bin/env node
// Recreate shims in node_modules that get wiped by bun install

const fs = require('fs');
const path = require('path');

const nodeModules = path.join(__dirname, '..', 'node_modules');

// 1. bun:bundle -> node_modules/bundle/
const bundleDir = path.join(nodeModules, 'bundle');
fs.mkdirSync(bundleDir, { recursive: true });
fs.writeFileSync(path.join(bundleDir, 'package.json'), JSON.stringify({
  name: 'bundle', version: '1.0.0', type: 'module', main: 'index.js',
  exports: { '.': './index.js' }
}));
fs.writeFileSync(path.join(bundleDir, 'index.js'),
  'export function feature(_name) { return false; }\n');

console.log('[postinstall] Created node_modules/bundle/ shim');
