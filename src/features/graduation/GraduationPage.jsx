import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BoardLink, ExtraForm, Feedback, Heading, Status } from './Common';
import { useAction, useGraduation, useLive } from './useGraduation';
import { activeRequest, extraSizeNotice, isPair, memberNames, MAX_EXTRAS, nextExtraSize, teamName } from './model';
import { position, teamNumber } from './queue';
import { Stage } from './styles';

function Schedule({ teams, board, names, openExtras }) {
  const remaining = [board.current, ...board.waiting].filter(Boolean);
  const upcoming = remaining.find(id => teams.some(team => team.id === id));
  const ahead = upcoming ? position(board, upcoming).ahead : null;
  // 촬영 도중 번호는 유지되므로 실제로 돌아올 차례부터 안내한다.
  const sequence = [...remaining, ...board.done, ...board.canceled];
  // 순서 생성 전에는 신청 문서 ID 순서와 무관하게 2인조를 마지막에 표시한다.
  const sorted = [...teams].sort((a, b) => sequence.indexOf(a.id) - sequence.indexOf(b.id)
    || Number(isPair(a)) - Number(isPair(b)));
  const finished = board.order.length > 0 && !board.current && !board.waiting.length;
  return (
    <>
      <section className="panel stack" aria-live="polite">
        <div className="row between">
          <span className="pill live">{board.current ? '지금 ' + teamNumber(board, board.current) + ' 촬영 중' :
            finished ? '오늘 촬영 끝' : '촬영 준비 중'}</span>
          <BoardLink>현황판 보기 ↗</BoardLink>
        </div>
        {upcoming ? <>
          <h2>{teamNumber(board, upcoming)} · {board.current === upcoming ? '지금 내 차례예요!' :
            ahead === 0 ? '첫 번째 차례예요. 준비해 주세요!' : '내 차례까지 ' + ahead + '팀 남았어요'}</h2>
          {ahead > 0 && <p className="hint">약 {ahead * board.minutes}분 뒤에 만나요. 촬영 상황에 따라 달라질 수 있어요.</p>}
        </> : <p>{!teams.length ? '아직 확정된 팀이 없어요. 선생님이 확정하면 여기에 나타나요.' :
          board.order.length ? '남은 촬영이 없어요.' : '선생님이 촬영 순서를 정하고 있어요.'}</p>}
      </section>
      <section className="panel stack">
        <div className="row between">
          <h2>내 촬영팀</h2>
          <strong className="accent">확정 {teams.length}회</strong>
        </div>
        {sorted.map(team => {
          const pos = position(board, team.id);
          return (
            <article key={team.id} className={'tile' + (team.id === upcoming ? ' live' : '')}>
              <div className="row between">
                <strong>
                  {board.order.includes(team.id) && teamNumber(board, team.id) + ' · '}
                  {team.kind === 'basic' ? '기본 촬영' : isPair(team) ? '네 번째 촬영 · 2인조' : '추가 촬영 · ' + team.members.length + '인조'}
                </strong>
                <span className={'pill' + (pos.ahead === 0 ? ' live' : '')}>{pos.label}</span>
              </div>
              {team.name && <h3>{team.name}</h3>}
              <p>{memberNames(team.members, names)}</p>
              {pos.ahead > 0 && <p className="hint">앞에 {pos.ahead}팀 · 약 {pos.ahead * board.minutes}분 대기</p>}
            </article>
          );
        })}
        <p className="hint">추가 촬영은 원하는 친구만 참여해요. 참여하지 않아도 괜찮아요.</p>
        <button onClick={openExtras}>추가 촬영과 초대 확인 →</button>
      </section>
    </>
  );
}

