import { emptyQueue, ensure, isPair, validTeamSize } from './model.js';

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
  const phase = team => isPair(team) ? 2 : basicsFirst && team.kind === 'basic' ? 0 : 1;
  order.sort((a, b) => phase(teams[a]) - phase(teams[b]));
  const swap = (i, j) => { [order[i], order[j]] = [order[j], order[i]]; };
  for (let pass = 0; pass < teams.length; pass++) {
    let improved = false;
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        if (phase(teams[order[i]]) !== phase(teams[order[j]])) continue;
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
  const result = order.map(i => teams[i].id);
  const issue = queueIssue(emptyQueue(result), teams);
  ensure(!issue, issue);
  return result;
}

// 현재 팀을 검사할 때는 완료만 센다. 취소된 팀과 건너뛴 대기팀은 포함하지 않는다.
// 이후 대기팀도 순서대로 점검해 네 번째 촬영을 앞당기는 조작을 저장 전에 막는다.
export function queueIssue(queue, teams) {
  const byId = new Map(teams.map(t => [t.id, t]));
  const counts = new Map();
  for (const id of [...queue.done, queue.current, ...queue.waiting]) {
    if (!id) continue;
    const team = byId.get(id);
    if (!validTeamSize(team)) return teamNumber(queue, id) + ' 인원을 확인하세요. 기본팀은 3~5명, 추가팀은 3명, 네 번째는 2명입니다.';
    for (const pid of team.members) {
      const n = counts.get(pid) || 0;
      if (isPair(team) ? n !== 3 : n >= 3) {
        return teamNumber(queue, id) + ' 순서를 확인하세요. 두 학생 모두 세 번 촬영을 마친 뒤 네 번째로만 2인조를 촬영할 수 있습니다.';
      }
      counts.set(pid, n + 1);
    }
  }
  return '';
}

export function changeQueue(queue, action, teams) {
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
        const skipped = teams.find(t => t.id === id);
        const dependent = next.waiting.findIndex(key => {
          const other = teams.find(t => t.id === key);
          return isPair(other) && other.members.some(pid => skipped.members.includes(pid));
        });
        ensure(dependent !== 0, '바로 다음 2인조가 이 촬영을 기다립니다. ' + (next.waiting.length > 1
          ? '다른 대기팀을 먼저 올려 주세요.' : '현재 촬영을 마치거나 해당 2인조를 먼저 취소해 주세요.'));
        next.waiting.splice(dependent < 0 ? next.waiting.length : dependent, 0, id);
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
      if (isPair(teams.find(t => t.id === id))) next.waiting.push(id);
      else next.waiting.unshift(id);
      break;
    }
    case 'move': {
      const from = next.waiting.indexOf(id);
      const to = from + direction;
      ensure(from >= 0 && Math.abs(direction) === 1 && to >= 0 && to < next.waiting.length,
        '대기 중인 팀만 이동할 수 있습니다.');
      next.waiting.splice(from, 1);
      next.waiting.splice(to, 0, id);
      break;
    }
    case 'reset':
      ensure(action.confirmed === true, '초기화 확인이 필요합니다.');
      return emptyQueue(queue.order);
    default:
      throw new Error('지원하지 않는 촬영 작업입니다.');
  }
  const issue = queueIssue(next, teams);
  if (issue && type === 'cancel') throw new Error(issue + ' 먼저 해당 2인조 촬영을 취소해 주세요.');
  if (issue && type === 'undo') throw new Error(issue + ' 해당 2인조가 촬영 중이면 촬영을, 완료했다면 완료 처리를 먼저 취소해 주세요.');
  if (issue && type === 'restore') throw new Error(issue + ' 취소된 앞선 팀을 먼저 복원해 주세요.');
  ensure(!issue, issue);
  // 이동을 거부할 때는 화면에 표시된 번호로 안내한다. 시작 전 유효한 이동만 번호를 다시 매긴다.
  if (type === 'move' && !inProgress(queue)) next.order = [...next.waiting];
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
