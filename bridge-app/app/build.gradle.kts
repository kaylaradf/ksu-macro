plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.ksumacro.bridge"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.ksumacro.bridge"
        minSdk = 26
        targetSdk = 35
        versionCode = 100
        versionName = "1.0.0"
    }

    signingConfigs {
        create("release") {
            val ksFile = file("${rootProject.projectDir}/ksu-macro-release.jks")
            if (ksFile.exists()) {
                storeFile = ksFile
                storePassword = System.getenv("KSU_MACRO_KS_PASS") ?: "ksumacro123"
                keyAlias = "ksumacro"
                keyPassword = System.getenv("KSU_MACRO_KS_PASS") ?: "ksumacro123"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            val relCfg = signingConfigs.findByName("release")
            if (relCfg?.storeFile?.exists() == true) {
                signingConfig = relCfg
            }
        }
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
    // Zero heavy UI dependencies — pure Android SDK 26+ framework APIs for ultra-small APK
}
