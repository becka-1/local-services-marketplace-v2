import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import db from '../db/db.js';
import { sendVerificationEmail } from '../services/emailService.js';
import { OAuth2Client } from 'google-auth-library';

const googleClientId = process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '879774593708-5d0mukk04010hljgc1vmkongrfgjsdjc.apps.googleusercontent.com';
const googleClient = new OAuth2Client(googleClientId);

const JWT_SECRET = process.env.JWT_SECRET || 'your_super_secret_jwt_key_for_dev';
const JWT_EXPIRES_IN = '7d';

const getCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
});

const pendingRegistrations = new Map();
const pendingResets = new Map();
export const registerRequest = async (req, res) => {
  try {
    const { email, password, name, phone } = req.body;

    if (!email || !password || !name || !phone) {
      return res.status(400).json({ message: 'All fields are required.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: "Invalid email address format." });
    }

    const existingUser = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    if (existingUser.rows.length > 0) {
      return res.status(200).json({ message: 'Verification code sent to your email.' });
    }

    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 15 * 60 * 1000;

    pendingRegistrations.set(email, {
      email,
      passwordHash,
      name,
      phone,
      code,
      expiresAt
    });

    const emailSent = await sendVerificationEmail(email, code, 'email');
    
    if (!emailSent) {
      pendingRegistrations.delete(email);
      return res.status(500).json({ message: "Failed to send verification email. Please try again." });
    }

    res.status(200).json({ message: 'Verification code sent to your email.' });
  } catch (error) {
    console.error('Registration Request Error:', error);
    res.status(500).json({ message: 'Server error during registration request.' });
  }
};

export const registerConfirm = async (req, res) => {
  try {
    const { email, code } = req.body;

    if (!email || !code) {
      return res.status(400).json({ message: 'Email and verification code are required.' });
    }

    const pendingUser = pendingRegistrations.get(email);

    if (!pendingUser) {
      return res.status(400).json({ message: "No pending registration found for this email, or it has expired." });
    }

    if (Date.now() > pendingUser.expiresAt) {
      pendingRegistrations.delete(email);
      return res.status(400).json({ message: "Verification code has expired. Please sign up again." });
    }

    if (pendingUser.code !== code) {
      return res.status(400).json({ message: "Invalid verification code." });
    }

    // Check if user already exists just in case they registered while pending
    const existingUser = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    if (existingUser.rows.length > 0) {
      pendingRegistrations.delete(email);
      return res.status(409).json({ message: 'Email is already registered.' });
    }

    await db.query('BEGIN');

    const userResult = await db.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, role, created_at',
      [pendingUser.email, pendingUser.passwordHash]
    );

    const newUser = userResult.rows[0];

    await db.query(
      'INSERT INTO profiles (user_id, name, phone, email, email_verified) VALUES ($1, $2, $3, $4, true)',
      [newUser.id, pendingUser.name, pendingUser.phone, pendingUser.email]
    );

    await db.query('COMMIT');

    pendingRegistrations.delete(email);

    const token = jwt.sign({ id: newUser.id, role: newUser.role }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN,
    });

    res.cookie('token', token, getCookieOptions());

    res.status(201).json({
      message: 'Registration successful',
      token,
      user: {
        id: newUser.id,
        email: newUser.email,
        name: pendingUser.name,
        role: newUser.role,
      }
    });
  } catch (error) {
    await db.query('ROLLBACK');
    console.error('Registration Confirm Error:', error);
    res.status(500).json({ message: 'Server error during registration confirmation.' });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const userResult = await db.query(
      `SELECT u.*, p.name, p.profile_picture IS NOT NULL AS has_profile_picture
       FROM users u 
       LEFT JOIN profiles p ON u.id = p.user_id 
       WHERE u.email = $1`, 
      [email]
    );

    if (userResult.rows.length === 0) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const user = userResult.rows[0];

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN,
    });

    res.cookie('token', token, getCookieOptions());

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        has_profile_picture: user.has_profile_picture
      }
    });
  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ message: 'Server error during login.' });
  }
};

export const logout = (req, res) => {
  const { maxAge, ...clearOptions } = getCookieOptions();
  res.clearCookie('token', clearOptions);
  res.json({ message: 'Logged out successfully' });
};

export const getMe = async (req, res) => {
  try {
    const userId = req.user.id;

    const userResult = await db.query(
      `SELECT u.id, u.email, u.role, (u.password_hash IS NOT NULL) AS has_password, p.name, p.profile_picture IS NOT NULL AS has_profile_picture
       FROM users u 
       LEFT JOIN profiles p ON u.id = p.user_id 
       WHERE u.id = $1`, 
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }

    res.json({ user: userResult.rows[0] });
  } catch (error) {
    console.error('Get Me Error:', error);
    res.status(500).json({ message: 'Server error fetching user profile.' });
  }
};

