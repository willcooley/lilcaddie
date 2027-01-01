package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.access.AFTER_THE_KEY
import io.github.willcooley.clubhouse.access.Caller
import io.github.willcooley.clubhouse.access.UseKind
import io.github.willcooley.clubhouse.access.UseRecord
import io.github.willcooley.clubhouse.access.UsedRow
import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.project.NO_SUCH_PROJECT as NO_PROJECT_UNDER_THE_ID
import io.github.willcooley.clubhouse.project.projectsSeenBy
import io.github.willcooley.clubhouse.run.HeldRun
import io.github.willcooley.clubhouse.run.HeldRunOfCheckout
import io.github.willcooley.clubhouse.run.RUN_OF_CHECKOUT_COLUMNS
import io.github.willcooley.clubhouse.run.heldRunOfCheckout
import io.github.willcooley.clubhouse.time.STORAGE_SECONDS
import io.github.willcooley.clubhouse.time.instantIn
import io.github.willcooley.clubhouse.time.now
import io.github.willcooley.clubhouse.time.stored
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.sql.Types
import java.time.Clock
import java.time.Instant
import java.util.Locale

/** The tickets one project holds at most. */
private const val MOST_TICKETS = 5_000

/** The runs one ticket has at most. */
private const val MOST_RUNS = 200

/** How many of the runs that can be added to a ticket are given, the most recently received. */
private const val ADDABLE_RUNS = 50

/** How far along a ticket is, by the text the storage and the page know it under. */
enum class TicketState(
    val text: String,
) {
    OPEN("open"),
    IN_PROGRESS("in progress"),
    DONE("done"),
}

/** Why the store did not do what was asked of a ticket, with nothing changed: [refusal] is the answer to give. */
enum class TicketRefusal(
    val refusal: Refusal,
) {
    /** 404: no project has the id, or it does not name the caller. The two are not told apart. */
    NO_SUCH_PROJECT(NO_PROJECT_UNDER_THE_ID),

    /** 409: the project holds [MOST_TICKETS] tickets. */
    TOO_MANY_TICKETS(
        Refusal(
            HttpStatus.CONFLICT,
            "A project holds at most ${String.format(Locale.ROOT, "%,d", MOST_TICKETS)} tickets, and this one does. No ticket was made.",
        ),
    ),

    /** 404: no ticket has the key, or its project does not name the caller. The two are not told apart. */
    NO_SUCH_TICKET(Refusal(HttpStatus.NOT_FOUND, "No ticket is held under this key.")),

    /** 409: the ticket is at another version than the one the change was made from. */
    CHANGED_MEANWHILE(
        Refusal(
            HttpStatus.CONFLICT,
            "This ticket was changed after you read it. Nothing was changed: read it again, and make your change to what it says now.",
        ),
    ),

    /** 409: the ticket's project does not name the email address. */
    NOT_IN_THE_PROJECT(
        Refusal(HttpStatus.CONFLICT, "This ticket's project does not name this person. Nothing was changed: add them to the project first."),
    ),

    /** 404: no such run is held, or it is of no checkout of a repository the ticket's project lists. */
    NO_SUCH_RUN(Refusal(HttpStatus.NOT_FOUND, "No run of this ticket's project is held under this checkout and id. Nothing was changed.")),

    /** 409: the run is on the ticket. */
    RUN_ON_THE_TICKET(Refusal(HttpStatus.CONFLICT, "This run is on this ticket already. Nothing was changed.")),

    /** 409: the ticket has [MOST_RUNS] runs of repositories its project lists now. */
    TOO_MANY_RUNS(
        Refusal(HttpStatus.CONFLICT, "A ticket has at most $MOST_RUNS runs, and this one does. Nothing was changed: remove a run first."),
    ),
}

/** What making a ticket gives. */
sealed interface MakingAnswer

/** A ticket, new: its key is [keyOf] this number. */
class MadeTicket(
    val number: Long,
) : MakingAnswer

