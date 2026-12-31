import { Card, Field, Input, Select, SavedBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

// Lets staff point a lease at the Dropbox folder its documents actually
// live in — e.g. a folder staff set up and named themselves, when the
// app's own auto-created folder for a new lease isn't the one in use.
// Only changes what the lease links to; nothing in Dropbox is created,
// moved or deleted from here.
export function LeaseFolderLinkPanel({
  currentPath,
  folders,
  defaultPath,
  listError,
  saved,
  linkAction,
}: {
  currentPath: string | null;
  folders: { name: string; path: string }[] | null;
  defaultPath: string | null;
  listError: string | null;
  saved?: boolean;
  linkAction: (formData: FormData) => Promise<void>;
}) {
  return (
    <Card>
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-neutral-900">Dropbox folder</h2>
        <SavedBadge show={saved} />
      </div>
      <p className="mb-4 text-sm text-neutral-500">
        {currentPath ? (
          <>
            Linked to <span className="font-mono text-xs text-neutral-700">{currentPath}</span>
          </>
        ) : (
          "No Dropbox folder linked to this lease yet."
        )}
      </p>

      <form action={linkAction} className="space-y-4">
        {folders && folders.length > 0 ? (
          <Field
            label="Link to a folder in this project"
            htmlFor="folderPath"
            hint="Choose the folder that holds this tenancy's documents. Nothing in Dropbox is moved or renamed."
          >
            <Select id="folderPath" name="folderPath" defaultValue={defaultPath ?? ""}>
              <option value="">— Choose a folder —</option>
              {folders.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <p className="text-xs text-neutral-500">
            {listError ?? "No folders found in this project's Dropbox folder."}
          </p>
        )}

        <Field
          label="Or paste a Dropbox folder link"
          htmlFor="sharedLinkUrl"
          hint="Used instead of the folder chosen above, if filled in."
        >
          <Input id="sharedLinkUrl" name="sharedLinkUrl" type="url" placeholder="https://www.dropbox.com/..." />
        </Field>

        <SubmitButton variant="secondary">Link folder</SubmitButton>
      </form>
    </Card>
  );
}
