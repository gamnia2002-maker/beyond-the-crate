import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { dictionary } from '../js/i18n.js';

const source = readFileSync(process.argv[2] ?? new URL('../../cargo-inspection-3d-copy/btc-v13-copy-draft.md', import.meta.url), 'utf8');
const start = source.indexOf('\nA. 現場取證清單');
const end = source.indexOf('\nF. 工程資料串接');
assert(start >= 0 && end > start, 'Expected sections A through E');
const copy = source.slice(start, end);
const pair = (zh, en) => ({ zh, en });
const required = (value, label) => {
  assert(value, `Missing ${label}`);
  return value;
};
const parts = (body, marker) => {
  const segments = body.split(marker);
  return Array.from({ length: (segments.length - 1) / 2 }, (_, i) => segments.slice(2 * i + 1, 2 * i + 3));
};
const sections = Object.fromEntries(parts(copy, /^([A-E]\.\d*) [^\n]*$/gm));
const table = body => Object.fromEntries([...body.matchAll(/^([a-z][a-zA-Z0-9]*)\t([^\n\t]+)\t([^\n\t]+)$/gm)]
  .map(([, id, zh, en]) => [id, pair(zh, en)]));
function bilingual(body, zhLabel = '中文(?:：| zh)', enLabel = 'English(?::| en)') {
  const match = required(body.trim().match(new RegExp(`^${zhLabel}[ \\n]*([\\s\\S]+?)\\n+${enLabel}[ \\n]*([\\s\\S]+)$`)), body.trim().slice(0, 70));
  return pair(match[1].trim(), match[2].trim());
}
const fieldBlocks = body => Object.fromEntries(parts(body, /^(?:欄位|摘要說明) ID：(\w+)[ \t]*$/gm)
  .map(([id, value]) => [id, bilingual(value.split(/\n(?:工程注意|POD 整合規則|列印時應)/)[0])]));
const title = body => bilingual(body.trim().split(/\n\n(?:中文說明|中文操作提示|拍攝目的)/)[0], '中文標題：', 'English title:');
const related = body => [...required(body.match(/^關聯(?:取證清單| ID)：(.+)$/m), 'related checklist IDs')[1].matchAll(/EV\d{2}/g)].map(([id]) => id);
const statusBody = sections['A.2'].split('狀態使用提醒');
const statuses = parts(statusBody[0], /^(normal|abnormal|pending|notApplicable)$/gm)
  .map(([id, body]) => ({ id, label: table(statusBody[0])[id], description: bilingual(body) }));
const groups = [];
const checklist = [];
for (const section of ['A.3', 'A.4', 'A.5']) {
  const [group, ...items] = sections[section].split(/\n(?=EV\d{2}\n)/);
  const [, id, body] = required(group.match(/群組 ID：(\w+)\n([\s\S]+)/), section);
  const [heading, description] = body.trim().split(/\n\n(?=中文說明)/);
  groups.push({ id, title: title(heading), description: bilingual(description, '中文說明：', 'English description:') });
  for (const item of items) {
    const [ev, content] = [item.slice(0, 4), item.slice(4).split(/\n預設狀態/)[0]];
    const [name, instruction] = content.trim().split(/\n\n(?=中文操作提示)/);
    checklist.push({ id: ev, groupId: id, title: title(name), instruction: bilingual(instruction, '中文操作提示：', 'English instruction:'), defaultStatus: 'pending' });
  }
}
const photoGuides = parts(copy, /^B\.[2-5] (PHOTO\d{2})$/gm).map(([id, body]) => {
  body = body.split(/^C\. /m)[0];
  const markers = /^(?:拍攝目的|拍攝方式|現場注意事項) (purpose|instructions|precautions)$/gm;
  const fields = Object.fromEntries(parts(body.split(/^關聯取證清單/m)[0], markers).map(([key, value]) => [key, bilingual(value)]));
  return { id, title: title(body), ...fields, relatedChecklistIds: related(body), image: `assets/photo-guides/${id}.jpg` };
});
const hotspotEvidence = Object.entries(sections).filter(([id]) => /^C\.[2-8]$/.test(id)).flatMap(([, section]) =>
  parts(section, /^([A-G]\d{2}) (?=\S)/gm).map(([hotspotId, body]) => {
    const [heading, rest] = body.trim().split(/\n\n(?=必拍角度)/);
    const [zh, en] = heading.split(/\n\nEnglish title: /);
    const fields = Object.fromEntries(parts(rest, /^(?:必拍角度|必留證物|數據示意提醒) (photoAngles|evidenceToRetain|simulationNotice)$/gm)
      .map(([key, value]) => [key, bilingual(value.split(/^關聯 ID/m)[0])]));
    return { hotspotId, title: pair(zh, en), ...fields, relatedChecklistIds: related(rest) };
  }));
