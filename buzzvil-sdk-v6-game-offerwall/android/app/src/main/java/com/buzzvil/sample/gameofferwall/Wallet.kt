/*
 * 게임 재화 지갑과 claim 기록. 샘플이라 기기에만 둔다.
 * 실제 게임에서 재화를 서버가 관리한다면 claim한 서버가 게임 계정에 바로 더하고, 앱은 결과만 보여 준다.
 *
 * 서버가 항목을 가져간 것으로 표시한 뒤 앱이 응답을 받지 못할 수 있다(화면 종료, 응답 유실).
 * 그래서 claim마다 claimId를 만들어 요청하기 전에 먼저 저장해 두고, 끊기면 같은 claimId로 다시 물어 받는다.
 * 서버는 같은 claimId에 같은 항목을 돌려준다(README "보상 받아 가기").
 * - claim을 만든 계정 id도 함께 저장해, 그사이 계정이 바뀌어도 원래 계정으로 다시 묻는다.
 * - 재화 더하기, 지급을 끝낸 claimId 기록, 대기 중인 claim 지우기는 한 번에 저장해 그중 일부만 남지 않게 한다.
 * - 저장에 실패하면 결과로 알려, 저장하지 못한 claim은 보내지 않고 지급하지 못한 claim은 대기로 남긴다.
 * - ClaimPolicy: 서버가 거절한 claim은 다시 보내도 결과가 같은 오류(서버 app.ts가 400과 함께 돌려주는 error 값)일
 *   때만 버린다. 그 밖의 4xx(세션 만료 401·403, 프록시의 404·408·429, 다른 계정에 묶인 409)와 5xx·연결 실패는
 *   나중에 풀릴 수 있어 대기로 남긴다. 버리면 서버가 이미 가져간 보상을 잃는다.
 *   서버는 claim 한 번에 항목 100개까지 받으므로(app.ts CLAIM_MAX_IDS) 그보다 많으면 100개씩 나눠
 *   묶음마다 claimId를 따로 만들어 차례로 보낸다.
 * 저장소(WalletStore)를 바깥에서 받아 SharedPreferences 없이 JVM 단위 테스트로 돌린다.
 */
package com.buzzvil.sample.gameofferwall

import java.util.UUID

interface WalletStore {
    fun getString(key: String): String?
    fun getLong(key: String): Long
    /** 모두 저장하면 true. false면 아무 키도 바뀌지 않아야 한다(Wallet이 대기 claim을 보낼지 이것으로 정한다). */
    fun commit(strings: Map<String, String?>, longs: Map<String, Long>): Boolean
}

data class PendingClaim(val claimId: String, val userId: String, val ids: List<Long>)

enum class GrantResult { GRANTED, ALREADY_GRANTED, SAVE_FAILED }

class Wallet(
    private val store: WalletStore,
    private val newClaimId: () -> String = { UUID.randomUUID().toString() },
) {

    fun balance(currency: GameCurrency): Long = store.getLong(balanceKey(currency))

    fun pendingClaim(): PendingClaim? {
        val claimId = store.getString(KEY_PENDING_CLAIM_ID) ?: return null
        val userId = store.getString(KEY_PENDING_USER_ID) ?: return null
        val ids = store.getString(KEY_PENDING_IDS).orEmpty()
            .split(ID_SEPARATOR)
            .filter { it.isNotEmpty() }
            .map { it.toLong() }
        return PendingClaim(claimId, userId, ids)
    }

    fun startClaim(userId: String, ids: List<Long>): PendingClaim? {
        check(pendingClaim() == null) { "대기 중인 claim을 먼저 마쳐야 합니다" }
        val claim = PendingClaim(newClaimId(), userId, ids)
        val saved = store.commit(
            strings = mapOf(
                KEY_PENDING_CLAIM_ID to claim.claimId,
                KEY_PENDING_USER_ID to claim.userId,
                KEY_PENDING_IDS to ids.joinToString(ID_SEPARATOR),
            ),
            longs = emptyMap(),
        )
        return if (saved) claim else null
    }

    fun grant(claimId: String, items: List<RewardItem>): GrantResult {
        if (store.getString(KEY_LAST_GRANTED_CLAIM_ID) == claimId) return GrantResult.ALREADY_GRANTED
        val balances = items.groupBy { it.currency }.map { (currency, granted) ->
            balanceKey(currency) to balance(currency) + granted.sumOf { it.amount.toLong() }
        }.toMap()
        val saved = store.commit(
            strings = CLEAR_PENDING + (KEY_LAST_GRANTED_CLAIM_ID to claimId),
            longs = balances,
        )
        return if (saved) GrantResult.GRANTED else GrantResult.SAVE_FAILED
    }

    fun abandonClaim(claimId: String): Boolean {
        if (store.getString(KEY_PENDING_CLAIM_ID) != claimId) return true
        return store.commit(strings = CLEAR_PENDING, longs = emptyMap())
    }

    private fun balanceKey(currency: GameCurrency) = "balance_${currency.serverName}"

    private companion object {
        const val KEY_PENDING_CLAIM_ID = "pending_claim_id"
        const val KEY_PENDING_USER_ID = "pending_claim_user_id"
        const val KEY_PENDING_IDS = "pending_claim_item_ids"
        const val KEY_LAST_GRANTED_CLAIM_ID = "last_granted_claim_id"
        const val ID_SEPARATOR = ","
        val CLEAR_PENDING: Map<String, String?> = mapOf(
            KEY_PENDING_CLAIM_ID to null,
            KEY_PENDING_USER_ID to null,
            KEY_PENDING_IDS to null,
        )
    }
}

object ClaimPolicy {
    const val MAX_IDS_PER_CLAIM = 100
    private val PERMANENT_ERRORS = setOf("invalid_user_id", "invalid_json", "invalid_claim_request")

    fun shouldAbandon(status: Int, error: String): Boolean = status == 400 && error in PERMANENT_ERRORS

    fun batches(ids: List<Long>): List<List<Long>> = ids.chunked(MAX_IDS_PER_CLAIM)
}
