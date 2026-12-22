import {
  collection, doc, getDocFromServer, getDocsFromServer, onSnapshot, query, runTransaction, serverTimestamp, where,
} from 'firebase/firestore';
import {
  activeRequest, affectedTeams, answer, approvalIssue, approve, changedStudents, emptyQueue, ensure,
  extraSizeNotice, invitation, isPair, isStudent, newEvent, nextExtraSize, requireComplete, reserve, validateInvitation,
} from './model.js';
import { changeQueue, generateOrder, inProgress, makeBoard } from './queue.js';

const changed = '다른 기기에서 변경했어요. 최신 내용을 확인하고 다시 시도해 주세요.';
const denied = '이 학급의 졸업 네컷을 이용할 권한이 없습니다.';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const read = async (tx, ref) => (await tx.get(ref)).data();
const playerList = snapshot => snapshot.docs.map(d => {
  const { name, authUid, status, role } = d.data();
  return { id: d.id, name, authUid, status, role };
});

function invalidateQueue(event) {
  ensure(!inProgress(event.queue), '진행 중인 촬영을 먼저 초기화해 주세요.');
  event.queue = emptyQueue();
}

function syncBasics(tx, root, before, after) {
  const assignment = (event, id) => ({
    active: event.participantIds.includes(id),
    basic: event.teams.find(t => t.kind === 'basic' && t.members.includes(id)) || null,
  });
  for (const id of new Set([...before.participantIds, ...after.participantIds])) {
    const next = assignment(after, id);
    if (!same(next, assignment(before, id))) tx.set(doc(root, 'schedules', id), next);
  }
}

