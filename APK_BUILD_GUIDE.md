# بناء ملف الـ APK لربط التطبيق بـ Arduino Uno و HC-06

تم تجهيز كل ملفات المشروع للتحويل التلقائي إلى **Android APK** عبر **GitHub Actions** مع دعم كامل لبلوتوث **HC-06 (Classic SPP)**:

- `capacitor.config.json` — إعدادات مشروع الأندرويد (`com.apfc.monitor`).
- `android-native/APFCBluetoothPlugin.java` و `android-native/MainActivity.java` — Native Capacitor 7 Java Plugin للاتصال المباشر مع **HC-06 (Classic SPP / RFCOMM)** مع 3 محاولات اتصال تلقائية (Secure / Insecure / Channel 1 Fallback)، دعم صلاحيات Android 12–15، وبحث عن الأجهزة القريبة.
- `.github/workflows/build-apk.yml` — Workflow جاهز ينسخ الـ Native Plugin تلقائياً، يضيف صلاحيات Bluetooth في `AndroidManifest.xml`، ويبني ملف `app-debug.apk`.
- `src/services/classicBluetooth.ts` — واجهة الاتصال المباشر مع `APFCBluetooth` داخل الـ APK.
- `arduino/APFC_HC06_Final.ino` — كود الـ Arduino المعدّل لإرسال القراءات والموجات عبر `SoftwareSerial` مع دعم أمر تشغيل/إيقاف التصحيح (`APFC:1` / `APFC:0`).

## خطوات استخراج الـ APK

1. ارفع المشروع على GitHub (باستخدام زر **GitHub** في الشات).
2. ادخل على تبويب **Actions** في الـ Repo.
3. هتلاقي workflow باسم **Build Android APK (HC-06 APFC Monitor)** شغّال تلقائياً (أو اضغط **Run workflow**).
4. بعد ما يخلص (حوالي 3–5 دقائق)، نزّل ملف **`APFC-Monitor-HC06-APK`** من قسم **Artifacts**.
5. فك الضغط وثبّت ملف `app-debug.apk` على موبايل الأندرويد (يفضّل مسح النسخة القديمة الأول).

## خطوات التوصيل والتشغيل مع HC-06

1. وصّل الـ HC-06 بالـ Arduino Uno:
   - `VCC` → `5V`
   - `GND` → `GND`
   - `TXD` → `D10`
   - `RXD` → `D11` *(يفضّل مقسّم جهد `1kΩ / 2kΩ` لتحويل 5V إلى 3.3V لحماية الموديول)*
2. ارفع ملف `arduino/APFC_HC06_Final.ino` على الـ Arduino Uno.
3. افتح تطبيق **APFC Monitor** (الـ APK الجديد) ووافق على صلاحية **الأجهزة القريبة (Nearby Devices)** والبلوتوث.
4. ادخل على تبويب **الاتصال** — الأجهزة المقترنة هتظهر تلقائياً، أو اضغط **بحث عن أجهزة قريبة** أو **إعدادات البلوتوث** لعمل Pair مع `HC-06` (الرقم السري غالباً `1234` أو `0000`).
5. اضغط **اتصال** بجانب **HC-06** وهيتوقف الـ Simulator وتظهر القيم الحقيقية مباشرة.
