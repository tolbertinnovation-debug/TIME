-- The phones where the TIME app is signed in, so a call can ring there when the app is closed.
CREATE TABLE "push_device" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "push_device_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "push_device_token_key" ON "push_device"("token");
CREATE UNIQUE INDEX "push_device_sessionId_key" ON "push_device"("sessionId");
ALTER TABLE "push_device" ADD CONSTRAINT "push_device_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "session"("id") ON DELETE CASCADE ON UPDATE CASCADE;
