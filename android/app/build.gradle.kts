plugins { id("com.android.application") version "8.13.2" }
android {
    namespace = "de.kriz.weltblick"
    compileSdk = 36
    defaultConfig {
        applicationId = "de.kriz.weltblick"
        minSdk = 30
        targetSdk = 34
        versionCode = 18
        versionName = "0.6.1"
        testInstrumentationRunner = "de.kriz.weltblick.GemmaSmoke"
    }
    testBuildType = "release"
    val releaseStore = providers.environmentVariable("SPRACHASSISTENT_RELEASE_KEYSTORE").orNull
    if (releaseStore != null) {
        val signer = signingConfigs.create("pairedRelease") {
            storeFile = file(releaseStore)
            storeType = "PKCS12"
            storePassword = providers.environmentVariable("SPRACHASSISTENT_RELEASE_PASSWORD").get()
            keyAlias = "sprachassistent"
            keyPassword = storePassword
        }
        buildTypes.getByName("release").signingConfig = signer
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    sourceSets.getByName("main").assets.srcDir(layout.buildDirectory.dir("generated/weltblick-assets"))
}
val bundleWeb by tasks.registering(Sync::class) {
    from(rootProject.file("../public"))
    from(rootProject.file("../dequelle.txt"))
    from(rootProject.file("../sources.mjs"))
    from(rootProject.file("../news.mjs")) {
        filter { line: String ->
            if (line.startsWith("import { createHash")) {
                "const createHash = () => ({ update: value => ({ digest: () => WeltblickNative.hash(value) }) }); const randomUUID = () => crypto.randomUUID();"
            } else line
        }
    }
    into(layout.buildDirectory.dir("generated/weltblick-assets"))
}
tasks.named("preBuild").configure { dependsOn(bundleWeb) }
