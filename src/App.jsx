// src/App.jsx

import React, { useEffect, useState, useMemo } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useMatch, Link } from 'react-router-dom';
import { useLeagueStore, useClassStore } from './store/leagueStore';
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from './api/firebase';
import { doc, getDoc } from 'firebase/firestore';
import styled, { createGlobalStyle } from 'styled-components';

// Page Components
import DashboardPage from './pages/DashboardPage';
import HomePage from './pages/HomePage';
import AdminPage from './pages/AdminPage';
import ProfilePage from './pages/ProfilePage';
import AvatarEditPage from './pages/AvatarEditPage.jsx';
import ShopPage from './pages/ShopPage';
import MissionsPage from './pages/MissionsPage';
import RecorderPage from './pages/RecorderPage';
import WinnerPage from './pages/WinnerPage';
import RecorderDashboardPage from './pages/RecorderDashboardPage';
import PlayerStatsPage from './pages/PlayerStatsPage';
import TeamDetailPage from './pages/TeamDetailPage';
import SuggestionPage from './pages/SuggestionPage';
import MyRoomPage from './pages/MyRoomPage';
import BroadcastPage from './pages/BroadcastPage';
import MissionGalleryPage from './pages/MissionGalleryPage';
import LandingPage from './pages/LandingPage.jsx';
import JoinPage from './pages/JoinPage.jsx';
import PetPage from './features/pet/PetPage.jsx';
import PetDexPage from './features/pet/PetDexPage.jsx';
import PetSelectionPage from './features/pet/PetSelectionPage.jsx';
import PetCenterPage from './features/pet/PetCenterPage.jsx';


// Common Components
import Auth from './components/Auth';
import AttendanceModal from './components/AttendanceModal';
import PointAdjustmentModal from './components/PointAdjustmentModal';
import Footer from './components/Footer';
import PatchNoteModal from './components/PatchNoteModal';
import PetGiftModal from './components/PetGiftModal';
import BattlePage from './features/battle/BattlePage.jsx';
import RandomBattleMatchModal from './features/battle/RandomBattleMatchModal.jsx';
import RandomTeamBattlePage from './features/battle/RandomTeamBattlePage.jsx';
import TeamBattlePage from './features/battle/TeamBattlePage.jsx';
import NoticePage from './pages/NoticePage.jsx';
import TermsPage from './pages/TermsPage';

const GraduationPage = React.lazy(() => import('./features/graduation/GraduationPage'));
const GraduationBoard = React.lazy(() => import('./features/graduation/GraduationBoard'));

function OutsideGraduationBoard({ children }) {
  return useMatch('/graduation/board') ? null : children;
}

const EventNavigation = styled.div`
  &, .league-header { display: contents; }
  nav { display: none; }
  @media (max-width: 768px) {
    .league-header { display: none; }
    nav {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: white;
      padding: 4px 14px;
    }
    nav a { color: #163854; font-weight: 800; padding: 12px 4px; text-decoration: none; }
  }
`;

function RouteHeader({ user }) {
  const admin = useMatch('/admin/graduation');
  const student = useMatch('/graduation');
  if (!admin && !student) return <Auth user={user} />;
  return (
    <EventNavigation>
      <div className="league-header"><Auth user={user} /></div>
      <nav aria-label="졸업 네컷 바로가기">
        <Link to="/">← 우리반 리그</Link>
        {admin ? <Link to="/admin/mission">관리 메뉴</Link> : <Link to="/profile">내 프로필</Link>}
      </nav>
    </EventNavigation>
  );
}

const GlobalBackground = createGlobalStyle`
  body {
    background-color: ${props => props.$themeColor};
    transition: background-color 0.3s ease;
    margin: 0;
    padding: 0;
    min-height: 100vh;
  }
`;

const AppWrapper = styled.div`
  display: flex;
  flex-direction: column;
  min-height: 100vh;
`;

const MainContent = styled.main`
  flex-grow: 1;
`;

const AccessDeniedWrapper = styled.div`
  max-width: 800px;
  margin: 4rem auto;
  padding: 2rem;
  text-align: center;
  background-color: #fff;
  border-radius: 8px;
  box-shadow: 0 4px 8px rgba(0,0,0,0.1);
`;
const AccessDeniedMessage = styled.h2`
  color: #dc3545;
`;
const GoToHomeButton = styled(Link)`
  display: inline-block;
  margin-top: 1.5rem;
  padding: 0.8rem 1.5rem;
  background-color: #007bff;
  color: white;
  text-decoration: none;
  border-radius: 8px;
  font-weight: bold;
`;

