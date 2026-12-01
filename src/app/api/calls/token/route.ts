import { NextResponse, type NextRequest } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { z } from "zod";
import {
  authorizeChannelAccess,
  handleApiError,
  requireUser,
} from "@/server/middleware/auth";
import { parseBody } from "@/server/controllers/parse";

const callTokenSchema = z.object({
  channelId: z.string().uuid(),
});

export async function POST(request: NextRequest) {
  try {
    const profile = await requireUser();
    const { channelId } = await parseBody(request, callTokenSchema);
    const auth = await authorizeChannelAccess(
      profile.id,
      channelId,
      "call:join"
    );

    const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;

    if (!livekitUrl || !apiKey || !apiSecret) {
      return NextResponse.json({
        provider: "WEBRTC_MESH",
        permissions: auth.effectivePermissions,
      });
    }

    const token = new AccessToken(apiKey, apiSecret, {
      identity: profile.id,
      name: profile.name,
      ttl: "15m",
    });

    token.addGrant({
      roomJoin: true,
      room: `channel:${channelId}`,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    return NextResponse.json({
      provider: "LIVEKIT_SFU",
      url: livekitUrl,
      token: await token.toJwt(),
      roomName: `channel:${channelId}`,
      permissions: auth.effectivePermissions,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
