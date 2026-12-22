import test from 'node:test';
import assert from 'node:assert/strict';
import {
  affectedTeams, answer, approve, changedStudents, draftBasics, emptyQueue, initialSelection, inspectTeams, invitation, newEvent,
  basicSizes, nextExtraSize, requireComplete, reserve, sortByName, teacherExtraSize, validateInvitation,
} from '../src/features/graduation/model.js';
import { changeQueue, generateOrder, makeBoard, position, queueIssue, teamNumber } from '../src/features/graduation/queue.js';

const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const basic = (id, ...members) => ({ id, kind: 'basic', members, name: '' });
const extra = (id, ...members) => ({ ...basic(id, ...members), kind: 'extra' });
const basics = [basic('1', 'a', 'b', 'c'), basic('2', 'd', 'e', 'f')];
const triples = [extra('3', 'a', 'b', 'd'), extra('4', 'a', 'b', 'e')];
const pair = extra('5', 'a', 'b');
const mixed = [...basics, ...triples, pair];

test('교직원과 비활성 학생 기본 제외, 기존 명단은 변경하지 않는다', () => {
  const roster = [
    { id: 'a', name: '이별' }, { id: 'b', name: '김별', role: 'recorder', status: 'active' },
    { id: 'c', role: 'teacher' }, { id: 'd', role: 'admin' }, { id: 'e', status: 'inactive' },
    { id: 'f', isOwner: true },
  ];
  const before = structuredClone(roster);
  assert.deepEqual(initialSelection(roster), ['a', 'b']);
  assert.deepEqual(sortByName(roster.slice(0, 2)).map(p => p.id), ['b', 'a']);
  assert.deepEqual(roster, before);
});

test('명단 제외와 연결 변경이 영향을 주는 팀만 분류하고 종료된 신청은 빼 둔다', () => {
  const event = { ...newEvent(), participantIds: ids, links: { first: 'a', second: 'b' },
    teams: [...basics, extra('4', 'a', 'c')] };
  const students = ids.slice(0, 6).map(id => ({ id, authUid: id === 'a' ? 'first' : 'new-' + id }));
  const changes = changedStudents(event, students);
  assert.deepEqual(changes, ['b', 'g']);
  const requests = [
    { ...extra('5', 'a', 'b'), status: 'pending' }, { ...extra('6', 'b', 'e'), status: 'closed' },
  ];
  assert.deepEqual(affectedTeams(event, requests, ids, changes).map(t => t.id), ['5']);
  assert.deepEqual(affectedTeams(event, requests, ids.slice(1), changes).map(t => t.id), ['1', '4', '5']);
});

test('24명은 기본 3명씩 8팀, 인원을 바꿔도 남는 학생이나 2인조가 없다', () => {
  assert.deepEqual(basicSizes(24), Array(8).fill(3));
  assert.deepEqual(basicSizes(24, 4), Array(6).fill(4));
  assert.deepEqual(basicSizes(24, 5), [5, 5, 5, 5, 4]);
  assert.deepEqual(basicSizes(23), [4, 4, 3, 3, 3, 3, 3]);
  assert.deepEqual(basicSizes(2), []);
  assert.throws(() => basicSizes(24, 2));
  for (let count = 3; count <= 80; count++) {
    const all = Array.from({ length: count }, (_, i) => String(i));
    let id = 0;
    for (const target of [3, 4, 5]) {
      const teams = draftBasics(all, () => String(++id), target, () => 0.52);
      const sizes = teams.map(t => t.members.length);
      assert.deepEqual(sizes, basicSizes(count, target));
      assert.ok(Math.min(...sizes) >= 3 && Math.max(...sizes) <= 5);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
      assert.ok(inspectTeams(all, [], teams).valid);
    }
  }
  assert.throws(() => draftBasics(['a', 'b'], () => '1'));
});

