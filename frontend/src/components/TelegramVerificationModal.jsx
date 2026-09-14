import { useState, useEffect, useRef } from 'react';
import { createTelegramVerificationSession, checkPhoneVerificationStatus } from '../services/profileApi.js';
import { getSocket } from '../services/socket.js';
import './TelegramVerificationModal.css';

const TelegramVerificationModal = ({ isOpen, onClose, userId, phone, onVerified }) => {
  const [loading, setLoading] = useState(false);
  const [sessionData, setSessionData] = useState(null);
  const [error, setError] = useState(null);
  const [verified, setVerified] = useState(false);
  const [checking, setChecking] = useState(false);
  const pollIntervalRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      setSessionData(null);
      setError(null);
      setVerified(false);
      return;
    }

    const initSession = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await createTelegramVerificationSession(userId);
        if (data.alreadyVerified) {
          setVerified(true);
          setTimeout(() => {
            onVerified();
            onClose();
          }, 1200);
          return;
        }
        setSessionData(data);

        // Start gentle polling check every 3.5 seconds
        pollIntervalRef.current = setInterval(async () => {
          try {
            const status = await checkPhoneVerificationStatus(userId);
            if (status.phone_verified) {
              if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
              setVerified(true);
              setTimeout(() => {
                onVerified();
                onClose();
              }, 1200);
            }
          } catch (pollErr) {
            // silent poll error
          }
        }, 3500);

      } catch (err) {
        console.error("Failed to start Telegram session:", err);
        setError(err.response?.data?.message || "Failed to initialize Telegram verification.");
      } finally {
        setLoading(false);
      }
    };

    initSession();

    // Socket.IO real-time listener
    const socket = getSocket();
    const handleSocketVerified = (data) => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      setVerified(true);
      setTimeout(() => {
        onVerified(data);
        onClose();
      }, 1200);
    };

    socket.on('phone_verified', handleSocketVerified);

    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      socket.off('phone_verified', handleSocketVerified);
    };
  }, [isOpen, userId, onVerified, onClose]);

  const handleManualCheck = async () => {
    setChecking(true);
    try {
      const status = await checkPhoneVerificationStatus(userId);
      if (status.phone_verified) {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        setVerified(true);
        setTimeout(() => {
          onVerified();
          onClose();
        }, 1200);
      } else {
        setError("Not verified yet. Make sure you tapped '📱 Share Phone Number' in the Telegram bot.");
      }
    } catch (err) {
      setError("Unable to check verification status right now.");
    } finally {
      setChecking(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="tg-modal-overlay" onClick={onClose}>
      <div className="tg-modal-content" onClick={(e) => e.stopPropagation()}>
        <button className="tg-close-btn" onClick={onClose} aria-label="Close modal">
          <i className="fa-solid fa-times"></i>
        </button>

        <div className="tg-modal-header">
          <div className="tg-icon-wrapper">
            <i className="fa-brands fa-telegram"></i>
          </div>
          <h3>Verify with Telegram</h3>
          <p>Instant, free phone verification via our official Telegram bot.</p>
        </div>

        <div className="tg-modal-body">
          {error && (
            <div className="tg-alert tg-error">
              <i className="fa-solid fa-circle-exclamation"></i>
              <span>{error}</span>
            </div>
          )}

          {verified ? (
            <div className="tg-success-box">
              <div className="tg-success-icon">
                <i className="fa-solid fa-circle-check"></i>
              </div>
              <h4>Phone Number Verified!</h4>
              <p>Your phone number has been confirmed. Updating your profile...</p>
            </div>
          ) : loading ? (
            <div className="tg-loading-box">
              <div className="tg-spinner"></div>
              <p>Preparing Telegram verification link...</p>
            </div>
          ) : (
            <>
              <div className="tg-phone-preview">
                <span className="tg-label">Phone to verify:</span>
                <span className="tg-phone-value">{sessionData?.phone || phone}</span>
              </div>

              <div className="tg-steps">
                <div className="tg-step-item">
                  <span className="tg-step-number">1</span>
                  <span>Click <strong>Open Telegram Bot</strong> below.</span>
                </div>
                <div className="tg-step-item">
                  <span className="tg-step-number">2</span>
                  <span>In Telegram, tap <strong>Start</strong>.</span>
                </div>
                <div className="tg-step-item">
                  <span className="tg-step-number">3</span>
                  <span>Tap <strong>📱 Share Phone Number</strong> when prompted.</span>
                </div>
              </div>

              {sessionData?.botUrl && (
                <a
                  href={sessionData.botUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="tg-btn-primary"
                >
                  <i className="fa-brands fa-telegram"></i>
                  Open Telegram Bot
                </a>
              )}

              <div className="tg-pulse-status">
                <span className="tg-pulse-dot"></span>
                <span>Waiting for verification in Telegram...</span>
              </div>

              <div className="tg-footer-actions">
                <button
                  type="button"
                  onClick={handleManualCheck}
                  disabled={checking}
                  className="tg-btn-secondary"
                >
                  {checking ? (
                    <>
                      <i className="fa-solid fa-spinner fa-spin"></i> Checking...
                    </>
                  ) : (
                    "I've shared my number"
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default TelegramVerificationModal;
