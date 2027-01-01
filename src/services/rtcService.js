/**
 * WebRTC Video Call Helper
 * Handles peer-to-peer video calling functionality
 */

class RTCConnection {
  constructor() {
    this.peerConnection = null;
    this.localStream = null;
    this.remoteStream = null;
    this.iceCandidates = [];
    this.constraints = {
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: 'user'
      }
    };
  }

  /**
   * Get local media stream (camera + microphone)
   */
  async getLocalStream() {
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia(this.constraints);
      return this.localStream;
    } catch (error) {
      console.error('Error accessing media devices:', error);
      throw error;
    }
  }

  /**
   * Initialize peer connection
   */
  initPeerConnection(iceServers = []) {
    const config = {
      iceServers: iceServers.length > 0 ? iceServers : [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }
      ]
    };

    this.peerConnection = new RTCPeerConnection(config);

    // Add local stream tracks
    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        this.peerConnection.addTrack(track, this.localStream);
      });
    }

    // Handle remote stream
    this.peerConnection.ontrack = (event) => {
      this.remoteStream = event.streams[0];
    };

    // Handle ICE candidates
    this.peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        this.iceCandidates.push(event.candidate);
      }
    };

    this.peerConnection.onconnectionstatechange = () => {
      // console.log('Connection state:', this.peerConnection.connectionState);
    };
  }

  restartPeerConnection() {
    this.peerConnection?.close();
    this.peerConnection = null;
    this.remoteStream = null;
    this.iceCandidates = [];
    this.initPeerConnection();
  }

  /**
   * Create SDP offer
   */
  async createOffer() {
    const offer = await this.peerConnection.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: true
    });
    await this.peerConnection.setLocalDescription(offer);
    return offer;
  }

  /**
   * Create SDP answer
   */
  async createAnswer(offer) {
    await this.peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await this.peerConnection.createAnswer();
    await this.peerConnection.setLocalDescription(answer);
    return answer;
  }

  /**
   * Add remote answer
   */
  async addRemoteAnswer(answer) {
    await this.peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
  }

  /**
   * Add ICE candidate
   */
  async addIceCandidate(candidate) {
    try {
      if (candidate && this.peerConnection) {
        await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
      }
    } catch (error) {
      console.error('Error adding ICE candidate:', error);
    }
  }

  /**
   * Toggle audio
   */
  toggleAudio(enabled) {
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = enabled;
      });
    }
  }

  /**
   * Toggle video
   */
  toggleVideo(enabled) {
    if (this.localStream) {
      this.localStream.getVideoTracks().forEach((track) => {
        track.enabled = enabled;
      });
    }
  }

  /**
   * Switch camera
   */
  async switchCamera() {
    const currentStream = this.localStream;
    if (!currentStream) {
      throw new Error('Cannot switch cameras without an active local stream.');
    }

    const currentVideoTrack = currentStream.getVideoTracks()[0];
    if (!currentVideoTrack) {
      throw new Error('Cannot switch cameras without an active video track.');
    }

    const currentSettings = currentVideoTrack.getSettings();
    const currentDeviceId = currentSettings.deviceId;
    const currentFacingMode = this.constraints.video.facingMode || currentSettings.facingMode || 'user';
    const nextFacingMode = currentFacingMode === 'user' ? 'environment' : 'user';
    const cameraConstraints = { ...this.constraints.video };
    delete cameraConstraints.facingMode;
    const videoSender = this.peerConnection?.getSenders().find((sender) => sender.track?.kind === 'video');
    const audioTracks = currentStream.getAudioTracks();
    const previousTrackEnabled = currentVideoTrack.enabled;
    let currentTrackStopped = false;
    let nextVideoTrack;

    try {
      let alternateCamera = null;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((device) => (
          device.kind === 'videoinput' &&
          device.deviceId &&
          device.deviceId !== currentDeviceId
        ));
        const preferredLabel = nextFacingMode === 'user'
          ? /front|user|selfie/i
          : /back|rear|environment/i;
        alternateCamera = videoInputs.find((device) => preferredLabel.test(device.label)) || videoInputs[0];
      } catch (error) {
        console.warn('Unable to enumerate cameras before switching:', error);
      }

      currentVideoTrack.stop();
      currentTrackStopped = true;

      const nextCameraRequests = [
        ...(alternateCamera
          ? [() => navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              ...cameraConstraints,
              deviceId: { exact: alternateCamera.deviceId }
            }
          })]
          : []),
        () => navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            ...cameraConstraints,
            facingMode: { exact: nextFacingMode }
          }
        }),
        () => navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            ...cameraConstraints,
            facingMode: { ideal: nextFacingMode }
          }
        }),
      ];
      let lastCameraError;

      for (const requestCamera of nextCameraRequests) {
        try {
          const nextStream = await requestCamera();
          const candidateTrack = nextStream.getVideoTracks()[0];

          if (!candidateTrack) {
            nextStream.getTracks().forEach((track) => track.stop());
            throw new Error('The selected camera did not provide a video track.');
          }

          const candidateSettings = candidateTrack.getSettings();
          const didNotChangeCamera = candidateSettings.facingMode
            ? candidateSettings.facingMode !== nextFacingMode
            : currentDeviceId && candidateSettings.deviceId === currentDeviceId;

          if (didNotChangeCamera) {
            nextStream.getTracks().forEach((track) => track.stop());
            lastCameraError = new Error('The browser selected the current camera instead of switching.');
            continue;
          }

          nextVideoTrack = candidateTrack;
          break;
        } catch (error) {
          if (!['OverconstrainedError', 'NotFoundError', 'NotReadableError'].includes(error.name)) {
            throw error;
          }
          lastCameraError = error;
        }
      }

      if (!nextVideoTrack) {
        throw lastCameraError || new Error('No alternate camera is available.');
      }

      if (this.localStream !== currentStream) {
        throw new Error('The call ended while switching cameras.');
      }

      nextVideoTrack.enabled = previousTrackEnabled;
      const updatedStream = new MediaStream([...audioTracks, nextVideoTrack]);

      if (videoSender) {
        await videoSender.replaceTrack(nextVideoTrack);
      } else if (this.peerConnection) {
        this.peerConnection.addTrack(nextVideoTrack, updatedStream);
      }

      this.constraints.video.facingMode = nextFacingMode;
      this.localStream = updatedStream;
      return updatedStream;
    } catch (error) {
      nextVideoTrack?.stop();

      if (currentTrackStopped && this.localStream === currentStream) {
        try {
          const restoreCameraConstraint = currentDeviceId
            ? { deviceId: { exact: currentDeviceId } }
            : { facingMode: { ideal: currentFacingMode } };
          const restoredStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { ...cameraConstraints, ...restoreCameraConstraint }
          });
          const restoredTrack = restoredStream.getVideoTracks()[0];
          if (!restoredTrack) {
            restoredStream.getTracks().forEach((track) => track.stop());
            throw new Error('The previous camera did not provide a video track.');
          }

          restoredTrack.enabled = previousTrackEnabled;
          const recoveredLocalStream = new MediaStream([...audioTracks, restoredTrack]);
          if (videoSender) {
            await videoSender.replaceTrack(restoredTrack);
          } else if (this.peerConnection) {
            this.peerConnection.addTrack(restoredTrack, recoveredLocalStream);
          }
          this.localStream = recoveredLocalStream;
        } catch (restoreError) {
          console.error('Unable to restore the previous camera after switching failed:', restoreError);
        }
      }

      console.error('Error switching camera:', error);
      throw error;
    }
  }

  /**
   * End call and clean up
   */
  endCall() {
    if (this.peerConnection) {
      this.peerConnection.close();
      this.peerConnection = null;
    }

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => track.stop());
      this.localStream = null;
    }

    this.remoteStream = null;
    this.iceCandidates = [];
  }

  /**
   * Get connection stats
   */
  async getStats() {
    if (!this.peerConnection) return null;

    const stats = await this.peerConnection.getStats();
    const result = {};

    stats.forEach((report) => {
      if (report.type === 'inbound-rtp') {
        result.inbound = {
          bytesReceived: report.bytesReceived,
          packetsLost: report.packetsLost,
          jitter: report.jitter
        };
      } else if (report.type === 'outbound-rtp') {
        result.outbound = {
          bytesSent: report.bytesSent,
          framesSent: report.framesSent
        };
      }
    });

    return result;
  }
}

export default RTCConnection;
