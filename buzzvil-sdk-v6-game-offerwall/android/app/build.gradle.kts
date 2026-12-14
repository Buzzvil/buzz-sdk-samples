import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// 앱 id와 서버 주소는 코드에 적지 않고 -P 옵션이나 local.properties(git에 올리지 않음)로 받는다.
// 예: local.properties에 buzzvilAppId=..., rewardServerUrl=https://... 를 적는다.
val localProperties = Properties().apply {
    rootProject.file("local.properties").takeIf { it.isFile }?.inputStream()?.use { load(it) }
}

fun setting(name: String, default: String): String =
    (project.findProperty(name) as String?) ?: localProperties.getProperty(name) ?: default

android {
    namespace = "com.buzzvil.sample.gameofferwall"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.buzzvil.sample.gameofferwall"
        minSdk = 21
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"

        buildConfigField("String", "BUZZVIL_APP_ID", "\"${setting("buzzvilAppId", "YOUR_APP_ID")}\"")
        buildConfigField("String", "REWARD_SERVER_URL", "\"${setting("rewardServerUrl", "http://10.0.2.2:8080")}\"")
    }

    buildFeatures {
        buildConfig = true
        viewBinding = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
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
    api(platform("com.buzzvil:buzzvil-bom:6.10.2"))
    implementation("com.buzzvil:buzzvil-sdk")

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")

    testImplementation("junit:junit:4.13.2")
}
