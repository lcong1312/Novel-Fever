import React, {useEffect, useState} from 'react';
import {Pressable, SafeAreaView, ScrollView, Text, View} from 'react-native';
import {getSettings, saveSettings} from '../services/storage';
import type {ReaderSettings, Screen} from '../types';
import {AppIcon, READER_FONTS, Stepper} from './common';
import {styles} from './styles';
import {useNavigation} from '../services/NavigationContext';
import {LoadingState} from './LoadingState';

export function SettingsScreen(_props: {setScreen: (screen: Screen) => void}) {
  const {goBack} = useNavigation();
  const [settings, setReaderSettings] = useState<ReaderSettings>();

  useEffect(() => {
    getSettings()
      .then(setReaderSettings)
      .catch(err => {
        console.error('Error loading settings:', err);
      });
  }, []);

  async function update(next: ReaderSettings) {
    setReaderSettings(next);
    await saveSettings(next);
  }

  if (!settings) {
    return (
      <SafeAreaView style={styles.app}>
        <LoadingState label="Đang tải cài đặt..." />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.app}>
      <ScrollView
        contentContainerStyle={styles.settingsScreen}
        showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => goBack({name: 'explore'})}>
          <AppIcon name="back" size={26} />
        </Pressable>
        <Text style={styles.settingsTitle}>Cài đặt đọc</Text>
        <Text style={styles.settingLabel}>Theme</Text>
        <View style={styles.optionWrap}>
          {(['light', 'cream', 'green', 'brown', 'dark'] as const).map(
            theme => (
              <Pressable
                key={theme}
                style={[
                  styles.optionPill,
                  settings.theme === theme && styles.optionActive,
                ]}
                onPress={() => update({...settings, theme})}>
                <Text style={styles.optionText}>{theme}</Text>
              </Pressable>
            ),
          )}
        </View>
        <Text style={styles.settingLabel}>Chế độ đọc</Text>
        <View style={styles.optionWrap}>
          {(['scrolling', 'paging'] as const).map(readingMode => (
            <Pressable
              key={readingMode}
              style={[
                styles.optionPill,
                settings.readingMode === readingMode && styles.optionActive,
              ]}
              onPress={() => update({...settings, readingMode})}>
              <Text style={styles.optionText}>
                {readingMode === 'scrolling' ? 'Cuộn dọc' : 'Phân trang'}
              </Text>
            </Pressable>
          ))}
        </View>
        <Stepper
          label={`Cỡ chữ: ${settings.fontSize}`}
          minus={() =>
            update({...settings, fontSize: Math.max(14, settings.fontSize - 1)})
          }
          plus={() =>
            update({...settings, fontSize: Math.min(30, settings.fontSize + 1)})
          }
        />
        <Stepper
          label={`Line height: ${settings.lineHeight.toFixed(2)}`}
          minus={() =>
            update({
              ...settings,
              lineHeight: Math.max(
                1.4,
                Number((settings.lineHeight - 0.05).toFixed(2)),
              ),
            })
          }
          plus={() =>
            update({
              ...settings,
              lineHeight: Math.min(
                2.2,
                Number((settings.lineHeight + 0.05).toFixed(2)),
              ),
            })
          }
        />
        <Text style={styles.settingLabel}>Font</Text>
        <View style={styles.optionWrap}>
          {READER_FONTS.map(fontFamily => (
            <Pressable
              key={fontFamily}
              style={[
                styles.optionPill,
                settings.fontFamily === fontFamily && styles.optionActive,
              ]}
              onPress={() => update({...settings, fontFamily})}>
              <Text style={styles.optionText}>{fontFamily}</Text>
            </Pressable>
          ))}
        </View>
        <Stepper
          label={`TTS speed: ${settings.ttsRate.toFixed(2)}`}
          minus={() =>
            update({
              ...settings,
              ttsRate: Math.max(
                0.2,
                Number((settings.ttsRate - 0.05).toFixed(2)),
              ),
            })
          }
          plus={() =>
            update({
              ...settings,
              ttsRate: Math.min(
                0.9,
                Number((settings.ttsRate + 0.05).toFixed(2)),
              ),
            })
          }
        />
      </ScrollView>
    </SafeAreaView>
  );
}
