package org.timeliberia.learn;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/** News of a call or a message from the platform. It may arrive with the app closed. */
public class CallPush extends FirebaseMessagingService {
  @Override
  public void onMessageReceived(RemoteMessage message) {
    Map<String, String> news = message.getData();
    String type = news.get("type");
    String id = news.get("id");
    if (("chat".equals(type) || "room".equals(type)) && Calls.isId(id)) {
      Messages.news(this, type, id, context -> Messages.whatIsNew(context, type, id));
    } else {
      Calls.news(this, type, id, Calls::whoIsCalling);
    }
  }
}
