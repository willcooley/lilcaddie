package io.github.willcooley.clubhouse.project

import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import tools.jackson.databind.JsonNode

private const val MEMBER = "ada@example.com"

class ProjectsTest : CompanyServerTest() {
    private fun make(name: String): MockHttpServletResponse = sent("/api/projects", """{"name":"$name"}""", administrator())

    private fun shown(id: String): JsonNode = json(call(get("/api/projects/$id"), administrator()).contentAsString)

    private fun addRepository(
        id: String,
        name: String,
    ): Int = sent("/api/projects/$id/repositories", """{"name":"$name"}""", administrator()).status

    private fun addPerson(
        id: String,
        email: String,
    ): Int = sent("/api/projects/$id/people", """{"email":"$email"}""", administrator()).status

    @Test
    fun `lists a project an administrator makes, with no repositories, people, runs or reasons for attention`() {
        // Arrange
        val administrator = administrator()

        // Act
        val made = sent("/api/projects", """{"name":"Shop"}""", administrator)

        // Assert
        val id = json(made.contentAsString).required("id").stringValue()
        assertEquals(200 to """{"id":"$id","name":"Shop"}""", made.status to json(made.contentAsString).toString())
        assertEquals(
            json("""{"projects":[{"id":"$id","name":"Shop","repositories":[],"people":[],"latestRuns":[],"attention":[]}]}"""),
            json(call(get("/api/projects"), administrator).contentAsString),
        )
    }

    @Test
    fun `lists projects by name, each with its own repository names and people's addresses`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop-web", "shop"), people = listOf("bob@example.com", MEMBER))
        val billing = project("Billing")

        // Act
        val list = json(call(get("/api/projects"), administrator()).contentAsString)

