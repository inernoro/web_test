import test from 'node:test';
import assert from 'node:assert/strict';
import {cases} from '../public/cases.js';
import {start, score, step, restore, firstMistakes} from '../public/logic.js';

const play = (...actions) => actions.reduce((s, a) => step(cases, s, a), start(cases));
const round = choices => cases.flatMap((item, id) => [choices[id] ?? item.correct, 'next']);
const first = round({0: 0, 3: 1});

test('按项目评分，未答不算错，不能重复计分', () => {
  assert.deepEqual(score(cases, play(1)), {right: 1, wrong: []});
  assert.deepEqual(score(cases, play(...first)), {right: cases.length - 2, wrong: [0, 3]});
  assert.throws(() => play(1, 1));
});

test('复练只保留错题，按原题号判定，全部通过后不可复练', () => {
  const second = [...first, 'retry', 1, 'next', 0, 'next'];
  assert.deepEqual(play(...second).order, [0, 3]);
  const third = [...second, 'retry', 2, 'next'];
  const done = play(...third);
  assert.deepEqual(done.order, [3]);
  assert.deepEqual(score(cases, done), {right: 1, wrong: []});
  assert.throws(() => play(...third, 'retry'));
});

test('刷新恢复复练中的反馈页和下一题', () => {
  const saved = play(...first, 'retry', 1);
  const resumed = restore(cases, JSON.stringify(saved.history));
  assert.deepEqual(resumed, saved);
  assert.equal(step(cases, resumed, 'next').index, 1);
  assert.equal(resumed.index, 0);
});

test('损坏、越界、跳题及伪造复练存档均整体回退', () => {
  for (const raw of [null, '{', '{}', '[null]', '[-1]', '[3]', '[0.5]', '["next"]', '[1,0]', '[1,"next","retry"]']) {
    assert.deepEqual(restore(cases, raw), start(cases));
  }
});

test('复练全对及刷新后仍能回看首轮错题和原选择', () => {
  const expected = [
    {id: 0, chosen: 0, correct: 1},
    {id: 3, chosen: 1, correct: 2}
  ];
  assert.deepEqual(firstMistakes(cases, play(...first)), expected);
  const done = play(...first, 'retry', 1, 'next', 2, 'next');
  assert.deepEqual(score(cases, done), {right: 2, wrong: []});
  assert.deepEqual(firstMistakes(cases, done), expected);
  const resumed = restore(cases, JSON.stringify(done.history));
  assert.deepEqual(resumed, done);
  assert.deepEqual(firstMistakes(cases, resumed), expected);
});

test('首轮全对无错题可回看，也不能复练', () => {
  const done = play(...cases.flatMap(item => [item.correct, 'next']));
  assert.deepEqual(score(cases, done), {right: cases.length, wrong: []});
  assert.deepEqual(firstMistakes(cases, done), []);
  assert.throws(() => step(cases, done, 'retry'), /无法复练/);
});

test('纸飞机工坊单独复练通过后，刷新仍能回看首轮误选', () => {
  const id = cases.findIndex(item => item.title === '纸飞机工坊 · 部署失败怎么交接');
  assert.equal(id, 6);
  const actions = round({[id]: 2});
  assert.deepEqual(score(cases, play(...actions)), {right: cases.length - 1, wrong: [id]});
  const done = play(...actions, 'retry', 1, 'next');
  assert.deepEqual(done.order, [id]);
  assert.deepEqual(score(cases, done), {right: 1, wrong: []});
  const resumed = restore(cases, JSON.stringify(done.history));
  assert.deepEqual(resumed, done);
  assert.deepEqual(firstMistakes(cases, resumed), [{id, chosen: 2, correct: 1}]);
});

test('两题新题库按实际长度评分、复练并回看原题号', () => {
  const items = [
    {correct: 0, options: [['开', '允许访问'], ['关', '禁止访问']]},
    {correct: 1, options: [['暂停', '保留任务'], ['取消', '终止任务']]}
  ];
  const run = (state, ...actions) => actions.reduce((s, a) => step(items, s, a), state);
  const done = run(start(items), 0, 'next', 0, 'next');
  assert.deepEqual(done.order, [0, 1]);
  assert.deepEqual(score(items, done), {right: 1, wrong: [1]});
  const retry = run(done, 'retry', 1, 'next');
  assert.deepEqual(retry.order, [1]);
  assert.deepEqual(score(items, retry), {right: 1, wrong: []});
  const resumed = restore(items, JSON.stringify(retry.history));
  assert.deepEqual(firstMistakes(items, resumed), [{id: 1, chosen: 0, correct: 1}]);
});
