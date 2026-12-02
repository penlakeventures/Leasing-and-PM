import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSignedFile, verifyDropboxSignWebhook } from "@/lib/dropbox-sign";
import { uploadFile } from "@/lib/dropbox";

// Dropbox Sign's own hard requirement: every callback — including the
// "test" ping sent from their dashboard when you first set the callback
// URL — must get back exactly this text, HTTP 200, or it's treated as a
// failure. After 10 consecutive failures the callback URL gets cleared
// automatically, so this isn't optional formatting.
//
// A function, not a shared constant — confirmed by direct testing that a
// single NextResponse instance reused across requests only has a real
// body the *first* time it's sent: its body is backed by a ReadableStream
// that gets consumed on send, so every request after the first one on a
// given (warm, reused-in-production) server process got a 200 with a
// genuinely empty body. That's the actual cause of the recurring
// "Response to API callback not understood" failure emails — not a
// thrown error, an empty-but-200 response, which Dropbox Sign treats
// exactly the same way. A fresh Response per call is the fix.
function ack(): NextResponse {
  return new NextResponse("Hello API Event Received", {
    status: 200,
    headers: { "Content-Type": "text/plain" },
  });
}

type DropboxSignEvent = {
  event: { event_type: string; event_time: string; event_hash: string };
  signature_request?: { signature_request_id: string };
};

// Dropbox Sign posts multipart/form-data with a single field named "json"
// holding the actual event payload — unlike Twilio's flat form fields.
//
// Everything below is also wrapped in a try/catch that falls back to
// ack() — belt-and-suspenders alongside the fix above: req.formData()
// throwing on an unexpected request shape (a malformed callback, or
// Dropbox Sign's own one-time "test this URL" ping) would otherwise
// produce Next's default error response instead of the required ack,
// which counts as a failure the same way an empty body or an
// unreachable URL does. The one deliberate exception is a bad
// signature, which still gets a 403 — a forged call failing
// verification isn't the failure this guards against.
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const raw = form.get("json");
    if (typeof raw !== "string") return ack();

    let payload: DropboxSignEvent;
    try {
      payload = JSON.parse(raw);
    } catch {
      return ack();
    }

    const { event_type: eventType, event_time: eventTime, event_hash: eventHash } = payload.event ?? {};
    if (!eventType || !eventTime || !eventHash) return ack();
    if (!verifyDropboxSignWebhook({ eventTime, eventType, eventHash })) {
      return NextResponse.json({ error: "Invalid signature." }, { status: 403 });
    }

    // Wait for one of these two "truly done" signals rather than acting on
    // the first individual signature — signature_request_signed fires once
    // per signer, and downloading right after the very last one can race
    // Dropbox Sign's own final-document assembly.
    if (eventType === "signature_request_all_signed" || eventType === "signature_request_downloadable") {
      const signatureRequestId = payload.signature_request?.signature_request_id;
      if (signatureRequestId) {
        await fileSignedLease(signatureRequestId);
      }
    }

    return ack();
  } catch (e) {
    console.error("[dropbox-sign-webhook] Unexpected error handling callback:", e);
    return ack();
  }
}

async function fileSignedLease(signatureRequestId: string): Promise<void> {
  const lease = await prisma.lease.findUnique({ where: { signatureRequestId } });
  // Already processed (the other of the two events above already handled
  // it), the request doesn't belong to a lease, or there's nowhere to
  // file it — none of these are errors worth retrying over. Guarded on
  // signatureCompletedAt specifically, not the older signedDate field —
  // signedDate is an ordinary staff-editable field on the lease form that
  // can carry a date for reasons that have nothing to do with e-signature,
  // so it can't safely double as "the webhook already filed this."
  if (!lease || lease.signatureCompletedAt || !lease.documentsFolderPath) return;

  try {
    const content = await getSignedFile(signatureRequestId);
    const testPrefix = lease.signatureTestMode ? "(TEST — not binding) " : "";
    await uploadFile({
      path: lease.documentsFolderPath,
      filename: `${testPrefix}Signed lease — ${signatureRequestId}.pdf`,
      content,
    });
    const now = new Date();
    await prisma.lease.update({
      where: { id: lease.id },
      // signedDate means "genuinely signed" elsewhere in the app — the
      // Leases list's Active/Unsigned status, and the delete-lease guard,
      // both read it that way. A completed *test* send is neither, so it
      // only gets signatureCompletedAt (confirmed via a real test lease
      // both parties completed: it showed as Active on the Leases list,
      // and the delete-lease guard still refused it, with the old
      // unconditional signedDate stamp here as the actual cause).
      data: lease.signatureTestMode
        ? { signatureCompletedAt: now }
        : { signatureCompletedAt: now, signedDate: now },
    });
    revalidatePath(`/leases/${lease.id}`);
  } catch (e) {
    // Left un-stamped on purpose — the next completion-flavored event for
    // this same request (or a manual retry) gets another chance, rather
    // than silently recording "signed" when the file never actually made
    // it to Dropbox.
    console.error("[dropbox-sign-webhook] fileSignedLease failed:", e);
  }
}
