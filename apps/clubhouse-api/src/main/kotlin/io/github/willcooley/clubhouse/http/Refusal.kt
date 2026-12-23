package io.github.willcooley.clubhouse.http

import com.fasterxml.jackson.annotation.JsonIgnore
import com.fasterxml.jackson.annotation.JsonInclude
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity

/** Why the server did not do what was asked. lilcaddie reads these fields; one without a value is left out. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class Refusal(
    @get:JsonIgnore val status: Int,
    val reason: String,
    val code: String? = null,
    val event: Long? = null,
) {
    constructor(status: HttpStatus, reason: String) : this(status.value(), reason)

    fun answer(): ResponseEntity<*> = ResponseEntity.status(status).body(this)
}

/** The answer to a change that gives nothing back: why it was refused, or, where it was made, 204 with no body. */
fun answerTo(refusal: Refusal?): ResponseEntity<*> = refusal?.answer() ?: ResponseEntity.noContent().build<Any>()
