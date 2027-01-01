import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppSelector, useAppDispatch } from '../redux/hooks';
import { setMuted, setCameraOff, endCall, setDuration, clearIncomingCall } from '../redux/slices/callSlice';
import VideoCallView from '../components/call/VideoCallView';
import CallEndedSummary from '../components/call/CallEndedSummary';
import { getSocket } from '../redux/socketHook';
import RTCConnection from '../services/rtcService';

const rtc = new RTCConnection();

const isMobileDevice = () => (
  Boolean(navigator.userAgentData?.mobile) ||
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
);

const ActiveCall = () => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const {
    isMuted,
    isCameraOff,
    duration,
    peer,
    incomingCall,
    callId,
    callRole,
    callSessionRestored,
  } = useAppSelector(state => state.call);
  const { user } = useAppSelector(state => state.auth);

  const [callState, setCallState] = useState('connecting');
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [error, setError] = useState(null);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false);
  const [cameraSwitchError, setCameraSwitchError] = useState('');
  const [canSwitchCamera] = useState(isMobileDevice);
  const [isFrontCamera, setIsFrontCamera] = useState(rtc.constraints.video.facingMode === 'user');
  const durationIntervalRef = useRef(null);
  const initializedRef = useRef(false);
  const endedRef = useRef(false);
  const recoveryIdRef = useRef(0);
  const offererIdRef = useRef(null);
  const recoveryTimerRef = useRef(null);

  // Snapshot remotePeer immediately into a ref — derived from Redux which gets cleared on endCall
  const remotePeerComputed = incomingCall
    ? { displayName: incomingCall.fromName, avatarUrl: incomingCall.fromAvatar, _id: incomingCall.from }
    : peer;
  const remotePeerRef = useRef(remotePeerComputed);
  if (remotePeerComputed) remotePeerRef.current = remotePeerComputed; // keep in sync while data exists

  // Also snapshot duration in a ref so call-ended handler has the latest value (not stale closure)
  const durationRef = useRef(duration);
  useEffect(() => { durationRef.current = duration; }, [duration]);

  // Snapshot callState in ref so handleEndCall inside the effect closure sees latest value
  const callStateRef = useRef(callState);
  useEffect(() => { callStateRef.current = callState; }, [callState]);

  const isCallee = callRole === 'callee' || (!callRole && !!incomingCall);

  // Stable handleEndCall that reads from refs, not stale closure values
  const handleEndCall = useRef(null);
  handleEndCall.current = (notifyRemote = true) => {
    if (endedRef.current) return;
    endedRef.current = true;

    const socket = getSocket();

    if (notifyRemote && remotePeerRef.current?._id) {
      socket?.emit('call-end', {
        to: remotePeerRef.current._id,
        callId,
      });
    }
    rtc.endCall();
    dispatch(endCall());
    dispatch(clearIncomingCall());
    setCallState('ended');
  };

  const handleSwitchCamera = async () => {
    if (isSwitchingCamera) return;

    setIsSwitchingCamera(true);
    setCameraSwitchError('');
    try {
      const stream = await rtc.switchCamera();
      setLocalStream(stream);
      setIsFrontCamera(rtc.constraints.video.facingMode === 'user');
    } catch (err) {
      console.error('Unable to switch video-call camera:', err);
      if (rtc.localStream) setLocalStream(rtc.localStream);
      setIsFrontCamera(rtc.constraints.video.facingMode === 'user');
      setCameraSwitchError('Could not switch cameras. Check camera permissions and try again.');
    } finally {
      setIsSwitchingCamera(false);
    }
  };

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    if (!remotePeerRef.current?._id || !callId) {
      navigate('/chat', { replace: true });
      return;
    }

    const socket = getSocket();
    if (!socket) {
      navigate('/chat', { replace: true });
      return;
    }

    let mediaReady = false;
    let socketWasConnected = socket.connected;
    let lastResumeSocketId = null;

    const requestResume = () => {
      if (!mediaReady || !socket.connected || lastResumeSocketId === socket.id) return;
      lastResumeSocketId = socket.id;
      setIsReconnecting(true);
      socket.emit('call-resume', { callId });
    };

    const configurePeerConnection = () => {
      if (!rtc.peerConnection) return;

      rtc.peerConnection.ontrack = (event) => {
        setRemoteStream(event.streams[0]);
        setCallState('active');
        setIsReconnecting(false);
      };

      rtc.peerConnection.onicecandidate = (event) => {
        if (event.candidate && remotePeerRef.current?._id) {
          socket.emit('ice-candidate', {
            to: remotePeerRef.current._id,
            candidate: event.candidate,
            callId,
          });
        }
      };

      rtc.peerConnection.onconnectionstatechange = () => {
        const connectionState = rtc.peerConnection?.connectionState;
        if (connectionState === 'connected') {
          clearTimeout(recoveryTimerRef.current);
          setIsReconnecting(false);
        } else if (connectionState === 'disconnected') {
          setIsReconnecting(true);
          clearTimeout(recoveryTimerRef.current);
          recoveryTimerRef.current = setTimeout(() => {
            lastResumeSocketId = null;
            requestResume();
          }, 3000);
        } else if (connectionState === 'failed') {
          clearTimeout(recoveryTimerRef.current);
          setIsReconnecting(true);
          lastResumeSocketId = null;
          requestResume();
        }
      };
    };

    const matchesCall = (eventCallId) => !eventCallId || eventCallId === callId;

    const onOffer = async ({ sdp, callId: eventCallId }) => {
      if (!matchesCall(eventCallId) || !rtc.peerConnection) return;
      try {
        const answer = await rtc.createAnswer(sdp);
        socket.emit('answer', {
          to: remotePeerRef.current._id,
          sdp: answer,
          callId,
        });
      } catch (err) {
        console.error('Failed to answer call offer:', err);
        setError('Could not reconnect the call. Please end it and try again.');
      }
    };

    const onAnswer = async ({ sdp, callId: eventCallId }) => {
      if (!matchesCall(eventCallId) || !rtc.peerConnection) return;
      try {
        await rtc.addRemoteAnswer(sdp);
      } catch (err) {
        console.error('Failed to apply call answer:', err);
        setError('Could not reconnect the call. Please end it and try again.');
      }
    };

    const onIceCandidate = async ({ candidate, callId: eventCallId }) => {
      if (matchesCall(eventCallId)) {
        await rtc.addIceCandidate(candidate);
      }
    };

    const onRecoveryPrepare = ({ callId: eventCallId, recoveryId, offererId }) => {
      if (!matchesCall(eventCallId) || !mediaReady || recoveryId <= recoveryIdRef.current) return;

      recoveryIdRef.current = recoveryId;
      offererIdRef.current = offererId;
      rtc.restartPeerConnection();
      setRemoteStream(null);
      setIsReconnecting(true);
      configurePeerConnection();
      socket.emit('call-recovery-ready', { callId, recoveryId });
    };

    const onRecoveryNegotiate = async ({ callId: eventCallId, recoveryId }) => {
      if (
        !matchesCall(eventCallId) ||
        recoveryId !== recoveryIdRef.current ||
        String(user?._id) !== String(offererIdRef.current)
      ) {
        return;
      }

      try {
        const offer = await rtc.createOffer();
        socket.emit('offer', {
          to: remotePeerRef.current._id,
          sdp: offer,
          callId,
        });
      } catch (err) {
        console.error('Failed to restart call negotiation:', err);
        setError('Could not reconnect the call. Please end it and try again.');
      }
    };

    const onCallEnded = ({ callId: eventCallId }) => {
      if (matchesCall(eventCallId)) handleEndCall.current(false);
    };

    const onPeerDisconnected = ({ callId: eventCallId }) => {
      if (matchesCall(eventCallId)) setIsReconnecting(true);
    };

    const onResumeRejected = ({ callId: eventCallId }) => {
      if (matchesCall(eventCallId)) handleEndCall.current(false);
    };

    const onSocketDisconnect = () => {
      clearTimeout(recoveryTimerRef.current);
      lastResumeSocketId = null;
      setIsReconnecting(true);
    };

    const onSocketConnect = () => {
      if (socketWasConnected || callSessionRestored) requestResume();
      socketWasConnected = true;
    };

    socket.on('call-ended', onCallEnded);
    socket.on('call-peer-disconnected', onPeerDisconnected);
    socket.on('call-recovery-prepare', onRecoveryPrepare);
    socket.on('call-recovery-negotiate', onRecoveryNegotiate);
    socket.on('call-resume-rejected', onResumeRejected);
    socket?.on('disconnect', onSocketDisconnect);
    socket.on('connect', onSocketConnect);

    const initCall = async () => {
      try {
        const stream = await rtc.getLocalStream();
        setLocalStream(stream);

        rtc.initPeerConnection();
        configurePeerConnection();
        mediaReady = true;
        socket.on('offer', onOffer);
        socket.on('answer', onAnswer);
        socket.on('ice-candidate', onIceCandidate);

        if (callSessionRestored) {
          setIsReconnecting(true);
          requestResume();
          setError(null);
          return;
        }

        if (isCallee) {
          setCallState('connecting');
        } else {
          const offer = await rtc.createOffer();
          socket.emit('offer', {
            to: remotePeerRef.current._id,
            sdp: offer,
            callId,
          });
        }

        setError(null);
      } catch (err) {
        console.error('Error setting up call:', err);
        if (err.name === 'NotAllowedError') {
          setError('Camera/Microphone permission denied. Please allow access and refresh.');
        } else if (err.name === 'NotFoundError') {
          setError('No camera or microphone found on this device.');
        } else {
          setError(err.message);
        }
      }
    };

    initCall();

    return () => {
      clearTimeout(recoveryTimerRef.current);
      socket?.off('offer', onOffer);
      socket?.off('answer', onAnswer);
      socket?.off('ice-candidate', onIceCandidate);
      socket?.off('call-ended', onCallEnded);
      socket?.off('call-peer-disconnected', onPeerDisconnected);
      socket?.off('call-recovery-prepare', onRecoveryPrepare);
      socket?.off('call-recovery-negotiate', onRecoveryNegotiate);
      socket?.off('call-resume-rejected', onResumeRejected);
      socket?.off('disconnect', onSocketDisconnect);
      socket?.off('connect', onSocketConnect);
      rtc.endCall();
    };
  }, []);

  // Duration timer — only runs when active
  useEffect(() => {
    if (callState === 'active') {
      durationIntervalRef.current = setInterval(() => {
        dispatch(setDuration(durationRef.current + 1));
      }, 1000);
    }
    return () => { if (durationIntervalRef.current) clearInterval(durationIntervalRef.current); };
  }, [callState, dispatch]);

  // ── Render ──

  if (error) {
    return (
      <div className="fixed inset-0 bg-snap-dark z-50 flex flex-col items-center justify-center p-6">
        <div className="text-center max-w-md">
          <h2 className="text-2xl font-bold mb-4 text-snap-yellow">Permission Required</h2>
          <p className="text-snap-white50 mb-6">{error}</p>
          <button onClick={() => window.location.reload()} className="px-6 py-3 bg-snap-yellow text-snap-dark rounded-full font-semibold">
            Refresh & Try Again
          </button>
          <button
            onClick={() => { dispatch(endCall()); dispatch(clearIncomingCall()); navigate('/chat', { replace: true }); }}
            className="mt-4 ml-3 px-6 py-3 bg-snap-darkMid text-white rounded-full font-semibold"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  if (callState === 'ended') {
    return (
      <CallEndedSummary
        peer={remotePeerRef.current}
        duration={durationRef.current}   // FIX: use ref — Redux duration is already reset to 0 by endCall()
        connectionType="p2p"
        onCallAgain={() => { dispatch(setDuration(0)); setCallState('connecting'); initializedRef.current = false; }}
        onMessage={() => navigate('/chat', { replace: true })}
      />
    );
  }

  if (callState === 'connecting') {
    return (
      <div className="fixed inset-0 bg-snap-dark z-40 flex flex-col items-center justify-center">
        <div className="text-center">
          {localStream && (
            <video
              autoPlay playsInline muted
              ref={el => { if (el) el.srcObject = localStream; }}
              className="w-40 h-56 rounded-2xl object-cover mx-auto mb-6 border-2 border-snap-yellow"
            />
          )}
          <h2 className="text-2xl font-bold mb-4">
            {isReconnecting ? 'Reconnecting to' : 'Connecting to'} {remotePeerRef.current?.displayName}...
          </h2>
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-snap-yellow mx-auto" />
          <p className="text-snap-white50 mt-4 text-sm">Waiting for the other person to connect</p>
          <button
            onClick={() => handleEndCall.current(true)}
            className="mt-6 px-6 py-2 bg-red-600 text-white rounded-full text-sm"
          >
            Cancel Call
          </button>
        </div>
      </div>
    );
  }

  return (
    <VideoCallView
      localStream={localStream}
      remoteStream={remoteStream}
      isReconnecting={isReconnecting}
      isMuted={isMuted}
      isCameraOff={isCameraOff}
      canSwitchCamera={canSwitchCamera}
      isFrontCamera={isFrontCamera}
      isSwitchingCamera={isSwitchingCamera}
      cameraSwitchError={cameraSwitchError}
      duration={duration}
      onMute={() => { rtc.toggleAudio(isMuted); dispatch(setMuted(!isMuted)); }}
      onCameraToggle={() => { rtc.toggleVideo(isCameraOff); dispatch(setCameraOff(!isCameraOff)); }}
      onSwitchCamera={handleSwitchCamera}
      onEnd={() => handleEndCall.current(true)}
      onSpeaker={() => alert('Speaker toggled')}
    />
  );
};

export default ActiveCall;