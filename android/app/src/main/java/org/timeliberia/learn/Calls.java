package org.timeliberia.learn;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import android.webkit.CookieManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.Person;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * An incoming call on this phone. The news from Google carries only the call's id: the app asks the
 * platform, as the person signed in, who is calling and whether it still rings.
 */
final class Calls {
  static final String RINGING = "ringing";
  static final String MISSED = "missed";
  static final String IN_CALL = "in-call";
  static final String ID = "id";
  static final String FROM = "from";
  static final String WHAT = "what";
  static final String DIRECT = "direct";
  static final int RING_MS = 60_000;
  private static final int RING = 1;
  private static final int MISS = 2;

  /** Who is calling now: null when nobody is (or nobody is signed in). */
  interface Lookup {
    JSONObject now(Context context) throws IOException, JSONException;
  }

  private Calls() {}

  static boolean isId(String id) {
    return id != null && id.matches("[A-Za-z0-9_-]{1,64}");
  }

  static void news(Context context, String type, String id, Lookup lookup) {
    if (!isId(id)) return;
    if ("ended".equals(type)) {
      stop(context, id, true);
    } else if ("answered".equals(type)) {
      stop(context, id, false);
    } else if ("call".equals(type)) {
      JSONObject call;
      try {
        call = lookup.now(context);
        if (call == null) return;
      } catch (IOException | JSONException e) {
        // Too weak a connection to ask who it is: ring anyway.
        call = new JSONObject();
      }
      // With the app open in front, the platform shows the call itself.
      if (WebActivity.tellShown("{\"type\":\"call\"}")) return;
      ring(context, call.optString("id", id), call);
    }
  }

  static JSONObject whoIsCalling(Context context) throws IOException, JSONException {
    JSONObject answer = ask(context, "/api/calls/ringing");
    return answer == null ? null : answer.optJSONObject("ring");
  }

  /** Asks the platform as the person signed in on this phone; null when nobody is. */
  static JSONObject ask(Context context, String path) throws IOException, JSONException {
    HttpURLConnection to = open(context, path);
    try {
      if (to.getResponseCode() == 401) return null;
      if (to.getResponseCode() != 200) throw new IOException("Answered " + to.getResponseCode());
      ByteArrayOutputStream text = new ByteArrayOutputStream();
      try (InputStream in = to.getInputStream()) {
        byte[] part = new byte[4096];
        for (int n; (n = in.read(part)) > 0; ) text.write(part, 0, n);
      }
      return new JSONObject(new String(text.toByteArray(), StandardCharsets.UTF_8));
    } finally {
      to.disconnect();
    }
  }

  static void tellDeclined(Context context, String id) throws IOException {
    HttpURLConnection to = open(context, "/api/calls/" + id + "/decline");
    try {
      to.setRequestMethod("POST");
      to.setDoOutput(true);
      to.setFixedLengthStreamingMode(0);
      to.getOutputStream().close();
      to.getResponseCode();
    } finally {
      to.disconnect();
    }
  }

  private static HttpURLConnection open(Context context, String path) throws IOException {
    String url = "https://" + WebActivity.HOST + path;
    HttpURLConnection to = (HttpURLConnection) new URL(url).openConnection();
    to.setConnectTimeout(6000);
    to.setReadTimeout(6000);
    // Never carry the sign-in to another address.
    to.setInstanceFollowRedirects(false);
    String cookie = CookieManager.getInstance().getCookie(url);
    if (cookie != null) to.setRequestProperty("Cookie", cookie);
    to.setRequestProperty("User-Agent", "TIMELearningApp/" + BuildConfig.VERSION_NAME);
    return to;
  }

  static void channels(Context context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
    NotificationChannel ringing = new NotificationChannel(RINGING, "Incoming calls", NotificationManager.IMPORTANCE_HIGH);
    ringing.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
    ringing.enableVibration(true);
    ringing.setVibrationPattern(new long[] {0, 800, 600, 800, 600});
    ringing.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
    NotificationManager to = manager(context);
    to.createNotificationChannel(ringing);
    to.createNotificationChannel(new NotificationChannel(MISSED, "Missed calls", NotificationManager.IMPORTANCE_DEFAULT));
    to.createNotificationChannel(new NotificationChannel(Messages.CHANNEL, "New messages", NotificationManager.IMPORTANCE_HIGH));
    to.createNotificationChannel(new NotificationChannel(IN_CALL, "Call in progress", NotificationManager.IMPORTANCE_LOW));
  }

