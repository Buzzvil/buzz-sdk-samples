pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        maven("https://dl.buzzvil.com/public/maven") // 버즈빌 저장소
        // 버즈빌 SDK 6.8.0 이상이 함께 받는 광고 네트워크 SDK 저장소
        maven("https://devrepo.kakao.com/nexus/content/groups/public/")
        maven("https://cauly.github.io/cauly-sdk-android-maven/maven-repo")
        // SDK 6.10.2의 buzz-banner가 pag-sdk를 함께 받는다
        maven("https://artifact.bytedance.com/repository/pangle")
    }
}

rootProject.name = "buzzvil-sdk-v6-game-offerwall"
include(":app")
