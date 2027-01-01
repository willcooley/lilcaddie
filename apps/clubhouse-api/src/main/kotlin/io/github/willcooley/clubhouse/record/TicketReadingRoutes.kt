package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.http.ForwardedAddress
import io.github.willcooley.clubhouse.http.NO_CLIENT_ADDRESS
import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.http.bodyOf
import io.github.willcooley.clubhouse.http.bodyTooLong
import io.github.willcooley.clubhouse.json.textIn
import io.github.willcooley.clubhouse.ticket.TicketRefusal
import io.github.willcooley.clubhouse.ticket.TicketStore
import io.github.willcooley.clubhouse.ticket.numberIn
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.time.Clock

private const val LONGEST_READING = 4 * 1024

private val NO_READING =
    Refusal(HttpStatus.BAD_REQUEST, "Send a JSON object with the \"message\" of a reading and its \"signature\", both texts.")

private val NO_KEY = Refusal(HttpStatus.BAD_REQUEST, "A reading names the key of one ticket, such as T-12.")

private val TOO_MANY_READINGS =
    Refusal(HttpStatus.TOO_MANY_REQUESTS, "More than $SENDS_A_MINUTE readings came in one minute. Ask again later.")

data class TicketWordsView(
    val key: String,
    val title: String,
    val description: String,
)

/** What a linked checkout may read: the words of a ticket whose project lists its repository. */
@RestController
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class TicketReadingRoutes(
    private val senderProof: SenderProof,
    private val tickets: TicketStore,
    private val forwardedAddress: ForwardedAddress,
    private val json: JsonMapper,
    clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /** Apart from what is counted of records, so that neither keeps the other from being taken. */
    private val readByCheckout = SendLimit(clock)
    private val readByAddress = SendLimit(clock)

    /** Counted as a record is ([RecordRoutes.receive]): by address first, and by checkout once one proves itself. */
    @PostMapping("/api/ticket-readings")
    fun read(request: HttpServletRequest): ResponseEntity<*> {
        val address = forwardedAddress.of(request) ?: return NO_CLIENT_ADDRESS.answer()
        if (!readByAddress.allows(address)) return TOO_MANY_READINGS.answer()
        val body = json.bodyOf(request, LONGEST_READING) ?: return bodyTooLong(LONGEST_READING).answer()
        val message = textIn(body, "message") ?: return NO_READING.answer()
        val signature = textIn(body, "signature") ?: return NO_READING.answer()
        return when (val proof = senderProof.proveReading(message, signature)) {
            is RefusedReading -> {
                log.warn("Refused a reading of a ticket from {}: {}", address, proof.refusal.reason)
                proof.refusal.answer()
            }
            is ProvenReading -> {
                readByAddress.takeBack(address)
                answerReader(proof)
            }
        }
    }

    private fun answerReader(reading: ProvenReading): ResponseEntity<*> {
        if (!readByCheckout.allows(reading.checkout)) return TOO_MANY_READINGS.answer()
        val number = numberIn(reading.ticket) ?: return NO_KEY.answer()
        val words = tickets.wordsFor(number, reading.checkout) ?: return TicketRefusal.NO_SUCH_TICKET.refusal.answer()
        return ResponseEntity.ok(TicketWordsView(reading.ticket, words.title, words.description))
    }
}
