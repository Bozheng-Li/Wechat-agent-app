import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve(process.argv[2]);
const merge = (files, out) => {
  const samples = [];
  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8').replace(/^\uFEFF/, ''));
    if (!Array.isArray(data.samples)) throw new Error(file + ' 缺少 samples');
    samples.push(...data.samples);
  }
  const ids = samples.map(item => item.sampleId);
  if (new Set(ids).size !== ids.length) throw new Error('样本重复');
  fs.writeFileSync(path.join(dir, out), JSON.stringify({ version: 1, samples }, null, 2) + '\n');
  console.log(JSON.stringify({ out, samples: samples.length, strictPass: samples.filter(s => s.strictPass).length, critical: samples.filter(s => s.critical).length }));
};
merge(process.argv.slice(3), 'review.json');