const followUpActions = parts(sections['D.6'], /^(ACT\d{2}) /gm).map(([id, body]) => {
  const [titleZh, ...description] = body.split('\n');
  return { id, titleZh, description: bilingual(description.join('\n')) };
});
for (const section of ['E.3', 'E.4', 'E.5']) {
  const [, id] = required(sections[section].match(/^既有欄位 ID：(\w+)$/m), section);
  const existing = bilingual(sections[section].slice(sections[section].indexOf('中文 zh')));
  assert.deepEqual(existing, pair(dictionary.zh[id], dictionary.en[id]), `Existing i18n copy differs for ${id}`);
}
const observationStages = table(sections['D.3'].split('\n選項 ID')[1]);
const report = Object.assign({}, ...Object.entries(sections)
  .filter(([id]) => /^D\.\d+$/.test(id))
  .map(([id, body]) => ({ ...table(body.split('\n選項 ID')[0]), ...fieldBlocks(body), ...(id === 'D.6' ? {
    followUpActions: title(body.split('\nACT01')[0].split('區塊 ID：followUpActions')[1])
  } : {}) })), { observationStages });

const data = {
  version: 'v1.3',
  ui: { ...table(sections['A.1']), ...table(sections['A.6']), ...table(sections['B.1']), ...table(sections['E.2']),
    ...fieldBlocks(statusBody[1]), ...fieldBlocks(sections['C.1']), ...fieldBlocks(sections['E.1']) },
  statuses, groups, checklist, photoGuides, hotspotEvidence, report, followUpActions,
  disclaimers: fieldBlocks(sections['A.7'])
};
const ids = (prefix, count) => Array.from({ length: count }, (_, i) => prefix + String(i + 1).padStart(2, '0'));
assert.deepEqual(groups.map(x => x.id), ['delivery', 'unpacking', 'abnormality']);
assert.deepEqual(statuses.map(x => x.id), ['normal', 'abnormal', 'pending', 'notApplicable']);
assert.deepEqual(checklist.map(x => x.id), ids('EV', 13));
assert.deepEqual(photoGuides.map(x => x.id), ids('PHOTO', 4));
assert.deepEqual(followUpActions.map(x => x.id), ids('ACT', 6));
const hotspots = JSON.parse(readFileSync(new URL('../data/hotspots.json', import.meta.url), 'utf8'));
assert.equal(hotspotEvidence.length, 31);
assert.deepEqual(hotspotEvidence.map(x => x.hotspotId).sort(), hotspots.map(x => x.id).sort());
for (const item of [...photoGuides, ...hotspotEvidence]) {
  assert(item.relatedChecklistIds.length && item.relatedChecklistIds.every(id => checklist.some(ev => ev.id === id)));
  for (const field of item.id ? ['title', 'purpose', 'instructions', 'precautions'] : ['title', 'photoAngles', 'evidenceToRetain']) {
    assert(item[field], `Missing ${item.id ?? item.hotspotId} ${field}`);
  }
}
function validate(node) {
  assert(node !== undefined, 'Missing copy');
  if (typeof node === 'string') assert(node.trim(), 'Empty copy');
  if (!node || typeof node !== 'object') return;
  if ('zh' in node || 'en' in node) assert(node.zh?.trim() && node.en?.trim(), 'Missing translation');
  Object.values(node).forEach(validate);
}
validate(data);
writeFileSync(new URL('../data/evidence.json', import.meta.url), JSON.stringify(data, null, 2) + '\n');
