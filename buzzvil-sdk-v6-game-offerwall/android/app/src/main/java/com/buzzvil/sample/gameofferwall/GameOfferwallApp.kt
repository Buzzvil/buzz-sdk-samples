/*
 * 버즈빌 SDK는 Application.onCreate()에서 다른 SDK 함수보다 먼저 초기화한다.
 *
 * 초기화는 비동기로 끝나므로 initialize 바로 뒤에 login을 부르면 NOT_INITIALIZED로 실패할 수 있다.
 * SDK 6.10.2의 initialize는 세 번째 인자로 초기화가 끝났을 때 부를 함수(onCompleted)를 받아 거기서 로그인한다.
 * 이 인자는 공개 문서에 없어 SDK를 올릴 때 시그니처가 그대로인지 확인해야 한다(README "주의").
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
