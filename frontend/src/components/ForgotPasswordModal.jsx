import { useState } from 'react';
import ReactDOM from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { forgotPasswordRequest, forgotPasswordReset } from '../services/authApi.js';
import './AuthModals.css';

const ForgotPasswordModal = ({ isOpen, onClose, onSwitchToLogin }) => {
  const [step, setStep] = useState(1); // 1: Request, 2: Reset
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  if (!isOpen) return null;

  const handleRequestReset = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError('');
      setMessage('');
      const res = await forgotPasswordRequest(email);
      setMessage(res.message);
      setStep(2);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || 'Failed to request password reset.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError('');
      setMessage('');
      const res = await forgotPasswordReset({ email, code, newPassword });
      setMessage(res.message);
      
      // Close modal and switch back to login after short delay
      setTimeout(() => {
        onSwitchToLogin();
        // Reset state
        setStep(1);
        setEmail('');
        setCode('');
        setNewPassword('');
        setMessage('');
      }, 2000);

    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    onClose();
    setTimeout(() => {
        setStep(1);
        setError('');
        setMessage('');
        setCode('');
        setNewPassword('');
    }, 300);
  }

  return ReactDOM.createPortal(
    <AnimatePresence>
      <div className="auth-modal-backdrop" onClick={handleClose}>
        <motion.div
          className="auth-modal-container"
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.2 }}
        >
          <button className="auth-modal-close" onClick={handleClose}>&times;</button>
          <h2>Reset Password</h2>
          <p className="auth-modal-subtitle">
            {step === 1 ? 'Enter your email to receive a reset code.' : 'Enter your reset code and new password.'}
          </p>

          {error && <div className="auth-error">{error}</div>}
          {message && <div style={{ color: 'green', marginBottom: '15px', textAlign: 'center', fontSize: '14px' }}>{message}</div>}

          {step === 1 ? (
            <form onSubmit={handleRequestReset} className="auth-form">
              <div className="form-group">
                <label>Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="you@example.com"
                />
              </div>
              <button type="submit" className="btn-primary auth-btn-submit" disabled={loading}>
                {loading ? 'Sending...' : 'Send Reset Code'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetSubmit} className="auth-form">
               <div className="form-group">
                <label>Email Address</label>
                <input
                  type="email"
                  value={email}
                  disabled
                  style={{ backgroundColor: '#f5f5f5', color: '#888' }}
                />
              </div>
              <div className="form-group">
                <label>Verification Code</label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                  placeholder="123456"
                />
              </div>
              <div className="form-group">
                <label>New Password</label>
                <div className="password-input-wrapper">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    placeholder="Enter new password"
                    minLength="6"
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    tabIndex="-1"
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                  >
                    <i className={`fa-regular ${showNewPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                  </button>
                </div>
              </div>
              <button type="submit" className="btn-primary auth-btn-submit" disabled={loading}>
                {loading ? 'Resetting...' : 'Reset Password'}
              </button>
            </form>
          )}

          <div className="auth-switch">
            Remember your password?{' '}
            <button type="button" className="btn-link" onClick={onSwitchToLogin}>
              Log In
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
};

export default ForgotPasswordModal;
