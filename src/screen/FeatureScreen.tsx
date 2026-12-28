import React, {useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  changeEmail,
  changePassword,
  claimTask,
  createTicket,
  destroyAccount,
  donateGift,
  exchangeBalance,
  forgotPassword,
  getAppConfig,
  getBalance,
  getBallot,
  getBookFans,
  getChatRooms,
  getChapters,
  getComments,
  getFaqs,
  getLoginSessions,
  getMissions,
  getNotifications,
  getSuggestedBooks,
  getTickets,
  getTransactions,
  upgradeAccount,
  postComment,
  postReview,
  redeemReward,
  register,
  reportContent,
  resendVerify,
  submitRating,
  updateUserSettings,
} from '../services/api';
import {
  clearSession,
  getAuthToken,
  getLibrarySettings,
  saveLibrarySettings,
} from '../services/storage';
import type {Screen} from '../types';
import {TopAction} from './common';
import {styles} from './styles';
import {useNavigation} from '../services/NavigationContext';
import {LoadingState} from './LoadingState';

type Props = {
  screen: Exclude<
    Screen,
    | {name: 'explore'}
    | {name: 'detail'; bookId: string}
    | {name: 'reader'; bookId: string; chapterId: string}
    | {name: 'library'}
    | {name: 'ranking'}
    | {name: 'profile'}
    | {name: 'login'}
    | {name: 'settings'}
  >;
  setScreen: (screen: Screen) => void;
};

const featureTitles: Record<string, string> = {
  comments: 'Bình luận',
  addReview: 'Viết đánh giá',
  gifts: 'Tặng quà',
  rating: 'Đánh giá chương',
  report: 'Báo lỗi',
  register: 'Đăng ký',
  forgot: 'Quên mật khẩu',
  resendVerify: 'Xác thực email',
  passwordSettings: 'Đổi mật khẩu',
  emailSettings: 'Cài đặt email',
  config: 'Cấu hình ứng dụng',
  userSettings: 'Cài đặt người dùng',
  themeConfig: 'Cấu hình giao diện',
  notificationConfig: 'Cài đặt thông báo',
  libSettings: 'Cài đặt tủ truyện',
  vipSettings: 'Premium',
  profileSettings: 'Cài đặt hồ sơ',
  setup: 'Thiết lập ban đầu',
  missions: 'Nhiệm vụ',
  balance: 'Số dư ví',
  ballot: 'Bình chọn',
  notifications: 'Thông báo',
  messages: 'Tin nhắn',
  chat: 'Chat',
  tickets: 'Hỗ trợ',
  ticket: 'Chi tiết ticket',
  transactions: 'Lịch sử giao dịch',
  loginSessions: 'Phiên đăng nhập',
  publicProfile: 'Hồ sơ công khai',
  fans: 'Người hâm mộ',
  redeem: 'Đổi thưởng',
  faqs: 'Câu hỏi thường gặp',
  suggest: 'Gợi ý truyện',
  contents: 'Danh sách chương',
};

