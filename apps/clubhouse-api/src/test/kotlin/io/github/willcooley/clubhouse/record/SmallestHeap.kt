package io.github.willcooley.clubhouse.record

import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

/** For a test of the whole server: its memory for records is that of the smallest heap it starts with. */
@TestConfiguration(proxyBeanMethods = false)
class SmallestHeap {
    @Bean
    @Primary
    fun smallestHeapMemory(): RecordMemory = RecordMemory(SMALLEST_HEAP)
}
