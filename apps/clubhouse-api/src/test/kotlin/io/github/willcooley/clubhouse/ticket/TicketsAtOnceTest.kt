package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.atOnce
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.runsIn
import io.github.willcooley.clubhouse.time.STORAGE_SECONDS
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import java.time.Duration
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import javax.sql.DataSource

/**
 * How long the requests of a test are given to come to wait behind a row the test holds. They need a moment; it is
 * half of what the server gives a transaction of its own ([STORAGE_SECONDS]), so that a request that came to wait is
 * not ended by the server before the test gives up on the next.
 */
private val TO_COME_TO_WAIT: Duration = Duration.ofSeconds(STORAGE_SECONDS / 2L)

private const val BETWEEN_LOOKS_MILLIS = 10L

/** Several requests about tickets under way in the same moment. */
class TicketsAtOnceTest : CompanyServerTest() {
    @Autowired lateinit var source: DataSource

    /**
     * How many of the server's uses of the storage wait, for a lock, behind the test's own transaction, whose
     * connection the storage knows as [holder]: those that wait for what it holds, and those that wait for one of
     * these. Whatever else waits in the storage for another reason is not counted.
     */
    private fun waitingBehind(holder: Int): Int =
        database
            .sql(
                """
                with recursive behind (pid) as (
                  select cast(:holder as integer)
                  union
                  select waits.pid from pg_stat_activity waits join behind on behind.pid = any (pg_blocking_pids(waits.pid))
                )
                select count(*) - 1 from behind
                """.trimIndent(),
            ).param("holder", holder)
            .query(Int::class.java)
            .single()

    /**
     * What each of [asked] gives, all of them under way at once. A transaction of the test's own holds the rows [held]
     * selects against every other use, the lock a new row takes on the row it names too. Each of [asked] is begun once
     * the one before it waits for a lock, and the rows are let go once the last one waits. So none of [asked] is over
     * before another began: each either waits its turn for the row, or has read what it decides by and waits to write.
     * Those that wait for the row itself are given it in the order of [asked], which is the order they came to wait in.
     */
    private fun <T> atOnceBehind(
        held: String,
        asked: List<() -> T>,
    ): List<T> =
        Executors.newVirtualThreadPerTaskExecutor().use { threads ->
            val answers =
                source.connection.use { holder ->
                    holder.autoCommit = false
                    try {
                        val known = holder.createStatement().use { asks -> asks.executeQuery("select pg_backend_pid()").use { it.next(); it.getInt(1) } }
                        holder.createStatement().use { it.execute("$held for update") }
                        val deadline = System.nanoTime() + TO_COME_TO_WAIT.toNanos()
                        asked.mapIndexed { index, ask ->
                            val answer = threads.submit(Callable { ask() })
                            while (waitingBehind(known) <= index) {
                                check(System.nanoTime() < deadline) {
                                    "Of ${index + 1} requests under way, only ${waitingBehind(known)} came to wait behind the held row within " +
                                        "${TO_COME_TO_WAIT.toSeconds()} seconds, which is less than the $STORAGE_SECONDS the server gives one of its own."
                                }
                                Thread.sleep(BETWEEN_LOOKS_MILLIS)
                            }
                            answer
                        }
                    } finally {
                        holder.rollback()
                    }
                }
            answers.map { it.get() }
        }

    private fun make(
        project: String,
        title: String,
        session: MockHttpSession,
    ): MockHttpServletResponse = posted("/api/tickets", mapOf("project" to project, "title" to title, "description" to ""), session)

    @Test
    fun `makes one of two tickets asked for at once in a project that holds 4,999, and refuses the other with 409`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        val administrator = administrator()
        val ada = signedInAs(ADA)
        ticketsIn(database, shop, 1..4_999)
        forgetWhatWasUsed()
        val asked =
            listOf(
                { make(shop, "The administrator's", administrator) },
                { make(shop, "Ada's", ada) },
            )

        // Act
        val answers = atOnceBehind("select id from projects where id = '$shop'", asked)

