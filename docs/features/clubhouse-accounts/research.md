# Clubhouse accounts — research

## Question

How should the server turn a password of 15 to 128 characters into the slow, salted hash it keeps, given that it runs in one process with a heap of 1 GiB that the checking of records already shares?

Two smaller questions hang on it and are answered under "Recommendation": where the list of commonly used passwords comes from, and how a sign-in made earlier is ended.

## Options

- **OPT-1** PBKDF2 with HMAC-SHA-256, by `Pbkdf2PasswordEncoder` of `spring-security-crypto`, which the server already ships. The work is done by the JDK. No new dependency.
- **OPT-2** bcrypt, by `BCryptPasswordEncoder` of the same library. No new dependency.
- **OPT-3** Argon2id, by `Argon2PasswordEncoder` of the same library, which needs Bouncy Castle (`org.bouncycastle:bcprov-jdk18on`) added.
- **OPT-4** Argon2id, by Password4j (`com.password4j:password4j`) and Spring's encoder for it.

## Comparison

| Option | Weekly downloads | Stars                 | Last release                               | Licence             | Fits our code?                                                                                                                                                    | Cost of leaving later                                   |
| ------ | ---------------- | --------------------- | ------------------------------------------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| OPT-1  | not found        | 9,700 (Spring's)      | 7.2.1, December 2026; the server has 7.2.0 | Apache 2.0          | yes: any length of password, next to no memory. OWASP asks for 600,000 rounds or more; the library's own default is 310,000, so the number is set by us           | low: one class, and a hash can be replaced at a sign-in |
| OPT-2  | not found        | as OPT-1              | as OPT-1                                   | as OPT-1            | no: refuses to hash a password of more than 72 bytes, and compares only the first 72; the specification accepts 128 characters. OWASP keeps it for legacy systems | low                                                     |
| OPT-3  | not found        | 2,700 (Bouncy Castle) | 1.87, November 2026                        | MIT in its own form | yes, with a new dependency: the strongest against special hardware. At least 19 MiB for each attempt under way, out of the 1 GiB                                  | low for the hash; the dependency goes with it           |
| OPT-4  | not found        | 446                   | 1.8.4, June 2025                           | Apache 2.0          | partly: as OPT-3, by a library few use                                                                                                                            | low                                                     |

Maven Central shows no download counts, and the page that counts how many artifacts use each (mvnrepository.com) refused to be read. The month of a release is that of the artifact's metadata on Maven Central.

## Recommendation

**OPT-1**, with HMAC-SHA-256 and at least 600,000 rounds. It accepts every password the specification does, adds no dependency, and takes processor time but no memory from the checking of records. OWASP gives that number of rounds, and NIST asks for an approved password hashing scheme with a cost as high as practical.

What it gives up: a guesser with a stolen database gains more from special hardware against PBKDF2 than against Argon2id. The length of 15 characters does more against that than the choice of hash. What would change the recommendation: the owner preferring Argon2id at the price of Bouncy Castle, or a measurement showing 600,000 rounds take over a second on the server. The hash should be kept with the name of its scheme and its rounds, so that either can be changed at a person's next sign-in.

Around it:

- **The same time for every refusal.** Spring's own sign-in compares against a made-up hash where nobody is found. The same serves here for an address with no account, no password yet, or an account that is off.
- **Unicode.** NIST counts one character for each code point and asks for normalisation (NFC) before hashing, so that a password typed on another keyboard is the same one.
- **Commonly used passwords.** Only entries of 15 characters or more matter, since shorter ones are refused already. Counted today in the lists SecLists holds: 331 in the NCSC's 100,000, 5,406 in "Pwdb" of a million, 10,908 (some 190 KB) in the first million of Mark Burnett's ten million. NIST says such a list should stop the likely guesses before the limit on attempts does, and that a huge one adds little. AC-43 leaves a guesser about 960 attempts a day at one address, so the 10,908 entries cover the first eleven days of the likeliest guesses, and 331 less than one. The longest of the three is recommended, cut to its entries of 15 characters or more. SecLists is under the MIT licence; its author is reported to have released the list to the public domain. The alternative, asking a service such as Have I Been Pwned, sends part of a hash to another company at each new password and was not looked into: this server is meant to run without one.
- **Attempts.** NIST's limit is 100 wrong in a row, and then the password no longer works. AC-43 stops far earlier, but only for 15 minutes at a time and with no total. That is a departure to state in the security review: disabling an account for good would let anybody shut a person out.
- **Ending earlier sign-ins.** Spring offers a list of sessions by person (`SessionRegistry`), kept in memory and to be fed as sessions begin and end. The other way is to compare, on each request, what the session was opened with against what the account holds now, which costs one read of the storage by its key. The second needs no second list to be kept true, and would go on working with a second server; no source comparing the two was found.

## Sources

All read on 2026-12-21.

- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html — the numbers for each scheme, bcrypt's limit of 72 bytes and why hashing first is not advised.
- https://docs.spring.io/spring-security/reference/features/authentication/password-storage.html — the encoders, Argon2's need of Bouncy Castle, the made-up hash.
- https://raw.githubusercontent.com/spring-projects/spring-security/main/crypto/src/main/java/org/springframework/security/crypto/bcrypt/BCrypt.java — a password over 72 bytes is refused when hashed and not when compared. That only its first 72 bytes are compared is read from the code, not stated there.
- https://raw.githubusercontent.com/spring-projects/spring-security/main/crypto/src/main/java/org/springframework/security/crypto/password/Pbkdf2PasswordEncoder.java — its parameters and its default of 310,000 rounds.
- https://pages.nist.gov/800-63-4/sp800-63b.html — length, code points, NFC, the list of common passwords, the limit of 100 attempts, the salt and the cost.
- https://github.com/spring-projects/spring-security — stars, licence. https://repo1.maven.org/maven2/org/springframework/security/spring-security-crypto/maven-metadata.xml — its latest release.
- https://github.com/bcgit/bc-java and https://repo1.maven.org/maven2/org/bouncycastle/bcprov-jdk18on/maven-metadata.xml — stars, licence, latest release.
- https://github.com/Password4j/password4j and https://repo1.maven.org/maven2/com/password4j/password4j/maven-metadata.xml — stars, licence, latest release.
- https://github.com/danielmiessler/SecLists/tree/master/Passwords/Common-Credentials — the lists; the repository has 75,400 stars and the MIT licence. The entries of 15 characters or more were counted from the raw files.
- https://www.computerworld.com/article/2882292/researcher-releases-10m-usernames-passwords-from-data-breaches.html — the origin of the ten million. Found by search and read there in extract only.
- https://docs.spring.io/spring-security/reference/7.2/reactive/authentication/concurrent-sessions-control.html — ending a person's sessions through a list of them. Read in a search's extract only.

Not found: how much each encoder is used, and the exact dates of the releases.
