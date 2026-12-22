import { useState } from 'react';
import { Checks } from './TeamSetup';
import { activeRequest, changedStudents, inspectTeams, isPair, memberNames, teamName } from './model';
import { inProgress, queueIssue, teamNumber } from './queue';

function Timing({ event, busy, save }) {
  const [minutes, setMinutes] = useState(String(event.minutes));
  const valid = Number.isInteger(Number(minutes)) && Number(minutes) > 0 && Number(minutes) <= 60;
  return (
    <div className="row">
      <label>팀당 예상 시간
        <input type="number" value={minutes} min={1} max={60} onChange={e => setMinutes(e.target.value)} />분
      </label>
      <button disabled={busy || !valid || Number(minutes) === event.minutes}
        onClick={() => save({ type: 'settings', minutes: Number(minutes) }, '예상 시간을 저장했습니다.')}>시간 저장</button>
    </div>
  );
}

export default function ShootingQueue({ event, names, people, requests, busy, save, go }) {
  const [basicsFirst, setBasicsFirst] = useState(true);
  const { queue, participantIds, excludedIds, teams } = event;
  const check = inspectTeams(participantIds, excludedIds, teams);
  const started = inProgress(queue);
  const pending = requests.filter(activeRequest);
  const changed = changedStudents(event, people);
  const hasOrder = queue.order.length > 0;
  const orderWarning = hasOrder && queueIssue(queue, teams);
  const teamById = new Map(teams.map(team => [team.id, team]));
  const waiting = queue.waiting.map(id => teamById.get(id));
  const current = teamById.get(queue.current);

  function generate() {
    if (hasOrder && !window.confirm('직접 조정한 순서를 새 대기표로 바꿀까요?')) return;
    save({ type: 'generate', basicsFirst }, '촬영 순서를 생성하고 저장했습니다.');
  }

  function act(type, id, direction) {
    if (type === 'cancel' && !window.confirm(teamNumber(queue, id) + '의 촬영을 취소할까요? 취소 목록에서 되돌릴 수 있습니다.')) return;
    if (type === 'reset' && !window.confirm('촬영 진행 상태를 초기화할까요? 완료와 취소 기록을 지우고 저장된 순서의 처음으로 돌아갑니다. 팀 편성은 유지됩니다.')) return;
    save({ type: 'queue', command: { type, id, direction, confirmed: type === 'reset' } });
  }

  function summary(team) {
    return (
      <div className="grow">
        <strong>
          {hasOrder && <span className="accent">{teamNumber(queue, team.id)} · </span>}
          {team.name ? (team.kind === 'basic' ? '기본 · ' : isPair(team) ? '네 번째 2인조 · ' : '추가 · ') : ''}{teamName(team)}
        </strong>
        <small>{memberNames(team.members, names)}</small>
      </div>
    );
  }

  return (
    <div className="stack">
      <section className="panel stack">
        <h2>촬영 순서 설정</h2>
        <Timing key={event.minutes} event={event} busy={busy} save={save} />
        <label>
          <input type="checkbox" checked={event.anonymous} disabled={busy}
            onChange={e => save({ type: 'settings', anonymous: e.target.checked }, '현황판 이름 표시를 변경했습니다.')} />
          현황판 이름 가리기 (김○○)
        </label>
        {!event.anonymous && <p className="warning">교실 화면에 학생 이름이 모두 표시됩니다.</p>}
        {changed.length > 0 && <div className="warning">
          <p>학급 명단 또는 계정 연결 변경 · {memberNames(changed, names)}</p>
          <button onClick={() => go('roster')}>참여 명단 확인</button>
        </div>}
        {!started && <>
          {(event.open || pending.length > 0) && <div className="warning">
            {event.open && <p>추가팀 신청이 열려 있습니다. 촬영 전에 마감 여부를 확인하세요.</p>}
            {pending.length > 0 && <>
              <p>동의 중이거나 승인을 기다리는 {pending.length}팀은 촬영 순서에서 빠집니다. 촬영을 시작하면 새로 승인할 수 없습니다.</p>
              <button onClick={() => go('extra')}>추가팀 확인</button>
            </>}
          </div>}
          <Checks check={check} names={names} />
          {excludedIds.length > 0 && <p className="hint">기본 촬영 제외 · {memberNames(excludedIds, names)}</p>}
          <label>
            <input type="checkbox" checked={basicsFirst} onChange={e => setBasicsFirst(e.target.checked)} />
            기본 촬영팀 먼저 배치
          </label>
          <div className="row actions">
            <button className="main" disabled={busy || !teams.length || !check.valid || !!changed.length} onClick={generate}>
              {hasOrder ? '촬영 순서 다시 생성' : '촬영 순서 생성'}
            </button>
            <span className="hint">연속 촬영을 줄이고 2인조는 뒤에 배치합니다. 두 사람 모두 세 번을 마쳐야 둘이 찍을 수 있습니다.</span>
          </div>
        </>}
      </section>
      {hasOrder && (
        <section className="panel stack">
          <div className="row between">
            <h2>촬영 진행</h2>
            <span className="pill">완료 {queue.done.length} / 전체 {teams.length}팀 · 취소 {queue.canceled.length}팀</span>
          </div>
          {!event.enabled && <p className="warning">학생에게 순서를 안내하고 촬영을 시작하려면 먼저 학생 메뉴를 공개하세요.</p>}
          {orderWarning && <p className="warning">{orderWarning} {started ? '진행 상태를 초기화하고 편성부터 확인하세요.' : '편성을 확인하고 촬영 순서를 다시 생성하세요.'}</p>}
          {current ? (
            <div className="tile live">
              <span className="pill live">{isPair(current) ? '네 번째 촬영 · 2인조' : '지금 촬영 중'}</span>
              <h2>{teamNumber(queue, current.id)} · {teamName(current)}</h2>
              <p>{memberNames(current.members, names)}</p>
              <div className="row actions">
                <button className="main" disabled={busy} onClick={() => act('finish', current.id)}>
                  {waiting.length ? '촬영 완료 → 다음 팀' : '마지막 팀 촬영 완료'}
                </button>
                <button disabled={busy || !waiting.length} onClick={() => act('skip', current.id)}>잠시 건너뛰기</button>
                <button className="danger" disabled={busy} onClick={() => act('cancel', current.id)}>촬영 취소</button>
              </div>
            </div>
          ) : waiting.length ? (
            <div className="row between">
              <strong>첫 대기팀 · {teamNumber(queue, waiting[0].id)}</strong>
              <button className="main" disabled={busy || !event.enabled || !!changed.length || !!orderWarning || !check.valid} onClick={() => act('start')}>촬영 시작</button>
            </div>
          ) : <p className="notice">모든 팀의 촬영 순서가 끝났습니다.</p>}
        </section>
      )}
      <section className="panel stack">
        <h2>{hasOrder ? '대기 ' + waiting.length + '팀' : '전체 확정 ' + teams.length + '팀'}</h2>
        {hasOrder && <p className="hint">
          위아래 버튼을 누르면 즉시 저장됩니다. {started ? '팀 번호를 유지하며 대기 순서만 바꿉니다.' : '촬영 시작 전에는 번호도 함께 바뀝니다.'}
        </p>}
        {!teams.length && <p className="hint">기본팀을 확정하거나 추가팀을 승인하세요.</p>}
        <div>
          {(hasOrder ? waiting : teams).map((team, i) => (
            <div className="row line" key={team.id}>
              {summary(team)}
              {hasOrder && <div className="row">
                <button className="arrow" disabled={busy || !i} aria-label={teamNumber(queue, team.id) + ' 위로'}
                  onClick={() => act('move', team.id, -1)}>↑</button>
                <button className="arrow" disabled={busy || i === waiting.length - 1} aria-label={teamNumber(queue, team.id) + ' 아래로'}
                  onClick={() => act('move', team.id, 1)}>↓</button>
                <button className="danger" disabled={busy} onClick={() => act('cancel', team.id)}>촬영 취소</button>
              </div>}
            </div>
          ))}
        </div>
      </section>
      {started && <section className="panel stack">
        <h2>완료 및 취소 기록</h2>
        <div>
          {[...queue.done, ...queue.canceled].map(id => (
            <div className="row line" key={id}>
              <span className="pill">{queue.done.includes(id) ? '완료' : '취소'}</span>
              {summary(teamById.get(id))}
              <button disabled={busy} onClick={() => act(queue.done.includes(id) ? 'undo' : 'restore', id)}>
                {queue.done.includes(id) ? '완료 처리 취소' : '대기 복원'}
              </button>
            </div>
          ))}
        </div>
        <p className="hint">복원한 2인조는 맨 뒤로, 다른 팀은 맨 앞으로 갑니다. 건너뛴 팀은 같은 학생의 2인조보다 앞에서 다시 촬영합니다.</p>
        <button className="danger" disabled={busy} onClick={() => act('reset')}>촬영 상태 초기화</button>
      </section>}
    </div>
  );
}
