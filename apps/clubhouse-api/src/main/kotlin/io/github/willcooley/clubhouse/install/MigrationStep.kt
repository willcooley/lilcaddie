package io.github.willcooley.clubhouse.install

import org.flywaydb.core.Flyway
import org.flywaydb.core.api.CoreErrorCode
import org.flywaydb.core.api.FlywayException
import org.flywaydb.core.api.output.ValidateResult
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.SmartInitializingSingleton
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy
import org.springframework.boot.jdbc.DataSourceBuilder
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.jdbc.datasource.SimpleDriverDataSource
import org.springframework.stereotype.Component
import java.sql.SQLException
import java.util.Properties
import javax.sql.DataSource

private const val MIGRATE = "--clubhouse.migrate=true"
private const val CONNECT_WITHIN_SECONDS = 10
private const val ANSWER_WITHIN_SECONDS = 30

/** Why the storage cannot be used. It carries no trace, so that an operator reads the reason and not the code. */
private class StorageNotReady(
    reason: String,
) : RuntimeException(reason, null, false, false)

/**
 * Prepares the storage where the server is started with `clubhouse.migrate`, and then ends it. Any
 * other start changes nothing, and is refused where the storage is not the one this version expects.
 */
@Component
class MigrationStep(
    private val dataSource: DataSource,
    private val flyway: ObjectProvider<Flyway>,
    private val context: ConfigurableApplicationContext,
    @Value("\${clubhouse.migrate}") private val migrate: Boolean,
) : SmartInitializingSingleton,
    ApplicationRunner {
    /** Runs before the server takes its first request. */
    override fun afterSingletonsInstantiated() {
        val storage = unpooled(dataSource)
        try {
            storage.connection.use { }
        } catch (error: SQLException) {
            throw StorageNotReady(
                "The database cannot be reached. Check that it runs, and the settings CLUBHOUSE_DATABASE_URL, " +
                    "CLUBHOUSE_DATABASE_USER and CLUBHOUSE_DATABASE_PASSWORD. It said: ${error.message}",
            )
        }
        try {
            if (migrate) flyway.getObject().migrate() else refuseUnlessExpected(storage)
        } catch (error: FlywayException) {
            throw StorageNotReady("The storage could not be ${if (migrate) "prepared" else "checked"}: ${error.message}")
        }
    }

    override fun run(args: ApplicationArguments) {
        if (migrate) context.close()
    }
}

/** Spring Boot would migrate while it makes its beans, where a failure is told as a trace of many pages. */
@Component
class MigrationHeldBack : FlywayMigrationStrategy {
    override fun migrate(flyway: Flyway) = Unit
}

/** One connection at a time, without the pool, which writes a trace of its own where it cannot connect. */
private fun unpooled(dataSource: DataSource): DataSource =
    DataSourceBuilder.derivedFrom(dataSource).type(SimpleDriverDataSource::class.java).build().apply {
        connectionProperties =
            Properties().apply {
                setProperty("connectTimeout", "$CONNECT_WITHIN_SECONDS")
                setProperty("socketTimeout", "$ANSWER_WITHIN_SECONDS")
            }
    }

private fun refuseUnlessExpected(storage: DataSource) {
    // Flyway passes over migrations newer than it knows, unless it is told to ignore none.
    val found =
        Flyway
            .configure()
            .dataSource(storage)
            .ignoreMigrationPatterns(*emptyArray<String>())
            .load()
            .validateWithResult()
    if (!found.validationSuccessful) throw StorageNotReady(whatToDoAbout(found))
}

private fun whatToDoAbout(found: ValidateResult): String {
    val onlyWaiting =
        found.invalidMigrations.all {
            it.errorDetails.errorCode == CoreErrorCode.RESOLVED_VERSIONED_MIGRATION_NOT_APPLIED
        }
    if (onlyWaiting) {
        return "The storage is not prepared for this version of Clubhouse. Start it once with $MIGRATE, " +
            "which prepares the storage and ends, and then start the server again."
    }
    val differences = found.invalidMigrations.joinToString("; ") { "${it.version} ${it.description}: ${it.errorDetails.errorCode}" }
    return "The storage is not the one this version of Clubhouse expects, and $MIGRATE cannot put it right " +
        "($differences). Start the version that prepared it, or restore a backup made with this one."
}
