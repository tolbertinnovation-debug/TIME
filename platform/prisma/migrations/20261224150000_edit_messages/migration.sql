-- When the author last corrected a message.
ALTER TABLE "class_chat_message" ADD COLUMN "editedAt" TIMESTAMP(3);
ALTER TABLE "community_message" ADD COLUMN "editedAt" TIMESTAMP(3);
ALTER TABLE "conversation_message" ADD COLUMN "editedAt" TIMESTAMP(3);
