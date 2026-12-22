// 로컬 에뮬레이터 한정. 기존 서비스의 프로젝트 ID, 계정, 데이터는 사용하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase/app';
import { initializeApp as initAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import {
  collection, collectionGroup, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, getFirestore,
  limit, query, serverTimestamp, setDoc, setLogLevel, terminate, updateDoc, writeBatch,
} from 'firebase/firestore';
import { graduationApi } from '../src/features/graduation/graduationApi.js';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const projectId = 'demo-graduation-2026';
const denied = promise => assert.rejects(promise, { code: 'permission-denied' });

async function loadRules(overlap = '') {
  assert.match(host, /^127\.0\.0\.1:\d{1,5}$/);
  const snippet = await readFile(new URL('../firestore/graduation2026.rules', import.meta.url), 'utf8');
  const content = `rules_version = '2';
    service cloud.firestore {
      match /databases/{database}/documents {
        match /battles/{battleId} { allow read, write: if request.auth != null; }
        ${overlap}
        ${snippet}
      }
    }`;
  const result = await fetch(`http://${host}/emulator/v1/projects/${projectId}:securityRules`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }),
  });
  const response = await result.json();
  assert.ok(result.ok, JSON.stringify(response));
  assert.deepEqual(response.issues?.filter(issue => issue.severity === 'ERROR') || [], []);
}

