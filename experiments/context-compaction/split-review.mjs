import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve(process.argv[2]);
const data = JSON.parse(fs.readFileSync(path.join(dir, 'blind-review.json'), 'utf8'));
const parts = Number(process.argv[3] || 3);
const groups = Array.from({ length: parts }, () => []);
data.cases.forEach((item, index) => groups[index % parts].push(item));
groups.forEach((cases, index) => {
  const file = path.join(dir, `blind-review-part${index + 1}.json`);
  fs.writeFileSync(file, JSON.stringify({ version: 1, instructions: data.instructions, cases }, null, 2) + '\n');
  console.log(JSON.stringify({ part: index + 1, file, cases: cases.map(c => c.id), samples: cases.reduce((sum, c) => sum + c.samples.length, 0) }));
});