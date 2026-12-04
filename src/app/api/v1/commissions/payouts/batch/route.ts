import { NextRequest, NextResponse } from "next/server";
import { requireRequestContext } from "@/lib/auth/session";
import { apiError } from "@/lib/http/errors";
import { requireSameOrigin } from "@/lib/security/request";
import { addCommissionPayoutBatch } from "@/lib/commissions/service";

// POST { paidOn, note?, items: [{ salesRepresentativeId, month, amount }] } - one payment for several months / reps (2026-12-04).
export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    return NextResponse.json(await addCommissionPayoutBatch(await requireRequestContext(), await request.json()), { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
