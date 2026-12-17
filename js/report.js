import { getLang } from './i18n.js';
import { element, localized, statusSuffix } from './evidence.js';
import { copyText } from './pod.js';

const basicFields = ['InspectionDateTime', 'CrateNo', 'Inspector', 'EquipmentType', 'Location', 'ReferenceNo'];
const observationFields = ['ObservationTime', 'ObservationStage', 'ObservationLocation', 'ObservationCondition', 'ObservationSize', 'PhotoReference', 'ObservationNotes'];

export function createReport(data, evidence, pod, touch) {
  const { report, checklist, statuses, followUpActions } = data;
  const $ = id => document.getElementById(id);
  const editor = $('report-editor');
  const printRoot = $('report-print-root');
  const copy = key => localized(report[key]);
  const translations = [];
  const fields = new Map();
  let snapshot = null;
  let generationTime = new Date();
  let preview = false;
  let copiedText = '';
  let messageKey = '';
  let copyRequest = 0;

  function bind(node, key, property = 'textContent') {
    translations.push(() => { node[property] = copy(key); });
    return node;
  }
  const label = (tag, key, attrs) => bind(element(tag, undefined, attrs), key);
  function button(key, action, attrs) {
    const node = label('button', key, { type: 'button', ...attrs });
    node.addEventListener('click', action);
    return node;
  }
  function formSection(key, names) {
    const section = element('section', '', { class: 'report-form' });
    section.append(label('h3', key));
    for (const name of names) {
      const id = `report${name}`;
      const isStage = name === 'ObservationStage';
      const isMultiline = name === 'ObservationCondition' || name === 'ObservationNotes';
      const input = element(isStage ? 'select' : isMultiline ? 'textarea' : 'input', undefined,
        { id, name: id, 'data-testid': `report-field-${name}`, ...(isMultiline ? { rows: 3 } : isStage ? {} : { type: 'text' }) });
      if (isStage) {
        for (const [value, text] of Object.entries(report.observationStages)) {
          const option = element('option', localized(text), { value });
          translations.push(() => { option.textContent = localized(text); });
          input.append(option);
        }
        input.value = 'pending';
      }
      const placeholder = name === 'ReferenceNo' ? 'reportReferencePlaceholder' : id + 'Placeholder';
      if (report[placeholder]) bind(input, placeholder, 'placeholder');
      fields.set(name, input);
      const row = element('label');
      row.append(label('span', id), input);
      section.append(row);
    }
    return section;
  }

  function fieldRows(names) {
    return names.map(name => {
      const { value } = fields.get(name);
      return [copy('report' + name), name === 'ObservationStage' ? localized(report.observationStages[value]) : value || copy('reportNotProvided')];
    });
  }
  const hasObservations = () => observationFields.some(name => fields.get(name).value !== (name === 'ObservationStage' ? 'pending' : ''));
  const generated = () => new Intl.DateTimeFormat(getLang() === 'zh' ? 'zh-TW' : 'en', {
    dateStyle: 'medium', timeStyle: 'long'
  }).format(generationTime);
  const actionLines = () => followUpActions.map(action => getLang() === 'zh' ?
    action.titleZh + '\n' + localized(action.description) : localized(action.description));
  function checklistRows() {
    const state = evidence.state();
    return checklist.map(({ id, title }) => [
      `${id} ${localized(title)}`, copy('reportChecklist' + statusSuffix[state.statuses[id]]), state.notes[id] || copy('reportChecklistNoNotes')
    ]);
  }
  function countRows() {
    const counts = evidence.counts();
    return [[copy('reportChecklistTotal'), checklist.length],
      ...statuses.map(({ id }) => [copy('reportChecklist' + statusSuffix[id]), counts[id]])];
  }
  function podRows() {
    const current = snapshot?.[getLang()];
    const lines = current ? current.findings : ['', ''];
    return ['reportPODDeliveryTitle', 'reportPODUnpackingTitle'].map((key, index) => {
      const finding = lines[index];
      const body = finding ? [...current.identity, finding, current.details, current.footer].filter(Boolean).join(getLang() === 'zh' ? '' : ' ') : '';
      return [copy(key), body];
    });
  }
  const asText = rows => rows.map(([name, value]) => `${name}${getLang() === 'zh' ? '：' : ': '}${value}`).join('\n');
  function text() {
    return [
      copy('reportBrand'), copy('reportTitle'), copy('reportVersion'),
      [copy('reportBasicInfo'), asText(fieldRows(basicFields))].join('\n'),
      [copy('reportObservationsTitle'), !hasObservations() && copy('reportNoObservations'), asText(fieldRows(observationFields)), copy('reportObservationNotice')].filter(Boolean).join('\n'),
      [copy('reportChecklistTitle'), ...checklistRows().map(([name, status, notes]) => [
        name, asText([[copy('reportChecklistStatus'), status], [copy('reportChecklistNotes'), notes]])
      ].join('\n')), asText(countRows()), copy('reportChecklistNotice')].join('\n'),
      ...podRows().map(([heading, body]) => [heading, body || copy('reportPODNotGenerated')].join('\n')),
      copy('reportPODNotice'), [copy('followUpActions'), ...actionLines()].join('\n\n'),
      copy('reportDisclaimer'), asText([[copy('reportGeneratedAt'), generated()]]), copy('reportAuthor')
    ].join('\n\n');
  }

  const paragraph = value => element('p', value, { class: 'preserve-lines' });
  function section(heading, children, attrs) {
    const node = element('section', undefined, attrs);
    node.append(element('h3', heading), ...children);
    return node;
  }
  function rowsList(rows) {
    const list = element('dl', undefined, { class: 'record-values' });
    for (const [key, value] of rows) list.append(element('dt', key), element('dd', value));
    return list;
  }
  function checklistSection() {
    const rows = checklistRows();
    const state = evidence.state();
    const reviewed = evidence.counts().pending < checklist.length || Object.values(state.notes).some(Boolean);
    return section(copy('reportChecklistTitle'), [
      ...(reviewed ? [] : [paragraph(copy('reportChecklistEmpty'))]),
      ...rows.map(([name, status, notes]) => {
        const row = element('article', '', { class: 'record-block', 'data-testid': 'report-checklist-item' });
        row.append(element('h4', `${copy('reportChecklistItem')} · ${name}`),
          rowsList([[copy('reportChecklistStatus'), status], [copy('reportChecklistNotes'), notes]]));
        return row;
      }), rowsList(countRows()), paragraph(copy('reportChecklistNotice'))
    ]);
  }
  function podSection() {
    const groups = podRows().map(([heading, body], index) => {
      const node = element('section', '', { 'data-testid': index ? 'report-pod-unpacking' : 'report-pod-delivery' });
      node.append(element('h4', heading), ...(body ? [paragraph(body)] : []));
      return node;
    });
    return section(copy('reportPODTitle'), [...groups,
      ...(!snapshot ? [paragraph(copy('reportPODNotGenerated'))] : []), paragraph(copy('reportPODNotice'))]);
  }
  const actionSection = () => section(copy('followUpActions'), actionLines().map(paragraph));
  const disclaimer = () => element('p', copy('reportDisclaimer'), { class: 'disclaimer preserve-lines', 'data-testid': 'report-disclaimer' });
  const end = () => [disclaimer(), rowsList([[copy('reportGeneratedAt'), generated()]]), paragraph(copy('reportAuthor'))];
  const header = () => ['reportBrand', 'reportTitle', 'reportSubtitle', 'reportType', 'reportVersion'].map(key =>
    element(key === 'reportTitle' ? 'h2' : 'p', copy(key)));

  function renderPrint() {
    printRoot.replaceChildren(...header(),
      section(copy('reportBasicInfo'), [rowsList(fieldRows(basicFields))]),
      section(copy('reportObservationsTitle'), [
        ...(!hasObservations() ? [paragraph(copy('reportNoObservations'))] : []),
        rowsList(fieldRows(observationFields)), paragraph(copy('reportObservationNotice'))
      ]), checklistSection(), podSection(), actionSection(), ...end());
  }

  function renderFeedback() {
    const manual = Boolean(copiedText);
    $('report-message').textContent = messageKey ? copy(messageKey) : '';
    $('report-manual').hidden = !manual;
    if (manual) $('report-plain-text').value = copiedText;
  }
  function clearFeedback() {
    copyRequest++;
    messageKey = copiedText = '';
    renderFeedback();
  }
  function refreshPod() {
    snapshot = pod.reportSnapshot();
    $('report-pod-message').textContent = copy(snapshot ? 'reportPODImported' : 'reportPODNotGenerated');
    importButton.textContent = copy(snapshot ? 'reportPODRefresh' : 'reportPODImport');
    podDisplay.replaceChildren(podSection());
    renderPrint();
  }
  function setPreview(show) {
    preview = show;
    editor.hidden = show;
    printRoot.classList.toggle('report-preview', show);
    previewBack.hidden = !show;
    if (show) renderPrint();
    (show ? previewBack : previewButton).focus({ preventScroll: true });
    $('report-content').scrollTop = show ? 0 : previewButton.offsetTop - editor.offsetTop;
  }

  const podDisplay = element('div');
  const summaryDisplay = element('div');
  const actionsDisplay = element('div');
  const endDisplay = element('div');
  const noObservations = label('p', 'reportNoObservations');
  const importButton = button('reportPODImport', refreshPod, { 'data-testid': 'report-pod-import' });
  const previewButton = button('reportPrintPreview', () => setPreview(true));
  const previewBack = button('reportPrintBack', () => setPreview(false), { hidden: '' });
  $('report-content').prepend(previewBack);
  bind($('report-open'), 'reportTitle');
  bind($('report-heading'), 'reportTitle');
  const print = button('reportPrint', () => {
    clearFeedback();
    renderPrint();
    try {
      window.print();
    } catch {
      messageKey = 'reportPrintFailure';
      renderFeedback();
    }
  }, { 'data-testid': 'report-print', class: 'primary-button' });
  const copyButton = button('reportCopyText', async () => {
    clearFeedback();
    const request = copyRequest;
    const output = text();
    const success = await copyText(output);
    if (request !== copyRequest) return;
    messageKey = success ? 'reportCopySuccess' : 'reportCopyFailure';
    if (!success) copiedText = output;
    renderFeedback();
    if (!success) {
      $('report-plain-text').focus();
      $('report-plain-text').select();
    }
  }, { 'data-testid': 'report-copy', class: 'primary-button' });
  editor.append(...['reportBrand', 'reportSubtitle', 'reportDescription', 'reportType', 'reportVersion'].map(key => label('p', key)),
    formSection('reportBasicInfo', basicFields), formSection('reportObservationsTitle', observationFields),
    label('p', 'reportObservationDescription'), noObservations, label('p', 'reportObservationNotice'),
    summaryDisplay, podDisplay, importButton, element('p', '', { role: 'status', id: 'report-pod-message' }),
    label('p', 'reportPODReview'), actionsDisplay,
    label('p', 'reportPrintDescription'), print, previewButton);
  const hints = element('div', '', { 'data-testid': 'report-print-hint' });
  hints.append(label('p', touch ? 'reportPrintMobileHint' : 'reportPrintDesktopHint'));
  if (/iPhone|iPad/.test(navigator.userAgent)) hints.append(label('p', 'reportPrintIPhoneHint'));
  editor.append(hints, label('p', 'reportPDFNotice'), label('p', 'reportPrintReview'),
    label('p', 'reportCopyDescription'), copyButton, element('p', '', { id: 'report-message', role: 'status', 'data-testid': 'report-toast' }));
  const manual = element('div', '', { id: 'report-manual', hidden: '' });
  manual.append(label('label', 'reportPlainTextTitle', { for: 'report-plain-text' }), label('p', 'reportSelectText'),
    element('textarea', '', { id: 'report-plain-text', 'data-testid': 'report-plain-text', readonly: '', rows: 8 }));
  editor.append(manual, endDisplay, label('p', 'reportPrivacyNotice', { class: 'preserve-lines' }),
    label('p', 'reportSessionNotice', { class: 'preserve-lines' }));
  editor.addEventListener('submit', event => event.preventDefault());
  editor.addEventListener('input', () => {
    noObservations.hidden = hasObservations();
    clearFeedback();
    renderPrint();
  });
  window.addEventListener('beforeprint', () => { if (!$('report-overlay').hidden) renderPrint(); });

  function render() {
    translations.forEach(translate => translate());
    noObservations.hidden = hasObservations();
    summaryDisplay.replaceChildren(checklistSection());
    podDisplay.replaceChildren(podSection());
    $('report-pod-message').textContent = '';
    importButton.textContent = copy(snapshot ? 'reportPODRefresh' : 'reportPODImport');
    actionsDisplay.replaceChildren(actionSection());
    endDisplay.replaceChildren(...end());
    if (copiedText) copiedText = text();
    renderFeedback();
    renderPrint();
  }
  function open() {
    generationTime = new Date();
    snapshot = pod.reportSnapshot();
    if (preview) setPreview(false);
    clearFeedback();
    render();
  }
  render();
  return { render, open, text };
}