export function graduationApi(db, classId, uid, me) {
  ensure(classId && uid && me && ![classId, uid, me].some(id => id.includes('/')), denied);
  const root = doc(db, 'graduation2026', classId);
  const school = doc(db, 'classes', classId);
  const players = collection(school, 'players');
  const player = doc(players, me);
  const requests = collection(root, 'requests');
  const mine = query(requests, where('members', 'array-contains', me));
  const settings = doc(root, 'views', 'settings');
  const directory = doc(root, 'views', 'directory');
  const submission = doc(root, 'guards', 'submission');
  const board = doc(root, 'views', 'board');
  const schedule = doc(root, 'schedules', me);
  const claims = doc(root, 'claims', me);
  let rulesChecked = false;

  // 기존 전체 허용 규칙이 남아 있으면 새 명단을 저장하기 전에 중지한다.
  // 데이터가 없는 전용 경로만 검사하며 실제 권한 판정은 각 문서의 보안 규칙이 맡는다.
  async function checkRules() {
    if (rulesChecked) return;
    try {
      await getDocFromServer(doc(root, 'guards', 'rulesRequired'));
    } catch (error) {
      if (error.code !== 'permission-denied') throw error;
      rulesChecked = true;
      return;
    }
    throw new Error('졸업 네컷 보안 규칙을 먼저 적용하고 기존 전체 허용 규칙을 확인해 주세요.');
  }

  function watch(key, receive, fail) {
    const target = { root, school, players, requests, mine, settings, directory, board, schedule }[key];
    return onSnapshot(target, { includeMetadataChanges: true }, snap => {
      // 인증이 바뀐 직후 이전 세션의 캐시나 아직 승인되지 않은 변경을 표시하지 않는다.
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
      if (key === 'players') receive(playerList(snap));
      else if (key === 'school') receive(snap.data()?.adminId || null);
      else if (key === 'requests' || key === 'mine') {
        receive(snap.docs.map(d => ({ ...d.data(), id: d.id, kind: 'extra' })));
      } else receive(snap.data() || null);
    }, fail);
  }

  // 동의하거나 대표로 신청한 팀만 자리를 차지한다. 초대만 받아서는 한도가 줄지 않는다.
  async function claim(tx, id, size, basic) {
    const before = (await read(tx, claims))?.ids || [];
    const prior = before.filter(key => key !== id);
    let accepted = [];
    if (prior.length) {
      // 종료되거나 재편성되어 더 이상 볼 수 없는 신청은 제외하고,
      // 내 앞선 동의·확정만 트랜잭션 안에서 다시 확인한다.
      const visible = await getDocsFromServer(mine);
      const relevant = visible.docs.filter(d => prior.includes(d.id) && d.data().accepted.includes(me));
      const snapshots = await Promise.all(relevant.map(d => tx.get(d.ref)));
      accepted = snapshots.filter(s => s.data()?.accepted.includes(me)).map(s => ({ ...s.data(), id: s.id }));
    }
    const ids = reserve(accepted.map(t => t.id), id);
    const expected = nextExtraSize(basic, accepted);
    const issue = extraSizeNotice(expected, size);
    ensure(!issue, issue);
    tx.set(claims, { ids, last: id });
    return before;
  }

  async function student(action) {
    await checkRules();
    const ref = action.id ? doc(requests, action.id) : doc(requests);
    let lastAgreementCount;
    let observedClaims;
    const submit = () => runTransaction(db, async tx => {
      observedClaims = undefined;
      lastAgreementCount = undefined;
      const [person, config, personal] = await Promise.all([player, settings, schedule].map(r => read(tx, r)));
      ensure(person?.authUid === uid && isStudent(person) && config?.enabled && personal?.active, denied);
      if (action.type === 'mute') {
        const { ids } = await read(tx, directory);
        tx.update(directory, { ids: action.muted ? ids.filter(id => id !== me) : [...new Set([...ids, me])] });
        return;
      }
      ensure(config.open || action.type === 'decline', '추가팀 신청이 마감됐어요.');
      const old = action.id ? await read(tx, ref) : null;
      if (action.id) ensure(old && activeRequest(old) && old.revision === action.revision, changed);
      let next;
      if (action.type === 'apply') {
        ensure(!old || old.leader === me, denied);
        const { ids } = await read(tx, directory);
        validateInvitation(me, action.members, ids, [me, ...ids]);
        next = invitation({ ...action, leader: me }, (old?.revision || 0) + 1);
        observedClaims = await claim(tx, ref.id, next.members.length, personal.basic);
        // 교사의 명단 변경과만 충돌하도록, 모든 학생이 읽는 초대 목록과 분리한다.
        tx.set(submission, { teamId: ref.id, at: serverTimestamp() });
      } else {
        ensure(old && ['agree', 'decline'].includes(action.type), denied);
        next = answer(old, me, action.type === 'agree');
        if (action.type === 'agree') {
          lastAgreementCount = old.accepted.length;
          observedClaims = await claim(tx, ref.id, next.members.length, personal.basic);
        }
      }
      tx.set(ref, next);
      return ref.id;
    });
    // 동시 신청 시 규칙 평가가 SDK의 충돌 재시도보다 먼저 오래된 쓰기를 거부할 수 있다.
    // 본인 예약이나 같은 팀의 동의가 실제로 갱신된 경우에만 최신 상태로 다시 검사한다.
    for (let attempt = 0; ; attempt++) {
      try {
        return await submit();
      } catch (error) {
        if (attempt >= 4 || !observedClaims || error.code !== 'permission-denied') throw error;
        const latestClaims = (await getDocFromServer(claims)).data()?.ids || [];
        if (!same(latestClaims, observedClaims)) continue;
        if (action.type !== 'agree') throw error;
        const latest = (await getDocFromServer(ref)).data();
        if (latest?.status !== 'asking' || latest.revision !== action.revision
          || latest.accepted.includes(me) || latest.accepted.length <= lastAgreementCount) throw error;
      }
    }
  }

  async function classRoster(owner) {
    const current = playerList(await getDocsFromServer(players));
    const eligible = current.filter(p => isStudent(p) && (!owner || p.authUid !== owner));
    return { current, eligible };
  }

  async function saveRoster(tx, event, ids, owner) {
    const dir = await read(tx, directory);
    const { current, eligible } = await classRoster(owner);
    ensure(ids.length > 0 && new Set(ids).size === ids.length && ids.every(id => eligible.some(p => p.id === id)),
      '현재 학급의 학생 명단을 다시 확인해 주세요.');
    const linked = eligible.filter(p => ids.includes(p.id) && p.authUid);
    const changedIds = changedStudents(event, eligible);
    if (changedIds.length || event.participantIds.some(id => !ids.includes(id))) {
      // Web SDK의 컬렉션 조회는 트랜잭션 밖에서 수행되므로, 조회 중 신청이 생기면 재검사한다.
      await read(tx, submission);
      const applications = (await getDocsFromServer(requests)).docs.map(d => ({ ...d.data(), kind: 'extra' }));
      ensure(!affectedTeams(event, applications, ids, changedIds).length,
        '제외되거나 계정이 바뀐 학생의 팀을 먼저 재편성하거나 반려해 주세요.');
    }
    if (!same([...ids].sort(), [...event.participantIds].sort())) invalidateQueue(event);
    // 교사가 확인한 계정만 허용한다. 나중에 학급에 가입하거나 연결이 바뀌면 다시 확인해야 한다.
    const accounts = current.filter(p => p.authUid && (ids.includes(p.id) || p.role === 'admin'));
    ensure(new Set(accounts.map(p => p.authUid)).size === accounts.length, '중복 연결된 계정을 먼저 확인해 주세요.');
    const available = linked.filter(p => event.links[p.authUid] !== p.id || dir?.ids.includes(p.id));
    event.links = Object.fromEntries(accounts.map(p => [p.authUid, p.id]));
    event.participantIds = ids;
    event.excludedIds = event.excludedIds.filter(id => ids.includes(id));
    tx.set(directory, { ids: available.map(p => p.id) });
  }

  async function review(tx, event, action) {
    const ref = doc(requests, action.id);
    const team = await read(tx, ref);
    ensure(team && team.revision === action.revision && team.status !== 'closed', changed);
    if (team.status === 'confirmed') {
      ensure(team.members.length === 2 || !event.teams.some(t =>
        isPair(t) && t.members.some(id => team.members.includes(id))),
      '이 팀에 네 번째 2인조로 확정된 학생이 있습니다. 해당 2인조의 확정을 먼저 취소해 주세요.');
      invalidateQueue(event);
      event.teams = event.teams.filter(t => t.id !== action.id);
    }
    if (action.type === 'approve') {
      invalidateQueue(event);
      const members = await Promise.all(team.members.map(id => read(tx, doc(players, id))));
      ensure(members.every((p, i) => p?.authUid && isStudent(p) && event.links[p.authUid] === team.members[i]),
        '팀원의 계정 연결이 변경되었습니다. 참여 명단을 확인해 주세요.');
      event.teams = approve(event, { ...team, id: action.id });
      tx.update(ref, { status: 'confirmed', revision: team.revision + 1 });
    } else if (action.type === 'edit') {
      ensure(event.open && event.enabled, '팀을 수정하려면 먼저 신청을 재개해 주세요.');
      const { ids } = await read(tx, directory);
      validateInvitation(team.leader, action.members, ids, event.participantIds);
      const issue = approvalIssue(event, action);
      ensure(!issue, issue);
      tx.set(ref, invitation({ ...action, leader: team.leader }, team.revision + 1, true));
    } else {
      tx.set(ref, answer({ ...team, status: 'pending' }, team.leader, false));
    }
  }

  async function admin(version, action, names) {
    await checkRules();
    return runTransaction(db, async tx => {
      const [person, cls, saved] = await Promise.all([player, school, root].map(r => read(tx, r)));
      ensure(cls?.adminId === uid || (person?.authUid === uid && person.role === 'admin'), denied);
      const before = saved || newEvent();
      ensure(version === before.version && (saved || action.type === 'roster'), changed);
      const event = { ...before, version: before.version + 1 };
      if (action.type === 'generate' || (action.type === 'queue' && action.command.type === 'start')) {
        const { eligible } = await classRoster(cls?.adminId);
        ensure(!changedStudents(event, eligible).length, '학생 명단이나 계정 연결이 달라졌습니다. 참여 명단을 확인해 주세요.');
      }
      switch (action.type) {
        case 'roster':
          await saveRoster(tx, event, action.ids, cls?.adminId);
          break;
        case 'settings':
          for (const key of ['enabled', 'open', 'anonymous']) {
            if (typeof action[key] === 'boolean') event[key] = action[key];
          }
          if (!event.enabled) event.open = false;
          if (action.minutes !== undefined) {
            ensure(Number.isInteger(action.minutes) && action.minutes >= 1 && action.minutes <= 60,
              '팀당 예상 시간은 1~60분 사이의 정수로 입력해 주세요.');
            event.minutes = action.minutes;
          }
          break;
        case 'basics':
          invalidateQueue(event);
          event.excludedIds = action.excludedIds;
          event.teams = [
            ...action.teams.map(({ id, name, members }) => ({ id, kind: 'basic', name: name.trim(), members })),
            ...event.teams.filter(t => t.kind === 'extra'),
          ];
          requireComplete(event);
          break;
        case 'approve':
        case 'edit':
        case 'reject':
          await review(tx, event, action);
          break;
        case 'generate':
          ensure(!inProgress(event.queue), '진행 중인 촬영을 먼저 초기화해 주세요.');
          requireComplete(event);
          event.queue = emptyQueue(generateOrder(event.teams, action.basicsFirst));
          break;
        case 'queue':
          if (action.command.type === 'start') requireComplete(event);
          event.queue = changeQueue(event.queue, action.command, event.teams);
          break;
        default:
          throw new Error('지원하지 않는 관리 작업입니다.');
      }
      const publicSettings = e => ({ enabled: e.enabled, open: e.open });
      if (!saved || !same(publicSettings(before), publicSettings(event))) tx.set(settings, publicSettings(event));
      if (action.type === 'roster' || action.type === 'basics') syncBasics(tx, root, before, event);
      // 숨길 때는 설정만 구독자에게 전달한다. 읽기 권한이 동시에 닫히는 현황판은
      // 같은 커밋에서 갱신하지 않고 재공개 시 현재 대기표로 다시 발행한다.
      if (event.enabled && (event.queue !== before.queue || action.type === 'settings')) {
        tx.set(board, makeBoard(event, names));
      }
      tx.set(root, event);
    });
  }

  return { watch, student, admin, makeId: () => doc(requests).id };
}
