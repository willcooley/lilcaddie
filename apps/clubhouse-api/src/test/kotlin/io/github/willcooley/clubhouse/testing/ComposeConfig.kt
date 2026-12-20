package io.github.willcooley.clubhouse.testing

import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit

/**
 * What `docker compose config` says of the supplied compose file, which starts nothing, asked with these arguments
 * after `config`, for a project of this name. Its environment holds no `CLUBHOUSE_` setting but the ones it requires
 * and these; an empty file of settings, made in [folder], stands for `.env`, so that an administrator's own is not read.
 */
fun composeConfig(
    folder: Path,
    project: String,
    settings: Map<String, String>,
    vararg arguments: String,
): String {
    val noSettings = Files.createTempFile(folder, "empty", ".env")
    val command =
        listOf("docker", "compose", "--project-name", project, "--file", "compose.yaml", "--env-file", noSettings.toString(), "config") +
            arguments
    val builder = ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.INHERIT)
    builder.environment().keys.removeIf { it.startsWith("CLUBHOUSE_") }
    builder.environment() +=
        mapOf(
            "CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR,
            "CLUBHOUSE_READER_KEY" to READER,
            "CLUBHOUSE_DATABASE_PASSWORD" to "made-for-a-test",
        ) + settings
    val process = builder.start()
    val said = process.inputStream.readAllBytes().decodeToString()
    check(process.waitFor(1, TimeUnit.MINUTES)) { "docker compose config did not end within a minute." }
    check(process.exitValue() == 0) { "docker compose config ended with ${process.exitValue()}." }
    return said
}
