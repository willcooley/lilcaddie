package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.access.Caller
import io.github.willcooley.clubhouse.access.Role
import io.github.willcooley.clubhouse.checkout.CheckoutStore
import io.github.willcooley.clubhouse.checkout.NO_SUCH_CHECKOUT
import io.github.willcooley.clubhouse.checkout.NO_SUCH_PAGE
import io.github.willcooley.clubhouse.http.ForwardedAddress
import io.github.willcooley.clubhouse.http.NO_CLIENT_ADDRESS
import io.github.willcooley.clubhouse.http.PAGE_SIZE
import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.http.isName
import io.github.willcooley.clubhouse.http.pageOf
import io.github.willcooley.clubhouse.run.HeldRun
import io.github.willcooley.clubhouse.run.HeldRunOfCheckout
import io.github.willcooley.clubhouse.run.ListedRun
import io.github.willcooley.clubhouse.run.ListedRunOfCheckout
import io.github.willcooley.clubhouse.run.listedRun
import io.github.willcooley.clubhouse.run.listedRunOfCheckout
import io.github.willcooley.clubhouse.ticket.TicketStore
import io.github.willcooley.clubhouse.ticket.keyOf
import io.github.willcooley.clubhouse.time.WRITTEN_TIME
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Clock
import java.time.Instant

/** An id stands in the address of its run's page, so it has no character that means something there. */
private const val RUN_ID = "[A-Za-z0-9_-]{1,100}"
private val RUN_ID_FORM = Regex(RUN_ID)

/** The milliseconds a place starts with: no more than 15 digits, a time the database can hold. */
private const val PLACE_TIME = "\\d{1,15}"
private val RUN_PLACE_FORM = Regex("($PLACE_TIME)\\.($RUN_ID)")

/** A checkout's id, which linking makes as random base64url text, is in the form of a run's id too. */
private val RUN_EVERYWHERE_PLACE_FORM = Regex("($PLACE_TIME)\\.($RUN_ID)\\.($RUN_ID)")

private val TOO_MANY =
    Refusal(HttpStatus.TOO_MANY_REQUESTS, "More than $SENDS_A_MINUTE records came in one minute. Send the rest later.")

private val TOO_MANY_AT_ONCE =
    Refusal(
        HttpStatus.TOO_MANY_REQUESTS.value(),
        "$UPLOADS_AT_ONCE records of this checkout are arriving already. Send this one once they are taken.",
        code = "too-many-at-once",
    )

private val NO_SUCH_RUN = Refusal(HttpStatus.NOT_FOUND, "No run is held under this id.")

private val RECORD = SentThing("record", MAX_RECORD_BYTES)

/** A refusal of a record whose reason is kept with a code of its own. */
private class CodedRefusal(
    val refusal: Refusal,
) : RuntimeException(refusal.reason)

data class MarkAnswer(
    val mark: String,
)

data class RefusalView(
    val at: String,
    val reason: String,
)

data class CheckoutOfRuns(
    val id: String,
    val repository: String,
    val revoked: Boolean,
)

data class RunList(
    val role: Role,
    val checkout: CheckoutOfRuns,
    val runs: List<ListedRun>,
    val refusals: List<RefusalView>,
    val next: String?,
)

data class RunsEverywhere(
    val runs: List<ListedRunOfCheckout>,
    val next: String?,
)

/** A ticket a run is on, as the run's page names it. */
data class TicketOfRunView(
    val key: String,
    val title: String,
)

/**
 * `tickets` are those the run is on that the caller is given, the lowest key first; `acts` is null where the record can
 * no longer be read.
 */
data class OpenedRun(
    val id: String,
    val loop: String,
    val level: String,
    val goal: String?,
    val state: String,
    val mark: String,
    val receivedAt: String,
    val checkedAt: String,
    val phases: List<PhaseView>,
    val acts: ActsView?,
    val tickets: List<TicketOfRunView>,
)

data class CheckAnswer(
    val mark: String,
    val checkedAt: String,
)

