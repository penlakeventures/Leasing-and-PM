import { prisma } from "@/lib/prisma";
import { Table, Th, Td, LinkButton, EmptyState } from "@/components/ui";
import { EntitySearch } from "@/components/entity-search";
import Link from "next/link";

export default async function VendorsPage() {
  // Trade/purpose leads the table (matches Alina's own contractor list),
  // so sorting by that first groups every contact for the same trade
  // together, same as her document does.
  const vendors = await prisma.vendor.findMany({
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });

  return (
    <div>
      <div className="mb-6 flex justify-end">
        <LinkButton href="/vendors/new">+ New vendor</LinkButton>
      </div>
      <EntitySearch
        items={vendors.map((v) => ({ id: v.id, label: v.name }))}
        basePath="/vendors"
        placeholder="Search vendors by name…"
      />
      <Table>
        <thead>
          <tr>
            <Th>Trade / purpose</Th>
            <Th>Preferred contact</Th>
            <Th>Phone</Th>
            <Th>Email</Th>
            <Th>Notes</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {vendors.map((v) => (
            <tr key={v.id} className="hover:bg-neutral-50">
              <Td>{v.type}</Td>
              <Td>
                <Link href={`/vendors/${v.id}`} className="font-medium text-neutral-900 underline">
                  {v.name}
                </Link>
              </Td>
              <Td>{v.contactPhone ?? "—"}</Td>
              <Td>{v.contactEmail ?? "—"}</Td>
              <Td>
                {v.notes ? (
                  <span className="block max-w-xs truncate text-neutral-500" title={v.notes}>
                    {v.notes}
                  </span>
                ) : (
                  "—"
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {vendors.length === 0 && <EmptyState>No vendors yet.</EmptyState>}
    </div>
  );
}
