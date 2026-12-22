package org.timeliberia.learn;

import android.view.View;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

/** Keeps a screen clear of the status bar, navigation bar and keyboard on every Android version. */
final class SystemBars {
  private SystemBars() {}

  static void pad(View view, int extra) {
    ViewCompat.setOnApplyWindowInsetsListener(view, (v, windowInsets) -> {
      androidx.core.graphics.Insets bars = windowInsets.getInsets(
          WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime());
      v.setPadding(bars.left + extra, bars.top + extra, bars.right + extra, bars.bottom + extra);
      return WindowInsetsCompat.CONSUMED;
    });
  }
}
