import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { useGraduation, useLive } from './useGraduation';

const Entry = styled(Link)`
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1.1rem 1.5rem;
  border-radius: 22px;
  background: #163854;
  color: white;
  box-shadow: 0 6px 18px #13324a18;
  text-decoration: none;
  font-size: 1.2rem;
  font-weight: 850;
  strong { color: #ffdc7d; }
  small { display: block; margin-top: 4px; font-size: 0.94rem; color: #d4e4ef; font-weight: 600; }
  span:first-child { font-size: 2rem; }
  span:last-child { margin-left: auto; font-size: 1.6rem; color: #84ecdd; }
  &:hover { background: #204966; }
  @media (max-width: 480px) { padding: 1rem; gap: 0.75rem; }
`;

export default function GraduationLink() {
  const { api, me } = useGraduation();
  const settings = useLive(api, 'settings');
  const admin = me?.role === 'admin';
  const schedule = useLive(api, 'schedule', !admin && !!settings.value?.enabled);
  if (!settings.value?.enabled || (!admin && !schedule.value?.active)) return null;
  return (
    <Entry to={admin ? '/admin/graduation' : '/graduation'}>
      <span aria-hidden="true">📸</span>
      <div>
        <strong>2026</strong> 우리반 졸업 네컷
        <small>{admin ? '팀 편성과 촬영 순서 관리' : '내 촬영 일정과 친구 초대 확인하기'}</small>
      </div>
      <span aria-hidden="true">→</span>
    </Entry>
  );
}
