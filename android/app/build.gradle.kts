import java.util.Properties

plugins {
    id("com.android.application")
}

// The upload key is kept outside the repository. Its location and passwords come from
// keystore.properties (next to this project's settings.gradle.kts) or from environment variables.
val keystoreProps = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}
fun signingValue(key: String, env: String): String? = keystoreProps.getProperty(key) ?: System.getenv(env)

android {
    namespace = "org.timeliberia.learn"
    compileSdk = 36

    defaultConfig {
        applicationId = "org.timeliberia.learn"
        minSdk = 24
        targetSdk = 36
        // Raise versionCode by one for every upload to Google Play.
        versionCode = 3
        versionName = "1.0.2"
    }

    signingConfigs {
        create("upload") {
            val store = signingValue("storeFile", "TIME_UPLOAD_KEYSTORE")
            if (store != null) {
                storeFile = rootProject.file(store)
                storePassword = signingValue("storePassword", "TIME_UPLOAD_STORE_PASSWORD")
                keyAlias = signingValue("keyAlias", "TIME_UPLOAD_KEY_ALIAS") ?: "upload"
                keyPassword = signingValue("keyPassword", "TIME_UPLOAD_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            // No code shrinking, so the release runs the same code as the launch tests. Version 1.0.0
            // was shrunk and crashed on a phone; the app is small enough without it.
            isMinifyEnabled = false
            val upload = signingConfigs.getByName("upload")
            if (upload.storeFile != null) signingConfig = upload
        }
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
        // The browser helper keeps state in static fields, so each launch test gets a fresh process.
        unitTests.all { it.forkEvery = 1 }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
}
