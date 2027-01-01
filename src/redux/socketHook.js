import { useEffect, useSyncExternalStore } from "react";
import { io } from "socket.io-client";
import { API_BASE_URL } from "../config/api";
import { useAppDispatch } from "./hooks";
import {
  appendMessage,
  setTyping,
  markSnapViewed,
} from "../redux/slices/chatSlice";
import {
  setOnlineUsers,
  addOnlineUser,
  removeOnlineUser,
} from "../redux/slices/onlineSlice";
import { clearIncomingCall, setIncomingCall } from "../redux/slices/callSlice";
import { addIncomingSnap } from "../redux/slices/snapSlice";

let socketInstance = null;
const socketSubscribers = new Set();

const subscribeToSocket = (callback) => {
  socketSubscribers.add(callback);
  return () => socketSubscribers.delete(callback);
};

const getSocketSnapshot = () => socketInstance;

const notifySocketSubscribers = () => {
  socketSubscribers.forEach((callback) => callback());
};

export const useSocket = (user) => {
  const dispatch = useAppDispatch();
  const socket = useSyncExternalStore(subscribeToSocket, getSocketSnapshot, () => null);

  useEffect(() => {
    if (!user?._id) return;

    if (!socketInstance) {
      socketInstance = io(API_BASE_URL, {
        auth: { userId: user._id },
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
      });

      socketInstance.on("online-users", (userIds) =>
        dispatch(setOnlineUsers(userIds)),
      );
      socketInstance.on("user-online", (userId) =>
        dispatch(addOnlineUser(userId)),
      );
      socketInstance.on("user-offline", (userId) =>
        dispatch(removeOnlineUser(userId)),
      );

      socketInstance.on("new-message", ({ roomId, message }) => {
        dispatch(appendMessage({ roomId, message }));
      });

      socketInstance.on("typing-indicator", ({ userId, isTyping }) => {
        // console.log("User typing:", userId, isTyping);
      });

      socketInstance.on(
        "video-call-incoming",
        ({ callId, from, fromName, fromAvatar, callType }) => {
          dispatch(
            setIncomingCall({ callId, from, fromName, fromAvatar, callType }),
          );
        },
      );

      socketInstance.on(
        "voice-call-incoming",
        ({ callId, from, fromName, fromAvatar, callType }) => {
          dispatch(
            setIncomingCall({ callId, from, fromName, fromAvatar, callType }),
          );
        },
      );

      socketInstance.on("call-ended", () => {
        dispatch(clearIncomingCall());
      });

      socketInstance.on(
        "snap-received",
        ({
          snapId,
          senderId,
          senderName,
          senderAvatar,
          mediaType,
          caption,
        }) => {
          dispatch(
            addIncomingSnap({
              snapId,
              senderId,
              senderName,
              senderAvatar,
              mediaType,
              caption,
            }),
          );
        },
      );

      // When snap is viewed — update the bubble in chat from 👻 → opened
      socketInstance.on("snap-message-viewed", ({ snapId }) => {
        dispatch(markSnapViewed({ snapId }));
      });

      socketInstance.on("disconnect", () =>
        console.log("Disconnected from Socket.IO"),
      );
      socketInstance.on("connect_error", (error) =>
        console.error("Socket.IO error:", error),
      );
    }

    notifySocketSubscribers();
    return () => {};
  }, [user?._id, dispatch]);

  return socket;
};

export const getSocket = () => socketInstance;

export const joinRoom = (roomId) => {
  if (socketInstance) {
    socketInstance.emit("join-room", { roomId });
  }
};

export const leaveRoom = (roomId) => {
  if (socketInstance) socketInstance.emit("leave-room", { roomId });
};

export const sendTypingIndicator = (roomId, isTyping) => {
  if (socketInstance) socketInstance.emit("typing", { roomId, isTyping });
};
