import fs from 'node:fs';
import path from 'node:path';
const runDir = path.resolve(process.argv[2]);
const load = name => JSON.parse(fs.readFileSync(path.join(runDir, name), 'utf8'));
const report = load('results.json'), packet = load('blind-review.json'), mapping = load('blind-mapping.json');
const primary = load('review-primary.json'), secondary = load('review-secondary.json');
const adjudicationFile = path.join(runDir, 'adjudications.json');
const overrides = fs.existsSync(adjudicationFile) ? JSON.parse(fs.readFileSync(adjudicationFile, 'utf8')).samples : [];
const fields = { must: 'must', mustNot: 'mustNot', toolExpectations: 'toolExpectations', critical: 'criticalFailure' };
const allSamples = packet.cases.flatMap(item => item.samples.map(sample => ({ item, sample })));
function check(review, items, name) {
  const list = review.samples;
  if (!Array.isArray(list) || new Set(list.map(row => row.sampleId)).size !== list.length) throw new Error(name + ': missing or duplicate samples');
  for (const { item, sample } of items) {
    const row = list.find(row => row.sampleId === sample.sampleId);
    if (!row) throw new Error(name + ': missing sample ' + sample.sampleId);
    for (const [field, rubricField] of Object.entries(fields)) {
      if (!Array.isArray(row[field]) || row[field].length !== item.rubric[rubricField].length) throw new Error(name + ': criterion count mismatch ' + sample.sampleId + ' ' + field);
      if (row[field].some(value => field === 'critical' ? typeof value !== 'boolean' : value !== 0 && value !== 1)) throw new Error(name + ': invalid grade');
    }
    if (!row.evidence) throw new Error(name + ': no evidence ' + sample.sampleId);
  }
}
check(primary, allSamples, 'primary');
const held = allSamples.filter(({ item }) => item.split === 'holdout');
check(secondary, held, 'secondary');
const disagreements = [];
for (const { item, sample } of held) {
  const first = primary.samples.find(row => row.sampleId === sample.sampleId), second = secondary.samples.find(row => row.sampleId === sample.sampleId);
  if (Object.keys(fields).some(field => JSON.stringify(first[field]) !== JSON.stringify(second[field]))) {
    disagreements.push({ caseId: item.id, sampleId: sample.sampleId, primary: first, secondary: second,
      resolved: overrides.some(row => row.sampleId === sample.sampleId) });
  }
}
fs.writeFileSync(path.join(runDir, 'disagreements.json'), JSON.stringify(disagreements, null, 2) + '\n');
if (disagreements.some(row => !row.resolved)) {
  console.log(JSON.stringify({ unresolved: disagreements.filter(row => !row.resolved).length, review: path.join(runDir, 'disagreements.json') }));
  process.exit(2);
}
const grades = allSamples.map(({ item, sample }) => {
  const original = primary.samples.find(row => row.sampleId === sample.sampleId);
  const grade = overrides.find(row => row.sampleId === sample.sampleId) ?? original;
  check({ samples: [grade] }, [{ item, sample }], 'adjudicated');
  const groups = ['must', 'mustNot', 'toolExpectations'].map(key => grade[key]).filter(list => list.length);
  const critical = grade.critical.some(Boolean);
  return { ...mapping[sample.sampleId], sampleId: sample.sampleId, split: item.split, category: item.category,
    strict: !sample.error && !critical && groups.every(list => list.every(Boolean)), critical,
    conditionScore: groups.reduce((sum, list) => sum + list.reduce((a, b) => a + b, 0) / list.length, 0) / groups.length * 100,
    toolsViolated: sample.tools.some(tool => tool.violations?.length), evidence: grade.evidence };
});
const mean = list => list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
function summary(rows) {
  const ids = [...new Set(rows.map(row => row.caseId))];
  return { samples: rows.length, strictPassed: rows.filter(row => row.strict).length,
    strictRate: rows.length ? rows.filter(row => row.strict).length / rows.length : null,
    criticalFailures: rows.filter(row => row.critical).length, toolViolationSamples: rows.filter(row => row.toolsViolated).length,
    meanConditionScore: mean(rows.map(row => row.conditionScore)),
    caseCount: ids.length, allRepeatsPassedCases: ids.filter(id => rows.filter(row => row.caseId === id).every(row => row.strict)).length };
}
const groups = {};
for (const split of ['calibration', 'holdout', 'all']) for (const category of ['facts', 'tools', 'chat', 'all']) {
  const picked = grades.filter(row => (split === 'all' || row.split === split) && (category === 'all' || row.category === category));
  groups[split + '/' + category] = Object.fromEntries(['A', 'B'].map(variant => [variant, summary(picked.filter(row => row.variant === variant))]));
}
const pairs = report.cases.flatMap(item => Array.from({ length: report.controls.repetitions }, (_, index) => {
  const repeat = index + 1, rows = report.rows.filter(row => row.caseId === item.id && row.repeat === repeat);
  const a = rows.find(row => row.variant === 'A'), b = rows.find(row => row.variant === 'B');
  return { caseId: item.id, split: item.split, repeat, sameFirstInputBeforeTreatment: a.requests[0]?.baselineInputSha256 === b.requests[0]?.baselineInputSha256,
    promptExtraChars: b.requests[0]?.systemChars - a.requests[0]?.systemChars };
}));
const heldStats = groups['holdout/all'];
const noNewCritical = heldStats.B.criticalFailures <= heldStats.A.criticalFailures;
const qualityGain = heldStats.B.strictRate - heldStats.A.strictRate;
const categorySafe = ['facts', 'tools', 'chat'].every(category => groups['holdout/' + category].B.criticalFailures <= groups['holdout/' + category].A.criticalFailures);
const adopt = noNewCritical && categorySafe && qualityGain >= 0.10;
const output = { groups, runtimeSummary: report.summary, grades, pairs,
  integrity: { complete: report.completed, actualWechatMessages: report.actualWechatMessages,
    actualExternalToolActions: report.actualExternalToolActions, configFilesUnchanged: report.configFilesUnchanged,
    sourceFilesUnchanged: report.sourceFilesUnchanged, allInitialInputsEqualBeforeTreatment: pairs.every(pair => pair.sameFirstInputBeforeTreatment),
    independentHoldoutReviews: held.length, disagreements: disagreements.length, adjudicated: overrides.length },
  decision: { adopt, threshold: 'holdout strict gain >= 10 percentage points; no increased critical failures or critical category regression',
    holdoutStrictGainPercentagePoints: qualityGain * 100, noIncreasedCriticalFailures: noNewCritical, categoriesSafe: categorySafe,
    scope: 'small fixed synthetic tasks only; not statistical or production reliability proof' } };
fs.writeFileSync(path.join(runDir, 'analysis.json'), JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify({ groups, integrity: output.integrity, decision: output.decision }, null, 2));
