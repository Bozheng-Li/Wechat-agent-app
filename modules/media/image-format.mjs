import { inflateSync } from 'node:zlib';
import { MEDIA_LIBRARY_LIMITS } from "./limits.mjs";
import { error } from "./validation.mjs";

export const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value >>> 0;
});

export function crc32(data) {
  let value = 0xffffffff;
  for (const byte of data) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

export function dimensions(width, height) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 8192 ||
    height > 8192 ||
    width * height > 40000000
  )
    throw error('ASSET_DIMENSIONS_INVALID', '图片尺寸无效或过大，最多 8192 像素、4000 万像素');
  return { width, height };
}

const PNG_COLORS = { 0: [1, [1, 2, 4, 8, 16]], 2: [3, [8, 16]], 3: [1, [1, 2, 4, 8]], 4: [2, [8, 16]], 6: [4, [8, 16]] };
const PNG_ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
function validatePngRaster(data, compressed, width, height) {
  const depth = data[24], color = data[25], interlace = data[28];
  const [channels, depths] = PNG_COLORS[color] ?? [];
  const invalid = () => error('ASSET_IMAGE_INVALID', 'PNG 图片数据损坏');
  if (!depths?.includes(depth) || data[26] !== 0 || data[27] !== 0 || interlace > 1) throw invalid();
  const passes = interlace ? PNG_ADAM7 : [[0, 0, 1, 1]];
  const scanlines = passes.map(([x, y, dx, dy]) => {
    const columns = Math.ceil((width - x) / dx), rows = Math.ceil((height - y) / dy);
    return { rows: columns > 0 ? rows : 0, stride: 1 + Math.ceil(columns * channels * depth / 8) };
  });
  const size = scanlines.reduce((sum, { rows, stride }) => sum + rows * stride, 0);
  let raster;
  try {
    const { buffer, engine } = inflateSync(compressed, { maxOutputLength: size, info: true });
    if (engine.bytesWritten === compressed.length) raster = buffer;
  } catch { /* Invalid or oversized PNG raster. */ }
  if (raster?.length !== size) throw invalid();
  let offset = 0;
  for (const { rows, stride } of scanlines) for (let row = 0; row < rows; row++, offset += stride)
    if (raster[offset] > 4) throw invalid();
}

const MAX_WEBP_FRAMES = 4096;
const MAX_WEBP_CHUNKS = 65536;
const invalidWebp = () => error('ASSET_IMAGE_INVALID', 'WebP 图片数据损坏或不完整');
const webpImageChunk = type => type === 'VP8 ' || type === 'VP8L';

// Shared across top-level and per-frame chunk walks; nested containers must not
// reset the work budget for every frame.
function* webpChunks(data, start, end, budget) {
  for (let offset = start; offset < end;) {
    if (--budget.remaining < 0 || offset + 8 > end) throw invalidWebp();
    const size = data.readUInt32LE(offset + 4), start = offset + 8, endOfPayload = start + size;
    const paddedEnd = endOfPayload + (size & 1);
    if (paddedEnd > end) throw invalidWebp();
    yield { type: data.toString('latin1', offset, offset + 4), size, start, end: endOfPayload };
    offset = paddedEnd;
  }
}

function webpImageSize(data, { type, size, start }) {
  if (type === 'VP8 ') {
    // Check the chunk before reading the tag: bytes in padding or the next
    // chunk are not part of this frame's ten-byte keyframe header.
    if (size <= 10) throw invalidWebp();
    const tag = data.readUIntLE(start, 3);
    const partition = tag >>> 5;
    if ((tag & 1) !== 0 || ((tag >>> 1) & 0x07) > 3 ||
        data[start + 3] !== 0x9d || data[start + 4] !== 0x01 || data[start + 5] !== 0x2a)
      throw invalidWebp();
    // The ten-byte keyframe header is not image data. The first compressed
    // partition must be nonempty and fit entirely in this chunk.
    if (!partition || partition > size - 10) throw invalidWebp();
    return dimensions(data.readUInt16LE(start + 6) & 0x3fff, data.readUInt16LE(start + 8) & 0x3fff);
  }
  if (type === 'VP8L' && size > 5 && data[start] === 0x2f) {
    const bits = data.readUInt32LE(start + 1);
    if ((bits >>> 29) === 0) return dimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
  }
  throw invalidWebp();
}

function webpAnimationFrame(data, chunk, canvas, budget) {
  if (chunk.size < 16) throw invalidWebp();
  const x = 2 * data.readUIntLE(chunk.start, 3), y = 2 * data.readUIntLE(chunk.start + 3, 3);
  const width = data.readUIntLE(chunk.start + 6, 3) + 1, height = data.readUIntLE(chunk.start + 9, 3) + 1;
  if (x + width > canvas.width || y + height > canvas.height) throw invalidWebp();
  // The format allows only one subchunk level. Reject another frame/container
  // header here rather than traversing it recursively.
  let image;
  for (const part of webpChunks(data, chunk.start + 16, chunk.end, budget)) {
    if (['ANMF', 'ANIM', 'VP8X'].includes(part.type)) throw invalidWebp();
    if (!webpImageChunk(part.type)) continue;
    if (image) throw invalidWebp();
    image = webpImageSize(data, part);
  }
  if (!image || image.width !== width || image.height !== height) throw invalidWebp();
}

