package org.timeliberia.learn;

import android.Manifest;
import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * Keeps a call going while the phone is locked or another app is in front. It runs only during a
 * call, with a notification that says so.
 */
public class InCallService extends Service {
  static void start(Context context) {
    if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) return;
    try {
      androidx.core.content.ContextCompat.startForegroundService(context, new Intent(context, InCallService.class));
    } catch (RuntimeException e) {
      // The phone refused: the call works while the app is in front.
      android.util.Log.w("TIME", "The call stops when the app is left", e);
    }
  }

  static void stop(Context context) {
    context.stopService(new Intent(context, InCallService.class));
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    Calls.channels(this);
    PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, WebActivity.class), PendingIntent.FLAG_IMMUTABLE);
    Notification during = new NotificationCompat.Builder(this, Calls.IN_CALL)
        .setSmallIcon(R.drawable.ic_notification)
        .setColor(Color.parseColor("#435E25"))
        .setContentTitle("Call in progress")
        .setContentText("Tap to return to TIME Learning")
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setContentIntent(open)
        .setOngoing(true)
        .build();
    try {
      ServiceCompat.startForeground(this, 3, during, Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0);
    } catch (RuntimeException e) {
      android.util.Log.w("TIME", "The call stops when the app is left", e);
      stopSelf();
    }
    return START_NOT_STICKY;
  }

  /** The app was swept away, and the call with it. */
  @Override
  public void onTaskRemoved(Intent rootIntent) {
    stopSelf();
  }

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }
}
