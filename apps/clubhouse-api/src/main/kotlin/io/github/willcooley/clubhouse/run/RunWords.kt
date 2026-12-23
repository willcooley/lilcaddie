package io.github.willcooley.clubhouse.run

/** The state of a run under way, as stored and as lilcaddie gives it. */
const val ACTIVE = "active"

/** The state of a run waiting for a person, as stored and as lilcaddie gives it. */
const val ESCALATED = "escalated"

/** The state of a run that failed, as stored and as lilcaddie gives it. */
const val FAILED = "failed"

/** The states a run can be in, as stored and as lilcaddie gives them. */
val RUN_STATES = listOf(ACTIVE, "paused", ESCALATED, "completed", FAILED, "aborted")

/** The mark of a run whose record could not be verified, as the server stores and gives it. */
const val NOT_VERIFIED = "not verified"
