#!/usr/bin/env node

/**
 * Cross-platform build directory cleaner
 */

const fs = require('fs');
const path = require('path');

const buildDir = path.join(__dirname, '..', '.scaffold', 'build');

console.log('Cleaning build directory:', buildDir);

if (fs.existsSync(buildDir)) {
  // Remove recursively
  fs.rmSync(buildDir, { recursive: true, force: true });
  console.log('✓ Build directory cleaned');
} else {
  console.log('✓ Build directory does not exist (already clean)');
}
