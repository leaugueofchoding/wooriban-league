import styled from 'styled-components';

export const Stage = styled.div`
  --ink: #173951;
  --teal: #08756b;
  --muted: #546a7d;
  --line: #d9e4eb;
  --tint: #e8f8f4;
  color: var(--ink);
  font-family: 'Pretendard', 'Malgun Gothic', sans-serif;
  font-size: 1rem;
  font-weight: 550;
  line-height: 1.55;
  word-break: keep-all;
  overflow-wrap: anywhere;
  width: 100%;
  max-width: ${p => p.$student ? '850px' : '100%'};
  margin: 0 auto;
  padding: ${p => p.$student ? 'clamp(12px, 3vw, 32px)' : '0'};

  & > * + *, .stack > * + * { margin-top: 16px; }
  h1, h2, h3, p { margin: 0; }
  h1, h2, h3, strong, button, summary, .btn { font-weight: 850; }
  h1, h2, h3 { letter-spacing: -0.04em; line-height: 1.35; }
  h1 { font-size: clamp(1.55rem, 4vw, 2.2rem); }
  h2 { font-size: 1.28rem; }
  h3 { font-size: 1.08rem; }
  small, .hint { font-size: 0.92rem; color: var(--muted); }
  .accent { color: var(--teal); }
  .counter { font-size: 1.38rem; color: var(--teal); font-variant-numeric: tabular-nums; }
  .panel {
    padding: clamp(15px, 2.4vw, 26px);
    background: #fff;
    border: 1px solid #dce7ee;
    border-radius: 22px;
    box-shadow: 0 6px 18px #1e466408;
  }
  .row { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
  .row > * { min-width: 0; }
  .between { justify-content: space-between; }
  .grow { flex: 1 1 170px; }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.89rem;
    line-height: 1.45;
    font-weight: 800;
    background: #edf2f7;
    color: #486075;
    padding: 5px 11px;
    border-radius: 50px;
  }
  .pill.live, .notice { color: #075e56; background: var(--tint); }
  .notice, .warning { padding: 12px 15px; border-radius: 12px; font-weight: 700; }
  .warning, .pill.wait { background: #fff4dc; color: #8a4a0b; }
  .warning > * + * { margin-top: 6px; }
  button, input, select, .btn { font: inherit; font-size: 1rem; }
  button, .btn, summary, input[type=checkbox], select { cursor: pointer; }
  button, .btn {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    gap: 6px;
    min-height: 45px;
    padding: 10px 16px;
    line-height: 1.4;
    font-weight: 800;
    background: #f2f6f9;
    color: var(--ink);
    border: 1px solid #d2dfe8;
    border-radius: 12px;
    text-align: center;
    text-decoration: none;
    transition: background 0.16s, box-shadow 0.16s;
  }
  button.main, .btn.main { color: #fff; background: var(--teal); border-color: var(--teal); }
  button.navy, .btn.navy { color: #fff; background: var(--ink); border-color: var(--ink); }
  button.danger { color: #ac343d; background: #fff2f3; border-color: #f6d1d4; }
  button.arrow { padding: 7px; min-width: 45px; font-size: 1.2rem; }
  button:hover:not(:disabled), .btn:hover { box-shadow: inset 0 0 0 2px #0b6b714d; filter: brightness(0.97); }
  :focus-visible { outline: 3px solid #258be5; outline-offset: 2px; }
  button:disabled { background: #ebeff2; color: #7b8b97; border-color: #e1e7ec; cursor: not-allowed; }
  input:not([type=checkbox]), select {
    padding: 9px 12px;
    min-height: 46px;
    min-width: 0;
    max-width: 100%;
    border: 1px solid #bccfdb;
    border-radius: 11px;
    color: var(--ink);
    background: white;
  }
  input[type=number] { width: 82px; }
  input[type=checkbox] { width: 21px; height: 21px; margin: 0; flex-shrink: 0; accent-color: var(--teal); }
  label { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; min-height: 44px; font-weight: 750; }
  label:has(input[type=checkbox]) { cursor: pointer; }
  summary { padding: 8px 0; min-height: 44px; }
  details[open] > summary { margin-bottom: 10px; }
  .tabs {
    display: grid;
    grid-template-columns: repeat(var(--columns, 2), minmax(0, 1fr));
    gap: 6px;
    background: white;
    border-radius: 16px;
    padding: 6px;
    border: 1px solid var(--line);
  }
  .tabs button { padding: 11px 5px; border: none; background: transparent; }
  .tabs [aria-pressed=true], button[aria-pressed=true] { background: var(--ink); color: white; }
  .options, .grid {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
  }
  .options {
    max-height: min(420px, 55vh);
    overflow: auto;
    padding: 3px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr));
    gap: 8px;
  }
  .choice {
    flex-wrap: nowrap;
    min-height: 54px;
    border: 1px solid var(--line);
    padding: 10px;
    border-radius: 12px;
    background: #fafcfd;
  }
  .choice:has(:checked) { color: #075d54; background: var(--tint); border-color: #68c7b6; }
  .choice:has(:disabled) { cursor: not-allowed; color: #798993; background: #f6f8fa; }
  .choice small, .line small, .tile small { display: block; font-size: 0.84rem; font-weight: 600; }
  .line { padding: 15px 0; border-bottom: 1px solid var(--line); }
  .line:last-child { border: none; padding-bottom: 0; }
  .tile {
    border-radius: 15px;
    border: 1px solid var(--line);
    background: #f8fbfd;
    padding: 16px;
  }
  button.tile { text-align: left; display: block; }
  .tile[aria-pressed=true] small { color: #c8e0ef; }
  .tile.live { background: var(--tint); border-color: #82cfc0; }
  .tile > * + * { margin-top: 10px; }
  table { width: 100%; border-collapse: collapse; text-align: center; font-variant-numeric: tabular-nums; }
  th, td { padding: 9px 4px; border-bottom: 1px solid var(--line); }
  th { background: #f2f6f9; }
  .feedback {
    position: fixed;
    z-index: 9001;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    width: max-content;
    max-width: calc(100% - 24px);
    box-shadow: 0 6px 22px #0a254338;
    background: #173951;
    color: white;
    border-radius: 16px;
    padding: 8px 16px;
  }
  .feedback.error { background: #972f3b; }
  .feedback button { color: white; background: transparent; border: none; padding: 5px; }
  @media (max-width: 660px) {
    .tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .row { gap: 8px; }
    .choice { padding: 8px; gap: 7px; }
    .row.actions > * { flex: 1 1 auto; }
    .tile { padding: 13px; }
  }
`;

export const Banner = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-radius: 24px;
  background: radial-gradient(ellipse at 95% 100%, #236774, transparent 64%), #173951;
  box-shadow: 0 9px 20px #102a4112;
  color: white;
  padding: clamp(18px, 3vw, 30px);
  div > span { color: #ffdc7d; font-size: 0.9rem; font-weight: 900; }
  h1 { margin: 5px 0 6px; }
  p { color: #dbedf7; }
  svg { width: clamp(76px, 15vw, 148px); flex-shrink: 0; }
  @media (max-width: 400px) { svg { width: 60px; } }
`;
