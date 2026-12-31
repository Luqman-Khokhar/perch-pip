import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { encryptWebm } from './encrypt-webm.ts';

export const MEDIA_DIR = 'tests/e2e/media';
/** Also written out in site/watch.js, which plays the clip. */
const CLEARKEY_ID = '00112233445566778899aabbccddeeff';
const CLEARKEY = '000102030405060708090a0b0c0d0e0f';

const PICTURE = ['-f', 'lavfi', '-i', 'testsrc2=size=960x540:rate=24'];
const SOUND = ['-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=48000'];
const VP9 = ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '600k', '-g', '48'];

/** Makes the test clips once. Nothing is downloaded and nothing is checked in. */
export default function createMedia(): void {
  mkdirSync(MEDIA_DIR, { recursive: true });
  const make = (name: string, args: string[]): void => {
    const path = `${MEDIA_DIR}/${name}`;
    if (!existsSync(path)) execFileSync('ffmpeg', ['-v', 'error', ...args, path]);
  };
  make('clip.mp4', [
    ...PICTURE, ...SOUND, '-t', '90', ...VP9, '-c:a', 'libopus',
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
  ]);
  make('clear.webm', [...PICTURE, '-t', '90', ...VP9]);

  // ClearKey takes the same path through Chrome as the DRM on streaming sites, with a public key.
  const encrypted = `${MEDIA_DIR}/drm.webm`;
  if (!existsSync(encrypted)) {
    writeFileSync(encrypted, encryptWebm(readFileSync(`${MEDIA_DIR}/clear.webm`), CLEARKEY, CLEARKEY_ID));
  }
}
