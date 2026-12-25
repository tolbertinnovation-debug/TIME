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
        versionCode = 6
        versionName = "1.1.0"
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
            // No code shrinking, so the release runs exactly the code the tests run.
            isMinifyEnabled = false
            val upload = signingConfigs.getByName("upload")
            if (upload.storeFile != null) signingConfig = upload
        }
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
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
    // Window insets on every Android version.
    implementation("androidx.core:core:1.17.0")

    // Lets only the platform's own pages talk to the app.
    implementation("androidx.webkit:webkit:1.14.0")
    // Calls that ring with the app closed.
    implementation("com.google.firebase:firebase-messaging:25.0.1")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
}
