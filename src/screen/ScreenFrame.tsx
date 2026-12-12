import React from 'react';
import {View} from 'react-native';
import {useScreenReady} from '../services/useScreenReady';
import {LoadingState} from './LoadingState';

export function ScreenFrame({
  screenKey,
  children,
}: {
  screenKey: string;
  children: React.ReactNode;
}) {
  const ready = useScreenReady(screenKey);
  return (
    <View style={{flex: 1, backgroundColor: '#fff'}}>
      {ready ? children : <LoadingState label="Đang mở màn hình..." />}
    </View>
  );
}
