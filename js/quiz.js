import { getLang } from './i18n.js';

export function createQuiz(data) {
  const $ = id => document.getElementById(id);
  const overlay = $('quiz-overlay');
  const { questions, tiers, pointsPerQuestion } = data;
  let index = 0;
  let answers = [];
  let phase = 'intro';

  const correctCount = () => answers.filter((answer, i) => answer === questions[i].answer).length;
  const score = () => correctCount() * pointsPerQuestion;
  const options = Object.keys(questions[0].zh.options).map(id => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.testid = 'quiz-option';
    button.dataset.optionId = id;
    button.addEventListener('click', () => {
      if (phase !== 'round' || answers[index] !== undefined) return;
      answers[index] = id;
      render();
      $('quiz-next').focus({ preventScroll: true });
    });
    $('quiz-options').appendChild(button);
    return { id, button };
  });

  function render() {
    const lang = getLang();
    const { labels } = data;
    const label = key => labels[key][lang];
    overlay.querySelectorAll('[data-copy]').forEach(node => {
      node.textContent = label(node.dataset.copy);
    });
    $('quiz-intro').hidden = phase !== 'intro';
    $('quiz-round').hidden = phase !== 'round';
    $('quiz-result').hidden = phase !== 'result';
    if (phase === 'intro') return;

    if (phase === 'result') {
      const tier = tiers.find(({ min, max }) => score() >= min && score() <= max)[lang];
      $('quiz-score').textContent = label('quizScore').replace('{score}', score());
      $('quiz-correct-count').textContent = label('quizCorrectCount')
        .replace('{correct}', correctCount()).replace('{total}', questions.length);
      $('quiz-tier').textContent = tier.title;
      $('quiz-tier-description').textContent = tier.description;
      $('quiz-disclaimer').textContent = data.resultDisclaimer[lang];
      return;
    }

    const question = questions[index];
    const copy = question[lang];
    const answer = answers[index];
    $('quiz-progress').textContent = label('quizProgress')
      .replace('{current}', index + 1).replace('{total}', questions.length);
    $('quiz-question').textContent = copy.q;
    options.forEach(({ id, button }) => {
      button.textContent = `${id}. ${copy.options[id]}`;
      button.setAttribute('aria-pressed', String(id === answer));
      button.disabled = answer !== undefined;
    });
    $('quiz-next').disabled = answer === undefined;
    $('quiz-next').textContent = label(index === questions.length - 1 ? 'quizFinish' : 'quizNext');
    $('quiz-feedback').hidden = answer === undefined;
    if (answer !== undefined) {
      $('quiz-verdict').textContent = label(answer === question.answer ? 'quizCorrect' : 'quizIncorrect');
      $('quiz-answer-sep').textContent = getLang() === 'en' ? ': ' : '\uFF1A';
      $('quiz-answer').textContent = `${question.answer}. ${copy.options[question.answer]}`;
      $('quiz-explain').textContent = copy.explain;
    }
  }

  function start() {
    index = 0;
    answers = [];
    phase = 'round';
    render();
    $('quiz-question').focus();
  }

  $('quiz-start').addEventListener('click', start);
  $('quiz-retry').addEventListener('click', start);
  $('quiz-next').addEventListener('click', () => {
    if (answers[index] === undefined) return;
    if (index === questions.length - 1) phase = 'result';
    else index++;
    render();
    $(phase === 'result' ? 'quiz-result-title' : 'quiz-question').focus();
  });
  render();
  return { render, state: () => ({ index, answers: [...answers], score: score() }) };
}
