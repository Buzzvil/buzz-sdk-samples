/*
 * 게임 재화 지갑. 샘플이라 기기에만 둔다.
 * 실제 게임에서 재화를 서버가 관리한다면 claim한 서버가 게임 계정에 바로 더하고, 앱은 결과만 보여 준다.
 */
package com.buzzvil.sample.gameofferwall

import android.content.Context

class Wallet(context: Context) {
    private val prefs = context.getSharedPreferences("wallet", Context.MODE_PRIVATE)

    fun balance(currency: GameCurrency): Int = prefs.getInt(currency.serverName, 0)

    fun add(items: List<RewardItem>) {
        val editor = prefs.edit()
        items.groupBy { it.currency }.forEach { (currency, granted) ->
            editor.putInt(currency.serverName, balance(currency) + granted.sumOf { it.amount })
        }
        editor.apply()
    }
}
