import test from 'node:test';
import assert from 'node:assert/strict';
import {boot} from '../public/start-v1.js';

const a = 'a'.repeat(40);
const b = 'b'.repeat(40);

test('每次启动重新取版本，样式就绪后加载同版应用和嵌套模块', async t => {
  const urls = [];
  for (const commit of [a, b]) {
    const request = t.mock.method(globalThis, 'fetch', async (path, options) => {
      assert.equal(path, '/version.json');
      assert.equal(options.cache, 'no-store');
      return Response.json({commit});
    });
    let ready = false;
    await boot(async href => {
      assert.equal(href, new URL(`../public/lesson.css?v=${commit}`, import.meta.url).href);
      await Promise.resolve();
      ready = true;
    }, async href => {
      assert.ok(ready);
      assert.equal(href, new URL(`../public/app.js?v=${commit}`, import.meta.url).href);
      urls.push(href);
      const app = await import(href);
      assert.deepEqual(await app.dependencies(url => url), [
        `./cases.js?v=${commit}`, `./logic.js?v=${commit}`
      ]);
      const [data, logic] = await app.dependencies();
      assert.ok(data.cases.length);
      assert.equal(typeof logic.start, 'function');
    });
    assert.equal(request.mock.callCount(), 1);
    request.mock.restore();
  }
  assert.notEqual(urls[0], urls[1]);
});

test('无效版本不会请求样式或模块', async t => {
  let commit;
  t.mock.method(globalThis, 'fetch', async () => Response.json({commit}));
  const load = t.mock.fn();
  for (commit of [undefined, null, [a], a.toUpperCase(), a.slice(1), a+'0', a+'&x', 'g'.repeat(40)]) {
    await assert.rejects(boot(load, load), /无效提交/);
  }
  assert.equal(load.mock.callCount(), 0);
});

test('版本请求失败时不加载样式或应用', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, {status: 503}));
  const load = t.mock.fn();
  await assert.rejects(boot(load, load), /版本请求失败/);
  assert.equal(load.mock.callCount(), 0);
});

test('样式加载失败时不执行应用', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({commit: a}));
  const load = t.mock.fn();
  await assert.rejects(boot(async () => { throw new Error('样式失败'); }, load), /样式失败/);
  assert.equal(load.mock.callCount(), 0);
});

test('慢请求显示提示，超时停止，重试成功不清除存储提示', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const warning = {textContent: ''};
  const load = t.mock.fn();
  const request = t.mock.method(globalThis, 'fetch', (_, {signal}) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), {once: true});
  }));
  const failed = assert.rejects(boot(load, load, warning), {name: 'AbortError'});
  t.mock.timers.tick(1999);
  assert.equal(warning.textContent, '');
  t.mock.timers.tick(1);
  assert.match(warning.textContent, /正在加载/);
  t.mock.timers.tick(8000);
  await failed;
  assert.equal(load.mock.callCount(), 0);
  assert.equal(warning.textContent, '');

  request.mock.mockImplementation(async () => Response.json({commit: b}));
  const retry = boot(load, () => {
    assert.equal(warning.textContent, '');
    warning.textContent = '进度可能丢失';
  }, warning);
  t.mock.timers.tick(2000);
  await retry;
  assert.equal(warning.textContent, '进度可能丢失');
});
