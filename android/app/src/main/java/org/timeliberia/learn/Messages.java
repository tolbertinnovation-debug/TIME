package org.timeliberia.learn;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import java.io.IOException;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * New messages while the app is closed: one notification for each chat, saying who wrote and not
 * what. As with calls, Google carries only the chat's id and the app asks the platform for the rest.
 */
final class Messages {
  static final String CHANNEL = "messages";
  private static final int NEW = 4;
  private static final String SOUNDED = "sounded";
  /** Several messages in a row make one sound. */
  private static final long QUIET_MS = 60_000;

  private Messages() {}

  static void news(Context context, String type, String id, Calls.Lookup lookup) {
    JSONObject news;
    try {
      news = lookup.now(context);
      if (news == null) return;
    } catch (IOException | JSONException e) {
      // Too weak a connection to ask who wrote.
      news = new JSONObject();
    }
    // With the app open in front, the platform shows the count on Messages.
    if (WebActivity.tellShown("{\"type\":\"message\"}")) return;
    show(context, news.optString("title", context.getString(R.string.app_name)), news.optString("text", "You have a new message"),
        ("room".equals(type) ? "/classroom/" : "/messages/") + id);
  }

  static JSONObject whatIsNew(Context context, String type, String id) throws IOException, JSONException {
    JSONObject answer = Calls.ask(context, "/api/messages/news?type=" + type + "&id=" + id);
    return answer == null ? null : answer.optJSONObject("news");
  }

  @SuppressLint("MissingPermission")
  private static void show(Context context, String title, String text, String path) {
    if (!Calls.mayNotify(context)) return;
    Calls.channels(context);
    NotificationManager to = Calls.manager(context);
    long now = System.currentTimeMillis();
    long sounded = 0;
    for (StatusBarNotification shown : to.getActiveNotifications()) {
      if (shown.getId() == NEW && path.equals(shown.getTag())) sounded = shown.getNotification().extras.getLong(SOUNDED);
    }
    boolean again = now - sounded < QUIET_MS;
    Bundle when = new Bundle();
    when.putLong(SOUNDED, again ? sounded : now);
    PendingIntent open = PendingIntent.getActivity(context, path.hashCode(),
        new Intent(Intent.ACTION_VIEW, Uri.parse("https://" + WebActivity.HOST + path), context, WebActivity.class),
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    Notification news = new NotificationCompat.Builder(context, CHANNEL)
        .setSmallIcon(R.drawable.ic_notification)
        .setColor(Color.parseColor("#435E25"))
        .setContentTitle(title)
        .setContentText(text)
        .setCategory(NotificationCompat.CATEGORY_MESSAGE)
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setDefaults(NotificationCompat.DEFAULT_ALL)
        .setOnlyAlertOnce(again)
        .setContentIntent(open)
        .setAutoCancel(true)
        .addExtras(when)
        .build();
    to.notify(path, NEW, news);
  }

  /** The app is open: the platform itself shows what is new. */
  static void clear(Context context) {
    NotificationManager to = Calls.manager(context);
    for (StatusBarNotification shown : to.getActiveNotifications()) {
      if (shown.getId() == NEW) to.cancel(shown.getTag(), NEW);
    }
  }
}
