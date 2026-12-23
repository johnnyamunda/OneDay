package app.oneday.companion

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class AnchorPayload(
    val dateKey: String,
    val pocketAnchor: String?,
    val pocketSource: String?,
    val dailyIntention: String?,
    val reviewedToday: Boolean,
    val reviewOutcome: String?,
    val middayNudgeTime: String,
    val eveningNudgeTime: String,
    val appUrl: String
)

object CompanionStore {
    private const val PREFS = "oneday_companion_prefs"

    fun saveConfig(context: Context, baseUrl: String, token: String) {
        val cleanUrl = baseUrl.trim().trimEnd('/')
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("base_url", cleanUrl)
            .putString("token", token.trim())
            .apply()
    }

    fun getBaseUrl(context: Context): String =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("base_url", "") ?: ""

    fun getToken(context: Context): String =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("token", "") ?: ""

    fun savePayload(context: Context, p: AnchorPayload) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("date_key", p.dateKey)
            .putString("pocket_anchor", p.pocketAnchor)
            .putString("pocket_source", p.pocketSource)
            .putString("daily_intention", p.dailyIntention)
            .putBoolean("reviewed_today", p.reviewedToday)
            .putString("review_outcome", p.reviewOutcome)
            .putString("midday_time", p.middayNudgeTime)
            .putString("evening_time", p.eveningNudgeTime)
            .apply()
    }

    fun loadPayload(context: Context): AnchorPayload {
        val sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return AnchorPayload(
            dateKey = sp.getString("date_key", "") ?: "",
            pocketAnchor = sp.getString("pocket_anchor", null),
            pocketSource = sp.getString("pocket_source", null),
            dailyIntention = sp.getString("daily_intention", null),
            reviewedToday = sp.getBoolean("reviewed_today", false),
            reviewOutcome = sp.getString("review_outcome", null),
            middayNudgeTime = sp.getString("midday_time", "13:00") ?: "13:00",
            eveningNudgeTime = sp.getString("evening_time", "20:00") ?: "20:00",
            appUrl = sp.getString("base_url", "") ?: ""
        )
    }

    fun fetchToday(context: Context): AnchorPayload? {
        val baseUrl = getBaseUrl(context)
        val token = getToken(context)
        if (baseUrl.isBlank() || token.isBlank()) return null

        val conn = (URL("$baseUrl/api/widget/today").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            setRequestProperty("X-OneDay-Widget-Token", token)
            connectTimeout = 10000
            readTimeout = 10000
        }
        return try {
            if (conn.responseCode != 200) return null
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            val payload = AnchorPayload(
                dateKey = json.optString("dateKey"),
                pocketAnchor = json.optString("pocketAnchor").takeIf { it.isNotBlank() && it != "null" },
                pocketSource = json.optString("pocketSource").takeIf { it.isNotBlank() && it != "null" },
                dailyIntention = json.optString("dailyIntention").takeIf { it.isNotBlank() && it != "null" },
                reviewedToday = json.optBoolean("reviewedToday", false),
                reviewOutcome = json.optString("reviewOutcome").takeIf { it.isNotBlank() && it != "null" },
                middayNudgeTime = json.optString("middayNudgeTime", "13:00"),
                eveningNudgeTime = json.optString("eveningNudgeTime", "20:00"),
                appUrl = baseUrl
            )
            savePayload(context, payload)
            payload
        } catch (_: Exception) {
            null
        } finally {
            conn.disconnect()
        }
    }
}
