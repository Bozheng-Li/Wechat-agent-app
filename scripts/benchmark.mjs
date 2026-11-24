import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { atomicBytes } from '../backend/storage/atomic-text.mjs';
import { describeDataRoot } from '../backend/storage/data-root.mjs';

const parent = fs.realpathSync(os.tmpdir());
const directory = fs.mkdtempSync(path.join(parent, 'wechat-agent-benchmark-'));
const samples = 21;
const bytesPerFile = 4096;
const fileCount = 1000;
const payload = Buffer.alloc(bytesPerFile, 0x61);
const atomicPayload = Buffer.from('{"data":"' + 'x'.repeat(64 * 1024 - 12) + '"}\n');
assert.equal(atomicPayload.length, 64 * 1024);
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.ceil(values.length * p) - 1)];
const measure = action => { const start = performance.now(); action(); return performance.now() - start; };
const summary = values => ({
  samples: values.length,
  medianMs: Number(percentile(values, 0.5).toFixed(3)),
  p95Ms: Number(percentile(values, 0.95).toFixed(3)),
});

try {
  const scanRoot = path.join(directory, 'synthetic-data-root');
  fs.mkdirSync(scanRoot);
  for (let index = 0; index < fileCount; index++) {
    const bucket = path.join(scanRoot, `bucket-${String(Math.floor(index / 100)).padStart(2, '0')}`);
    fs.mkdirSync(bucket, { recursive: true });
    fs.writeFileSync(path.join(bucket, `record-${String(index).padStart(4, '0')}.bin`), payload);
  }

  // Warm the filesystem/code paths but do not include warmup in reported samples.
  describeDataRoot(scanRoot);
  const scan = [], scanCoverage = [];
  for (let index = 0; index < samples; index++) {
    let result;
    const elapsed = measure(() => { result = describeDataRoot(scanRoot); });
    assert(result.bytes <= fileCount * bytesPerFile);
    if (!result.truncated) assert.equal(result.bytes, fileCount * bytesPerFile);
    scan.push(elapsed);
    scanCoverage.push({ bytes: result.bytes, truncated: result.truncated });
  }

  const writeDirectory = path.join(directory, 'atomic-write');
  fs.mkdirSync(writeDirectory);
  const writesPerSample = 25;
  const write = [];
  for (let batch = 0; batch < samples; batch++) {
    const elapsed = measure(() => {
      for (let index = 0; index < writesPerSample; index++) {
        atomicBytes(path.join(writeDirectory, `state-${index % 4}.json`), atomicPayload);
      }
    });
    write.push(elapsed / writesPerSample);
  }

  console.log(JSON.stringify({
    benchmark: 'synthetic-storage-baselines',
    runAt: new Date().toISOString(),
    environment: { node: process.version, platform: process.platform, arch: process.arch, cpuCount: os.cpus().length },
    fixtures: { dataRootFiles: fileCount, dataRootBytes: fileCount * bytesPerFile, atomicJsonBytes: atomicPayload.length, atomicWritesPerBatch: writesPerSample },
    metrics: {
      describeDataRoot: { ...summary(scan), medianBytes: percentile(scanCoverage.map(sample => sample.bytes), 0.5), truncatedSamples: scanCoverage.filter(sample => sample.truncated).length,
        note: 'Warm local filesystem; includes synchronous tree size and metadata checks. Incomplete scans report their counted lower bound.' },
      atomicBytes: { ...summary(write), note: 'Per-write average over a batch; includes temporary write, fsync, and atomic rename.' },
    },
    interpretation: 'Informational baseline only; no timing threshold is used as a pass/fail assertion.',
  }, null, 2));
} finally {
  const resolved = fs.realpathSync(directory);
  assert.equal(path.dirname(resolved), parent);
  assert.match(path.basename(resolved), /^wechat-agent-benchmark-/);
  fs.rmSync(resolved, { recursive: true, force: true });
}
