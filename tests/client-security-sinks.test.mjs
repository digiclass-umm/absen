import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../gas/Client.js.html', import.meta.url), 'utf8');

test('attendance QR is rendered with SVG DOM nodes, not an HTML string sink', () => {
  assert.match(source, /function renderQrSvg\(payload\)[\s\S]*?document\.createElementNS/);
  assert.match(source, /qr\.appendChild\(renderQrSvg\(payload\)\)/);
  assert.doesNotMatch(source, /\b(?:innerHTML|outerHTML)\s*=/);
  assert.doesNotMatch(source, /insertAdjacentHTML|document\.write|\beval\s*\(/);
});
