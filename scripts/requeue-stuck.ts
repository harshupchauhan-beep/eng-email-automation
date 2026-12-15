import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { enqueueSendJobs } from "../src/lib/queue/queues";

const prisma = new PrismaClient();

async function main() {
  const stuck = await prisma.campaignRecipient.findMany({
    where: {
      status: { in: ["PENDING", "QUEUED", "PROCESSING"] },
      campaignSend: { status: { in: ["QUEUING", "QUEUED", "SENDING"] } },
    },
    select: {
      id: true,
      email: true,
      status: true,
      campaignSendId: true,
      idempotencyKey: true,
    },
  });

  console.log(
    "Stuck recipients:",
    stuck.map((s) => ({ email: s.email, status: s.status })),
  );

  if (!stuck.length) {
    console.log("Nothing to requeue");
    return;
  }

  await enqueueSendJobs(
    stuck.map((s) => ({
      campaignRecipientId: s.id,
      campaignSendId: s.campaignSendId,
      idempotencyKey: s.idempotencyKey,
    })),
  );
  console.log(`Requeued ${stuck.length} send jobs`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
