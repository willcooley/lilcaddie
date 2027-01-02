package io.github.willcooley.clubhouse.document

import io.github.willcooley.clubhouse.access.Caller
import io.github.willcooley.clubhouse.checkout.CheckoutStore
import io.github.willcooley.clubhouse.http.ForwardedAddress
import io.github.willcooley.clubhouse.http.NO_CLIENT_ADDRESS
import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.record.MESSAGE_HEADER
import io.github.willcooley.clubhouse.record.NOT_LINKED
import io.github.willcooley.clubhouse.record.NeverFits
import io.github.willcooley.clubhouse.record.NotNow
import io.github.willcooley.clubhouse.record.OVER_QUOTA
import io.github.willcooley.clubhouse.record.RecordRefused
import io.github.willcooley.clubhouse.record.RecordStore
import io.github.willcooley.clubhouse.record.RefusedSender
import io.github.willcooley.clubhouse.record.SENDS_A_MINUTE
import io.github.willcooley.clubhouse.record.SIGNATURE_HEADER
import io.github.willcooley.clubhouse.record.SendLimit
import io.github.willcooley.clubhouse.record.Sender
import io.github.willcooley.clubhouse.record.SenderProof
import io.github.willcooley.clubhouse.record.SentThing
import io.github.willcooley.clubhouse.record.SignedBodies
import io.github.willcooley.clubhouse.record.UPLOADS_AT_ONCE
import io.github.willcooley.clubhouse.record.Unproven
import io.github.willcooley.clubhouse.record.UploadSlots
import io.github.willcooley.clubhouse.record.answerOfLater
import io.github.willcooley.clubhouse.record.tooLargeForMemory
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

private val SET = SentThing("set of documents", MAX_SET_BYTES)

private val TOO_MANY =
    Refusal(HttpStatus.TOO_MANY_REQUESTS, "More than $SENDS_A_MINUTE sets of documents came in one minute. Send the rest later.")

private val TOO_MANY_AT_ONCE =
    Refusal(
        HttpStatus.TOO_MANY_REQUESTS.value(),
        "$UPLOADS_AT_ONCE sets of documents of this checkout are arriving already. Send this one once they are taken.",
        code = "too-many-at-once",
    )

private val NO_RECORD_OF_RUN =
    Refusal(HttpStatus.CONFLICT, "No record of this run is held for this checkout. Send the run's record first.")

private val NO_SUCH_RUN = Refusal(HttpStatus.NOT_FOUND, "No run is held under this id.")
private val NO_SUCH_DOCUMENT = Refusal(HttpStatus.NOT_FOUND, "No document of this run is held under this name.")

data class KeptView(
    val documents: Int,
)

data class DocumentView(
    val file: String,
    val bytes: Int,
)

data class DocumentsView(
    val receivedAt: String?,
    val documents: List<DocumentView>,
    val leftOut: List<LeftOut>,
)

data class DocumentTextView(
    val file: String,
    val text: String,
)

/** Takes the documents of a run from the checkout that sent its record, and gives them to whoever may see the run. */
@RestController
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class DocumentRoutes(
    private val senderProof: SenderProof,
    private val checkouts: CheckoutStore,
    private val documents: DocumentStore,
    private val records: RecordStore,
    private val bodies: SignedBodies,
    private val forwardedAddress: ForwardedAddress,
    clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /** Apart from what is counted of records, so that neither keeps the other from being taken. */
    private val sentByCheckout = SendLimit(clock)
    private val sentByAddress = SendLimit(clock)
    private val uploads = UploadSlots()

    /**
     * Counted as a record is: by address first, and by checkout once one proves itself. A refusal is not kept among
     * those of the checkout's records: lilcaddie keeps it with the sending.
     */
    @PostMapping("/api/documents")
    fun receive(request: HttpServletRequest): ResponseEntity<*> {
        val address = forwardedAddress.of(request) ?: return NO_CLIENT_ADDRESS.answer()
        if (!sentByAddress.allows(address)) return TOO_MANY.answer()
        return when (val proof = senderProof.prove(request.getHeader(MESSAGE_HEADER), request.getHeader(SIGNATURE_HEADER))) {
            is Unproven -> {
                log.warn("Refused a set of documents from {}: {}", address, proof.refusal.reason)
                proof.refusal.answer()
            }
            is RefusedSender -> proof.refusal.answer()
            is Sender -> {
                sentByAddress.takeBack(address)
                answerSender(proof, request)
            }
        }
    }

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
    ): ResponseEntity<*> =
        bodies.taking(sender, request, SET) { body ->
            val set = readDocumentSet(body)
            when (documents.keep(sender.checkout, set, body.size)) {
                SetKeeping.KEPT -> ResponseEntity.ok(KeptView(set.documents.size))
                SetKeeping.NOT_LINKED -> NOT_LINKED.answer()
                SetKeeping.NO_SUCH_RUN -> NO_RECORD_OF_RUN.answer()
                SetKeeping.OVER_QUOTA -> overQuota(records.quota.toBytes()).answer()
            }
        }

    @GetMapping("/api/checkouts/{checkout}/runs/{run}/documents")
    fun list(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable checkout: String,
        @PathVariable run: String,
    ): ResponseEntity<*> {
        if (!sees(caller, checkout)) return NO_SUCH_RUN.answer()
        val held = documents.listOf(checkout, run) ?: return NO_SUCH_RUN.answer()
        return ResponseEntity.ok(
            DocumentsView(
                held.receivedAt?.let(WRITTEN_TIME::format),
                held.documents.map { DocumentView(it.file, it.bytes) },
                held.leftOut,
            ),
        )
    }

    @GetMapping("/api/checkouts/{checkout}/runs/{run}/documents/text")
    fun text(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable checkout: String,
        @PathVariable run: String,
        @RequestParam file: String,
    ): ResponseEntity<*> {
        // The storage takes no such character, in a question either.
        if ('\u0000' in file || !sees(caller, checkout)) return NO_SUCH_DOCUMENT.answer()
        val text = documents.textOf(checkout, run, file) ?: return NO_SUCH_DOCUMENT.answer()
        return ResponseEntity.ok(DocumentTextView(file, text))
    }

    private fun sees(
        caller: Caller,
        checkout: String,
    ): Boolean = checkouts.find(checkout, caller.seenBy) != null

    @ExceptionHandler
    fun answerRefused(refused: RecordRefused): ResponseEntity<*> = Refusal(refused.status, refused.message.orEmpty()).answer()

    @ExceptionHandler
    fun answerLater(notNow: NotNow): ResponseEntity<*> {
        val refusal = answerOfLater(notNow)
        log.warn("Put off a set of documents: {}", refusal.reason)
        return refusal.answer()
    }

    @ExceptionHandler
    fun answerNeverFits(neverFits: NeverFits): ResponseEntity<*> = tooLargeForMemory(neverFits).answer()
}

private fun overQuota(quota: Long) =
    Refusal(
        HttpStatus.FORBIDDEN.value(),
        "Keeping these documents would take this checkout past the $quota bytes of records and documents it may keep. " +
            "Ask whoever runs the server for a larger quota.",
        code = OVER_QUOTA,
    )
