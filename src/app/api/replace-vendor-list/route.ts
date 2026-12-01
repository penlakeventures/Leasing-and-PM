import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// One-time fixup: replaces the small placeholder vendor list the owner
// typed in to get the Vendors tab started with Alina's own contractor
// list (the one she prepared for Cindy) — the owner's call once Alina's
// list exists, rather than keeping both around. Same pattern as
// /api/backfill-project-addresses: protected by normal login
// (src/proxy.ts), just visit this URL while signed in. Safe to run more
// than once — it always starts from Alina's fixed list below, deleting
// whatever's there first (skipping, not failing, any vendor that already
// has maintenance-ticket history, since Vendor→MaintenanceTicket is
// onDelete: Restrict).
const VENDORS: {
  name: string;
  type: string;
  contactPhone: string | null;
  contactEmail: string | null;
  notes: string | null;
}[] = [
  {
    name: "Canyon Plumbing (Rebecca)",
    type: "Plumbing — general",
    contactPhone: "+14032034880",
    contactEmail: "rhebert@canyonplumbing.com",
    notes: "First contact during office hours; email preferred.",
  },
  {
    name: "Canyon Plumbing (Jeff)",
    type: "Plumbing — escalation",
    contactPhone: "+14032034866",
    contactEmail: null,
    notes: "If Rebecca unavailable. Mobile: +14035890764.",
  },
  {
    name: "Canyon Plumbing (emergency line)",
    type: "Plumbing — after-hours",
    contactPhone: "+14032581505",
    contactEmail: null,
    notes: "Call centre routes to on-call technician.",
  },
  {
    name: "FloPros",
    type: "Drain / sewer clearing",
    contactPhone: "+14032940422",
    contactEmail: null,
    notes: "Follow plumbing manual; lift-station exceptions.",
  },
  {
    name: "Raja",
    type: "Electrical",
    contactPhone: "+15878974192",
    contactEmail: null,
    notes: null,
  },
  {
    name: "Canyon Heating (Hailey)",
    type: "HVAC / furnace",
    contactPhone: "+14032034879",
    contactEmail: null,
    notes: null,
  },
  {
    name: "Canyon Heating (Matt)",
    type: "HVAC — escalation",
    contactPhone: "+14032034856",
    contactEmail: null,
    notes: null,
  },
  {
    name: "Andrei",
    type: "Appliance repair — Whirlpool only",
    contactPhone: "+16476060777",
    contactEmail: null,
    notes: "All appliances except microwave.",
  },
  {
    name: "Ben Glasgow",
    type: "Handyman",
    contactPhone: "+15872273266",
    contactEmail: null,
    notes: null,
  },
  {
    name: "Equal / General Doors (Sheldon)",
    type: "Garage doors",
    contactPhone: "+14032792722",
    contactEmail: "sheldon@equaldoor.ca",
    notes: null,
  },
  {
    name: "Kulu Service (Emir)",
    type: "Doors / locks — Killarney 26 only",
    contactPhone: "+15878899561",
    contactEmail: "info@kuluwindows.com",
    notes: "Killarney 26 only. Text first.",
  },
  {
    name: "AAA Doors (Parminder)",
    type: "Door locks",
    contactPhone: "+14036607378",
    contactEmail: null,
    notes: "Handles / doors / trim.",
  },
  {
    name: "Plygem",
    type: "Windows",
    contactPhone: null,
    contactEmail: "PlyGemService1@cornerstone-bb.com",
    notes: "All buildings except Killarney 26.",
  },
  {
    name: "Trail Appliances (JP, sales)",
    type: "Appliances — purchases only",
    contactPhone: null,
    contactEmail: "JAbiaad@Trail-Appliances.com",
    notes: "No service — purchases only, with owner approval.",
  },
  {
    name: "Cartwright Lighting",
    type: "Lighting",
    contactPhone: "+14032708508",
    contactEmail: "cartwrightsupport@cwlpark.com",
    notes: "Ask for anyone, or Rebecca specifically.",
  },
  {
    name: "Yavuz",
    type: "Flooring — carpet / hardwood",
    // Alina's list has this as "403-6551-9125", which isn't a valid
    // 10-digit number (one digit group too many) — left blank rather than
    // guessing which digit is wrong; the as-given string is kept in notes
    // for the owner to confirm and correct from the vendor's own page.
    contactPhone: null,
    contactEmail: "yavuz@homeflooring.ca",
    notes: "Email is best. Phone as given on the list (please confirm — looks mistyped): 403-6551-9125.",
  },
  {
    name: "Serve Pro",
    type: "Water damage / restoration",
    contactPhone: null,
    contactEmail: null,
    notes: "OWNER APPROVAL REQUIRED.",
  },
];

export async function GET() {
  try {
    const log: string[] = [];

    const existing = await prisma.vendor.findMany();
    for (const vendor of existing) {
      try {
        await prisma.vendor.delete({ where: { id: vendor.id } });
        log.push(`Deleted existing vendor "${vendor.name}".`);
      } catch {
        log.push(
          `Couldn't delete existing vendor "${vendor.name}" — it has maintenance-ticket history on file, so it was left in place.`,
        );
      }
    }

    await prisma.vendor.createMany({ data: VENDORS });
    log.push(`Created ${VENDORS.length} vendors from Alina's contractor list.`);

    return NextResponse.json({ ok: true, log });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
