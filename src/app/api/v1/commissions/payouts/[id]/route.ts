import { NextRequest, NextResponse } from "next/server";
import { requireRequestContext } from "@/lib/auth/session";
import { apiError } from "@/lib/http/errors";
import { requireSameOrigin } from "@/lib/security/request";
import { deleteCommissionPayout, updateCommissionPayout } from "@/lib/commissions/service";

// PUT { month, amount, paidOn, note } changes a recorded payment (2026-12-04).
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const { id } = await params;
    return NextResponse.json(await updateCommissionPayout(await requireRequestContext(), id, await request.json()));
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const { id } = await params;
    return NextResponse.json(await deleteCommissionPayout(await requireRequestContext(), id));
  } catch (error) {
    return apiError(error);
  }
}
