package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.json.canonicalJson
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import tools.jackson.databind.json.JsonMapper

class CanonicalJsonTest {
    private val mapper = JsonMapper.builder().build()

    @ParameterizedTest(name = "writes {0} as {1}")
    @CsvSource(
        delimiter = '|',
        quoteCharacter = '`',
        value = [
            """{"b":1, "a":2}|{"a":2,"b":1}""",
            """{"a":{"d":[3, 1],"c":null}}|{"a":{"c":null,"d":[3,1]}}""",
            """{"a10":1,"a9":2}|{"a10":1,"a9":2}""",
            """{"10":1,"9":2,"a":3,"01":4}|{"9":2,"10":1,"01":4,"a":3}""",
            """{"4294967295":1,"4294967294":2,"-1":3}|{"4294967294":2,"-1":3,"4294967295":1}""",
            """{"B":1,"a":2,"A":3}|{"A":3,"B":1,"a":2}""",
            """[1.0, -0, 0.10, 1e2]|[1,0,0.1,100]""",
            """[1e21, 123456789012345680000]|[1e+21,123456789012345680000]""",
            """[0.000001, 1e-7]|[0.000001,1e-7]""",
            """[9007199254740993]|[9007199254740992]""",
            """[true, false, null]|[true,false,null]""",
            """"a\/b\u0041"|"a/bA"""",
            """"\b\f\n\r\t\"\\"|"\b\f\n\r\t\"\\"""",
            """"\u0001\u001F"|"\u0001\u001f"""",
            """"\ud800"|"\ud800"""",
        ],
    )
    fun `writes a value as lilcaddie does`(
        given: String,
        expected: String,
    ) {
        // Arrange
        val value = mapper.readTree(given)

        // Act
        val written = canonicalJson(value)

        // Assert
        assertEquals(expected, written)
    }
}
