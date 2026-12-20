# Clubhouse: signing in with a company account — research

## Question

How does the Clubhouse server, on Spring Boot 4.2.0 and Spring Security 7.2.0, sign a person in through an organisation's identity provider by OpenID Connect, checking the provider's answer, without keeping a password?

## Options

- **OPT-1** Write it by hand with what the server already has: the JDK's HTTP client to exchange the code, the JDK's cryptography to check the signature of the identity token against the provider's published keys, and the JSON reader already here. No new dependency.
- **OPT-2** Use Spring Security's own OAuth 2 client and its token checking, through the Spring Boot starter `org.springframework.boot:spring-boot-starter-security-oauth2-client` at the version the build's Spring Boot already fixes, 4.2.0. It brings `spring-security-oauth2-client`, `spring-security-oauth2-jose` and, through that, `com.nimbusds:nimbus-jose-jwt`.
- **OPT-3** Use pac4j, a security library for the JVM with its own OpenID Connect client.
- **OPT-4** Put oauth2-proxy in front of the server and have the server believe the headers it sets. The server does no sign-in itself.

For the tests, a stand-in for an identity provider:

- **OPT-5** `oidcLogin()` of `spring-security-test`, already a test dependency, which gives a request a signed-in person without any provider; and, for the trip through a provider, a small one served in the test by the JDK's own HTTP server. No new dependency.
- **OPT-6** `no.nav.security:mock-oauth2-server`, a ready-made stand-in.

## Comparison

Weekly downloads are not published by Maven Central, so that column is "not found" throughout; stars and the latest release stand in for use and upkeep.

| Option | Weekly downloads | Stars                                   | Last release                                                                              | Licence    | Fits our code?                                                                                                                                                                                                                                                                                                                                                                                             | Cost of leaving later                                             |
| ------ | ---------------- | --------------------------------------- | ----------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| OPT-1  | n/a              | n/a                                     | n/a                                                                                       | n/a        | Partly. No dependency, but it means writing and keeping the checks of a signed token (signature, issuer, audience, expiry, nonce, key rotation) ourselves, which is where sign-in code goes wrong                                                                                                                                                                                                          | none                                                              |
| OPT-2  | not found        | 9,683 (spring-projects/spring-security) | 7.2.1, 17 December 2026; the build's 7.2.0 is the line before it                          | Apache-2.0 | Yes. The server is already built on Spring Security's filter chain (`AccessRules`); the starter for 4.2.0 exists under this exact name and declares `spring-security-oauth2-jose` 7.2.0, which declares `nimbus-jose-jwt` 10.9.1 (latest 10.11.1, 10 December 2026). Settings are a client id, a client secret and an issuer address; the return address defaults to `/login/oauth2/code/{registrationId}` | Medium: the sign-in's configuration is Spring's, behind `access/` |
| OPT-3  | not found        | 2,540 (pac4j/pac4j)                     | not found: the repository has no "latest release" on GitHub; last pushed 18 December 2026 | Apache-2.0 | Poorly: a second security framework beside the one the server uses                                                                                                                                                                                                                                                                                                                                         | High                                                              |
| OPT-4  | not found        | 15,498 (oauth2-proxy/oauth2-proxy)      | not found: the release page could not be read whole                                       | MIT        | Poorly: another program every installation must run and configure, and the server must trust headers, which any caller that reaches it directly could forge. Projects and roles would still be built here                                                                                                                                                                                                  | Low for the server, high for installations                        |
| OPT-5  | n/a              | n/a                                     | n/a (part of Spring Security, as OPT-2)                                                   | Apache-2.0 | Yes: `oidcLogin()` sets the person's claims on a MockMvc request, which is how the existing tests already call the server                                                                                                                                                                                                                                                                                  | none                                                              |
| OPT-6  | not found        | 450 (navikt/mock-oauth2-server)         | 8.1.0, 14 December 2026                                                                   | MIT        | Yes, but it is a new test dependency for something a few lines can stand in for                                                                                                                                                                                                                                                                                                                            | Low                                                               |

Not established: where Spring Security keeps the request's state between sending a person away and their return. Its page on the login's core configuration does not say. The investigation found the session cookie is `same-site: strict`, which a return from another site does not carry, so this has to be settled in the design and proven by a test that makes the whole trip.

## Recommendation

OPT-2 for the server, with OPT-5 for the tests. Checking a signed identity token is security code that should not be written twice, and Spring Security's is the part of the framework this server already runs on, at the version its build already fixes; the library that reads the tokens underneath is the one Spring itself chose. OPT-1 saves a dependency by taking on exactly the code that is most costly to get wrong. OPT-3 and OPT-4 each add a second thing to run or to learn for no gain here.

OPT-2 is a new dependency: three Spring artefacts and nimbus-jose-jwt with what it needs. That needs the owner's agreement before the build is changed.

What would change this: the owner not wanting the dependency, which leaves OPT-1 with a much larger security review; or an organisation whose identity provider does not speak OpenID Connect, which none of these options covers.

## Sources

Read on 18 December 2026.

- https://api.github.com/repos/spring-projects/spring-security — stars, licence, not archived, last pushed.
- https://api.github.com/repos/spring-projects/spring-security/releases/latest — latest release 7.2.1 and its date.
- https://repo1.maven.org/maven2/org/springframework/boot/spring-boot-starter-security-oauth2-client/maven-metadata.xml — the starter exists under this name; 4.2.0 is listed; latest 4.2.1.
- https://repo1.maven.org/maven2/org/springframework/boot/spring-boot-starter-security-oauth2-client/4.2.0/spring-boot-starter-security-oauth2-client-4.2.0.pom — what the starter declares.
- https://repo1.maven.org/maven2/org/springframework/security/spring-security-oauth2-jose/7.2.0/spring-security-oauth2-jose-7.2.0.pom — nimbus-jose-jwt 10.9.1.
- https://repo1.maven.org/maven2/com/nimbusds/nimbus-jose-jwt/maven-metadata.xml — latest 10.11.1 and its date.
- https://raw.githubusercontent.com/spring-projects/spring-security/main/docs/modules/ROOT/pages/servlet/oauth2/login/core.adoc — the settings a login needs, the default return address, and that it says nothing of where the state is kept.
- https://raw.githubusercontent.com/spring-projects/spring-security/main/docs/modules/ROOT/pages/servlet/test/mockmvc/oauth2.adoc — what `oidcLogin()` gives a test.
- https://api.github.com/repos/pac4j/pac4j — stars, licence, last pushed.
- https://api.github.com/repos/oauth2-proxy/oauth2-proxy — stars, licence.
- https://api.github.com/repos/navikt/mock-oauth2-server and https://api.github.com/repos/navikt/mock-oauth2-server/releases/latest — stars, licence, release 8.1.0.
