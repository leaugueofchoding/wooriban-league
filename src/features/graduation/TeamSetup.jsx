import { useState } from 'react';
import { Picker } from './Common';
import {
  affectedTeams, BASIC_SIZES, basicSizes, changedStudents, draftBasics, initialSelection, inspectTeams, memberNames, teamName,
} from './model';
import { inProgress } from './queue';

export function Roster({ event, people, total, names, requests, save, busy, go }) {
  const first = !event;
  const [ids, setIds] = useState(() => event?.participantIds || initialSelection(people));
  const selected = ids.filter(id => people.some(p => p.id === id));
  const changedIds = event ? changedStudents(event, people) : [];
  const relinked = changedIds.filter(id => selected.includes(id));
  const impacted = event ? affectedTeams(event, requests, selected, changedIds) : [];
  const unlinked = people.filter(p => selected.includes(p.id) && !p.authUid);
  const unavailable = ids.filter(id => !selected.includes(id));
  const locked = event && inProgress(event.queue);

  async function submit() {
    if (await save({ type: 'roster', ids: selected }, '참여 명단을 저장했습니다.')) go('basic');
  }

  return (
    <section className="panel stack">
      <div className="row between">
        <h2>{first ? '첫 설정 · 참여 학생 선택' : '참여 학생 관리'}</h2>
        <span aria-live="polite">참여 <strong className="counter">{selected.length}명</strong> / 전체 등록 회원 {total}명</span>
      </div>
      <p className="hint">교사와 관리자는 제외했습니다. 리그 비활성 학생도 직접 선택할 수 있습니다. 리그 기록과 활동 상태는 그대로 유지됩니다.</p>
      {first && <div className="notice">테스트 계정, 전출생, 미참여 학생의 체크를 해제하세요. 명단을 저장한 뒤 기본팀을 편성하고 학생 메뉴를 열 수 있습니다.</div>}
      <Picker people={people} value={selected} onChange={setIds} bulk
        hint={p => [p.status === 'inactive' && '리그 비활성', !p.authUid && '계정 미연결'].filter(Boolean).join(' · ')} />
      {unlinked.length > 0 && <p className="hint">계정 미연결 {unlinked.length}명은 기본팀만 편성할 수 있습니다. 계정 연결 후 명단을 다시 저장하세요.</p>}
      {unavailable.length > 0 && <p className="warning">현재 학생 명단에 없는 {unavailable.length}명은 저장 시 제외됩니다.</p>}
      {relinked.length > 0 && <p className="warning">
        계정 연결 변경 · {memberNames(relinked, names)}. 이전 계정으로 신청하거나 동의한 추가팀이 있다면 먼저 해당 학생을 빼거나 신청을 종료한 뒤 다시 신청하세요.
      </p>}
      {impacted.length > 0 && (
        <div className="warning">
          <strong>명단 변경으로 영향을 받는 팀이 있습니다. 먼저 재편성해 주세요.</strong>
          {impacted.map(team => (
            <div className="row between" key={team.id}>
              <span>{teamName(team)} · {memberNames(team.members, names)}</span>
              <button onClick={() => go(team.kind === 'basic' ? 'basic' : 'extra')}>
                {team.kind === 'basic' ? '기본팀 조정' : '추가팀 조정'}
              </button>
            </div>
          ))}
          <p>기본팀에 속한 학생은 기본 촬영 제외로 옮겨 팀을 확정한 뒤 명단에서 제외하세요.</p>
        </div>
      )}
      {locked && <p className="warning">촬영 진행 중에는 명단을 변경할 수 없습니다.</p>}
      {event?.queue.order.length > 0 && !locked && <p className="hint">참여자가 달라지면 촬영 순서를 다시 생성해야 합니다.</p>}
      <div className="row actions">
        <button className="main" disabled={!selected.length || !!impacted.length || busy || locked} onClick={submit}>
          {first ? '명단 저장 후 기본팀 편성 →' : '참여 명단 저장'}
        </button>
        <button onClick={() => setIds(event?.participantIds || initialSelection(people))}>선택 되돌리기</button>
      </div>
    </section>
  );
}

export function Checks({ check, names }) {
  if (check.valid) return <p className="notice">편성 검사 통과 · 기본 촬영 대상이 모두 한 팀씩 배정됐습니다.</p>;
  return (
    <div className="warning" aria-live="polite">
      {check.missing.length > 0 && <p>미배정 {check.missing.length}명 · {memberNames(check.missing, names)}</p>}
      {check.duplicates.length > 0 && <p>중복 배정 · {memberNames(check.duplicates, names)}</p>}
      {check.conflicts.length > 0 && <p>기본 촬영 제외 확인 · {memberNames(check.conflicts, names)}</p>}
      {check.invalid.length > 0 && <p>기본팀 3~5명 · 추가팀 3명 · 네 번째 2명 규칙과 팀원 확인 · {check.invalid.map(teamName).join(', ')}</p>}
      {check.wrongRound.length > 0 && <p>네 번째만 2인조로 찍습니다. 추가팀에서 먼저 조정해 주세요 · {memberNames(check.wrongRound, names)}</p>}
      {check.excess.length > 0 && <p>추가팀 3개 초과 · {memberNames(check.excess, names)}</p>}
    </div>
  );
}

