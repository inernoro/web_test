const origin = 'https://map-draft-worker-codex-prd-agent.miduo.org';

export function mode(win) {
  if (!new URLSearchParams(win.location.search).getAll('map').includes('1')) return 'local';
  if (win.parent !== win) {
    try {
      const from = win.location.ancestorOrigins?.[0] ?? new URL(win.document.referrer).origin;
      if (from === origin) return 'cloud';
    } catch { /* 无法验证父窗 */ }
  }
  return 'readonly';
}
export const embedded = win => mode(win) === 'cloud';

const messages = new Map([
  ['LESSON_VERSION', '课程版本已更新，请重新打开 MAP 课程。'],
  ['LESSON_INVALID_ACTION', '操作与进度不符，请刷新进度。'],
  ['LESSON_STORAGE_UNAVAILABLE', '账号存储暂不可用，请稍后刷新进度。'],
  ['SESSION_ENDED', '登录已失效，请重新登录 MAP 并打开课程。']
]);
export const explanation = code => messages.get(code) ?? '请检查网络后刷新进度，或重新打开 MAP 课程。';

export function checkLocal(store, key, previous, remove = false) {
  const raw = store.getItem(key);
  if (remove && raw === previous) store.removeItem(key);
  return {raw, changed:raw !== previous};
}

export function request(win, payload, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const id = win.crypto.randomUUID();
    const parent = win.parent;
    function finish(result) {
      clearTimeout(timer);
      win.removeEventListener('message', receive);
      if (result) resolve(result);
      else reject(new Error('同步失败'));
    }
    function receive({source, origin: from, data}) {
      if (source !== parent || from !== origin || data?.type !== 'map:lesson:result' || data.id !== id) return;
      finish(['ok','error','conflict'].includes(data.status) ? data : null);
    }
    const timer = setTimeout(() => finish(null), timeout);
    win.addEventListener('message', receive);
    try { parent.postMessage({...payload, type:'map:lesson:request', id}, origin); }
    catch { finish(null); }
  });
}

export function session(version, send, replay) {
  let confirmed = [], revision, busy = false, locked = true, allowImport = false;
  return async function run(op, value) {
    if (busy || (op !== 'load' && locked) || (op === 'import' && !allowImport)) throw new Error('请刷新进度');
    busy = locked = true;
    try {
      const payload = {version, op};
      if (revision !== undefined) payload.revision = revision;
      if (op === 'step') payload.action = value;
      if (op === 'import') {
        if (!Array.isArray(value) || !value.length) throw new Error('无效存档');
        replay([...value]);
        payload.history = value;
      }
      const {status, progress, code} = await send(payload);
      if (status === 'error') throw Object.assign(new Error(explanation(code)), {code});
      if (!['ok','conflict'].includes(status)) throw new Error('回执异常');
      const {history, revision: rev} = progress;
      if (typeof rev !== 'string' || !rev.trim() || rev !== rev.trim() || typeof progress.allowImport !== 'boolean' || !Array.isArray(history)) throw new Error('无效进度');
      const state = replay([...history]);
      if (status === 'ok' && op !== 'load') {
        const expected = op === 'reset' ? [] : op === 'import' ? value : [...confirmed, value];
        if (JSON.stringify(history) !== JSON.stringify(expected)) throw new Error('确认记录不匹配');
      }
      confirmed = [...history];
      revision = rev;
      allowImport = progress.allowImport === true;
      locked = false;
      return {state, revision, allowImport, conflict:status === 'conflict'};
    } finally { busy = false; }
  };
}
