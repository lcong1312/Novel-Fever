import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {BackHandler, View} from 'react-native';
import {BookListScreen} from './src/screen/BookListScreen';
import {ContentsScreen} from './src/screen/ContentsScreen';
import {DetailScreen} from './src/screen/DetailScreen';
import {EpubListScreen} from './src/screen/EpubListScreen';
import {ExploreScreen} from './src/screen/ExploreScreen';
import {FeatureScreen} from './src/screen/FeatureScreen';
import {LibraryScreen} from './src/screen/LibraryScreen';
import {ProfileScreen} from './src/screen/ProfileScreen';
import {RankingScreen} from './src/screen/RankingScreen';
import {ReaderScreen} from './src/screen/ReaderScreen';
import {SettingsScreen} from './src/screen/SettingsScreen';
import {SearchScreen} from './src/screen/SearchScreen';
import {TtsScreen} from './src/screen/TtsScreen';
import {ScreenFrame} from './src/screen/ScreenFrame';
import {VoiceActivationProvider} from './src/screen/VoiceActivation';
import type {Screen} from './src/types';
import {
  initialNavigationState,
  navigationTransition,
  screenKey,
  type NavigationAction,
} from './src/services/navigation';
import {NavigationProvider} from './src/services/NavigationContext';

export default function App(): React.JSX.Element {
  const [navigationState, setNavigationState] = useState(
    initialNavigationState,
  );
  const stateRef = useRef(navigationState);
  const backHandlerRef = useRef<() => boolean>();
  const {screen} = navigationState;
  const commit = useCallback((action: NavigationAction) => {
    const next = navigationTransition(stateRef.current, action);
    stateRef.current = next;
    setNavigationState(next);
  }, []);
  const navigate = useCallback(
    (next: Screen) => commit({type: 'push', screen: next}),
    [commit],
  );
  const goBack = useCallback(
    (fallback?: Screen) => {
      const current = stateRef.current;
      if (
        !fallback &&
        !current.history.length &&
        current.screen.name === 'explore'
      ) {
        return false;
      }
      commit({type: 'back', fallback});
      return true;
    },
    [commit],
  );
  const actions = useMemo(
    () => ({
      navigate,
      replace: (next: Screen) => commit({type: 'replace', screen: next}),
      goBack,
      returnToReader: (reader: Extract<Screen, {name: 'reader'}>) =>
        commit({type: 'returnToReader', reader}),
      registerBackHandler: (handler: () => boolean) => {
        backHandlerRef.current = handler;
        return () => {
          if (backHandlerRef.current === handler) {
            backHandlerRef.current = undefined;
          }
        };
      },
    }),
    [commit, goBack, navigate],
  );
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => backHandlerRef.current?.() || goBack(),
    );
    return () => subscription.remove();
  }, [goBack]);

  function renderOverlay() {
    if (screen.name === 'search') {
      return <SearchScreen setScreen={navigate} />;
    }
    if (screen.name === 'detail') {
      return (
        <DetailScreen
          bookId={screen.bookId}
          setScreen={navigate}
          backScreen={screen.backScreen}
          initialChapterId={screen.initialChapterId}
        />
      );
    }
    if (screen.name === 'bookList') {
      return (
        <BookListScreen
          setScreen={navigate}
          initialSort={screen.sort}
          initialTitle={screen.title}
        />
      );
    }
    if (screen.name === 'contents') {
      return (
        <ContentsScreen
          bookId={screen.bookId}
          setScreen={navigate}
          backScreen={screen.backScreen}
        />
      );
    }
    if (screen.name === 'tts' || screen.name === 'ttsBg') {
      return (
        <TtsScreen
          bookId={screen.bookId}
          chapterId={screen.chapterId}
          setScreen={navigate}
          startPlaying={screen.startPlaying}
          startTextOffset={screen.startTextOffset}
          backScreen={screen.backScreen}
        />
      );
    }
    if (screen.name === 'reader') {
      return (
        <ReaderScreen
          key={JSON.stringify([
            screen.bookId,
            screen.chapterId,
            screen.startScrollPercent,
          ])}
          bookId={screen.bookId}
          chapterId={screen.chapterId}
          setScreen={navigate}
          backScreen={screen.backScreen}
          startScrollPercent={screen.startScrollPercent}
        />
      );
    }
    if (screen.name === 'library') {
      return <LibraryScreen setScreen={navigate} />;
    }
    if (screen.name === 'ranking') {
      return <RankingScreen setScreen={navigate} />;
    }
    if (screen.name === 'profile' || screen.name === 'login') {
      return <ProfileScreen setScreen={navigate} />;
    }
    if (screen.name === 'epubList') {
      return <EpubListScreen setScreen={navigate} />;
    }
    if (screen.name === 'settings') {
      return <SettingsScreen setScreen={navigate} />;
    }
    if (
      [
        'comments',
        'addReview',
        'gifts',
        'rating',
        'report',
        'register',
        'forgot',
        'resendVerify',
        'passwordSettings',
        'emailSettings',
        'config',
        'userSettings',
        'themeConfig',
        'notificationConfig',
        'libSettings',
        'vipSettings',
        'profileSettings',
        'setup',
        'missions',
        'balance',
        'ballot',
        'notifications',
        'messages',
        'chat',
        'tickets',
        'ticket',
        'transactions',
        'loginSessions',
        'publicProfile',
        'fans',
        'redeem',
        'faqs',
        'suggest',
      ].includes(screen.name)
    ) {
      return <FeatureScreen screen={screen as never} setScreen={navigate} />;
    }
    return <ExploreScreen setScreen={navigate} />;
  }

  return (
    <NavigationProvider value={actions}>
      <View style={{flex: 1, backgroundColor: '#fff'}}>
        <VoiceActivationProvider>
          <ScreenFrame key={screenKey(screen)} screenKey={screenKey(screen)}>
            {renderOverlay()}
          </ScreenFrame>
        </VoiceActivationProvider>
      </View>
    </NavigationProvider>
  );
}
