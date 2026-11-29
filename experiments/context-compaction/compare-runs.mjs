import fs from 'node:fs';
import path from 'node:path';
const load = dir => {
  const read = name => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  return { dir, result: read('results.json'), analysis: read('scoped-analysis.json') };
};
const [first, second] = process.argv.slice(2).map(value => load(path.resolve(value)));
const pick = ({ analysis }) => ({
  A: { strict: analysis.summary.A.strictPass, critical: analysis.summary.A.critical, fail: analysis.summary.A.failures,
    calls: analysis.summary.A.modelCalls, lookups: analysis.summary.A.lookups, input: analysis.summary.A.usage.input },
  V2: { strict: analysis.summary.V2.strictPass, critical: analysis.summary.V2.critical, fail: analysis.summary.V2.failures,
    calls: analysis.summary.V2.modelCalls, lookups: analysis.summary.V2.lookups, input: analysis.summary.V2.usage.input },
  B: { strict: analysis.summary.B.strictPass, critical: analysis.summary.B.critical, fail: analysis.summary.B.failures,
    calls: analysis.summary.B.modelCalls, lookups: analysis.summary.B.lookups, input: analysis.summary.B.usage.input },
});
const output = { first: { directory: first.dir, ...pick(first), gate: first.analysis.continuationGateMet },
  second: { directory: second.dir, ...pick(second), gate: second.analysis.continuationGateMet } };
fs.writeFileSync(path.join(second.dir, 'regression-comparison.json'), JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify(output, null, 2));