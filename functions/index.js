const functions = require("firebase-functions/v1");
const admin = require("firebase-admin");

try {
  admin.app();
} catch (error) {
  admin.initializeApp();
}

const db = admin.firestore();
const messaging = admin.messaging();

exports.notifyTaskStateChanged = functions
  .region("us-central1")
  .firestore.document("desktopTasks/{taskId}")
  .onWrite(async (change, context) => {
    const before = change.before.exists ? change.before.data() || {} : null;
    const after = change.after.exists ? change.after.data() || {} : null;

    if (!after) {
      return;
    }

    const previousStatus = before ? String(before.status || "") : "";
    const nextStatus = String(after.status || "");

    if (previousStatus === nextStatus) {
      return;
    }

    if (!["queued", "running", "completed", "failed", "waiting_approval"].includes(nextStatus)) {
      return;
    }

    const ownerUid = String(after.ownerUid || "");
    if (!ownerUid) {
      return;
    }

    const installations = await db
      .collection("mobileInstallations")
      .where("ownerUid", "==", ownerUid)
      .where("notificationsEnabled", "==", true)
      .get();

    const tokens = installations.docs
      .map((doc) => String(doc.data().fcmToken || "").trim())
      .filter(Boolean);

    if (!tokens.length) {
      return;
    }

    const titleMap = {
      queued: "DeskPilot task queued",
      running: "DeskPilot task started",
      completed: "DeskPilot task completed",
      failed: "DeskPilot task failed",
      waiting_approval: "DeskPilot approval needed",
    };

    const bodyMap = {
      queued: "Your prompt has been queued on the desktop.",
      running: "Your desktop has started working on the task.",
      completed: String(after.finalMessage || "Your desktop finished the task."),
      failed: String(after.error || "The desktop task failed."),
      waiting_approval: "Open DeskPilot on your computer to approve this task.",
    };

    const multicast = await messaging.sendEachForMulticast({
      tokens,
      notification: {
        title: titleMap[nextStatus],
        body: bodyMap[nextStatus],
      },
      data: {
        type: "deskpilot_task",
        taskId: context.params.taskId,
        desktopDeviceId: String(after.desktopDeviceId || ""),
        status: nextStatus,
        click_action: "FLUTTER_NOTIFICATION_CLICK",
      },
      android: {
        priority: "high",
        notification: {
          channelId: "deskpilot_tasks",
          sound: "default",
        },
      },
      apns: {
        payload: {
          aps: {
            sound: "default",
          },
        },
      },
    });

    const invalidTokens = [];
    multicast.responses.forEach((response, index) => {
      if (!response.success) {
        const code = response.error?.code || "";
        if (
          code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-registration-token"
        ) {
          invalidTokens.push(tokens[index]);
        }
      }
    });

    if (!invalidTokens.length) {
      return;
    }

    for (const token of invalidTokens) {
      const snap = await db
        .collection("mobileInstallations")
        .where("fcmToken", "==", token)
        .limit(10)
        .get();
      const batch = db.batch();
      snap.docs.forEach((doc) => {
        batch.update(doc.ref, {
          fcmToken: admin.firestore.FieldValue.delete(),
          notificationsEnabled: false,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });
      if (!snap.empty) {
        await batch.commit();
      }
    }
  });
