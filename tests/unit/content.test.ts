import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adapterFor } from '../../src/content/adapters.ts';
import type { TextNodeLike } from '../../src/content/caption-text.ts';
import { captionLines } from '../../src/content/caption-text.ts';
import type { VideoTraits } from '../../src/content/finder.ts';
import { scoreVideo } from '../../src/content/finder.ts';
import { coverage, isPlayerBox, mapBox, pictureBox } from '../../src/content/geometry.ts';
import { cleanTitle, isAutomaticSkip, isSkipLabel, tidyLabel } from '../../src/content/labels.ts';

const text = (nodeValue: string): TextNodeLike => ({ nodeName: '#text', nodeValue, childNodes: [] });
const node = (nodeName: string, ...childNodes: TextNodeLike[]): TextNodeLike => ({
  nodeName,
  nodeValue: null,
  childNodes,
});

test('captionLines keeps line breaks and drops padding', () => {
  assert.deepEqual(captionLines(node('SPAN', text('One'), node('BR'), text(' two '))), ['One', 'two']);
  assert.deepEqual(captionLines(node('DIV', node('DIV', text('A')), node('DIV', text('B')))), ['A', 'B']);
  assert.deepEqual(captionLines(node('SPAN', node('SPAN', text('Hello ')), node('SPAN', text('there')))), ['Hello there']);
  assert.deepEqual(captionLines(node('DIV', text('\u{200b} \n '))), []);
});

test('scoreVideo picks the main video over previews', () => {
  const main: VideoTraits = { area: 1280 * 720, ready: true, playing: true, muted: false, duration: 1440 };
  const preview: VideoTraits = { area: 400 * 225, ready: true, playing: true, muted: true, duration: 12 };
  assert.ok(scoreVideo(main) > scoreVideo(preview));
  assert.ok(scoreVideo({ ...main, playing: false }) > scoreVideo(preview));
  assert.equal(scoreVideo({ ...main, ready: false }), 0);
  assert.equal(scoreVideo({ ...main, area: 100 }), 0);
});

test('pictureBox letterboxes on either axis', () => {
  const box = { x: 0, y: 0, width: 200, height: 100 };
  assert.deepEqual(pictureBox(box, 1), { x: 50, y: 0, width: 100, height: 100 });
  assert.deepEqual(pictureBox(box, 4), { x: 0, y: 25, width: 200, height: 50 });
  assert.deepEqual(pictureBox(box, NaN), box);
});

test('mapBox keeps relative place', () => {
  const from = { x: 100, y: 100, width: 200, height: 100 };
  const to = { x: 0, y: 0, width: 400, height: 200 };
  assert.deepEqual(mapBox({ x: 150, y: 150, width: 100, height: 25 }, from, to), { x: 100, y: 100, width: 200, height: 50 });
});

test('coverage is the covered share of the target', () => {
  const target = { x: 0, y: 0, width: 100, height: 100 };
  assert.equal(coverage(target, target), 1);
  assert.equal(coverage({ x: 50, y: 0, width: 100, height: 100 }, target), 0.5);
  assert.equal(coverage({ x: 200, y: 0, width: 10, height: 10 }, target), 0);
});

test('isPlayerBox accepts letterboxed players, not the page', () => {
  const video = { x: 0, y: 0, width: 1280, height: 720 };
  assert.ok(isPlayerBox(video, video));
  // A vertical video centred in a wide player.
  assert.ok(isPlayerBox({ x: 0, y: 0, width: 1280, height: 720 }, { x: 437, y: 0, width: 405, height: 720 }));
  // A page as wide as the video, with content below it.
  assert.ok(!isPlayerBox({ x: 0, y: 0, width: 1280, height: 4000 }, video));
});

test('skip labels', () => {
  for (const label of ['Skip intro', 'SKIP OPENING', 'Skip Credits', 'skip the recap']) assert.ok(isSkipLabel(label), label);
  for (const label of ['Skip', 'Skip ad', 'Skip navigation', 'Skip to content', 'Intro']) assert.ok(!isSkipLabel(label), label);
  assert.ok(isAutomaticSkip('Skip intro'));
  assert.ok(!isAutomaticSkip('Skip credits'), 'credits may jump to the next episode');
  assert.equal(tidyLabel('  SKIP \n INTRO '), 'Skip intro');
});

test('cleanTitle drops counters and site names only', () => {
  assert.equal(cleanTitle('(3) Lofi beats - YouTube'), 'Lofi beats');
  assert.equal(cleanTitle('Watch Frieren - Episode 3 | Crunchyroll'), 'Frieren - Episode 3');
  assert.equal(cleanTitle('Watchmen'), 'Watchmen');
  assert.equal(cleanTitle('Mad Max'), 'Mad Max');
});

test('adapters match whole host names', () => {
  assert.equal(adapterFor('www.crunchyroll.com').canvasCaptions, true);
  assert.equal(adapterFor('static.crunchyroll.com').canvasCaptions, true);
  assert.deepEqual(adapterFor('notcrunchyroll.com'), {});
  assert.equal(adapterFor('www.netflix.com').seekThroughPage, true);
});