export const googleLogin = async (req, res) => {
  try {
    const { token: idToken } = req.body;

    if (!idToken) {
      return res.status(400).json({ message: 'No Google ID token provided.' });
    }

    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: googleClientId,
    });

    const payload = ticket.getPayload();
    const { sub: googleId, email, name, picture } = payload;

    let userResult = await db.query('SELECT * FROM users WHERE google_id = $1 OR email = $2 LIMIT 1', [googleId, email]);
    let user = userResult.rows[0];

    if (!user) {
      await db.query('BEGIN');
      try {
        const insertUserResult = await db.query(
          'INSERT INTO users (email, google_id) VALUES ($1, $2) RETURNING id, email, role, created_at',
          [email, googleId]
        );
        user = insertUserResult.rows[0];

        await db.query(
          'INSERT INTO profiles (user_id, name, phone, email, email_verified, profile_picture) VALUES ($1, $2, $3, $4, true, $5)',
          [user.id, name, '', email, picture || null]
        );

        await db.query('COMMIT');
      } catch (insertErr) {
        await db.query('ROLLBACK');
        throw insertErr;
      }
    } else {
      if (!user.google_id) {
        await db.query('UPDATE users SET google_id = $1 WHERE id = $2', [googleId, user.id]);
      }
    }

    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN,
    });

    res.cookie('token', token, getCookieOptions());

    res.status(200).json({
      message: 'Google Login successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        name: name,
        role: user.role,
      }
    });

  } catch (error) {
    console.error('Google Login Error:', error);
    if (error.message.includes('Token used too late') || error.message.includes('Invalid token')) {
      return res.status(401).json({ message: 'Invalid or expired Google token.' });
    }
    res.status(500).json({ message: 'Server error during Google login.' });
  }
};

export const forgotPasswordRequest = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ message: 'Email is required.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: 'Invalid email address format.' });
    }

    const userResult = await db.query('SELECT id, email FROM users WHERE email = $1', [email]);
    
    // Always return success to prevent email enumeration, but only send if user exists
    if (userResult.rows.length === 0) {
      return res.status(200).json({ message: 'If an account with that email exists, we have sent a password reset code.' });
    }

    const user = userResult.rows[0];

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 15 * 60 * 1000;

    pendingResets.set(email, {
      userId: user.id,
      code,
      expiresAt
    });

    const emailSent = await sendVerificationEmail(email, code, 'password-reset');

    if (!emailSent) {
      pendingResets.delete(email);
      return res.status(500).json({ message: 'Failed to send password reset email. Please try again.' });
    }

    res.status(200).json({ message: 'If an account with that email exists, we have sent a password reset code.' });
  } catch (error) {
    console.error('Forgot Password Request Error:', error);
    res.status(500).json({ message: 'Server error during forgot password request.' });
  }
};

export const forgotPasswordReset = async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;

    if (!email || !code || !newPassword) {
      return res.status(400).json({ message: 'Email, code, and new password are required.' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters long.' });
    }

    const pendingReset = pendingResets.get(email);

    if (!pendingReset) {
      return res.status(400).json({ message: 'No pending password reset found for this email, or it has expired.' });
    }

    if (Date.now() > pendingReset.expiresAt) {
      pendingResets.delete(email);
      return res.status(400).json({ message: 'Reset code has expired. Please request a new one.' });
    }

    if (pendingReset.code !== code) {
      return res.status(400).json({ message: 'Invalid reset code.' });
    }

    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(newPassword, saltRounds);

    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, pendingReset.userId]);

    pendingResets.delete(email);

    res.status(200).json({ message: 'Password has been reset successfully.' });
  } catch (error) {
    console.error('Forgot Password Reset Error:', error);
    res.status(500).json({ message: 'Server error during password reset.' });
  }
};

export const changePassword = async (req, res) => {
  try {
    const userId = req.user.id;
    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (!newPassword) {
      return res.status(400).json({ message: 'New password is required.' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters long.' });
    }

    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({ message: 'New passwords do not match.' });
    }

    const userResult = await db.query('SELECT id, password_hash FROM users WHERE id = $1', [userId]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const user = userResult.rows[0];

    // If user already has a password set, verify their current password
    if (user.password_hash) {
      if (!currentPassword) {
        return res.status(400).json({ message: 'Current password is required.' });
      }

      const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
      if (!isMatch) {
        return res.status(400).json({ message: 'Current password is incorrect.' });
      }
    }

    // Hash the new password and update
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(newPassword, saltRounds);

    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, userId]);

    res.json({ message: 'Password updated successfully!' });
  } catch (error) {
    console.error('Change Password Error:', error);
    res.status(500).json({ message: 'Server error while updating password.' });
  }
};

