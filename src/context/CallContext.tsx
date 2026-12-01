"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Room, RoomEvent, Track } from "livekit-client";
import { getColabSocket } from "@/lib/socket/client";

export type CallLayoutMode = "floating" | "split" | "minimized";
export type NetworkQuality = "good" | "fair" | "poor";

export interface CallPeer {
  userId: string;
  name: string;
  stream: MediaStream | null;
  isSpeaking: boolean;
}

interface CallContextValue {
  isConnected: boolean;
  isConnecting: boolean;
  workspaceId: string | null;
  channelId: string | null;
  channelName: string | null;
  provider: "WEBRTC_MESH" | "LIVEKIT_SFU";
  micEnabled: boolean;
  camEnabled: boolean;
  screenEnabled: boolean;
  localSpeaking: boolean;
  audioLevel: number;
  networkQuality: NetworkQuality;
  networkRttMs: number;
  networkLossPct: number;
  layoutMode: CallLayoutMode;
  localStream: MediaStream | null;
  peers: CallPeer[];
  error: string | null;
  setLayoutMode: (mode: CallLayoutMode) => void;
  startCall: (params: {
    workspaceId: string;
    channelId: string;
    channelName: string;
    withVideo: boolean;
  }) => Promise<void>;
  toggleMic: () => void;
  toggleCam: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  leaveCall: () => void;
}

const CallContext = createContext<CallContextValue | null>(null);

const ICE_SERVERS = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

