package io.github.willcooley.clubhouse.install

import io.github.willcooley.clubhouse.access.PAGE_NONCE
import io.github.willcooley.clubhouse.settings.settingAsWritten
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.core.io.FileSystemResource
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.web.header.ContentSecurityPolicyNonce
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestAttribute
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.nio.file.Files
import java.nio.file.InvalidPathException
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import java.time.Duration

/** What the page's build leaves wherever a nonce belongs. */
private const val NONCE_PLACE = "{{nonce}}"

/** A file's name holds a hash of its content, so what it names never changes. */
private val KEPT_FOR = Duration.ofDays(365)

private val HTML = MediaType("text", "html", Charsets.UTF_8)
private val PLAIN = MediaType("text", "plain", Charsets.UTF_8)

private const val PAGE_SETTING = "clubhouse.page"
private const val PAGE_EXPECTED = "Set it to the folder the page's build left, or leave it out for the one a build in this repository leaves."

/** Serves the built page from the folder `clubhouse.page`, which is where a build in this repository leaves it. */
@RestController
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class PageRoutes(
    environment: ConfigurableEnvironment,
) : WebMvcConfigurer {
    private val folder: Path
    private val document: String?

    init {
        val page = settingAsWritten(environment, PAGE_SETTING, String::class.java, PAGE_EXPECTED, ::folderOrNull)
        folder = page.value
        document = documentIn(folder, if (page.isItsDefault) "$folder" else page.written)
    }

    /** One document for each of the page's own addresses: its script shows what belongs at which. */
    @GetMapping(
        "/",
        "/index.html",
        "/board",
        "/change-password",
        "/checkouts/**",
        "/needs-you",
        "/people",
        "/projects/**",
        "/repositories",
        "/runs",
        "/set-password",
        "/tickets/**",
    )
    fun document(
        @RequestAttribute(PAGE_NONCE) nonce: ContentSecurityPolicyNonce,
    ): ResponseEntity<String> {
        if (document == null) {
            return ResponseEntity
                .status(HttpStatus.SERVICE_UNAVAILABLE)
                .contentType(PLAIN)
                .body("This server was started without its page. Whoever runs it finds what to do in its log.")
        }
        return ResponseEntity
            .ok()
            .contentType(HTML)
            .cacheControl(CacheControl.noStore())
            .body(document.replace(NONCE_PLACE, nonce.nonce))
    }

    override fun addResourceHandlers(registry: ResourceHandlerRegistry) {
        val kept = CacheControl.maxAge(KEPT_FOR).cachePublic().immutable()
        registry
            .addResourceHandler("/*.js", "/*.css")
            .addResourceLocations(FileSystemResource("$folder/"))
            .setCacheControl(kept)
        registry
            .addResourceHandler("/media/*")
            .addResourceLocations(FileSystemResource("$folder/media/"))
            .setCacheControl(kept)
    }
}

/**
 * The folder `text` names, or null where it names none, so that the setting refuses it as written: the exception's
 * message shows the text resolved, which can be another setting's secret.
 */
private fun folderOrNull(text: String): Path? =
    try {
        Path.of(text).toAbsolutePath().normalize()
    } catch (_: InvalidPathException) {
        null
    }

/**
 * The warning names the folder as `shown`: the setting as written, unless that takes its default, since what it
 * resolves to can be another setting's secret.
 */
private fun documentIn(
    folder: Path,
    shown: String,
): String? =
    try {
        Files.readString(folder.resolve("index.html"))
    } catch (_: NoSuchFileException) {
        LoggerFactory.getLogger(PageRoutes::class.java).warn(
            "There is no built page in {}. Build apps/clubhouse-web, or set CLUBHOUSE_PAGE to the folder its build left, " +
                "and start the server again.",
            shown,
        )
        null
    }
