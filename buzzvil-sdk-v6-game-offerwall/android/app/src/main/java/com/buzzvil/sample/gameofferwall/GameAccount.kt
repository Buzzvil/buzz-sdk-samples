/*
 * 게임 계정 id. 버즈빌 SDK 로그인의 userId와 포스트백의 user_id가 이 값이다.
 * 실제 게임은 자기 로그인 계정 id를 쓴다. 이 샘플은 계정 시스템이 없어 설치 때 만든 UUID를 쓴다.
 */
package com.buzzvil.sample.gameofferwall

import android.content.Context
import java.util.UUID

object GameAccount {
    private const val PREFS = "game_account"
    private const val KEY_USER_ID = "user_id"

    fun userId(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.getString(KEY_USER_ID, null)?.let { return it }
        val created = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_USER_ID, created).apply()
        return created
    }
}
