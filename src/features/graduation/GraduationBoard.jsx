import { Fragment, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { Camera, Status } from './Common';
import { useGraduation, useLive } from './useGraduation';
import { teamNumber } from './queue';

const Screen = styled.div`
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto auto;
  gap: clamp(12px, 2.3vh, 32px);
  background: #122e49;
  color: #fff;
  padding: clamp(18px, 3.4vh, 60px) 5vw;
  font-family: 'Pretendard', 'Malgun Gothic', sans-serif;
  word-break: keep-all;
  overflow-wrap: anywhere;
  font-weight: 850;
  line-height: 1.25;
  letter-spacing: -0.035em;

  header, .title, .controls, .stats { display: flex; align-items: center; gap: 14px; }
  header, .stats { justify-content: space-between; flex-wrap: wrap; }
  .title { margin: 0; font-size: clamp(1.35rem, 4.5vmin, 4rem); }
  .title span { color: #ffda77; white-space: nowrap; }
  .title svg { width: clamp(42px, 7vmin, 100px); }
  .controls { gap: 8px; }
  .controls a, .controls button {
    color: #e2eef7;
    background: #20415e;
    border: 1px solid #456580;
    border-radius: 12px;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    padding: 8px 16px;
    min-height: 44px;
    font: inherit;
    font-size: 1rem;
    cursor: pointer;
  }
  .focus {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 1.6vh;
    text-align: center;
    border-radius: clamp(20px, 4vmin, 56px);
    color: #10364c;
    background: #ecfff9;
    padding: 3vh 4vw;
    position: relative;
    overflow: hidden;
  }
  .focus::before, .focus::after {
    content: '';
    position: absolute;
    width: 22vmin;
    height: 22vmin;
    border-radius: 50%;
    border: 3vmin solid #ffdb73;
    top: -13vmin;
    right: -10vmin;
  }
  .focus::after {
    border-color: #82ded2;
    inset: auto auto -15vmin -10vmin;
  }
  .focus > * { position: relative; z-index: 1; }
  .tag {
    color: #fff;
    background: #08776b;
    border-radius: 80px;
    padding: 0.4em 1.1em;
    font-size: clamp(1.15rem, 3.6vmin, 3.5rem);
  }
  .number {
    font-size: clamp(4.4rem, 17vmin, 17rem);
    font-weight: 950;
    letter-spacing: -0.07em;
    line-height: 1.1;
  }
  .number.message { font-size: clamp(2rem, 7vmin, 7rem); }
  .names { font-size: clamp(1.4rem, 5vmin, 5.5rem); }
  .names, .upcoming small { text-wrap: balance; }
  .names b, .upcoming small b { display: inline-block; max-width: 100%; font-weight: inherit; }
  .upcoming { display: grid; grid-template-columns: 1fr 1fr; gap: 2vw; }
  .upcoming section {
    background: #234664;
    color: #fff;
    padding: 2.5vh 2.5vw;
    border-radius: 22px;
    font-size: clamp(1.45rem, 4.4vmin, 5rem);
    text-align: center;
  }
  .upcoming span { color: #80efda; }
  .upcoming section + section span { color: #ffdb79; }
  .upcoming small { display: block; margin-top: 1vh; font-size: 0.63em; color: #e3edf5; }
  .stats { font-size: clamp(1.1rem, 3.2vmin, 3.5rem); margin: 0 0 1.4vh; }
  .track { height: clamp(12px, 2.1vh, 30px); border-radius: 40px; overflow: hidden; background: #34546e; }
  .fill { height: 100%; background: #68dfc5; border-radius: 40px; }
  @media (max-width: 700px) {
    .upcoming { grid-template-columns: 1fr; gap: 12px; }
    .upcoming section { padding: 16px; }
    .upcoming small { font-size: 1.05rem; }
    .controls { margin-left: auto; }
    .focus { min-height: 250px; }
  }
  @media (max-width: 400px) {
    .title { gap: 8px; font-size: clamp(1rem, 5.7vw, 1.35rem); }
    .title svg { width: 10vw; }
    header { gap: 8px; }
    .controls small { font-size: 0.8rem; }
  }
  @media (max-width: 700px) and (max-height: 720px) {
    gap: 10px;
    padding-block: 12px;
    .focus { min-height: 210px; }
    .upcoming { gap: 8px; }
    .upcoming section { padding: 12px 8px; }
  }
  @media (min-width: 560px) and (max-height: 540px) and (orientation: landscape) {
    padding: 2vh 4vw;
    gap: 2vh;
    .title { gap: 8px; font-size: 1.2rem; }
    .title svg { width: 34px; }
    .controls { margin-left: 0; }
    .controls a, .controls button { padding-inline: 12px; }
    .focus { min-height: 144px; padding: 2vh 3vw; gap: 1vh; }
    .tag { padding: 0.25em 1em; font-size: 1.05rem; }
    .number { font-size: 17vh; }
    .names { font-size: 1.3rem; }
    .upcoming { grid-template-columns: 1fr 1fr; }
    .upcoming section { padding: 2vh 1vw; font-size: 1.2rem; border-radius: 14px; }
    .upcoming small { font-size: 0.94rem; }
    .stats { margin-bottom: 1vh; font-size: 1rem; }
  }
`;

function Fullscreen() {
  const [full, setFull] = useState(!!document.fullscreenElement);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  async function toggle() {
    try {
      if (full) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  if (!document.fullscreenEnabled || (failed && !full)) {
    return <small role="status">브라우저 메뉴에서 전체 화면을 선택하세요.</small>;
  }
  return <button onClick={toggle}>{full ? '전체 화면 종료' : '전체 화면'}</button>;
}

export default function GraduationBoard() {
  const [params] = useSearchParams();
  const target = params.get('classId');
  const { api, me, currentClassId } = useGraduation(target);
  const settings = useLive(api, 'settings');
  const state = useLive(api, 'board', !!settings.value?.enabled);
  if (settings.loading || settings.error) return <Status error={settings.error} />;
  if (!settings.value?.enabled) return <Status text="지금은 현황판이 닫혀 있어요." />;
  if (state.loading || state.error) return <Status error={state.error} />;
  const board = state.value;
  if (!board) return <Status text="촬영 순서를 준비 중이에요." />;
  const names = id => board.cards.find(c => c.id === id)?.labels.map((label, index) => (
    <Fragment key={index}>{index > 0 && ' · '}<b>{label}</b></Fragment>
  ));
  const total = board.order.length;
  const finished = total > 0 && !board.current && !board.waiting.length;
  const progress = total ? Math.round((board.done.length + board.canceled.length) / total * 100) : 0;

  return (
    <Screen>
      <header>
        <h1 className="title"><Camera />우리반 졸업 네컷 <span>2026</span></h1>
        <div className="controls">
          {target && target !== currentClassId ? <Link to="/">리그로</Link> :
            <Link to={me.role === 'admin' ? '/admin/graduation' : '/graduation'}>{me.role === 'admin' ? '관리로' : '내 일정'}</Link>}
          <Fullscreen />
        </div>
      </header>
      <section className="focus" aria-live="polite">
        <span className="tag">{board.current ? '지금 촬영 중' : finished ? '촬영 종료' : '촬영 준비 중'}</span>
        {board.current ? <>
          <div className="number">{teamNumber(board, board.current)}</div>
          <div className="names">{names(board.current)}</div>
        </> : <div className="number message">
          {finished ? '모두 수고했어요!' : total ? '첫 팀은 준비해 주세요' : '촬영 순서를 정하고 있어요'}
        </div>}
      </section>
      <div className="upcoming">
        {['다음 촬영', '그다음 촬영'].map((label, i) => {
          const id = board.waiting[i];
          return (
            <section key={label}>
              <span>{label}</span> {id ? teamNumber(board, id) : '—'}
              {id && <small>{names(id)}</small>}
            </section>
          );
        })}
      </div>
      <footer>
        <div className="stats">
          <span>촬영 완료 {board.done.length} / 전체 {total}팀{board.canceled.length > 0 && ' · 취소 ' + board.canceled.length + '팀'}</span>
          <span>{progress}%</span>
        </div>
        <div className="track" role="progressbar" aria-label="촬영 진행률" aria-valuenow={progress}>
          <div className="fill" style={{ width: progress + '%' }} />
        </div>
      </footer>
    </Screen>
  );
}
