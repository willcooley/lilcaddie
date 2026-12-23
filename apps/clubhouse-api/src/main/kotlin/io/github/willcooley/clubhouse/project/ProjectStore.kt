package io.github.willcooley.clubhouse.project

import io.github.willcooley.clubhouse.access.UseKind
import io.github.willcooley.clubhouse.access.UseRecord
import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.run.ESCALATED
import io.github.willcooley.clubhouse.run.FAILED
import io.github.willcooley.clubhouse.run.NOT_VERIFIED
import io.github.willcooley.clubhouse.time.STORAGE_SECONDS
import io.github.willcooley.clubhouse.time.WRITTEN_TIME
import io.github.willcooley.clubhouse.time.instantIn
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet

const val LONGEST_PROJECT_NAME = 100

private const val MOST_PROJECTS = 200
private const val MOST_REPOSITORIES = 200
private const val MOST_PEOPLE = 500

val NO_SUCH_PROJECT = Refusal(HttpStatus.NOT_FOUND, "No project is held under this id.")

private val NAME_TAKEN =
    Refusal(HttpStatus.CONFLICT, "A project has this name already. No project was made: choose another name.")

private val TOO_MANY_PROJECTS =
    Refusal(HttpStatus.CONFLICT, "The server keeps at most $MOST_PROJECTS projects, and has them. No project was made.")

private val REPOSITORY_TAKEN =
    Refusal(
        HttpStatus.CONFLICT,
        "A project lists this repository already. Nothing was changed: remove it from that project first.",
    )

private val TOO_MANY_REPOSITORIES =
    Refusal(
        HttpStatus.BAD_REQUEST,
        "A project lists at most $MOST_REPOSITORIES repositories, and this one does. Nothing was changed.",
    )

private val PERSON_NAMED =
    Refusal(HttpStatus.CONFLICT, "This project names this person already. Nothing was changed.")

private val TOO_MANY_PEOPLE =
    Refusal(HttpStatus.BAD_REQUEST, "A project names at most $MOST_PEOPLE people, and this one does. Nothing was changed.")

/** How many of the runs of a project's repositories' checkouts it gives, the most recently received. */
private const val LATEST_RUNS = 5

/** Why a project needs attention, in the order a project gives them: [holds] of the latest run of one of its checkouts. */
private enum class Attention(
    val words: String,
    val holds: (LatestRunState) -> Boolean,
) {
    WAITING_FOR_A_PERSON("a run is waiting for a person", { it.state == ESCALATED }),
    A_RUN_FAILED("a run failed", { it.state == FAILED }),
    COULD_NOT_BE_VERIFIED("a run could not be verified", { it.mark == NOT_VERIFIED }),
}

/** The state and mark of the latest run of a checkout. */
private data class LatestRunState(
    val state: String,
    val mark: String,
)

/** A run of a checkout of a project's repositories, as a checkout's runs list gives it, with its checkout and repository. */
data class ProjectRun(
    val checkout: String,
    val repository: String,
    val id: String,
    val loop: String,
    val state: String,
    val mark: String,
    val receivedAt: String,
    val checkedAt: String,
)

/**
 * One project: its repositories by name and its people by email address, each list in order; its [LATEST_RUNS] most
 * recently received runs, newest first; and why it needs attention, from the latest run of each checkout.
 */
data class ProjectView(
    val id: String,
    val name: String,
    val repositories: List<String>,
    val people: List<String>,
    val latestRuns: List<ProjectRun>,
    val attention: List<String>,
)

/**
 * The projects, the repositories each lists and the people each names. A change gives null where it was made, and
 * otherwise why it was not, with nothing changed. One that was made has its row in the record of use, kept with it or
 * not at all. Every change first locks the projects against other changes, so that what it counts is still so when
 * it writes. A read is for the person with the email address `seenBy`, who is given only the projects that name them,
 * and for everyone where it is null.
 */