@RestController
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class RecordRoutes(
    private val senderProof: SenderProof,
    private val checkouts: CheckoutStore,
    private val records: RecordStore,
    private val bodies: SignedBodies,
    private val repeatCheck: RepeatCheck,
    private val forwardedAddress: ForwardedAddress,
    private val tickets: TicketStore,
    clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /** Apart, so that no crowd of unproven senders makes the server forget what a checkout sent. */
    private val sentByCheckout = SendLimit(clock)
    private val sentByAddress = SendLimit(clock)
    private val uploads = UploadSlots()

    /**
     * Counted first by the address the request comes from, so that an address over its limit costs no look-up of who
     * sends: by the connection's, or by the client's a trusted proxy names, and never by a header anyone else sends.
     * Behind a proxy that is not trusted every sender shares the proxy's count. A checkout that proves it sends is
     * counted by itself instead, but only while its address is within its limit: over it, the checkout is refused
     * before it proves itself. A header signed for another time or server stays counted by its address, since anyone
     * who holds one can send it again.
     */
    @PostMapping("/api/records")
    fun receive(request: HttpServletRequest): ResponseEntity<*> {
        val address = forwardedAddress.of(request) ?: return NO_CLIENT_ADDRESS.answer()
        if (!sentByAddress.allows(address)) return TOO_MANY.answer()
        return when (val proof = senderProof.prove(request.getHeader(MESSAGE_HEADER), request.getHeader(SIGNATURE_HEADER))) {
            is Unproven -> {
                log.warn("Refused a record from {}: {}", address, proof.refusal.reason)
                proof.refusal.answer()
            }
            is RefusedSender -> keptRefusal(proof.checkout, proof.refusal)
            is Sender -> {
                sentByAddress.takeBack(address)
                answerSender(proof, request)
            }
        }
    }

    /** A record put off, by the limit or for want of a slot, is not kept as a refusal: lilcaddie sends it again. */
    private fun answerSender(
        sender: Sender,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        if (!sentByCheckout.allows(sender.checkout)) return TOO_MANY.answer()
        return uploads.holding(sender.checkout) { receiveFrom(sender, request) } ?: TOO_MANY_AT_ONCE.answer()
    }

    private fun receiveFrom(
        sender: Sender,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val refusal =
            try {
                return ResponseEntity.ok(MarkAnswer(labelOf(received(sender, request))))
            } catch (refused: RecordRefused) {
                Refusal(refused.status, refused.message.orEmpty(), event = refused.event)
            } catch (neverFits: NeverFits) {
                tooLargeForMemory(neverFits)
            } catch (coded: CodedRefusal) {
                coded.refusal
            }
        return keptRefusal(sender.checkout, refusal)
    }

    /** Answers with a refusal of a proven checkout, which is kept to be shown on that checkout's page. */
    private fun keptRefusal(
        checkout: String,
        refusal: Refusal,
    ): ResponseEntity<*> {
        records.refuse(checkout, refusal.reason, refusal.code)
        return refusal.answer()
    }

    /**
     * The mark of a record that was kept, or was held already. Throws [RecordRefused], [NeverFits] or [CodedRefusal] of
     * one refused, and [NotNow] of one put off.
     */
    private fun received(
        sender: Sender,
        request: HttpServletRequest,
    ): Mark =
        bodies.taking(sender, request, RECORD, ofAnother = { refusalOfAnother(it, sender.key) }) { body -> kept(sender, body) }

    private fun kept(
        sender: Sender,
        body: ByteArray,
    ): Mark {
        val record = readRecord(body)
        val mark = checkRecord(record, sender.key)
        if (!RUN_ID_FORM.matches(record.run.id) || !isName(record.run.loop)) {
            throw refused(HttpStatus.BAD_REQUEST, "The run's id or the name of its loop is not one lilcaddie gives.")
        }
        return when (records.keep(sender, record, mark, body)) {
            Keeping.KEPT -> mark
            Keeping.DOES_NOT_CONTINUE ->
                throw refused(HttpStatus.CONFLICT, "This does not continue the record held of the same run, which stays as it is.")
            Keeping.NOT_LINKED -> throw refused(HttpStatus.FORBIDDEN, NOT_LINKED.reason)
            Keeping.OVER_QUOTA -> throw CodedRefusal(overQuota(records.quota.toBytes()))
        }
    }

    @GetMapping("/api/checkouts/{checkout}/runs")
    fun list(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable checkout: String,
        @RequestParam(required = false) after: String?,
    ): ResponseEntity<*> {
        val place = after?.let { placeIn(it) ?: return NO_SUCH_PAGE.answer() }
        val held = checkouts.find(checkout, caller.seenBy) ?: return NO_SUCH_CHECKOUT.answer()
        val page = pageOf(records.runs(checkout, place, PAGE_SIZE + 1), ::placeText)
        return ResponseEntity.ok(
            RunList(
                caller.role,
                CheckoutOfRuns(held.id, held.repository, held.revoked),
                page.rows.map(::listedRun),
                records.refusals(checkout).map { RefusalView(WRITTEN_TIME.format(it.at), it.reason) },
                page.next,
            ),
        )
    }

    @GetMapping("/api/runs")
    fun listEverywhere(
        @AuthenticationPrincipal caller: Caller,
        @RequestParam(required = false) after: String?,
    ): ResponseEntity<*> {
        val place = after?.let { placeEverywhereIn(it) ?: return NO_SUCH_PAGE.answer() }
        val page = pageOf(records.runsEverywhere(caller.seenBy, place, PAGE_SIZE + 1), ::placeEverywhereText)
        return ResponseEntity.ok(RunsEverywhere(page.rows.map(::listedRunOfCheckout), page.next))
    }

    @GetMapping("/api/checkouts/{checkout}/runs/{run}")
    fun open(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable checkout: String,
        @PathVariable run: String,
    ): ResponseEntity<*> {
        val checked = checkedFor(caller, checkout, run) ?: return NO_SUCH_RUN.answer()
        return ResponseEntity.ok(
            OpenedRun(
                id = checked.run.id,
                loop = checked.run.loop,
                level = checked.run.level,
                goal = checked.goal,
                state = checked.run.state,
                mark = checked.mark,
                receivedAt = WRITTEN_TIME.format(checked.run.receivedAt),
                checkedAt = WRITTEN_TIME.format(checked.checkedAt),
                phases = checked.phases,
                acts = checked.acts,
                tickets = tickets.ticketsOf(checkout, run, caller.seenBy).map { TicketOfRunView(keyOf(it.number), it.title) },
            ),
        )
    }

    @PostMapping("/api/checkouts/{checkout}/runs/{run}/check")
    fun checkAgain(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable checkout: String,
        @PathVariable run: String,
    ): ResponseEntity<*> {
        val checked = checkedFor(caller, checkout, run) ?: return NO_SUCH_RUN.answer()
        return ResponseEntity.ok(CheckAnswer(checked.mark, WRITTEN_TIME.format(checked.checkedAt)))
    }

    /** Null, with no record read and nothing checked, where the caller does not see the checkout: as for no such run. */
    private fun checkedFor(
        caller: Caller,
        checkout: String,
        run: String,
    ): CheckedRun? = checkouts.find(checkout, caller.seenBy)?.let { repeatCheck.check(checkout, run) }

    /** Not kept as a refusal: lilcaddie sends the record again. */
    @ExceptionHandler
    fun answerLater(notNow: NotNow): ResponseEntity<*> {
        val refusal = answerOfLater(notNow)
        log.warn("Put off a request: {}", refusal.reason)
        return refusal.answer()
    }

    /** A held record read back where the server has less memory than when it took it. */
    @ExceptionHandler
    fun answerNeverFits(neverFits: NeverFits): ResponseEntity<*> {
        val refusal = tooLargeForMemory(neverFits)
        log.warn("Refused a request: {}", refusal.reason)
        return refusal.answer()
    }
}

