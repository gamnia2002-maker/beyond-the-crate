import { expect, test } from '@playwright/test';
import { data, openSite, setLanguage } from './site.mjs';

const quiz = data('quiz');
const { labels, questions } = quiz;

for (const { name, correctCount } of [
  { name: 'all correct', correctCount: 5 },
  { name: 'all incorrect', correctCount: 0 },
  { name: 'mixed answers', correctCount: 3 }
]) {
  test(`scores ${name}, preserves answers across languages and resets on retry`, async ({ page }) => {
    await openSite(page);
    await page.getByTestId('quiz-open').click();
    const panel = page.getByTestId('quiz-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(labels.quizDescription.zh);
    expect(await page.locator('body').innerText()).not.toMatch(/待定稿|\[DRAFT\]/);
    await page.getByRole('button', { name: labels.quizStart.zh }).click();
    const questionText = page.getByTestId('quiz-question');
    const next = page.getByTestId('quiz-next');
    const answers = [];

    for (const [index, question] of questions.entries()) {
      const lang = index === 0 ? 'zh' : 'en';
      const correct = index < correctCount;
      const id = correct ? question.answer : Object.keys(question[lang].options).find(id => id !== question.answer);
      const option = page.getByTestId('quiz-option').and(page.locator(`[data-option-id="${id}"]`));
      await expect(questionText).toHaveText(question[lang].q);
      await expect(next).toBeDisabled();
      await expect(option).toHaveText(`${id}. ${question[lang].options[id]}`);
      await option.click();
      answers.push(id);
      await expect(page.getByTestId('quiz-explain')).toBeVisible();
      await expect(page.getByTestId('quiz-explain')).toHaveText(question[lang].explain);
      const answerLabel = labels.quizCorrectAnswer[lang] + (lang === 'en' ? ': ' : '\uFF1A');
      await expect(page.locator('#quiz-feedback > p').first()).toHaveText(`${answerLabel}${question.answer}. ${question[lang].options[question.answer]}`);
      await expect(page.locator('#quiz-verdict')).toHaveText(labels[correct ? 'quizCorrect' : 'quizIncorrect'][lang]);
      await expect(option).toBeDisabled();
      if (index === 0) {
        const before = await page.evaluate(() => window.__app.quizState());
        await setLanguage(page, 'en');
        expect(await page.evaluate(() => window.__app.quizState())).toEqual(before);
        await expect(questionText).toHaveText(question.en.q);
        await expect(option).toHaveAttribute('aria-pressed', 'true');
        await expect(page.getByTestId('quiz-explain')).toHaveText(question.en.explain);
        await expect(page.locator('#quiz-feedback > p').first()).toHaveText(`${labels.quizCorrectAnswer.en}: ${question.answer}. ${question.en.options[question.answer]}`);
      }
      await next.click();
    }

    const score = correctCount * quiz.pointsPerQuestion;
    const tier = quiz.tiers.find(({ min, max }) => score >= min && score <= max);
    await expect(page.getByTestId('quiz-result')).toBeVisible();
    await expect(page.getByTestId('quiz-score')).toHaveText(labels.quizScore.en.replace('{score}', score));
    await expect(page.locator('#quiz-tier')).toHaveText(tier.en.title);
    await expect(page.locator('#quiz-disclaimer')).toHaveText(quiz.resultDisclaimer.en);
    expect(await page.evaluate(() => window.__app.quizState())).toEqual({ index: 4, answers, score });
    await page.getByTestId('quiz-retry').click();
    await expect(questionText).toHaveText(questions[0].en.q);
    await expect(next).toBeDisabled();
    expect(await page.evaluate(() => window.__app.quizState())).toEqual({ index: 0, answers: [], score: 0 });
    await page.evaluate(() => window.__app.showQuiz(false));
    await expect(panel).toBeHidden();
  });
}
