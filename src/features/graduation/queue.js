import { emptyQueue, ensure } from './model.js';

export function teamNumber(queue, id) {
  const n = queue.order.indexOf(id) + 1;
  return n ? String(n).padStart(2, '0') + '팀' : '순서 미정';
}

export function inProgress(queue) {
  return Boolean(queue.current || queue.done.length || queue.canceled.length);
}

// 연속 촬영을 먼저 줄이고 같은 점수라면 두세 팀 안에 재등장하는 경우도 줄인다.
// 기본팀 우선일 때도 두 그룹 경계의 연속 촬영을 검사한다.
export function generateOrder(teams, basicsFirst) {
  ensure(teams.length, '확정된 팀이 없습니다.');
  const overlap = teams.map(a => teams.map(b => a.members.filter(id => b.members.includes(id)).length));
  const penalty = (order, i) => {
    const here = order[i];
    return [teams.length * 20, 2, 1].reduce((sum, weight, j) =>
      sum + (i > j ? weight * overlap[here][order[i - j - 1]] : 0), 0);
  };
  const order = teams.map((_, i) => i);
  if (basicsFirst) order.sort((a, b) => Number(teams[b].kind === 'basic') - Number(teams[a].kind === 'basic'));
  const swap = (i, j) => { [order[i], order[j]] = [order[j], order[i]]; };
  for (let pass = 0; pass < teams.length; pass++) {
    let improved = false;
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        if (basicsFirst && teams[order[i]].kind !== teams[order[j]].kind) continue;
        const around = new Set([i, i + 1, i + 2, i + 3, j, j + 1, j + 2, j + 3]);
        const score = () => [...around].reduce((s, k) => k < order.length ? s + penalty(order, k) : s, 0);
        const before = score();
        swap(i, j);
        if (score() < before) improved = true;
        else swap(i, j);
      }
    }
    if (!improved) break;
  }
  return order.map(i => teams[i].id);
}

export function changeQueue(queue, action) {
  const { type, id, direction } = action;
  ensure(queue.order.length, '먼저 촬영 순서를 생성해 주세요.');
  const next = { ...queue, waiting: [...queue.waiting], done: [...queue.done], canceled: [...queue.canceled] };
  const advance = () => { next.current = next.waiting.shift() || null; };
  switch (type) {
    case 'start':
      ensure(!queue.current && queue.waiting.length, '시작할 대기팀이 없습니다.');
      advance();
      break;
    case 'finish':
    case 'skip':
      ensure(id && queue.current === id, '현재 촬영팀이 바뀌었습니다.');
      if (type === 'skip') {
        ensure(queue.waiting.length, '다음 대기팀이 없습니다.');
        next.waiting.push(id);
      } else next.done.push(id);
      advance();
      break;
    case 'cancel':
      ensure(id && (queue.current === id || queue.waiting.includes(id)), '취소할 팀을 확인해 주세요.');
      next.canceled.push(id);
      if (queue.current === id) advance();
      else next.waiting = next.waiting.filter(t => t !== id);
      break;
    case 'undo':
    case 'restore': {
      const list = type === 'undo' ? next.done : next.canceled;
      ensure(list.includes(id), '되돌릴 팀을 확인해 주세요.');
      list.splice(list.indexOf(id), 1);
      next.waiting.unshift(id);
      break;
    }
    case 'move': {
      const from = next.waiting.indexOf(id);
      const to = from + direction;
      ensure(from >= 0 && Math.abs(direction) === 1 && to >= 0 && to < next.waiting.length,
        '대기 중인 팀만 이동할 수 있습니다.');
      next.waiting.splice(from, 1);
      next.waiting.splice(to, 0, id);
      // 시작 전에는 순서대로 번호를 다시 매긴다. 시작 후에는 이미 안내한 팀 번호를 유지한다.
      if (!inProgress(queue)) next.order = [...next.waiting];
      break;
    }
    case 'reset':
      ensure(action.confirmed === true, '초기화 확인이 필요합니다.');
      return emptyQueue(queue.order);
    default:
      throw new Error('지원하지 않는 촬영 작업입니다.');
  }
  return next;
}

export function makeBoard(event, names) {
  const { queue, minutes, anonymous } = event;
  const cards = [queue.current, ...queue.waiting.slice(0, 2)].filter(Boolean).map(id => {
    const team = event.teams.find(t => t.id === id);
    const labels = team.members.map(pid => {
      const name = names.get(pid)?.trim();
      if (!name) return '○○○';
      return anonymous ? (name.length > 1 ? Array.from(name)[0] + '○○' : '○○○') : name;
    });
    return { id, labels };
  });
  return { ...queue, minutes, anonymous, cards };
}

export function position(board, id) {
  if (board.current === id) return { label: '촬영 중', ahead: 0 };
  if (board.done.includes(id)) return { label: '촬영 완료', ahead: null };
  if (board.canceled.includes(id)) return { label: '촬영 취소', ahead: null };
  const index = board.waiting.indexOf(id);
  if (index === -1) return { label: '순서 미정', ahead: null };
  return { label: '대기 중', ahead: index + Number(Boolean(board.current)) };
}
