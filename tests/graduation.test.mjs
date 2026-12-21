import test from 'node:test';
import assert from 'node:assert/strict';
import {
  affectedTeams, answer, approve, changedStudents, draftBasics, emptyQueue, initialSelection, inspectTeams, invitation, newEvent,
  requireComplete, reserve, sortByName, validateInvitation,
} from '../src/features/graduation/model.js';
import { changeQueue, generateOrder, makeBoard, position, teamNumber } from '../src/features/graduation/queue.js';

const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const basic = (id, ...members) => ({ id, kind: 'basic', members, name: '' });
const extra = (id, ...members) => ({ ...basic(id, ...members), kind: 'extra' });
const basics = [basic('1', 'a', 'b'), basic('2', 'c', 'd'), basic('3', 'e', 'f')];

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

test('자동 편성은 2~80명에서 누락·한 명짜리 팀·중복 없이 균등하게 배정한다', () => {
  for (let count = 2; count <= 80; count++) {
    const all = Array.from({ length: count }, (_, i) => String(i));
    let id = 0;
    const teams = draftBasics(all, () => String(++id), () => 0.52);
    const sizes = teams.map(t => t.members.length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
    assert.ok(inspectTeams(all, [], teams).valid);
  }
  assert.throws(() => draftBasics(['a'], () => '1'));
});

test('기본팀 미배정·중복·명단 외 학생·팀 크기와 비공개 제외를 구분한다', () => {
  const invalid = [...basics, basic('4', 'a', 'b', 'c', 'd', 'e', 'x'), basic('5', 'a', 'a')];
  const check = inspectTeams(ids, ['c'], invalid);
  assert.deepEqual(check.missing, ['g']);
  assert.deepEqual(check.duplicates, ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(check.conflicts, ['c']);
  assert.deepEqual(check.invalid.map(t => t.id), ['4', '5']);
  assert.throws(() => requireComplete({ participantIds: ids, excludedIds: [], teams: basics }));
  assert.ok(inspectTeams(ids, ['g'], [...basics, extra('x', 'a', 'g')]).valid);
  assert.ok(!inspectTeams(ids, ['g'], [...basics, extra('1', 'a', 'g')]).valid);
});

test('대표 포함 2~5명, 중복·거부 설정·명단 밖 초대를 검사한다', () => {
  for (const invalid of [['a'], ['a', 'a'], ['b', 'c'], ['a', 'x'], ids]) {
    assert.throws(() => validateInvitation('a', invalid, ids, ids));
  }
  assert.throws(() => validateInvitation('a', ['a', 'b'], ['a'], ids));
  validateInvitation('a', ['a', 'b'], ['b'], ids);
  validateInvitation('a', ids.slice(0, 5), ids, ids);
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

test('추가팀은 세 개, 기본팀 포함 확정 촬영은 네 번까지다', () => {
  const event = { ...newEvent(), participantIds: ids, excludedIds: ['g'], teams: basics };
  for (let i = 1; i < 4; i++) {
    const team = invitation({ leader: 'a', members: ['a', ids[i]], name: '' });
    event.teams = approve(event, { ...answer(team, ids[i], true), id: 'e' + i });
  }
  const check = inspectTeams(ids, ['g'], event.teams);
  assert.equal(check.valid, true);
  assert.deepEqual(check.counts.get('a'), { basic: 1, extra: 3 });
  assert.deepEqual(check.counts.get('g'), { basic: 0, extra: 0 });
  assert.throws(() => approve(event, { id: 'e4', status: 'pending', members: ['a', 'g'], accepted: ['a', 'g'] }));
  assert.throws(() => reserve(['1', '2', '3'], '4'));
  assert.deepEqual(reserve(['1', '2', '3'], '2'), ['1', '2', '3']);
});

test('확정팀을 한 번씩 배치하고 기본팀 우선과 연속 촬영 간격을 지킨다', () => {
  const teams = [extra('4', 'a', 'b'), ...basics, extra('5', 'c', 'e')];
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

test('순서 이동, 촬영 완료 후 자동 전환, 건너뛰기, 취소 복원과 초기화 확인', () => {
  let q = emptyQueue(['a', 'b', 'c', 'd']);
  const apply = (type, id, direction) => { q = changeQueue(q, { type, id, direction }); };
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
  assert.deepEqual(changeQueue(q, { type: 'reset', confirmed: true }), emptyQueue(['b', 'a', 'c', 'd']));
  while (q.current) apply('finish', q.current);
  assert.equal(q.done.length, 4);
  assert.equal(q.current, null);
  assert.throws(() => apply('start'));
});

test('현황판은 최대 세 팀만, 익명 표시에서 원래 이름·학생 ID·관리 정보는 제외한다', () => {
  const event = { ...newEvent(), participantIds: ids, excludedIds: ['g'], teams: [...basics, extra('4', 'b', 'g')] };
  const names = new Map(ids.map(id => [id, '홍길동']));
  event.queue = changeQueue(emptyQueue(['1', '2', '3', '4']), { type: 'start' });
  const view = makeBoard(event, names);
  assert.deepEqual(view.cards.map(c => c.id), ['1', '2', '3']);
  assert.deepEqual(view.cards[0].labels, ['홍○○', '홍○○']);
  assert.doesNotMatch(JSON.stringify(view), /홍길동|members|participantIds|excludedIds|links|accepted|"a"/);
  assert.equal(makeBoard({ ...event, anonymous: false }, names).cards[0].labels[0], '홍길동');
});
