import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The extension is the single source: its folder is copied into the APK at build time (no fork).
val extDir = rootProject.file("../Keepit-OCR")
@Suppress("UNCHECKED_CAST")
val extVersion = ((JsonSlurper().parse(File(extDir, "manifest.json")) as Map<String, Any>)["version"] as String)
val extCode = extVersion.split(".").map { it.toInt() }.let { p -> (p.getOrElse(0) { 0 } * 100_000_000) + (p.getOrElse(1) { 0 } * 1_000_000) + (p.getOrElse(2) { 0 } * 100) + p.getOrElse(3) { 0 } }

val extAssets = layout.buildDirectory.dir("generated/keepitExt")
val copyExtension by tasks.registering(Sync::class) {
    from(extDir) {
        exclude(".git/**", "docs/**", "scripts/**", "tests/**", "**/*.md", "**/.DS_Store")
    }
    into(extAssets.map { it.dir("ext") })
}
val extIcon = layout.buildDirectory.dir("generated/keepitIcon")
val copyIcon by tasks.registering(Copy::class) {
    from(File(extDir, "assets/icons/icon-128.png")) { rename { "ic_launcher.png" } }
    into(extIcon.map { it.dir("mipmap-xhdpi") })
}

android {
    namespace = "com.keepit.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.keepit.app"
        minSdk = 26
        targetSdk = 34
        versionCode = extCode
        versionName = extVersion
    }

    signingConfigs {
        create("release") {
            val store = System.getenv("KEEPIT_KEYSTORE_FILE")
            if (store != null) {
                storeFile = file(store)
                storePassword = System.getenv("KEEPIT_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KEEPIT_KEY_ALIAS")
                keyPassword = System.getenv("KEEPIT_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (System.getenv("KEEPIT_KEYSTORE_FILE") != null) signingConfig = signingConfigs.getByName("release")
        }
    }

    buildFeatures { buildConfig = true }

    sourceSets["main"].assets.srcDir(extAssets)
    sourceSets["main"].res.srcDir(extIcon)

    androidResources {
        noCompress += listOf("traineddata", "wasm", "gz", "onnx")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

tasks.named("preBuild") { dependsOn(copyExtension, copyIcon) }

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
}
