package com.buzzvil.sample.gameofferwall

import android.content.SharedPreferences
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Android 구현처럼 commit()이 메모리를 먼저 바꾸고, 디스크 쓰기 결과만 돌려준다. */
private class MemoryFirstPreferences : SharedPreferences {
    val memory = mutableMapOf<String, Any?>()
    var diskWriteFails = false

    override fun getAll(): Map<String, *> = HashMap(memory)
    override fun getString(key: String, defValue: String?): String? = memory[key] as String? ?: defValue
    override fun getStringSet(key: String, defValues: Set<String>?): Set<String>? = defValues
    override fun getInt(key: String, defValue: Int): Int = defValue
    override fun getLong(key: String, defValue: Long): Long = memory[key] as Long? ?: defValue
    override fun getFloat(key: String, defValue: Float): Float = defValue
    override fun getBoolean(key: String, defValue: Boolean): Boolean = defValue
    override fun contains(key: String): Boolean = key in memory
    override fun edit(): SharedPreferences.Editor = Editor()
    override fun registerOnSharedPreferenceChangeListener(l: SharedPreferences.OnSharedPreferenceChangeListener) = Unit
    override fun unregisterOnSharedPreferenceChangeListener(l: SharedPreferences.OnSharedPreferenceChangeListener) = Unit

    private inner class Editor : SharedPreferences.Editor {
        private val changes = mutableMapOf<String, Any?>()

        override fun putString(key: String, value: String?) = apply { changes[key] = value }
        override fun putStringSet(key: String, values: Set<String>?) = apply { changes[key] = values }
        override fun putInt(key: String, value: Int) = apply { changes[key] = value }
        override fun putLong(key: String, value: Long) = apply { changes[key] = value }
        override fun putFloat(key: String, value: Float) = apply { changes[key] = value }
        override fun putBoolean(key: String, value: Boolean) = apply { changes[key] = value }
        override fun remove(key: String) = apply { changes[key] = null }
        override fun clear() = apply { memory.keys.forEach { changes[it] = null } }
        override fun apply() {
            commit()
        }

        override fun commit(): Boolean {
            changes.forEach { (key, value) -> if (value == null) memory.remove(key) else memory[key] = value }
            return !diskWriteFails
        }
    }
}

class SharedPreferencesWalletStoreTest {
    private val prefs = MemoryFirstPreferences()
    private val wallet = Wallet(SharedPreferencesWalletStore(prefs), newClaimId = { "claim-1" })

    @Test
    fun `디스크에 저장하지 못한 claim은 메모리에도 대기 claim으로 남지 않는다`() {
        prefs.diskWriteFails = true

        val claim = wallet.startClaim("user:1", listOf(3L))

        assertNull(claim)
        assertNull(wallet.pendingClaim())
    }

    @Test
    fun `디스크에 저장하지 못한 지급은 잔액과 대기 claim을 저장 전 값으로 둔다`() {
        val claim = wallet.startClaim("user:1", listOf(3L))!!
        prefs.diskWriteFails = true

        wallet.grant(claim.claimId, listOf(RewardItem(3L, GameCurrency.GEM, 5, title = "")))

        assertEquals(0L, wallet.balance(GameCurrency.GEM))
        assertEquals(claim, wallet.pendingClaim())
    }

    @Test
    fun `저장에 실패한 지급은 디스크가 돌아온 뒤 다시 지급하면 한 번 더해진다`() {
        val claim = wallet.startClaim("user:1", listOf(3L))!!
        val items = listOf(RewardItem(3L, GameCurrency.GEM, 5, title = ""))
        prefs.diskWriteFails = true
        wallet.grant(claim.claimId, items)
        prefs.diskWriteFails = false

        val result = wallet.grant(claim.claimId, items)

        assertEquals(GrantResult.GRANTED, result)
        assertEquals(5L, wallet.balance(GameCurrency.GEM))
        assertNull(wallet.pendingClaim())
    }
}
