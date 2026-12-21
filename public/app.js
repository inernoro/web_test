import {validate} from './start-v1.js';

export function dependencies(load = url => import(url)) {
  const v = validate(new URL(import.meta.url).searchParams.get('v'));
  return Promise.all([load(`./cases.js?v=${v}`), load(`./logic.js?v=${v}`)]);
}

if (typeof document !== 'undefined') await mount(...await dependencies());

async function mount({cases, archiveKey}, {start, restore, score, step, firstMistakes}) {
const v = validate(new URL(import.meta.url).searchParams.get('v'));
const {mode, session, request, explanation, checkLocal} = await import(`./sync.js?v=${v}`);
const access = mode(window);
const cloud = access === 'cloud';
let localRaw;
function reread() {
  try {
    const {raw, changed} = checkLocal(localStorage, archiveKey, localRaw);
    if (!changed) return false;
    localRaw = raw;
    state = restore(cases, raw);
    render();
    return true;
  } catch { storageError(); return false; }
}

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
const status = el('syncStatus');
const refresh = el('refresh');
const transfer = el('transfer');
const run = session(archiveKey, payload => request(window, payload), history =>
  history.reduce((s, action) => step(cases, s, action), start(cases)));
let busy = false, pending = false, ready = false, snapshot, revision, expired = false;
function localCopy() {
  try {
    const raw = localStorage.getItem(archiveKey);
    const {history} = restore(cases, raw);
    if (history.length) return {raw, history};
  } catch { /* 本机存储不可用不影响账号练习 */ }
}
function lock(value) {
  for (const button of [next, transfer, el('reset'), ...answers.querySelectorAll('button')]) {
    button.disabled = value || (answers.contains(button) && state.answers.length > state.index);
  }
}
async function sync(op = 'load', action) {
  if (busy) { if (op === 'load') pending = true; return; }
  busy = refresh.disabled = true;
  lock(true);
  status.textContent = 'MAP 账号 · 正在同步…';
  try {
    if (!navigator.onLine) throw new Error('离线');
    const result = await run(op, op === 'import' ? snapshot.history : action);
    if (op === 'import' && !result.conflict && JSON.stringify(result.state.history) === JSON.stringify(snapshot.history)) {
      try {
        checkLocal(localStorage, archiveKey, snapshot.raw, true);
      } catch { /* 保留无法清理的副本 */ }
    }
    const changed = !ready || JSON.stringify(state.history) !== JSON.stringify(result.state.history);
    state = result.state;
    revision = result.revision;
    ready = true;
    if (changed) render();
    snapshot = result.allowImport && localCopy();
    transfer.hidden = !snapshot;
    lock(false);
    el('account').hidden = true;
    status.textContent = result.conflict ? '已显示最新进度，此次操作未保存。' : 'MAP 账号 · 已同步';
    if (expired) status.textContent = '进度或本机副本已变化，此次未保存。已刷新，请重新确认。';
    if (result.conflict) {
      pending = false;
      if (op === 'reset' || op === 'import') status.textContent += '请核对后重新确认。';
    }
    if (!pending) expired = false;
    if (op !== 'load') focusStep(result.conflict ? null : action);
  } catch (error) {
    pending = false;
    lock(true);
    transfer.hidden = true;
    revision = undefined;
    status.textContent = '仅可阅读，进度未确认。' + explanation(error?.code);
  } finally {
    busy = refresh.disabled = false;
    if (pending) { pending = false; sync(); }
  }
}

function update(action) {
  if (cloud) return sync(action === 'reset' ? 'reset' : 'step', action);
  if (access !== 'local' || reread()) return;
  state = action === 'reset' ? start(cases) : step(cases, state, action);
  try {
    const raw = JSON.stringify(state.history);
    localStorage.setItem(archiveKey, raw);
    localRaw = raw;
  }
  catch { storageError(); }
  render();
  focusStep(action);
}
function focusStep(action) {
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

el('resume').hidden = false;
if (access === 'readonly') {
  if (window.parent !== window) {
    el('account').hidden = true;
    status.textContent = '仅可阅读。无法验证 MAP 来源，请在 MAP 中重新打开课程。';
    refresh.hidden = false;
    refresh.onclick = () => location.reload();
    return;
  }
  status.textContent = '仅可阅读。请通过下方链接在 MAP 中打开课程后续学。';
  return;
}
function foreground(fn) {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) fn(); });
  window.addEventListener('pageshow', event => { if (event.persisted) fn(); });
}
el('reset').hidden = false;
el('account').hidden = cloud;
if (!cloud) {
  el('reset').onclick = () => {
    if (confirm('清除本课所有作答记录，从第一个项目重新开始？')) update('reset');
  };
  status.textContent = '仅本机练习';
  if (!reread()) render();
  foreground(reread);
  window.addEventListener('storage', event => {
    if (event.key === archiveKey || event.key === null) reread();
  });
  return;
}
refresh.hidden = false;
refresh.onclick = () => sync();
const dialog = el('decision');
const approve = el('approve');
function ask(op, trigger) {
  const importing = op === 'import';
  if (busy || !revision || dialog.open || (importing && !snapshot)) return;
  const original = revision;
  const copy = snapshot?.raw;
  el('decisionTitle').textContent = approve.textContent = importing ? '确认导入' : '确认重置';
  el('decisionInfo').textContent = importing
    ? '将用本机记录更新本人所有设备上的本课账号进度。成功后，仅删除仍未改变的本机副本。'
    : '将清除本人所有设备上的本课账号进度及错题记录，从第一题重新开始。本机练习记录不变。';
  const cancel = () => {
    dialog.close();
    if (!busy) (trigger.hidden || trigger.disabled ? refresh : trigger).focus();
  };
  el('dismiss').onclick = cancel;
  dialog.oncancel = event => { event.preventDefault(); cancel(); };
  approve.onclick = async () => {
    if (!dialog.open) return;
    dialog.close();
    expired = busy || revision !== original || (importing &&
      (!snapshot || snapshot.raw !== copy || localCopy()?.raw !== copy));
    await sync(expired ? 'load' : op);
    if (!busy && !dialog.open) (trigger.hidden || trigger.disabled ? refresh : trigger).focus();
  };
  dialog.showModal();
}
el('reset').onclick = () => ask('reset', el('reset'));
transfer.onclick = () => ask('import', transfer);
el('resume').classList.add('cloud');
if (window.ResizeObserver) new ResizeObserver(() => {
  document.documentElement.style.setProperty('--sync-height', `${el('resume').offsetHeight}px`);
}).observe(el('resume'));
foreground(() => sync());
window.addEventListener('offline', () => sync());
sync();
}
