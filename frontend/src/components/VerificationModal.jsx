import { useState, useEffect } from 'react';
import { requestVerification, confirmVerification } from '../services/profileApi.js';
import './VerificationModal.css';

const VerificationModal = ({ isOpen, onClose, userId, type = 'email', contactValue, onVerified }) => {
  const [step, setStep] = useState(1); // 1: Request, 2: Confirm
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setCode('');
      setError(null);
      setSuccess(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleRequest = async () => {
    setLoading(true);
    setError(null);
    try {
      await requestVerification(userId, type);
      setStep(2);
    } catch (err) {
      setError(err.response?.data?.message || `Failed to send verification code to ${contactValue || 'your email'}.`);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!code || code.length !== 6) {
      setError("Please enter the 6-digit verification code.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await confirmVerification(userId, type, code);
      setSuccess(true);
      setTimeout(() => {
        if (onVerified) onVerified(type);
        onClose();
      }, 1200);
    } catch (err) {
      setError(err.response?.data?.message || `Invalid or expired verification code.`);
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setStep(1);
    setCode('');
    setError(null);
    setSuccess(false);
    onClose();
  };

  return (
    <div className="verification-modal-overlay" onClick={handleClose}>
      <div className="verification-modal-content" onClick={(e) => e.stopPropagation()}>
        <button className="verification-close-btn" onClick={handleClose} aria-label="Close modal">
          <i className="fa-solid fa-times"></i>
        </button>

        <div className="verification-modal-header">
          <div className="verification-icon-wrapper">
            <i className="fa-solid fa-envelope-circle-check"></i>
          </div>
          <h3>Verify Email Address</h3>
          <p>
            {step === 1
              ? `We will send a 6-digit verification code to ${contactValue}.`
              : `Enter the 6-digit code sent to ${contactValue}`}
          </p>
        </div>

        <div className="verification-modal-body">
          {error && (
            <div className="verification-error">
              <i className="fa-solid fa-circle-exclamation"></i>
              <span>{error}</span>
            </div>
          )}

          {success ? (
            <div className="verification-success-box">
              <div className="verification-success-icon">
                <i className="fa-solid fa-circle-check"></i>
              </div>
              <h4>Email Verified Successfully!</h4>
              <p>Your email address is now verified and confirmed.</p>
            </div>
          ) : step === 1 ? (
            <div className="verification-step-request">
              <div className="verification-target-badge">
                <span className="target-label">Target Email:</span>
                <span className="target-value">{contactValue}</span>
              </div>
              <button
                type="button"
                className="verification-btn-primary"
                onClick={handleRequest}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <i className="fa-solid fa-spinner fa-spin"></i> Sending Code...
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-paper-plane"></i> Send Verification Code
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="verification-step-confirm">
              <input
                type="text"
                maxLength="6"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="000000"
                autoFocus
                className="verification-code-input"
                disabled={loading}
              />
              <button
                type="button"
                className="verification-btn-primary"
                onClick={handleConfirm}
                disabled={loading || code.length !== 6}
              >
                {loading ? (
                  <>
                    <i className="fa-solid fa-spinner fa-spin"></i> Verifying...
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-check-circle"></i> Verify Code
                  </>
                )}
              </button>
              <button
                type="button"
                className="verification-btn-secondary"
                onClick={handleRequest}
                disabled={loading}
              >
                Resend Code
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default VerificationModal;
