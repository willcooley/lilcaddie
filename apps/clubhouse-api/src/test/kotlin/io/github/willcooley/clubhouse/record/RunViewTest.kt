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
    private fun phasesOf(events: List<MadeEvent>): List<Pair<String, List<Pair<String, Boolean>>>> =
        runPhases(readRecord(TestCheckout().seal(madeRecord("results", events, "active")).toByteArray()))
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
    fun `shows a phase that was not judged without checks`() {
        // Arrange
        val events = eventsOfRun().take(2)

        // Act
        val phases = phasesOf(events)

        // Assert
        assertEquals(listOf("build" to emptyList<Pair<String, Boolean>>()), phases)
    }
}