function AccessDenied() {
  return (
    <AccessDeniedWrapper>
      <AccessDeniedMessage>🚫 접근 권한이 없습니다.</AccessDeniedMessage>
      <p>이 페이지에 접근할 수 있는 권한이 없거나, 로그인이 필요합니다.</p>
      <GoToHomeButton to="/">대시보드로 돌아가기</GoToHomeButton>
    </AccessDeniedWrapper>
  );
}

const ProtectedRoute = ({ children }) => {
  const { players, isLoading } = useLeagueStore();
  const currentUser = auth.currentUser;
  const location = useLocation();

  const isPlayerRegistered = useMemo(() => {
    if (!currentUser || players.length === 0) return false;
    return players.some(p => p.authUid === currentUser.uid);
  }, [players, currentUser]);

  if (isLoading) return null;

  const inviteCode = sessionStorage.getItem('inviteCode');
  if (currentUser && inviteCode) {
    return <Navigate to={`/join?inviteCode=${inviteCode}`} state={{ from: location }} replace />;
  }

  if (!currentUser || !isPlayerRegistered) {
    return <Navigate to="/" state={{ from: location }} replace />;
  }

  return children;
};

const AdminRoute = ({ children }) => {
  const { players, isLoading } = useLeagueStore();
  const currentUser = auth.currentUser;
  const location = useLocation();

  const myPlayerData = useMemo(() => {
    if (!currentUser || players.length === 0) return null;
    return players.find(p => p.authUid === currentUser.uid);
  }, [players, currentUser]);

  if (isLoading) return null;

  if (!currentUser || !myPlayerData || myPlayerData.role !== 'admin') {
    return <Navigate to="/access-denied" state={{ from: location }} replace />;
  }

  return children;
};



function RouteScopedMatchListener() {
  const location = useLocation();
  const { currentSeason, subscribeToMatches } = useLeagueStore();
  const shouldListen =
    location.pathname === '/broadcast' ||
    location.pathname === '/recorder-dashboard';

  useEffect(() => {
    if (!shouldListen || !currentSeason?.id) return;

    // 비용 절감은 유지하면서 실시간성이 필요한 화면에서만 경기 데이터를 구독합니다.
    const existingListener = useLeagueStore.getState().listeners?.matches;
    existingListener?.();
    subscribeToMatches(currentSeason.id);

    return () => {
      const state = useLeagueStore.getState();
      state.listeners?.matches?.();
      useLeagueStore.setState(prev => ({
        listeners: {
          ...prev.listeners,
          matches: null,
        },
      }));
    };
  }, [shouldListen, currentSeason?.id, subscribeToMatches]);

  return null;
}

