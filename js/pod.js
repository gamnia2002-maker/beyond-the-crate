import { getLang } from './i18n.js';

const languages = ['zh', 'en'];

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const focus = document.activeElement;
    const field = document.createElement('textarea');
    field.className = 'clipboard-fallback';
    field.value = text;
    field.readOnly = true;
    document.body.appendChild(field);
    try {
      field.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      field.remove();
      focus?.focus({ preventScroll: true });
    }
  }
}

export function createPod(data) {
  const $ = id => document.getElementById(id);
  const overlay = $('pod-overlay');
  const form = $('pod-form');
  const { items, groups, template, labels } = data;
  let copyStatus = null;
  let revision = 0;

  const checkboxes = new Map();
  groups.forEach(group => {
    const section = document.createElement('fieldset');
    const heading = document.createElement('legend');
    section.appendChild(heading);
    group.ids.forEach(id => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      const text = document.createElement('span');
      input.type = 'checkbox';
      input.value = id;
      input.dataset.testid = 'pod-item';
      label.className = 'pod-choice';
      label.append(input, text);
      section.appendChild(label);
      checkboxes.set(id, { input, text });
    });
    $('pod-items').appendChild(section);
  });

  const selected = () => items.filter(({ id }) => checkboxes.get(id).input.checked);
  const input = id => $(id).value.trim();

  function findings(lang, selection) {
    return groups.map(({ ids }, i) => {
      const observed = selection.filter(({ id }) => ids.includes(id));
      if (!observed.length) return '';
      const key = `group${i + 1}`;
      const text = observed.map(item => item[lang].text).join(lang === 'zh' ? '；' : '; ');
      return template[lang][key].replace(`{${key}}`, () => text);
    });
  }

  function recordParts(lang, dateTime, crateNo, details) {
    const parts = template[lang];
    return {
      identity: [parts.dateTime.replace('{dateTime}', () => dateTime), parts.crateNo.replace('{crateNo}', () => crateNo)],
      details: details ? parts.details.replace('{details}', () => details) : '',
      footer: parts.footer
    };
  }

  function compose(lang, selection, dateTime, crateNo, details) {
    if (!selection.length || !dateTime || !crateNo) return '';
    const parts = recordParts(lang, dateTime, crateNo, details);
    return [...parts.identity, ...findings(lang, selection), parts.details, parts.footer].filter(Boolean).join(lang === 'zh' ? '' : ' ');
  }

  function reportSnapshot() {
    const selection = selected();
    if (!selection.length || !input('pod-datetime') || !input('pod-crate')) return null;
    return Object.fromEntries(languages.map(lang => [lang, {
      ...recordParts(lang, $('pod-datetime').value, $('pod-crate').value, $('pod-details').value),
      findings: findings(lang, selection)
    }]));
  }

  function renderStatus() {
    const toast = $('pod-toast');
    toast.hidden = copyStatus === null;
    toast.textContent = copyStatus ? labels[copyStatus][getLang()] : '';
  }

  function renderOutput() {
    const lang = getLang();
    const selection = selected();
    const dateTime = input('pod-datetime');
    const crateNo = input('pod-crate');
    const details = input('pod-details');
    for (const [id, key, missing] of [
      ['pod-empty', 'podEmptySelection', !selection.length],
      ['pod-missing-datetime', 'podMissingDateTime', !dateTime],
      ['pod-missing-crate', 'podMissingCrateNo', !crateNo]
    ]) {
      const message = $(id);
      message.hidden = !missing;
      message.textContent = data[key][lang];
    }
    languages.forEach(language => {
      const preview = compose(language, selection, dateTime, crateNo, details);
      $(`pod-output-${language}`).value = preview;
      $(`pod-copy-${language}`).disabled = !preview;
    });
    renderStatus();
  }

  function render() {
    const lang = getLang();
    overlay.querySelectorAll('[data-copy]').forEach(node => {
      const key = node.dataset.copy;
      node.textContent = (labels[key] ?? data[key])[lang];
    });
    overlay.querySelectorAll('[data-placeholder]').forEach(node => {
      node.placeholder = labels[node.dataset.placeholder][lang];
    });
    $('pod-items').querySelectorAll('legend').forEach((heading, i) => {
      heading.textContent = groups[i].heading[lang];
    });
    items.forEach(item => { checkboxes.get(item.id).text.textContent = item[lang].label; });
    renderOutput();
  }

  function update() {
    revision++;
    copyStatus = null;
    renderOutput();
  }

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', update);
  form.addEventListener('reset', event => {
    event.preventDefault();
    ['pod-datetime', 'pod-crate', 'pod-details'].forEach(id => { $(id).value = ''; });
    checkboxes.forEach(({ input }) => { input.checked = false; });
    update();
  });
  languages.forEach(lang => {
    $(`pod-copy-${lang}`).addEventListener('click', async () => {
      const text = $(`pod-output-${lang}`).value;
      if (!text) return;
      const request = ++revision;
      copyStatus = null;
      renderStatus();
      const copied = await copyText(text);
      if (request !== revision) return;
      copyStatus = copied ? 'podCopySuccess' : 'podCopyFailure';
      renderStatus();
    });
  });

  render();
  return {
    render, reportSnapshot,
    state: () => ({
      selectedIds: selected().map(({ id }) => id),
      text: $(`pod-output-${getLang()}`).value,
      previews: Object.fromEntries(languages.map(lang => [lang, $(`pod-output-${lang}`).value])),
      dateTime: $('pod-datetime').value,
      crateNo: $('pod-crate').value,
      details: $('pod-details').value
    })
  };
}
