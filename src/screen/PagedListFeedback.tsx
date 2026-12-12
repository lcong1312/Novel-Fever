import React from 'react';
import {ActivityIndicator, Pressable, Text, View} from 'react-native';

function Retry({message, onRetry}: {message: string; onRetry: () => void}) {
  return (
    <View style={{padding: 16, gap: 8}}>
      <Text style={{color: '#64748b'}}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onRetry}>
        <Text style={{color: '#1b6f96'}}>Thử lại</Text>
      </Pressable>
    </View>
  );
}
export function ListRefreshFeedback({
  refreshing,
  error,
  hasBooks,
  onRetry,
}: {
  refreshing: boolean;
  error: string;
  hasBooks: boolean;
  onRetry: () => void;
}) {
  if (!hasBooks) return null;
  if (error) return <Retry message={error} onRetry={onRetry} />;
  return refreshing ? (
    <ActivityIndicator
      accessibilityLabel="Đang cập nhật danh sách"
      style={{marginVertical: 12}}
      color="#1b6f96"
    />
  ) : null;
}
export function ListMoreFeedback({
  loading,
  error,
  onRetry,
}: {
  loading: boolean;
  error: string;
  onRetry: () => void;
}) {
  if (loading)
    return (
      <ActivityIndicator
        accessibilityLabel="Đang tải thêm truyện"
        style={{marginVertical: 16}}
        color="#1b6f96"
      />
    );
  return error ? <Retry message={error} onRetry={onRetry} /> : null;
}
