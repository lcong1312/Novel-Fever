import React, {useEffect, useState} from 'react';
import {Pressable, SafeAreaView, Text, View} from 'react-native';
import {getChapter} from '../services/api';
import {defaultSettings, getSettings, saveSettings, getAuthToken} from '../services/storage';
import {tts, type TtsState} from '../services/tts';
import type {ReaderSettings, Screen} from '../types';
import {Stepper, TopAction} from './common';
import {styles} from './styles';

export function TtsScreen({
  bookId,
  chapterId,
  setScreen,
}: {
  bookId: string;
  chapterId: string;
  setScreen: (screen: Screen) => void;
}) {
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('TTS Reader');
  const [settings, setSettings] = useState<ReaderSettings>(defaultSettings);
  const [state, setState] = useState<TtsState>('idle');

  useEffect(() => {
    let alive = true;
    Promise.all([getSettings(), getAuthToken().then(token => getChapter(bookId, chapterId, token || undefined))])
      .then(([savedSettings, chapter]) => {
        if (!alive) {
          return;
        }
        setSettings(savedSettings);
        setTitle(chapter.title);
        setContent(chapter.content || '');
        tts.setRate(savedSettings.ttsRate);
        tts.setPitch(savedSettings.ttsPitch);
      })
      .catch(err => {
        console.error("Error loading chapter content in TTS Screen:", err);
      });
    return () => {
      alive = false;
      tts.stop();
    };
  }, [bookId, chapterId]);

  async function update(next: ReaderSettings) {
    setSettings(next);
    tts.setRate(next.ttsRate);
    tts.setPitch(next.ttsPitch);
    await saveSettings(next);
  }

  async function togglePlay() {
    if (state === 'playing') {
      await tts.pause();
      setState('paused');
      return;
    }
    await tts.speak(content);
    setState('playing');
  }

  async function stop() {
    await tts.stop();
    setState('idle');
  }

  return (
    <SafeAreaView style={styles.ttsSafe}>
      <View style={styles.ttsTop}>
        <TopAction icon="back" onPress={() => setScreen({name: 'reader', bookId, chapterId})} />
        <Text style={styles.ttsTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.topAction} />
      </View>

      <View style={styles.ttsBody}>
        <View style={styles.ttsDisc}>
          <Text style={styles.ttsNote}>♪</Text>
        </View>

        <View style={styles.ttsControls}>
          <Stepper
            label={`Tốc độ: ${(settings.ttsRate * 2).toFixed(1)}x`}
            minus={() =>
              update({
                ...settings,
                ttsRate: Math.max(0.1, Number((settings.ttsRate - 0.05).toFixed(2))),
              })
            }
            plus={() =>
              update({
                ...settings,
                ttsRate: Math.min(1, Number((settings.ttsRate + 0.05).toFixed(2))),
              })
            }
          />
          <Stepper
            label={`Cao độ: ${settings.ttsPitch.toFixed(1)}`}
            minus={() =>
              update({
                ...settings,
                ttsPitch: Math.max(0.5, Number((settings.ttsPitch - 0.1).toFixed(1))),
              })
            }
            plus={() =>
              update({
                ...settings,
                ttsPitch: Math.min(2, Number((settings.ttsPitch + 0.1).toFixed(1))),
              })
            }
          />
        </View>

        <View style={styles.ttsButtons}>
          <Pressable style={styles.ttsIconButton} onPress={stop}>
            <Text style={styles.ttsButtonText}>■</Text>
          </Pressable>
          <Pressable style={styles.ttsPlayButton} onPress={togglePlay}>
            <Text style={styles.ttsPlayText}>{state === 'playing' ? 'Ⅱ' : '▶'}</Text>
          </Pressable>
          <Pressable style={styles.ttsIconButton} onPress={() => setScreen({name: 'reader', bookId, chapterId})}>
            <Text style={styles.ttsButtonText}>↷</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
