package io.github.willcooley.clubhouse.testing

import java.time.Duration

/** Far longer than a request takes to come to wait for room. */
val LONGEST_TO_COME_TO_WAIT: Duration = Duration.ofSeconds(30)

/** A request waiting for room for a while, or one that has ended. */
val WAITING_OR_ENDED: Set<Thread.State> = setOf(Thread.State.TIMED_WAITING, Thread.State.TERMINATED)