function inspectWebp(data) {
  const budget = { remaining: MAX_WEBP_CHUNKS };
  const chunks = webpChunks(data, 12, data.length, budget), first = chunks.next().value;
  if (!first) throw invalidWebp();
  let canvas, animated = false, animationHeader = false, frames = 0, image;
  if (first.type === 'VP8X') {
    if (first.size !== 10 || (data[first.start] & 0xc1) !== 0) throw invalidWebp();
    canvas = dimensions(data.readUIntLE(first.start + 4, 3) + 1, data.readUIntLE(first.start + 7, 3) + 1);
    animated = (data[first.start] & 0x02) !== 0;
  } else {
    image = webpImageSize(data, first);
  }
  for (const chunk of chunks) {
    if (chunk.type === 'VP8X') throw invalidWebp();
    if (chunk.type === 'ANIM') {
      if (!animated || animationHeader || chunk.size !== 6) throw invalidWebp();
      animationHeader = true;
    } else if (chunk.type === 'ANMF') {
      if (!animationHeader || ++frames > MAX_WEBP_FRAMES) throw invalidWebp();
      webpAnimationFrame(data, chunk, canvas, budget);
    } else if (webpImageChunk(chunk.type)) {
      if (animated || image) throw invalidWebp();
      image = webpImageSize(data, chunk);
    }
  }
  // VP8X only describes a canvas. Require a static frame or validate every
  // animation frame; a valid first frame must not hide a malformed later one.
  if (animated ? !frames : !image || (canvas && (canvas.width !== image.width || canvas.height !== image.height))) throw invalidWebp();
  return canvas || image;
}

/** Check raster structure and bounded image sizes without evaluating contents. */
export function inspectAssetImage(data, { maxBytes = MEDIA_LIBRARY_LIMITS.imageBytes } = {}) {
  if (!Buffer.isBuffer(data) || !data.length || data.length > maxBytes)
    throw error('ASSET_TOO_LARGE', `单张图片最多 ${maxBytes / 1024 / 1024} MiB`);
  if (
    data.length >= 33 &&
    data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    data.toString('ascii', 12, 16) === 'IHDR'
  ) {
    let offset = 8, ended = false;
    let compressed, compressedLength = 0, packed = false;
    while (offset + 12 <= data.length) {
      const size = data.readUInt32BE(offset),
        end = offset + 12 + size;
      if (end > data.length || crc32(data.subarray(offset + 4, end - 4)) !== data.readUInt32BE(end - 4))
        throw error('ASSET_IMAGE_INVALID', 'PNG 图片数据损坏');
      const type = data.toString('ascii', offset + 4, offset + 8);
      if (type === 'IDAT' && size > 0) {
        const chunk = data.subarray(offset + 8, end - 4);
        if (!compressed) compressed = chunk;
        else {
          if (!packed) {
            // A PNG can split its raster across many tiny chunks. Store their
            // combined bytes instead of keeping a Buffer view for each chunk.
            const contiguous = Buffer.allocUnsafe(data.length);
            compressed.copy(contiguous); compressed = contiguous; packed = true;
          }
          chunk.copy(compressed, compressedLength);
        }
        compressedLength += size;
      }
      if (type === 'IEND') {
        ended = size === 0 && end === data.length;
        break;
      }
      offset = end;
    }
    if (!ended || !compressed || data.readUInt32BE(8) !== 13) throw error('ASSET_IMAGE_INVALID', 'PNG 图片不完整');
    const size = dimensions(data.readUInt32BE(16), data.readUInt32BE(20));
    validatePngRaster(data, compressed.subarray(0, compressedLength), size.width, size.height);
    return { mediaType: 'image/png', extension: 'png', ...size };
  }
  if (data.length >= 14 && /^(GIF87a|GIF89a)$/.test(data.toString('ascii', 0, 6)) && data.at(-1) === 0x3b)
    return { mediaType: 'image/gif', extension: 'gif', ...dimensions(data.readUInt16LE(6), data.readUInt16LE(8)) };
  if (data.length >= 12 && data[0] === 0xff && data[1] === 0xd8 && data.at(-2) === 0xff && data.at(-1) === 0xd9) {
    let offset = 2;
    while (offset + 4 <= data.length) {
      if (data[offset++] !== 0xff) break;
      while (data[offset] === 0xff) offset++;
      const marker = data[offset++];
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > data.length) break;
      const length = data.readUInt16BE(offset);
      if (length < 2 || offset + length > data.length) break;
      if (
        [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) &&
        length >= 8
      )
        return {
          mediaType: 'image/jpeg',
          extension: 'jpg',
          ...dimensions(data.readUInt16BE(offset + 5), data.readUInt16BE(offset + 3)),
        };
      offset += length;
    }
    throw error('ASSET_IMAGE_INVALID', 'JPEG 图片的尺寸信息无效');
  }
  if (data.length >= 20 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP' &&
      data.readUInt32LE(4) + 8 === data.length) return { mediaType: 'image/webp', extension: 'webp', ...inspectWebp(data) };
  throw error('ASSET_IMAGE_INVALID', '只支持有效的 PNG、JPEG、GIF 和 WebP 图片');
}
