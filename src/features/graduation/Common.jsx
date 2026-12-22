import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useClassStore } from '../../store/leagueStore';
import { memberNames, sortByName, toggle } from './model';
import { Banner, Stage } from './styles';

export function BoardLink({ children, ...props }) {
  const classId = useClassStore(s => s.classId);
  return <Link className="btn" to={'/graduation/board?classId=' + encodeURIComponent(classId)} {...props}>{children}</Link>;
}

export function Camera() {
  return (
    <svg viewBox="0 0 158 125" fill="none" aria-hidden="true">
      <g transform="rotate(13 101 55)">
        <rect x="77" y="4" width="55" height="102" rx="5" fill="#fff" />
        {['#ff967c', '#7ce3cc', '#ffcf69', '#b4bcff'].map((color, i) => (
          <rect key={color} x="82" y={9 + 23 * i} width="45" height="20" rx="3" fill={color} />
        ))}
      </g>
      <g transform="rotate(-8 62 78)" stroke="#163852" strokeWidth="4">
        <rect x="25" y="42" width="20" height="15" rx="5" fill="#f9937c" />
        <path d="M17 54H46L53 41H83L89 54H105Q115 54 115 65V103Q115 112 105 112H17Q7 112 7 103V65Q7 54 17 54Z" fill="#ffdc7d" />
        <path d="M10 78H112V97H10Z" fill="#ff977c" stroke="none" />
        <circle cx="63" cy="81" r="24" fill="#fff" />
        <circle cx="63" cy="81" r="15" fill="#205d70" />
        <circle cx="68" cy="76" r="5" fill="#a6f2e9" stroke="none" />
        <path d="M96 65H102" strokeLinecap="round" />
      </g>
      <path d="M31 3L35 17L48 21L35 25L31 39L26 25L13 21L26 17Z" fill="#85e9d9" />
      <path d="M139 73L143 86L155 90L143 94L139 106L135 94L123 90L135 86Z" fill="#ffdc7d" />
    </svg>
  );
}

export function Heading({ title, children }) {
  return (
    <Banner>
      <div>
        <span>2026 · 우리반 졸업 네컷</span>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      <Camera />
    </Banner>
  );
}

export function Status({ error, text }) {
  return (
    <Stage $student>
      <section className="panel stack" role="status">
        <h2>우리반 졸업 네컷</h2>
        <p>{error || text || '촬영 정보를 확인하고 있어요…'}</p>
        {(error || text) && <Link to="/" className="btn">홈으로</Link>}
      </section>
    </Stage>
  );
}

export function Feedback({ action }) {
  const { notice, dismiss, busy } = action;
  if (!notice && !busy) return null;
  return (
    <div className={'feedback row' + (notice?.error ? ' error' : '')} role={notice?.error ? 'alert' : 'status'}>
      <span className="grow">{busy ? '저장 중…' : notice.text}</span>
      {!busy && <button onClick={dismiss} aria-label="안내 닫기">닫기</button>}
    </div>
  );
}

export function Picker({ people, value, onChange, bulk, limit, hint, search = true }) {
  const [query, setQuery] = useState('');
  const [reverse, setReverse] = useState(false);
  const visible = sortByName(people).filter(p => (p.name || '').toLowerCase().includes(query.trim().toLowerCase()));
  if (reverse) visible.reverse();
  return (
    <div className="stack">
      {(bulk || search) && (
        <div className="row">
          {search && <input className="grow" type="search" value={query} onChange={e => setQuery(e.target.value)}
            placeholder="학생 이름 검색" aria-label="학생 이름 검색" />}
          {bulk && <>
            <button onClick={() => setReverse(!reverse)}>이름순 {reverse ? '↓' : '↑'}</button>
            <button onClick={() => onChange(people.map(p => p.id))}>전체 선택</button>
            <button onClick={() => onChange([])}>전체 해제</button>
          </>}
        </div>
      )}
      <div className="options">
        {visible.map(person => {
          const checked = value.includes(person.id);
          const detail = hint?.(person);
          return (
            <label className="choice" key={person.id}>
              <input type="checkbox" checked={checked} disabled={!checked && limit && value.length >= limit}
                onChange={() => onChange(toggle(value, person.id))} />
              <span>{person.name || '이름 없음'}{detail && <small>{detail}</small>}</span>
            </label>
          );
        })}
      </div>
      {!visible.length && <p className="hint">{query ? '검색 결과가 없어요.' : '선택할 학생이 없어요.'}</p>}
    </div>
  );
}

export function ExtraForm({ team, leader, people, names, cancel, submit, busy, teacher, size }) {
  const [members, setMembers] = useState(() => (team?.members || []).filter(id => id !== leader));
  const [name, setName] = useState(team?.name || '');
  const available = people.filter(p => p.id !== leader);
  const unavailable = members.filter(id => !available.some(p => p.id === id));
  const friends = size - 1;
  const ready = members.length === friends && !unavailable.length;
  return (
    <section className="tile">
      <h3>{team ? '팀 수정' : '추가 촬영팀 만들기'} · {size === 2 ? '네 번째 2인조' : '3인조'}</h3>
      <p>대표 {names.get(leader)} · 함께 찍을 친구 {members.length}명 / {friends}명</p>
      {size === 2 && <p className="notice">두 사람 모두 앞선 세 팀이 확정돼야 동의할 수 있어요.</p>}
      <label>팀 이름
        <input className="grow" maxLength={24} value={name} placeholder="선택 사항" onChange={e => setName(e.target.value)} />
      </label>
      <Picker people={available} value={members} onChange={setMembers} limit={friends} />
      {unavailable.length > 0 && (
        <button className="danger" onClick={() => setMembers(members.filter(id => !unavailable.includes(id)))}>
          초대할 수 없는 친구 빼기 ({unavailable.length}명)
        </button>
      )}
      <strong>{memberNames([leader, ...members], names)}</strong>
      <p className="hint">
        {teacher ? '수정하면 대표를 포함한 모든 팀원이 다시 동의해야 합니다.' :
          team ? '수정하면 친구들에게 다시 동의를 받아요.' : '친구들이 모두 동의하고 선생님이 승인하면 확정돼요.'}
      </p>
      <div className="row actions">
        <button onClick={cancel}>닫기</button>
        <button className="main" disabled={busy || !ready} onClick={() => submit({ name, members: [leader, ...members] })}>
          {team ? '수정하고 다시 요청' : '친구에게 초대 보내기'}
        </button>
      </div>
    </section>
  );
}
