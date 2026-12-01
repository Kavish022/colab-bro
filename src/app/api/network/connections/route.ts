import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireUser } from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";
import {
  cancelConnectionSchema,
  respondConnectionSchema,
  sendConnectionSchema,
} from "@/server/schemas/network.schema";
import { networkRepository } from "@/server/repositories/network.repo";
import { networkService } from "@/server/services/network.service";

export async function GET() {
  try {
    const profile = await requireUser();
    const connections = await networkRepository.listConnections(profile.id);
    return NextResponse.json({ connections });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const profile = await requireUser();
    const { addresseeId, note } = await parseBody(
      request,
      sendConnectionSchema
    );
    const connection = await networkService.sendConnectionRequest(
      profile.id,
      addresseeId,
      note
    );
    return NextResponse.json({ connection }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const profile = await requireUser();
    const { connectionId, decision } = await parseBody(
      request,
      respondConnectionSchema
    );
    const connection = await networkService.respondConnectionRequest(
      profile.id,
      connectionId,
      decision
    );
    return NextResponse.json({ connection });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const profile = await requireUser();
    const { connectionId } = await parseBody(request, cancelConnectionSchema);
    await networkService.cancelConnectionRequest(profile.id, connectionId);
    return NextResponse.json({ cancelled: true, connectionId });
  } catch (error) {
    return handleApiError(error);
  }
}
