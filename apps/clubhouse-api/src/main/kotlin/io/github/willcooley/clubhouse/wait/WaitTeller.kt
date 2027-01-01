package io.github.willcooley.clubhouse.wait

import io.github.willcooley.clubhouse.checkout.ServerAddress
import io.github.willcooley.clubhouse.time.WRITTEN_TIME
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.DisposableBean
import org.springframework.boot.context.event.ApplicationReadyEvent
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/** How long after one look for a message that is due the next begins, which also keeps messages apart. */
private const val SECONDS_BETWEEN = 2L

/** How long the end of the server waits for the look or the message under way, which it interrupts. */
private const val SECONDS_TO_END = 5L

/**
 * Tells the place the server was given of each wait that is due, one after another, from a thread of its own, so that
 * a place that is slow or gone holds up nothing else.
 */
@Component
class WaitTeller(
    private val webhook: Webhook,
    private val waits: WaitStore,
    private val server: ServerAddress,
) : DisposableBean {
    private val log = LoggerFactory.getLogger(javaClass)
    private val thread: ScheduledExecutorService =
        Executors.newSingleThreadScheduledExecutor { Thread(it, "wait-teller").apply { isDaemon = true } }

    /** Whether the last look failed: a storage that is gone for an hour is told of once in the log. */
    private var failed = false

    /** The step that prepares the storage ends before the server is ready, so nothing is told there. */
    @EventListener(ApplicationReadyEvent::class)
    fun begin() {
        if (webhook.host == null) {
            waits.forgetAll()
            return
        }
        log.info("Messages about runs that wait for a person are posted to {}.", webhook.host)
        thread.scheduleWithFixedDelay(::look, SECONDS_BETWEEN, SECONDS_BETWEEN, TimeUnit.SECONDS)
    }

    /** A message under way is broken off and stays due, to be posted when the server is started again. */
    override fun destroy() {
        thread.shutdownNow()
        thread.awaitTermination(SECONDS_TO_END, TimeUnit.SECONDS)
    }

    /** Lets no failure out, since one that got out would end every later look. */
    private fun look() {
        try {
            waits.due()?.let(::tell)
            failed = false
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
        } catch (error: Exception) {
            if (!failed && !thread.isShutdown) {
                log.warn("Runs that wait for a person could not be told of, which is tried on: {}", error.javaClass.simpleName)
            }
            failed = true
        }
    }

    private fun tell(due: DueWait) {
        val why = webhook.post(messageOf(due, server.text))
        if (why == null) {
            waits.forget(due.wait)
            return
        }
        val again = waits.putOff(due)
        val next = if (again == null) "It is given up." else "It is posted again at ${WRITTEN_TIME.format(again)}."
        log.warn("The message that run {} of checkout {} waits for a person was not taken: {}. {}", due.wait.run, due.wait.checkout, why, next)
    }
}
