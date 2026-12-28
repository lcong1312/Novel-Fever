import React, {createContext, useCallback, useContext, useState} from 'react';
import Clipboard from '@react-native-clipboard/clipboard';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, {Circle, Path, Rect} from 'react-native-svg';
import {VOICE_ACTIVATION_ZALO} from '../config';
import {AppIcon} from './Icon';

const ActivationContext = createContext<() => void>(() => {
  throw new Error('VoiceActivationProvider is missing.');
});

export function useVoiceActivation() {
  return useContext(ActivationContext);
}

// The player unmounts on denial. Keep the dialog over the returning reader.
export function VoiceActivationProvider({children}: React.PropsWithChildren) {
  const [visible, setVisible] = useState(false);
  const show = useCallback(() => setVisible(true), []);
  return (
    <ActivationContext.Provider value={show}>
      {children}
      {visible && <ActivationDialog onClose={() => setVisible(false)} />}
    </ActivationContext.Provider>
  );
}

function Headphones() {
  return (
    <Svg width={152} height={84} viewBox="0 0 152 84" accessible={false}>
      <Circle cx={76} cy={42} r={41} fill="#E4F5F7" />
      <Path
        d="M7 46v2 M14 42v10 M21 37v20 M28 43v8 M124 43v8 M131 37v20 M138 42v10 M145 46v2"
        stroke="#8CCED2"
        strokeWidth={3}
        strokeLinecap="round"
      />
      <Path
        d="M51 49v-8a25 25 0 0 1 50 0v8"
        fill="none"
        stroke="#154963"
        strokeWidth={5}
        strokeLinecap="round"
      />
      <Path
        d="M59 23a25 25 0 0 1 34 0"
        fill="none"
        stroke="#2387A8"
        strokeWidth={7}
        strokeLinecap="round"
      />
      <Rect x={47} y={42} width={14} height={21} rx={7} fill="#278DA9" />
      <Rect x={91} y={42} width={14} height={21} rx={7} fill="#278DA9" />
      <Rect x={55} y={39} width={8} height={27} rx={4} fill="#154963" />
      <Rect x={89} y={39} width={8} height={27} rx={4} fill="#154963" />
      <Path
        d="M68 46v6 M73 40v18 M79 36v26 M84 44v10"
        stroke="#13A59D"
        strokeWidth={3.2}
        strokeLinecap="round"
      />
      <Path d="M110 5q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Z" fill="#F4AD43" />
      <Circle cx={37} cy={22} r={3} fill="#F4B74F" />
    </Svg>
  );
}

function ActivationDialog({onClose}: {onClose: () => void}) {
  const [copied, setCopied] = useState(false);
  function copyNumber() {
    Clipboard.setString(VOICE_ACTIVATION_ZALO);
    setCopied(true);
  }
  return (
    <Modal
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}>
      <ScrollView
        style={styles.overlay}
        contentContainerStyle={styles.center}
        bounces={false}
        showsVerticalScrollIndicator={false}>
        <Pressable
          accessible={false}
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          testID="activation-backdrop"
        />
        <View style={styles.card} accessibilityViewIsModal>
          <Headphones />
          <Text style={styles.title} accessibilityRole="header">
            Kích hoạt tài khoản
          </Text>
          <Text style={styles.description}>
            Hãy liên hệ Zalo để nghe truyện.
          </Text>
          <Text
            style={styles.number}
            selectable
            numberOfLines={1}
            adjustsFontSizeToFit>
            {VOICE_ACTIVATION_ZALO}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sao chép số Zalo"
            onPress={copyNumber}
            style={({pressed}) => [
              styles.action,
              copied && styles.copied,
              pressed && styles.pressed,
            ]}>
            <AppIcon
              name={copied ? 'check' : 'copy'}
              size={20}
              color="#FFFFFF"
            />
            <Text style={styles.actionText} accessibilityLiveRegion="polite">
              {copied ? 'Đã sao chép' : 'Sao chép số Zalo'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đóng"
            onPress={onClose}
            hitSlop={8}
            style={({pressed}) => [styles.close, pressed && styles.pressed]}>
            <AppIcon name="close" size={19} color="#51677B" />
          </Pressable>
        </View>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {backgroundColor: 'rgba(12, 26, 42, 0.56)'},
  center: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 36,
  },
  card: {
    width: '100%',
    maxWidth: 344,
    alignItems: 'center',
    padding: 24,
    paddingTop: 28,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    elevation: 12,
    shadowColor: '#102A43',
    shadowOpacity: 0.18,
    shadowRadius: 20,
    shadowOffset: {width: 0, height: 10},
  },
  close: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0F4F7',
  },
  title: {
    marginTop: 16,
    color: '#112F45',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  description: {
    marginTop: 6,
    color: '#536878',
    fontSize: 15,
    textAlign: 'center',
  },
  number: {
    marginTop: 9,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 1.3,
    color: '#146882',
    fontVariant: ['tabular-nums'],
  },
  action: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 9,
    marginTop: 22,
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 15,
    backgroundColor: '#176F90',
  },
  copied: {backgroundColor: '#0D796C'},
  pressed: {opacity: 0.75},
  actionText: {
    flexShrink: 1,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
});
