import { useState, useEffect } from 'react';
import ReactDOM from 'react-dom';
import { changePassword } from '../services/authApi.js';
import './ChangePasswordModal.css';

const ChangePasswordModal = ({ isOpen, onClose, hasPassword = true, onSuccess }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (isOpen) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      setError('');
      setSuccess('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (hasPassword && !currentPassword) {
      setError('Please enter your current password.');
      return;
    }

    if (!newPassword || newPassword.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    try {
      setLoading(true);
      const res = await changePassword({
        currentPassword: hasPassword ? currentPassword : '',
        newPassword,
        confirmPassword,
      });

      setSuccess(res?.message || 'Password updated successfully!');
      setTimeout(() => {
        if (onSuccess) onSuccess();
        onClose();
      }, 1500);
    } catch (err) {
      console.error('Password change failed:', err);
      setError(err.response?.data?.message || 'Failed to update password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget && !loading) {
      onClose();
    }
  };

  return ReactDOM.createPortal(
    <div className="change-password-overlay" onClick={handleBackdropClick}>
      <div className="change-password-modal" role="dialog" aria-modal="true" aria-labelledby="change-password-title">
        <button
          type="button"
          className="change-password-close-btn"
          onClick={onClose}
          disabled={loading}
          aria-label="Close dialog"
        >
          <i className="fa-solid fa-times"></i>
        </button>

        <div className="change-password-header">
          <div className="change-password-icon-wrapper">
            <i className="fa-solid fa-shield-halved"></i>
          </div>
          <h2 id="change-password-title" className="change-password-title">
            {hasPassword ? 'Change Password' : 'Set Account Password'}
          </h2>
          <p className="change-password-subtitle">
            {hasPassword
              ? 'Enter your current password and choose a secure new one.'
              : 'Create a password so you can also log in directly with your email.'}
          </p>
        </div>

        {error && (
          <div className="change-password-alert error" role="alert">
            <i className="fa-solid fa-circle-exclamation"></i>
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="change-password-alert success" role="status">
            <i className="fa-solid fa-circle-check"></i>
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="change-password-form">
          {hasPassword && (
            <div className="change-password-field">
              <label htmlFor="current-password-input">Current Password</label>
              <div className="password-input-wrapper">
                <input
                  id="current-password-input"
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  required
                  disabled={loading || !!success}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowCurrent(!showCurrent)}
                  tabIndex="-1"
                  aria-label={showCurrent ? 'Hide password' : 'Show password'}
                >
                  <i className={`fa-regular ${showCurrent ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
            </div>
          )}

          <div className="change-password-field">
            <label htmlFor="new-password-input">New Password</label>
            <div className="password-input-wrapper">
              <input
                id="new-password-input"
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 6 characters"
                required
                minLength={6}
                disabled={loading || !!success}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowNew(!showNew)}
                tabIndex="-1"
                aria-label={showNew ? 'Hide password' : 'Show password'}
              >
                <i className={`fa-regular ${showNew ? 'fa-eye-slash' : 'fa-eye'}`}></i>
              </button>
            </div>
          </div>

          <div className="change-password-field">
            <label htmlFor="confirm-password-input">Confirm New Password</label>
            <div className="password-input-wrapper">
              <input
                id="confirm-password-input"
                type={showConfirm ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                required
                minLength={6}
                disabled={loading || !!success}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowConfirm(!showConfirm)}
                tabIndex="-1"
                aria-label={showConfirm ? 'Hide password' : 'Show password'}
              >
                <i className={`fa-regular ${showConfirm ? 'fa-eye-slash' : 'fa-eye'}`}></i>
              </button>
            </div>
          </div>

          <div className="change-password-actions">
            <button
              type="button"
              className="btn-change-password-cancel"
              onClick={onClose}
              disabled={loading || !!success}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-change-password-submit"
              disabled={loading || !!success}
            >
              {loading ? (
                <>
                  <span className="btn-spinner"></span> Updating...
                </>
              ) : (
                hasPassword ? 'Update Password' : 'Save Password'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default ChangePasswordModal;
