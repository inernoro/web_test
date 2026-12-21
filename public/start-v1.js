// 稳定入口：加载协议变更时请换用新文件名。
export function validate(commit) {
  if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit)) throw new Error('无效提交');
  return commit;
}

function stylesheet(href) {
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = reject;
    document.head.append(link);
  });
}

async function version(warning) {
  const controller = new AbortController();
  const message = '正在加载课程版本，请稍候…';
  const slow = setTimeout(() => {
    if (warning && !warning.textContent) warning.textContent = message;
  }, 2000);
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch('/version.json', {cache: 'no-store', signal: controller.signal});
    if (!response.ok) throw new Error('版本请求失败');
    return validate((await response.json()).commit);
  } finally {
    clearTimeout(slow);
    clearTimeout(timeout);
    if (warning?.textContent === message) warning.textContent = '';
  }
}

export async function boot(style = stylesheet, load = url => import(url), warning) {
  const v = await version(warning);
  await style(new URL(`./lesson.css?v=${v}`, import.meta.url).href);
  await load(new URL(`./app.js?v=${v}`, import.meta.url).href);
}

if (typeof document !== 'undefined') {
  const warning = document.getElementById('warning');
  boot(undefined, undefined, warning).catch(() => {
    warning.textContent ||= '课程加载失败，当前仅可阅读，请刷新重试。';
  });
}
