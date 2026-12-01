"use client";

import { useEffect, useRef, useState } from "react";
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Move,
  PhoneOff,
  Radio,
  Signal,
  Video,
  VideoOff,
} from "lucide-react";
import { useCall, type CallPeer } from "@/context/CallContext";

export default function FloatingCallWindow() {
  const {
    isConnected,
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
    toggleMic,
    toggleCam,
    toggleScreenShare,
    leaveCall,
  } = useCall();

  const [pos, setPos] = useState({ x: 24, y: 24 });
  const localVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, layoutMode]);

  if (!isConnected) return null;

  const qualityBadge =
    networkQuality === "good"
      ? "text-emerald-400 bg-emerald-950/70"
      : networkQuality === "fair"
        ? "text-amber-400 bg-amber-950/70"
        : "text-red-400 bg-red-950/70";

  if (layoutMode === "minimized") {
    return (
      <div className="fixed bottom-4 right-4 z-[90] flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#0B101B] text-white border border-slate-700 shadow-2xl animate-scale-in">
        <span
          className={`w-2.5 h-2.5 rounded-full ${
            localSpeaking ? "bg-emerald-400 animate-ping" : "bg-emerald-500"
          }`}
        />
        <span className="text-xs font-semibold">#{channelName}</span>
        <span className="text-[11px] text-slate-400">
          {peers.length + 1} in call
        </span>
        <button
          type="button"
          onClick={toggleMic}
          className={`p-1.5 rounded-lg ${
            micEnabled ? "bg-slate-800" : "bg-red-600"
          }`}
          title="Toggle mic"
        >
          {micEnabled ? <Mic size={13} /> : <MicOff size={13} />}
        </button>
        <button
          type="button"
          onClick={() => setLayoutMode("floating")}
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700"
          title="Expand floating window"
        >
          <Maximize2 size={13} />
        </button>
        <button
          type="button"
          onClick={leaveCall}
          className="p-1.5 rounded-lg bg-red-600 hover:bg-red-700"
          title="Leave call"
        >
          <PhoneOff size={13} />
        </button>
      </div>
    );
  }

  const containerClass =
    layoutMode === "split"
      ? "fixed top-14 inset-x-0 z-[90] bg-[#0B101B]/95 backdrop-blur-md text-white border-b border-slate-800 shadow-2xl p-4 animate-fade-in"
      : "fixed z-[90] w-[360px] sm:w-[420px] rounded-2xl bg-[#0B101B]/95 backdrop-blur-md text-white border border-slate-700 shadow-2xl overflow-hidden animate-scale-in";

  return (
    <div
      style={
        layoutMode === "floating"
          ? { right: pos.x, bottom: pos.y }
          : undefined
      }
      className={containerClass}
    >
      {/* Drag / Header Bar */}
      <div
        onMouseDown={(e) => {
          if (layoutMode !== "floating") return;
          const startX = e.clientX;
          const startY = e.clientY;
          const orig = { ...pos };
          const onMove = (ev: MouseEvent) => {
            setPos({
              x: Math.max(12, orig.x - (ev.clientX - startX)),
              y: Math.max(12, orig.y - (ev.clientY - startY)),
            });
          };
          const onUp = () => {
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
          };
          window.addEventListener("mousemove", onMove);
          window.addEventListener("mouseup", onUp);
        }}
        className={`flex items-center justify-between px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 ${
          layoutMode === "floating" ? "cursor-move" : ""
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {layoutMode === "floating" && (
            <Move size={13} className="text-slate-400 shrink-0" />
          )}
          <Radio size={13} className="text-emerald-400 shrink-0" />
          <span className="text-xs font-bold truncate">#{channelName}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
            {provider === "LIVEKIT_SFU" ? "SFU" : "P2P"}
          </span>
          <span
            title={`RTT: ${networkRttMs}ms • Loss: ${networkLossPct}%`}
            className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded ${qualityBadge}`}
          >
            <Signal size={10} />
            {networkQuality}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setLayoutMode(layoutMode === "split" ? "floating" : "split")
            }
            className="p-1 rounded hover:bg-slate-800 text-slate-300 text-[10px]"
            title="Switch split / floating view"
          >
            {layoutMode === "split" ? (
              <Minimize2 size={13} />
            ) : (
              <Maximize2 size={13} />
            )}
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode("minimized")}
            className="px-1.5 py-0.5 rounded hover:bg-slate-800 text-slate-300 text-xs"
            title="Minimize call"
          >
            –
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-1.5 bg-red-950/70 text-red-300 text-[11px]">
          {error}
        </div>
      )}

      {/* Participant Video / Audio Grid with Speaking Rings */}
      <div
        className={`p-3 grid gap-2.5 ${
          layoutMode === "split"
            ? "grid-cols-2 md:grid-cols-4 max-w-6xl mx-auto"
            : "grid-cols-2"
        }`}
      >
        <div
          className={`rounded-xl bg-slate-900 p-2 border-2 transition-all ${
            localSpeaking
              ? "border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.45)]"
              : "border-slate-800"
          }`}
        >
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-24 object-cover rounded-lg bg-black"
          />
          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-200">
              You {screenEnabled ? "(Sharing)" : ""}
            </span>
            <div className="w-12 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-75"
                style={{ width: `${micEnabled ? audioLevel : 0}%` }}
              />
            </div>
          </div>
        </div>

        {peers.map((peer) => (
          <RemotePeerTile key={peer.userId} peer={peer} />
        ))}
      </div>

      {/* Persistent Controls */}
      <div className="px-4 py-2.5 bg-slate-900/90 border-t border-slate-800 flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={toggleMic}
          className={`p-2 rounded-xl transition-colors ${
            micEnabled
              ? "bg-slate-800 hover:bg-slate-700"
              : "bg-red-600 hover:bg-red-700"
          }`}
          title={micEnabled ? "Mute microphone" : "Unmute microphone"}
        >
          {micEnabled ? <Mic size={15} /> : <MicOff size={15} />}
        </button>

        <button
          type="button"
          onClick={() => void toggleCam()}
          className={`p-2 rounded-xl transition-colors ${
            camEnabled
              ? "bg-blue-600 hover:bg-blue-700"
              : "bg-slate-800 hover:bg-slate-700"
          }`}
          title="Toggle camera"
        >
          {camEnabled ? <Video size={15} /> : <VideoOff size={15} />}
        </button>

        <button
          type="button"
          onClick={() => void toggleScreenShare()}
          className={`p-2 rounded-xl transition-colors ${
            screenEnabled
              ? "bg-emerald-600 hover:bg-emerald-700"
              : "bg-slate-800 hover:bg-slate-700"
          }`}
          title="Share screen"
        >
          <MonitorUp size={15} />
        </button>

        <button
          type="button"
          onClick={leaveCall}
          className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
        >
          <PhoneOff size={14} /> Leave
        </button>
      </div>
    </div>
  );
}

function RemotePeerTile({ peer }: { peer: CallPeer }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current && peer.stream) {
      videoRef.current.srcObject = peer.stream;
    }
  }, [peer.stream]);

  return (
    <div
      className={`rounded-xl bg-slate-900 p-2 border-2 transition-all ${
        peer.isSpeaking
          ? "border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.45)]"
          : "border-slate-800"
      }`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className="w-full h-24 object-cover rounded-lg bg-black"
      />
      <div className="mt-1.5 text-[11px] font-medium text-slate-200 truncate">
        {peer.name}
      </div>
    </div>
  );
}
