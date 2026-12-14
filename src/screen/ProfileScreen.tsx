import React, {useEffect, useState} from 'react';
import {
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {getProfile} from '../services/api';
import {clearSession, getAuthToken, getCurrentUser} from '../services/storage';
import type {Screen, User} from '../types';
import {APP_ICON, AppIcon, BottomNav} from './common';
import {LoginScreen} from './LoginScreen';
import {styles} from './styles';
import {LoadingState} from './LoadingState';

export function ProfileScreen({
  setScreen,
}: {
  setScreen: (screen: Screen) => void;
}) {
  const [user, setUser] = useState<User>();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([getCurrentUser(), getAuthToken()]).then(([cached, token]) => {
      if (!alive) {
        return;
      }
      if (cached) {
        setUser(cached);
      }
      if (token) {
        getProfile(token)
          .then(profile => {
            if (alive) setUser(profile);
          })
          .catch(err => {
            console.error('Refresh profile error:', err);
          });
      }
      setChecked(true);
    }).catch(error => {
      console.error('Error loading local profile:', error);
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

  const items: Array<[Screen, string, string]> = [
    [{name: 'missions'}, 'Nhiệm vụ', 'Nhận thưởng hằng ngày'],
    [{name: 'balance'}, 'Số dư ví', 'Token, xu và ballot'],
    [{name: 'ballot'}, 'Bình chọn', 'Vote truyện tháng này'],
    [{name: 'notifications'}, 'Thông báo', 'Chương mới và tương tác'],
    [{name: 'messages'}, 'Tin nhắn', 'Chat với người dùng khác'],
    [{name: 'profileSettings'}, 'Hồ sơ', 'Avatar, tên, giới tính'],
    [{name: 'userSettings'}, 'Cài đặt người dùng', 'Thông tin cá nhân'],
    [{name: 'emailSettings'}, 'Email', 'Thay đổi email tài khoản'],
    [{name: 'passwordSettings'}, 'Mật khẩu', 'Đổi mật khẩu đăng nhập'],
    [{name: 'resendVerify'}, 'Xác thực email', 'Gửi lại email xác minh'],
    [{name: 'settings'}, 'Cài đặt đọc', 'Font, theme, TTS'],
    [{name: 'config'}, 'Ngôn ngữ', 'Tiếng Việt / English'],
    [{name: 'setup'}, 'Thiết lập ban đầu', 'Ngôn ngữ và đồng bộ'],
    [{name: 'notificationConfig'}, 'Cài đặt thông báo', 'Bật tắt từng loại'],
    [{name: 'libSettings'}, 'Cài đặt tủ truyện', 'Sắp xếp thư viện'],
    [{name: 'vipSettings'}, 'Premium', 'Không quảng cáo, tải offline'],
    [{name: 'transactions'}, 'Lịch sử giao dịch', 'Token và đổi thưởng'],
    [{name: 'loginSessions'}, 'Phiên đăng nhập', 'Thiết bị đã đăng nhập'],
    [{name: 'tickets'}, 'Hỗ trợ', 'Gửi ticket cho admin'],
    [{name: 'faqs'}, 'FAQ', 'Câu hỏi thường gặp'],
  ];

  return (
    <SafeAreaView style={styles.app}>
      <ScrollView
        contentContainerStyle={styles.profileScreen}
        showsVerticalScrollIndicator={false}>
        <Text style={styles.profilePageTitle}>Tài khoản</Text>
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
          </View>
        </View>
        <View style={styles.profileBalanceRow}>
          <Pressable
            style={styles.profileBalanceItem}
            onPress={() => setScreen({name: 'balance'})}>
            <Text style={styles.profileBalanceLabel}>Xu</Text>
            <Text style={styles.profileBalanceValue}>{user.tokens || 0}</Text>
          </Pressable>
          <Pressable
            style={styles.profileBalanceItem}
            onPress={() => setScreen({name: 'redeem'})}>
            <Text style={styles.profileBalanceLabel}>Điểm tích lũy</Text>
            <Text style={styles.profileBalanceValue}>{user.score || 0}</Text>
          </Pressable>
          <Pressable
            style={styles.profileBalanceItem}
            onPress={() => setScreen({name: 'ballot'})}>
            <Text style={styles.profileBalanceLabel}>Phiếu Vote</Text>
            <Text style={styles.profileBalanceValue}>{user.ballot || 0}</Text>
          </Pressable>
        </View>
        <View style={styles.profileMenu}>
          {items.map(([screen, title, desc]) => (
            <Pressable
              key={title}
              style={styles.profileMenuItem}
              onPress={() => setScreen(screen)}>
              <View>
                <Text style={styles.profileMenuTitle}>{title}</Text>
                <Text style={styles.profileMenuDesc}>{desc}</Text>
              </View>
              <AppIcon name="chevron" size={20} />
            </Pressable>
          ))}
        </View>
        <Pressable
          style={styles.logoutButton}
          onPress={() => {
            clearSession().then(() => setUser(undefined));
          }}>
          <Text style={styles.logoutText}>Đăng xuất</Text>
        </Pressable>
      </ScrollView>
      <BottomNav active="profile" setScreen={setScreen} />
    </SafeAreaView>
  );
}
