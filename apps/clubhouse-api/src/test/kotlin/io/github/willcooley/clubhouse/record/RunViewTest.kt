package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class RunViewTest {
    /** The name of each phase, with the name of each of its checks and whether it passed. */
    private fun viewsOf(events: List<MadeEvent>): List<PhaseView> =
        runPhases(readRecord(TestCheckout().seal(madeRecord("results", events, "active")).toByteArray()))

    private fun phasesOf(events: List<MadeEvent>): List<Pair<String, List<Pair<String, Boolean>>>> =
        viewsOf(events)
            .map { phase -> phase.name to phase.checks.map { it.name to it.passed } }

    @Test
    fun `gives each phase the result of each check`() {
        // Arrange
        val events = eventsOfRun()

        // Act
        val phases = phasesOf(events)

        // Assert
        assertEquals(listOf("build" to listOf("command:test" to true, "evidence:built" to false)), phases)
    }

    @Test
    fun `shows the latest result of a check judged twice`() {
        // Arrange
        val again = mapOf("phase" to "build", "results" to listOf(mapOf("gate" to "evidence:built", "pass" to true)))
        val events = eventsOfRun().take(3) + MadeEvent(5, "gates.evaluated", again)

        // Act
        val phases = phasesOf(events)

        // Assert
        assertEquals(listOf("build" to listOf("evidence:built" to true)), phases)
    }

    @Test
    fun `says which checks are only observed and which could not be judged`() {
        // Arrange
        val results =
            listOf(
                mapOf("gate" to "lint", "pass" to false, "enforced" to false, "evaluated" to true),
                mapOf("gate" to "standards", "pass" to false, "enforced" to true, "evaluated" to false),
            )
        val events =
            eventsOfRun().take(3) +
                MadeEvent(5, "gates.evaluated", mapOf("phase" to "build", "results" to results))

        // Act
        val phases = viewsOf(events)

        // Assert
        val observed = CheckView("lint", passed = false, required = false)
        val unjudged = CheckView("standards", passed = false, required = true, evaluated = false)
        assertEquals(listOf(PhaseView("build", listOf(observed, unjudged))), phases)
    }

    @Test
    fun `shows a phase that was not judged without checks`() {
        // Arrange
        val events = eventsOfRun().take(2)

        // Act
        val phases = phasesOf(events)

        // Assert
        assertEquals(listOf("build" to emptyList<Pair<String, Boolean>>()), phases)
    }
}
