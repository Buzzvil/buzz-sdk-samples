/*
 * 버즈빌 SDK는 Application.onCreate()에서 다른 SDK 함수보다 먼저 초기화한다.
 *
 * 초기화는 비동기로 끝나므로 로그인은 초기화가 끝난 뒤 해야 한다. initialize의 마지막 인자(onCompleted)가
 * 초기화가 끝나면 불리므로 거기서 로그인한다.
 */
package com.buzzvil.sample.gameofferwall

import android.app.Application
import android.util.Log
import com.buzzvil.buzzbenefit.BuzzBenefitConfig
import com.buzzvil.sdk.BuzzvilSdk
import com.buzzvil.sdk.BuzzvilSdkLoginListener
import com.buzzvil.sdk.BuzzvilSdkUser

class GameOfferwallApp : Application() {

    override fun onCreate() {
        super.onCreate()
        BuzzvilSdk.initialize(
            application = this,
            buzzBenefitConfig = BuzzBenefitConfig.Builder(BuildConfig.BUZZVIL_APP_ID).build(),
            onCompleted = { loginBuzzvil() },
        )
    }

    fun loginBuzzvil(onResult: (succeeded: Boolean) -> Unit = {}) {
        val user = BuzzvilSdkUser(userId = GameAccount.userId(this))
        BuzzvilSdk.login(
            buzzvilSdkUser = user,
            listener = object : BuzzvilSdkLoginListener {
                override fun onSuccess() {
                    Log.i(TAG, "버즈빌 SDK 로그인 성공")
                    onResult(true)
                }

                override fun onFailure(errorType: BuzzvilSdkLoginListener.ErrorType) {
                    Log.w(TAG, "버즈빌 SDK 로그인 실패: $errorType")
                    onResult(false)
                }
            },
        )
    }

    private companion object {
        const val TAG = "GameOfferwallApp"
    }
}
