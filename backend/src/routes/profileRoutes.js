import express from 'express';

import {
  getProfile,
  getProfilePicture,
  updateProfile,
  deleteProfilePicture,
  addSocialLink,
  deleteSocialLink,
  requestVerification,
  verifyCode,
  createTelegramSession,
  getPhoneVerificationStatus
} from "../controllers/profileController.js";

import upload from '../middleware/updload.js';
import { verifyToken } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get(
  "/:id/profile-picture",
  getProfilePicture
);

router.get(
  "/:id",
  getProfile
);

router.put(
  "/:id",
  verifyToken,
  upload.single("profile_picture"),
  updateProfile
);

router.delete(
  "/:id/profile-picture",
  verifyToken,
  deleteProfilePicture
);

router.post(
  "/:id/social-links",
  verifyToken,
  addSocialLink
);

router.delete(
  "/:id/social-links/:socialId",
  verifyToken,
  deleteSocialLink
);

router.post(
  "/:id/verify/request",
  verifyToken,
  requestVerification
);

router.post(
  "/:id/verify/confirm",
  verifyToken,
  verifyCode
);

router.post(
  "/:id/verify/telegram-session",
  verifyToken,
  createTelegramSession
);

router.get(
  "/:id/verify/phone-status",
  verifyToken,
  getPhoneVerificationStatus
);

export default router;