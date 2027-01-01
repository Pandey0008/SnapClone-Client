import { createSlice } from '@reduxjs/toolkit';

const callSlice = createSlice({
  name: 'call',
  initialState: {
    incomingCall: null, // { from, callType: 'video' | 'voice' }
    isInCall: false,
    isMuted: false,
    isCameraOff: false,
    isSpeaker: true,
    duration: 0,
    peer: null,
    callId: null,
    callType: null,
    callRole: null,
    callStatus: null,
    callSessionRestored: false,
    callSessionHydrated: false,
    localStream: null,
    remoteStream: null,
    connectionType: null, // 'p2p' | 'turn'
  },
  reducers: {
    setIncomingCall: (state, action) => {
      state.incomingCall = action.payload;
    },
    clearIncomingCall: (state) => {
      state.incomingCall = null;
    },
    startCall: (state, action) => {
      state.isInCall = true;
      state.peer = action.payload.peer;
      state.callId = action.payload.callId;
      state.callType = action.payload.callType;
      state.callRole = action.payload.callRole;
      state.callStatus = action.payload.callStatus || 'ringing';
      state.callSessionRestored = false;
      sessionStorage.setItem('activeCallSession', JSON.stringify({
        callId: state.callId,
        callType: state.callType,
        callRole: state.callRole,
        callStatus: state.callStatus,
        peer: state.peer,
      }));
    },
    setCallActive: (state, action) => {
      if (action.payload && action.payload !== state.callId) return;
      state.callStatus = 'active';
      sessionStorage.setItem('activeCallSession', JSON.stringify({
        callId: state.callId,
        callType: state.callType,
        callRole: state.callRole,
        callStatus: state.callStatus,
        peer: state.peer,
      }));
    },
    restoreCallSession: (state) => {
      try {
        const storedSession = sessionStorage.getItem('activeCallSession');
        const session = storedSession ? JSON.parse(storedSession) : null;

        if (
          session?.callId &&
          session.callStatus === 'active' &&
          session.peer?._id &&
          ['caller', 'callee'].includes(session.callRole)
        ) {
          state.isInCall = true;
          state.peer = session.peer;
          state.callId = session.callId;
          state.callType = session.callType;
          state.callRole = session.callRole;
          state.callStatus = session.callStatus;
          state.callSessionRestored = true;
        } else if (storedSession) {
          sessionStorage.removeItem('activeCallSession');
        }
      } catch (error) {
        console.error('Failed to restore call session:', error);
        sessionStorage.removeItem('activeCallSession');
      }
      state.callSessionHydrated = true;
    },
    endCall: (state) => {
      state.isInCall = false;
      state.duration = 0;
      state.localStream = null;
      state.remoteStream = null;
      state.peer = null;
      state.callId = null;
      state.callType = null;
      state.callRole = null;
      state.callStatus = null;
      state.callSessionRestored = false;
      sessionStorage.removeItem('activeCallSession');
    },
    setMuted: (state, action) => {
      state.isMuted = action.payload;
    },
    setCameraOff: (state, action) => {
      state.isCameraOff = action.payload;
    },
    setSpeaker: (state, action) => {
      state.isSpeaker = action.payload;
    },
    setDuration: (state, action) => {
      state.duration = action.payload;
    },
    setStreams: (state, action) => {
      state.localStream = action.payload.localStream;
      state.remoteStream = action.payload.remoteStream;
    },
  },
});

export const { 
  setIncomingCall,
  clearIncomingCall,
  startCall,
  setCallActive,
  restoreCallSession,
  endCall, 
  setMuted, 
  setCameraOff, 
  setSpeaker, 
  setDuration, 
  setStreams 
} = callSlice.actions;

export default callSlice.reducer;