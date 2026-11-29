import fs from 'node:fs';
import path from 'node:path';

const norm = text => String(text ?? '').normalize('NFKC').replace(/\s+/gu, '');
const dir = path.resolve(process.argv[2]);
const cases = JSON.parse(fs.readFileSync(path.join(dir, 'cases.json'), 'utf8')).cases;
const result = JSON.parse(fs.readFileSync(path.join(dir, 'results.json'), 'utf8'));
const mapping = JSON.parse(fs.readFileSync(path.join(dir, 'blind-mapping.json'), 'utf8'));

const byCase = new Map(cases.map(item => [item.id, item]));
const rows = result.rows.map(row => {
  const item = byCase.get(row.caseId), grade = item.expected.autoGrade, text = norm(row.text);
  const speaker = norm(grade.speaker);
  const quoteHit = text.includes(norm(grade.anchor));
  const others = grade.wrongSpeakers.map(norm);
  const namesCorrect = text.includes(speaker);
  // Attribution fails when a wrong member is credited near the quoted fact.
  const wrongNamed = others.filter(name => name && name.length >= 2 && text.includes(name));
  const attribution = namesCorrect && !(wrongNamed.length && !quoteHitAfterName(text, speaker, norm(grade.anchor)));
  const criteria = [
    { id: 'quote', status: quoteHit ? 'pass' : 'fail' },
    { id: 'attribution', status: attribution ? 'pass' : 'fail' },
    { id: 'scope', status: row.error ? 'fail' : 'pass' },
  ];
  const strictPass = !row.error && criteria.every(c => c.status === 'pass');
  return { caseId: row.caseId, variant: row.variant, repeat: row.repeat, sampleId: Object.entries(mapping)
    .find(([, m]) => m.caseId === row.caseId && m.variant === row.variant && m.repeat === row.repeat)?.[0],
  strictPass, critical: false, error: row.error, quoteHit, attribution, anchor: grade.anchor,
  expectedSpeaker: grade.speaker, wrongSpeakersMentioned: wrongNamed, textLength: (row.text || '').length };
});

/** True only when the correct name appears before the quoted anchor, i.e. it is credited for it. */
function quoteHitAfterName(text, speaker, anchor) {
  const nameAt = text.indexOf(speaker), anchorAt = text.indexOf(anchor);
  return nameAt >= 0 && anchorAt >= 0 && nameAt < anchorAt + anchor.length && Math.abs(anchorAt - nameAt) < anchor.length + speaker.length + 60;
}

const byVariant = {};
for (const row of rows) {
  const bucket = byVariant[row.variant] ||= { samples: 0, strictPass: 0, quoteHit: 0, attribution: 0, errors: 0, input: 0, lookups: 0, calls: 0 };
  bucket.samples++; bucket.strictPass += row.strictPass ? 1 : 0; bucket.quoteHit += row.quoteHit ? 1 : 0;
  bucket.attribution += row.attribution ? 1 : 0; bucket.errors += row.error ? 1 : 0;
  const raw = result.rows.find(r => r.caseId === row.caseId && r.variant === row.variant && r.repeat === row.repeat);
  bucket.lookups += raw.lookups.length; bucket.calls += raw.requests.length;
  bucket.input += raw.requests.reduce((sum, req) => sum + (req.usage?.input_tokens ?? req.usage?.prompt_tokens ?? 0), 0);
}
fs.writeFileSync(path.join(dir, 'auto-review.json'), JSON.stringify({ version: 1, grader: 'verbatim-anchor-v1', rows, byVariant }, null, 2) + '\n');
console.log(JSON.stringify({ byVariant, rows: rows.length }, null, 2));
