import { Card } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { SubmitLink } from "@/components/submit-link";
import { FileTypeIcon } from "@/components/lease-documents";
import { uploadTicketAttachment, deleteTicketAttachment } from "@/lib/actions/ticket-attachments";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Same reasoning as LeaseDocuments' own isViewableInBrowser (not reused
// directly — that one's exported from a "use client" module, and this
// component is a server component): only these render inline in a
// browser tab, so a "View" link for anything else would just be a second
// Download link in disguise.
function isViewableInBrowser(filename: string): boolean {
  const ext = filename.toLowerCase().split(".").pop();
  return ext === "pdf" || ext === "png" || ext === "jpg" || ext === "jpeg";
}

type Attachment = {
  id: string;
  filename: string;
  size: number;
  createdAt: Date;
};

// Invoices or other files for one ticket — stored directly in the
// database (see TicketAttachment's own comment in schema.prisma), not
// filed to Dropbox like lease documents, so there's no folder-presence
// check here the way LeaseDocuments has. Same row/upload styling as the
// lease documents panel, just with a Remove link since there's no
// Dropbox folder to go delete the file from directly.
export function TicketAttachments({
  ticketId,
  attachments,
}: {
  ticketId: string;
  attachments: Attachment[];
}) {
  const uploadWithId = uploadTicketAttachment.bind(null, ticketId);
  return (
    <Card>
      <h2 className="mb-3 text-sm font-semibold text-neutral-900">Attachments</h2>
      {attachments.length === 0 ? (
        <p className="mb-3 text-sm text-neutral-500">
          No attachments yet — an invoice or other file for this ticket, kept here rather than
          filed to Dropbox.
        </p>
      ) : (
        <div className="mb-3 divide-y divide-neutral-100">
          {attachments.map((a) => {
            const base = `/api/tickets/attachments?id=${a.id}`;
            return (
              <div key={a.id} className="flex items-center justify-between gap-2 py-1 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <FileTypeIcon filename={a.filename} />
                  <span className="truncate" title={a.filename}>
                    {a.filename}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-3 text-xs">
                  <span className="text-neutral-400">{formatSize(a.size)}</span>
                  {isViewableInBrowser(a.filename) && (
                    <a href={`${base}&mode=view`} target="_blank" rel="noopener noreferrer" className="underline">
                      View
                    </a>
                  )}
                  <a href={`${base}&mode=download`} className="underline">
                    Download
                  </a>
                  <form action={deleteTicketAttachment.bind(null, ticketId, a.id)}>
                    <SubmitLink pendingText="Removing…" className="text-neutral-600 underline">
                      Remove
                    </SubmitLink>
                  </form>
                </span>
              </div>
            );
          })}
        </div>
      )}
      <form action={uploadWithId} className="flex flex-wrap items-center gap-2">
        <input
          type="file"
          name="file"
          required
          className="block text-sm text-neutral-700 file:mr-3 file:rounded-md file:border-0 file:bg-neutral-900 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white hover:file:bg-neutral-800"
        />
        <SubmitButton pendingText="Uploading…">Upload</SubmitButton>
        <p className="w-full text-xs text-neutral-500">Files up to 50 MB.</p>
      </form>
    </Card>
  );
}
