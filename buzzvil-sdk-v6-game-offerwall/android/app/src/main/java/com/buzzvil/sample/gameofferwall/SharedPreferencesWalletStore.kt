package com.buzzvil.sample.gameofferwall

import android.content.Context

class SharedPreferencesWalletStore(context: Context) : WalletStore {
    private val prefs = context.getSharedPreferences("wallet", Context.MODE_PRIVATE)

    override fun getString(key: String): String? = prefs.getString(key, null)

    override fun getLong(key: String): Long = prefs.getLong(key, 0L)

    override fun commit(strings: Map<String, String?>, longs: Map<String, Long>): Boolean {
        val editor = prefs.edit()
        strings.forEach { (key, value) -> if (value == null) editor.remove(key) else editor.putString(key, value) }
        longs.forEach { (key, value) -> editor.putLong(key, value) }
        return editor.commit()
    }
}
