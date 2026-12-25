package org.timeliberia.learn;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/** News of a call from the platform. It may arrive with the app closed. */
public class CallPush extends FirebaseMessagingService {
  @Override
  public void onMessageReceived(RemoteMessage message) {
    Map<String, String> news = message.getData();
    Calls.news(this, news.get("type"), news.get("id"), Calls::whoIsCalling);
  }
}
