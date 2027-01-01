import { forwardRef } from 'react';
import Webcam from 'react-webcam';

const CameraView = forwardRef(({ onCapture, filterKey, facingMode, onUserMedia, onUserMediaError }, ref) => {
  const handleCapture = () => {
    const screenshot = ref.current?.getScreenshot();
    if (screenshot) {
      onCapture(screenshot, 'photo');
    }
  };

  return (
    <div className="relative w-full h-full bg-black">
      <Webcam
        ref={ref}
        audio={false}
        screenshotFormat="image/jpeg"
        videoConstraints={{
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        }}
        onUserMedia={onUserMedia}
        onUserMediaError={onUserMediaError}
        className="w-full h-full object-cover"
        style={{ transform: facingMode === 'user' ? 'scaleX(-1)' : 'none' }}
      />

      {/* Filter Overlay Placeholder */}
      {filterKey && (
        <div className="absolute inset-0 pointer-events-none bg-gradient-to-b from-transparent via-transparent to-black/40" />
      )}
    </div>
  );
});

export default CameraView;