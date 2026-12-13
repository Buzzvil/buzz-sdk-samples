/*
 * 매체 서버(이 저장소의 server/)의 적립함 API를 부른다.
 * 샘플이라 사용자 인증 헤더를 붙이지 않는다. 실제 게임은 로그인 세션 토큰을 함께 보내야 한다(README "샘플이 하지 않는 것").
 */
package com.buzzvil.sample.gameofferwall

import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

enum class GameCurrency(val serverName: String) {
    FUEL("fuel"),
    GEM("gem"),
    BASKET("basket");

    companion object {
        fun fromServerName(name: String): GameCurrency? = entries.firstOrNull { it.serverName == name }
    }
}

data class RewardItem(val id: Long, val currency: GameCurrency, val amount: Int, val title: String)

class RewardServer(private val baseUrl: String) {

    suspend fun inbox(userId: String): List<RewardItem> {
        val body = request("GET", "${userPath(userId)}/inbox", requestBody = null)
        return parseItems(JSONObject(body).getJSONArray("items"))
    }

    suspend fun claim(claim: PendingClaim): List<RewardItem> {
        val requestBody = JSONObject()
            .put("claimId", claim.claimId)
            .put("ids", JSONArray(claim.ids))
            .toString()
        val body = request("POST", "${userPath(claim.userId)}/inbox/claim", requestBody)
        return parseItems(JSONObject(body).getJSONArray("claimed"))
    }

    private fun userPath(userId: String): String = "/api/users/${Uri.encode(userId)}"

    private fun parseItems(array: JSONArray): List<RewardItem> =
        (0 until array.length()).mapNotNull { index ->
            val item = array.getJSONObject(index)
            val currency = GameCurrency.fromServerName(item.getString("currency")) ?: return@mapNotNull null
            RewardItem(
                id = item.getLong("id"),
                currency = currency,
                amount = item.getInt("amount"),
                title = item.optString("title"),
            )
        }

    private suspend fun request(method: String, path: String, requestBody: String?): String =
        withContext(Dispatchers.IO) {
            val connection = URL(baseUrl.trimEnd('/') + path).openConnection() as HttpURLConnection
            try {
                connection.requestMethod = method
                connection.connectTimeout = TIMEOUT_MILLIS
                connection.readTimeout = TIMEOUT_MILLIS
                if (requestBody != null) {
                    connection.doOutput = true
                    connection.setRequestProperty("Content-Type", "application/json")
                    connection.outputStream.use { it.write(requestBody.toByteArray()) }
                }
                val status = connection.responseCode
                if (status !in 200..299) throw RewardServerException(status, errorCode(connection))
                connection.inputStream.bufferedReader().use { it.readText() }
            } finally {
                connection.disconnect()
            }
        }

    private fun errorCode(connection: HttpURLConnection): String =
        runCatching {
            val body = connection.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
            JSONObject(body).optString("error")
        }.getOrDefault("")

    private companion object {
        const val TIMEOUT_MILLIS = 10_000
    }
}

class RewardServerException(val status: Int, val error: String) : Exception("매체 서버 응답 $status $error")
