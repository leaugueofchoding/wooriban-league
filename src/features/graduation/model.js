export const MAX_EXTRAS = 3;
export const BASIC_SIZES = [3, 4, 5];
export const PAIR_NOTICE = '2인조는 두 학생 모두 기본팀과 3인조 두 팀이 확정된 뒤 네 번째로만 촬영할 수 있어요.';

export function isPair(team) {
  return team?.kind === 'extra' && team.members.length === 2;
}

export function validTeamSize(team) {
  return team?.kind === 'basic' ? BASIC_SIZES.includes(team.members.length)
    : team?.kind === 'extra' && [2, 3].includes(team.members.length);
}

// 본인의 신청·동의는 자리를 예약한다. 2인조 자격에는 확정된 촬영만 센다.
export function nextExtraSize(basic, accepted) {
  if (accepted.length >= MAX_EXTRAS || accepted.some(t => t.members.length !== 3)) return 0;
  if (!basic || accepted.length < 2) return 3;
  return validTeamSize(basic) && accepted.every(t => t.status === 'confirmed') ? 2 : 0;
}

export function extraSizeNotice(expected, actual) {
  if (actual === expected && (actual === 2 || actual === 3)) return '';
  if (actual === 2) return PAIR_NOTICE;
  if (expected === 2) return '네 번째 촬영은 친구 한 명과 2인조로만 신청할 수 있어요.';
  if (!expected) return '이미 신청한 팀의 승인이나 취소를 기다려 주세요.';
  return '추가팀은 대표를 포함해 3명으로 구성해 주세요.';
}

export function teacherExtraSize(event, id, editingId) {
  const other = event.teams.filter(t => t.id !== editingId && t.members.includes(id));
  const basic = other.find(t => t.kind === 'basic');
  const extras = other.filter(t => t.kind === 'extra');
  if (!basic && extras.length >= 2 && !event.excludedIds.includes(id)) return 0;
  return nextExtraSize(basic, extras.map(t => ({ ...t, status: 'confirmed' })));
}

export function approvalIssue(event, team) {
  for (const id of team.members) {
    const issue = extraSizeNotice(teacherExtraSize(event, id, team.id), team.members.length);
    if (issue) return issue;
  }
  return '';
}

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
  return team.name || (team.kind === 'basic' ? '기본 촬영팀' : isPair(team) ? '네 번째 2인조' : '추가 촬영팀');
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
    let valid = unique.size === team.members.length && validTeamSize(team);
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
  const wrongRound = participantIds.filter(id => {
    const { basic, extra } = counts.get(id);
    const pairs = teams.filter(t => isPair(t) && t.members.includes(id)).length;
    if (pairs) return pairs !== 1 || basic !== 1 || extra !== 3;
    return basic + extra > 3;
  });
  const valid = ![missing, duplicates, conflicts, invalid, excess, wrongRound].some(list => list.length)
    && new Set(teams.map(t => t.id)).size === teams.length;
  return { counts, missing, duplicates, conflicts, invalid, excess, wrongRound, valid };
}

export function requireComplete(event) {
  const check = inspectTeams(event.participantIds, event.excludedIds, event.teams);
  ensure(!check.wrongRound.length, PAIR_NOTICE);
  ensure(check.valid, '기본팀 미배정·중복·제외 학생과 팀별 인원, 추가팀 수를 확인해 주세요.');
}

export function basicSizes(total, target = 3) {
  ensure(BASIC_SIZES.includes(target), '기본팀 인원은 3~5명으로 선택해 주세요.');
  const count = Math.min(Math.ceil(total / target), Math.floor(total / 3));
  return Array.from({ length: count }, (_, i) => Math.floor(total / count) + Number(i < total % count));
}

export function draftBasics(ids, makeId, target = 3, random = Math.random) {
  ensure(ids.length >= 3, '기본 촬영에 참여할 학생이 3명 이상 필요합니다.');
  const pool = [...ids];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return basicSizes(pool.length, target).map((size, i) => ({
    id: makeId(), kind: 'basic', name: '기본 ' + (i + 1) + '조',
    members: pool.splice(0, size),
  }));
}

export function activeRequest(team) {
  return team.status === 'asking' || team.status === 'pending';
}

export function validateInvitation(leader, members, available, participantIds) {
  ensure([2, 3].includes(members.length), '추가 촬영은 3명, 네 번째 촬영만 2명으로 구성해 주세요.');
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
  const issue = approvalIssue(event, team);
  ensure(!issue, issue);
  const next = [...event.teams, { kind: 'extra', id: team.id, name: team.name, members: team.members }];
  const check = inspectTeams(event.participantIds, event.excludedIds, next);
  ensure(!check.invalid.length && !check.excess.length && !check.duplicates.length && !check.wrongRound.length
    && new Set(next.map(t => t.id)).size === next.length, '팀원과 정원, 학생별 추가 촬영 한도를 확인해 주세요.');
  return next;
}

export function reserve(ids, teamId) {
  if (ids.includes(teamId)) return ids;
  ensure(ids.length < MAX_EXTRAS, '추가팀은 신청하거나 동의한 팀을 포함해 3개까지예요.');
  return [...ids, teamId];
}
