import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Streams one ticket attachment's bytes straight out of the database —
// same "view" vs "download" Content-Disposition split as the Dropbox
// file route, for the same reason (anything else leaves the browser to
// guess, which in practice meant View always downloaded too). Auth is
// the global proxy's session check (src/proxy.ts), same as every other
// page/API route — there's no per-ticket access restriction in this app
// to additionally enforce here.
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  const mode = req.nextUrl.searchParams.get("mode") === "download" ? "download" : "view";
  if (!id) {
    return NextResponse.json({ error: "Missing id." }, { status: 400 });
  }

  const attachment = await prisma.ticketAttachment.findUnique({ where: { id } });
  if (!attachment) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const disposition = mode === "download" ? "attachment" : "inline";
  const filename = attachment.filename;
  return new NextResponse(attachment.data, {
    headers: {
      "Content-Type": attachment.contentType,
      "Content-Disposition": `${disposition}; filename="${filename.replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
