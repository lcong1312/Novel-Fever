import React, {useCallback, useEffect, useRef, useState} from 'react';
import {BackHandler, View} from 'react-native';
import {BookListScreen} from './src/screen/BookListScreen';
import {ContentsScreen} from './src/screen/ContentsScreen';
import {DetailScreen} from './src/screen/DetailScreen';
import {ExploreScreen} from './src/screen/ExploreScreen';
import {FeatureScreen} from './src/screen/FeatureScreen';
import {LibraryScreen} from './src/screen/LibraryScreen';
import {ProfileScreen} from './src/screen/ProfileScreen';
import {RankingScreen} from './src/screen/RankingScreen';
import {ReaderScreen} from './src/screen/ReaderScreen';
import {SettingsScreen} from './src/screen/SettingsScreen';
import {SearchScreen} from './src/screen/SearchScreen';
import {TtsScreen} from './src/screen/TtsScreen';
import type {Screen} from './src/types';

export default function App(): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({name: 'explore'});
  const [screenHistory, setScreenHistory] = useState<Screen[]>([]);
  const screenRef = useRef<Screen>(screen);
  const screenHistoryRef = useRef<Screen[]>([]);
  const [lastBookListProps, setLastBookListProps] = useState<{
    sort?: string;
    title?: string;
  } | null>(null);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    screenHistoryRef.current = screenHistory;
  }, [screenHistory]);

  const navigate = useCallback((nextScreen: Screen) => {
    const current = screenRef.current;
    if (JSON.stringify(current) === JSON.stringify(nextScreen)) {
      return;
    }
    setScreenHistory(history => [...history, current].slice(-30));
    setScreen(nextScreen);
  }, []);

  const goBack = useCallback(() => {
    const history = screenHistoryRef.current;
    const previous = history[history.length - 1];
    if (!previous) {
      if (screenRef.current.name !== 'explore') {
        setScreen({name: 'explore'});
      }
      return true;
    }
    setScreenHistory(history.slice(0, -1));
    setScreen(previous);
    return true;
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      goBack,
    );
    return () => subscription.remove();
  }, [goBack]);

  if (screen.name === 'bookList') {
    if (
      !lastBookListProps ||
      lastBookListProps.sort !== screen.sort ||
      lastBookListProps.title !== screen.title
    ) {
      setLastBookListProps({sort: screen.sort, title: screen.title});
    }
  }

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
      return null;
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
        />
      );
    }
    if (screen.name === 'reader') {
      return (
        <ReaderScreen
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
    <View style={{flex: 1, backgroundColor: '#fff'}}>
      {lastBookListProps && (
        <View
          key={`${lastBookListProps.sort}-${lastBookListProps.title}`}
          style={
            screen.name === 'bookList'
              ? {flex: 1}
              : {display: 'none', height: 0, width: 0}
          }>
          <BookListScreen
            setScreen={navigate}
            initialSort={lastBookListProps.sort}
            initialTitle={lastBookListProps.title}
          />
        </View>
      )}
      {renderOverlay()}
    </View>
  );
}
