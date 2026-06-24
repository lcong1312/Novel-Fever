import React, {useState} from 'react';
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
import {TtsScreen} from './src/screen/TtsScreen';
import type {Screen} from './src/types';

export default function App(): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({name: 'explore'});

  if (screen.name === 'detail') {
    return <DetailScreen bookId={screen.bookId} setScreen={setScreen} />;
  }
  if (screen.name === 'bookList') {
    return <BookListScreen setScreen={setScreen} />;
  }
  if (screen.name === 'contents') {
    return <ContentsScreen bookId={screen.bookId} setScreen={setScreen} />;
  }
  if (screen.name === 'tts' || screen.name === 'ttsBg') {
    return (
      <TtsScreen
        bookId={screen.bookId}
        chapterId={screen.chapterId}
        setScreen={setScreen}
      />
    );
  }
  if (screen.name === 'reader') {
    return (
      <ReaderScreen
        bookId={screen.bookId}
        chapterId={screen.chapterId}
        setScreen={setScreen}
      />
    );
  }
  if (screen.name === 'library') {
    return <LibraryScreen setScreen={setScreen} />;
  }
  if (screen.name === 'ranking') {
    return <RankingScreen setScreen={setScreen} />;
  }
  if (screen.name === 'profile' || screen.name === 'login') {
    return <ProfileScreen setScreen={setScreen} />;
  }
  if (screen.name === 'settings') {
    return <SettingsScreen setScreen={setScreen} />;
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
    return <FeatureScreen screen={screen as never} setScreen={setScreen} />;
  }
  return <ExploreScreen setScreen={setScreen} />;
}