/** Why no ticket was made. Nothing was changed, and no number was taken. */
class NoTicketMade(
    val refusal: TicketRefusal,
) : MakingAnswer

/** The project a ticket is in. */
class TicketProject(
    val id: String,
    val name: String,
)

/**
 * A ticket as a list of tickets gives it. `assignee` is an email address in lower case, or null where the ticket is
 * nobody's; `assigneeInProject` is whether the ticket's project names that address now, and false where there is none.
 * `latestRun` is the first of the runs [TicketStore.runsOf] gives, or null where it gives none.
 */
class HeldTicket(
    val number: Long,
    val title: String,
    val state: String,
    val assignee: String?,
    val assigneeInProject: Boolean,
    val project: TicketProject,
    val changedAt: Instant,
    val latestRun: HeldRunOfCheckout?,
)

/** A ticket with all it holds but its runs. `madeBy` is who made it, as the record of use names a caller. */
class OpenedTicket(
    val listed: HeldTicket,
    val description: String,
    val madeBy: String,
    val madeAt: Instant,
    val version: Int,
)

/** What people wrote of a ticket. */
class TicketWords(
    val title: String,
    val description: String,
)

/**
 * Which tickets a list is asked for; each that is null leaves none out. `project` is the id of the one project whose
 * tickets are given, `state` the one state they are in. `titleHolds` is a text the title holds, whatever the case of
 * its letters, and `orNumber` the number of a ticket that is given beside those whatever its title says: it leaves
 * none out by itself.
 */
class TicketsAsked(
    val project: String? = null,
    val state: TicketState? = null,
    val titleHolds: String? = null,
    val orNumber: Long? = null,
)

/** A ticket as a run that is on it gives it. */
class TicketOfRun(
    val number: Long,
    val title: String,
)

/**
 * The tickets, and the runs on them. A read is for the person with the email address `seenBy`, who is given only the
 * tickets of the projects that name them, and for everyone where it is null. A change is `by` a caller, and is made
 * only to a ticket that caller is given, which the statement that writes decides: it gives null where it was made, and
 * otherwise why it was not, with nothing changed. One that was made has its row in the record of use, naming the caller
 * and the ticket's key, kept with it or not at all. Which roles may ask at all is not decided here.
 */
