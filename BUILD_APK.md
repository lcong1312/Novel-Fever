# Build APK cho NovelFeverRN

App này là React Native CLI, không còn dùng Vite/Capacitor.

## Chạy debug và tự cài vào máy qua ADB

Mở terminal tại:

```powershell
cd "C:\Users\Le Cong\Desktop\MTC1\NovelFeverRN"
```

Nếu máy đang dùng JDK khác, set Java 17 trước khi chạy:

```powershell
$env:JAVA_HOME="D:\Vime\Java\jdk-17"
$env:PATH="$env:JAVA_HOME\bin;$env:PATH"
```

Kiểm tra thiết bị Android/emulator:

```powershell
adb devices
```

Chạy Metro ở terminal 1:

```powershell
yarn start
```

Mở terminal 2 và cài bản debug vào thiết bị:

```powershell
yarn android
```

Lệnh trên tương đương:

```powershell
npx react-native run-android
```

Khi sửa code JS/TSX, Metro sẽ tự tải lại bằng Fast Refresh. Nếu màn hình chưa cập nhật, mở Dev Menu trên máy Android bằng `Ctrl + M` hoặc lắc máy, rồi chọn Reload.

## Build file APK debug

```powershell
cd "C:\Users\Le Cong\Desktop\MTC1\NovelFeverRN\android"
.\gradlew.bat assembleDebug
```

File APK sẽ nằm ở:

```text
C:\Users\Le Cong\Desktop\MTC1\NovelFeverRN\android\app\build\outputs\apk\debug\app-debug.apk
```

## Cài APK debug thủ công

```powershell
adb install -r "C:\Users\Le Cong\Desktop\MTC1\NovelFeverRN\android\app\build\outputs\apk\debug\app-debug.apk"
```

## Kiểm tra code

```powershell
yarn tsc --noEmit
yarn lint
```

## Ghi chú API

Các API NovelFever đang nằm trong:

```text
src\services\api.ts
```

Base URL và header app nằm trong:

```text
src\config.ts
```

App đang dùng các endpoint public đã tách từ app gốc: danh sách truyện, tìm kiếm, topbox, ranking, chi tiết truyện, danh sách chương và nội dung chương.
