package io.github.willcooley.clubhouse.ticket

import com.fasterxml.jackson.annotation.JsonUnwrapped
import io.github.willcooley.clubhouse.access.Caller
import io.github.willcooley.clubhouse.access.LONGEST_ADDRESS
import io.github.willcooley.clubhouse.access.UsedRow
import io.github.willcooley.clubhouse.access.emailAddressIn
import io.github.willcooley.clubhouse.checkout.NO_SUCH_PAGE
import io.github.willcooley.clubhouse.http.LONGEST_BODY
import io.github.willcooley.clubhouse.http.LONGEST_NAME
import io.github.willcooley.clubhouse.http.PAGE_SIZE
import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.http.answerTo
import io.github.willcooley.clubhouse.http.bodyOf
import io.github.willcooley.clubhouse.http.bodyTooLong
import io.github.willcooley.clubhouse.http.charactersOf
import io.github.willcooley.clubhouse.http.isName
import io.github.willcooley.clubhouse.http.isUnseen
import io.github.willcooley.clubhouse.http.pageOf
import io.github.willcooley.clubhouse.json.textIn
import io.github.willcooley.clubhouse.run.ListedRunOfCheckout
import io.github.willcooley.clubhouse.run.listedRunOfCheckout
import io.github.willcooley.clubhouse.time.WRITTEN_TIME
import jakarta.servlet.http.HttpServletRequest
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.util.Locale

/** The longest body, in bytes, that makes or changes a ticket: a description of the longest kind fits, as JSON writes it. */
private const val LONGEST_TICKET_BODY = 64 * 1024

private val TICKET_BODY_TOO_LONG = bodyTooLong(LONGEST_TICKET_BODY)

private const val WHAT_A_TICKET_SAYS =
    "\"title\" is a text of 1 to $LONGEST_NAME characters, none of them a line break or another character a reader would not see, " +
        "and whose \"description\" is a text of at most $LONGEST_DESCRIPTION characters, none of them a control character other than " +
        "a line break or a tab, a carriage return being part of a line break only directly before a line feed, and none of them " +
        "half a surrogate pair"

private val NO_NEW_TICKET =
    Refusal(
        HttpStatus.BAD_REQUEST,
        "Send a JSON object of at most $LONGEST_TICKET_BODY bytes whose \"project\" is the id of a project, whose " +
            "$WHAT_A_TICKET_SAYS. No ticket was made.",
    )

private val STATES = TicketState.entries.joinToString(", ") { "\"${it.text}\"" }

private val NO_CHANGE =
    Refusal(
        HttpStatus.BAD_REQUEST,
        "Send a JSON object of at most $LONGEST_TICKET_BODY bytes whose \"version\" is the whole number the ticket gave as " +
            "its version, whose \"state\" is one of $STATES, whose $WHAT_A_TICKET_SAYS. Nothing was changed.",
    )

private val NO_STATE =
    Refusal(
        HttpStatus.BAD_REQUEST,
        "Send a JSON object of at most $LONGEST_BODY bytes whose \"state\" is one of $STATES. Nothing was changed.",
    )

private val NO_SUCH_STATE = Refusal(HttpStatus.BAD_REQUEST, "\"state\" is none of $STATES.")

/** The longest text a list of tickets is searched for, in characters: no title is longer. */
private const val LONGEST_SEARCH = LONGEST_NAME

private val SEARCH_TOO_LONG = Refusal(HttpStatus.BAD_REQUEST, "\"q\" is longer than $LONGEST_SEARCH characters.")

/** The field of a body that names whom a ticket is given to. */
private const val ASSIGNEE = "email"

private val NO_ASSIGNEE =
    Refusal(
        HttpStatus.BAD_REQUEST,
        "Send a JSON object of at most $LONGEST_BODY bytes whose \"$ASSIGNEE\" is null, for nobody, or an email address of at " +
            "most $LONGEST_ADDRESS characters: text, one @, text, with no space in it. Nothing was changed.",
    )

private val NO_RUN_NAMED =
    Refusal(
        HttpStatus.BAD_REQUEST,
        "Send a JSON object of at most $LONGEST_BODY bytes whose \"checkout\" is the id of a checkout and whose \"run\" is " +
            "the id of a run of it. Nothing was changed.",
    )

private val NO_TICKET = TicketRefusal.NO_SUCH_TICKET.refusal

data class TicketMade(
    val key: String,
)

/** A ticket as a list of tickets gives it. `latestRun` is the run on it received most recently, as a list of runs gives one. */
data class ListedTicket(
    val key: String,
    val title: String,
    val state: String,
    val assignee: String?,
    val assigneeInProject: Boolean,
    val project: TicketProject,
    val changedAt: String,
    val latestRun: ListedRunOfCheckout?,
)