@Repository
@Transactional(timeout = STORAGE_SECONDS)
class TicketStore(
    private val database: JdbcClient,
    private val useRecord: UseRecord,
    private val clock: Clock,
) {
    /**
     * Makes a ticket in the project with the id `project`: open, nobody's, at version 1, with the next number of the
     * server. `title` and `description` are ones a ticket takes. [MadeTicket] is answered 200 with its key;
     * [NoTicketMade] with [TicketRefusal.NO_SUCH_PROJECT] (404) or [TicketRefusal.TOO_MANY_TICKETS] (409).
     */
    fun make(
        project: String,
        title: String,
        description: String,
        by: Caller,
    ): MakingAnswer {
        // Tickets of one project are made one after the other, so that the count still holds when the ticket is written.
        val isTheirs =
            database
                .projectsSeenBy("select id from projects where id = :project", by.seenBy, "for no key update")
                .param("project", project)
                .query { row, _ -> row.getString("id") }
                .optional()
                .isPresent
        if (!isTheirs) return NoTicketMade(TicketRefusal.NO_SUCH_PROJECT)
        val held =
            database
                .sql("select count(*) from tickets where project_id = :project")
                .param("project", project)
                .query(Int::class.java)
                .single()
        if (held >= MOST_TICKETS) return NoTicketMade(TicketRefusal.TOO_MANY_TICKETS)
        // The counter's one row stays locked to the end of the transaction, and a transaction that fails gives its number back.
        val number =
            database
                .sql(
                    """
                    insert into ticket_counter (id, last) values (1, 1)
                    on conflict (id) do update set last = ticket_counter.last + 1
                    returning last
                    """.trimIndent(),
                ).query(Long::class.java)
                .single()
        database
            .sql(
                """
                insert into tickets (number, project_id, title, description, state, assignee, version, made_by, made_at, changed_at)
                values (:number, :project, :title, :description, :state, null, 1, :who, :now, :now)
                """.trimIndent(),
            ).param("number", number)
            .param("project", project)
            .param("title", title)
            .param("description", description)
            .param("state", TicketState.OPEN.text)
            .param("who", by.who)
            .param("now", stored(clock.now()))
            .update()
        useRecord.add(by.who, UseKind.TICKET_MADE, keyOf(number))
        return MadeTicket(number)
    }

    /**
     * At most `rows` tickets `seenBy` is given, the highest number first: those with a number below `after` where it is
     * not null, and of those the ones `asked` for. A project that does not exist, or does not name `seenBy`, has none.
     * The place a page ends at is the number of its last ticket. Each ticket's latest run is read with it, in the one
     * statement.
     */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun list(
        seenBy: String?,
        asked: TicketsAsked,
        after: Long?,
        rows: Int,
    ): List<HeldTicket> {
        val isAsked =
            listOfNotNull(
                "true",
                asked.project?.let { "tickets.project_id = :project" },
                asked.state?.let { "tickets.state = :state" },
                asked.titleHolds?.let { "(tickets.title ilike :titleHolds or tickets.number = :orNumber)" },
                after?.let { "tickets.number < :after" },
            ).joinToString(" and ")
        return database
            .projectsSeenBy("$SELECT_TICKETS where $isAsked", seenBy, "order by tickets.number desc limit :rows")
            .param("rows", rows)
            .paramWhereGiven("project", asked.project)
            .paramWhereGiven("state", asked.state?.text)
            .paramWhereGiven("titleHolds", asked.titleHolds?.let(::holding))
            // No ticket has the number 0, which stands where no number is asked for beside a title.
            .paramWhereGiven("orNumber", asked.titleHolds?.let { asked.orNumber ?: 0L })
            .paramWhereGiven("after", after)
            .query { row, _ -> heldTicket(row) }
            .list()
    }

    /**
     * The ticket with this number. Null where there is none, and where its project does not name `seenBy`: the two are
     * not told apart, and both are answered 404 ([TicketRefusal.NO_SUCH_TICKET]).
     */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun find(
        number: Long,
        seenBy: String?,
    ): OpenedTicket? =
        database
            .projectsSeenBy(
                """
                select $LISTED_COLUMNS, tickets.description, tickets.made_by, tickets.made_at, tickets.version
                $FROM_LISTED_TICKETS where tickets.number = :number
                """.trimIndent(),
                seenBy,
            ).param("number", number)
            .query { row, _ ->
                OpenedTicket(
                    listed = heldTicket(row),
                    description = row.getString("description"),
                    madeBy = row.getString("made_by"),
                    madeAt = instantIn(row, "made_at"),
                    version = row.getInt("version"),
                )
            }.optional()
            .orElse(null)

    /**
     * The words of the ticket with this number for the linked checkout `checkout`. Null where there is no such ticket,
     * where its project does not list the checkout's repository now, and where the checkout was revoked: they are not
     * told apart, and are answered 404 ([TicketRefusal.NO_SUCH_TICKET]).
     */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun wordsFor(
        number: Long,
        checkout: String,
    ): TicketWords? =
        database
            .sql(
                """
                select tickets.title, tickets.description
                from tickets
                join project_repositories on project_repositories.project_id = tickets.project_id
                join checkouts on checkouts.repository = project_repositories.repository
                where tickets.number = :number and checkouts.id = :checkout and checkouts.revoked_at is null
                """.trimIndent(),
            ).param("number", number)
            .param("checkout", checkout)
            .query { row, _ -> TicketWords(row.getString("title"), row.getString("description")) }
            .optional()
            .orElse(null)

    /**
     * Gives the ticket this title, description and state, and raises its version by one, where it is at `version`. Of
     * two changes made at once from one version, one finds it at another. Null is answered 204;
     * [TicketRefusal.NO_SUCH_TICKET] 404; [TicketRefusal.CHANGED_MEANWHILE] 409.
     */
    fun change(
        number: Long,
        version: Int,
        title: String,
        description: String,
        state: TicketState,
        by: Caller,
    ): TicketRefusal? {
        val changed =
            database
                .projectsSeenBy(
                    """
                    update tickets
                    set title = :title, description = :description, state = :state, version = tickets.version + 1, changed_at = :now
                    from projects
                    where projects.id = tickets.project_id and tickets.number = :number and tickets.version = :version
                    """.trimIndent(),
                    by.seenBy,
                ).param("title", title)
                .param("description", description)
                .param("state", state.text)
                .param("now", stored(clock.now()))
                .param("number", number)
                .param("version", version)
                .update()
        if (changed == 0) return if (isGivenTo(by.seenBy, number)) TicketRefusal.CHANGED_MEANWHILE else TicketRefusal.NO_SUCH_TICKET
        useRecord.add(by.who, UseKind.TICKET_CHANGED, keyOf(number))
        return null
    }

    /**
     * Gives the ticket this state alone, whatever version it is at, and raises its version by one, so that a change
     * made from an earlier reading finds it at another and does not put the old state back. A ticket that is in the
     * state already is left as it is, and nothing is recorded. Null is answered 204; [TicketRefusal.NO_SUCH_TICKET] 404.
     */
    fun setState(
        number: Long,
        state: TicketState,
        by: Caller,
    ): TicketRefusal? {
        val changed =
            database
                .projectsSeenBy(
                    """
                    update tickets set state = :state, version = tickets.version + 1, changed_at = :now
                    from projects
                    where projects.id = tickets.project_id and tickets.number = :number and tickets.state <> :state
                    """.trimIndent(),
                    by.seenBy,
                ).param("state", state.text)
                .param("now", stored(clock.now()))
                .param("number", number)
                .update()
        if (changed == 0) return if (isGivenTo(by.seenBy, number)) null else TicketRefusal.NO_SUCH_TICKET
        useRecord.add(by.who, UseKind.TICKET_CHANGED, keyOf(number))
        return null
    }

    /**
     * Gives the ticket to the person with the email address `email`, in lower case, whom its project names, or to
     * nobody where it is null. The ticket's version, and when it was last changed, stay as they are. Null is answered
     * 204; [TicketRefusal.NO_SUCH_TICKET] 404; [TicketRefusal.NOT_IN_THE_PROJECT] 409.
     */
    fun assign(
        number: Long,
        email: String?,
        by: Caller,
    ): TicketRefusal? {
        val assigned =
            database
                .projectsSeenBy(
                    """
                    update tickets set assignee = :email
                    from projects
                    where projects.id = tickets.project_id and tickets.number = :number and (
                      cast(:email as text) is null or exists (
                        select 1 from project_people
                        where project_people.project_id = tickets.project_id and project_people.email = :email
                      )
                    )
                    """.trimIndent(),
                    by.seenBy,
                ).param("email", email, Types.VARCHAR)
                .param("number", number)
                .update()
        if (assigned == 0) return if (isGivenTo(by.seenBy, number)) TicketRefusal.NOT_IN_THE_PROJECT else TicketRefusal.NO_SUCH_TICKET
        useRecord.add(by.who, UseKind.TICKET_ASSIGNED, keyOf(number))
        return null
    }

    /**
     * Deletes the ticket, and with it that its runs were on it: the runs and their records stay. Its number is given to
     * no later ticket. Null is answered 204; [TicketRefusal.NO_SUCH_TICKET] 404.
     */
    fun delete(
        number: Long,
        by: Caller,
    ): TicketRefusal? {
        // Against a run that is being added: its row would name a ticket that is gone.
        if (lock(number, by.seenBy, AGAINST_EVERY_USE) == null) return TicketRefusal.NO_SUCH_TICKET
        database.sql("delete from ticket_runs where ticket_number = :number").param("number", number).update()
        database.sql("delete from tickets where number = :number").param("number", number).update()
        useRecord.add(by.who, UseKind.TICKET_DELETED, keyOf(number))
        return null
    }

    /**
     * Puts the run `run` of the checkout `checkout` on the ticket. Null is answered 204; [TicketRefusal.NO_SUCH_TICKET]
     * and [TicketRefusal.NO_SUCH_RUN] 404; [TicketRefusal.RUN_ON_THE_TICKET] and [TicketRefusal.TOO_MANY_RUNS] 409.
     */
    fun addRun(
        number: Long,
        checkout: String,
        run: String,
        by: Caller,
    ): TicketRefusal? = add(number, checkout, run, by.seenBy, by.who)

    /**
     * Puts the run `run` of the checkout `checkout`, which is held, on the ticket it named when it started, for nobody:
     * the row in the record of use names no person. Call it within the transaction that first keeps the run; what it
     * adds is kept only if that is. It never throws for a ticket or a run it does not take: null where the run was
     * added, and otherwise why it was not, as [addRun] gives it, which is no reason to refuse the run's record. A
     * ticket that is open when its run is added is in progress from then on, at the next version, which the record of
     * use holds as a change nobody made; one in any other state stays in it.
     */
    fun addNamed(
        number: Long,
        checkout: String,
        run: String,
    ): TicketRefusal? {
        add(number, checkout, run, seenBy = null, who = null)?.let { return it }
        // The ticket's row is locked since the run was added, so no other change of it is lost here.
        val begun =
            database
                .sql(
                    """
                    update tickets set state = :begun, version = version + 1, changed_at = :now
                    where number = :number and state = :open
                    """.trimIndent(),
                ).param("begun", TicketState.IN_PROGRESS.text)
                .param("now", stored(clock.now()))
                .param("number", number)
                .param("open", TicketState.OPEN.text)
                .update()
        if (begun == 1) useRecord.add(null, UseKind.TICKET_CHANGED, keyOf(number))
        return null
    }

    /**
     * Takes the run `run` of the checkout `checkout` off the ticket; the run and its record stay. Taking off a run that
     * is not on the ticket changes nothing, and is recorded as nothing. Null is answered 204;
     * [TicketRefusal.NO_SUCH_TICKET] 404.
     */
    fun removeRun(
        number: Long,
        checkout: String,
        run: String,
        by: Caller,
    ): TicketRefusal? {
        val removed =
            database
                .projectsSeenBy(
                    """
                    delete from ticket_runs
                    using tickets join projects on projects.id = tickets.project_id
                    where tickets.number = ticket_runs.ticket_number and ticket_runs.ticket_number = :number
                      and ticket_runs.checkout_id = :checkout and ticket_runs.run_id = :run
                    """.trimIndent(),
                    by.seenBy,
                ).param("number", number)
                .param("checkout", checkout)
                .param("run", run)
                .update()
        if (removed == 0) return if (isGivenTo(by.seenBy, number)) null else TicketRefusal.NO_SUCH_TICKET
        useRecord.add(by.who, UseKind.TICKET_RUN_REMOVED, aboutRun(number, checkout, run))
        return null
    }

    /**
     * The runs on the ticket whose checkout's repository the ticket's project lists now, the most recently received
     * first: the [MOST_RUNS] most recently received, where a repository that left the project and came back brings
     * more. Null where there is no such ticket for `seenBy`, which is answered 404
     * ([TicketRefusal.NO_SUCH_TICKET]).
     */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ, timeout = STORAGE_SECONDS)
    fun runsOf(
        number: Long,
        seenBy: String?,
    ): List<HeldRunOfCheckout>? =
        runsWhereGiven(
            number,
            seenBy,
            MOST_RUNS,
            """
            select $RUN_OF_CHECKOUT_COLUMNS
            from ticket_runs
            join runs on runs.checkout_id = ticket_runs.checkout_id and runs.id = ticket_runs.run_id
            join checkouts on checkouts.id = runs.checkout_id
            join tickets on tickets.number = ticket_runs.ticket_number
            join project_repositories on project_repositories.project_id = tickets.project_id
              and project_repositories.repository = checkouts.repository
            where ticket_runs.ticket_number = :number
            """.trimIndent(),
        )

    /**
     * The [ADDABLE_RUNS] most recently received runs of the ticket's project that are not on the ticket, the most
     * recently received first: as many as that of each checkout of a repository the project lists, through
     * `runs_by_time`, and of those the newest. Null where there is no such ticket for `seenBy`, which is answered 404
     * ([TicketRefusal.NO_SUCH_TICKET]).
     */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ, timeout = STORAGE_SECONDS)
    fun addableRuns(
        number: Long,
        seenBy: String?,
    ): List<HeldRunOfCheckout>? =
        runsWhereGiven(
            number,
            seenBy,
            ADDABLE_RUNS,
            // A run on the ticket is left out before a checkout's newest are taken, or it would take the place of one that can be added.
            """
            select $RUN_OF_CHECKOUT_COLUMNS
            from tickets
            join project_repositories on project_repositories.project_id = tickets.project_id
            join checkouts on checkouts.repository = project_repositories.repository
            cross join lateral (
              select * from runs held
              where held.checkout_id = checkouts.id and not exists (
                select 1 from ticket_runs
                where ticket_runs.ticket_number = tickets.number and ticket_runs.checkout_id = held.checkout_id
                  and ticket_runs.run_id = held.id
              )
              order by held.received_at desc, held.id desc limit :most
            ) runs
            where tickets.number = :number
            """.trimIndent(),
        )

    /**
     * The tickets the run `run` of the checkout `checkout` is on that `seenBy` is given, the lowest number first: those
     * of the project that lists the checkout's repository now, which holds at most [MOST_TICKETS].
     */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun ticketsOf(
        checkout: String,
        run: String,
        seenBy: String?,
    ): List<TicketOfRun> =
        database
            .projectsSeenBy(
                """
                select tickets.number, tickets.title
                from ticket_runs
                join tickets on tickets.number = ticket_runs.ticket_number
                join projects on projects.id = tickets.project_id
                join checkouts on checkouts.id = ticket_runs.checkout_id
                join project_repositories on project_repositories.project_id = tickets.project_id
                  and project_repositories.repository = checkouts.repository
                where ticket_runs.checkout_id = :checkout and ticket_runs.run_id = :run
                """.trimIndent(),
                seenBy,
                "order by tickets.number limit :most",
            ).param("checkout", checkout)
            .param("run", run)
            .param("most", MOST_TICKETS)
            .query { row, _ -> TicketOfRun(row.getLong("number"), row.getString("title")) }
            .list()

    /**
     * What the record of use says of the ticket, the newest row first, and no more rows than [UseRecord.ofTicket]
     * reads. Null where there is no such ticket for `seenBy`, which is answered 404 ([TicketRefusal.NO_SUCH_TICKET]).
     */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun activityOf(
        number: Long,
        seenBy: String?,
    ): List<UsedRow>? = if (isGivenTo(seenBy, number)) useRecord.ofTicket(keyOf(number)) else null

    /**
     * Puts a run on a ticket `seenBy` is given, recorded as done by `who`. The ticket's row is locked first, so that
     * its runs are added one after the other and what is counted still holds when the run is written. A run of a
     * repository the ticket's project lists no longer does not count against the [MOST_RUNS].
     */
    private fun add(
        number: Long,
        checkout: String,
        run: String,
        seenBy: String?,
        who: String?,
    ): TicketRefusal? {
        val project = lock(number, seenBy, AGAINST_OTHER_CHANGES) ?: return TicketRefusal.NO_SUCH_TICKET
        val standing =
            database
                .sql(
                    """
                    select
                      exists (
                        select 1 from runs
                        join checkouts on checkouts.id = runs.checkout_id
                        join project_repositories on project_repositories.repository = checkouts.repository
                        where runs.checkout_id = :checkout and runs.id = :run and project_repositories.project_id = :project
                      ) as of_the_project,
                      exists (
                        select 1 from ticket_runs
                        where ticket_number = :number and checkout_id = :checkout and run_id = :run
                      ) as on_the_ticket,
                      (
                        select count(*) from ticket_runs
                        join checkouts on checkouts.id = ticket_runs.checkout_id
                        join project_repositories on project_repositories.repository = checkouts.repository
                        where ticket_runs.ticket_number = :number and project_repositories.project_id = :project
                      ) as shown
                    """.trimIndent(),
                ).param("checkout", checkout)
                .param("run", run)
                .param("project", project)
                .param("number", number)
                .query { row, _ -> RunStanding(row.getBoolean("of_the_project"), row.getBoolean("on_the_ticket"), row.getInt("shown")) }
                .single()
        if (!standing.isOfTheProject) return TicketRefusal.NO_SUCH_RUN
        if (standing.isOnTheTicket) return TicketRefusal.RUN_ON_THE_TICKET
        if (standing.shown >= MOST_RUNS) return TicketRefusal.TOO_MANY_RUNS
        database
            .sql("insert into ticket_runs (ticket_number, checkout_id, run_id, added_at) values (:number, :checkout, :run, :now)")
            .param("number", number)
            .param("checkout", checkout)
            .param("run", run)
            .param("now", stored(clock.now()))
            .update()
        useRecord.add(who, UseKind.TICKET_RUN_ADDED, aboutRun(number, checkout, run))
        return null
    }

    /**
     * At most `most` of the runs `select` reads for the ticket, the most recently received first. `select` selects the
     * [RUN_OF_CHECKOUT_COLUMNS], ends in a condition, and may bind `most` too. Null where there is no such ticket for
     * `seenBy`.
     */
    private fun runsWhereGiven(
        number: Long,
        seenBy: String?,
        most: Int,
        select: String,
    ): List<HeldRunOfCheckout>? {
        if (!isGivenTo(seenBy, number)) return null
        return database
            .sql("$select order by $NEWEST_RUN_FIRST limit :most")
            .param("number", number)
            .param("most", most)
            .query { row, _ -> heldRunOfCheckout(row) }
            .list()
    }

    /**
     * Locks the row of a ticket `seenBy` is given to the end of the transaction, as `strength` says, and gives the id
     * of its project. Null where there is no such ticket for them.
     */
    private fun lock(
        number: Long,
        seenBy: String?,
        strength: String,
    ): String? =
        database
            .projectsSeenBy("select tickets.project_id $FROM_TICKETS where tickets.number = :number", seenBy, strength)
            .param("number", number)
            .query { row, _ -> row.getString("project_id") }
            .optional()
            .orElse(null)

    /** Whether the ticket with this number is, and is of a project that names `seenBy`. */
    private fun isGivenTo(
        seenBy: String?,
        number: Long,
    ): Boolean =
        database
            .projectsSeenBy("select tickets.number $FROM_TICKETS where tickets.number = :number", seenBy)
            .param("number", number)
            .query { row, _ -> row.getLong("number") }
            .optional()
            .isPresent
}