function App() {
  const {
    isLoading, setLoading, initializeClass, cleanupListeners,
    checkAttendance, pointAdjustmentNotification, themeColor
  } = useLeagueStore();
  const { classId, setClassId } = useClassStore();

  const [authChecked, setAuthChecked] = useState(false);
  const [isPatchNoteModalOpen, setIsPatchNoteModalOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState(auth.currentUser);

  // ★ [핵심] 앱이 실행되자마자 URL에 있는 초대코드를 잡아채서 킵해둡니다. (QR코드 접속 유저용)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('inviteCode');
    if (code) {
      sessionStorage.setItem('inviteCode', code);
    }
  }, []);

  useEffect(() => {
    const defaultClassId = import.meta.env.VITE_DEFAULT_CLASS_ID || "25-hwachang-6-2";

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setLoading(true);

      if (user) {
        let resolvedClassId = defaultClassId;
        try {
          const userDoc = await getDoc(doc(db, 'users', user.uid));
          if (userDoc.exists() && userDoc.data().lastJoinedClassId) {
            resolvedClassId = userDoc.data().lastJoinedClassId;
          }
        } catch (e) {
          console.error(e);
        }
        setClassId(resolvedClassId);
        await initializeClass(resolvedClassId);
        checkAttendance();
        setAuthChecked(true);
        setLoading(false);
      } else {
        cleanupListeners();
        setClassId(null);
        setAuthChecked(true);
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!authChecked || isLoading) {
    const message = !authChecked ? "인증 정보 확인 중..." : (classId ? "데이터 로딩 중..." : "학급 정보를 설정하는 중...");
    return <div style={{ textAlign: 'center', padding: '2rem' }}>{message}</div>;
  }

  // ★ [핵심] 로그인 처리 직후, 세션스토리지에 남은 코드가 있다면 바로 판단합니다.
  const pendingInviteCode = sessionStorage.getItem('inviteCode');

  return (
    <BrowserRouter>
      <RouteScopedMatchListener />
      <GlobalBackground $themeColor={themeColor} />
      <AppWrapper>
        <OutsideGraduationBoard>
          {currentUser && <RouteHeader user={currentUser} />}
          {currentUser && <RandomBattleMatchModal />}
          <AttendanceModal />
          <PetGiftModal />
          {pointAdjustmentNotification && <PointAdjustmentModal />}
          <PatchNoteModal isOpen={isPatchNoteModalOpen} onClose={() => setIsPatchNoteModalOpen(false)} />
        </OutsideGraduationBoard>
        <MainContent>
          <Routes>
            {/* ★ [핵심] 로그인이 되었는데 초대코드가 있으면 Dashboard를 띄우지 않고 바로 Join으로 보냅니다. */}
            <Route path="/" element={
              currentUser
                ? (pendingInviteCode ? <Navigate to={`/join?inviteCode=${pendingInviteCode}`} replace /> : <DashboardPage />)
                : <LandingPage />
            } />
            <Route path="/join" element={currentUser ? <JoinPage /> : <Navigate to="/" replace />} />
            <Route path="/access-denied" element={<AccessDenied />} />
            <Route path="/broadcast" element={<BroadcastPage />} />
            <Route path="/graduation" element={
              <ProtectedRoute><React.Suspense fallback="촬영 일정 확인 중…"><GraduationPage /></React.Suspense></ProtectedRoute>
            } />
            <Route path="/graduation/board" element={
              <ProtectedRoute><React.Suspense fallback="현황판 준비 중…"><GraduationBoard /></React.Suspense></ProtectedRoute>
            } />

            <Route path="/league" element={<ProtectedRoute><HomePage /></ProtectedRoute>} />
            <Route path="/league/teams/:teamId" element={<ProtectedRoute><TeamDetailPage /></ProtectedRoute>} />
            <Route path="/missions" element={<ProtectedRoute><MissionsPage /></ProtectedRoute>} />
            <Route path="/shop" element={<ProtectedRoute><ShopPage /></ProtectedRoute>} />
            <Route path="/winner" element={<ProtectedRoute><WinnerPage /></ProtectedRoute>} />
            <Route path="/profile/edit" element={<ProtectedRoute><AvatarEditPage /></ProtectedRoute>} />
            <Route path="/profile/:playerId/stats" element={<ProtectedRoute><PlayerStatsPage /></ProtectedRoute>} />
            <Route path="/profile/:playerId" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
            <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
            <Route path="/recorder-dashboard" element={<ProtectedRoute><RecorderDashboardPage /></ProtectedRoute>} />
            <Route path="/recorder/:missionId" element={<ProtectedRoute><RecorderPage /></ProtectedRoute>} />
            <Route path="/recorder" element={<ProtectedRoute><RecorderPage /></ProtectedRoute>} />
            <Route path="/suggestions" element={<ProtectedRoute><SuggestionPage /></ProtectedRoute>} />
            <Route path="/my-room/:playerId" element={<ProtectedRoute><MyRoomPage /></ProtectedRoute>} />
            <Route path="/mission-gallery" element={<ProtectedRoute><MissionGalleryPage /></ProtectedRoute>} />

            <Route path="/pet" element={<ProtectedRoute><PetPage /></ProtectedRoute>} />
            <Route path="/pet-dex" element={<ProtectedRoute><PetDexPage /></ProtectedRoute>} />
            <Route path="/pet/select" element={<ProtectedRoute><PetSelectionPage /></ProtectedRoute>} />
            <Route path="/pet-center" element={<ProtectedRoute><PetCenterPage /></ProtectedRoute>} />
            <Route path="/battle/team/:matchId" element={<ProtectedRoute><RandomTeamBattlePage /></ProtectedRoute>} />
            <Route path="/battle/team-fight/:matchId" element={<ProtectedRoute><TeamBattlePage /></ProtectedRoute>} />
            <Route path="/battle/:opponentId" element={<ProtectedRoute><BattlePage /></ProtectedRoute>} />
            <Route path="/notices" element={<ProtectedRoute><NoticePage /></ProtectedRoute>} />

            <Route path="/admin" element={<AdminRoute><AdminPage /></AdminRoute>} />
            <Route path="/admin/:tab" element={<AdminRoute><AdminPage /></AdminRoute>} />
            <Route path="/terms" element={<TermsPage />} />
            {/* 어떤 라우트에도 안 걸리면 흰 화면 대신 홈으로 돌려보냅니다. */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </MainContent>
        <OutsideGraduationBoard>
          <Footer onVersionClick={() => setIsPatchNoteModalOpen(true)} />
        </OutsideGraduationBoard>
      </AppWrapper>
    </BrowserRouter>
  );
}

export default App;