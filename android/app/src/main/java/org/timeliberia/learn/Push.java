package org.timeliberia.learn;

import android.content.Context;
import android.content.SharedPreferences;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.function.Consumer;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Connects this phone to Google's notification service (Firebase), so a call can ring when the app
 * is closed. The platform gives the project's details when someone is signed in, and they are kept
 * for the next start. Until it does, nothing is sent to Google.
 */
final class Push {
  private static final String CONFIG = "config";

  private Push() {}

  static SharedPreferences store(Context context) {
    return context.getSharedPreferences("push", Context.MODE_PRIVATE);
  }

  /** When the app's process starts, also when a call starts it. */
  static void start(Context context) {
    String saved = store(context).getString(CONFIG, null);
    if (saved == null) return;
    try {
      connect(context, new JSONObject(saved));
    } catch (Exception e) {
      // The platform gives the details again when the app is next opened.
      store(context).edit().remove(CONFIG).apply();
    }
  }

  /** Gives this phone's address at the notification service, once Google has answered. */
  static void register(Context context, JSONObject config, Consumer<String> token) {
    try {
      connect(context, config);
      store(context).edit().putString(CONFIG, config.toString()).apply();
      FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
        if (task.isSuccessful() && task.getResult() != null) token.accept(task.getResult());
      });
    } catch (Exception e) {
      // A phone without Google's services: calls ring while the app is open.
      android.util.Log.w("TIME", "Calls cannot ring with the app closed", e);
    }
  }

  private static void connect(Context context, JSONObject config) throws JSONException {
    FirebaseOptions options = new FirebaseOptions.Builder()
        .setProjectId(config.getString("projectId"))
        .setGcmSenderId(config.getString("senderId"))
        .setApplicationId(config.getString("appId"))
        .setApiKey(config.getString("apiKey"))
        .build();
    if (!FirebaseApp.getApps(context).isEmpty()) {
      if (FirebaseApp.getInstance().getOptions().equals(options)) return;
      FirebaseApp.getInstance().delete();
    }
    FirebaseApp.initializeApp(context, options);
  }
}