/**
 * How a run to add stands to a ticket: whether the ticket's project lists its repository, whether it is on, and how many
 * runs on the ticket are of a repository its project lists now, which are those [TicketStore.runsOf] reads.
 */
private class RunStanding(
    val isOfTheProject: Boolean,
    val isOnTheTicket: Boolean,
    val shown: Int,
)

/** Locks of a ticket's row. The first makes every other use of the row wait, the adding of a run to it too. */
private const val AGAINST_EVERY_USE = "for update of tickets"
private const val AGAINST_OTHER_CHANGES = "for no key update of tickets"

private const val FROM_TICKETS = "from tickets join projects on projects.id = tickets.project_id"

/** Whether the project of the row of `tickets` names its assignee now; false where it has none. */
private const val ASSIGNEE_IN_PROJECT =
    """exists (
        select 1 from project_people
        where project_people.project_id = tickets.project_id and project_people.email = tickets.assignee
    )"""

/** The order runs are given in, of a table named `runs`: the most recently received first, and of those received together one order always. */
private const val NEWEST_RUN_FIRST = "runs.received_at desc, runs.checkout_id desc, runs.id desc"

/**
 * The tickets with their projects, and beside each row of `tickets` its latest run as `latest_run`, all of whose
 * columns are null where it has none: the first of the runs [TicketStore.runsOf] gives.
 */
