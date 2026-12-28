This is a new [**React Native**](https://reactnative.dev) project, bootstrapped using [`@react-native-community/cli`](https://github.com/react-native-community/cli).

# Getting Started

## Android trên máy Windows này

Android SDK được cài tại `D:\Android\Sdk`. Biến `ANDROID_HOME`,
`ANDROID_SDK_ROOT` và PATH người dùng đã được cấu hình. Mở terminal mới để nhận
các biến môi trường này. Dự án dùng JDK 17, Android SDK 34, Build Tools 34.0.0
và NDK 26.1.10909125.

Build APK độc lập có sẵn JavaScript và cài vào máy ảo MuMu đang chạy:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Install
```

Chỉ build: bỏ `-Install`. Nếu cổng máy ảo thay đổi, truyền
`-Device '127.0.0.1:CONG_ADB'`.

Phát triển với Fast Refresh (sửa JS/TS rồi lưu để app tự cập nhật):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/dev-android.ps1 -Build
```

Lần sau chỉ cần chạy lại lệnh trên và bỏ `-Build` để bật Metro, nối ADB và mở app.
Chỉ thêm `-Build` khi cần cài lại bản debug hoặc thay đổi mã native/thư viện native.
Metro chạy nền, log tại `android/build/metro.out.log` và `metro.err.log`.

APK: `android/app/build/outputs/apk/standalone/app-standalone.apk`.
Biến thể `standalone` dùng khóa debug để chạy thử local và không cần Metro.
API của app là `https://novel.nexflow.click/api`.

Từ bản 0.0.9, sau khi đăng nhập bạn có thể chọn **Tài khoản → Import EPUB**.
Xem [quy tắc nhập truyện và phân quyền](docs/import-epub.md) để biết khi nào
ứng dụng giữ nguyên, nối thêm hoặc thay toàn bộ chương.

Từ bản 0.0.12, tài khoản có `role = 1` có thể mở **Tài khoản → Danh sách EPUB**
để tìm truyện và xóa truyện tạo mới từ EPUB. Truyện có sẵn từng được cập nhật
bằng EPUB có nhãn **Được bảo vệ**.

>**Note**: Make sure you have completed the [React Native - Environment Setup](https://reactnative.dev/docs/environment-setup) instructions till "Creating a new application" step, before proceeding.

## Step 1: Start the Metro Server
node 18 | java 17
First, you will need to start **Metro**, the JavaScript _bundler_ that ships _with_ React Native.

To start Metro, run the following command from the _root_ of your React Native project:

```bash
# using npm
npm start

# OR using Yarn
yarn start
```

## Step 2: Start your Application

Let Metro Bundler run in its _own_ terminal. Open a _new_ terminal from the _root_ of your React Native project. Run the following command to start your _Android_ or _iOS_ app:

### For Android

```bash
# using npm
npm run android

# OR using Yarn
yarn android
```

### For iOS

```bash
# using npm
npm run ios

# OR using Yarn
yarn ios
```

If everything is set up _correctly_, you should see your new app running in your _Android Emulator_ or _iOS Simulator_ shortly provided you have set up your emulator/simulator correctly.

This is one way to run your app — you can also run it directly from within Android Studio and Xcode respectively.

## Step 3: Modifying your App

Now that you have successfully run the app, let's modify it.

1. Open `App.tsx` in your text editor of choice and edit some lines.
2. For **Android**: Press the <kbd>R</kbd> key twice or select **"Reload"** from the **Developer Menu** (<kbd>Ctrl</kbd> + <kbd>M</kbd> (on Window and Linux) or <kbd>Cmd ⌘</kbd> + <kbd>M</kbd> (on macOS)) to see your changes!

   For **iOS**: Hit <kbd>Cmd ⌘</kbd> + <kbd>R</kbd> in your iOS Simulator to reload the app and see your changes!

## Congratulations! :tada:

You've successfully run and modified your React Native App. :partying_face:

### Now what?

- If you want to add this new React Native code to an existing application, check out the [Integration guide](https://reactnative.dev/docs/integration-with-existing-apps).
- If you're curious to learn more about React Native, check out the [Introduction to React Native](https://reactnative.dev/docs/getting-started).

# Troubleshooting

If you can't get this to work, see the [Troubleshooting](https://reactnative.dev/docs/troubleshooting) page.

# Learn More

To learn more about React Native, take a look at the following resources:

- [React Native Website](https://reactnative.dev) - learn more about React Native.
- [Getting Started](https://reactnative.dev/docs/environment-setup) - an **overview** of React Native and how setup your environment.
- [Learn the Basics](https://reactnative.dev/docs/getting-started) - a **guided tour** of the React Native **basics**.
- [Blog](https://reactnative.dev/blog) - read the latest official React Native **Blog** posts.
- [`@facebook/react-native`](https://github.com/facebook/react-native) - the Open Source; GitHub **repository** for React Native.
