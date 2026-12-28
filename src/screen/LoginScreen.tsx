import React, {useState} from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  Text,
  TextInput,
  View,
} from 'react-native';
import {login as loginApi, register as registerApi} from '../services/api';
import {saveSession} from '../services/storage';
import type {Screen, User} from '../types';
import {APP_ICON, BottomNav, TopAction} from './common';
import {styles} from './styles';
import {useNavigation} from '../services/NavigationContext';

export function LoginScreen({
  setScreen,
  onAuthenticated,
}: {
  setScreen: (screen: Screen) => void;
  onAuthenticated?: (user: User) => void;
}) {
  const {goBack} = useNavigation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState<User>();
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [registering, setRegistering] = useState(false);

  async function submit() {
    if (submitting) {
      return;
    }
    setMessage('');
    setSubmitting(true);
    try {
      const result = registering
        ? await registerApi(email, password)
        : await loginApi(email, password);
      if (!result.token) throw new Error('Không nhận được phiên đăng nhập.');
      await saveSession(result.token, result.user);
      if (onAuthenticated) {
        onAuthenticated(result.user);
        return;
      }
      setUser(result.user);
      setMessage('Đăng nhập thành công');
      setScreen({name: 'library'});
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    } finally {
      setSubmitting(false);
    }
  }

  if (user) {
    return (
      <SafeAreaView style={styles.app}>
        <View style={styles.profileLogged}>
          <Image
            source={user.avatar ? {uri: user.avatar} : APP_ICON}
            style={styles.profileAvatar}
          />
          <Text style={styles.loginTitle}>{user.name}</Text>
          <Text style={styles.summary}>Level {user.level || 0}</Text>
          <Pressable
            style={styles.loginButton}
            onPress={() => setScreen({name: 'settings'})}>
            <Text style={styles.loginButtonText}>Cài đặt</Text>
          </Pressable>
        </View>
        <BottomNav active="profile" setScreen={setScreen} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.loginScreen}>
      <View style={styles.loginTop}>
        <TopAction icon="close" onPress={() => goBack({name: 'explore'})} />
        <TopAction icon="globe" />
      </View>
      <View style={styles.loginHero}>
        <View style={styles.loginLogoWrap}>
          <Image source={APP_ICON} style={styles.loginLogo} />
        </View>
        <Text style={styles.loginHeading}>
          {registering ? 'Tạo tài khoản mới' : 'Chào mừng trở lại'}
        </Text>
        <Text style={styles.loginSubtitle}>
          {onAuthenticated
            ? 'Đăng nhập để nghe truyện'
            : 'Đăng nhập để đồng bộ tủ truyện và lịch sử đọc của bạn'}
        </Text>
      </View>
      <View style={styles.loginForm}>
        <Text style={styles.inputLabel}>Email</Text>
        <View style={styles.inputLine}>
          <Text style={styles.inputIcon}>@</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            placeholderTextColor="#888"
            style={styles.loginInput}
          />
        </View>
        <Text style={styles.inputLabel}>Mật khẩu</Text>
        <View style={styles.inputLine}>
          <Text style={styles.inputIcon}>●</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Mật khẩu"
            secureTextEntry
            placeholderTextColor="#888"
            style={styles.loginInput}
          />
        </View>
        <Pressable
          style={[styles.loginButton, submitting && styles.buttonDisabled]}
          disabled={submitting}
          onPress={submit}>
          {submitting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.loginButtonText}>
              {registering ? 'Đăng ký' : 'Đăng nhập'}
            </Text>
          )}
        </Pressable>
        <Pressable
          disabled={submitting}
          onPress={() => {
            setRegistering(current => !current);
            setMessage('');
          }}>
          <Text style={styles.linkText}>
            {registering
              ? 'Đã có tài khoản? Đăng nhập'
              : 'Chưa có tài khoản? Đăng ký'}
          </Text>
        </Pressable>
        {message ? <Text style={styles.loginMessage}>{message}</Text> : null}
        <Text style={styles.termsText}>
          Khi bạn nhấn đăng nhập mặc nhiên được coi là đồng ý với
        </Text>
        <Text style={styles.linkText}>
          Chính sách bảo mật cùng Điều khoản và điều kiện
        </Text>
      </View>
    </SafeAreaView>
  );
}
