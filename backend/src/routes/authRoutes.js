import express from 'express';
import { registerRequest, registerConfirm, login, logout, getMe, googleLogin, forgotPasswordRequest, forgotPasswordReset, changePassword } from '../controllers/authController.js';
import { verifyToken } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/register/request', registerRequest);
router.post('/register/confirm', registerConfirm);
router.post('/login', login);
router.post('/google', googleLogin);
router.post('/logout', logout);
router.get('/me', verifyToken, getMe);

router.post('/forgot-password/request', forgotPasswordRequest);
router.post('/forgot-password/reset', forgotPasswordReset);
router.put('/change-password', verifyToken, changePassword);

export default router;
