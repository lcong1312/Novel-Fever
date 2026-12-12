import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

export function LoadingState({
  label = 'Đang tải...',
  overlay = false,
}: {
  label?: string;
  overlay?: boolean;
}) {
  return (
    <View
      style={[layout.center, overlay && layout.overlay]}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      testID="loading-state">
      <ActivityIndicator color="#1b6f96" size="large" />
      <Text style={layout.label}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={layout.center}>
      <Text style={layout.label}>{message}</Text>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          style={layout.retry}
          accessibilityRole="button">
          <Text style={layout.retryText}>Thử lại</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
const layout = StyleSheet.create({
  center: {
    flex: 1,
    minHeight: 180,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 14,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.94)',
    zIndex: 10,
  },
  label: {fontSize: 14, lineHeight: 21, color: '#64748b', textAlign: 'center'},
  retry: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#e8f2f7',
  },
  retryText: {color: '#1b6f96', fontWeight: '600'},
});
