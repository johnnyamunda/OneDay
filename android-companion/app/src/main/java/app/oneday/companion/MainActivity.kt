package app.oneday.companion

import android.Manifest
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val notifPerm = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {}

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notifPerm.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        setContent {
            var baseUrl by remember {
                mutableStateOf(
                    CompanionStore.getBaseUrl(this).ifBlank { "https://oneday-v2.vercel.app" }
                )
            }
            var token by remember { mutableStateOf(CompanionStore.getToken(this)) }
            var status by remember { mutableStateOf("Paste your OneDay v2 URL and Widget Sync Token from Settings once.") }

            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = Color(0xFFC6A477),
                    onPrimary = Color(0xFF11100F),
                    background = Color(0xFF11100F),
                    surface = Color(0xFF1A1816),
                    onBackground = Color(0xFFEAE4DA),
                    onSurface = Color(0xFFEAE4DA)
                )
            ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xFF11100F))
                    .systemBarsPadding()
                    .padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Text(
                    text = "OneDay Companion",
                    color = Color(0xFFEAE4DA),
                    fontSize = 26.sp,
                    fontWeight = FontWeight.Medium
                )
                Text(
                    text = "Powers your Samsung home-screen anchor widget and exact daily nudges.",
                    color = Color(0xFF948D82),
                    fontSize = 14.sp
                )

                OutlinedTextField(
                    value = baseUrl,
                    onValueChange = { baseUrl = it },
                    label = { Text("OneDay URL") },
                    placeholder = { Text("https://oneday-v2.vercel.app") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = token,
                    onValueChange = { token = it },
                    label = { Text("Widget Sync Token") },
                    modifier = Modifier.fillMaxWidth()
                )

                Button(
                    onClick = {
                        CompanionStore.saveConfig(this@MainActivity, baseUrl, token)
                        status = "Syncing..."
                        CoroutineScope(Dispatchers.IO).launch {
                            val payload = CompanionStore.fetchToday(this@MainActivity)
                            if (payload != null) {
                                AnchorWidget().updateAll(this@MainActivity)
                                NudgeScheduler.scheduleDailyAlarms(
                                    this@MainActivity,
                                    payload.middayNudgeTime,
                                    payload.eveningNudgeTime
                                )
                                SyncWorker.enqueuePeriodic(this@MainActivity)
                                runOnUiThread {
                                    status = "Synced! Midday (${payload.middayNudgeTime}) and Evening (${payload.eveningNudgeTime}) nudges scheduled. Add the OneDay Daily Anchor widget to your home screen."
                                }
                            } else {
                                runOnUiThread {
                                    status = "Could not connect. Check the URL and token from Settings."
                                }
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFFC6A477),
                        contentColor = Color(0xFF11100F)
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Sync & Enable Nudges")
                }

                Text(
                    text = status,
                    color = Color(0xFFC6A477),
                    fontSize = 13.sp
                )
            }
            }
        }
    }
}
