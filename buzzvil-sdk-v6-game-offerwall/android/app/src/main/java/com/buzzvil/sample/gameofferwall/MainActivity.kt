/*
 * 연동 흐름을 한 화면에 모았다.
 * 1. "광고 보고 재화 받기" → 버즈빌 혜택 허브를 연다. 사용자가 광고에 참여하면 버즈빌이 매체 서버로 포스트백을 보낸다.
 * 2. 화면이 앞에 있는 동안 매체 서버 적립함을 주기적으로 보고, 받을 보상 개수를 보여 준다.
 * 3. "받은 보상 가져오기" → 적립함 항목을 claim하고 지갑에 더한다.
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

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var wallet: Wallet
    private val rewardServer = RewardServer(BuildConfig.REWARD_SERVER_URL)
    private var pendingRewards: List<RewardItem> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)
        ViewCompat.setOnApplyWindowInsetsListener(binding.root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        wallet = Wallet(this)
        binding.accountText.text = getString(R.string.game_account, GameAccount.userId(this))

        binding.openHubButton.setOnClickListener { withBuzzvilLogin { BuzzBenefitHub.show(this) } }
        binding.claimButton.setOnClickListener { claimPendingRewards() }
        binding.historyButton.setOnClickListener { withBuzzvilLogin { openHistory() } }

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
        (application as GameOfferwallApp).loginBuzzvil { succeeded ->
            runOnUiThread {
                if (succeeded) action() else toast(getString(R.string.login_failed))
                render()
            }
        }
    }

    private suspend fun refreshInbox() {
        try {
            pendingRewards = rewardServer.inbox(GameAccount.userId(this))
            binding.serverStatusText.text = getString(R.string.server_connected)
        } catch (e: Exception) {
            Log.w(TAG, "적립함을 읽지 못했습니다", e)
            binding.serverStatusText.text = getString(R.string.server_unreachable, BuildConfig.REWARD_SERVER_URL)
        }
        render()
    }

    private fun claimPendingRewards() {
        val ids = pendingRewards.map { it.id }
        if (ids.isEmpty()) return
        binding.claimButton.isEnabled = false
        lifecycleScope.launch {
            try {
                val claimed = rewardServer.claim(GameAccount.userId(this@MainActivity), ids)
                wallet.add(claimed)
                toast(getString(R.string.claimed, claimed.size))
            } catch (e: Exception) {
                Log.w(TAG, "보상을 가져오지 못했습니다", e)
                toast(getString(R.string.claim_failed))
            }
            refreshInbox()
        }
    }

    private fun render() {
        binding.fuelCount.text = wallet.balance(GameCurrency.FUEL).toString()
        binding.gemCount.text = wallet.balance(GameCurrency.GEM).toString()
        binding.basketCount.text = wallet.balance(GameCurrency.BASKET).toString()
        binding.pendingText.text = getString(R.string.pending_rewards, pendingRewards.size)
        binding.claimButton.isEnabled = pendingRewards.isNotEmpty()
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
