import { NextRequest, NextResponse } from "next/server";
import { requireRequestContext } from "@/lib/auth/session";
import { apiError } from "@/lib/http/errors";
import { requireSameOrigin } from "@/lib/security/request";
import { unlinkPexRecordReturn } from "@/lib/pex/service";

// 2026-12-01: unlink one PEX return job from its supply job, by PEX record id (a supply job can have several return jobs). No body.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const { id } = await params;
    return NextResponse.json(await unlinkPexRecordReturn(await requireRequestContext(), id));
  } catch (error) {
    return apiError(error);
  }
}
