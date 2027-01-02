package io.github.willcooley.clubhouse.testing

import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Instant

/** A set of documents as a checkout makes it, as a map a test can spoil: each document its file and text, each left out its name and why. */
fun madeSet(
    documents: List<Pair<String, String>>,
    leftOut: List<Pair<String, String>> = emptyList(),
    run: String = "r_1",
): Map<String, Any?> =
    mapOf(
        "format" to "lilcaddie.documents/1",
        "run" to run,
        "documents" to documents.map { (file, text) -> mapOf("file" to file, "text" to text) },
        "leftOut" to leftOut.map { (file, why) -> mapOf("file" to file, "why" to why) },
    )

/** Sends [body] as [from]'s set of documents, under a message that signs [signed]: the body itself unless a test says otherwise. */
fun ServerTest.sendDocuments(
    from: Linked,
    body: String,
    signed: String = body,
    server: String = SERVER,
    time: Instant = clock.instant(),
): MockHttpServletResponse {
    val request = post("/api/documents").contentType(MediaType.APPLICATION_JSON).content(body)
    sendHeaders(from.id, from.checkout, signed.toByteArray(), time, server).forEach { (name, value) -> request.header(name, value) }
    return mvc.perform(request).andReturn().response
}

/** A linked checkout of [repository] whose completed run r_1 the server holds. */
fun ServerTest.linkedWithARun(repository: String = "shop"): Linked =
    linked(repository).also {
        val answer = send(it, it.checkout.seal(madeRecord("full")))
        check(answer.status == 200) { "Sending the record answered ${answer.status}: ${answer.contentAsString}" }
    }

/** Every document the storage holds: checkout, run, file and text, in the order each was sent. */
fun ServerTest.documentsKept(): List<List<String>> =
    database
        .sql("select checkout_id, run_id, file, body from run_documents order by checkout_id, run_id, position")
        .query { row, _ -> (1..4).map { row.getString(it) } }
        .list()

/** How many bytes [linked] is counted to have stored. */
fun ServerTest.storedBytes(linked: Linked): Long =
    database
        .sql("select stored_bytes from checkouts where id = :id")
        .param("id", linked.id)
        .query(Long::class.java)
        .single()
