import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AppState} from 'react-native';
import type {Screen} from '../types';
import {useNavigation} from '../services/NavigationContext';
import {clearSession, getAuthToken} from '../services/storage';
import {tts} from '../services/tts';
import {useVoiceActivation} from './VoiceActivation';
import {EmptyState, LoadingState} from './LoadingState';
import {LoginScreen} from './LoginScreen';

type Phase = 'checking' | 'login' | 'allowed' | 'failed' | 'denied';

export function VoiceAccess({
  setScreen,
  children,
}: {
  setScreen: (screen: Screen) => void;
  children: React.ReactNode;
}) {
  const {goBack} = useNavigation();
  const showActivation = useVoiceActivation();
  const [phase, setPhase] = useState<Phase>('checking');
  const denied = useRef(false);
  const deny = useCallback(() => {
    if (denied.current) return;
    denied.current = true;
    setPhase('denied');
    showActivation();
    goBack();
  }, [goBack, showActivation]);

  useEffect(() => {
    if (phase !== 'checking' && phase !== 'allowed') return;
    const controller = new AbortController();
    let checking = false;
    const subscription = tts.subscribeAccessDenied(status => {
      if (controller.signal.aborted) return;
      controller.abort();
      if (status === 403) return deny();
      void clearSession().catch(() => undefined);
      setPhase('login');
    });
    const verify = async () => {
      if (checking || controller.signal.aborted) return;
      checking = true;
      try {
        if (!(await getAuthToken())) {
          if (!controller.signal.aborted) setPhase('login');
          return;
        }
        await tts.checkAccess(controller.signal);
        if (!controller.signal.aborted) setPhase('allowed');
      } catch {
        // A transient outage can keep playing clips already authorized and downloaded.
        if (!controller.signal.aborted && phase === 'checking')
          setPhase('failed');
      } finally {
        checking = false;
      }
    };
    if (phase === 'checking') void verify();
    const timer = setInterval(verify, 30000);
    const foreground = AppState.addEventListener('change', next => {
      if (next === 'active') void verify();
    });
    return () => {
      controller.abort();
      clearInterval(timer);
      foreground.remove();
      subscription.remove();
    };
  }, [deny, phase]);

  if (phase === 'login') {
    return (
      <LoginScreen
        setScreen={setScreen}
        onAuthenticated={user => (user.isactive ? setPhase('allowed') : deny())}
      />
    );
  }
  if (phase === 'allowed') return <>{children}</>;
  if (phase === 'failed') {
    return (
      <EmptyState
        message="Không kiểm tra được quyền nghe. Hãy kiểm tra kết nối mạng."
        onRetry={() => setPhase('checking')}
      />
    );
  }
  return <LoadingState label="Đang kiểm tra quyền nghe…" />;
}
