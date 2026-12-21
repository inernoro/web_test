import {validate} from './start-v1.js';

export function dependencies(load = url => import(url)) {
  const v = validate(new URL(import.meta.url).searchParams.get('v'));
  return Promise.all([load(`./cases.js?v=${v}`), load(`./logic.js?v=${v}`)]);
}

if (typeof document !== 'undefined') mount(...await dependencies());

function mount({cases, archiveKey}, {start, restore, score, step, firstMistakes}) {

const letter = i => String.fromCharCode(65 + i);
function textNode(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function review() {
  const misses = firstMistakes(cases, state);
  if (!misses.length) return;
  answers.append(textNode('h3', `首轮错题回看 · ${misses.length} 题`));
  for (const {id, chosen, correct} of misses) {
    const item = cases[id];
    const entry = document.createElement('details');
    entry.append(textNode('summary', `第 ${item.chapter} 章 · ${item.title}`), textNode('p', item.prompt));
    for (const i of [chosen, correct]) {
      const [label, reason] = item.options[i];
      const prefix = i === chosen ? '首轮误选' : '正确答案';
      entry.append(textNode('strong', `${prefix} ${letter(i)} · ${label}`), textNode('p', reason));
    }
    answers.append(entry);
  }
}

const el = id => document.getElementById(id);
const next = el('next');
const answers = el('answers');
function storageError() {
  el('warning').textContent = '本地存储不可用，刷新后可能丢失本次进度。';
}
let state = start(cases);
try { state = restore(cases, localStorage.getItem(archiveKey)); }
catch { storageError(); }

function update(action) {
  state = action === 'reset' ? start(cases) : step(cases, state, action);
  try { localStorage.setItem(archiveKey, JSON.stringify(state.history)); }
  catch { storageError(); }
  render();
  if (typeof action === 'number') {
    el('feedback').focus({preventScroll:true});
    el('actions').scrollIntoView({block:'center'});
  } else {
    el('title').focus({preventScroll:true});
    el('tag').scrollIntoView({block:'nearest'});
  }
}

function render() {
  const {index, order, round, answers: picks} = state;
  const {right, wrong} = score(cases, state);
  const phase = round === 1 ? '首轮' : `复练 ${round - 1}`;
  el('count').textContent = `${phase} · 已答 ${picks.length} / ${order.length} · 正确 ${right}`;
  el('bar').max = order.length;
  el('bar').value = picks.length;
  answers.replaceChildren();
  const feedback = el('feedback');
  feedback.textContent = '';
  feedback.className = '';
  el('meter').hidden = false;
  el('actions').hidden = true;
  next.hidden = true;
  if (index === order.length) {
    el('tag').textContent = `${phase}结果`;
    const pass = round === 1 ? '首轮全对' : '复练通过';
    el('title').textContent = wrong.length ? '还有判断需要复核' : `${pass} · ${cases.length} 个项目全部完成`;
    el('prompt').textContent = `本轮答对 ${right} / ${order.length}。累计掌握 ${cases.length - wrong.length} / ${cases.length}。`;
    review();
    el('actions').hidden = !wrong.length;
    next.hidden = !wrong.length;
    next.textContent = `复练 ${wrong.length} 道错题 →`;
    next.onclick = () => update('retry');
    return;
  }
  const item = cases[order[index]];
  const chosen = picks[index];
  const answered = chosen !== undefined;
  el('tag').textContent = `第 ${item.chapter} 章 · ${item.topic}`;
  el('title').textContent = item.title;
  el('prompt').textContent = item.prompt;
  el('actions').hidden = !answered;
  feedback.classList.toggle('bad', answered && chosen !== item.correct);
  item.options.forEach(([label, reason], i) => {
    const button = document.createElement('button');
    const code = document.createElement('b');
    code.textContent = letter(i);
    button.append(code, label);
    button.disabled = answered;
    button.onclick = () => update(i);
    answers.append(button);
    if (answered) {
      const correct = i === item.correct;
      if (correct || chosen === i) button.className = correct ? 'good' : 'bad';
      const p = document.createElement('p');
      p.textContent = `${chosen === i ? '你的选择 · ' : ''}${correct ? '正确' : '不选'}｜${reason}`;
      answers.append(p);
    }
  });
  if (answered) {
    feedback.textContent = `${chosen === item.correct ? '判断正确' : '需要复核'} · 第 ${item.chapter} 章，答案 ${letter(item.correct)}。`;
    next.hidden = false;
    next.textContent = index + 1 === order.length ? '查看结果 →' : '继续作答 →';
    next.onclick = () => update('next');
  }
}

el('reset').hidden = false;
el('reset').onclick = () => {
  if (confirm('清除本课所有作答记录，从第一个项目重新开始？')) update('reset');
};
render();
}