export function BasicTeams({ event, people, names, save, busy, api }) {
  const saved = event.teams.filter(t => t.kind === 'basic');
  const [teams, setTeams] = useState(saved);
  const [excluded, setExcluded] = useState(event.excludedIds);
  const [size, setSize] = useState(3);
  const [focus, setFocus] = useState(saved[0]?.id);
  const selected = teams.find(t => t.id === focus);
  const eligible = people.filter(p => !excluded.includes(p.id));
  const sizes = basicSizes(eligible.length, size);
  const preview = BASIC_SIZES.map(n => [n, sizes.filter(s => s === n).length])
    .filter(([, count]) => count).map(([n, count]) => n + '인조 ' + count + '팀').join(' · ');
  const unavailable = event.participantIds.filter(id => !people.some(p => p.id === id) && !excluded.includes(id));
  const check = inspectTeams(event.participantIds, excluded, [...teams, ...event.teams.filter(t => t.kind === 'extra')]);
  const locked = inProgress(event.queue);
  const dirty = JSON.stringify(teams) !== JSON.stringify(saved)
    || JSON.stringify(excluded) !== JSON.stringify(event.excludedIds);

  function change(fields) {
    setTeams(teams.map(t => t.id === focus ? { ...t, ...fields } : t));
  }

  function exclude(ids) {
    setExcluded(ids);
    setTeams(teams.map(t => ({ ...t, members: t.members.filter(id => !ids.includes(id)) })));
  }

  function generate() {
    if (teams.length && !window.confirm('현재 편집 중인 기본팀을 새 자동 편성 초안으로 바꿀까요? 확정 전에는 저장되지 않습니다.')) return;
    const draft = draftBasics(eligible.map(p => p.id), api.makeId, size);
    setTeams(draft);
    setFocus(draft[0]?.id);
  }

  function addTeam() {
    const team = { id: api.makeId(), kind: 'basic', name: '', members: [] };
    setTeams([...teams, team]);
    setFocus(team.id);
  }

  function removeTeam() {
    const rest = teams.filter(t => t.id !== focus);
    setTeams(rest);
    setFocus(rest[0]?.id);
  }

  function reset() {
    setTeams(saved);
    setExcluded(event.excludedIds);
    setFocus(saved[0]?.id);
  }

  return (
    <section className="panel stack">
      <div className="row between">
        <h2>기본 촬영팀 편성</h2>
        <span className="pill">{eligible.length}명 · {teams.length}팀 {dirty && '· 저장 전'}</span>
      </div>
      <p className="hint">기본은 3명씩 한 팀입니다. 학생마다 한 팀씩 배정한 뒤 확정하면 저장됩니다.</p>
      {unavailable.length > 0 && (
        <div className="warning">
          <p>현재 학급 명단에서 확인할 수 없는 학생이 {unavailable.length}명 있습니다.</p>
          <button disabled={locked} onClick={() => exclude([...excluded, ...unavailable])}>해당 학생 기본 촬영 제외</button>
        </div>
      )}
      <details className="tile">
        <summary>기본 촬영 제외 {excluded.length}명 · 교사만 확인</summary>
        <p className="hint">선택한 학생을 모든 기본팀 초안에서 뺍니다. 추가팀 신청은 가능합니다.</p>
        {!locked && <Picker people={people} value={excluded} onChange={exclude} />}
        {excluded.length > 0 && <p>제외 · {memberNames(excluded, names)}</p>}
      </details>
      <div className="tile">
        <div className="row between">
          <label>자동 편성 인원
            <select value={size} disabled={locked} onChange={e => setSize(Number(e.target.value))}>
              {BASIC_SIZES.map(n => <option value={n} key={n}>{n}명씩{n === 3 ? ' (기본)' : ''}</option>)}
            </select>
          </label>
          <strong className="accent" aria-live="polite">{preview ? eligible.length + '명 → ' + preview : '3명부터 자동 편성 가능'}</strong>
        </div>
        <p className="hint">무작위로 섞고 남는 인원은 다른 팀에 나눠 배정합니다. 2인조는 네 번째 촬영에만 가능합니다.</p>
      </div>
      <div className="row actions">
        <button className="navy" onClick={generate} disabled={locked || !sizes.length}>자동 편성 초안</button>
        <button onClick={addTeam} disabled={locked || !eligible.length}>＋ 팀 추가</button>
        <button onClick={reset} disabled={!dirty}>초안 되돌리기</button>
      </div>
      {teams.length > 0 && <div className="grid">
        {teams.map((team, i) => (
          <button key={team.id} className="tile" aria-pressed={focus === team.id} onClick={() => setFocus(team.id)}>
            {team.name || '기본팀 ' + (i + 1)} · {team.members.length}명
            <small>{team.members.length ? memberNames(team.members, names) : '팀원을 선택하세요'}</small>
          </button>
        ))}
      </div>}
      {selected && !locked && (
        <div className="tile">
          <div className="row between">
            <label className="grow">팀 이름
              <input className="grow" maxLength={24} placeholder="선택 사항" value={selected.name}
                onChange={e => change({ name: e.target.value })} />
            </label>
            <button className="danger" onClick={removeTeam}>초안에서 팀 빼기</button>
          </div>
          <p>선택한 팀원 {selected.members.length}명 · 수동 편성은 3~5명</p>
          <Picker people={eligible} value={selected.members} onChange={members => change({ members })} limit={5}
            hint={p => {
              const other = teams.find(t => t.id !== focus && t.members.includes(p.id));
              return other ? teamName(other) + ' 배정' : '';
            }} />
        </div>
      )}
      <Checks check={check} names={names} />
      {locked ? <p className="hint">촬영 진행 중에는 편성을 확정할 수 없습니다.</p> :
        event.queue.order.length > 0 && <p className="hint">다시 확정하면 기존 대기표가 해제됩니다. 촬영 순서를 새로 생성하세요.</p>}
      <button className="main" disabled={busy || locked || !!unavailable.length || !check.valid || !dirty}
        onClick={() => save({ type: 'basics', teams, excludedIds: excluded }, '기본 촬영팀을 확정했습니다.')}>
        기본 촬영팀 확정
      </button>
    </section>
  );
}
