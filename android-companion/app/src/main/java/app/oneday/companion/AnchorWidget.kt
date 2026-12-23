package app.oneday.companion

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import java.util.Calendar
import java.util.TimeZone

class AnchorWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val data = CompanionStore.loadPayload(context)
        provideContent {
            AnchorWidgetContent(data)
        }
    }

    @Composable
    private fun AnchorWidgetContent(data: AnchorPayload) {
        val sastHour = Calendar.getInstance(TimeZone.getTimeZone("Africa/Johannesburg"))
            .get(Calendar.HOUR_OF_DAY)
        val openPath = if (sastHour >= 17) "/review" else "/"
        val targetUrl = if (data.appUrl.isNotBlank()) "${data.appUrl}$openPath" else "https://oneday-v2.vercel.app"
        val openIntent = Intent(Intent.ACTION_VIEW, Uri.parse(targetUrl))

        val displayQuote = data.pocketAnchor
            ?: data.dailyIntention
            ?: "Open OneDay after morning practice to set today’s anchor."

        val label = if (data.pocketAnchor != null) "TODAY’S ANCHOR" else "DAILY INTENTION"

        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .background(Color(0xE6141312))
                .cornerRadius(18.dp)
                .padding(14.dp)
                .clickable(actionStartActivity(openIntent)),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = label,
                    style = TextStyle(
                        color = ColorProvider(Color(0xFFC6A477)),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium
                    )
                )
                Spacer(modifier = GlanceModifier.defaultWeight())
                if (data.reviewedToday) {
                    Text(
                        text = "✓ ${data.reviewOutcome ?: "Reviewed"}",
                        style = TextStyle(
                            color = ColorProvider(Color(0xFF6F9477)),
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Medium
                        )
                    )
                }
            }
            Spacer(modifier = GlanceModifier.height(6.dp))
            Text(
                text = displayQuote,
                style = TextStyle(
                    color = ColorProvider(Color(0xFFEAE4DA)),
                    fontSize = 14.sp
                ),
                maxLines = 3
            )
            if (data.pocketAnchor != null && data.dailyIntention != null) {
                Spacer(modifier = GlanceModifier.height(5.dp))
                Text(
                    text = data.dailyIntention,
                    style = TextStyle(
                        color = ColorProvider(Color(0xFF948D82)),
                        fontSize = 11.sp
                    ),
                    maxLines = 1
                )
            }
        }
    }
}

class AnchorWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = AnchorWidget()
}