        // Assert
        assertEquals(
            json(
                """{"projects":[{"id":"$billing","name":"Billing","repositories":[],"people":[],"latestRuns":[],"attention":[]},""" +
                    """{"id":"$shop","name":"Shop","repositories":["shop","shop-web"],"people":["ada@example.com","bob@example.com"],""" +
                    """"latestRuns":[],"attention":[]}]}""",
            ),
            list,
        )
    }

    @Test
    fun `makes a project whose name is exactly 100 characters`() {
        // Arrange
        val name = "n".repeat(100)

        // Act
        val answer = make(name)

        // Assert
        assertEquals(200, answer.status)
        assertEquals(1L, count("projects"))
    }

    @Test
    fun `refuses with 400 a project whose name is empty or 101 characters, making none`() {
        // Arrange
        val names = listOf("", "n".repeat(101))

        // Act
        val statuses = names.map { make(it).status }

        // Assert
        assertEquals(listOf(400, 400), statuses)
        assertEquals(0L, count("projects"))
    }

    @Test
    fun `refuses with 400 a body that names no project, making none`() {
        // Arrange
        val bodies = listOf("{}", """{"name":7}""", "not json", """{"name":"Shop","more":"${"x".repeat(9000)}"}""")

        // Act
        val statuses = bodies.map { sent("/api/projects", it, administrator()).status }

        // Assert
        assertEquals(listOf(400, 400, 400, 400), statuses)
        assertEquals(0L, count("projects"))
    }

    @Test
    fun `refuses with 409 a project named as an existing one, making none`() {
        // Arrange
        make("Shop")

        // Act
        val answer = make("Shop")

        // Assert
        assertEquals(409, answer.status)
        assertEquals(1L, count("projects"))
    }

    @Test
    fun `makes the 200th project and refuses the 201st with 409`() {
        // Arrange
        val administrator = administrator()
        repeat(199) { sent("/api/projects", """{"name":"Project $it"}""", administrator) }

        // Act
        val statuses = listOf("The 200th", "The 201st").map { sent("/api/projects", """{"name":"$it"}""", administrator).status }

        // Assert
        assertEquals(listOf(200, 409), statuses)
        assertEquals(200L, count("projects"))
    }

    @Test
    fun `lists a repository an administrator adds to a project`() {
        // Arrange
        val id = project("Shop")

        // Act
        val status = addRepository(id, "acme/shop")

        // Assert
        assertEquals(204, status)
        assertEquals(json("""{"id":"$id","name":"Shop","repositories":["acme/shop"],"people":[],"latestRuns":[],"attention":[]}"""), shown(id))
    }

    @Test
    fun `adds a repository whose name is exactly 200 characters`() {
        // Arrange
        val id = project("Shop")

        // Act
        val status = addRepository(id, "r".repeat(200))

        // Assert
        assertEquals(204, status)
        assertEquals(1L, count("project_repositories"))
    }

    @Test
    fun `refuses with 400 a repository whose name is empty or 201 characters, changing nothing`() {
        // Arrange
        val id = project("Shop")

        // Act
        val statuses = listOf("", "r".repeat(201)).map { addRepository(id, it) }

        // Assert
        assertEquals(listOf(400, 400), statuses)
        assertEquals(0L, count("project_repositories"))
    }

    @Test
    fun `refuses with 409 a repository another project lists, or the same project, changing nothing`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"))
        val billing = project("Billing")

        // Act
        val statuses = listOf(billing, shop).map { addRepository(it, "shop") }

        // Assert
        assertEquals(listOf(409, 409), statuses)
        assertEquals(json("""{"id":"$billing","name":"Billing","repositories":[],"people":[],"latestRuns":[],"attention":[]}"""), shown(billing))
        assertEquals(1L, count("project_repositories"))
    }

    @Test
    fun `adds a project's 200th repository and refuses its 201st with 400`() {
        // Arrange
        val id = project("Shop", repositories = List(199) { "repository-$it" })

        // Act
        val statuses = listOf("the-200th", "the-201st").map { addRepository(id, it) }

        // Assert
        assertEquals(listOf(204, 400), statuses)
        assertEquals(200L, count("project_repositories"))
    }

    @Test
    fun `lists a person an administrator adds to a project, the address in lower case`() {
        // Arrange
        val id = project("Shop")

        // Act
        val status = addPerson(id, "Ada@Example.com")

        // Assert
        assertEquals(204, status)
        assertEquals(json("""{"id":"$id","name":"Shop","repositories":[],"people":["ada@example.com"],"latestRuns":[],"attention":[]}"""), shown(id))
    }

    @Test
    fun `keeps one row for a person added twice, in whatever letter case`() {
        // Arrange
        val id = project("Shop", people = listOf(MEMBER))

        // Act
        val status = addPerson(id, "ADA@EXAMPLE.COM")

        // Assert
        assertEquals(409, status)
        assertEquals(1L, count("project_people"))
    }

    @Test
    fun `refuses with 409 a person whose address the project already names, changing and recording nothing`() {
        // Arrange
        val id = project("Shop", people = listOf("grace@example.com"))
        val administrator = administrator()
        database.sql("delete from use_record").update()

        // Act
        val answer = sent("/api/projects/$id/people", """{"email":"grace@example.com"}""", administrator)

        // Assert
        assertEquals(409, answer.status)
        assertEquals("This project names this person already. Nothing was changed.", json(answer.contentAsString).required("reason").stringValue())
        assertEquals(0L, count("use_record"))
        assertEquals(json("""{"id":"$id","name":"Shop","repositories":[],"people":["grace@example.com"],"latestRuns":[],"attention":[]}"""), shown(id))
        assertEquals(1L, count("project_people"))
    }

    @Test
    fun `refuses with 409 a person whose address the project already names in another letter case, changing and recording nothing`() {
        // Arrange
        val id = project("Shop", people = listOf("grace@example.com"))
        val administrator = administrator()
        database.sql("delete from use_record").update()

        // Act
        val answer = sent("/api/projects/$id/people", """{"email":"Grace@Example.com"}""", administrator)

        // Assert
        assertEquals(409, answer.status)
        assertEquals("This project names this person already. Nothing was changed.", json(answer.contentAsString).required("reason").stringValue())
        assertEquals(0L, count("use_record"))
        assertEquals(json("""{"id":"$id","name":"Shop","repositories":[],"people":["grace@example.com"],"latestRuns":[],"attention":[]}"""), shown(id))
        assertEquals(1L, count("project_people"))
    }

    @Test
    fun `adds another person to a project after refusing one it already names`() {
        // Arrange
        val id = project("Shop", people = listOf("grace@example.com"))
        val refused = addPerson(id, "grace@example.com")

        // Act
        val status = addPerson(id, "bob@example.com")

        // Assert
        assertEquals(listOf(409, 204), listOf(refused, status))
        assertEquals(json("""{"id":"$id","name":"Shop","repositories":[],"people":["bob@example.com","grace@example.com"],"latestRuns":[],"attention":[]}"""), shown(id))
    }

    @Test
    fun `adds a person whose address is exactly 254 characters`() {
        // Arrange
        val id = project("Shop")
        val address = "a".repeat(242) + "@example.com"

        // Act
        val status = addPerson(id, address)

        // Assert
        assertEquals(254, address.length)
        assertEquals(204, status)
        assertEquals(1L, count("project_people"))
    }

    @Test
    fun `refuses with 400 an address that is not one, or is 255 characters, changing nothing`() {
        // Arrange
        val id = project("Shop")
        val addresses = listOf("", "ada", "ada@", "@example.com", "ada lovelace@example.com", "ada@@example.com", "a".repeat(243) + "@example.com")

        // Act
        val statuses = addresses.map { addPerson(id, it) }

        // Assert
        assertEquals(List(7) { 400 }, statuses)
        assertEquals(0L, count("project_people"))
    }

    @Test
    fun `refuses with 400 an address holding a character a reader would not see, changing nothing`() {
        // Arrange
        val id = project("Shop")
        // The first as JSON writes a NUL, the second with a zero-width space as it is.
        val addresses = listOf("ada\\u0000@example.com", "ada\u200b@example.com")

        // Act
        val statuses = addresses.map { addPerson(id, it) }

        // Assert
        assertEquals(listOf(400, 400), statuses)
        assertEquals(0L, count("project_people"))
    }

    @Test
    fun `adds a project's 500th person and refuses its 501st with 400`() {
        // Arrange
        val id = project("Shop", people = List(499) { "person-$it@example.com" })

        // Act
        val statuses = listOf("the-500th@example.com", "the-501st@example.com").map { addPerson(id, it) }

        // Assert
        assertEquals(listOf(204, 400), statuses)
        assertEquals(500L, count("project_people"))
    }

    @Test
    fun `no longer lists a repository an administrator removes`() {
        // Arrange
        val id = project("Shop", repositories = listOf("shop", "shop-web"))

        // Act
        val answer = sent("/api/projects/$id/repositories/removal", """{"name":"shop"}""", administrator())

        // Assert
        assertEquals(204, answer.status)
        assertEquals(json("""{"id":"$id","name":"Shop","repositories":["shop-web"],"people":[],"latestRuns":[],"attention":[]}"""), shown(id))
    }

    @Test
    fun `no longer lists a person an administrator removes, in whatever letter case they are named`() {
        // Arrange
        val id = project("Shop", people = listOf(MEMBER, "bob@example.com"))

        // Act
        val answer = sent("/api/projects/$id/people/removal", """{"email":"Ada@Example.com"}""", administrator())

        // Assert
        assertEquals(204, answer.status)
        assertEquals(json("""{"id":"$id","name":"Shop","repositories":[],"people":["bob@example.com"],"latestRuns":[],"attention":[]}"""), shown(id))
    }

    @Test
    fun `answers 204 for removing a repository the project does not list, changing and recording nothing`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"), people = listOf(MEMBER))
        val billing = project("Billing", repositories = listOf("billing"))
        val administrator = administrator()
        database.sql("delete from use_record").update()

        // Act
        val answer = sent("/api/projects/$shop/repositories/removal", """{"name":"billing"}""", administrator)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(0L, count("use_record"))
        assertEquals(json("""{"id":"$shop","name":"Shop","repositories":["shop"],"people":["$MEMBER"],"latestRuns":[],"attention":[]}"""), shown(shop))
        assertEquals(json("""{"id":"$billing","name":"Billing","repositories":["billing"],"people":[],"latestRuns":[],"attention":[]}"""), shown(billing))
    }

    @Test
    fun `answers 204 for removing a person the project does not name, changing and recording nothing`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"), people = listOf(MEMBER))
        val billing = project("Billing", people = listOf("bob@example.com"))
        val administrator = administrator()
        database.sql("delete from use_record").update()

        // Act
        val answer = sent("/api/projects/$shop/people/removal", """{"email":"bob@example.com"}""", administrator)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(0L, count("use_record"))
        assertEquals(json("""{"id":"$shop","name":"Shop","repositories":["shop"],"people":["$MEMBER"],"latestRuns":[],"attention":[]}"""), shown(shop))
        assertEquals(json("""{"id":"$billing","name":"Billing","repositories":[],"people":["bob@example.com"],"latestRuns":[],"attention":[]}"""), shown(billing))
    }

    @Test
    fun `answers 404 for a project that does not exist, changing nothing`() {
        // Arrange
        val administrator = administrator()

        // Act
        val statuses =
            listOf(
                call(get("/api/projects/p_none"), administrator).status,
                sent("/api/projects/p_none/repositories", """{"name":"shop"}""", administrator).status,
                sent("/api/projects/p_none/people", """{"email":"$MEMBER"}""", administrator).status,
                sent("/api/projects/p_none/repositories/removal", """{"name":"shop"}""", administrator).status,
                sent("/api/projects/p_none/people/removal", """{"email":"$MEMBER"}""", administrator).status,
            )

        // Assert
        assertEquals(List(5) { 404 }, statuses)
        assertEquals(listOf(0L, 0L), listOf("project_repositories", "project_people").map(::count))
    }

    @Test
    fun `refuses a member's changes to projects with 403, changing nothing`() {
        // Arrange
        val id = project("Shop", repositories = listOf("shop"), people = listOf(MEMBER))
        val member = signedInAs(MEMBER)
        val changes =
            listOf(
                "/api/projects" to """{"name":"Mine"}""",
                "/api/projects/$id/repositories" to """{"name":"billing"}""",
                "/api/projects/$id/repositories/removal" to """{"name":"shop"}""",
                "/api/projects/$id/people" to """{"email":"mallory@example.com"}""",
                "/api/projects/$id/people/removal" to """{"email":"$MEMBER"}""",
            )

        // Act
        val answers = changes.map { (path, body) -> sent(path, body, member) }

        // Assert
        assertEquals(List(5) { 403 }, answers.map { it.status })
        assertEquals(
            List(5) { "You are signed in, but may not do this." },
            answers.map { json(it.contentAsString).required("reason").stringValue() },
        )
        assertEquals(json("""{"id":"$id","name":"Shop","repositories":["shop"],"people":["$MEMBER"],"latestRuns":[],"attention":[]}"""), shown(id))
        assertEquals(1L, count("projects"))
    }

    @Test
    fun `refuses a member a project that does not name them with 404 and the words for one that does not exist, saying nothing of it`() {
        // Arrange
        project("Mine", people = listOf(MEMBER))
        val theirs = project("Shop", repositories = listOf("shop"), people = listOf("bob@example.com"))
        val member = signedInAs(MEMBER)
        val missing = call(get("/api/projects/p_none"), member)

        // Act
        val answer = call(get("/api/projects/$theirs"), member)

        // Assert
        val noSuchProject = 404 to """{"reason":"No project is held under this id."}"""
        assertEquals(listOf(noSuchProject, noSuchProject), listOf(missing, answer).map { it.status to json(it.contentAsString).toString() })
        assertEquals(false, "example.com" in answer.contentAsString || "Shop" in answer.contentAsString || "shop" in answer.contentAsString)
    }

    @Test
    fun `refuses projects to nobody signed in with 401, changing nothing`() {
        // Arrange
        val id = project("Shop")

        // Act
        val statuses =
            listOf(
                call(get("/api/projects")).status,
                call(get("/api/projects/$id")).status,
                sent("/api/projects", """{"name":"Mine"}""", null).status,
                sent("/api/projects/$id/people", """{"email":"$MEMBER"}""", null).status,
            )

        // Assert
        assertEquals(List(4) { 401 }, statuses)
        assertEquals(listOf(1L, 0L), listOf("projects", "project_people").map(::count))
    }

    @Test
    fun `records who changed which project, and when`() {
        // Arrange
        val id = project("Shop")
        val administrator = administrator()
        database.sql("delete from use_record").update()
        val changes =
            listOf(
                "/api/projects/$id/repositories" to """{"name":"shop"}""",
                "/api/projects/$id/people" to """{"email":"$MEMBER"}""",
                "/api/projects/$id/repositories/removal" to """{"name":"shop"}""",
                "/api/projects/$id/people/removal" to """{"email":"$MEMBER"}""",
                "/api/projects" to """{"name":"Billing"}""",
            )

        // Act
        changes.forEach { (path, body) -> sent(path, body, administrator) }

        // Assert
        assertEquals(
            listOf(
                listOf(AN_ADMINISTRATOR, "repository-added", "shop, project Shop"),
                listOf(AN_ADMINISTRATOR, "person-added", "$MEMBER, project Shop"),
                listOf(AN_ADMINISTRATOR, "repository-removed", "shop, project Shop"),
                listOf(AN_ADMINISTRATOR, "person-removed", "$MEMBER, project Shop"),
                listOf(AN_ADMINISTRATOR, "project-made", "Billing"),
            ),
            database.sql("select who, kind, what from use_record order by id").query { row, _ -> (1..3).map(row::getString) }.list(),
        )
        assertEquals(
            List(5) { clock.instant() },
            database.sql("select happened_at from use_record").query { row, _ -> row.getTimestamp(1).toInstant() }.list(),
        )
    }

    @Test
    fun `records nothing for a change that was refused for what it asked`() {
        // Arrange
        val id = project("Shop")
        val administrator = administrator()
        database.sql("delete from use_record").update()

        // Act
        val answer = sent("/api/projects/$id/repositories", """{"name":""}""", administrator)

        // Assert
        assertEquals(400, answer.status)
        assertEquals(0L, count("use_record"))
    }
}