private const val FROM_LISTED_TICKETS =
    """$FROM_TICKETS
    left join lateral (
      select $RUN_OF_CHECKOUT_COLUMNS
      from ticket_runs
      join runs on runs.checkout_id = ticket_runs.checkout_id and runs.id = ticket_runs.run_id
      join checkouts on checkouts.id = runs.checkout_id
      join project_repositories on project_repositories.project_id = tickets.project_id
        and project_repositories.repository = checkouts.repository
      where ticket_runs.ticket_number = tickets.number
      order by $NEWEST_RUN_FIRST limit 1
    ) latest_run on true"""

/** What a statement that reads [FROM_LISTED_TICKETS] selects to give a ticket, to be read by [heldTicket]. */
private const val LISTED_COLUMNS =
    "tickets.number, tickets.title, tickets.state, tickets.assignee, $ASSIGNEE_IN_PROJECT as assignee_in_project, " +
        "tickets.changed_at, projects.id as project_id, projects.name as project_name, " +
        "latest_run.checkout as run_checkout, latest_run.repository as run_repository, latest_run.id as run_id, " +
        "latest_run.loop as run_loop, latest_run.state as run_state, latest_run.level as run_level, latest_run.mark as run_mark, " +
        "latest_run.received_at as run_received_at, latest_run.checked_at as run_checked_at"