        // Assert
        assertEquals(listOf(200, 409), answers.map { it.status }.sorted())
        assertEquals(json("""{"key":"T-5000"}"""), json(answers.single { it.status == 200 }.contentAsString))
        assertEquals(5_000L, rowsIn("tickets"))
        assertEquals(listOf(5_000L), lastNumber())
        assertEquals(listOf<String?>("ticket-made"), used().map { it[1] })
    }

    @Test
    fun `gives 8 tickets made at once, each in a project of its own, the keys T-1 to T-8, none twice and none left out`() {
        // Arrange
        val administrator = administrator()
        val projects = List(8) { project("Project $it") }
        val counted = lastNumber()

        // Act
        val answers = atOnce(projects.map { project -> { make(project, "Made at once", administrator) } })

        // Assert
        assertEquals(emptyList<Long>(), counted)
        assertEquals(List(8) { 200 }, answers.map { it.status })
        assertEquals(
            (1..8).map { "T-$it" },
            answers.map { json(it.contentAsString).required("key").stringValue() }.sortedBy { it.removePrefix("T-").toInt() },
        )
        assertEquals((1..8).map { it.toString() }, ticketsKept().map { it[0] })
        assertEquals(listOf(8L), lastNumber())
    }

    @Test
    fun `adds one of two runs asked for at once to a ticket that has 199, and refuses the other with 409`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop", "shop-web"), people = listOf(ADA))
        listOf("c_shop" to "shop", "c_web" to "shop-web").forEach { (id, repository) -> checkoutIn(database, id, repository) }
        val administrator = administrator()
        val ada = signedInAs(ADA)
        madeTicket(shop, "Fix the door", administrator)
        runsOnTicketIn(database, ticket = 1, checkout = "c_shop", number = 199)
        runsIn(database, listOf(HeldRunRow("c_web", "shop-web", "r_1", minute(1)), HeldRunRow("c_web", "shop-web", "r_2", minute(2))))
        forgetWhatWasUsed()
        val asked =
            listOf(
                { posted("/api/tickets/T-1/runs", mapOf("checkout" to "c_web", "run" to "r_1"), administrator).status },
                { posted("/api/tickets/T-1/runs", mapOf("checkout" to "c_web", "run" to "r_2"), ada).status },
            )

        // Act
        val statuses = atOnceBehind("select number from tickets where number = 1", asked)

        // Assert
        assertEquals(listOf(204, 409), statuses.sorted())
        assertEquals(200L, rowsIn("ticket_runs"))
        val added = if (statuses[0] == 204) "r_1" else "r_2"
        assertEquals(listOf<String?>(added), database.sql("select run_id from ticket_runs where checkout_id = 'c_web'").query(String::class.java).list())
        assertEquals(listOf<String?>("ticket-run-added"), used().map { it[1] })
    }

    /**
     * The project Shop, which lists `shop` and names Ada, holding T-1, "Fix the door", and the run `r_1` of its
     * checkout `c_shop`, which is on no ticket.
     */
    private fun shopWithATicketAndARun() {
        val shop = project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        checkoutIn(database, "c_shop", "shop")
        madeTicket(shop, "Fix the door", administrator())
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1))))
    }

    @Test
    fun `deletes a ticket with the run that was being added to it when the deletion was asked for, leaving no run on a ticket that is gone`() {
        // Arrange
        shopWithATicketAndARun()
        val administrator = administrator()
        val ada = signedInAs(ADA)
        forgetWhatWasUsed()
        // The run is added first, and the deletion waits for it.
        val asked =
            listOf(
                { posted("/api/tickets/T-1/runs", mapOf("checkout" to "c_shop", "run" to "r_1"), ada).status },
                { posted("/api/tickets/T-1/deletion", null, administrator).status },
            )

        // Act
        val statuses = atOnceBehind("select number from tickets where number = 1", asked)

        // Assert
        assertEquals(listOf(204, 204), statuses)
        assertEquals(listOf(0L, 0L, 1L), listOf("tickets", "ticket_runs", "runs").map(::rowsIn))
        assertEquals(listOf<String?>("ticket-run-added", "ticket-deleted"), used().map { it[1] })
    }

    @Test
    fun `answers 404 for a run added to a ticket that was being deleted when the run was sent, adding it to nothing`() {
        // Arrange
        shopWithATicketAndARun()
        val administrator = administrator()
        val ada = signedInAs(ADA)
        forgetWhatWasUsed()
        // The ticket is deleted first, and the run waits for it.
        val asked =
            listOf(
                { posted("/api/tickets/T-1/deletion", null, administrator).status },
                { posted("/api/tickets/T-1/runs", mapOf("checkout" to "c_shop", "run" to "r_1"), ada).status },
            )

        // Act
        val statuses = atOnceBehind("select number from tickets where number = 1", asked)

        // Assert
        assertEquals(listOf(204, 404), statuses)
        assertEquals(listOf(0L, 0L, 1L), listOf("tickets", "ticket_runs", "runs").map(::rowsIn))
        assertEquals(listOf<String?>("ticket-deleted"), used().map { it[1] })
    }
}