@Repository
@Transactional(timeout = STORAGE_SECONDS)
class ProjectStore(
    private val database: JdbcClient,
    private val useRecord: UseRecord,
) {
    /** Makes a project under `id`, which no project has. */
    fun make(
        id: String,
        name: String,
        who: String,
    ): Refusal? {
        lockAgainstChanges()
        if (holds("select exists (select 1 from projects where name = :name)", "name", name)) return NAME_TAKEN
        if (count("select count(*) from projects") >= MOST_PROJECTS) return TOO_MANY_PROJECTS
        database
            .sql("insert into projects (id, name) values (:id, :name)")
            .param("id", id)
            .param("name", name)
            .update()
        useRecord.add(who, UseKind.PROJECT_MADE, name)
        return null
    }

    /** The projects `seenBy` sees, by name. There are at most [MOST_PROJECTS]. Read in five queries, however many. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ, timeout = STORAGE_SECONDS)
    fun list(seenBy: String?): List<ProjectView> =
        viewsOf(
            idsAndNamesOf(
                database
                    .projectsSeenBy("$SELECT_PROJECTS where true", seenBy, "order by name limit :most")
                    .param("most", MOST_PROJECTS),
            ),
        )

    /** Null where no project has this id, and where it does not name `seenBy`: the two are not told apart. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ, timeout = STORAGE_SECONDS)
    fun find(
        project: String,
        seenBy: String?,
    ): ProjectView? =
        viewsOf(
            idsAndNamesOf(
                database
                    .projectsSeenBy("$SELECT_PROJECTS where id = :project", seenBy)
                    .param("project", project),
            ),
        ).singleOrNull()

    /** The id and name of each project `projects`, a [SELECT_PROJECTS], reads, in its order. */
    private fun idsAndNamesOf(projects: JdbcClient.StatementSpec): List<Pair<String, String>> =
        projects.query { row, _ -> row.getString("id") to row.getString("name") }.list()

    /** Each of `projects`, given by id and name, in their order, with its lists read for all of them at once. */
    private fun viewsOf(projects: List<Pair<String, String>>): List<ProjectView> {
        if (projects.isEmpty()) return emptyList()
        val ids = projects.map { it.first }
        val repositories =
            textsOf(
                """
                select project_id, repository from project_repositories
                where project_id in (:projects) order by repository
                """.trimIndent(),
                ids,
            )
        val people =
            textsOf(
                """
                select project_id, email from project_people
                where project_id in (:projects) order by email
                """.trimIndent(),
                ids,
            )
        val runs = latestRunsOf(ids)
        val states = latestStatesOf(ids)
        return projects.map { (id, name) ->
            val stated = states[id].orEmpty()
            ProjectView(
                id,
                name,
                repositories[id].orEmpty(),
                people[id].orEmpty(),
                runs[id].orEmpty(),
                Attention.entries.filter { reason -> stated.any(reason.holds) }.map { it.words },
            )
        }
    }

    /** The second column of `question`'s rows, in their order, by the project id in the first. */
    private fun textsOf(
        question: String,
        projects: List<String>,
    ): Map<String, List<String>> =
        database
            .sql(question)
            .param("projects", projects)
            .query { row, _ -> row.getString(1) to row.getString(2) }
            .list()
            .groupBy({ it.first }, { it.second })

    /**
     * The [LATEST_RUNS] most recently received runs of each project's repositories' checkouts, newest first, by project:
     * as many as that of each checkout, through `runs_by_time`, and of those the newest.
     */
    private fun latestRunsOf(projects: List<String>): Map<String, List<ProjectRun>> =
        database
            .sql(
                """
                select projects.id as project, latest.checkout_id, latest.repository, latest.id, latest.loop, latest.state,
                  latest.mark, latest.received_at, latest.checked_at
                from projects
                cross join lateral (
                  select run.*, checkouts.repository
                  from project_repositories
                  join checkouts on checkouts.repository = project_repositories.repository
                  cross join lateral (
                    select checkout_id, id, loop, state, mark, received_at, checked_at from runs
                    where runs.checkout_id = checkouts.id
                    order by received_at desc, id desc limit :latest
                  ) run
                  where project_repositories.project_id = projects.id
                  order by run.received_at desc, run.checkout_id desc, run.id desc limit :latest
                ) latest
                where projects.id in (:projects)
                order by projects.id, latest.received_at desc, latest.checkout_id desc, latest.id desc
                """.trimIndent(),
            ).param("latest", LATEST_RUNS)
            .param("projects", projects)
            .query { row, _ ->
                row.getString("project") to
                    ProjectRun(
                        checkout = row.getString("checkout_id"),
                        repository = row.getString("repository"),
                        id = row.getString("id"),
                        loop = row.getString("loop"),
                        state = row.getString("state"),
                        mark = row.getString("mark"),
                        receivedAt = writtenTimeIn(row, "received_at"),
                        checkedAt = writtenTimeIn(row, "checked_at"),
                    )
            }.list()
            .groupBy({ it.first }, { it.second })

    /** Each state and mark the latest run of a checkout of each project's repositories has, once, by project. */
    private fun latestStatesOf(projects: List<String>): Map<String, List<LatestRunState>> =
        database
            .sql(
                """
                select distinct project_repositories.project_id, latest.state, latest.mark
                from project_repositories
                join checkouts on checkouts.repository = project_repositories.repository
                cross join lateral (
                  select state, mark from runs where runs.checkout_id = checkouts.id
                  order by received_at desc, id desc limit 1
                ) latest
                where project_repositories.project_id in (:projects)
                """.trimIndent(),
            ).param("projects", projects)
            .query { row, _ -> row.getString("project_id") to LatestRunState(row.getString("state"), row.getString("mark")) }
            .list()
            .groupBy({ it.first }, { it.second })

    fun addRepository(
        project: String,
        repository: String,
        who: String,
    ): Refusal? {
        lockAgainstChanges()
        val name = nameOf(project) ?: return NO_SUCH_PROJECT
        val isListed =
            holds("select exists (select 1 from project_repositories where repository = :repository)", "repository", repository)
        if (isListed) return REPOSITORY_TAKEN
        val listed = count("select count(*) from project_repositories where project_id = :project", project)
        if (listed >= MOST_REPOSITORIES) return TOO_MANY_REPOSITORIES
        database
            .sql("insert into project_repositories (repository, project_id) values (:repository, :project)")
            .param("repository", repository)
            .param("project", project)
            .update()
        useRecord.add(who, UseKind.REPOSITORY_ADDED, about(repository, name))
        return null
    }

    /** Removing a repository the project does not list changes nothing, and is recorded as nothing. */
    fun removeRepository(
        project: String,
        repository: String,
        who: String,
    ): Refusal? {
        lockAgainstChanges()
        val name = nameOf(project) ?: return NO_SUCH_PROJECT
        val removed =
            database
                .sql("delete from project_repositories where project_id = :project and repository = :repository")
                .param("project", project)
                .param("repository", repository)
                .update()
        if (removed > 0) useRecord.add(who, UseKind.REPOSITORY_REMOVED, about(repository, name))
        return null
    }

    /** `email` is in lower case. */
    fun addPerson(
        project: String,
        email: String,
        who: String,
    ): Refusal? {
        lockAgainstChanges()
        val name = nameOf(project) ?: return NO_SUCH_PROJECT
        val isNamed =
            database
                .sql("select exists (select 1 from project_people where project_id = :project and email = :email)")
                .param("project", project)
                .param("email", email)
                .query(Boolean::class.java)
                .single()
        if (isNamed) return PERSON_NAMED
        val named = count("select count(*) from project_people where project_id = :project", project)
        if (named >= MOST_PEOPLE) return TOO_MANY_PEOPLE
        database
            .sql("insert into project_people (project_id, email) values (:project, :email)")
            .param("project", project)
            .param("email", email)
            .update()
        useRecord.add(who, UseKind.PERSON_ADDED, about(email, name))
        return null
    }

    /** `email` is in lower case. Removing a person the project does not name changes nothing, and is recorded as nothing. */
    fun removePerson(
        project: String,
        email: String,
        who: String,
    ): Refusal? {
        lockAgainstChanges()
        val name = nameOf(project) ?: return NO_SUCH_PROJECT
        val removed =
            database
                .sql("delete from project_people where project_id = :project and email = :email")
                .param("project", project)
                .param("email", email)
                .update()
        if (removed > 0) useRecord.add(who, UseKind.PERSON_REMOVED, about(email, name))
        return null
    }

    /** Held until the transaction ends. Reading goes on meanwhile; every other change waits here. */
    private fun lockAgainstChanges() {
        database.sql("lock table projects in share row exclusive mode").update()
    }

    private fun nameOf(project: String): String? =
        database
            .sql("select name from projects where id = :project")
            .param("project", project)
            .query(String::class.java)
            .optional()
            .orElse(null)

    private fun holds(
        question: String,
        parameter: String,
        value: String,
    ): Boolean = database.sql(question).param(parameter, value).query(Boolean::class.java).single()

    private fun count(
        question: String,
        project: String? = null,
    ): Int {
        val asked = database.sql(question)
        return (if (project == null) asked else asked.param("project", project)).query(Int::class.java).single()
    }
}

private const val SELECT_PROJECTS = "select id, name from projects"

private fun writtenTimeIn(
    row: ResultSet,
    column: String,
): String = WRITTEN_TIME.format(instantIn(row, column))

/** What the record of use says a repository or a person was added to, or removed from. */
private fun about(
    listed: String,
    projectName: String,
): String = "$listed, project $projectName"