  static boolean mayNotify(Context context) {
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
        || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
  }

  @SuppressLint("MissingPermission")
  static void ring(Context context, String id, JSONObject call) {
    if (!mayNotify(context)) return;
    channels(context);
    String from = call.optString("from", "");
    if (from.isEmpty()) from = context.getString(R.string.app_name);
    String what = "VIDEO".equals(call.optString("kind")) ? "Video call" : "Voice call";
    if (!call.isNull("where")) what += " · " + call.optString("where");
    boolean direct = call.optBoolean("direct", true);
    Bundle about = new Bundle();
    about.putString(ID, id);
    about.putString(FROM, from);
    about.putString(WHAT, what);
    about.putBoolean(DIRECT, direct);

    PendingIntent screen = PendingIntent.getActivity(context, id.hashCode(),
        new Intent(context, RingActivity.class).putExtras(about).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    PendingIntent answer = PendingIntent.getActivity(context, id.hashCode(), answerIntent(context, id),
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    PendingIntent decline = PendingIntent.getBroadcast(context, id.hashCode(), declineIntent(context, id, direct),
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

    Notification ringing = new NotificationCompat.Builder(context, RINGING)
        .setSmallIcon(R.drawable.ic_notification)
        .setColor(Color.parseColor("#435E25"))
        .setContentTitle(from)
        .setContentText(what)
        .setStyle(NotificationCompat.CallStyle.forIncomingCall(new Person.Builder().setName(from).setImportant(true).build(), decline, answer))
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), android.media.AudioManager.STREAM_RING)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setContentIntent(screen)
        .setFullScreenIntent(screen, true)
        .setOngoing(true)
        .setTimeoutAfter(RING_MS)
        .addExtras(about)
        .build();
    // The ringtone repeats until it is answered.
    ringing.flags |= Notification.FLAG_INSISTENT;
    manager(context).notify(id, RING, ringing);
  }

  /** Stops the ringing, if this call is ringing here; the caller gave up when it was missed. */
  static void stop(Context context, String id, boolean missed) {
    NotificationManager to = manager(context);
    for (StatusBarNotification shown : to.getActiveNotifications()) {
      if (shown.getId() != RING || !id.equals(shown.getTag())) continue;
      to.cancel(id, RING);
      if (!missed) continue;
      Bundle about = shown.getNotification().extras;
      PendingIntent open = PendingIntent.getActivity(context, 0,
          new Intent(Intent.ACTION_VIEW, Uri.parse("https://" + WebActivity.HOST + "/notifications"), context, WebActivity.class),
          PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
      to.notify(id, MISS, new NotificationCompat.Builder(context, MISSED)
          .setSmallIcon(R.drawable.ic_notification)
          .setColor(Color.parseColor("#435E25"))
          .setContentTitle("Missed call from " + about.getString(FROM))
          .setContentText(about.getString(WHAT))
          .setCategory(NotificationCompat.CATEGORY_MISSED_CALL)
          .setContentIntent(open)
          .setAutoCancel(true)
          .build());
    }
    RingActivity.close(id);
  }

  static Intent answerIntent(Context context, String id) {
    return new Intent(Intent.ACTION_VIEW, Uri.parse("https://" + WebActivity.HOST + "/call/" + id), context, WebActivity.class)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
  }

  static Intent declineIntent(Context context, String id, boolean direct) {
    return new Intent(context, DeclineReceiver.class).putExtra(ID, id).putExtra(DIRECT, direct);
  }

  /** The call a platform address opens, or null. */
  static String callIn(String url) {
    Uri at = url == null ? null : Uri.parse(url);
    if (at == null || !WebActivity.HOST.equals(at.getHost()) || at.getPathSegments().size() != 2) return null;
    return "call".equals(at.getPathSegments().get(0)) ? at.getPathSegments().get(1) : null;
  }

  static NotificationManager manager(Context context) {
    return (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
  }
}