private const val SELECT_TICKETS = "select $LISTED_COLUMNS $FROM_LISTED_TICKETS"

private fun heldTicket(row: ResultSet) =
    HeldTicket(
        number = row.getLong("number"),
        title = row.getString("title"),
        state = row.getString("state"),
        assignee = row.getString("assignee"),
        assigneeInProject = row.getBoolean("assignee_in_project"),
        project = TicketProject(row.getString("project_id"), row.getString("project_name")),
        changedAt = instantIn(row, "changed_at"),
        latestRun = latestRunIn(row),
    )

/** The latest run of the ticket a row of the [LISTED_COLUMNS] holds; null where it has none. */
private fun latestRunIn(row: ResultSet): HeldRunOfCheckout? {
    val id = row.getString("run_id") ?: return null
    return HeldRunOfCheckout(
        checkout = row.getString("run_checkout"),
        repository = row.getString("run_repository"),
        run =
            HeldRun(
                id = id,
                loop = row.getString("run_loop"),
                state = row.getString("run_state"),
                level = row.getString("run_level"),
                mark = row.getString("run_mark"),
                receivedAt = instantIn(row, "run_received_at"),
                checkedAt = instantIn(row, "run_checked_at"),
            ),
    )
}

/** The character that makes the one after it stand for itself in what `like` is given, where the statement names no other. */
private const val LIKE_ESCAPE = "\\"

/** What `like` is given to find the texts that hold `text` as it is written: none of its characters stands for another. */
private fun holding(text: String): String =
    "%" + text.replace(LIKE_ESCAPE, LIKE_ESCAPE + LIKE_ESCAPE).replace("%", "$LIKE_ESCAPE%").replace("_", "${LIKE_ESCAPE}_") + "%"

/** `value` bound to the parameter `name`, where there is one. */
private fun JdbcClient.StatementSpec.paramWhereGiven(
    name: String,
    value: Any?,
): JdbcClient.StatementSpec = if (value == null) this else param(name, value)

/** What the record of use says of a run put on a ticket, or taken off it. */
private fun aboutRun(
    number: Long,
    checkout: String,
    run: String,
): String = "${keyOf(number)}${AFTER_THE_KEY}run $run of checkout $checkout"
