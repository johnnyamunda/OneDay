package app.oneday.companion

import android.content.Context
import androidx.glance.appwidget.updateAll
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

class SyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val payload = CompanionStore.fetchToday(applicationContext) ?: return Result.retry()
        AnchorWidget().updateAll(applicationContext)
        NudgeScheduler.scheduleDailyAlarms(
            applicationContext,
            payload.middayNudgeTime,
            payload.eveningNudgeTime
        )
        return Result.success()
    }

    companion object {
        fun enqueuePeriodic(context: Context) {
            val req = PeriodicWorkRequestBuilder<SyncWorker>(1, TimeUnit.HOURS).build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                "oneday_widget_sync",
                ExistingPeriodicWorkPolicy.UPDATE,
                req
            )
        }
    }
}
