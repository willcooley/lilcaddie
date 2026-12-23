package io.github.willcooley.clubhouse.project

import org.springframework.jdbc.core.simple.JdbcClient

/** Read with every lookup, so that a person taken out of a project is left out from the next one on. */
private const val IS_THEIRS = "project_people.email = :seenBy"

/** Read with every lookup, so that a person or a repository taken out of a project is left out from the next one on. */
private const val IN_A_PROJECT_OF_THEIRS =
    """exists (
        select 1 from project_repositories
        join project_people on project_people.project_id = project_repositories.project_id
        where project_repositories.repository = checkouts.repository and $IS_THEIRS
    )"""

/** The condition that the project in the row of `projects` names the person with the email address `seenBy`. */
private const val NAMES_THEM =
    "exists (select 1 from project_people where project_people.project_id = projects.id and $IS_THEIRS)"

/**
 * `select`, which reads the table `checkouts` by that name and ends in a condition, limited to the checkouts the person
 * with the email address `seenBy` sees where it is not null, with `rest` after. It binds the parameter `seenBy`.
 */
internal fun JdbcClient.checkoutsSeenBy(
    select: String,
    seenBy: String?,
    rest: String = "",
): JdbcClient.StatementSpec = limitedTo(select, IN_A_PROJECT_OF_THEIRS, seenBy, rest)

/**
 * `select`, which reads the table `projects` by that name and ends in a condition, limited to the projects that name
 * the person with the email address `seenBy` where it is not null, with `rest` after. It binds the parameter `seenBy`.
 */
internal fun JdbcClient.projectsSeenBy(
    select: String,
    seenBy: String?,
    rest: String = "",
): JdbcClient.StatementSpec = limitedTo(select, NAMES_THEM, seenBy, rest)

/** The number of projects that name the person with the email address `email`. */
internal fun JdbcClient.numberOfProjectsNaming(email: String): Int =
    sql("select count(*) from project_people where $IS_THEIRS")
        .param("seenBy", email)
        .query(Int::class.java)
        .single()

private fun JdbcClient.limitedTo(
    select: String,
    rule: String,
    seenBy: String?,
    rest: String,
): JdbcClient.StatementSpec =
    if (seenBy == null) {
        sql("$select $rest")
    } else {
        sql("$select and $rule $rest").param("seenBy", seenBy)
    }
