/*
 * Android SharedPreferences의 commit()은 메모리 값을 먼저 바꾼 뒤 디스크에 쓴다. 디스크 쓰기에 실패해 false를
 * 돌려줘도 메모리에는 새 값이 남아, 저장하지 못한 claim을 다음 버튼 입력이 서버로 보낼 수 있다.
 * 그래서 실패하면 바꾸려던 키를 원래 값으로 되돌려 WalletStore.commit의 "false면 아무것도 바뀌지 않음"을 지킨다.
 */
package com.buzzvil.sample.gameofferwall

import android.content.Context
import android.content.SharedPreferences

class SharedPreferencesWalletStore(private val prefs: SharedPreferences) : WalletStore {

    constructor(context: Context) : this(context.getSharedPreferences("wallet", Context.MODE_PRIVATE))

    override fun getString(key: String): String? = prefs.getString(key, null)

    override fun getLong(key: String): Long = prefs.getLong(key, 0L)

    override fun commit(strings: Map<String, String?>, longs: Map<String, Long>): Boolean {
        val keys = strings.keys + longs.keys
        val before = prefs.all.filterKeys { it in keys }
        val editor = prefs.edit()
        strings.forEach { (key, value) -> if (value == null) editor.remove(key) else editor.putString(key, value) }
        longs.forEach { (key, value) -> editor.putLong(key, value) }
        if (editor.commit()) return true
        restore(keys, before)
        return false
    }

    private fun restore(keys: Set<String>, before: Map<String, Any?>) {
        val editor = prefs.edit()
        keys.forEach { key ->
            when (val old = before[key]) {
                is String -> editor.putString(key, old)
                is Long -> editor.putLong(key, old)
                else -> editor.remove(key)
            }
        }
        editor.commit()
    }
}
