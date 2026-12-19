# بناء ملف الـ APK لربط التطبيق بـ Arduino Uno و HC-06

تم تجهيز كل ملفات المشروع للتحويل التلقائي إلى **Android APK** عبر **GitHub Actions** مع دعم كامل لبلوتوث **HC-06 (Classic SPP)**:

- `capacitor.config.json` — إعدادات مشروع الأندرويد (`com.apfc.monitor`).
- `.github/workflows/build-apk.yml` — Workflow جاهز يبني ملف `app-debug.apk` تلقائياً ويضيف صلاحيات Bluetooth للأندرويد القديم والحديث (Android 12/13/14/15).
- `src/services/classicBluetooth.ts` — كود الاتصال المباشر مع `HC-06` داخل الـ APK باستخدام `cordova-plugin-bluetooth-serial`.
- `arduino/APFC_HC06_Final.ino` — كود الـ Arduino المعدّل لإرسال القراءات والموجات عبر `SoftwareSerial` (بدون أي تعديل على الـ logic الأساسي).

## خطوات استخراج الـ APK

1. ارفع المشروع على GitHub (باستخدام زر **GitHub** في الشات).
2. ادخل على تبويب **Actions** في الـ Repo.
3. هتلاقي workflow باسم **Build Android APK (HC-06 APFC Monitor)** شغّال تلقائياً (أو اضغط **Run workflow**).
4. بعد ما يخلص (حوالي 3–5 دقائق)، نزّل ملف **`APFC-Monitor-HC06-APK`** من قسم **Artifacts**.
5. فك الضغط وثبّت ملف `app-debug.apk` على موبايل الأندرويد.

## خطوات التوصيل والتشغيل مع HC-06

1. وصّل الـ HC-06 بالـ Arduino Uno:
   - `VCC` → `5V`
   - `GND` → `GND`
   - `TXD` → `D10`
   - `RXD` → `D11` *(يفضّل مقسّم جهد `1kΩ / 2kΩ` لتحويل 5V إلى 3.3V لحماية الموديول)*
2. ارفع ملف `arduino/APFC_HC06_Final.ino` على الـ Arduino Uno.
3. اعمل **Pair** مع `HC-06` من إعدادات بلوتوث الموبايل (الرقم السري غالباً `1234` أو `0000`).
4. افتح تطبيق **APFC Monitor** → ادخل على تبويب **الاتصال** → اضغط **عرض الأجهزة المقترنة** → اختار **HC-06**.
