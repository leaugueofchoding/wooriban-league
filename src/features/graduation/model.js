export const MAX_EXTRAS = 3;
export const MAX_MEMBERS = 5;

export function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

export function isStudent(player) {
  return !['admin', 'teacher'].includes(player.role) && !player.isOwner;
}

export function initialSelection(players) {
  return players.filter(p => isStudent(p) && p.status !== 'inactive').map(p => p.id);
}

// 명단의 학생 문서 ID가 같아도 다른 로그인 계정으로 바뀌면 이전 동의를 이어받지 않는다.
export function changedStudents(event, students) {
  const accounts = new Map(Object.entries(event.links).map(([uid, id]) => [id, uid]));
  const current = new Map(students.map(p => [p.id, p.authUid]));
  return event.participantIds.filter(id => !current.has(id)
    || (accounts.has(id) && accounts.get(id) !== current.get(id)));
}

export function affectedTeams(event, requests, selectedIds, changedIds) {
  return [...event.teams, ...requests.filter(activeRequest)].filter(t =>
    t.members.some(id => !selectedIds.includes(id) || (t.kind === 'extra' && changedIds.includes(id))));
}

export function sortByName(players) {
  return [...players].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'));
}

export function toggle(ids, id) {
  return ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id];
}

export function memberNames(members, names) {
  return members.map(id => names.get(id) || '이름 확인 필요').join(' · ');
}

export function teamName(team) {
  return team.name || (team.kind === 'basic' ? '기본 촬영팀' : '추가 촬영팀');
}

export function emptyQueue(order = []) {
  return { order, waiting: [...order], current: null, done: [], canceled: [] };
}

export function newEvent() {
  return {
    version: 0, enabled: false, open: false, anonymous: true, minutes: 3,
    participantIds: [], excludedIds: [], teams: [], queue: emptyQueue(), links: {},
  };
}

// 미완성 초안은 교사 화면에만 둔다. 기본 촬영 제외 여부도 공개용 문서에 복사하지 않는다.
export function inspectTeams(participantIds, excludedIds, teams) {
  const counts = new Map(participantIds.map(id => [id, { basic: 0, extra: 0 }]));
  const invalid = teams.filter(team => {
    const unique = new Set(team.members);
    let valid = unique.size === team.members.length && unique.size >= 2 && unique.size <= MAX_MEMBERS;
    for (const id of unique) {
      if (!counts.has(id) || !['basic', 'extra'].includes(team.kind)) valid = false;
      else counts.get(id)[team.kind]++;
    }
    return !valid;
  });
  const missing = participantIds.filter(id => !excludedIds.includes(id) && !counts.get(id).basic);
  const duplicates = participantIds.filter(id => counts.get(id).basic > 1);
  const conflicts = excludedIds.filter(id => !counts.has(id) || counts.get(id).basic > 0);
  const excess = participantIds.filter(id => counts.get(id).extra > MAX_EXTRAS);
  const valid = ![missing, duplicates, conflicts, invalid, excess].some(list => list.length)
    && new Set(teams.map(t => t.id)).size === teams.length;
  return { counts, missing, duplicates, conflicts, invalid, excess, valid };
}

export function requireComplete(event) {
  ensure(inspectTeams(event.participantIds, event.excludedIds, event.teams).valid,
    '기본팀 미배정·중복·제외 학생과 팀별 인원, 추가팀 수를 확인해 주세요.');
}

export function draftBasics(ids, makeId, random = Math.random) {
  ensure(ids.length !== 1, '기본 촬영에 참여할 학생이 2명 이상 필요합니다.');
  const pool = [...ids];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const count = Math.ceil(pool.length / 4);
  return Array.from({ length: count }, (_, i) => ({
    id: makeId(), kind: 'basic', name: '기본 ' + (i + 1) + '조',
    members: pool.splice(0, Math.ceil(pool.length / (count - i))),
  }));
}

export function activeRequest(team) {
  return team.status === 'asking' || team.status === 'pending';
}

export function validateInvitation(leader, members, available, participantIds) {
  ensure(members.length >= 2 && members.length <= MAX_MEMBERS, '대표를 포함해 2~5명으로 구성해 주세요.');
  ensure(members.includes(leader) && new Set(members).size === members.length, '대표를 포함하고 중복된 팀원을 빼 주세요.');
  ensure(members.every(id => participantIds.includes(id) && (id === leader || available.includes(id))),
    '지금 초대할 수 없는 친구가 있어요. 팀원을 다시 골라 주세요.');
}

export function invitation({ leader, members, name }, revision = 1, byTeacher = false) {
  const title = name.trim();
  ensure(title.length <= 24, '팀 이름은 24자까지 쓸 수 있어요.');
  return {
    leader, members, name: title, accepted: byTeacher ? [] : [leader],
    status: 'asking', revision,
  };
}

export function answer(team, me, agree) {
  ensure(activeRequest(team) && team.members.includes(me), '이미 처리된 신청입니다.');
  // 명단, 응답자, 거절 사유를 남기지 않고 대표에게만 같은 안내를 보낸다.
  if (!agree) return {
    leader: team.leader, members: [team.leader], name: team.name, accepted: [],
    status: 'closed', revision: team.revision + 1,
  };
  ensure(!team.accepted.includes(me), '이미 동의한 팀이에요.');
  const accepted = [...team.accepted, me];
  return {
    ...team, accepted, status: accepted.length === team.members.length ? 'pending' : 'asking',
  };
}

export function approve(event, team) {
  ensure(team.status === 'pending' && team.members.every(id => team.accepted.includes(id)),
    '모든 팀원의 동의가 필요합니다.');
  const next = [...event.teams, { kind: 'extra', id: team.id, name: team.name, members: team.members }];
  const check = inspectTeams(event.participantIds, event.excludedIds, next);
  ensure(!check.invalid.length && !check.excess.length && !check.duplicates.length
    && new Set(next.map(t => t.id)).size === next.length, '팀원과 정원, 학생별 추가 촬영 한도를 확인해 주세요.');
  return next;
}

export function reserve(ids, teamId) {
  if (ids.includes(teamId)) return ids;
  ensure(ids.length < MAX_EXTRAS, '추가팀은 신청하거나 동의한 팀을 포함해 3개까지예요.');
  return [...ids, teamId];
}
