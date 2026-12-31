import { Card, SavedBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { LeaseDocumentsFull } from "@/components/lease-documents";

export function DocumentUploadPanel({
  leaseId,
  documentLink,
  canUpload,
  uploadAction,
  uploaded,
}: {
  leaseId: string;
  documentLink: string | null;
  canUpload: boolean;
  uploadAction: (formData: FormData) => Promise<void>;
  uploaded?: boolean;
}) {
  return (
    <Card>
      <h2 className="mb-3 text-sm font-semibold text-neutral-900">Documents</h2>
      {canUpload ? (
        <div className="mb-3">
          <LeaseDocumentsFull leaseId={leaseId} hasFolder={canUpload} />
        </div>
      ) : (
        <p className="mb-3 text-sm text-neutral-500">
          No Dropbox folder linked yet — link one under Dropbox folder below.
        </p>
      )}
      {documentLink && (
        <p className="mb-3 text-xs">
          <a href={documentLink} target="_blank" rel="noopener noreferrer" className="text-neutral-500 underline">
            Open this lease&apos;s Dropbox folder in Dropbox →
          </a>
        </p>
      )}
      {canUpload ? (
        <form action={uploadAction} className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            name="file"
            required
            className="block text-sm text-neutral-700 file:mr-3 file:rounded-md file:border-0 file:bg-neutral-900 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white hover:file:bg-neutral-800"
          />
          <SubmitButton pendingText="Uploading…">Upload to Dropbox</SubmitButton>
          <SavedBadge show={uploaded} />
          <p className="w-full text-xs text-neutral-500">Files up to 50 MB.</p>
        </form>
      ) : (
        <p className="text-xs text-neutral-500">
          Uploading straight from here isn&apos;t available for this lease — drag files into the folder
          above via Dropbox directly instead.
        </p>
      )}
    </Card>
  );
}
