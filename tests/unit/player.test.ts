import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { KeyPress } from '../../src/player/keys.ts';
import { commandFor } from '../../src/player/keys.ts';
import { LineLog } from '../../src/player/line-log.ts';
import { bufferedEnd, fractionAt, stepRate, timelineOf } from '../../src/player/timeline.ts';

const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...extra,
});

const ranges = (...list: [number, number][]): TimeRanges => ({
  length: list.length,
  start: (i) => list[i]?.[0] ?? NaN,
  end: (i) => list[i]?.[1] ?? NaN,
});

test('keys map to commands and respect the seek step', () => {
  assert.deepEqual(commandFor(press(' '), 10), { do: 'play' });
  assert.deepEqual(commandFor(press('ArrowLeft'), 5), { do: 'seek', by: -5 });
  assert.deepEqual(commandFor(press('ArrowRight'), 30), { do: 'seek', by: 30 });
  assert.deepEqual(commandFor(press('7'), 10), { do: 'jump', to: 0.7 });
  assert.deepEqual(commandFor(press('M'), 10), { do: 'mute' });
  assert.equal(commandFor(press('q'), 10), null);
});

test('browser shortcuts pass through', () => {
  assert.equal(commandFor(press('c', { ctrlKey: true }), 10), null);
  assert.equal(commandFor(press('p', { altKey: true }), 10), null);
  assert.equal(commandFor(press('m', { metaKey: true }), 10), null);
  assert.equal(commandFor(press('r', { ctrlKey: true }), 10), null);
});

/** Lines at 10, 14 and 20 seconds. */
function threeLines(): LineLog {
  const log = new LineLog();
  log.add(10, 'First');
  log.add(14, 'Second');
  log.add(20, 'Third');
  return log;
}

test('replay starts a little before the last line, a second press goes one further', () => {
  const log = threeLines();
  assert.equal(log.replayFrom(23), 19.6);
  assert.equal(log.replayFrom(19.6), 13.6);
  assert.equal(log.replayFrom(13.6), 9.6);
  assert.equal(log.replayFrom(9.6), null);
  // The third line has only just appeared, so the one before it was missed.
  assert.equal(log.replayFrom(20.5), 13.6);
});

test('replay gives up when there was no line for a while', () => {
  assert.equal(new LineLog().replayFrom(50), null);
  assert.equal(threeLines().replayFrom(49), 19.6);
  assert.equal(threeLines().replayFrom(51), null);
});

test('seeking into a known line keeps its earliest start', () => {
  const log = threeLines();
  log.add(16, 'Second');
  assert.equal(log.replayFrom(17.5), 13.6);
  log.add(31, 'Fourth');
  log.add(29, 'Fourth');
  assert.equal(log.replayFrom(33), 28.6);
});

test('a line that grows word by word counts once', () => {
  const log = new LineLog();
  log.add(5, 'so');
  log.add(5.4, 'so what');
  log.add(6.1, 'so what now');
  assert.equal(log.replayFrom(8), 4.6);
});

test('a replay near the start stays at zero', () => {
  const log = new LineLog();
  log.add(0.1, 'Hello');
  assert.equal(log.replayFrom(3), 0);
});

test('timeline handles files, live windows and unknown lengths', () => {
  const media = { currentTime: 0, buffered: ranges() };
  assert.deepEqual(timelineOf({ ...media, duration: 90, seekable: ranges([0, 90]) }), { start: 0, end: 90, live: false });
  assert.deepEqual(timelineOf({ ...media, duration: Infinity, seekable: ranges([100, 160]) }), { start: 100, end: 160, live: true });
  assert.deepEqual(timelineOf({ ...media, duration: NaN, seekable: ranges() }), { start: 0, end: 0, live: false });
});

test('fractionAt stays within 0 and 1', () => {
  const timeline = { start: 100, end: 200, live: true };
  assert.equal(fractionAt(150, timeline), 0.5);
  assert.equal(fractionAt(50, timeline), 0);
  assert.equal(fractionAt(500, timeline), 1);
  assert.equal(fractionAt(5, { start: 0, end: 0, live: false }), 0);
});

test('bufferedEnd uses the range playback is in', () => {
  const media = { duration: 100, seekable: ranges() };
  assert.equal(bufferedEnd({ ...media, currentTime: 32, buffered: ranges([0, 10], [30, 45]) }), 45);
  assert.equal(bufferedEnd({ ...media, currentTime: 20, buffered: ranges([0, 10], [30, 45]) }), 20);
});

test('stepRate walks the presets and stops at both ends', () => {
  assert.equal(stepRate(1, 1), 1.25);
  assert.equal(stepRate(1, -1), 0.75);
  assert.equal(stepRate(1.1, 1), 1.25);
  assert.equal(stepRate(2, 1), 2);
  assert.equal(stepRate(0.5, -1), 0.5);
  assert.equal(stepRate(3, -1), 2);
});
