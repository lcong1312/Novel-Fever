import React, {useState} from 'react';
import {Image, Pressable, SafeAreaView, Text, TextInput, View} from 'react-native';
import {login as loginApi} from '../services/api';
import {saveSession} from '../services/storage';
import type {Screen, User} from '../types';
import {APP_ICON, BottomNav, GOOGLE_ICON, TopAction} from './common';
import {styles} from './styles';

export function LoginScreen({setScreen}: {setScreen: (screen: Screen) => void}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState<User>();
  const [message, setMessage] = useState('');

  async function submit() {
    setMessage('');
    try {
      const result = await loginApi(email, password);
      await saveSession(result.token, result.user);
      setUser(result.user);
      setMessage('Đăng nhập thành công');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    }
  }

  if (user) {
    return (
      <SafeAreaView style={styles.app}>
        <View style={styles.profileLogged}>
          <Image source={user.avatar ? {uri: user.avatar} : APP_ICON} style={styles.profileAvatar} />
          <Text style={styles.loginTitle}>{user.name}</Text>
          <Text style={styles.summary}>Level {user.level || 0}</Text>
          <Pressable style={styles.loginButton} onPress={() => setScreen({name: 'settings'})}>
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
        <TopAction icon="close" onPress={() => setScreen({name: 'explore'})} />
        <TopAction icon="globe" />
      </View>
      <Image source={APP_ICON} style={styles.loginLogo} />
      <View style={styles.loginForm}>
        <View style={styles.inputLine}>
          <Text style={styles.inputIcon}>✉</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email"
            autoCapitalize="none"
            placeholderTextColor="#888"
            style={styles.loginInput}
          />
        </View>
        <View style={styles.inputLine}>
          <Text style={styles.inputIcon}>▣</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Mật khẩu"
            secureTextEntry
            placeholderTextColor="#888"
            style={styles.loginInput}
          />
        </View>
        <Pressable style={styles.loginButton} onPress={submit}>
          <Text style={styles.loginButtonText}>Đăng nhập</Text>
        </Pressable>
        <Pressable style={styles.googleButton}>
          <Image source={GOOGLE_ICON} style={styles.googleIcon} />
        </Pressable>
        <Pressable style={styles.registerButton} onPress={() => setScreen({name: 'register'})}>
          <Text style={styles.registerText}>Đăng ký</Text>
        </Pressable>
        <Pressable onPress={() => setScreen({name: 'forgot'})}>
          <Text style={styles.forgotText}>Quên mật khẩu</Text>
        </Pressable>
        {message ? <Text style={styles.loginMessage}>{message}</Text> : null}
        <Text style={styles.termsText}>
          Khi bạn nhấn đăng nhập mặc nhiên được coi là đồng ý với
        </Text>
        <Text style={styles.linkText}>Chính sách bảo mật cùng Điều khoản và điều kiện</Text>
      </View>
    </SafeAreaView>
  );
}