test('졸업 네컷 권한과 동시성', { skip: !host && 'FIRESTORE_EMULATOR_HOST 미설정', timeout: 120000 }, async t => {
  await loadRules();
  setLogLevel('silent');
  const app = initAdmin({ projectId });
  const fixture = adminDb(app);
  const clients = [];
  t.after(async () => {
    await Promise.all(clients.map(async c => { await terminate(c.db); await deleteApp(c.app); }));
    await deleteAdmin(app);
  });
  const classId = 'test-' + randomUUID();
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'legacy', 'h', 'i'];
  const names = new Map(ids.map((id, i) => [id, '학생' + i]));
  const school = fixture.collection('classes').doc(classId);
  const players = [...ids, 'outsider', 'teacher', 'second'];
  const uidFor = id => id === 'legacy' ? 'user-legacy' : id;
  await school.set({ adminId: 'teacher' });
  await Promise.all(players.map(id => school.collection('players').doc(id).set({
    authUid: uidFor(id), role: ['teacher', 'second'].includes(id) ? 'admin' : 'player',
    name: names.get(id) || id, status: id === 'b' ? 'inactive' : 'active',
  })));
  const original = (await school.collection('players').get()).docs.map(d => d.data());

  function client(id, cid = classId) {
    const uid = uidFor(id);
    const app = initializeApp({ projectId }, randomUUID());
    const db = getFirestore(app);
    connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]), uid ? { mockUserToken: { sub: uid } } : {});
    const root = doc(db, 'graduation2026', cid);
    const api = uid && graduationApi(db, cid, uid, id);
    const path = (...parts) => parts.length ? doc(root, ...parts) : root;
    const get = async (...parts) => (await getDocFromServer(path(...parts))).data();
    const send = (type, payload = {}) => api.student({ type, ...payload });
    const apply = (...others) => send('apply', { members: [id, ...others], name: '함께' });
    const reply = (team, agree = true, revision = 1) => send(agree ? 'agree' : 'decline', { id: team, revision });
    const c = { app, db, root, api, path, get, apply, reply, send };
    clients.push(c);
    return c;
  }

  const teacher = client('teacher'), second = client('second'), a = client('a'), b = client('b');
  const c = client('c'), e = client('e'), legacy = client('legacy');
  const outsider = client('outsider'), guest = client(null), stranger = client('other-class');
  const save = async (action, user = teacher) => user.api.admin((await user.get())?.version || 0, action, names);
  const config = values => save({ type: 'settings', ...values });
  const request = id => teacher.get('requests', id);
  const review = async (type, id, fields = {}) => save({ type, id, revision: (await request(id)).revision, ...fields });
  const queue = (type, fields = {}) => save({ type: 'queue', command: { type, ...fields } });
  const basics = [0, 3, 6].map(i => ({ id: 'basic' + i, members: ids.slice(i, i + 3), name: '기본' + i }));

  await t.test('전체 허용 규칙이 겹치면 첫 명단을 저장하지 않는다', async () => {
    const cid = 'overlap-' + randomUUID();
    await fixture.doc('classes/' + cid).set({ adminId: 'teacher' });
    await fixture.doc('classes/' + cid + '/players/a').set({ role: 'player', authUid: 'a' });
    const editor = client('teacher', cid);
    try {
      await loadRules('match /graduation2026/' + cid + '/{rest=**} { allow read, write: if request.auth != null; }');
      await assert.rejects(save({ type: 'roster', ids: ['a'] }, editor), /보안 규칙/);
      assert.equal((await fixture.doc('graduation2026/' + cid).get()).exists, false);
    } finally {
      await loadRules();
    }
  });

  await t.test('기존 계정과 문서 ID가 다른 교사와 30명 규모의 학급', async () => {
    const other = 'linked-' + randomUUID();
    const linkedTeacher = client('legacy', other);
    const classroom = fixture.collection('classes').doc(other);
    const group = Array.from({ length: 30 }, (_, i) => 'member' + i);
    await classroom.set({ adminId: 'different-owner' });
    await classroom.collection('players').doc('legacy').set({ role: 'admin', authUid: uidFor('legacy') });
    await Promise.all(group.map(id => classroom.collection('players').doc(id).set({
      name: '예시 학생', authUid: id, role: 'player',
    })));
    await save({ type: 'roster', ids: group }, linkedTeacher);
    const teams = Array.from({ length: 6 }, (_, i) => ({
      id: 't' + i, name: '예시', members: group.slice(i * 5, i * 5 + 5),
    }));
    await save({ type: 'basics', teams, excludedIds: [] }, linkedTeacher);
    await save({ type: 'settings', enabled: true }, linkedTeacher);
    assert.deepEqual((await client('member29', other).get('schedules', 'member29')).basic.members, group.slice(-5));
    // 새 현황판 탭의 리그 기본 학급과 선택한 학급의 회원 문서 ID가 달라도
    // 서버는 링크 대상 학급의 UID 연결을 사용한다.
    const viewer = graduationApi(legacy.db, other, uidFor('legacy'), 'different-member-id');
    const live = await new Promise((resolve, reject) => {
      const unsubscribe = viewer.watch('board', value => { unsubscribe(); resolve(value); }, reject);
    });
    assert.deepEqual(live.order, []);
    await denied(client('a', other).get('views', 'board'));
    await denied(client('teacher', other).get());
  });

  await t.test('기존 행사가 있는 학급은 검증된 관리자만 복구할 수 있다', async () => {
    const cid = 'restored-' + randomUUID();
    await fixture.doc('graduation2026/' + cid).set({ links: { second: 'second' } });
    await fixture.doc('classes/' + cid + '/players/second').set({ authUid: 'second', role: 'admin' });
    await denied(setDoc(doc(stranger.db, 'classes', cid), { adminId: 'other-class' }));
    await denied(client('other-class', cid).get());
    await setDoc(doc(second.db, 'classes', cid), { adminId: 'second' });
    assert.equal((await client('second', cid).get()).links.second, 'second');
  });

  await t.test('학생 계정 재연결 시 기본팀을 보존하고 이전 계정의 추가팀 동의를 넘기지 않는다', async () => {
    const cid = 'relinked-' + randomUUID();
    const editor = client('teacher', cid), leader = client('a', cid), friend = client('b', cid);
    const replacement = client('new-account', cid);
    const classroom = fixture.collection('classes').doc(cid);
    await classroom.set({ adminId: 'teacher' });
    const selected = ['a', 'b', 'c'];
    for (const id of selected) {
      await classroom.collection('players').doc(id).set({ authUid: id, role: 'player' });
    }
    const edit = data => save(data, editor);
    const roster = { type: 'roster', ids: selected };
    await edit(roster);
    await edit({ type: 'settings', enabled: true, open: true });
    await edit({ type: 'basics', teams: [basics[0]], excludedIds: [] });
    const id = await leader.apply('b', 'c');
    await friend.reply(id);
    await client('c', cid).reply(id);
    await edit({ type: 'approve', id, revision: 1 });
    await edit({ type: 'generate', basicsFirst: true });
    await updateDoc(doc(editor.db, 'classes', cid, 'players', 'b'), { authUid: 'new-account' });
    await denied(friend.get('requests', id));
    await denied(replacement.get('requests', id));
    await assert.rejects(edit(roster), /계정이 바뀐/);
    await assert.rejects(edit({ type: 'generate', basicsFirst: true }), /계정 연결/);
    await assert.rejects(edit({ type: 'queue', command: { type: 'start' } }), /계정 연결/);
    await edit({ type: 'reject', id, revision: 2 });
    await edit(roster);
    await denied(replacement.get('requests', id));
    assert.deepEqual((await replacement.get('schedules', 'b')).basic.members, selected);
    const next = await leader.apply('b', 'c');
    assert.deepEqual((await replacement.get('requests', next)).accepted, ['a']);
  });

  await t.test('기존 리그 권한 회귀 검사와 관리자 사칭 방지', async () => {
    const other = 'regression-' + randomUUID();
    const tf = (...path) => doc(teacher.db, 'classes', other, ...path);
    const af = (...path) => doc(a.db, 'classes', other, ...path);
    await setDoc(tf(), { adminId: 'teacher', name: '검증 학급' });
    await setDoc(af('players', 'a'), { id: 'a', role: 'player', authUid: 'a', status: 'active' });
    await updateDoc(af('players', 'a'), { points: 10, pets: [] });
    await setDoc(af('players', 'a', 'attendance', 'today'), { present: true });
    await setDoc(af('teams', 'test'), { members: ['a'] });
    await setDoc(af('missions', 'test'), { name: '예시' });
    await setDoc(doc(a.db, 'battles', other), { status: 'pending' });
    await setDoc(doc(a.db, 'users', other), { lastJoinedClassId: other });
    await updateDoc(tf(), { battleEnabled: true });
    await updateDoc(tf('players', 'a'), { role: 'recorder' });
    assert.equal((await getDocFromServer(af('players', 'a'))).data().role, 'recorder');
    for (const name of ['players', 'comments', 'myRoomComments', 'contributions']) {
      await getDocsFromServer(query(collectionGroup(a.db, name), limit(1)));
    }
    await denied(updateDoc(af(), { adminId: 'a' }));
    await denied(updateDoc(af('players', 'a'), { role: 'admin' }));
    await denied(updateDoc(af('players', 'a'), { authUid: 'teacher' }));
    await denied(setDoc(af('players', 'duplicate'), { authUid: 'a', role: 'admin' }));
    await denied(setDoc(doc(guest.db, 'battles', other), { status: 'pending' }));
  });

  await t.test('학급별 명단, 연결 계정과 리그 비활성 학생, 미참여자, 외부인', async () => {
    await denied(setDoc(a.root, { participantIds: ids }));
    await save({ type: 'roster', ids });
    assert.equal((await a.get('views', 'settings')).enabled, false);
    await denied(a.get('views', 'board'));
    await config({ enabled: true, open: true });
    await save({ type: 'basics', teams: basics, excludedIds: [] }, second);
    assert.deepEqual((await b.get('schedules', 'b')).basic.members, ['a', 'b', 'c']);
    assert.equal((await legacy.get('schedules', 'legacy')).active, true);
    await denied(outsider.get('views', 'board'));
    assert.equal((await a.get('views', 'board')).anonymous, true);
    await denied(outsider.get('views', 'directory'));
    await assert.rejects(outsider.apply('a', 'b'));
    await denied(a.get());
    await denied(legacy.get());
    await denied(a.get('schedules', 'b'));
    await denied(a.get('claims', 'b'));
    await denied(guest.get('views', 'board'));
    await denied(stranger.get('views', 'board'));
    await denied(stranger.get('views', 'settings'));
    await denied(updateDoc(a.path('views', 'board'), { current: 'fake' }));
    await denied(updateDoc(a.path('views', 'settings'), { open: false }));
    await denied(a.get('guards', 'submission'));
    await denied(updateDoc(doc(a.db, 'classes', classId, 'players', 'a'), { role: 'admin' }));
    await denied(updateDoc(doc(a.db, 'classes', classId, 'players', 'teacher'), { authUid: 'a' }));
    await denied(updateDoc(doc(a.db, 'classes', classId), { adminId: 'a' }));
    await denied(getDocsFromServer(collection(a.db, 'graduation2026')));
    await denied(a.get('views', 'private'));
  });

  await t.test('학생이 명단에 추가되거나 제외될 때 본인 일정과 초대 설정만 갱신된다', async () => {
    await b.send('mute', { muted: true });
    await save({ type: 'roster', ids: [...ids, 'outsider'] });
    assert.equal((await outsider.get('schedules', 'outsider')).active, true);
    assert.equal((await a.get('views', 'directory')).ids.includes('b'), false);
    const id = await c.apply('outsider', 'a');
    await assert.rejects(save({ type: 'roster', ids }));
    await review('reject', id);
    await save({ type: 'roster', ids });
    assert.equal((await outsider.get('schedules', 'outsider')).active, false);
    await denied(outsider.get('views', 'board'));
    await b.send('mute', { muted: false });
  });

  await t.test('초대 차단, 나만 응답, 팀 수정 시 재동의, 거절 정보 비공개', async () => {
    await b.send('mute', { muted: true });
    await assert.rejects(a.apply('b', 'c'), /초대할 수 없는/);
    await denied(updateDoc(a.path('views', 'directory'), { ids }));
    await b.send('mute', { muted: false });
    const id = await a.apply('b', 'legacy');
    await denied(c.get('requests', id));
    await denied(getDocsFromServer(collection(a.root, 'requests')));
    await denied(updateDoc(a.path('requests', id), { accepted: ['a', 'b', 'legacy'], status: 'pending' }));
    await denied(updateDoc(b.path('requests', id), { status: 'confirmed' }));
    await assert.rejects(review('approve', id));
    await assert.rejects(save({ type: 'roster', ids: ids.slice(1) }));
    await b.reply(id);
    await a.send('apply', { id, revision: 1, name: '새 팀', members: ['a', 'b', 'c'] });
    assert.deepEqual((await request(id)).accepted, ['a']);
    await assert.rejects(b.reply(id));
    await b.reply(id, false, 2);
    assert.deepEqual(await a.get('requests', id), {
      leader: 'a', name: '새 팀', members: ['a'], status: 'closed', accepted: [], revision: 3,
    });
    await denied(c.get('requests', id));
  });

  await t.test('화면을 통하지 않은 잘못된 직접 신청·초대·동의도 거부한다', async () => {
    const submit = (members, accepted = ['c']) => {
      const id = c.api.makeId();
      const batch = writeBatch(c.db);
      batch.set(c.path('requests', id), { leader: 'c', name: '', members, accepted, status: 'asking', revision: 1 });
      batch.set(c.path('claims', 'c'), { ids: [id], last: id });
      batch.set(c.path('guards', 'submission'), { teamId: id, at: serverTimestamp() });
      return batch.commit();
    };
    for (const invalid of [['c'], ['c', 'c', 'b'], ['a', 'b', 'd'], ['c', 'a', 'outsider'], ids]) {
      await denied(submit(invalid));
    }
    await denied(submit(['c', 'a', 'b'], ['c', 'b']));
    await b.send('mute', { muted: true });
    await denied(submit(['c', 'a', 'b']));
    await b.send('mute', { muted: false });
    await config({ open: false });
    await denied(submit(['c', 'a', 'b']));
    await config({ open: true });
    await assert.rejects(c.apply('a'), /네 번째/);
    await assert.rejects(c.apply('a', 'b', 'd'), /3명/);
    await denied(submit(['c', 'a']));
    await denied(submit(['c', 'a', 'b', 'd']));
  });

  let approved;
  await t.test('동시 동의, 마감 후 승인, 재편성 시 대표도 재확인', async () => {
    approved = await a.apply('legacy', 'b');
    await Promise.all([legacy.reply(approved), b.reply(approved)]);
    assert.equal((await request(approved)).status, 'pending');
    await config({ open: false });
    await assert.rejects(c.apply('b', 'a'), /마감/);
    await review('approve', approved);
    await assert.rejects(a.reply(approved, false, 2));
    await denied(updateDoc(a.path('requests', approved), { status: 'asking' }));
    await config({ open: true });
    await assert.rejects(review('edit', approved, { members: ['a', 'legacy'], name: '다시' }), /네 번째/);
    await review('edit', approved, { members: ['a', 'legacy', 'b'], name: '다시' });
    assert.deepEqual((await request(approved)).accepted, []);
    await Promise.all([legacy, a, b].map(person => person.reply(approved, true, 3)));
    await review('approve', approved);
  });

  await t.test('3인조 동시 응답과 반려·취소 후 자리 재사용', async () => {
    const d = client('d'), f = client('f');
    const team = await d.apply('c', 'f');
    await Promise.all([c, f].map(person => person.reply(team)));
    assert.equal((await request(team)).status, 'pending');
    await review('reject', team);
    const first = await d.apply('c', 'f');
    const last = await d.apply('e', 'f');
    assert.equal((await d.get('claims', 'd')).ids.length, 2);
    await assert.rejects(d.apply('f'), /네 번째/);
    await f.reply(first, false);
    await f.reply(last, false);
    const next = await d.apply('c', 'f');
    assert.deepEqual((await d.get('claims', 'd')).ids, [next]);
    await d.reply(next, false);
  });

  await t.test('서로 다른 기기에서 대표 신청과 동의가 겹쳐도 3인조 자리를 초과하지 않는다', async () => {
    const otherA = client('a');
    const invitation = await e.apply('a', 'c');
    const replies = await Promise.allSettled([a.apply('c', 'd'), otherA.apply('d', 'e'), a.reply(invitation)]);
    assert.equal(replies.filter(r => r.status === 'fulfilled').length, 1,
      replies.filter(r => r.status === 'rejected').map(r => r.reason.message).join(' / '));
    for (const r of replies.filter(r => r.status === 'rejected')) assert.match(r.reason.message, /승인/);
    const occupied = (await a.get('claims', 'a')).ids;
    assert.equal(occupied.length, 2);
    assert.ok(occupied.includes(approved));
    await assert.rejects(otherA.apply('f'), /네 번째/);
    const released = occupied.find(key => key !== approved);
    await a.reply(released, false);
    if (released !== invitation) await e.reply(invitation, false);
  });

  let third, fourth;
  await t.test('두 명 모두 세 팀이 확정돼야 네 번째 촬영에 동의 가능하고 동시 신청은 한 번만 된다', async () => {
    third = await a.apply('b', 'c');
    await Promise.all([b.reply(third), c.reply(third)]);
    await assert.rejects(a.apply('b'), /네 번째/);
    const directApplication = members => {
      const id = a.api.makeId();
      const batch = writeBatch(a.db);
      batch.set(a.path('requests', id), { leader: 'a', members, accepted: ['a'], name: '', revision: 1, status: 'asking' });
      batch.set(a.path('claims', 'a'), { ids: [approved, third, id], last: id });
      batch.set(a.path('guards', 'submission'), { teamId: id, at: serverTimestamp() });
      return batch.commit();
    };
    await denied(directApplication(['a', 'b']));
    await review('approve', third);
    await assert.rejects(a.apply('b', 'c'), /네 번째/);
    await denied(directApplication(['a', 'b', 'c']));
    const early = await a.apply('c');
    await assert.rejects(c.reply(early), /네 번째/);
    const forged = writeBatch(c.db);
    forged.set(c.path('claims', 'c'), { ids: [third, early], last: early });
    forged.update(c.path('requests', early), { accepted: ['a', 'c'], status: 'pending' });
    await denied(forged.commit());
    await a.reply(early, false);
    const otherA = client('a');
    const attempt = await Promise.allSettled([a.apply('b'), otherA.apply('b')]);
    assert.equal(attempt.filter(r => r.status === 'fulfilled').length, 1);
    assert.match(attempt.find(r => r.status === 'rejected').reason.message, /3개/);
    fourth = attempt.find(r => r.status === 'fulfilled').value;
    await b.reply(fourth);
    await review('approve', fourth);
    await assert.rejects(review('reject', approved), /2인조/);
    await assert.rejects(review('edit', third, { members: ['a', 'b', 'd'], name: '' }), /2인조/);
    await assert.rejects(otherA.apply('f'), /3개/);
    const fakeId = a.api.makeId();
    const batch = writeBatch(a.db);
    batch.set(a.path('claims', 'a'), { ids: [fakeId], last: fakeId });
    batch.set(a.path('guards', 'submission'), { teamId: fakeId, at: serverTimestamp() });
    batch.set(a.path('requests', fakeId), {
      leader: 'a', members: ['a', 'f'], name: '', accepted: ['a'], status: 'asking', revision: 1,
    });
    await denied(batch.commit());
    assert.deepEqual(new Set((await a.get('claims', 'a')).ids), new Set([approved, third, fourth]));
  });

  await t.test('순서, 현황판, 초기화 확인, 오래된 조작과 종료 후 접근 차단', async () => {
    await save({ type: 'generate', basicsFirst: true });
    const version = (await teacher.get()).version;
    await queue('start');
    await assert.rejects(second.api.admin(version, { type: 'queue', command: { type: 'start' } }, names));
    const first = await a.get('views', 'board');
    assert.equal(first.cards.length, 3);
    assert.deepEqual(first.cards[0].labels, ['학○○', '학○○', '학○○']);
    assert.equal(first.waiting.at(-1), fourth);
    await assert.rejects(queue('cancel', { id: third }), /2인조/);
    await assert.rejects(review('reject', approved));
    await queue('finish', { id: first.current });
    assert.equal((await b.get('views', 'board')).current, first.waiting[0]);
    for (const id of first.waiting.slice(0, -1)) await queue('finish', { id });
    const final = await a.get('views', 'board');
    assert.equal(final.current, fourth);
    assert.deepEqual(final.cards[0].labels, ['학○○', '학○○']);
    await assert.rejects(queue('undo', { id: approved }), /네 번째/);
    await queue('finish', { id: fourth });
    await assert.rejects(queue('reset'));
    await queue('reset', { confirmed: true });
    await config({ enabled: false });
    await denied(a.get('views', 'board'));
    await denied(a.get('requests', approved));
    await denied(b.get('schedules', 'b'));
    assert.equal((await teacher.get()).teams.length, 6);
    assert.deepEqual((await school.collection('players').get()).docs.map(d => d.data()), original);
  });

  await t.test('동일 연결에서 현황판을 보는 중 행사를 숨겼다가 다시 공개한다', { timeout: 12000 }, async t => {
    await config({ enabled: true });
    const viewer = client('a');
    let receive;
    const next = () => new Promise(resolve => { receive = resolve; });
    const initial = next();
    const stop = viewer.api.watch('settings', s => receive(s.enabled), error => receive(error));
    t.after(stop);
    assert.equal(await initial, true);
    const live = await new Promise((resolve, reject) => {
      const unsubscribe = viewer.api.watch('board', board => resolve({ board, unsubscribe }), reject);
    });
    t.after(live.unsubscribe);
    const hidden = next();
    await config({ enabled: false });
    assert.equal(await hidden, false);
    live.unsubscribe();
    const visible = next();
    await config({ enabled: true });
    assert.equal(await visible, true);
    assert.deepEqual((await viewer.get('views', 'board')).order, live.board.order);
  });
});
