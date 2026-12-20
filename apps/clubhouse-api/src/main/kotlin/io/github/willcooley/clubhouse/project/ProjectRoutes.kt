package io.github.willcooley.clubhouse.project

import io.github.willcooley.clubhouse.access.Caller
import io.github.willcooley.clubhouse.access.LONGEST_ADDRESS
import io.github.willcooley.clubhouse.access.emailAddressIn
import io.github.willcooley.clubhouse.access.randomText
import io.github.willcooley.clubhouse.http.LONGEST_BODY
import io.github.willcooley.clubhouse.http.LONGEST_NAME
import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.http.bodyOf
import io.github.willcooley.clubhouse.http.isName
import io.github.willcooley.clubhouse.json.textIn
import jakarta.servlet.http.HttpServletRequest
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper

private val NO_PROJECT_NAME = noName(LONGEST_PROJECT_NAME)

private val NO_REPOSITORY_NAME = noName(LONGEST_NAME)

private val NO_ADDRESS =
    Refusal(
        HttpStatus.BAD_REQUEST,
        "Send a JSON object of at most $LONGEST_BODY bytes whose \"email\" is an email address of at most " +
            "$LONGEST_ADDRESS characters: text, one @, text, with no space in it.",
    )

private fun noName(longest: Int) =
    Refusal(
        HttpStatus.BAD_REQUEST,
        "Send a JSON object of at most $LONGEST_BODY bytes whose \"name\" is a name of 1 to $longest characters, " +
            "none of them a control character.",
    )

/** A project as the one who made it is told of it. */
data class ProjectMade(
    val id: String,
    val name: String,
)

data class ProjectList(
    val projects: List<ProjectView>,
)

/**
 * Projects. The access rules say who may reach each address; reading gives a member only the projects that name them.
 */
@RestController
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class ProjectRoutes(
    private val store: ProjectStore,
    private val json: JsonMapper,
) {
    @PostMapping("/api/projects", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun make(
        @AuthenticationPrincipal caller: Caller,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val name = nameIn(request, LONGEST_PROJECT_NAME) ?: return NO_PROJECT_NAME.answer()
        val id = randomText()
        return store.make(id, name, caller.who)?.answer() ?: ResponseEntity.ok(ProjectMade(id, name))
    }

    @GetMapping("/api/projects")
    fun list(
        @AuthenticationPrincipal caller: Caller,
    ): ProjectList = ProjectList(store.list(caller.seenBy))

    @GetMapping("/api/projects/{project}")
    fun find(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable project: String,
    ): ResponseEntity<*> = store.find(project, caller.seenBy)?.let { ResponseEntity.ok(it) } ?: NO_SUCH_PROJECT.answer()

    @PostMapping("/api/projects/{project}/repositories", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun addRepository(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable project: String,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val repository = nameIn(request, LONGEST_NAME) ?: return NO_REPOSITORY_NAME.answer()
        return answerTo(store.addRepository(project, repository, caller.who))
    }

    @PostMapping("/api/projects/{project}/repositories/removal", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun removeRepository(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable project: String,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val repository = nameIn(request, LONGEST_NAME) ?: return NO_REPOSITORY_NAME.answer()
        return answerTo(store.removeRepository(project, repository, caller.who))
    }

    @PostMapping("/api/projects/{project}/people", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun addPerson(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable project: String,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val email = addressIn(request) ?: return NO_ADDRESS.answer()
        return answerTo(store.addPerson(project, email, caller.who))
    }

    @PostMapping("/api/projects/{project}/people/removal", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun removePerson(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable project: String,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val email = addressIn(request) ?: return NO_ADDRESS.answer()
        return answerTo(store.removePerson(project, email, caller.who))
    }

    /** The body's "name" without the spaces around it; null where the body gives none of 1 to `longest` characters. */
    private fun nameIn(
        request: HttpServletRequest,
        longest: Int,
    ): String? = textIn(json.bodyOf(request), "name")?.trim()?.takeIf { isName(it) && it.length <= longest }

    /** The body's "email" in lower case; null where the body gives no address. */
    private fun addressIn(request: HttpServletRequest): String? = textIn(json.bodyOf(request), "email")?.let(::emailAddressIn)
}

private fun answerTo(refusal: Refusal?): ResponseEntity<*> = refusal?.answer() ?: ResponseEntity.noContent().build<Any>()
