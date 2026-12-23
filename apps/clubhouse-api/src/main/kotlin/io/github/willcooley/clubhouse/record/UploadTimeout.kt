package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.settings.setting
import org.apache.coyote.http11.AbstractHttp11Protocol
import org.springframework.boot.tomcat.TomcatProtocolHandlerCustomizer
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.stereotype.Component
import java.time.Duration

/**
 * How long lilcaddie waits for an answer before it gives up on one sending and tries again later: its `SERVER_LIMIT_MS`
 * in `packages/core/src/forward/link.ts`.
 */
internal val LILCADDIE_WAIT: Duration = Duration.ofSeconds(5)

private const val IDLE_LIMIT_SETTING = "clubhouse.upload-idle-limit"
private const val LONGEST_UPLOAD_SETTING = "clubhouse.longest-upload"

/** Tomcat takes its timeout in milliseconds that fit an int. */
private val LONGEST_SETTING = Duration.ofMillis(Int.MAX_VALUE.toLong())

/**
 * How long an upload may take. Tomcat ends one that sends nothing for longer than the idle limit, by the read timeout
 * of its socket, and the route puts off one still arriving after [longest]: so no upload lasts longer than both.
 * The settings file gives the idle limit room beyond [LILCADDIE_WAIT]: no sender of lilcaddie's waits longer, and a
 * network that loses a packet or two is not cut off.
 */
@Component
class UploadTimeout(
    environment: ConfigurableEnvironment,
) : TomcatProtocolHandlerCustomizer<AbstractHttp11Protocol<*>> {
    /**
     * Tomcat answers an upload idle for longer with a page of its own, which lilcaddie takes as a refusal for good: so
     * it is never shorter than lilcaddie's own wait, after which the sender has given up on it and sends it again.
     */
    private val idleLimit =
        time(
            environment,
            IDLE_LIMIT_SETTING,
            "of at least lilcaddie's wait for an answer, ${LILCADDIE_WAIT.toSeconds()} seconds,",
        ) { it >= LILCADDIE_WAIT }
    val longest = time(environment, LONGEST_UPLOAD_SETTING, "above nothing")

    override fun customize(protocol: AbstractHttp11Protocol<*>) {
        protocol.disableUploadTimeout = false
        protocol.connectionUploadTimeout = idleLimit.toMillis().toInt()
    }
}

/** The time `name` sets, `least` saying the shortest it may be, and `isLongEnough` holding to it. */
private fun time(
    environment: ConfigurableEnvironment,
    name: String,
    least: String,
    isLongEnough: (Duration) -> Boolean = Duration::isPositive,
): Duration =
    setting(
        environment,
        name,
        Duration::class.java,
        "Set it to a time $least and of at most ${LONGEST_SETTING.toDays()} days, with a unit such as s or m.",
    ) { time -> time.takeIf { isLongEnough(it) && it <= LONGEST_SETTING } }
