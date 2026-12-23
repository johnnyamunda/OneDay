package app.oneday.companion

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import java.util.Calendar
import java.util.TimeZone

object NudgeScheduler {
    const val CHANNEL_ID = "oneday_nudges"
    const val REQ_MIDDAY = 1300
    const val REQ_EVENING = 2000

    fun ensureChannel(context: Context) {
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID,
            "OneDay Daily Anchors",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Quiet midday anchor and evening review reminders."
        }
        mgr.createNotificationChannel(channel)
    }

    fun scheduleDailyAlarms(context: Context, middayTime: String, eveningTime: String) {
        ensureChannel(context)
        scheduleOne(context, REQ_MIDDAY, middayTime, "midday")
        scheduleOne(context, REQ_EVENING, eveningTime, "evening")
    }

    private fun scheduleOne(context: Context, requestCode: Int, hhmm: String, kind: String) {
        val parts = hhmm.split(":")
        val hour = parts.getOrNull(0)?.toIntOrNull() ?: if (kind == "midday") 13 else 20
        val minute = parts.getOrNull(1)?.toIntOrNull() ?: 0

        val tz = TimeZone.getTimeZone("Africa/Johannesburg")
        val cal = Calendar.getInstance(tz).apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= System.currentTimeMillis()) {
                add(Calendar.DAY_OF_YEAR, 1)
            }
        }

        val intent = Intent(context, NudgeReceiver::class.java).apply {
            putExtra("kind", kind)
        }
        val pi = PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val alarm = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarm.canScheduleExactAlarms()) {
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
            } else {
                alarm.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
            }
        } catch (_: SecurityException) {
            alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
        }
    }
}

class NudgeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val kind = intent.getStringExtra("kind") ?: "midday"
        val pendingResult = goAsync()
        Thread {
            try {
                val payload = CompanionStore.fetchToday(context) ?: CompanionStore.loadPayload(context)
                if (kind == "evening" && payload.reviewedToday) {
                    // Already reviewed today — stay quiet!
                } else {
                    NudgeScheduler.ensureChannel(context)
                    val title = if (kind == "evening") {
                        "Evening Daily Review"
                    } else if (payload.pocketAnchor != null) {
                        "Today’s Anchor"
                    } else {
                        "Daily Intention"
                    }

                    val text = if (kind == "evening") {
                        "How did today’s intention unfold? Tap to reflect quietly."
                    } else {
                        payload.pocketAnchor
                            ?: payload.dailyIntention
                            ?: "Pause quietly and return to Christ in this moment."
                    }

                    val path = if (kind == "evening") "/review" else "/"
                    val tapUrl = if (payload.appUrl.isNotBlank()) "${payload.appUrl}$path" else "https://oneday-v2.vercel.app$path"
                    val openPi = PendingIntent.getActivity(
                        context,
                        kind.hashCode(),
                        Intent(Intent.ACTION_VIEW, Uri.parse(tapUrl)),
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    )

                    val notif = NotificationCompat.Builder(context, NudgeScheduler.CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_anchor)
                        .setColor(0xFFC6A477.toInt())
                        .setContentTitle(title)
                        .setContentText(text)
                        .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                        .setContentIntent(openPi)
                        .setAutoCancel(true)
                        .build()

                    val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                    mgr.notify(if (kind == "evening") 2002 else 2001, notif)
                }
                NudgeScheduler.scheduleDailyAlarms(
                    context,
                    payload.middayNudgeTime,
                    payload.eveningNudgeTime
                )
            } finally {
                pendingResult.finish()
            }
        }.start()
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            val payload = CompanionStore.loadPayload(context)
            NudgeScheduler.scheduleDailyAlarms(
                context,
                payload.middayNudgeTime,
                payload.eveningNudgeTime
            )
        }
    }
}