test('기본팀 미배정·중복·명단 외 학생·팀 크기와 비공개 제외를 구분한다', () => {
  const invalid = [...basics, basic('4', 'a', 'b', 'c', 'd', 'e', 'x'), basic('5', 'a', 'a')];
  const check = inspectTeams(ids, ['c'], invalid);
  assert.deepEqual(check.missing, ['g']);
  assert.deepEqual(check.duplicates, ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(check.conflicts, ['c']);
  assert.deepEqual(check.invalid.map(t => t.id), ['4', '5']);
  assert.throws(() => requireComplete({ participantIds: ids, excludedIds: [], teams: basics }));
  assert.ok(inspectTeams(ids, ['g'], [...basics, extra('x', 'a', 'b', 'g')]).valid);
  assert.ok(!inspectTeams(ids, ['g'], [...basics, extra('1', 'a', 'b', 'g')]).valid);
  assert.equal(inspectTeams(ids, ['g'], [basic('x', 'a', 'b')]).invalid.length, 1);
  assert.equal(inspectTeams(ids, ['g'], [...basics, extra('x', 'a', 'b', 'c', 'd')]).invalid.length, 1);
});

test('대표 포함 2~3명, 중복·거부 설정·명단 밖 초대를 검사한다', () => {
  for (const invalid of [['a'], ['a', 'a'], ['b', 'c'], ['a', 'x'], ids.slice(0, 4), ids]) {
    assert.throws(() => validateInvitation('a', invalid, ids, ids));
  }
  assert.throws(() => validateInvitation('a', ['a', 'b'], ['a'], ids));
  validateInvitation('a', ['a', 'b'], ['b'], ids);
  validateInvitation('a', ids.slice(0, 3), ids, ids);
});

test('대표 외 전원 동의 후 승인, 수정 시 동의 무효, 거절과 취소는 같은 결과', () => {
  const first = invitation({ leader: 'a', members: ['a', 'b', 'c'], name: ' 햇살 ' });
  assert.deepEqual(first.accepted, ['a']);
  assert.equal(first.name, '햇살');
  const second = answer(first, 'b', true);
  assert.equal(second.status, 'asking');
  assert.deepEqual(answer(second, 'a', false), answer(second, 'c', false));
  assert.deepEqual(answer(second, 'c', false).members, ['a']);
  assert.throws(() => answer(first, 'x', true));
  assert.throws(() => answer(second, 'b', true));
  assert.throws(() => approve(newEvent(), second));
  const pending = answer(second, 'c', true);
  assert.equal(pending.status, 'pending');
  assert.throws(() => answer({ ...pending, status: 'confirmed' }, 'a', false));
  assert.deepEqual(invitation(pending, 2, true).accepted, []);
  assert.deepEqual(invitation(pending, 2).accepted, ['a']);
});

test('기본팀과 3인조 두 팀이 확정된 사람에게만 네 번째 2인조가 열린다', () => {
  const confirmed = triples.map(t => ({ ...t, status: 'confirmed' }));
  assert.equal(nextExtraSize(basics[0], []), 3);
  assert.equal(nextExtraSize(basics[0], confirmed.slice(0, 1)), 3);
  for (const status of ['asking', 'pending']) {
    assert.equal(nextExtraSize(basics[0], [confirmed[0], { ...triples[1], status }]), 0);
  }
  assert.equal(nextExtraSize(basics[0], confirmed), 2);
  assert.equal(nextExtraSize(basic('x', 'a', 'b'), confirmed), 0);
  assert.equal(nextExtraSize(basics[0], [...confirmed, pair]), 0);
  assert.equal(nextExtraSize(null, confirmed), 3);
  assert.equal(nextExtraSize(null, [...confirmed, confirmed[0]]), 0);
});

test('둘 중 한 명만 네 번째이거나 네 번째가 3인조이면 승인을 막는다', () => {
  const event = { ...newEvent(), participantIds: ids, excludedIds: ['g'], teams: basics };
  const confirm = team => approve(event, { ...team, status: 'pending', accepted: team.members });
  for (const team of triples) {
    assert.throws(() => confirm(pair), /네 번째/);
    event.teams = confirm(team);
  }
  assert.equal(teacherExtraSize(event, 'a'), 2);
  assert.equal(teacherExtraSize(event, 'd'), 3);
  assert.throws(() => confirm(extra('wrong', 'a', 'd')), /네 번째/);
  assert.throws(() => confirm(extra('wrong', 'a', 'b', 'd')), /네 번째/);
  assert.deepEqual(inspectTeams(ids, ['g'], [...event.teams, extra('x', 'a', 'd')]).wrongRound, ['d']);
  assert.deepEqual(inspectTeams(ids, ['g'], [...event.teams, extra('x', 'a', 'b', 'd')]).wrongRound, ['a', 'b']);
  event.teams = confirm(pair);
  const check = inspectTeams(ids, ['g'], event.teams);
  assert.equal(check.valid, true);
  assert.deepEqual(check.counts.get('a'), { basic: 1, extra: 3 });
  assert.deepEqual(check.counts.get('g'), { basic: 0, extra: 0 });
  assert.equal(teacherExtraSize(event, 'a'), 0);
  assert.equal(teacherExtraSize(event, 'a', pair.id), 2);
  assert.throws(() => approve(event, { id: 'e4', status: 'pending', members: ['a', 'g'], accepted: ['a', 'g'] }));
  assert.throws(() => reserve(['1', '2', '3'], '4'));
  assert.deepEqual(reserve(['1', '2', '3'], '2'), ['1', '2', '3']);
});

test('기본 촬영 제외 학생은 3인조 세 번까지 가능하며 2인조를 찍지 않는다', () => {
  const teams = [...basics, extra('e1', 'a', 'b', 'g'), extra('e2', 'c', 'd', 'g'), extra('e3', 'e', 'f', 'g')];
  assert.equal(inspectTeams(ids, ['g'], teams).valid, true);
  assert.deepEqual(inspectTeams(ids, ['g'], [...teams, extra('x', 'f', 'g')]).wrongRound, ['f', 'g']);
  assert.equal(teacherExtraSize({ teams, excludedIds: ['g'] }, 'g'), 0);
  assert.equal(teacherExtraSize({ teams, excludedIds: ['g'] }, 'g', 'e3'), 3);
});

test('확정팀을 한 번씩 배치하고 기본팀 우선과 연속 촬영 간격을 지킨다', () => {
  const teams = [extra('4', 'a', 'b', 'c'), ...basics, basic('3', 'g', 'h', 'i'), extra('5', 'd', 'e', 'f')];
  assert.throws(() => generateOrder([], true));
  for (const first of [true, false]) {
    const order = generateOrder(teams, first);
    assert.deepEqual([...order].sort(), ['1', '2', '3', '4', '5']);
    if (first) assert.deepEqual(order.slice(0, 3).sort(), ['1', '2', '3']);
    const people = order.map(id => teams.find(t => t.id === id).members);
    for (let i = 1; i < people.length; i++) {
      assert.equal(people[i].some(id => people[i - 1].includes(id)), false);
    }
  }
});

test('24명 전원 또는 일부만 네 번째에 참여해도 각자 세 번 이후에만 둘이 찍는다', () => {
  const students = Array.from({ length: 24 }, (_, i) => 'p' + i);
  const rounds = [0, 1, 2].flatMap(round => Array.from({ length: 8 }, (_, i) => {
    const members = [0, 1, 2].map(k => students[k * 8 + (i + k * round) % 8]);
    return (round === 0 ? basic : extra)(round + '-' + i, ...members);
  }));
  const pairs = Array.from({ length: 12 }, (_, i) => extra('pair' + i, students[i], students[i + 12]));
  for (const count of [12, 3, 0]) {
    const teams = [...pairs.slice(0, count), ...rounds];
    assert.equal(inspectTeams(students, [], teams).valid, true);
    for (const first of [true, false]) {
      const order = generateOrder(teams, first);
      assert.equal(order.length, 24 + count);
      assert.equal(new Set(order).size, order.length);
      if (first) assert.ok(order.slice(0, 8).every(id => id.startsWith('0-')));
      const history = new Map(students.map(id => [id, []]));
      let q = changeQueue(emptyQueue(order), { type: 'start' }, teams);
      while (q.current) {
        const { members } = teams.find(t => t.id === q.current);
        for (const id of members) history.get(id).push(members.length);
        q = changeQueue(q, { type: 'finish', id: q.current }, teams);
      }
      assert.deepEqual(q.done, order);
      for (const [id, sizes] of history) {
        const fourth = pairs.slice(0, count).some(t => t.members.includes(id));
        assert.deepEqual(sizes, fourth ? [3, 3, 3, 2] : [3, 3, 3]);
      }
    }
  }
});

test('이동·건너뛰기·취소·복원·완료 취소로 네 번째 2인조를 앞당길 수 없다', () => {
  let q = emptyQueue(mixed.map(t => t.id));
  const apply = (type, id, direction) => { q = changeQueue(q, { type, id, direction }, mixed); };
  assert.throws(() => apply('move', '5', -1), /05팀.*네 번째/);
  assert.throws(() => apply('cancel', '1'), /먼저 해당 2인조/);
  assert.throws(() => generateOrder([...basics, pair], true), /네 번째/);
  assert.match(queueIssue(emptyQueue(['1', '2', '3', '5', '4']), mixed), /네 번째/);
  assert.match(queueIssue(emptyQueue(['x']), [basic('x', 'a', 'b')]), /인원/);
  apply('start');
  apply('skip', '1');
  assert.deepEqual(q.waiting, ['3', '4', '1', '5']);
  apply('finish', '2');
  apply('finish', '3');
  apply('finish', '4');
  assert.equal(q.current, '1');
  assert.throws(() => apply('skip', '1'), /기다립니다/);
  assert.throws(() => apply('cancel', '1'), /먼저 해당 2인조/);
  apply('cancel', '5');
  apply('cancel', '1');
  assert.throws(() => apply('restore', '5'), /네 번째/);
  apply('restore', '1');
  apply('restore', '5');
  apply('start');
  apply('finish', '1');
  assert.equal(q.current, '5');
  assert.throws(() => apply('undo', '3'), /네 번째/);
  apply('finish', '5');
  assert.throws(() => apply('undo', '4'), /네 번째/);
  apply('undo', '5');
  apply('undo', '3');
  assert.deepEqual(q.waiting, ['3', '5']);
});

test('순서 이동, 촬영 완료 후 자동 전환, 건너뛰기, 취소 복원과 초기화 확인', () => {
  const teams = ['a', 'b', 'c', 'd'].map(id => basic(id, id + '1', id + '2', id + '3'));
  let q = emptyQueue(teams.map(t => t.id));
  const apply = (type, id, direction) => { q = changeQueue(q, { type, id, direction }, teams); };
  assert.throws(() => apply('move', 'a', -1));
  apply('move', 'b', -1);
  assert.equal(teamNumber(q, 'b'), '01팀');
  apply('start');
  assert.equal(position(q, 'c').ahead, 2);
  assert.throws(() => apply('finish', 'a'));
  apply('skip', 'b');
  assert.equal(q.current, 'a');
  assert.equal(position(q, 'b').ahead, 3);
  apply('move', 'b', -1);
  assert.equal(teamNumber(q, 'b'), '01팀');
  apply('finish', 'a');
  assert.equal(q.current, 'c');
  assert.equal(position(q, 'a').label, '촬영 완료');
  apply('cancel', 'c');
  assert.equal(q.current, 'b');
  assert.deepEqual(q.canceled, ['c']);
  apply('undo', 'a');
  apply('restore', 'c');
  assert.deepEqual(q.waiting, ['c', 'a', 'd']);
  assert.throws(() => apply('reset'));
  assert.deepEqual(changeQueue(q, { type: 'reset', confirmed: true }, teams), emptyQueue(['b', 'a', 'c', 'd']));
  while (q.current) apply('finish', q.current);
  assert.equal(q.done.length, 4);
  assert.equal(q.current, null);
  assert.throws(() => apply('start'));
});

test('현황판은 최대 세 팀만, 익명 표시에서 원래 이름·학생 ID·관리 정보는 제외한다', () => {
  const event = { ...newEvent(), participantIds: ids, excludedIds: ['g'], teams: mixed };
  const names = new Map(ids.map(id => [id, '홍길동']));
  event.queue = changeQueue(emptyQueue(mixed.map(t => t.id)), { type: 'start' }, mixed);
  const view = makeBoard(event, names);
  assert.deepEqual(view.cards.map(c => c.id), ['1', '2', '3']);
  assert.deepEqual(view.cards[0].labels, ['홍○○', '홍○○', '홍○○']);
  assert.doesNotMatch(JSON.stringify(view), /홍길동|members|participantIds|excludedIds|links|accepted|"a"/);
  assert.equal(makeBoard({ ...event, anonymous: false }, names).cards[0].labels[0], '홍길동');
});
