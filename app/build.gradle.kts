import java.util.Base64

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("com.google.gms.google-services")
    id("com.google.firebase.crashlytics")
    id("com.google.dagger.hilt.android")
    id("com.google.devtools.ksp")
}

android {
    // Library licence files that several dependencies ship (keeps the build from failing on duplicates).
    packaging {
        resources {
            excludes += setOf("META-INF/DEPENDENCIES", "META-INF/LICENSE*", "META-INF/NOTICE*", "META-INF/versions/9/OSGI-INF/MANIFEST.MF")
            // Post-quantum tables BouncyCastle ships for algorithms the app never uses (PDF passwords use AES/RC4): ~8 MB.
            excludes += setOf("org/bouncycastle/pqc/crypto/picnic/**", "org/bouncycastle/pqc/crypto/sike/**")
        }
        // 32-bit Intel phones essentially don't exist; the test emulator is 64-bit. Saves ~12 MB of call library.
        jniLibs { excludes += setOf("lib/x86/**") }
    }
    namespace = "com.familyhub.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.familyhub.app"
        minSdk = 26
        targetSdk = 36
        // CI sets the build number, so each release can update the previous one (Android needs a higher number).
        val ciBuild = System.getenv("FH_BUILD_NUMBER")?.toIntOrNull()
        versionCode = ciBuild ?: 1
        versionName = if (ciBuild != null) "2.1.$ciBuild" else "2.0.0"

        val webClientId = project.findProperty("GOOGLE_WEB_CLIENT_ID")?.toString()
            ?: System.getenv("GOOGLE_WEB_CLIENT_ID")
            ?: ""

        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"$webClientId\"")

        // Optional PostHog project token is a public collection identifier, NOT a personal API key.
        // Keep blank to disable all PostHog initialization. No telemetry is sent until opt-in.
        val posthogToken = project.findProperty("POSTHOG_PROJECT_TOKEN")?.toString()
            ?: System.getenv("POSTHOG_PROJECT_TOKEN")
            ?: ""
        val posthogHost = project.findProperty("POSTHOG_HOST")?.toString()
            ?: System.getenv("POSTHOG_HOST")
            ?: ""
        // Same rule as DiagnosticsPolicy.PROJECT_TOKEN.
        require(posthogToken.isBlank() || posthogToken.matches(Regex("phc_[A-Za-z0-9]{20,100}"))) {
            "POSTHOG_PROJECT_TOKEN must be a project token (phc_), never a personal API key"
        }
        require(posthogHost.isBlank() || posthogHost in setOf("https://eu.i.posthog.com", "https://us.i.posthog.com")) {
            "POSTHOG_HOST must be the EU or US PostHog ingestion host"
        }
        buildConfigField("String", "POSTHOG_PROJECT_TOKEN", "\"$posthogToken\"")
        buildConfigField("String", "POSTHOG_HOST", "\"$posthogHost\"")

        // No AI key is built into the app any more: a shared key inside an APK can be extracted by anyone who has it.
        // Each person adds their own Gemini key in AI settings (stored encrypted on their phone; see KeyVault).
    }

    signingConfigs {
        getByName("debug") {
            val ks = System.getenv("DEBUG_KEYSTORE_PATH")
            if (ks != null && File(ks).exists()) {
                storeFile = File(ks)
                storePassword = "android"
                keyAlias = "androiddebugkey"
                keyPassword = "android"
            }
        }
        create("release") {
            val keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (!keystorePath.isNullOrBlank()) {
                storeFile = file(keystorePath)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            buildConfigField("boolean", "SMS_READER", "false")
            // The published APK is this build: shrink unused library code (most of it is unused icons) so the download
            // is a fraction of the size. App classes are all kept (proguard-rules.pro), so nothing of ours is renamed.
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            configure<com.google.firebase.crashlytics.buildtools.gradle.CrashlyticsExtension> { mappingFileUploadEnabled = false }
        }
        // The edition that can read bank SMS (opt-in, like Axio): the same app and signing key, plus READ_SMS in
        // src/smsDebug/AndroidManifest.xml. Published as FamilyHub-2.1.N-sms.apk next to the standard APK.
        create("smsDebug") {
            initWith(getByName("debug"))
            matchingFallbacks += listOf("debug")
            buildConfigField("boolean", "SMS_READER", "true")
        }
        release {
            buildConfigField("boolean", "SMS_READER", "false")
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = false
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.14"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    // Optional anonymous diagnostics (PR #117, ON HOLD). Exact version only: never a dynamic `+` range.
    // 3.38.2 is the newest release built for Kotlin 1.x; 3.39.0 and later (incl. 4.x) pull kotlin-stdlib 2.1
    // and fail to compile while this app uses Kotlin 1.9.24. Move to 4.x only after the app moves to Kotlin 2.
    // The SDK is never set up without a project token at build time AND the signed-in person's opt-in
    // (PosthogTelemetry + DiagnosticsPolicy); no release workflow supplies a token.
    implementation("com.posthog:posthog-android:3.38.2")

    val composeBom = platform("androidx.compose:compose-bom:2024.10.01")
    implementation(composeBom)
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.navigation:navigation-compose:2.8.3")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.6")
    // Completion-aware deletion includes cookies, JavaScript storage and service workers on account changes.
    implementation("androidx.webkit:webkit:1.13.0")

    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")

    val firebaseBom = platform("com.google.firebase:firebase-bom:33.5.1")
    implementation(firebaseBom)
    implementation("com.google.firebase:firebase-auth-ktx")
    implementation("com.google.firebase:firebase-firestore-ktx")
    implementation("com.google.firebase:firebase-messaging-ktx")
    implementation("com.google.firebase:firebase-crashlytics")

    implementation("androidx.room:room-runtime:2.6.1")
    implementation("androidx.room:room-ktx:2.6.1")
    ksp("androidx.room:room-compiler:2.6.1")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    // Reads card and bank statement PDFs (including password-locked ones) on the phone. Apache 2.0, free.
    implementation("com.tom-roush:pdfbox-android:2.0.27.0")
    // Steps from Google Fit, watches and other apps via Health Connect (Google Fit's own APIs are being retired).
    implementation("androidx.health.connect:connect-client:1.1.0-alpha07")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("androidx.fragment:fragment-ktx:1.8.5")
    implementation("com.google.android.gms:play-services-auth:21.2.0")
    // Family invite QR: drawn with ZXing; scanned with Google's code scanner, which needs no camera permission.
    implementation("com.google.zxing:core:3.5.3")
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")
    // Family chat emoji keyboard (AndroidX, Apache 2.0, works offline).
    implementation("androidx.emoji2:emoji2-emojipicker:1.4.0")

    implementation("com.google.dagger:hilt-android:2.52")
    ksp("com.google.dagger:hilt-compiler:2.52")
    implementation("androidx.hilt:hilt-navigation-compose:1.2.0")
    implementation("io.coil-kt:coil-compose:2.7.0")
    // Voice and video calls (Beta): free, BSD-licensed WebRTC build, no account or service needed.
    implementation("io.github.webrtc-sdk:android:137.7151.04")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.8.1")
}
