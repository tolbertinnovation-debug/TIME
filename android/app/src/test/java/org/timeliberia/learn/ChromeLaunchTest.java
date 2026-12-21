package org.timeliberia.learn;

import android.app.Application;
import android.content.ComponentName;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Bundle;
import android.os.IBinder;
import android.support.customtabs.IAuthTabCallback;
import android.support.customtabs.ICustomTabsCallback;
import android.support.customtabs.ICustomTabsService;
import org.robolectric.RuntimeEnvironment;
import com.google.androidbrowserhelper.trusted.LauncherActivity;
import java.util.List;
import java.util.concurrent.TimeUnit;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowLooper;
import org.robolectric.shadows.ShadowPackageManager;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
// Starts the app on a simulated phone that has Chrome, the way it starts on most Android phones.
public class ChromeLaunchTest {
  static final String CHROME = "com.android.chrome";

  static Uri splash;

  // Just enough of Chrome's Custom Tabs service for the app to open a Trusted Web Activity.
  static class FakeChrome extends ICustomTabsService.Stub {
    public boolean warmup(long f) { return true; }
    public boolean newSession(ICustomTabsCallback c) { return true; }
    public boolean newSessionWithExtras(ICustomTabsCallback c, Bundle b) { return true; }
    public boolean mayLaunchUrl(ICustomTabsCallback c, Uri u, Bundle b, List<Bundle> l) { return true; }
    public void prefetch(ICustomTabsCallback c, Uri u, Bundle b) {}
    public void prefetchWithMultipleUrls(ICustomTabsCallback c, List<Uri> u, Bundle b) {}
    public Bundle extraCommand(String s, Bundle b) { return null; }
    public boolean updateVisuals(ICustomTabsCallback c, Bundle b) { return true; }
    public boolean requestPostMessageChannel(ICustomTabsCallback c, Uri u) { return true; }
    public boolean requestPostMessageChannelWithExtras(ICustomTabsCallback c, Uri u, Bundle b) { return true; }
    public int postMessage(ICustomTabsCallback c, String m, Bundle b) { return 0; }
    public boolean validateRelationship(ICustomTabsCallback c, int r, Uri u, Bundle b) { return true; }
    public boolean receiveFile(ICustomTabsCallback c, Uri u, int p, Bundle b) { splash = u; return true; }
    public boolean isEngagementSignalsApiAvailable(ICustomTabsCallback c, Bundle b) { return false; }
    public boolean setEngagementSignalsCallback(ICustomTabsCallback c, IBinder i, Bundle b) { return false; }
    public boolean newAuthTabSession(IAuthTabCallback c, Bundle b) { return false; }
    public int getInterfaceVersion() { return 1; }
  }

  @Test
  public void launchesWithChrome() {
    Application app = RuntimeEnvironment.getApplication();
    ShadowPackageManager pm = Shadows.shadowOf(app.getPackageManager());
    PackageInfo pi = new PackageInfo(); pi.packageName = CHROME; pi.versionName = "140.0"; pi.versionCode = 750000000; pi.setLongVersionCode(750000000L); pi.signatures = new android.content.pm.Signature[]{ new android.content.pm.Signature("0102") }; try { java.lang.reflect.Constructor<android.content.pm.SigningInfo> c = android.content.pm.SigningInfo.class.getDeclaredConstructor(); c.setAccessible(true); pi.signingInfo = c.newInstance(); org.robolectric.shadow.api.Shadow.<org.robolectric.shadows.ShadowSigningInfo>extract(pi.signingInfo).setSignatures(pi.signatures); } catch (Exception e) { throw new AssertionError(e); }
    pi.applicationInfo = new android.content.pm.ApplicationInfo(); pi.applicationInfo.packageName = CHROME; pi.applicationInfo.enabled = true; pi.applicationInfo.flags |= android.content.pm.ApplicationInfo.FLAG_SYSTEM;
    pm.installPackage(pi);
    ComponentName svc = new ComponentName(CHROME, "org.chromium.chrome.browser.customtabs.CustomTabsConnectionService");
    pm.addServiceIfNotPresent(svc);
    IntentFilter cts = new IntentFilter("android.support.customtabs.action.CustomTabsService"); cts.addCategory("androidx.browser.trusted.category.TrustedWebActivities"); cts.addCategory("androidx.browser.trusted.category.WebShareTargetV2"); cts.addCategory("androidx.browser.trusted.category.ImmersiveMode"); cts.addCategory("androidx.browser.trusted.category.TrustedWebActivitySplashScreensV1"); pm.addIntentFilterForService(svc, cts);
    ComponentName act = new ComponentName(CHROME, "com.google.android.apps.chrome.Main");
    pm.addActivityIfNotPresent(act);
    IntentFilter view = new IntentFilter(Intent.ACTION_VIEW); view.addCategory(Intent.CATEGORY_BROWSABLE); view.addCategory(Intent.CATEGORY_DEFAULT); view.addDataScheme("https"); view.addDataScheme("http");
    pm.addIntentFilterForActivity(act, view);
    Shadows.shadowOf(app).setComponentNameAndServiceForBindServiceForIntent(
        new Intent("android.support.customtabs.action.CustomTabsService").setPackage(CHROME), svc, new FakeChrome());
    Shadows.shadowOf(app).setComponentNameAndServiceForBindService(svc, new FakeChrome());

    Intent i = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    LauncherActivity a = Robolectric.buildActivity(LauncherActivity.class, i).create().start().resume().visible().get();
    // The splash image is saved on a background thread, so wait for the hand-over to Chrome.
    Intent next = null;
    for (int k = 0; k < 100 && next == null; k++) {
      ShadowLooper.idleMainLooper(100, TimeUnit.MILLISECONDS);
      try { Thread.sleep(50); } catch (InterruptedException e) { throw new AssertionError(e); }
      next = Shadows.shadowOf(a).getNextStartedActivity();
      if (next == null) next = Shadows.shadowOf(app).getNextStartedActivity();
    }
    assertNotNull("the app opened something", next);
    assertEquals("it opened Chrome", CHROME, next.getPackage());
    assertEquals("https://learn.timeliberia.org/dashboard", String.valueOf(next.getData()));
    assertNotNull("the splash screen was handed to Chrome", splash);
    assertEquals("org.timeliberia.learn.fileprovider", splash.getAuthority());
  }
}
