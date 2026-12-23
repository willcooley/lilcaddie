import org.springframework.boot.gradle.plugin.SpringBootPlugin

plugins {
    kotlin("jvm") version "2.4.21"
    kotlin("plugin.spring") version "2.4.21"
    id("org.springframework.boot") version "4.2.1"
}

group = "io.github.willcooley"

kotlin {
    jvmToolchain(25)
    compilerOptions {
        allWarningsAsErrors = true
        freeCompilerArgs.add("-Xjsr305=strict")
    }
}

dependencyLocking {
    lockAllConfigurations()
}

dependencies {
    implementation(platform(SpringBootPlugin.BOM_COORDINATES))
    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-security-oauth2-client")
    implementation("org.flywaydb:flyway-database-postgresql")
    implementation("tools.jackson.module:jackson-module-kotlin")
    runtimeOnly("org.postgresql:postgresql")

    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-starter-jdbc-test")
    testImplementation("org.springframework.boot:spring-boot-starter-security-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

val repository = file("../..")
val imageIgnore = file("Dockerfile.dockerignore")

/**
 * The files of the repository the image is built from, as [imageIgnore] names them: it ignores everything, takes back
 * each path written after a `!`, then ignores again the patterns written after those.
 */
fun imageContext(): FileTree {
    val lines = imageIgnore.readLines().map(String::trim).filter { it.isNotEmpty() && !it.startsWith("#") }
    check(lines.firstOrNull() == "*") { "$imageIgnore must begin with `*`, so that the build sees only what it names." }
    val taken = lines.drop(1).takeWhile { it.startsWith("!") }.map { it.removePrefix("!") }
    val ignored = lines.drop(1 + taken.size)
    check(ignored.none { it.startsWith("!") }) {
        "$imageIgnore takes a path back after ignoring one; write every `!` line before the patterns it ignores."
    }
    return fileTree(repository) {
        taken.forEach { include(it, "$it/**") }
        ignored.forEach { exclude(it, "$it/**") }
    }
}

tasks.test {
    useJUnitPlatform()
    // Files outside the classpath that the tests read or build the image from; without them a change
    // to any of these leaves the task up to date and runs nothing.
    inputs.dir(repository.resolve("packages/testing/records"))
        .withPropertyName("sharedExamples")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.files("compose.yaml", "Dockerfile", imageIgnore)
        .withPropertyName("installation")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    // What the test that runs lilcaddie's own code reads. A tree, not a directory, so that core not yet built is no
    // error here: the test itself says so.
    inputs.files(
        fileTree(repository.resolve("packages/core/scripts")),
        fileTree(repository.resolve("packages/core/dist")),
    )
        .withPropertyName("lilcaddie")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    // Read when the task runs: the image's own build has no Dockerfile.dockerignore to read.
    inputs.files(provider { imageContext() })
        .withPropertyName("imageContext")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
