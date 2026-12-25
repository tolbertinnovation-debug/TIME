package org.timeliberia.learn;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.Manifest;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.TextView;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;

// Calls coming in and going on, on simulated phones.
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {26, 30, 33, 35, 36})
public class CallsTest {
  private Application app;

  @Before
  public void allowNotifications() {
    app = RuntimeEnvironment.getApplication();
    Shadows.shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS);
  }

  private static JSONObject ama() throws org.json.JSONException {
    return new JSONObject("{\"id\":\"c1\",\"kind\":\"VIDEO\",\"from\":\"Ama Kollie\",\"where\":null,\"direct\":true}");
  }

  private List<Notification> shown() {
    return Shadows.shadowOf((NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE)).getAllNotifications();
  }

  private static String title(Notification n) {
    return String.valueOf(n.extras.getCharSequence(Notification.EXTRA_TITLE));
  }

  @Test
  public void ringsWithTheAppClosedAndShowsAMissedCall() {
    Calls.news(app, "call", "c1", c -> ama());
    assertEquals(1, shown().size());
    Notification ring = shown().get(0);
    assertEquals(Calls.RINGING, ring.getChannelId());
    assertEquals("Ama Kollie", ring.extras.getString(Calls.FROM));
    assertEquals("Video call", ring.extras.getString(Calls.WHAT));
    assertNotNull("shows over a locked phone", ring.fullScreenIntent);
    assertTrue("keeps ringing", (ring.flags & Notification.FLAG_INSISTENT) != 0);

    // Another call's news changes nothing here.
    Calls.news(app, "ended", "c2", c -> null);
    assertEquals(Calls.RINGING, shown().get(0).getChannelId());
    Calls.news(app, "ended", "c1", c -> null);
    assertEquals(1, shown().size());
    assertEquals("Missed call from Ama Kollie", title(shown().get(0)));
  }

  @Test
  public void ringsWithoutANameWhenTheConnectionIsWeakAndNotAtAllWhenItIsOver() {
    Calls.news(app, "call", "c1", c -> null);
    Calls.news(app, "call", "../evil", c -> ama());
    Calls.news(app, null, null, c -> ama());
    assertEquals(0, shown().size());
    Calls.news(app, "call", "c1", c -> { throw new IOException("no connection"); });
    assertEquals("TIME Learning", shown().get(0).extras.getString(Calls.FROM));
    Calls.news(app, "answered", "c1", c -> null);
    assertEquals(0, shown().size());
  }

  @Test
  public void theRingingScreenAnswersAndDeclines() throws Exception {
    Calls.ring(app, "c1", ama());
    Intent screen = Shadows.shadowOf(shown().get(0).fullScreenIntent).getSavedIntent();
    RingActivity a = Robolectric.buildActivity(RingActivity.class, screen).setup().get();
    assertNotNull(find(a.findViewById(android.R.id.content), "Ama Kollie"));
    find(a.findViewById(android.R.id.content), "Answer").performClick();
    Intent next = Shadows.shadowOf(a).getNextStartedActivity();
    assertEquals("https://learn.timeliberia.org/call/c1", next.getDataString());
    assertEquals(WebActivity.class.getName(), next.getComponent().getClassName());
    assertTrue(a.isFinishing());
    assertEquals("it stops ringing", 0, shown().size());

    Calls.ring(app, "c1", ama());
    RingActivity b = Robolectric.buildActivity(RingActivity.class, screen).setup().get();
    find(b.findViewById(android.R.id.content), "Decline").performClick();
    assertTrue(b.isFinishing());
    Intent declined = Shadows.shadowOf(app).getBroadcastIntents().get(0);
    assertEquals(DeclineReceiver.class.getName(), declined.getComponent().getClassName());
    assertEquals("c1", declined.getStringExtra(Calls.ID));

    // The caller gives up: the screen goes away by itself.
    Calls.ring(app, "c1", ama());
    RingActivity c = Robolectric.buildActivity(RingActivity.class, screen).setup().get();
    Calls.stop(app, "c1", true);
    Shadows.shadowOf(Looper.getMainLooper()).idle();
    assertTrue(c.isFinishing());
  }

  @Test
  public void withTheAppInFrontThePlatformShowsTheCall() {
    WebActivity a = Robolectric.buildActivity(WebActivity.class, new Intent(Intent.ACTION_MAIN)).setup().get();
    List<String> told = new ArrayList<>();
    a.heard("{\"type\":\"push\",\"config\":{\"projectId\":\"time\",\"senderId\":\"12\",\"appId\":\"1:12:android:ab\",\"apiKey\":\"AIzaSyA-test-test-test-test-test-test-te\"}}", told::add);
    Calls.news(app, "call", "c1", c -> ama());
    Shadows.shadowOf(Looper.getMainLooper()).idle();
    assertTrue(told.contains("{\"type\":\"call\"}"));
    assertEquals(0, shown().size());
    // The details are kept for when the app is closed.
    assertTrue(Push.store(app).getString("config", "").contains("\"time\""));
  }

  @Test
  public void aCallGoesOnWithAnotherAppInFrontAndEndsWithThePage() {
    Shadows.shadowOf(app).grantPermissions(Manifest.permission.RECORD_AUDIO);
    WebActivity a = Robolectric.buildActivity(WebActivity.class, new Intent(Intent.ACTION_MAIN)).setup().get();
    a.heard("{\"type\":\"in-call\",\"on\":true}", t -> { });
    assertEquals(InCallService.class.getName(), Shadows.shadowOf(app).getNextStartedService().getComponent().getClassName());
    assertTrue((a.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0);
    InCallService service = Robolectric.buildService(InCallService.class).create().startCommand(0, 1).get();
    assertEquals("Call in progress", title(Shadows.shadowOf(service).getLastForegroundNotification()));

    WebView web = Shadows.shadowOf(a).getContentView() == null ? null : (WebView) ((ViewGroup) ((ViewGroup) a.findViewById(android.R.id.content)).getChildAt(0)).getChildAt(0);
    Shadows.shadowOf(web).getWebViewClient().onPageStarted(web, "https://learn.timeliberia.org/dashboard", null);
    assertNotNull(Shadows.shadowOf(app).getNextStoppedService());
    assertFalse((a.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0);
    a.heard("not json", t -> { });
  }

  @Test
  public void showsNewMessagesOncePerChatAndClearsThemWhenTheAppOpens() {
    JSONObject ama = new JSONObject(java.util.Map.of("title", "Ama Kollie", "text", "1 new message", "href", "/messages/m1"));
    Messages.news(app, "chat", "m1", c -> ama);
    Messages.news(app, "chat", "m1", c -> ama);
    assertEquals(1, shown().size());
    Notification one = shown().get(0);
    assertEquals(Messages.CHANNEL, one.getChannelId());
    assertEquals("Ama Kollie", title(one));
    assertTrue("several in a row make one sound", (one.flags & Notification.FLAG_ONLY_ALERT_ONCE) != 0);
    assertEquals("https://learn.timeliberia.org/messages/m1", Shadows.shadowOf(one.contentIntent).getSavedIntent().getDataString());

    // Read already, or signed out: nothing. A weak connection: told without a name.
    Messages.news(app, "room", "k1", c -> null);
    assertEquals(1, shown().size());
    Messages.news(app, "room", "k1", c -> { throw new IOException("no connection"); });
    assertEquals(2, shown().size());

    // Opening the app clears them, and a ringing call stays.
    Calls.news(app, "call", "c1", c -> ama());
    Robolectric.buildActivity(WebActivity.class, new Intent(Intent.ACTION_MAIN)).setup().get();
    assertEquals(1, shown().size());
    assertEquals(Calls.RINGING, shown().get(0).getChannelId());
  }

  @Test
  public void knowsWhichAddressesAreCalls() {
    assertEquals("c1", Calls.callIn("https://learn.timeliberia.org/call/c1"));
    assertNull(Calls.callIn("https://learn.timeliberia.org/dashboard"));
    assertNull(Calls.callIn("https://example.com/call/c1"));
  }

  private static View find(View view, String label) {
    if (view instanceof TextView && label.contentEquals(((TextView) view).getText())) return view;
    if (view instanceof ViewGroup) {
      for (int i = 0; i < ((ViewGroup) view).getChildCount(); i++) {
        View found = find(((ViewGroup) view).getChildAt(i), label);
        if (found != null) return found;
      }
    }
    return null;
  }
}
