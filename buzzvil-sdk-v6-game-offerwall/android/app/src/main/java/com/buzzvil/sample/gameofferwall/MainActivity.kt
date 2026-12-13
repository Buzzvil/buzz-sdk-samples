/*
 * 연동 흐름을 한 화면에 모았다.
 * 1. "광고 보고 재화 받기" → 버즈빌 혜택 허브를 연다. 사용자가 광고에 참여하면 버즈빌이 매체 서버로 포스트백을 보낸다.
 * 2. 화면이 앞에 있는 동안 매체 서버 적립함을 주기적으로 보고, 받을 보상 개수를 보여 준다.
 * 3. "받은 보상 가져오기" → 적립함 항목을 claim하고 지갑에 더한다.
 *    지난번 claim이 응답을 받기 전에 끊겼으면 화면을 열 때와 버튼을 누를 때 같은 claimId로 다시 물어 마저 지급한다.
 *    버튼은 대기 claim을 마친 뒤 적립함을 다시 읽어 남은 항목을 새 claim으로 이어 보낸다.
 *
 * 코루틴 취소(CancellationException)는 잡아 삼키지 않고 다시 던진다. 삼키면 화면이 닫힌 뒤에도 화면을 갱신하거나
 * 실패 알림을 띄우려 한다. 보상 손실은 claimId로 막는다.
 */
package com.buzzvil.sample.gameofferwall

import android.os.Bundle
import android.util.Log
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.buzzvil.buzzbenefit.benefithub.BuzzBenefitHub
import com.buzzvil.buzzbenefit.benefithub.BuzzBenefitHubConfig
import com.buzzvil.buzzbenefit.benefithub.BuzzBenefitHubPage
import com.buzzvil.sample.gameofferwall.databinding.ActivityMainBinding
import com.buzzvil.sdk.BuzzvilSdk
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.coroutines.cancellation.CancellationException

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var wallet: Wallet
    private val rewardServer = RewardServer(BuildConfig.REWARD_SERVER_URL)
    private var pendingRewards: List<RewardItem> = emptyList()
    private var claiming = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)
        ViewCompat.setOnApplyWindowInsetsListener(binding.root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        wallet = Wallet(SharedPreferencesWalletStore(this))
        binding.accountText.text = getString(R.string.game_account, GameAccount.userId(this))

        binding.openHubButton.setOnClickListener { withBuzzvilLogin { BuzzBenefitHub.show(this) } }
        binding.claimButton.setOnClickListener { claimRewards(includeNewItems = true) }
        binding.historyButton.setOnClickListener { withBuzzvilLogin { openHistory() } }

        if (wallet.pendingClaim() != null) claimRewards(includeNewItems = false)
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.RESUMED) {
                while (true) {
                    refreshInbox()
                    delay(INBOX_POLL_INTERVAL_MILLIS)
                }
            }
        }
        render()
    }

    private fun openHistory() {
        val config = BuzzBenefitHubConfig.Builder()
            .queryParams(BuzzBenefitHubPage.HISTORY.toRedirectQueryParams())
            .build()
        BuzzBenefitHub.show(context = this, benefitHubConfig = config)
    }

    private fun withBuzzvilLogin(action: () -> Unit) {
        if (BuzzvilSdk.isLoggedIn) {
            action()
            return
        }
        if (!BuzzvilSdk.isInitialized) {
            toast(getString(R.string.sdk_initializing))
            return
        }
        (application as GameOfferwallApp).loginBuzzvil { succeeded ->
            runOnUiThread {
                if (succeeded) action() else toast(getString(R.string.login_failed))
                render()
            }
        }
    }

    private suspend fun refreshInbox() {
        binding.serverStatusText.text = try {
            pendingRewards = rewardServer.inbox(GameAccount.userId(this))
            getString(R.string.server_connected)
        } catch (e: CancellationException) {
            throw e
        } catch (e: RewardServerException) {
            Log.w(TAG, "매체 서버가 적립함 요청을 거절했습니다", e)
            rejectedMessage(e)
        } catch (e: Exception) {
            Log.w(TAG, "적립함을 읽지 못했습니다", e)
            getString(R.string.server_unreachable, BuildConfig.REWARD_SERVER_URL)
        }
        render()
    }

    private fun rejectedMessage(e: RewardServerException): String =
        if (e.error.isEmpty()) {
            getString(R.string.server_rejected, e.status)
        } else {
            getString(R.string.server_rejected_with_error, e.status, e.error)
        }

    private fun claimRewards(includeNewItems: Boolean) {
        if (claiming) return
        claiming = true
        render()
        lifecycleScope.launch {
            try {
                val pendingSettled = wallet.pendingClaim()?.let { settle(it) } ?: true
                if (pendingSettled && includeNewItems) claimNewItems()
            } finally {
                claiming = false
            }
            refreshInbox()
        }
    }

    private suspend fun claimNewItems() {
        val userId = GameAccount.userId(this)
        val ids = try {
            rewardServer.inbox(userId).map { it.id }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.w(TAG, "적립함을 읽지 못해 claim하지 않았습니다", e)
            toast(getString(R.string.claim_failed))
            return
        }
        for (batch in ClaimPolicy.batches(ids)) {
            val claim = wallet.startClaim(userId, batch)
            if (claim == null) {
                toast(getString(R.string.claim_save_failed))
                return
            }
            if (!settle(claim)) return
        }
    }

    private suspend fun settle(claim: PendingClaim): Boolean =
        try {
            val claimed = rewardServer.claim(claim)
            when (wallet.grant(claim.claimId, claimed)) {
                GrantResult.GRANTED -> {
                    toast(getString(R.string.claimed, claimed.size))
                    true
                }
                GrantResult.ALREADY_GRANTED -> true
                GrantResult.SAVE_FAILED -> {
                    toast(getString(R.string.claim_save_failed))
                    false
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: RewardServerException) {
            Log.w(TAG, "매체 서버가 claim을 거절했습니다", e)
            toast(getString(R.string.claim_failed))
            ClaimPolicy.shouldAbandon(e.status, e.error) && wallet.abandonClaim(claim.claimId)
        } catch (e: Exception) {
            Log.w(TAG, "보상을 가져오지 못했습니다. 다음에 같은 claimId로 다시 묻습니다", e)
            toast(getString(R.string.claim_failed))
            false
        }

    private fun render() {
        binding.fuelCount.text = wallet.balance(GameCurrency.FUEL).toString()
        binding.gemCount.text = wallet.balance(GameCurrency.GEM).toString()
        binding.basketCount.text = wallet.balance(GameCurrency.BASKET).toString()
        binding.pendingText.text = getString(R.string.pending_rewards, pendingRewards.size)
        binding.claimButton.isEnabled =
            !claiming && (pendingRewards.isNotEmpty() || wallet.pendingClaim() != null)
        binding.loginStatusText.text = getString(
            if (BuzzvilSdk.isLoggedIn) R.string.login_done else R.string.login_waiting,
        )
    }

    private fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }

    private companion object {
        const val TAG = "GameOfferwallMain"
        const val INBOX_POLL_INTERVAL_MILLIS = 5_000L
    }
}
