import { Card, Field, Button } from "@/components/ui";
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
// check here the way LeaseDocuments has.
export function TicketAttachments({
  ticketId,
  attachments,
}: {
  ticketId: string;
  attachments: Attachment[];
}) {
  const uploadWithId = uploadTicketAttachment.bind(null, ticketId);
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold text-neutral-900">Attachments</h3>
      <p className="mb-3 text-sm text-neutral-500">
        Invoices or other files for this ticket — kept here, not filed to Dropbox.
      </p>
      <Card>
        <form action={uploadWithId} className="mb-4 flex items-end gap-3">
          <Field label="Add a file" htmlFor="file">
            <input id="file" name="file" type="file" required className="block text-sm" />
          </Field>
          <Button type="submit">Upload</Button>
        </form>
        {attachments.length === 0 ? (
          <p className="text-sm text-neutral-500">No attachments yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {attachments.map((a) => {
              const base = `/api/tickets/attachments?id=${a.id}`;
              return (
                <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="truncate" title={a.filename}>
                    {a.filename}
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
                      <button type="submit" className="text-neutral-600 underline">
                        Remove
                      </button>
                    </form>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