export function CallProvider({ children }: { children: React.ReactNode }) {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [channelId, setChannelId] = useState<string | null>(null);
  const [channelName, setChannelName] = useState<string | null>(null);
  const [provider, setProvider] = useState<"WEBRTC_MESH" | "LIVEKIT_SFU">(
    "WEBRTC_MESH"
  );
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(false);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [networkQuality, setNetworkQuality] = useState<NetworkQuality>("good");
  const [networkRttMs, setNetworkRttMs] = useState(0);
  const [networkLossPct, setNetworkLossPct] = useState(0);
  const [layoutMode, setLayoutMode] = useState<CallLayoutMode>("floating");
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [peers, setPeers] = useState<CallPeer[]>([]);
  const [error, setError] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const pcMapRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const livekitRoomRef = useRef<Room | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<number | null>(null);
  const lastSpeakingRef = useRef(false);

  const cleanupMedia = useCallback(() => {
    if (speakingTimerRef.current) {
      cancelAnimationFrame(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    void audioCtxRef.current?.close();
    audioCtxRef.current = null;

    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    setLocalStream(null);

    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;

    for (const pc of pcMapRef.current.values()) {
      pc.close();
    }
    pcMapRef.current.clear();

    if (livekitRoomRef.current) {
      void livekitRoomRef.current.disconnect();
      livekitRoomRef.current = null;
    }

    setPeers([]);
    setIsConnected(false);
    setIsConnecting(false);
    setScreenEnabled(false);
    setLocalSpeaking(false);
    setAudioLevel(0);
  }, []);

  const leaveCall = useCallback(() => {
    if (channelId) {
      getColabSocket().emit("call:leave", { channelId });
    }
    cleanupMedia();
    setWorkspaceId(null);
    setChannelId(null);
    setChannelName(null);
  }, [channelId, cleanupMedia]);

  const stopScreenSharing = useCallback(() => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setScreenEnabled(false);

    if (livekitRoomRef.current) {
      void livekitRoomRef.current.localParticipant.setScreenShareEnabled(false);
      return;
    }

    const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
    for (const pc of pcMapRef.current.values()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === "video");
      if (sender) {
        void sender.replaceTrack(camTrack);
      }
    }
  }, []);

  const setupSpeakingAnalyser = useCallback(
    (stream: MediaStream, activeChannelId: string) => {
      try {
        const audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        audioCtxRef.current = audioCtx;

        const samples = new Float32Array(analyser.fftSize);
        const tick = () => {
          analyser.getFloatTimeDomainData(samples);
          let sum = 0;
          for (let i = 0; i < samples.length; i++) {
            sum += samples[i] * samples[i];
          }
          const rms = Math.sqrt(sum / samples.length);
          const pct = Math.min(100, Math.round(rms * 450));
          const speaking = rms > 0.02;

          setAudioLevel(pct);
          setLocalSpeaking(speaking);

          if (speaking !== lastSpeakingRef.current) {
            lastSpeakingRef.current = speaking;
            getColabSocket().emit("call:speaking", {
              channelId: activeChannelId,
              isSpeaking: speaking,
            });
          }

          speakingTimerRef.current = requestAnimationFrame(tick);
        };
        speakingTimerRef.current = requestAnimationFrame(tick);
      } catch {
        // AudioContext unavailable in restricted browser state
      }
    },
    []
  );

  const createPeerConnection = useCallback(
    (
      activeChannelId: string,
      targetUserId: string,
      targetName: string,
      initiator: boolean
    ) => {
      const existing = pcMapRef.current.get(targetUserId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcMapRef.current.set(targetUserId, pc);

      localStreamRef.current?.getTracks().forEach((track) => {
        if (localStreamRef.current) {
          pc.addTrack(track, localStreamRef.current);
        }
      });

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          getColabSocket().emit("call:signal", {
            channelId: activeChannelId,
            targetUserId,
            signal: { type: "ice", candidate: e.candidate },
          });
        }
      };

      pc.ontrack = (e) => {
        const remoteStream = e.streams[0] ?? null;
        setPeers((prev) => {
          const existingPeer = prev.find((p) => p.userId === targetUserId);
          const others = prev.filter((p) => p.userId !== targetUserId);
          return [
            ...others,
            {
              userId: targetUserId,
              name: targetName,
              stream: remoteStream,
              isSpeaking: existingPeer?.isSpeaking ?? false,
            },
          ];
        });
      };

      if (initiator) {
        void pc.createOffer().then(async (offer) => {
          await pc.setLocalDescription(offer);
          getColabSocket().emit("call:signal", {
            channelId: activeChannelId,
            targetUserId,
            signal: { type: "offer", sdp: offer },
          });
        });
      }

      return pc;
    },
    []
  );

  // Socket.IO signaling + live permission revocation
  useEffect(() => {
    if (!isConnected || !channelId) return;
    const sock = getColabSocket();

    const onUserJoined = (payload: {
      channelId: string;
      userId: string;
      name: string;
    }) => {
      if (payload.channelId !== channelId || provider === "LIVEKIT_SFU") return;
      createPeerConnection(channelId, payload.userId, payload.name, true);
    };

    const onUserLeft = (payload: { channelId: string; userId: string }) => {
      if (payload.channelId !== channelId) return;
      pcMapRef.current.get(payload.userId)?.close();
      pcMapRef.current.delete(payload.userId);
      setPeers((prev) => prev.filter((p) => p.userId !== payload.userId));
    };

    const onSpeaking = (payload: {
      channelId: string;
      userId: string;
      isSpeaking: boolean;
    }) => {
      if (payload.channelId !== channelId) return;
      setPeers((prev) =>
        prev.map((p) =>
          p.userId === payload.userId
            ? { ...p, isSpeaking: payload.isSpeaking }
            : p
        )
      );
    };

    const onSignal = async (payload: {
      channelId: string;
      fromUserId: string;
      fromName: string;
      signal: {
        type: "offer" | "answer" | "ice";
        sdp?: RTCSessionDescriptionInit;
        candidate?: RTCIceCandidateInit;
      };
    }) => {
      if (payload.channelId !== channelId || provider === "LIVEKIT_SFU") return;
      const pc = createPeerConnection(
        channelId,
        payload.fromUserId,
        payload.fromName,
        false
      );

      if (payload.signal.type === "offer" && payload.signal.sdp) {
        await pc.setRemoteDescription(payload.signal.sdp);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sock.emit("call:signal", {
          channelId,
          targetUserId: payload.fromUserId,
          signal: { type: "answer", sdp: answer },
        });
      } else if (payload.signal.type === "answer" && payload.signal.sdp) {
        await pc.setRemoteDescription(payload.signal.sdp);
      } else if (payload.signal.type === "ice" && payload.signal.candidate) {
        await pc.addIceCandidate(payload.signal.candidate);
      }
    };

    const onPermissionRevoked = (payload: {
      channelId: string;
      permission: "screen:share" | "call:join";
    }) => {
      if (payload.channelId !== channelId) return;
      if (payload.permission === "screen:share") {
        stopScreenSharing();
        setError("Screen sharing permission was revoked by an administrator.");
      } else if (payload.permission === "call:join") {
        setError("Call access was revoked for this channel.");
        leaveCall();
      }
    };

    sock.on("call:user-joined", onUserJoined);
    sock.on("call:user-left", onUserLeft);
    sock.on("call:speaking", onSpeaking);
    sock.on("call:signal", onSignal);
    sock.on("call:permission-revoked", onPermissionRevoked);

    return () => {
      sock.off("call:user-joined", onUserJoined);
      sock.off("call:user-left", onUserLeft);
      sock.off("call:speaking", onSpeaking);
      sock.off("call:signal", onSignal);
      sock.off("call:permission-revoked", onPermissionRevoked);
    };
  }, [
    isConnected,
    channelId,
    provider,
    createPeerConnection,
    stopScreenSharing,
    leaveCall,
  ]);

  // Network quality monitor via RTCPeerConnection.getStats()
  useEffect(() => {
    if (!isConnected || provider === "LIVEKIT_SFU") return;
    const interval = setInterval(async () => {
      const firstPc = pcMapRef.current.values().next().value;
      if (!firstPc) {
        setNetworkQuality("good");
        setNetworkRttMs(0);
        setNetworkLossPct(0);
        return;
      }

      try {
        const stats = await firstPc.getStats();
        let rttMs = 0;
        let packetsLost = 0;
        let packetsSent = 0;

        stats.forEach((report) => {
          if (
            report.type === "candidate-pair" &&
            report.state === "succeeded" &&
            typeof report.currentRoundTripTime === "number"
          ) {
            rttMs = Math.round(report.currentRoundTripTime * 1000);
          }
          if (report.type === "outbound-rtp") {
            packetsSent += report.packetsSent ?? 0;
          }
          if (report.type === "remote-inbound-rtp") {
            packetsLost += report.packetsLost ?? 0;
          }
        });

        const total = packetsSent + packetsLost;
        const lossPct =
          total > 0 ? Math.min(100, Math.round((packetsLost / total) * 100)) : 0;

        setNetworkRttMs(rttMs);
        setNetworkLossPct(lossPct);

        if (lossPct >= 5 || rttMs > 280) {
          setNetworkQuality("poor");
        } else if (lossPct >= 2 || rttMs > 150) {
          setNetworkQuality("fair");
        } else {
          setNetworkQuality("good");
        }
      } catch {
        // Ignore transient stats errors
      }
    }, 4000);

    return () => clearInterval(interval);
  }, [isConnected, provider]);

  const startCall = useCallback(
    async (params: {
      workspaceId: string;
      channelId: string;
      channelName: string;
      withVideo: boolean;
    }) => {
      setError(null);
      setIsConnecting(true);
      cleanupMedia();

      try {
        const tokenRes = await fetch("/api/calls/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channelId: params.channelId }),
        });
        const tokenData = await tokenRes.json();
        if (!tokenRes.ok) {
          setError(tokenData.error ?? "Permission denied to join call");
          setIsConnecting(false);
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: params.withVideo,
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        setMicEnabled(true);
        setCamEnabled(params.withVideo);
        setWorkspaceId(params.workspaceId);
        setChannelId(params.channelId);
        setChannelName(params.channelName);

        setupSpeakingAnalyser(stream, params.channelId);

        if (tokenData.provider === "LIVEKIT_SFU" && tokenData.url && tokenData.token) {
          setProvider("LIVEKIT_SFU");
          const room = new Room({ adaptiveStream: true, dynacast: true });
          livekitRoomRef.current = room;

          room.on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
            if (track.kind === Track.Kind.Video || track.kind === Track.Kind.Audio) {
              const mediaStream = new MediaStream([track.mediaStreamTrack]);
              setPeers((prev) => [
                ...prev.filter((p) => p.userId !== participant.identity),
                {
                  userId: participant.identity,
                  name: participant.name ?? "Collaborator",
                  stream: mediaStream,
                  isSpeaking: participant.isSpeaking,
                },
              ]);
            }
          });

          room.on(RoomEvent.ParticipantDisconnected, (participant) => {
            setPeers((prev) =>
              prev.filter((p) => p.userId !== participant.identity)
            );
          });

          await room.connect(tokenData.url, tokenData.token);
          await room.localParticipant.setMicrophoneEnabled(true);
          if (params.withVideo) {
            await room.localParticipant.setCameraEnabled(true);
          }
          setIsConnected(true);
          setIsConnecting(false);
          return;
        }

        setProvider("WEBRTC_MESH");
        const sock = getColabSocket();
        sock.emit(
          "call:join",
          {
            workspaceId: params.workspaceId,
            channelId: params.channelId,
            hasVideo: params.withVideo,
          },
          (res: {
            ok: boolean;
            error?: string;
            peers?: Array<{ userId: string; name: string }>;
          }) => {
            if (!res?.ok) {
              setError(res?.error ?? "Unable to join call");
              cleanupMedia();
              return;
            }
            setIsConnected(true);
            setIsConnecting(false);
            res.peers?.forEach((p) => {
              createPeerConnection(params.channelId, p.userId, p.name, false);
            });
          }
        );
      } catch {
        setError("Microphone or camera access was denied.");
        cleanupMedia();
      }
    },
    [cleanupMedia, createPeerConnection, setupSpeakingAnalyser]
  );

  const toggleMic = useCallback(() => {
    const next = !micEnabled;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    if (livekitRoomRef.current) {
      void livekitRoomRef.current.localParticipant.setMicrophoneEnabled(next);
    }
    setMicEnabled(next);
  }, [micEnabled]);

  const toggleCam = useCallback(async () => {
    const next = !camEnabled;
    if (livekitRoomRef.current) {
      await livekitRoomRef.current.localParticipant.setCameraEnabled(next);
      setCamEnabled(next);
      return;
    }

    const existingVideo = localStreamRef.current?.getVideoTracks()[0];
    if (existingVideo) {
      existingVideo.enabled = next;
      setCamEnabled(next);
    } else if (next && localStreamRef.current) {
      const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
      const videoTrack = camStream.getVideoTracks()[0];
      if (videoTrack) {
        localStreamRef.current.addTrack(videoTrack);
        for (const pc of pcMapRef.current.values()) {
          pc.addTrack(videoTrack, localStreamRef.current);
        }
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        setCamEnabled(true);
      }
    }
  }, [camEnabled]);

  const toggleScreenShare = useCallback(async () => {
    if (!channelId) return;
    if (screenEnabled) {
      stopScreenSharing();
      return;
    }

    // Verify backend screen:share permission first
    const allowed = await new Promise<boolean>((resolve) => {
      getColabSocket().emit(
        "call:screen-start",
        { channelId },
        (res: { ok: boolean; error?: string }) => {
          if (!res?.ok) {
            setError(res?.error ?? "Screen share permission denied");
          }
          resolve(Boolean(res?.ok));
        }
      );
    });
    if (!allowed) return;

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      screenStreamRef.current = displayStream;
      setScreenEnabled(true);

      screenTrack.onended = () => {
        stopScreenSharing();
      };

      if (livekitRoomRef.current) {
        await livekitRoomRef.current.localParticipant.setScreenShareEnabled(true);
        return;
      }

      for (const pc of pcMapRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) {
          await sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, displayStream);
        }
      }
    } catch {
      // User cancelled native screen picker
    }
  }, [channelId, screenEnabled, stopScreenSharing]);

  return (
    <CallContext.Provider
      value={{
        isConnected,
        isConnecting,
        workspaceId,
        channelId,
        channelName,
        provider,
        micEnabled,
        camEnabled,
        screenEnabled,
        localSpeaking,
        audioLevel,
        networkQuality,
        networkRttMs,
        networkLossPct,
        layoutMode,
        localStream,
        peers,
        error,
        setLayoutMode,
        startCall,
        toggleMic,
        toggleCam,
        toggleScreenShare,
        leaveCall,
      }}
    >
      {children}
    </CallContext.Provider>
  );
}

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error("useCall must be used inside CallProvider");
  }
  return ctx;
}