private fun overQuota(quota: Long) =
    Refusal(
        HttpStatus.FORBIDDEN.value(),
        "Keeping this record would take this checkout past the $quota bytes of records it may keep. " +
            "Ask whoever runs the server for a larger quota.",
        code = OVER_QUOTA,
    )

/** Why a body that is not the signed one is refused: for the event that does not agree, where there is one. */
private fun refusalOfAnother(
    body: ByteArray,
    key: String,
): RecordRefused {
    try {
        checkRecord(readRecord(body), key)
    } catch (refused: RecordRefused) {
        if (refused.event != null) return refused
    }
    return notTheSignedBody()
}

private fun placeText(run: HeldRun): String = "${run.receivedAt.toEpochMilli()}.${run.id}"

private fun placeIn(text: String): RunPlace? {
    val (millis, run) = RUN_PLACE_FORM.matchEntire(text)?.destructured ?: return null
    return RunPlace(Instant.ofEpochMilli(millis.toLong()), run)
}

private fun placeEverywhereText(held: HeldRunOfCheckout): String = "${held.run.receivedAt.toEpochMilli()}.${held.checkout}.${held.run.id}"

private fun placeEverywhereIn(text: String): RunEverywherePlace? {
    val (millis, checkout, run) = RUN_EVERYWHERE_PLACE_FORM.matchEntire(text)?.destructured ?: return null
    return RunEverywherePlace(Instant.ofEpochMilli(millis.toLong()), checkout, run)
}
