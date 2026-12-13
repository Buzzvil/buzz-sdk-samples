package com.buzzvil.sample.gameofferwall

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeStore : WalletStore {
    val strings = mutableMapOf<String, String>()
    val longs = mutableMapOf<String, Long>()
    var failCommits = false

    override fun getString(key: String): String? = strings[key]

    override fun getLong(key: String): Long = longs[key] ?: 0L

    override fun commit(strings: Map<String, String?>, longs: Map<String, Long>): Boolean {
        if (failCommits) return false
        strings.forEach { (key, value) -> if (value == null) this.strings.remove(key) else this.strings[key] = value }
        this.longs.putAll(longs)
        return true
    }
}

class WalletTest {
    private val store = FakeStore()
    private val wallet = Wallet(store, newClaimId = { "claim-1" })

    private fun item(id: Long, currency: GameCurrency, amount: Int) = RewardItem(id, currency, amount, title = "")

    @Test
    fun `claim을 시작하면 claimId와 만든 계정 id와 항목 id를 대기 claim으로 저장한다`() {
        wallet.startClaim("user:1", listOf(3L, 5L))

        assertEquals(PendingClaim("claim-1", "user:1", listOf(3L, 5L)), wallet.pendingClaim())
    }

    @Test
    fun `대기 claim을 저장하지 못하면 claim을 돌려주지 않아 서버에 보내지 않게 한다`() {
        store.failCommits = true

        val claim = wallet.startClaim("user:1", listOf(3L))

        assertNull(claim)
        assertNull(wallet.pendingClaim())
    }

    @Test
    fun `지급하면 재화별로 더하고 대기 claim을 지운다`() {
        val claim = wallet.startClaim("user:1", listOf(1L, 2L, 3L))!!

        val result = wallet.grant(
            claim.claimId,
            listOf(item(1, GameCurrency.FUEL, 3), item(2, GameCurrency.FUEL, 4), item(3, GameCurrency.GEM, 1)),
        )

        assertEquals(GrantResult.GRANTED, result)
        assertEquals(listOf(7L, 1L, 0L), GameCurrency.entries.map { wallet.balance(it) })
        assertNull(wallet.pendingClaim())
    }

    @Test
    fun `같은 claimId의 응답을 두 번 받아도 한 번만 더한다`() {
        val claim = wallet.startClaim("user:1", listOf(1L))!!
        val items = listOf(item(1, GameCurrency.BASKET, 5))
        wallet.grant(claim.claimId, items)

        val second = wallet.grant(claim.claimId, items)

        assertEquals(GrantResult.ALREADY_GRANTED, second)
        assertEquals(5L, wallet.balance(GameCurrency.BASKET))
    }

    @Test
    fun `지급을 저장하지 못하면 잔액을 바꾸지 않고 대기 claim을 남겨 다시 묻게 한다`() {
        val claim = wallet.startClaim("user:1", listOf(1L))!!
        store.failCommits = true

        val result = wallet.grant(claim.claimId, listOf(item(1, GameCurrency.FUEL, 3)))

        assertEquals(GrantResult.SAVE_FAILED, result)
        assertEquals(0L, wallet.balance(GameCurrency.FUEL))
        assertEquals("claim-1", wallet.pendingClaim()?.claimId)
    }

    @Test
    fun `Int 최댓값 항목 둘을 더해도 넘치지 않는다`() {
        val claim = wallet.startClaim("user:1", listOf(1L, 2L))!!

        wallet.grant(claim.claimId, listOf(item(1, GameCurrency.GEM, Int.MAX_VALUE), item(2, GameCurrency.GEM, Int.MAX_VALUE)))

        assertEquals(4_294_967_294L, wallet.balance(GameCurrency.GEM))
    }

    @Test
    fun `대기 claim을 버리면 더 이상 다시 묻지 않는다`() {
        val claim = wallet.startClaim("user:1", listOf(1L))!!

        val abandoned = wallet.abandonClaim(claim.claimId)

        assertTrue(abandoned)
        assertNull(wallet.pendingClaim())
    }
}

class ClaimPolicyTest {
    @Test
    fun `서버가 다시 보내도 같은 결과라고 밝힌 400 오류면 claim을 버린다`() {
        val abandoned = listOf("invalid_user_id", "invalid_json", "invalid_claim_request")
            .filter { ClaimPolicy.shouldAbandon(400, it) }

        assertEquals(listOf("invalid_user_id", "invalid_json", "invalid_claim_request"), abandoned)
    }

    @Test
    fun `세션 만료·프록시 오류·다른 계정 충돌·서버 오류는 claim을 남겨 다시 묻는다`() {
        val kept = listOf(
            400 to "",
            401 to "unauthorized",
            403 to "",
            404 to "",
            408 to "",
            409 to "claim_id_in_use",
            429 to "",
            500 to "internal_error",
            503 to "",
        )

        assertFalse(kept.any { (status, error) -> ClaimPolicy.shouldAbandon(status, error) })
    }

    @Test
    fun `항목이 100개를 넘으면 서버가 받는 100개씩 나눠 순서대로 claim한다`() {
        val ids = (1L..250L).toList()

        val batches = ClaimPolicy.batches(ids)

        assertEquals(listOf(100, 100, 50), batches.map { it.size })
        assertEquals(ids, batches.flatten())
    }
}
