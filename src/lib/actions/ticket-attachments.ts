"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";

// Stored directly in the database, not filed to Dropbox — see
// TicketAttachment's own comment in schema.prisma. Stays on the ticket
// page rather than redirecting, same as resolveTicket, so the new
// attachment just appears in the list on re-render.
export async function uploadTicketAttachment(ticketId: string, formData: FormData) {
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return;

  const bytes = Buffer.from(await file.arrayBuffer());
  await prisma.ticketAttachment.create({
    data: {
      ticketId,
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      size: file.size,
      data: bytes,
    },
  });
  revalidatePath(`/tickets/${ticketId}`);
}

export async function deleteTicketAttachment(ticketId: string, attachmentId: string) {
  await prisma.ticketAttachment.delete({ where: { id: attachmentId } });
  revalidatePath(`/tickets/${ticketId}`);
}
