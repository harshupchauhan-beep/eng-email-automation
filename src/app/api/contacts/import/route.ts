import { NextRequest, NextResponse } from "next/server";
import { withApi } from "@/lib/api";
import { prisma } from "@/lib/db";
import { enqueueImport } from "@/lib/queue/queues";
import { putImportCsv } from "@/lib/storage";
import {
  isCsvFilename,
  isSpreadsheetFilename,
  workbookToCsv,
} from "@/lib/contacts/spreadsheet";

export async function POST(request: NextRequest) {
  return withApi(
    request,
    async ({ user }) => {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "CSV or Excel file is required" }, { status: 400 });
      }

      const name = file.name || "upload.csv";
      if (!isCsvFilename(name) && !isSpreadsheetFilename(name)) {
        return NextResponse.json(
          { error: "Only CSV or Excel files (.csv, .xlsx, .xls) are accepted" },
          { status: 400 },
        );
      }

      const job = await prisma.importJob.create({
        data: {
          filename: name,
          filePath: "",
          createdById: user.id,
        },
      });

      let bytes = Buffer.from(await file.arrayBuffer());
      if (isSpreadsheetFilename(name)) {
        try {
          bytes = Buffer.from(workbookToCsv(bytes), "utf8");
        } catch (error) {
          return NextResponse.json(
            {
              error:
                error instanceof Error
                  ? error.message
                  : "Could not read spreadsheet. Export as CSV or .xlsx and try again.",
            },
            { status: 400 },
          );
        }
      }

      const filePath = await putImportCsv(job.id, bytes);
      await prisma.importJob.update({
        where: { id: job.id },
        data: { filePath },
      });
      await enqueueImport(job.id);
      return NextResponse.json({ job: { ...job, filePath } }, { status: 202 });
    },
    { role: "OPERATOR" },
  );
}
