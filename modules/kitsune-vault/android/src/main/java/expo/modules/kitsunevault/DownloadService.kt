package expo.modules.kitsunevault

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat

/**
 * Foreground service whose only job is to hold the download notification. While it runs,
 * Android keeps the app process (and the JS download queue) alive in the background.
 */
class DownloadService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val state = DownloadNotifications.lastState ?: run {
      stopSelf()
      return START_NOT_STICKY
    }
    val notification = DownloadNotifications.build(this, state)
    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0
    ServiceCompat.startForeground(this, DownloadNotifications.PROGRESS_ID, notification, type)
    return START_NOT_STICKY
  }

  override fun onTimeout(startId: Int) {
    // Android 15 caps dataSync services; stop cleanly instead of crashing
    stopSelf()
  }
}

/** Notification taps on "Pause" come back to JS as an event. */
class DownloadActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.getStringExtra("action") ?: return
    KitsuneVaultModule.instance?.emitAction(action)
  }
}

data class NotificationState(
  val title: String,
  val text: String,
  val progress: Int, // 0-100, or -1 for indeterminate
  val subText: String?,
)

object DownloadNotifications {
  const val CHANNEL_ID = "downloads"
  const val PROGRESS_ID = 4201
  const val DONE_ID = 4202
  var lastState: NotificationState? = null

  fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java)
    if (manager.getNotificationChannel(CHANNEL_ID) == null) {
      manager.createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "Downloads", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Progress of episode downloads"
          setShowBadge(false)
        },
      )
    }
  }

  private fun openAppIntent(context: Context): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    launch.data = android.net.Uri.parse("kitsune://downloads")
    launch.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    return PendingIntent.getActivity(context, 1, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun actionIntent(context: Context, action: String, requestCode: Int): PendingIntent {
    val intent = Intent(context, DownloadActionReceiver::class.java).putExtra("action", action)
    return PendingIntent.getBroadcast(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun build(context: Context, state: NotificationState) =
    NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setContentTitle(state.title)
      .setContentText(state.text)
      .setSubText(state.subText)
      .setOnlyAlertOnce(true)
      .setOngoing(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setProgress(100, state.progress.coerceIn(0, 100), state.progress < 0)
      .setContentIntent(openAppIntent(context))
      .addAction(0, "Pause", actionIntent(context, "pause", 10))
      .build()

  fun update(context: Context, state: NotificationState) {
    ensureChannel(context)
    val wasRunning = lastState != null
    lastState = state
    if (!wasRunning) {
      val intent = Intent(context, DownloadService::class.java)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
      } catch (e: Exception) {
        // Android 12+ forbids starting it from the background; try again on the next update
        lastState = null
      }
    } else if (NotificationManagerCompat.from(context).areNotificationsEnabled()) {
      NotificationManagerCompat.from(context).notify(PROGRESS_ID, build(context, state))
    }
  }

  fun stop(context: Context, doneTitle: String?, doneText: String?) {
    lastState = null
    context.stopService(Intent(context, DownloadService::class.java))
    NotificationManagerCompat.from(context).cancel(PROGRESS_ID)
    if (doneTitle != null && NotificationManagerCompat.from(context).areNotificationsEnabled()) {
      ensureChannel(context)
      val done = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.stat_sys_download_done)
        .setContentTitle(doneTitle)
        .setContentText(doneText)
        .setAutoCancel(true)
        .setContentIntent(openAppIntent(context))
        .build()
      NotificationManagerCompat.from(context).notify(DONE_ID, done)
    }
  }
}
