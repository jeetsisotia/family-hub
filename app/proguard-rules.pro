# Shrinking keeps the published APK small. Only library code nobody calls is removed.

# All of the app's own code stays as it is (Firestore maps, Room, Hilt, Compose screens, reflection in tests).
-keep class com.familyhub.app.** { *; }
-keepattributes Signature,InnerClasses,EnclosingMethod,*Annotation*,SourceFile,LineNumberTable

# Calls (WebRTC): native code looks these classes up by name.
-keep class org.webrtc.** { *; }
-dontwarn org.webrtc.**

# Statement PDFs: pdfbox and the BouncyCastle crypto it loads by name for locked PDFs.
-keep class com.tom_roush.** { *; }
-dontwarn com.tom_roush.**
-keep class org.bouncycastle.** { *; }
-dontwarn org.bouncycastle.**

# ZXing (invite QR) and the emoji picker.
-keep class com.google.zxing.** { *; }
-dontwarn javax.annotation.**
-dontwarn org.slf4j.**
-dontwarn org.conscrypt.**
-dontwarn org.openjsse.**
