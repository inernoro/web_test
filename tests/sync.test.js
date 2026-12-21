import test from 'node:test';
import assert from 'node:assert/strict';
import {embedded, request, session, mode, checkLocal, explanation} from '../public/sync.js';
import {start, step, restore} from '../public/logic.js';
import {cases} from '../public/cases.js';

test('账号入口独立打开或来源不明只读，支持 origin referrer', () => {
  const win = {location:{search:'?map=1'}, document:{referrer:origin + '/'}};
  win.parent = win;
  assert.equal(mode(win), 'readonly');
  win.parent = {};
  assert.equal(mode(win), 'cloud');
  for (const referrer of ['', origin + '.invalid/']) {
    win.document.referrer = referrer;
    assert.equal(mode(win), 'readonly');
  }
  win.location.search = '';
  assert.equal(mode(win), 'local');
});

test('拒绝异常回执和不可重放的记录，超时后锁定写入', async () => {
  const progress = {history:[], revision:'r1', allowImport:false};
  let reply = {status:'ok', progress};
  const run = session('course', () => reply, h => h.reduce((s,a) => step(cases,s,a), start(cases)));
  await run('load');
  for (const bad of [{revision:''},{revision:' '},{revision:2},{history:['next']},{history:[0,1]},{allowImport:'yes'}]) {
    reply = {status:'ok', progress:{...progress,...bad}};
    await assert.rejects(run('load'));
    await assert.rejects(run('reset'));
  }
  reply = {status:'unknown', progress};
  await assert.rejects(run('load'));
  reply = {status:'ok', progress};
  await run('load');
  await assert.rejects(run('step', 1), /不匹配/);
  await run('load');
  reply = Promise.reject(new Error('timeout'));
  await assert.rejects(run('load'), /timeout/);
  await assert.rejects(run('step', 1));
});

test('错误码对应中文恢复提示，不透传原文', async () => {
  for (const [code, pattern] of [['LESSON_VERSION',/版本/],['LESSON_INVALID_ACTION',/操作/],['LESSON_STORAGE_UNAVAILABLE',/存储/],['SESSION_ENDED',/登录/],['unknown',/网络/]]) {
    const run = session('course', () => ({status:'error',code,message:'private'}));
    await assert.rejects(run('load'), e => e.message === explanation(code) && pattern.test(e.message) && !e.message.includes('private'));
  }
});

test('迁移后访客重读空记录；导入期间变化的副本保留', () => {
  const store = new Map([['course','[1]']]);
  store.getItem = key => store.get(key) ?? null;
  store.removeItem = key => store.delete(key);
  const old = checkLocal(store,'course').raw;
  store.set('course','[2]');
  checkLocal(store,'course',old,true);
  assert.equal(store.get('course'),'[2]');
  checkLocal(store,'course','[2]',true);
  const fresh = checkLocal(store,'course',old);
  assert.equal(fresh.changed,true);
  assert.deepEqual(restore(cases,fresh.raw),start(cases));
});

const origin = 'https://map-draft-worker-codex-prd-agent.miduo.org';
test('只允许指定父窗，忽略错误来源、窗口和请求号', async () => {
  let receive, sent;
  const win = {
    location:{search:'?map=1', ancestorOrigins:[origin]}, crypto:globalThis.crypto,
    parent:{postMessage(data, target) { sent = {data, target}; }},
    addEventListener(_, fn) { receive = fn; }, removeEventListener() { receive = null; }
  };
  assert.equal(embedded(win), true);
  assert.equal(embedded({...win, location:{search:'?map=1', ancestorOrigins:[origin+'.invalid']}}), false);
  const pending = request(win, {op:'load'});
  assert.equal(sent.target, origin);
  const data = {type:'map:lesson:result', id:sent.data.id, status:'ok'};
  const event = {source:win.parent, origin, data};
  receive({...event, origin:'null'});
  receive({...event, source:win});
  receive({...event, data:{...data, id:'wrong'}});
  receive(event);
  assert.equal(await pending, data);
  assert.equal(receive, null);
  await assert.rejects(request(win, {op:'load'}, 1));
  assert.equal(receive, null);
});

test('串行确认、冲突采用服务器记录、失败后必须重新加载', async () => {
  const calls = [];
  const run = session('course', payload => {
    calls.push(payload);
    if (calls.length === 3) throw new Error('offline');
    return {status:calls.length === 2 ? 'conflict' : 'ok', progress:{history:[2], revision:String(calls.length), allowImport:true}};
  }, history => ({history}));
  await assert.rejects(run('step', 0));
  const load = run('load');
  await assert.rejects(run('reset'));
  await load;
  const result = await run('step', 0);
  assert.equal(result.conflict, true);
  assert.equal(result.revision, '2');
  assert.deepEqual(result.state.history, [2]);
  await assert.rejects(run('reset'), /offline/);
  await assert.rejects(run('step', 1));
  await run('load');
  await run('import', [2]);
  assert.deepEqual(calls.map(({version, ...rest}) => rest), [
    {op:'load'}, {op:'step', revision:'1', action:0}, {op:'reset', revision:'2'},
    {op:'load', revision:'2'}, {op:'import', revision:'4', history:[2]}
  ]);
});