function Extras({ me, requests, basic, names, directory, players, open, api }) {
  const [form, setForm] = useState(null);
  const action = useAction();
  const muted = !directory.ids.includes(me.id);
  const candidates = players.filter(p => directory.ids.includes(p.id));
  const reserved = requests.filter(t => t.accepted.includes(me.id));
  const participating = reserved.length;
  const full = participating >= MAX_EXTRAS;
  const nextSize = nextExtraSize(basic, reserved);
  const pending = requests.filter(activeRequest).sort((a, b) =>
    Number(a.accepted.includes(me.id)) - Number(b.accepted.includes(me.id)));
  const closed = requests.filter(t => t.status === 'closed' && t.leader === me.id);

  function send(data, message) {
    return action.run(() => api.student(data), message);
  }

  async function apply(values, previous) {
    const ok = await send({ ...values, type: 'apply', id: previous?.id, revision: previous?.revision },
      '친구들에게 초대를 보냈어요.');
    if (ok) setForm(null);
  }

  function reply(team, agree) {
    const data = { id: team.id, revision: team.revision, type: agree ? 'agree' : 'decline' };
    return send(data, agree ? '참여에 동의했어요.' : '신청이 종료됐어요.');
  }

  function editor(size, team) {
    return <ExtraForm key={(team?.id || 'new') + size} size={size} leader={me.id} team={team} people={candidates} names={names}
      busy={action.busy} cancel={() => setForm(null)} submit={values => apply(values, team)} />;
  }

  return (
    <>
      <section className="panel stack">
        <div className="row between">
          <h2>추가 촬영 신청</h2>
          <span className={'pill' + (open ? ' live' : '')}>{open ? '신청 가능' : '신청 마감'}</span>
        </div>
        <p>추가 촬영은 세 번째까지 친구 두 명과 함께 찍어요. 둘이서 찍는 사진은 두 사람 모두 네 번째일 때만 가능해요.</p>
        <p className="hint">내가 신청하거나 동의한 추가팀 {participating}개 / 최대 3개 · 확정된 팀만 촬영 횟수에 들어가요.</p>
        <label>
          <input type="checkbox" checked={muted} disabled={action.busy}
            onChange={() => send({ type: 'mute', muted: !muted }, muted ? '이제 새 초대를 받을 수 있어요.' : '새 초대를 받지 않아요.')} />
          추가 촬영 신청 받지 않기
        </label>
        {muted && <p className="hint">새 초대 대상에서 빠져요. 이미 받은 초대와 내 팀은 그대로예요.</p>}
        {!open ? <p className="notice">지금은 새 신청과 동의가 마감됐어요. 추가로 원하는 변경이 있다면 선생님께 말씀해 주세요.</p> :
          full ? <p className="notice">추가팀 자리를 모두 사용했어요.</p> :
          !nextSize ? <p className="notice">먼저 신청한 팀이 확정될 때까지 기다려 주세요.</p> :
            form === 'new' ? editor(nextSize) : <button className="main" disabled={action.busy} onClick={() => setForm('new')}>
              {nextSize === 2 ? '＋ 네 번째 2인조 만들기' : '＋ 추가 촬영팀 만들기 · 3인조'}
            </button>}
      </section>
      <section className="panel stack">
        <h2>초대와 신청 내역</h2>
        {!pending.length && <p className="hint">기다리는 초대나 신청이 없어요.</p>}
        {pending.map(team => {
          const accepted = team.accepted.includes(me.id);
          const leader = team.leader === me.id;
          const editSize = nextExtraSize(basic, reserved.filter(t => t.id !== team.id));
          const issue = extraSizeNotice(editSize, team.members.length);
          return (
            <article className="tile" key={team.id}>
              <div className="row between">
                <h3>{teamName(team)}</h3>
                <span className={'pill' + (!accepted ? ' wait' : '')}>
                  {team.status === 'pending' ? '선생님 승인 대기' : accepted ? '친구 동의 기다리는 중' : '참여 확인 필요'}
                </span>
              </div>
              <p>{memberNames(team.members, names)}</p>
              <small>{leader ? '내가 대표인 팀' : '대표 ' + names.get(team.leader)} · {team.members.length}명</small>
              {issue && !full && <p className="warning">{issue}</p>}
              {open && leader && !!editSize && form?.id === team.id && form.revision === team.revision ? editor(editSize, team) : (
                <div className="row actions">
                  {!accepted && <button className="main" disabled={action.busy || full || !!issue || !open} onClick={() => reply(team, true)}>참여 동의</button>}
                  {leader && open && <button disabled={action.busy || !editSize} onClick={() => setForm(team)}>신청 수정</button>}
                  <button className="danger" disabled={action.busy} onClick={() => reply(team, false)}>
                    {leader ? '신청 취소' : accepted ? '참여 취소' : '거절'}
                  </button>
                </div>
              )}
              {!leader && <p className="hint">거절하거나 취소하면 이 신청이 끝나요. 누가 거절했는지는 알려주지 않아요.</p>}
            </article>
          );
        })}
        {closed.length > 0 && <details>
          <summary>팀 구성을 완료하지 못했어요 ({closed.length}건)</summary>
          {closed.map(t => <p key={t.id}>{teamName(t)}</p>)}
        </details>}
        <p className="hint">확정된 팀을 바꾸려면 선생님께 말씀해 주세요.</p>
      </section>
      <Feedback action={action} />
    </>
  );
}

export default function GraduationPage() {
  const { api, me, players } = useGraduation();
  const settings = useLive(api, 'settings');
  const enabled = !!settings.value?.enabled;
  const schedule = useLive(api, 'schedule', enabled && me?.role !== 'admin');
  const participating = !!schedule.value?.active;
  const board = useLive(api, 'board', participating);
  const mine = useLive(api, 'mine', participating);
  const directory = useLive(api, 'directory', participating);
  const [extra, setExtra] = useState(false);

  if (settings.error || settings.loading) return <Status error={settings.error} />;
  if (!enabled) return <Status text="지금은 졸업 네컷 행사가 열려 있지 않아요." />;
  if (me.role === 'admin') return <Stage $student><Link className="btn" to="/admin/graduation">졸업 네컷 관리로 이동</Link></Stage>;
  if (schedule.error || schedule.loading) return <Status error={schedule.error} />;
  if (!participating) return <Status text="참여 명단을 선생님께 확인해 주세요." />;
  const sources = [board, mine, directory];
  const error = sources.find(s => s.error)?.error;
  if (error || sources.some(s => s.loading)) return <Status error={error} />;
  if (!board.value || !directory.value) return <Status text="선생님이 촬영을 준비하고 있어요." />;

  const names = new Map(players.map(p => [p.id, p.name]));
  const teams = [schedule.value.basic, ...mine.value.filter(t => t.status === 'confirmed')].filter(Boolean);
  const invitations = mine.value.filter(t => activeRequest(t) && !t.accepted.includes(me.id)).length;
  return (
    <Stage $student>
      <Heading title={me.name + '의 졸업 네컷'}>우리 반 친구들과 함께 추억을 남겨요.</Heading>
      <nav className="tabs" aria-label="졸업 네컷 메뉴">
        <button aria-pressed={!extra} onClick={() => setExtra(false)}>내 촬영 일정</button>
        <button aria-pressed={extra} onClick={() => setExtra(true)}>추가 촬영{invitations > 0 && ' · 초대 ' + invitations}</button>
      </nav>
      {extra ? <Extras me={me} api={api} players={players} requests={mine.value} basic={schedule.value.basic} names={names}
        directory={directory.value} open={settings.value.open} /> :
        <Schedule teams={teams} board={board.value} names={names} openExtras={() => setExtra(true)} />}
    </Stage>
  );
}
