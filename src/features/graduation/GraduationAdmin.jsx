import { useState } from 'react';
import { BoardLink, ExtraForm, Feedback, Heading, Status } from './Common';
import { BasicTeams, Roster } from './TeamSetup';
import ShootingQueue from './ShootingQueue';
import { useAction, useGraduation, useLive } from './useGraduation';
import { approvalIssue, inspectTeams, isPair, isStudent, memberNames, sortByName, teacherExtraSize, teamName } from './model';
import { inProgress } from './queue';
import { Stage } from './styles';

function Controls({ event, save, busy }) {
  return (
    <section className="panel stack">
      <div className="row between">
        <div className="row">
          <span className={'pill' + (event.enabled ? ' live' : '')}>{event.enabled ? '학생 메뉴 공개 중' : '학생 메뉴 숨김'}</span>
          <span className={'pill' + (event.open ? ' live' : '')}>{event.open ? '추가팀 신청 중' : '추가팀 신청 마감'}</span>
        </div>
        {event.enabled && <BoardLink target="_blank" rel="noopener noreferrer">현황판 열기 ↗</BoardLink>}
      </div>
      <div className="row actions">
        <button disabled={busy} className={event.enabled ? '' : 'main'}
          onClick={() => save({ type: 'settings', enabled: !event.enabled },
            event.enabled ? '학생 메뉴와 현황판을 숨기고 신청을 마감했습니다.' : '학생 메뉴를 공개했습니다.')}>
          {event.enabled ? '행사 숨기기' : '학생 메뉴 공개'}
        </button>
        <button disabled={busy || !event.enabled} className={event.open ? '' : 'main'}
          onClick={() => save({ type: 'settings', open: !event.open }, event.open ? '신청을 마감했습니다.' : '신청을 열었습니다.')}>
          {event.open ? '추가팀 신청 마감' : '신청 시작 / 재개'}
        </button>
      </div>
      {!event.enabled && <p className="hint">학생 메뉴와 현황판이 닫혀 있습니다. 숨겨도 명단과 촬영 기록은 유지됩니다.</p>}
    </section>
  );
}

function ExtraReview({ event, people, names, requests, directory, save, busy }) {
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState('all');
  const labels = { pending: '승인 대기', asking: '동의 중', confirmed: '확정' };
  const active = requests.filter(t => t.status in labels);
  const shown = Object.keys(labels).flatMap(key => active.filter(t =>
    t.status === key && (filter === 'all' || filter === key)));
  const locked = inProgress(event.queue);
  const editSize = editing && teacherExtraSize(event, editing.leader, editing.id);

  async function review(team, type, changes = {}) {
    if (type === 'reject' && !window.confirm(team.status === 'confirmed'
      ? '추가팀 확정을 취소할까요? 다시 촬영하려면 새 신청이 필요합니다.' : '신청을 반려할까요? 대표에게는 중립적인 안내만 표시됩니다.')) return;
    const saved = await save({ type, id: team.id, revision: team.revision, ...changes },
      { approve: '추가팀을 확정했습니다.', edit: '모든 팀원에게 다시 동의를 요청했습니다.', reject: '신청을 종료했습니다.' }[type]);
    if (saved) setEditing(null);
  }

  return (
    <section className="panel stack">
      <div className="row between">
        <h2>추가팀 신청과 승인</h2>
        <select aria-label="신청 상태" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">전체 {active.length}팀</option>
          {Object.entries(labels).map(([key, label]) => (
            <option key={key} value={key}>{label} {active.filter(t => t.status === key).length}팀</option>
          ))}
        </select>
      </div>
      <p className="hint">3인조를 먼저 승인하세요. 기본팀과 3인조 두 팀이 모두 확정된 두 학생만 네 번째에 2인조로 찍을 수 있습니다. 수정하면 모두 다시 동의해야 합니다.</p>
      {locked ? <p className="warning">촬영 진행 중에는 확정팀을 변경하거나 새로 승인할 수 없습니다.</p> :
        event.queue.order.length > 0 && <p className="warning">확정팀이 달라지면 대기표를 다시 생성해야 합니다.</p>}
      {!shown.length && <div className="tile">표시할 추가팀이 없습니다.</div>}
      {shown.map(team => {
        const issue = approvalIssue(event, team);
        return (
          <article key={team.id} className="tile">
            <div className="row between">
              <h3>{isPair(team) && team.name ? '네 번째 2인조 · ' : ''}{teamName(team)} · {team.members.length}명</h3>
              <span className={'pill ' + (team.status === 'pending' ? 'wait' : 'live')}>{labels[team.status]}</span>
            </div>
            <p>{memberNames(team.members, names)}</p>
            <p className="hint">대표 {names.get(team.leader)} · 동의 {team.accepted.length} / {team.members.length}명</p>
            {issue && (team.status !== 'confirmed' || isPair(team) || team.members.length > 3) && <p className="warning">{issue}</p>}
            {event.open && !!editSize && editing?.id === team.id && editing.revision === team.revision ?
              <ExtraForm teacher size={editSize} leader={team.leader} team={team} names={names} busy={busy}
                people={people.filter(p => directory.ids.includes(p.id) && teacherExtraSize(event, p.id, team.id) === editSize)}
                cancel={() => setEditing(null)}
                submit={changes => review(team, 'edit', changes)} /> :
              <div className="row actions">
                {team.status === 'pending' && <button className="main" disabled={busy || locked || !!issue}
                  onClick={() => review(team, 'approve')}>승인</button>}
                <button disabled={busy || !event.open || !teacherExtraSize(event, team.leader, team.id) || (locked && team.status === 'confirmed')}
                  onClick={() => setEditing(team)}>수정</button>
                <button className="danger" disabled={busy || (locked && team.status === 'confirmed')}
                  onClick={() => review(team, 'reject')}>{team.status === 'confirmed' ? '확정 취소' : '반려'}</button>
              </div>}
          </article>
        );
      })}
    </section>
  );
}

