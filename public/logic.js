export function start(items) {
  return {order: items.map((_, i) => i), round: 1, index: 0, answers: [], history: []};
}

export function score(items, state) {
  const wrong = state.answers.flatMap((choice, i) => {
    const id = state.order[i];
    return items[id].correct === choice ? [] : [id];
  });
  return {right: state.answers.length - wrong.length, wrong};
}

// 从已验证的动作日志取首轮选择，兼容旧存档，不另存一份成绩。
export function firstMistakes(items, state) {
  const answers = [];
  for (const action of state.history) {
    if (action === 'retry') break;
    if (typeof action === 'number') answers.push(action);
  }
  const first = {...start(items), answers};
  return score(items, first).wrong.map(id => ({
    id, chosen: answers[id], correct: items[id].correct
  }));
}

// 数字表示选择；next 确认反馈；retry 只开启错题轮次。
export function step(items, state, action) {
  const {index, order, answers} = state;
  const history = [...state.history, action];
  if (index === order.length) {
    const missed = score(items, state).wrong;
    if (action !== 'retry' || !missed.length) throw new Error('无法复练');
    return {order: missed, round: state.round + 1, index: 0, answers: [], history};
  }
  if (answers.length > index) {
    if (action !== 'next') throw new Error('已作答');
    return {...state, index: index + 1, history};
  }
  if (!Number.isInteger(action) || action < 0 || action >= items[order[index]].options.length) {
    throw new Error('无效选项');
  }
  return {...state, answers: [...answers, action], history};
}

export function restore(items, raw) {
  try {
    const actions = JSON.parse(raw);
    if (!Array.isArray(actions)) return start(items);
    return actions.reduce((state, action) => step(items, state, action), start(items));
  } catch {
    return start(items);
  }
}
