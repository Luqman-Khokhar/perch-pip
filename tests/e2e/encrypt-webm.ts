import { createCipheriv } from 'node:crypto';

/**
 * Encrypts a video-only WebM the way the WebM encryption spec describes, for ClearKey playback.
 * Our ffmpeg cannot write encrypted WebM, and Chromium does not play the encrypted MP4 it writes.
 */
const ID = {
  segment: 0x18538067,
  info: 0x1549a966,
  tracks: 0x1654ae6b,
  trackEntry: 0xae,
  cluster: 0x1f43b675,
  simpleBlock: 0xa3,
} as const;

interface Element {
  id: number;
  data: Buffer;
  /** Header and data together, for copying unchanged. */
  raw: Buffer;
}

const vintLength = (firstByte: number): number => Math.clz32(firstByte) - 23;

function* elements(buffer: Buffer): Generator<Element> {
  let offset = 0;
  while (offset < buffer.length) {
    const start = offset;
    const idLength = vintLength(buffer.readUInt8(offset));
    const id = buffer.readUIntBE(offset, idLength);
    offset += idLength;
    const sizeLength = vintLength(buffer.readUInt8(offset));
    let size = buffer.readUInt8(offset) & (0xff >> sizeLength);
    for (let i = 1; i < sizeLength; i++) size = size * 256 + buffer.readUInt8(offset + i);
    offset += sizeLength;
    yield { id, data: buffer.subarray(offset, offset + size), raw: buffer.subarray(start, offset + size) };
    offset += size;
  }
}

function element(id: number, ...content: Buffer[]): Buffer {
  const data = Buffer.concat(content);
  const idBytes = Buffer.from(id.toString(16), 'hex');
  const size = Buffer.alloc(8);
  size.writeBigUInt64BE(BigInt(data.length) | (1n << 56n));
  return Buffer.concat([idBytes, size, data]);
}

const uint = (id: number, value: number): Buffer => element(id, Buffer.from([value]));

function encryptBlock(data: Buffer, key: Buffer, counter: number): Buffer {
  const HEADER = 4;
  const iv = Buffer.alloc(16);
  iv.writeUInt32BE(counter, 4);
  const cipher = createCipheriv('aes-128-ctr', key, iv);
  const frame = cipher.update(data.subarray(HEADER));
  const encryptedFlag = Buffer.from([1]);
  return element(ID.simpleBlock, data.subarray(0, HEADER), encryptedFlag, iv.subarray(0, 8), frame);
}

export function encryptWebm(input: Buffer, keyHex: string, keyIdHex: string): Buffer {
  const key = Buffer.from(keyHex, 'hex');
  const encryption = element(
    0x6d80, // ContentEncodings
    element(
      0x6240, // ContentEncoding
      uint(0x5031, 0), // order
      uint(0x5032, 1), // scope: frame contents
      uint(0x5033, 1), // type: encryption
      element(
        0x5035, // ContentEncryption
        uint(0x47e1, 5), // AES
        element(0x47e2, Buffer.from(keyIdHex, 'hex')),
        element(0x47e7, uint(0x47e8, 1)), // CTR mode
      ),
    ),
  );

  let counter = 1;
  const output: Buffer[] = [];
  for (const top of elements(input)) {
    if (top.id !== ID.segment) {
      output.push(top.raw);
      continue;
    }
    const segment: Buffer[] = [];
    for (const child of elements(top.data)) {
      if (child.id === ID.info) segment.push(child.raw);
      if (child.id === ID.tracks) {
        const tracks = [...elements(child.data)].map((track) =>
          track.id === ID.trackEntry ? element(ID.trackEntry, track.data, encryption) : track.raw,
        );
        segment.push(element(ID.tracks, ...tracks));
      }
      if (child.id === ID.cluster) {
        const blocks = [...elements(child.data)].map((block) =>
          block.id === ID.simpleBlock ? encryptBlock(block.data, key, counter++) : block.raw,
        );
        segment.push(element(ID.cluster, ...blocks));
      }
    }
    output.push(element(ID.segment, ...segment));
  }
  return Buffer.concat(output);
}