export function FeatureScreen({screen}: Props) {
  const {goBack, replace} = useNavigation();
  const [items, setItems] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const [extra, setExtra] = useState('');
  const [score, setScore] = useState('5');
  const [characterScore, setCharacterScore] = useState('5');
  const [worldScore, setWorldScore] = useState('5');
  const [storyScore, setStoryScore] = useState('5');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [reload, setReload] = useState(0);
  const title = featureTitles[screen.name] || 'Chức năng';

  const needsForm = useMemo(
    () =>
      [
        'comments',
        'addReview',
        'rating',
        'report',
        'tickets',
        'ticket',
        'redeem',
      ].includes(screen.name) ||
      [
        'register',
        'forgot',
        'resendVerify',
        'passwordSettings',
        'emailSettings',
        'balance',
        'vipSettings',
        'missions',
      ].includes(screen.name),
    [screen.name],
  );

  useEffect(() => {
    let alive = true;
    setLoading(true);
    getAuthToken().then(async token => {
      try {
        const loaded = await loadFeature(screen, token || undefined);
        if (alive) {
          setItems(loaded);
        }
      } catch (err) {
        if (alive) {
          if (screen.name === 'comments') {
            console.error('Error loading comments:', err);
          } else if (screen.name === 'missions') {
            console.error('Error loading tasks:', err);
          } else if (screen.name === 'balance') {
            console.error('Error loading balance:', err);
          } else if (screen.name === 'transactions') {
            console.error('Error loading transactions:', err);
          } else if (screen.name === 'tickets') {
            console.error('Error loading tickets:', err);
          } else if (screen.name === 'messages') {
            console.error('Error loading chat rooms:', err);
          } else if (screen.name === 'ticket') {
            console.error('Error loading ticket detail:', err);
          } else {
            console.error(`Error loading feature ${screen.name}:`, err);
          }
          setItems([
            err instanceof Error ? err.message : 'Không tải được dữ liệu.',
          ]);
        }
      } finally {
        if (alive) {
          setLoading(false);
        }
      }
    });
    return () => {
      alive = false;
    };
  }, [screen, reload]);

  async function submit() {
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setStatus('');
    try {
      const token = (await getAuthToken()) || undefined;
      if (screen.name === 'comments') {
        await postComment({
          bookId: screen.bookId,
          chapterId: screen.chapterId,
          body,
          token,
        });
      } else if (screen.name === 'addReview') {
        await postReview({
          bookId: screen.bookId,
          body,
          score: Number(score) || 5,
          characterScore: Number(characterScore) || 5,
          worldScore: Number(worldScore) || 5,
          storyScore: Number(storyScore) || 5,
          token,
        });
      } else if (screen.name === 'rating') {
        await submitRating({
          bookId: screen.bookId,
          chapterId: screen.chapterId,
          score: Number(score) || 5,
          token,
        });
      } else if (screen.name === 'report') {
        await reportContent({
          bookId: screen.bookId,
          chapterId: screen.chapterId,
          reason: body,
          token,
        });
      } else if (screen.name === 'tickets' || screen.name === 'ticket') {
        await createTicket({title: 'Support ticket', body, token});
      } else if (screen.name === 'redeem') {
        await redeemReward(body, token);
      } else if (screen.name === 'register') {
        await register(body, extra);
      } else if (screen.name === 'forgot') {
        await forgotPassword(body);
      } else if (screen.name === 'resendVerify') {
        await resendVerify(body, token);
      } else if (screen.name === 'passwordSettings') {
        await changePassword({currentPassword: extra, password: body, token});
      } else if (screen.name === 'emailSettings') {
        await changeEmail(body, extra, token);
      } else if (screen.name === 'balance') {
        await exchangeBalance(Number(body) || 0, token);
      } else if (screen.name === 'vipSettings') {
        await upgradeAccount(body || 'monthly', token);
      } else if (screen.name === 'missions') {
        await claimTask(body, token);
      } else if (
        screen.name === 'profileSettings' ||
        screen.name === 'userSettings'
      ) {
        await updateUserSettings({name: body, bio: extra}, token);
      }
      setBody('');
      setExtra('');
      setStatus('Đã gửi thành công.');
      setReload(value => value + 1);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Gửi thất bại.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.app}>
      <ScrollView
        contentContainerStyle={styles.featureScreen}
        showsVerticalScrollIndicator={false}>
        <View style={styles.featureTop}>
          <TopAction icon="close" onPress={() => goBack({name: 'profile'})} />
          <Text style={styles.featureTitle}>{title}</Text>
          <View style={styles.topAction} />
        </View>

        {screen.name === 'gifts' ? (
          <GiftPanel
            onGift={async (gift, quantity) => {
              const token = (await getAuthToken()) || undefined;
              await donateGift({bookId: screen.bookId, gift, quantity, token});
              setStatus(`Đã gửi ${gift}.`);
            }}
          />
        ) : null}

        {screen.name === 'libSettings' ? <LibrarySettingsPanel /> : null}
        {screen.name === 'notificationConfig' ? (
          <TogglePanel
            labels={['Chương mới', 'Tương tác', 'Tin nhắn', 'Khuyến mãi']}
          />
        ) : null}
        {screen.name === 'config' ? (
          <TogglePanel labels={['Tiếng Việt', 'English', 'Theo hệ thống']} />
        ) : null}
        {screen.name === 'themeConfig' ? (
          <TogglePanel labels={['Sáng', 'Tối', 'Theo hệ thống']} />
        ) : null}
        {screen.name === 'vipSettings' ? <PremiumPanel /> : null}
        {screen.name === 'profileSettings' || screen.name === 'userSettings' ? (
          <ProfileSettingsPanel
            showDestroy={screen.name === 'userSettings'}
            onSave={async data => {
              const token = (await getAuthToken()) || undefined;
              await updateUserSettings(data, token);
              setStatus('Đã lưu hồ sơ.');
            }}
            onDestroy={async password => {
              try {
                const token = (await getAuthToken()) || undefined;
                await destroyAccount(password, token);
                await clearSession();
                replace({name: 'profile'});
              } catch (error) {
                setStatus(error instanceof Error ? error.message : 'Không thể xóa tài khoản.');
              }
            }}
          />
        ) : null}

        {loading ? <LoadingState label="Đang tải dữ liệu..." /> : null}
        {!loading &&
          items.map((item, index) => (
            <View key={`${index}-${item}`} style={styles.featureItem}>
              <Text style={styles.featureItemText}>{item}</Text>
            </View>
          ))}

        {needsForm ? (
          <View style={styles.featureForm}>
            {['addReview', 'rating'].includes(screen.name) ? (
              <TextInput
                value={score}
                onChangeText={setScore}
                keyboardType="numeric"
                placeholder={
                  screen.name === 'addReview' ? 'Điểm tổng quát' : 'Điểm'
                }
                style={styles.featureInput}
              />
            ) : null}
            {screen.name === 'addReview' ? (
              <>
                <TextInput
                  value={characterScore}
                  onChangeText={setCharacterScore}
                  keyboardType="numeric"
                  placeholder="Điểm nhân vật"
                  style={styles.featureInput}
                />
                <TextInput
                  value={worldScore}
                  onChangeText={setWorldScore}
                  keyboardType="numeric"
                  placeholder="Điểm thế giới"
                  style={styles.featureInput}
                />
                <TextInput
                  value={storyScore}
                  onChangeText={setStoryScore}
                  keyboardType="numeric"
                  placeholder="Điểm cốt truyện"
                  style={styles.featureInput}
                />
              </>
            ) : null}
            {[
              'register',
              'passwordSettings',
              'emailSettings',
              'profileSettings',
              'userSettings',
            ].includes(screen.name) ? (
              <TextInput
                value={extra}
                onChangeText={setExtra}
                placeholder={
                  screen.name === 'passwordSettings' || screen.name === 'emailSettings'
                    ? 'Mật khẩu hiện tại'
                    : screen.name === 'register'
                    ? 'Mật khẩu'
                    : 'Mô tả / thông tin thêm'
                }
                secureTextEntry={
                  screen.name === 'passwordSettings' ||
                  screen.name === 'emailSettings' ||
                  screen.name === 'register'
                }
                style={styles.featureInput}
              />
            ) : null}
            <TextInput
              value={body}
              onChangeText={setBody}
              placeholder={
                screen.name === 'redeem'
                  ? 'Mã đổi thưởng'
                  : [
                      'register',
                      'forgot',
                      'resendVerify',
                      'emailSettings',
                    ].includes(screen.name)
                  ? 'Email'
                  : screen.name === 'passwordSettings'
                  ? 'Mật khẩu mới'
                  : screen.name === 'balance'
                  ? 'Số token muốn đổi'
                  : screen.name === 'vipSettings'
                  ? 'Gói VIP, ví dụ monthly'
                  : screen.name === 'missions'
                  ? 'Task ID cần nhận thưởng'
                  : ['profileSettings', 'userSettings'].includes(screen.name)
                  ? 'Tên hiển thị'
                  : screen.name === 'rating'
                  ? 'Ghi chú'
                  : 'Nội dung'
              }
              multiline={
                ![
                  'register',
                  'forgot',
                  'resendVerify',
                  'passwordSettings',
                  'emailSettings',
                ].includes(screen.name)
              }
              secureTextEntry={screen.name === 'passwordSettings'}
              style={[
                styles.featureInput,
                ![
                  'register',
                  'forgot',
                  'resendVerify',
                  'passwordSettings',
                  'emailSettings',
                  'balance',
                  'vipSettings',
                  'missions',
                ].includes(screen.name) && styles.featureTextarea,
              ]}
            />
            <Pressable
              style={styles.featureButton}
              onPress={submit}
              disabled={submitting}>
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.featureButtonText}>Gửi</Text>
              )}
            </Pressable>
            {status ? <Text style={styles.featureStatus}>{status}</Text> : null}
          </View>
        ) : status ? (
          <Text style={styles.featureStatus}>{status}</Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

async function loadFeature(screen: Screen, token?: string) {
  if (screen.name === 'comments') {
    return (await getComments(screen.bookId, 20, screen.chapterId)).map(
      item => `${item.userName || 'Reader'}: ${item.body}`,
    );
  }
  if (screen.name === 'missions') {
    return (await getMissions(token)).map(
      item =>
        `${item.completed ? '✓' : '○'} ${item.title}${
          item.reward ? ` · +${item.reward}` : ''
        }`,
    );
  }
  if (screen.name === 'notifications') {
    return (await getNotifications(token)).map(
      item => `${item.title}${item.body ? `\n${item.body}` : ''}`,
    );
  }
  if (screen.name === 'messages') {
    return (await getChatRooms(token)).map(
      item => `${item.title}${item.lastMessage ? `\n${item.lastMessage}` : ''}`,
    );
  }
  if (screen.name === 'tickets') {
    return (await getTickets(token)).map(
      item => `${item.title} · ${item.status || 'open'}`,
    );
  }
  if (screen.name === 'transactions') {
    return (await getTransactions(token)).map(
      item => `${item.title}${item.amount ? ` · ${item.amount}` : ''}`,
    );
  }
  if (screen.name === 'loginSessions') {
    return (await getLoginSessions(token)).map(
      item =>
        `${item.current ? '✓ ' : ''}${item.title}${
          item.ip ? ` · ${item.ip}` : ''
        }${item.updatedAt ? `\n${item.updatedAt}` : ''}`,
    );
  }
  if (screen.name === 'faqs') {
    return (await getFaqs()).map(
      item => `${item.question}${item.answer ? `\n${item.answer}` : ''}`,
    );
  }
  if (screen.name === 'suggest') {
    return (await getSuggestedBooks(screen.bookId || '', 20)).map(
      item => `${item.title}${item.author ? `\n${item.author}` : ''}`,
    );
  }
  if (screen.name === 'contents') {
    return (await getChapters(screen.bookId)).map(
      item =>
        `${item.index}. ${item.title}${
          item.price ? ` · ${item.price} xu` : ''
        }`,
    );
  }
  if (screen.name === 'fans') {
    const payload = await getBookFans(screen.bookId || '');
    const list = Array.isArray(payload.data) ? payload.data : [];
    return list.map(item => JSON.stringify(item));
  }
  if (screen.name === 'balance') {
    const payload = await getBalance(token);
    return Object.entries(payload.data || payload).map(
      ([key, value]) => `${key}: ${String(value)}`,
    );
  }
  if (screen.name === 'ballot') {
    const payload = await getBallot(token);
    return Object.entries(payload.data || payload).map(
      ([key, value]) => `${key}: ${String(value)}`,
    );
  }
  if (screen.name === 'vipSettings') {
    return [
      'Tải chương offline',
      'Không quảng cáo',
      'Dùng thử 1 tháng miễn phí',
      'Nhập gói VIP để đăng ký qua server.',
    ];
  }
  if (screen.name === 'register') {
    return ['Nhập email, mật khẩu và tên hiển thị để tạo tài khoản mới.'];
  }
  if (screen.name === 'forgot') {
    return ['Khôi phục mật khẩu qua email.'];
  }
  if (screen.name === 'resendVerify') {
    return ['Gửi lại email xác minh tài khoản.'];
  }
  if (screen.name === 'passwordSettings') {
    return ['Đổi mật khẩu tài khoản hiện tại.'];
  }
  if (screen.name === 'emailSettings') {
    return ['Thay đổi email tài khoản.'];
  }
  if (screen.name === 'config') {
    const payload = await getAppConfig().catch(() => undefined);
    return payload
      ? Object.entries(payload.data || payload).map(
          ([key, value]) => `${key}: ${String(value)}`,
        )
      : [];
  }
  if (screen.name === 'setup') {
    return [
      'Chọn ngôn ngữ',
      'Chọn chế độ đọc',
      'Đăng nhập để đồng bộ thư viện',
    ];
  }
  if (screen.name === 'publicProfile') {
    return [`Người dùng: ${screen.userId}`];
  }
  if (screen.name === 'chat') {
    return [`Phòng chat: ${screen.roomId || 'mới'}`];
  }
  return [];
}

function GiftPanel({
  onGift,
}: {
  onGift: (gift: string, quantity: number) => Promise<void>;
}) {
  const gifts = [
    {type: 'candy', name: 'Kẹo ngọt', price: 5},
    {type: 'flower', name: 'Bó hoa', price: 10},
    {type: 'potato', name: 'Khoai tây', price: 20},
    {type: 'ticket', name: 'Vé tháng', price: 50},
    {type: 'scroll', name: 'Cuộn giấy', price: 100},
    {type: 'gold-key', name: 'Chìa khóa vàng', price: 500},
  ];
  const [selected, setSelected] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const gift = gifts[selected];
  return (
    <View>
      <Text style={styles.featureItemText}>
        Chọn quà tặng để cổ vũ dịch giả và tác giả:
      </Text>
      <View style={styles.giftGrid}>
        {gifts.map((item, index) => (
          <Pressable
            key={item.type}
            style={[
              styles.giftItem,
              selected === index && styles.giftItemActive,
            ]}
            onPress={() => setSelected(index)}>
            <Text style={styles.giftIcon}>◆</Text>
            <Text style={styles.giftText}>{item.name}</Text>
            <Text style={styles.giftPrice}>{item.price} xu</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.giftQuantity}>
        <Text style={styles.contentCount}>Số lượng:</Text>
        <View style={styles.stepRow}>
          <Pressable
            style={styles.stepButton}
            onPress={() => setQuantity(value => Math.max(1, value - 1))}>
            <Text style={styles.stepText}>-</Text>
          </Pressable>
          <Text style={styles.contentCount}>{quantity}</Text>
          <Pressable
            style={styles.stepButton}
            onPress={() => setQuantity(value => value + 1)}>
            <Text style={styles.stepText}>+</Text>
          </Pressable>
        </View>
      </View>
      <Pressable
        style={styles.featureButton}
        onPress={() => onGift(gift.type, quantity)}>
        <Text style={styles.featureButtonText}>
          Tặng Quà ({gift.price * quantity} Xu)
        </Text>
      </Pressable>
    </View>
  );
}

function TogglePanel({labels}: {labels: string[]}) {
  const [active, setActive] = useState(labels[0]);
  return (
    <View style={styles.optionWrap}>
      {labels.map(label => (
        <Pressable
          key={label}
          style={[styles.optionPill, active === label && styles.optionActive]}
          onPress={() => setActive(label)}>
          <Text style={styles.optionText}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function PremiumPanel() {
  return (
    <View style={styles.premiumPanel}>
      <Text style={styles.premiumTitle}>Membership Premium</Text>
      <Text style={styles.featureItemText}>- Tải chương về đọc offline</Text>
      <Text style={styles.featureItemText}>- Không quảng cáo</Text>
      <Text style={styles.featureItemText}>- Dùng thử 1 tháng miễn phí</Text>
    </View>
  );
}

function LibrarySettingsPanel() {
  const [sort, setSort] = useState('recent');

  useEffect(() => {
    getLibrarySettings().then(value => setSort(value.sort));
  }, []);

  return (
    <View style={styles.optionWrap}>
      {[
        ['latest', 'Mới nhất'],
        ['recent', 'Vừa đọc'],
        ['alphabet', 'A-Z'],
        ['added', 'Vừa thêm'],
      ].map(([value, label]) => (
        <Pressable
          key={value}
          style={[styles.optionPill, sort === value && styles.optionActive]}
          onPress={() => {
            setSort(value);
            saveLibrarySettings({sort: value as never, showPreviews: true});
          }}>
          <Text style={styles.optionText}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function ProfileSettingsPanel({
  onSave,
  onDestroy,
  showDestroy = false,
}: {
  onSave: (data: Record<string, unknown>) => Promise<void>;
  onDestroy?: (password: string) => Promise<void>;
  showDestroy?: boolean;
}) {
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [password, setPassword] = useState('');

  return (
    <View style={styles.featureForm}>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Tên hiển thị"
        style={styles.featureInput}
      />
      <TextInput
        value={bio}
        onChangeText={setBio}
        placeholder="Mô tả"
        multiline
        style={[styles.featureInput, styles.featureTextarea]}
      />
      <Pressable
        style={styles.featureButton}
        onPress={() => onSave({name, bio})}>
        <Text style={styles.featureButtonText}>Lưu</Text>
      </Pressable>
      {showDestroy && onDestroy ? (
        <>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Mật khẩu hiện tại để xóa tài khoản"
            secureTextEntry
            style={styles.featureInput}
          />
          <Pressable
            disabled={!password}
            style={styles.dangerButton}
            onPress={() => Alert.alert(
              'Xóa tài khoản?',
              'Tài khoản và tủ truyện trên máy chủ sẽ bị xóa vĩnh viễn.',
              [
                {text: 'Hủy', style: 'cancel'},
                {text: 'Xóa tài khoản', style: 'destructive', onPress: () => {
                  setPassword('');
                  void onDestroy(password);
                }},
              ],
            )}>
            <Text style={styles.featureButtonText}>Xóa tài khoản</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}
