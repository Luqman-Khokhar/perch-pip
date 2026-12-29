import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createManifest } from '../../src/manifest.ts';
import { pickFrame } from '../../src/shared/frames.ts';
import { DEFAULT_SETTINGS, parseSettings } from '../../src/shared/settings.ts';
import { formatTime } from '../../src/shared/time.ts';

test('formatTime covers minutes, hours and bad input', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(65.9), '1:05');
  assert.equal(formatTime(3725), '1:02:05');
  assert.equal(formatTime(-3), '0:00');
  assert.equal(formatTime(NaN), '--:--');
  assert.equal(formatTime(Infinity), '--:--');
});

test('parseSettings falls back per field', () => {
  assert.deepEqual(parseSettings({}), DEFAULT_SETTINGS);
  const parsed = parseSettings({ seekStep: 7, captionSize: 'large', launcher: 'yes', autoSkip: true });
  assert.equal(parsed.seekStep, DEFAULT_SETTINGS.seekStep);
  assert.equal(parsed.captionSize, 'large');
  assert.equal(parsed.launcher, DEFAULT_SETTINGS.launcher);
  assert.equal(parsed.autoSkip, true);
});

test('pickFrame prefers an open window, then the best score', () => {
  const frame = (frameId: number, score: number, open = false) => ({ frameId, probe: { score, open } });
  assert.equal(pickFrame([]), null);
  assert.equal(pickFrame([frame(0, 0), { frameId: 1, probe: null }]), null);
  assert.equal(pickFrame([frame(0, 10), frame(4, 50), frame(7, 20)])?.frameId, 4);
  assert.equal(pickFrame([frame(0, 0, true), frame(4, 50)])?.frameId, 0);
});

test('manifest asks for all sites only as an option', () => {
  const manifest = createManifest('1.2.3');
  assert.equal(manifest.version, '1.2.3');
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'storage']);
  assert.ok(!manifest.host_permissions?.some((match) => match.startsWith('*://*/')));
  assert.ok((manifest.description ?? '').length <= 132, 'Chrome Web Store limit');
});