function Statistics({ event, names }) {
  const { counts } = inspectTeams(event.participantIds, event.excludedIds, event.teams);
  const pairs = event.teams.filter(isPair).length;
  return (
    <details className="panel">
      <summary>학생별 촬영 횟수 · 확정 {event.teams.length}팀</summary>
      <p>네 번째 2인조 {pairs}팀 · {pairs * 2}명</p>
      <p className="hint">교사만 볼 수 있습니다. 신청과 동의 중인 팀은 세지 않습니다.</p>
      <table>
        <thead><tr><th>학생</th><th>기본</th><th>추가</th><th>합계</th></tr></thead>
        <tbody>{[...counts].map(([id, count]) => (
          <tr key={id}>
            <td>{names.get(id) || '명단 확인 필요'}</td>
            <td>{event.excludedIds.includes(id) ? '제외' : count.basic || '미배정'}</td>
            <td>{count.extra}</td><td><strong>{count.basic + count.extra}회</strong></td>
          </tr>
        ))}</tbody>
      </table>
    </details>
  );
}

export default function GraduationAdmin() {
  const { api } = useGraduation();
  const config = useLive(api, 'root');
  const school = useLive(api, 'school');
  const roster = useLive(api, 'players');
  const event = config.value;
  const applications = useLive(api, 'requests', !!event);
  const options = useLive(api, 'directory', !!event);
  const action = useAction();
  const [tab, go] = useState('roster');
  const sources = [config, school, roster, ...(event ? [applications, options] : [])];
  const error = sources.find(s => s.error)?.error;
  if (error || sources.some(s => s.loading)) return <Status error={error} />;

  const names = new Map(roster.value.map(p => [p.id, p.name]));
  const people = sortByName(roster.value.filter(p => isStudent(p) && (!school.value || p.authUid !== school.value)));
  const participants = people.filter(p => event?.participantIds.includes(p.id));
  const requests = applications.value || [];
  const pending = requests.filter(t => t.status === 'pending').length;
  const save = (data, notice) => action.run(() => api.admin(event?.version || 0, data, names), notice);
  const shared = { event, names, save, busy: action.busy, people: participants, requests, go };
  const steps = { roster: '참여 명단', basic: '기본팀', extra: '추가팀' + (pending ? ' (' + pending + ')' : ''), queue: '촬영 순서' };
  const current = event ? tab : 'roster';

  return (
    <Stage>
      <Heading title="졸업 네컷 관리">
        {event ? '참여 학생 ' + event.participantIds.length + '명 · 확정 ' + event.teams.length + '팀' : '먼저 우리 반에서 함께 촬영할 학생을 골라 주세요.'}
      </Heading>
      {event && <>
        <Controls event={event} save={save} busy={action.busy} />
        <nav className="tabs" aria-label="졸업 네컷 관리 단계" style={{ '--columns': 4 }}>
          {Object.entries(steps).map(([key, label], i) => (
            <button key={key} aria-pressed={current === key} onClick={() => go(key)}>{i + 1}. {label}</button>
          ))}
        </nav>
      </>}
      {current === 'roster' && <Roster key={JSON.stringify(event?.participantIds)} {...shared} people={people} total={roster.value.length} />}
      {current === 'basic' && <BasicTeams key={JSON.stringify([event.participantIds, event.excludedIds, event.teams.filter(t => t.kind === 'basic')])} {...shared} api={api} />}
      {current === 'extra' && <ExtraReview {...shared} directory={options.value} />}
      {current === 'queue' && <ShootingQueue {...shared} />}
      {event && <Statistics event={event} names={names} />}
      <Feedback action={action} />
    </Stage>
  );
}
