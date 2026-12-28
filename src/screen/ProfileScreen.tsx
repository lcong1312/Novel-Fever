import React, {useEffect, useState} from 'react';
import {
  Image,
  NativeModules,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {getProfile, logout} from '../services/api';
import {clearSession, getAuthToken, getCurrentUser} from '../services/storage';
import type {Screen, User} from '../types';
import {APP_ICON, AppIcon, BottomNav} from './common';
import {LoginScreen} from './LoginScreen';
import {EpubImport} from './EpubImport';
import {styles} from './styles';
import {LoadingState} from './LoadingState';

const appVersion = NativeModules.CitVoice?.appVersion as string | undefined;

export function ProfileScreen({
  setScreen,
}: {
  setScreen: (screen: Screen) => void;
}) {
  const [user, setUser] = useState<User>();
  const [checked, setChecked] = useState(false);
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    let alive = true;
    async function loadProfile() {
      const [cached, token] = await Promise.all([
        getCurrentUser(),
        getAuthToken(),
      ]);
      if (!alive) return;
      if (!token) {
        if (cached) await clearSession();
        return;
      }
      try {
        const profile = await getProfile(token);
        if (!alive) return;
        setUser(profile);
        setVerified(true);
      } catch (error) {
        if (!alive) return;
        if ((error as {status?: number})?.status === 401) {
          if ((await getAuthToken()) === token && alive) await clearSession();
          return;
        }
        // Keep the offline library available without claiming the session is valid.
        setUser(cached);
      }
    }
    void loadProfile()
      .catch(error => console.error('Error loading local profile:', error))
      .finally(() => {
        if (alive) setChecked(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!checked) {
    return (
      <SafeAreaView style={styles.app}>
        <LoadingState label="Đang mở tài khoản..." />
      </SafeAreaView>
    );
  }

  if (!user) {
    return <LoginScreen setScreen={setScreen} />;
  }

  return (
    <SafeAreaView style={styles.app}>
      <ScrollView
        contentContainerStyle={styles.profileScreen}
        showsVerticalScrollIndicator={false}>
        <View style={styles.profileTitleRow}>
          <Text style={styles.profilePageTitle}>Tài khoản</Text>
          {appVersion ? (
            <Text style={styles.profileMeta}>v{appVersion}</Text>
          ) : null}
        </View>
        <View style={styles.profileHeader}>
          <Image
            source={user.avatar ? {uri: user.avatar} : APP_ICON}
            style={styles.profileAvatar}
          />
          <View style={styles.profileHeaderText}>
            <Text style={styles.profileName}>{user.name}</Text>
            <Text style={styles.profileMeta}>
              LV {user.level || 0} · EXP {user.exp || 0}
            </Text>
            <Text style={styles.profileMeta}>
              {!verified
                ? 'Chưa kiểm tra được phiên đăng nhập'
                : user.isactive
                ? 'Đã kích hoạt nghe truyện'
                : 'Chưa kích hoạt nghe truyện'}
            </Text>
          </View>
        </View>
        <EpubImport openLibrary={() => setScreen({name: 'library'})} />
        {verified && user.role === 1 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Danh sách EPUB"
            style={styles.profileMenuItem}
            onPress={() => setScreen({name: 'epubList'})}>
            <AppIcon name="library" color="#1b6f96" size={23} />
            <View style={styles.profileHeaderText}>
              <Text style={styles.profileMenuTitle}>Danh sách EPUB</Text>
              <Text style={styles.profileMenuDesc}>
                Quản lý truyện đã nhập
              </Text>
            </View>
            <AppIcon name="chevron" size={20} />
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Phiên đăng nhập"
          style={styles.profileMenuItem}
          onPress={() => setScreen({name: 'loginSessions'})}>
          <AppIcon name="device" color="#1b6f96" size={23} />
          <View style={styles.profileHeaderText}>
            <Text style={styles.profileMenuTitle}>Phiên đăng nhập</Text>
            <Text style={styles.profileMenuDesc}>Thiết bị đã đăng nhập</Text>
          </View>
          <AppIcon name="chevron" size={20} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Đăng xuất"
          style={styles.logoutButton}
          onPress={() => {
            void getAuthToken().then(async token => {
              await clearSession();
              setUser(undefined);
              if (token) await logout(token).catch(() => undefined);
            });
          }}>
          <Text style={styles.logoutText}>Đăng xuất</Text>
        </Pressable>
      </ScrollView>
      <BottomNav active="profile" setScreen={setScreen} />
    </SafeAreaView>
  );
}
