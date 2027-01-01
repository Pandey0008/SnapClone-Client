import { memo, useEffect, useRef } from 'react';
import { Mic, MicOff, Video, VideoOff, PhoneOff, Volume2, RotateCw } from 'lucide-react';

const VideoCallView = memo(({
  localStream,
  remoteStream,
  isReconnecting,
  isMuted,
  isCameraOff,
  canSwitchCamera,
  isFrontCamera,
  isSwitchingCamera,
  cameraSwitchError,
  duration,
  onMute,
  onCameraToggle,
  onSwitchCamera,
  onEnd,
  onSpeaker
}) => {
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);

  // Set srcObject on video elements
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  return (
    <div className="relative w-full h-screen bg-black overflow-hidden">
      {/* Remote Video (Main) */}
      <video
        ref={remoteVideoRef}
        autoPlay
        playsInline
        className="absolute inset-0 w-full h-full object-cover"
        style={{ transform: 'scaleX(-1)' }}
      />
      {isReconnecting && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-10 rounded-full bg-black/70 px-4 py-2 text-sm text-white">
          Reconnecting call...
        </div>
      )}

      {/* Self PiP */}
      <div className="absolute top-6 right-6 w-28 h-40 bg-black rounded-3xl overflow-hidden border-4 border-snap-yellow shadow-2xl">
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover"
          style={{ transform: isFrontCamera ? 'scaleX(-1)' : 'none' }}
        />
        {isCameraOff && (
          <div className="absolute inset-0 bg-black/80 flex items-center justify-center">
            <VideoOff size={40} className="text-white/70" />
          </div>
        )}
      </div>

      {/* Top Info */}
      <div className="absolute top-8 left-1/2 -translate-x-1/2 bg-black/60 px-6 py-2 rounded-full text-sm flex items-center gap-2">
        <div className="w-2 h-2 bg-call-green rounded-full animate-pulse" />
        {Math.floor(duration / 60)}:{(duration % 60).toString().padStart(2, '0')}
      </div>

      {/* Controls */}
      {cameraSwitchError && (
        <div className="absolute bottom-28 left-1/2 -translate-x-1/2 z-10 rounded-lg bg-black/75 px-4 py-2 text-center text-sm text-white">
          {cameraSwitchError}
        </div>
      )}
      <div className="absolute bottom-12 left-1/2 -translate-x-1/2 flex gap-2">
        <button
          onClick={onMute}
          className={`w-14 h-14 rounded-full flex items-center justify-center ${isMuted ? 'bg-call-red' : 'bg-snap-darkMid'}`}
          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
        >
          {isMuted ? <MicOff size={28} /> : <Mic size={28} />}
        </button>

        <button
          onClick={onCameraToggle}
          className={`w-14 h-14 rounded-full flex items-center justify-center ${isCameraOff ? 'bg-call-red' : 'bg-snap-darkMid'}`}
          aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
        >
          {isCameraOff ? <VideoOff size={28} /> : <Video size={28} />}
        </button>

        {canSwitchCamera && (
          <button
            onClick={onSwitchCamera}
            disabled={isSwitchingCamera}
            className="w-14 h-14 rounded-full bg-snap-darkMid flex items-center justify-center disabled:opacity-50"
            aria-label="Switch camera"
            title="Switch camera"
          >
            <RotateCw size={24} className={isSwitchingCamera ? 'animate-spin' : ''} />
          </button>
        )}

        <button
          onClick={onEnd}
          className="w-14 h-14 bg-call-red rounded-full flex items-center justify-center"
          aria-label="End call"
        >
          <PhoneOff size={28} />
        </button>

        <button
          onClick={onSpeaker}
          className="w-14 h-14 bg-snap-darkMid rounded-full flex items-center justify-center"
          aria-label="Toggle speaker"
        >
          <Volume2 size={28} />
        </button>
      </div>
    </div>
  );
});

export default VideoCallView;