data class TicketList(
    val tickets: List<ListedTicket>,
    val next: String?,
)

/** A ticket as its own address gives it: what a list gives of it, what only this address gives, and the runs on it. */
data class OpenedTicketView(
    @get:JsonUnwrapped val listed: ListedTicket,
    val description: String,
    val madeBy: String,
    val madeAt: String,
    val version: Int,
    val runs: List<ListedRunOfCheckout>,
)

/** A row of the record of use about a ticket. `who` is null where nobody did it: a run put itself on the ticket it named. */
data class TicketActivity(
    val at: String,
    val who: String?,
    val kind: String,
    val what: String,
)

data class ActivityOfTicket(
    val activity: List<TicketActivity>,
)

data class RunsOfTicket(
    val runs: List<ListedRunOfCheckout>,
)

/** The title and description a body gives a ticket, as a ticket takes them. */
private class TicketText(
    val title: String,
    val description: String,
)

/** A run as a body names it. */
private class NamedRun(
    val checkout: String,
    val run: String,
)

/**
 * Tickets, and the runs on them. The access rules say which roles may reach each address; the store gives a member
 * only the tickets of the projects that name them. A key of another form is answered as a ticket that does not exist.
 */
@RestController
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class TicketRoutes(
    private val store: TicketStore,
    private val json: JsonMapper,
) {
    @PostMapping("/api/tickets", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun make(
        @AuthenticationPrincipal caller: Caller,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val body = json.bodyOf(request, LONGEST_TICKET_BODY) ?: return TICKET_BODY_TOO_LONG.answer()
        val project = idIn(body, "project") ?: return NO_NEW_TICKET.answer()
        val text = ticketTextIn(body) ?: return NO_NEW_TICKET.answer()
        return when (val answer = store.make(project, text.title, text.description, caller)) {
            is MadeTicket -> ResponseEntity.ok(TicketMade(keyOf(answer.number)))
            is NoTicketMade -> answer.refusal.refusal.answer()
        }
    }

    @GetMapping("/api/tickets")
    fun list(
        @AuthenticationPrincipal caller: Caller,
        @RequestParam(required = false) project: String?,
        @RequestParam(required = false) state: String?,
        @RequestParam(required = false) q: String?,
        @RequestParam(required = false) after: String?,
    ): ResponseEntity<*> {
        val place = after?.let { placeIn(it) ?: return NO_SUCH_PAGE.answer() }
        val inState = state?.let { stateIn(it) ?: return NO_SUCH_STATE.answer() }
        val search = q?.takeIf { it.isNotBlank() }
        if (search != null && charactersOf(search) > LONGEST_SEARCH) return SEARCH_TOO_LONG.answer()
        // No project has an id that is no name, no title holds a character a reader would not see and no key is
        // written with one, and the storage takes no text that holds a NUL.
        val isOfNone = (project != null && !isName(project)) || (search != null && search.codePoints().anyMatch(::isUnseen))
        if (isOfNone) return ResponseEntity.ok(TicketList(emptyList(), null))
        val asked = TicketsAsked(project, inState, titleHolds = search, orNumber = search?.let { numberIn(it.uppercase(Locale.ROOT)) })
        val page = pageOf(store.list(caller.seenBy, asked, place, PAGE_SIZE + 1)) { it.number.toString() }
        return ResponseEntity.ok(TicketList(page.rows.map(::listedTicket), page.next))
    }

    @GetMapping("/api/tickets/{key}")
    fun find(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable key: String,
    ): ResponseEntity<*> {
        val number = numberIn(key) ?: return NO_TICKET.answer()
        val ticket = store.find(number, caller.seenBy) ?: return NO_TICKET.answer()
        val runs = store.runsOf(number, caller.seenBy) ?: return NO_TICKET.answer()
        return ResponseEntity.ok(
            OpenedTicketView(
                listed = listedTicket(ticket.listed),
                description = ticket.description,
                madeBy = ticket.madeBy,
                madeAt = WRITTEN_TIME.format(ticket.madeAt),
                version = ticket.version,
                runs = runs.map(::listedRunOfCheckout),
            ),
        )
    }

    @PostMapping("/api/tickets/{key}", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun change(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable key: String,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val number = numberIn(key) ?: return NO_TICKET.answer()
        val body = json.bodyOf(request, LONGEST_TICKET_BODY) ?: return TICKET_BODY_TOO_LONG.answer()
        val version = body.get("version")?.takeIf { it.isIntegralNumber && it.canConvertToInt() }?.intValue() ?: return NO_CHANGE.answer()
        val text = ticketTextIn(body) ?: return NO_CHANGE.answer()
        val state = textIn(body, "state")?.let(::stateIn) ?: return NO_CHANGE.answer()
        return answerTo(store.change(number, version, text.title, text.description, state, caller)?.refusal)
    }

    @PostMapping("/api/tickets/{key}/state", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun setState(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable key: String,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val number = numberIn(key) ?: return NO_TICKET.answer()
        val state = textIn(json.bodyOf(request), "state")?.let(::stateIn) ?: return NO_STATE.answer()
        return answerTo(store.setState(number, state, caller)?.refusal)
    }

    @GetMapping("/api/tickets/{key}/activity")
    fun activity(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable key: String,
    ): ResponseEntity<*> {
        val number = numberIn(key) ?: return NO_TICKET.answer()
        val rows = store.activityOf(number, caller.seenBy) ?: return NO_TICKET.answer()
        return ResponseEntity.ok(ActivityOfTicket(rows.map(::ticketActivity)))
    }

    @PostMapping("/api/tickets/{key}/assignee", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun assign(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable key: String,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val number = numberIn(key) ?: return NO_TICKET.answer()
        val body = json.bodyOf(request)
        val given = body?.get(ASSIGNEE) ?: return NO_ASSIGNEE.answer()
        val email = if (given.isNull) null else (textIn(body, ASSIGNEE)?.let(::emailAddressIn) ?: return NO_ASSIGNEE.answer())
        return answerTo(store.assign(number, email, caller)?.refusal)
    }

    @PostMapping("/api/tickets/{key}/deletion")
    fun delete(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable key: String,
    ): ResponseEntity<*> {
        val number = numberIn(key) ?: return NO_TICKET.answer()
        return answerTo(store.delete(number, caller)?.refusal)
    }

    @GetMapping("/api/tickets/{key}/runs/addable")
    fun addableRuns(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable key: String,
    ): ResponseEntity<*> {
        val number = numberIn(key) ?: return NO_TICKET.answer()
        val runs = store.addableRuns(number, caller.seenBy) ?: return NO_TICKET.answer()
        return ResponseEntity.ok(RunsOfTicket(runs.map(::listedRunOfCheckout)))
    }

    @PostMapping("/api/tickets/{key}/runs", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun addRun(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable key: String,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val number = numberIn(key) ?: return NO_TICKET.answer()
        val named = runIn(request) ?: return NO_RUN_NAMED.answer()
        return answerTo(store.addRun(number, named.checkout, named.run, caller)?.refusal)
    }

    @PostMapping("/api/tickets/{key}/runs/removal", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun removeRun(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable key: String,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val number = numberIn(key) ?: return NO_TICKET.answer()
        val named = runIn(request) ?: return NO_RUN_NAMED.answer()
        return answerTo(store.removeRun(number, named.checkout, named.run, caller)?.refusal)
    }

    /** The run the body names by its "checkout" and "run"; null where it gives either as no id. */
    private fun runIn(request: HttpServletRequest): NamedRun? {
        val body = json.bodyOf(request)
        return NamedRun(idIn(body, "checkout") ?: return null, idIn(body, "run") ?: return null)
    }
}

/** The body's `field` where it is a text an id can be: the storage is asked for no text that holds what no id does. */
private fun idIn(
    body: JsonNode?,
    field: String,
): String? = textIn(body, field)?.takeIf(::isName)

/** Null where the body gives no title or no description as a text a ticket takes. */
private fun ticketTextIn(body: JsonNode): TicketText? {
    val title = textIn(body, "title")?.let(::titleIn) ?: return null
    val description = textIn(body, "description")?.let(::descriptionIn) ?: return null
    return TicketText(title, description)
}

/** The number a page of tickets ended at, where `text` is one as a page gives it. */
private fun placeIn(text: String): Long? = text.toLongOrNull()?.takeIf { it >= 1 && it.toString() == text }

/** The state `text` is the name of, written exactly as the storage knows it; null where it names none. */
private fun stateIn(text: String): TicketState? = TicketState.entries.find { it.text == text }

private fun listedTicket(held: HeldTicket) =
    ListedTicket(
        key = keyOf(held.number),
        title = held.title,
        state = held.state,
        assignee = held.assignee,
        assigneeInProject = held.assigneeInProject,
        project = held.project,
        changedAt = WRITTEN_TIME.format(held.changedAt),
        latestRun = held.latestRun?.let(::listedRunOfCheckout),
    )

private fun ticketActivity(row: UsedRow) = TicketActivity(WRITTEN_TIME.format(row.at), row.who, row.kind, row.what)
