// SPDX-License-Identifier: GPL-3.0-or-later
import java.io.StringReader
import java.util.Properties

plugins {
    id("com.android.application")
}

// The release signing key lives outside the repository, with its passwords:
// %LOCALAPPDATA%\notesbook-os\keys\release.properties (storeFile, storePassword, keyAlias, keyPassword).
// See docs/phone-app.md, "The signing key". Every APK for a phone is a release build signed with it.
val signingFile = File(System.getenv("LOCALAPPDATA") ?: "", "notesbook-os/keys/release.properties")
// Read as UTF-8 (passwords may have accents), ignoring the byte-order mark some editors add.
val signing = Properties().apply {
    if (signingFile.isFile) load(StringReader(signingFile.readText(Charsets.UTF_8).removePrefix("\uFEFF")))
}

android {
    namespace = "os.notesbook.health"
    compileSdk = 36

    defaultConfig {
        applicationId = "os.notesbook.health"
        minSdk = 29
        targetSdk = 35
        versionCode = 85
        versionName = "1.2.1"
    }

    signingConfigs {
        if (signingFile.isFile) {
            create("release") {
                storeFile = File(signing.getProperty("storeFile") ?: error("$signingFile has no storeFile (is it saved? see docs/phone-app.md)"))
                storePassword = signing.getProperty("storePassword") ?: error("$signingFile has no storePassword")
                keyAlias = signing.getProperty("keyAlias") ?: error("$signingFile has no keyAlias")
                keyPassword = signing.getProperty("keyPassword") ?: error("$signingFile has no keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
        }
    }

    // Kotlin compiles for the same JVM target (17).
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

// No unsigned or debug-signed release: without the key, the release build stops and says where it should be.
val hasSigningKey = signingFile.isFile
val signingPath = signingFile.path
tasks.matching { it.name == "packageRelease" }.configureEach {
    doFirst {
        if (!hasSigningKey) throw GradleException("No release signing key: $signingPath is missing. See docs/phone-app.md, \"The signing key\".")
    }
}

// The app's help is the guide in docs/, carried inside it: help/en.md and help/pt.md.
abstract class HelpText : DefaultTask() {
    @get:InputFile @get:PathSensitive(PathSensitivity.NONE) abstract val en: RegularFileProperty
    @get:InputFile @get:PathSensitive(PathSensitivity.NONE) abstract val pt: RegularFileProperty
    @get:OutputDirectory abstract val out: DirectoryProperty

    @TaskAction fun copy() {
        val to = out.get().dir("help").asFile.apply { mkdirs() }
        en.get().asFile.copyTo(File(to, "en.md"), overwrite = true)
        pt.get().asFile.copyTo(File(to, "pt.md"), overwrite = true)
    }
}
val helpText = tasks.register<HelpText>("helpText") {
    en = rootProject.file("../docs/using-the-phone.md")
    pt = rootProject.file("../docs/pt/using-the-phone.md")
}
androidComponents { onVariants { it.sources.assets?.addGeneratedSourceDirectory(helpText, HelpText::out) } }

dependencies {
    implementation("androidx.health.connect:connect-client:1.1.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.documentfile:documentfile:1.0.1")

    testImplementation("junit:junit:4.13.2")
}
