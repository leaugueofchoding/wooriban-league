import { useEffect, useMemo, useRef, useState } from 'react';
import { auth, db } from '../../api/firebase';
import { useClassStore, useLeagueStore } from '../../store/leagueStore';
import { graduationApi } from './graduationApi';

export function useGraduation(boardClassId = null) {
  const currentClassId = useClassStore(s => s.classId);
  // 새 창에서는 리그가 마지막 가입 학급으로 시작할 수 있다. 현황판의 조회만
  // 링크를 연 학급에 고정하고 리그의 선택 학급이나 사용자 설정은 변경하지 않는다.
  const classId = boardClassId ?? currentClassId;
  const players = useLeagueStore(s => s.players);
  const uid = auth.currentUser?.uid;
  const me = uid && players.find(p => p.authUid === uid);
  const id = me?.id;
  const api = useMemo(() => {
    if (![classId, uid, id].every(s => typeof s === 'string' && s && !s.includes('/'))) return null;
    return graduationApi(db, classId, uid, id);
  }, [classId, uid, id]);
  return { api, me, players, currentClassId };
}

function message(error) {
  if (error.code === 'permission-denied') return '참여 권한과 학급 설정을 확인해 주세요.';
  if (error.code) return '연결을 확인하고 다시 시도해 주세요.';
  return error.message || '처리 중 문제가 생겼어요.';
}

export function useLive(api, key, enabled = true) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!api || !enabled) {
      setState(null);
      return;
    }
    let active = true;
    const stop = api.watch(key, value => {
      if (active) setState({ api, key, value });
    }, error => {
      if (active) setState({ api, key, error: message(error) });
    });
    return () => { active = false; stop(); };
  }, [api, key, enabled]);
  if (!api) return { error: '현재 학급의 로그인 정보를 확인해 주세요.' };
  if (!enabled || state?.api !== api || state.key !== key) return { loading: true };
  return state;
}

export function useAction() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  async function run(operation, success) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await operation();
      if (success) setNotice({ text: success });
      return true;
    } catch (error) {
      setNotice({ text: message(error), error: true });
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { busy, run, notice, dismiss: () => setNotice(null) };
}
