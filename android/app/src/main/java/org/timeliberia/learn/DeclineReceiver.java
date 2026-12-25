package org.timeliberia.learn;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Decline: this phone stops ringing at once, and a private call hangs up on the caller. */
public class DeclineReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    String id = intent.getStringExtra(Calls.ID);
    if (id == null) return;
    Calls.stop(context, id, false);
    if (!intent.getBooleanExtra(Calls.DIRECT, false)) return;
    PendingResult work = goAsync();
    new Thread(() -> {
      try {
        Calls.tellDeclined(context, id);
      } catch (Exception e) {
        // No connection: the caller hears it ring out.
      } finally {
        if (work != null) work.finish();
      }
    }).start();
  }
}
