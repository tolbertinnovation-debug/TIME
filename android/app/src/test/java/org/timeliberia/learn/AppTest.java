package org.timeliberia.learn;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.app.Application;
import android.Manifest;
import android.content.pm.PackageManager;
import android.webkit.PermissionRequest;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.Button;
import java.io.File;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;

// Starts the app on simulated phones, from Android 8 to Android 16.
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {26, 30, 33, 35, 36})
public class AppTest {
  private static WebView webOf(Activity a) {
    return find(a.findViewById(android.R.id.content), WebView.class, null);
  }

  @Test
  public void opensTheDashboardAndSaysItIsTheApp() {
    WebActivity a = Robolectric.buildActivity(WebActivity.class, new Intent(Intent.ACTION_MAIN)).setup().get();
    WebView web = webOf(a);
    assertEquals("https://learn.timeliberia.org/dashboard", Shadows.shadowOf(web).getLastLoadedUrl());
    assertTrue("the platform can tell it is in the app",
        web.getSettings().getUserAgentString().endsWith(" TIMELearningApp/" + BuildConfig.VERSION_NAME));
  }

  @Test
  public void opensLinksToThePlatformOnly() {
    Intent link = new Intent(Intent.ACTION_VIEW, Uri.parse("https://learn.timeliberia.org/messages"));
    WebActivity a = Robolectric.buildActivity(WebActivity.class, link).setup().get();
    assertEquals("https://learn.timeliberia.org/messages", Shadows.shadowOf(webOf(a)).getLastLoadedUrl());
    assertEquals("https://learn.timeliberia.org/dashboard",
        WebActivity.startUrl(new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com/"))));
  }

  @Test
  public void showsAFriendlyPageWhenOffline() {
    WebActivity a = Robolectric.buildActivity(WebActivity.class, new Intent(Intent.ACTION_MAIN)).setup().get();
    WebView web = webOf(a);
    WebActivity.showOffline(web, "https://learn.timeliberia.org/messages?a=1&b=2");
    String page = Shadows.shadowOf(web).getLastLoadDataWithBaseURL().data;
    assertTrue(page.contains("You're offline"));
    assertTrue(page.contains("href='https://learn.timeliberia.org/messages?a=1&amp;b=2'"));
    WebActivity.showOffline(web, "https://example.com/'><script>");
    assertTrue(Shadows.shadowOf(web).getLastLoadDataWithBaseURL().data.contains("href='https://learn.timeliberia.org/dashboard'"));
  }

  @Test
  public void givesTheMicrophoneAndCameraToThePlatformOnlyAndAsksFirst() {
    WebActivity a = Robolectric.buildActivity(WebActivity.class, new Intent(Intent.ACTION_MAIN)).setup().get();
    String audio = PermissionRequest.RESOURCE_AUDIO_CAPTURE;

    Asked stranger = new Asked("https://example.com/", audio);
    a.allowCapture(stranger);
    assertTrue(stranger.denied);
    Asked other = new Asked("https://learn.timeliberia.org/", PermissionRequest.RESOURCE_MIDI_SYSEX);
    a.allowCapture(other);
    assertTrue(other.denied);

    Asked first = new Asked("https://learn.timeliberia.org/", audio);
    a.allowCapture(first);
    assertFalse(first.denied || first.granted);
    a.onRequestPermissionsResult(2, new String[] {Manifest.permission.RECORD_AUDIO}, new int[] {PackageManager.PERMISSION_GRANTED});
    assertTrue(first.granted);

    Shadows.shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.RECORD_AUDIO);
    Asked later = new Asked("https://learn.timeliberia.org/", audio);
    a.allowCapture(later);
    assertTrue(later.granted);

    // The camera is asked for on its own, and a refusal is passed on.
    Asked camera = new Asked("https://learn.timeliberia.org/", PermissionRequest.RESOURCE_VIDEO_CAPTURE);
    a = Robolectric.buildActivity(WebActivity.class, new Intent(Intent.ACTION_MAIN)).setup().get();
    a.allowCapture(camera);
    assertFalse(camera.denied || camera.granted);
    a.onRequestPermissionsResult(2, new String[] {Manifest.permission.CAMERA}, new int[] {PackageManager.PERMISSION_DENIED});
    assertTrue(camera.denied);
  }

  private static final class Asked extends PermissionRequest {
    private final Uri from;
    private final String wants;
    boolean granted;
    boolean denied;

    Asked(String from, String wants) {
      this.from = Uri.parse(from);
      this.wants = wants;
    }

    @Override public Uri getOrigin() { return from; }
    @Override public String[] getResources() { return new String[] {wants}; }
    @Override public void grant(String[] resources) { granted = true; }
    @Override public void deny() { denied = true; }
  }

  @Test
  public void afterACrashShowsWhatHappenedThenCarriesOn() throws Exception {
    Application app = RuntimeEnvironment.getApplication();
    TimeApp.saveCrash(app, new IllegalStateException("test crash"));
    File crash = new File(app.getFilesDir(), TimeApp.CRASH_FILE);
    assertTrue(crash.exists());

    WebActivity first = Robolectric.buildActivity(WebActivity.class, new Intent(Intent.ACTION_MAIN)).setup().get();
    Intent next = Shadows.shadowOf(first).getNextStartedActivity();
    assertEquals(ProblemActivity.class.getName(), next.getComponent().getClassName());
    assertTrue(first.isFinishing());

    ProblemActivity problem = Robolectric.buildActivity(ProblemActivity.class, next).setup().get();
    View page = problem.findViewById(android.R.id.content);
    assertNotNull(find(page, Button.class, "Send the details to TIME"));
    find(page, Button.class, "Continue to TIME Learning").performClick();
    assertFalse("the crash was cleared", crash.exists());
    assertEquals(WebActivity.class.getName(), Shadows.shadowOf(problem).getNextStartedActivity().getComponent().getClassName());
  }

  @SuppressWarnings("unchecked")
  private static <T extends View> T find(View view, Class<T> type, String label) {
    if (type.isInstance(view) && (label == null || label.contentEquals(((android.widget.TextView) view).getText()))) return (T) view;
    if (view instanceof ViewGroup) {
      ViewGroup group = (ViewGroup) view;
      for (int i = 0; i < group.getChildCount(); i++) {
        T found = find(group.getChildAt(i), type, label);
        if (found != null) return found;
      }
    }
    return null;
  }
}
