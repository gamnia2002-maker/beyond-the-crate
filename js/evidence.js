import { getLang, t } from './i18n.js';

export function element(tag, text, attributes = {}) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

export const localized = value => value[getLang()];
export const statusSuffix = { normal: 'Normal', abnormal: 'Abnormal', pending: 'Pending', notApplicable: 'NA' };

export function createEvidence(data, showEvidence, showReport) {
  const { ui, statuses, checklist, groups, photoGuides, hotspotEvidence, disclaimers } = data;
  const state = { statuses: {}, notes: {} };
  const content = document.getElementById('evidence-content');
  const guide = document.getElementById('hotspot-evidence');
  const translations = [];
  const words = { ...ui, ...disclaimers };
  const bind = (node, value, property = 'textContent') => {
    translations.push(() => { node[property] = localized(value); });
    return node;
  };
  const copy = (tag, key, attrs) => bind(element(tag, undefined, attrs), words[key]);
  const button = (key, action, attrs) => {
    const node = copy('button', key, { type: 'button', ...attrs });
    node.addEventListener('click', action);
    return node;
  };
  const counts = () => Object.fromEntries(statuses.map(({ id }) => [id, checklist.filter(item => state.statuses[item.id] === id).length]));
  const format = (key, values) => localized(ui[key]).replace(/\{(\w+)\}/g, (_, name) => values[name]);
  const summary = element('div', '', { 'aria-live': 'polite', 'data-testid': 'evidence-summary' });
  const progress = element('p', '', { 'data-testid': 'evidence-progress' });
  const inputs = new Map();

  function updateSummary() {
    const totals = counts();
    const total = checklist.length;
    progress.textContent = format('evidenceProgress', { total, completed: total - totals.pending });
    summary.replaceChildren(element('h3', localized(ui.evidenceSummaryTitle)), element('p', format('evidenceTotalCount', { total })),
      ...statuses.map(({ id }) => element('p', format(`evidence${statusSuffix[id]}Count`, { count: totals[id] }), { 'data-status': id })),
      element('p', localized(ui[totals.pending ? 'evidencePendingReminder' : 'evidenceReviewComplete'])));
    if (totals.abnormal) summary.append(element('p', localized(ui.evidenceAbnormalReminder)));
  }
  function setStatus(id, status) {
    if (!inputs.has(id) || !Object.hasOwn(statusSuffix, status)) return;
    state.statuses[id] = status;
    inputs.get(id).radios[status].checked = true;
    updateSummary();
  }
  function openItem(id) {
    showEvidence(true);
    const item = inputs.get(id)?.item;
    item?.focus({ preventScroll: true });
    item?.scrollIntoView({ block: 'start' });
  }
  function chips(ids) {
    const row = element('div', '', { class: 'related-chips' });
    for (const id of ids) {
      const chip = element('button', id, { type: 'button', 'data-ev-id': id });
      chip.addEventListener('click', () => openItem(id));
      row.append(chip);
    }
    return row;
  }

  const launcher = document.getElementById('evidence-open');
  bind(launcher, ui.evidenceShortTitle);
  bind(launcher, ui.evidenceOpen, 'ariaLabel');
  document.getElementById('evidence-heading').append(copy('span', 'evidenceTitle'));
  bind(document.getElementById('evidence-overlay').querySelector('[data-tool-close]'), ui.evidenceClose, 'ariaLabel');
  const resetMessage = copy('p', 'evidenceResetSuccess', { role: 'status', hidden: '' });
  const confirm = element('div', '', { class: 'record-block', hidden: '', 'data-testid': 'evidence-reset-confirm' });
  const resetButton = button('evidenceReset', () => {
    resetMessage.hidden = true;
    confirm.hidden = false;
    cancelReset.focus();
  }, { 'data-testid': 'evidence-reset' });
  const cancelReset = button('evidenceCancel', () => {
    confirm.hidden = true;
    resetButton.focus();
  });
  confirm.append(copy('p', 'evidenceResetConfirm'), button('evidenceConfirm', () => {
    reset();
    resetMessage.hidden = false;
    confirm.hidden = true;
    resetButton.focus();
  }), cancelReset);
  const help = element('dl', '', { class: 'status-help' });
  statuses.forEach(({ label, description }) => help.append(bind(element('dt'), label), bind(element('dd'), description)));
  content.append(copy('p', 'evidenceDescription'), button('evidenceViewReport', () => showReport(true), { class: 'primary-button', 'data-testid': 'evidence-view-report' }),
    progress, summary, resetButton, confirm, resetMessage, copy('p', 'evidenceSafetyNotice', { class: 'supporting-note' }),
    copy('p', 'evidenceStatusNotice', { class: 'supporting-note' }), help);

  for (const group of groups) {
    const section = element('section', '', { 'data-testid': 'evidence-group', 'data-group-id': group.id });
    section.append(bind(element('h3'), group.title), bind(element('p'), group.description));
    for (const entry of checklist.filter(item => item.groupId === group.id)) {
      const { id } = entry;
      const item = element('article', '', { class: 'record-block evidence-item', tabindex: '-1', 'data-testid': 'evidence-item', 'data-item-id': id });
      const heading = element('h4');
      heading.append(id + ' ', bind(element('span'), entry.title));
      const fieldset = element('fieldset', '', { 'data-testid': `ev-status-${id}` });
      fieldset.append(copy('legend', 'evidenceStatus'));
      const options = element('div', '', { class: 'evidence-options' });
      const radios = Object.fromEntries(statuses.map(({ id: status, label }) => {
        const option = element('label');
        const radio = element('input', undefined, { type: 'radio', name: id, value: status });
        radio.addEventListener('change', () => setStatus(id, status));
        option.append(radio, bind(element('span'), label));
        options.append(option);
        return [status, radio];
      }));
      fieldset.append(options);
      const label = copy('label', 'evidenceNotes', { for: `notes-${id}` });
      const notes = bind(element('textarea', undefined, { id: `notes-${id}`, rows: 2, 'data-testid': `ev-notes-${id}` }), ui.evidenceNotesPlaceholder, 'placeholder');
      notes.addEventListener('input', () => { state.notes[id] = notes.value; });
      inputs.set(id, { item, radios, notes });
      item.append(heading, bind(element('p'), entry.instruction), fieldset, label, notes);
      section.append(item);
    }
    content.append(section);
  }
  const photos = element('section');
  photos.append(copy('h3', 'photoGuideTitle'), copy('p', 'photoGuideDescription'), copy('p', 'photoOriginalNotice'));
  for (const photo of photoGuides) {
    const card = element('article', '', { class: 'record-block', 'data-testid': 'photo-card' });
    const figure = element('figure', '', { class: 'photo-example' });
    const img = bind(element('img', undefined, { src: photo.image, width: 1000, height: 667, loading: 'lazy' }), photo.title, 'alt');
    const caption = element('figcaption');
    caption.append(copy('span', 'authorCredit'), copy('span', 'photoIllustrativeOnly'));
    figure.append(img, caption);
    card.append(bind(element('h4'), photo.title), figure);
    const link = copy('a', 'photoViewExample', { href: photo.image, target: '_blank', rel: 'noopener' });
    card.append(link);
    for (const field of ['purpose', 'instructions', 'precautions']) {
      card.append(copy('h5', 'photo' + field[0].toUpperCase() + field.slice(1)), bind(element('p'), photo[field]));
    }
    card.append(copy('h5', 'evidenceRelatedItems'), chips(photo.relatedChecklistIds));
    photos.append(card);
  }
  content.append(photos, copy('p', 'evidenceDisclaimer', { class: 'disclaimer preserve-lines' }),
    button('evidenceBack', () => showEvidence(false)));

  const byHotspot = new Map(hotspotEvidence.map(entry => [entry.hotspotId, entry]));
  function renderHotspot(id) {
    const entry = byHotspot.get(id);
    const heading = element('h3', localized(ui.evidenceGuide));
    guide.replaceChildren(heading);
    if (entry) guide.append(
      element('p', localized(entry.title), { class: 'guide-entry-title' }),
      element('h4', localized(ui.evidencePhotoAngles)),
      element('p', localized(entry.photoAngles), { 'data-testid': 'evidence-photo-angles' }),
      element('h4', localized(ui.evidenceItemsToKeep)),
      element('p', localized(entry.evidenceToRetain), { 'data-testid': 'evidence-items-to-keep' }),
      element('h4', localized(ui.evidenceRelatedItems)), chips(entry.relatedChecklistIds));
    if (entry?.simulationNotice) guide.append(element('p', localized(entry.simulationNotice), { class: 'supporting-note' }));
    guide.append(element('p', localized(ui.hotspotEvidenceNotice), { class: 'supporting-note' }));
    if (!entry) guide.append(element('p', localized(ui.hotspotEvidenceUnavailable), { class: 'supporting-note' }));
  }
  function reset() {
    for (const [id, { radios, notes }] of inputs) {
      state.statuses[id] = 'pending';
      state.notes[id] = notes.value = '';
      radios.pending.checked = true;
    }
    updateSummary();
  }
  function render() {
    translations.forEach(translate => translate());
    updateSummary();
  }
  reset();
  render();
  return { render, renderHotspot, state: () => ({ statuses: { ...state.statuses }, notes: { ...state.notes } }), counts, setStatus };
}

export function createCompactDisclaimer(ui) {
  const toggle = document.getElementById('disclaimer-toggle');
  const overlay = document.getElementById('disclaimer-overlay');
  const close = document.getElementById('disclaimer-close');
  const media = matchMedia('(max-width: 430px) and (max-height: 740px)');
  const render = () => {
    document.getElementById('compact-disclaimer').textContent = localized(ui.compactBottomDisclaimer);
    document.getElementById('full-disclaimer-title').textContent = localized(ui.fullDisclaimerTitle);
    toggle.textContent = localized(ui[overlay.hidden ? 'expandDisclaimer' : 'collapseDisclaimer']);
    close.textContent = localized(ui.closeDisclaimer);
  };
  function show(open) {
    if (overlay.hidden === !open) return false;
    overlay.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    render();
    (open ? close : toggle).focus({ preventScroll: true });
    return true;
  }
  toggle.addEventListener('click', () => show(overlay.hidden));
  close.addEventListener('click', () => show(false));
  overlay.addEventListener('click', event => { if (event.target === overlay) show(false); });
  media.addEventListener('change', () => { if (!media.matches) show(false); });
  render();
  return { render, close: () => show(false) };
}
