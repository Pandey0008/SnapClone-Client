import { useState, useRef } from 'react';
import { Camera, Send, Paperclip } from 'lucide-react';
import { uploadFile } from '../../services/uploadService';
import { useAppDispatch, useAppSelector } from '../../redux/hooks';
import { clearSuggestions } from '../../redux/slices/chatSlice';

const ChatInput = ({ onSend, onAttach, disabled = false, roomId }) => {
  const [text, setText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [sendError, setSendError] = useState('');
  const fileInputRef = useRef(null);
  const { accessToken } = useAppSelector((state) => state.auth);
 const { suggestions, suggestionsLoading } = useAppSelector((state) => state.chat);
 const dispatch = useAppDispatch();

  const handleSend = async (msgText) => {
   const toSend = (typeof msgText === 'string' ? msgText : text).trim();
    if (toSend && !disabled) {
      setSendError('');
      try {
        await onSend(toSend, null);
        setText('');
        dispatch(clearSuggestions());
      } catch (err) {
        console.error('Message send failed:', err);
        setSendError(err.message || 'Message could not be sent. Please try again.');
      }
    }
  }

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !accessToken) return;

    try {
      setUploading(true);
      const response = await uploadFile(file, 'chat-attachment', accessToken);
      
      if (response?.url || response?.secure_url) {
        const fileUrl = response.url || response.secure_url;
        // Send message with file URL as mediaUrl instead of text
        await onSend(null, fileUrl);
      }
    } catch (err) {
      console.error('File upload failed:', err);
      setSendError(err.message || 'Failed to upload file.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
  <div
    className="flex-shrink-0 bg-snap-darkMid border-t border-white/10 px-3 pt-2 flex flex-col gap-2"
    style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 0.5rem)' }}
  >

      {/* ADD: Suggestion chips row */}
      {(suggestionsLoading || suggestions.length > 0) && (
        <div className="flex gap-2 overflow-x-auto">
          {suggestionsLoading ? (
            // Skeleton chips
            [72, 96, 80].map((w, i) => (
              <div key={i} style={{ width: w }}
                className="h-8 rounded-full bg-white/10 animate-pulse" />
            ))
          ) : (
            suggestions.map((s, i) => (
              <button
                key={i}
                onClick={() => handleSend(s)}
                className="flex-shrink-0 px-3 py-1.5 rounded-full text-sm text-white/80 hover:text-white
                           bg-white/10 hover:bg-snap-yellow/20 border border-white/20
                           hover:border-snap-yellow/50 transition-all duration-200 whitespace-nowrap"
              >
                {s}
              </button>
            ))
          )}
        </div>
      )}

      {/* Existing input row — unchanged */}
      {sendError && <p role="alert" className="px-2 text-xs text-red-400">{sendError}</p>}
      <div className="flex items-center gap-1 sm:gap-3">
             {/* File Upload */}
      <input
        ref={fileInputRef}
        type="file"
        onChange={handleFileSelect}
        className="hidden"
        disabled={disabled || uploading}
        accept=".jpg,.jpeg,.png,.gif,.webp,.mp4,.mov,.pdf,.doc,.docx"
      />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={disabled || uploading}
        className="w-11 h-11 flex-shrink-0 flex items-center justify-center hover:bg-white/10 rounded-full transition disabled:opacity-40 touch-manipulation"
        title="Upload file"
        aria-label="Upload file"
      >
        <Paperclip size={24} />
      </button>

      {/* Camera Button */}
      <button
        type="button"
        onClick={onAttach}
        disabled={disabled}
        className="w-11 h-11 flex-shrink-0 flex items-center justify-center hover:bg-white/10 rounded-full transition disabled:opacity-40 touch-manipulation"
        title="Snap camera"
        aria-label="Open snap camera"
      >
        <Camera size={24} />
      </button>

      <div className="flex-1 relative">
        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSendError('');
          }}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          enterKeyHint="send"
          placeholder="Send a message..."
          disabled={disabled || uploading}
          className="w-full min-w-0 bg-snap-dark border border-white/10 rounded-3xl px-4 py-3 focus:outline-none focus:border-snap-yellow disabled:opacity-50"
        />
      </div>

      <button
        type="button"
        onClick={() => handleSend()}
        disabled={!text.trim() || disabled || uploading}
        className="w-12 h-12 flex-shrink-0 flex items-center justify-center bg-snap-yellow text-white rounded-full disabled:opacity-40 transition touch-manipulation"
        aria-label="Send message"
      >
        <Send size={24} />
      </button>
      </div>
    </div>
  );
};

export default ChatInput;