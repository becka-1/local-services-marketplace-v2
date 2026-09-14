import { Telegraf, Markup } from 'telegraf';
import crypto from 'crypto';
import db from '../db/db.js';

let bot = null;
let socketIo = null;

// Map to store active verification sessions: token -> { userId, profilePhone, expiresAt }
export const verificationSessions = new Map();

// Map to associate chatId with an active token
const chatPendingSessions = new Map();

export function createTelegramVerificationToken(userId, profilePhone) {
  const token = crypto.randomBytes(6).toString('hex');
  const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes validity
  verificationSessions.set(token, {
    userId: Number(userId),
    profilePhone: profilePhone?.trim() || '',
    expiresAt,
  });
  return token;
}

export function initTelegramBot(io) {
  socketIo = io;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const botUsername = process.env.TELEGRAM_BOT_USERNAME || 'localservicesverifybot';

  if (!token) {
    console.warn("⚠️ Telegram Bot: TELEGRAM_BOT_TOKEN is not defined in .env. Bot not started.");
    return null;
  }

  try {
    bot = new Telegraf(token);

    // Handle /start or /start <payload>
    bot.start(async (ctx) => {
      const chatId = ctx.chat.id;
      const startPayload = ctx.startPayload; // Telegraf automatically parses /start <token>

      if (!startPayload) {
        return ctx.reply(
          "👋 Welcome to the *LocalServices Verification Bot*!\n\nPlease start the verification directly from your profile page on LocalServices.",
          { parse_mode: 'Markdown' }
        );
      }

      const session = verificationSessions.get(startPayload);
      if (!session || Date.now() > session.expiresAt) {
        if (session) verificationSessions.delete(startPayload);
        return ctx.reply(
          "❌ This verification link has expired or is invalid. Please return to your profile and click 'Verify with Telegram' again to generate a new link."
        );
      }

      // Associate chatId with the token
      chatPendingSessions.set(chatId, startPayload);

      return ctx.reply(
        `👋 Welcome to *LocalServices*!\n\nTo verify ownership of your phone number (${session.profilePhone || 'on your profile'}), please tap the button below to share your phone number:`,
        {
          parse_mode: 'Markdown',
          ...Markup.keyboard([
            [Markup.button.contactRequest("📱 Share Phone Number")]
          ]).oneTime().resize()
        }
      );
    });

    // Handle contact message
    bot.on('contact', async (ctx) => {
      const chatId = ctx.chat.id;
      const contact = ctx.message.contact;
      const token = chatPendingSessions.get(chatId);

      if (!token) {
        return ctx.reply(
          "⚠️ No active verification session found. Please click 'Verify with Telegram' on your profile page to start.",
          Markup.removeKeyboard()
        );
      }

      const session = verificationSessions.get(token);
      if (!session || Date.now() > session.expiresAt) {
        chatPendingSessions.delete(chatId);
        if (session) verificationSessions.delete(token);
        return ctx.reply(
          "❌ Verification session has expired. Please restart the verification from your profile page.",
          Markup.removeKeyboard()
        );
      }

      // Security check: ensure user shared their own contact
      if (contact.user_id && contact.user_id !== ctx.from.id) {
        return ctx.reply(
          "❌ Security check failed: you can only share your own contact from this Telegram account.",
          Markup.removeKeyboard()
        );
      }

      const sharedPhone = contact.phone_number; // e.g. "251973112607" or "+251973112607"
      const cleanPhone = (p) => (p || '').replace(/\D/g, '');
      const sharedDigits = cleanPhone(sharedPhone);
      const profileDigits = cleanPhone(session.profilePhone);

      // Match check: account for local vs international prefixes (e.g. 0973112607 vs 251973112607)
      const matches = sharedDigits === profileDigits ||
        sharedDigits.endsWith(profileDigits.replace(/^0+/, '')) ||
        profileDigits.endsWith(sharedDigits.replace(/^0+/, ''));

      if (!matches) {
        return ctx.reply(
          `⚠️ *Phone number mismatch!*\n\nYour Telegram phone (+${sharedDigits}) does not match the phone number on your profile (${session.profilePhone}).\n\nPlease update your profile with your Telegram phone number and try again.`,
          { parse_mode: 'Markdown', ...Markup.removeKeyboard() }
        );
      }

      // Format standardized E.164 phone
      const formattedPhone = sharedPhone.startsWith('+') ? sharedPhone : `+${sharedPhone}`;

      try {
        await db.query(
          `UPDATE profiles 
           SET phone = $1, phone_verified = true, updated_at = CURRENT_TIMESTAMP 
           WHERE user_id = $2`,
          [formattedPhone, session.userId]
        );

        verificationSessions.delete(token);
        chatPendingSessions.delete(chatId);

        await ctx.reply(
          `🎉 *Verification Successful!*\n\nYour phone number (${formattedPhone}) has been verified for your LocalServices account.\n\nYou can now return to your browser.`,
          { parse_mode: 'Markdown', ...Markup.removeKeyboard() }
        );

        // Real-time socket notification
        if (socketIo) {
          socketIo.to(`user:${session.userId}`).emit("phone_verified", {
            phone: formattedPhone,
            phone_verified: true
          });
          console.log(`✅ Socket event 'phone_verified' emitted to user:${session.userId}`);
        }
      } catch (dbErr) {
        console.error("Database update error during Telegram verification:", dbErr);
        return ctx.reply(
          "❌ An error occurred while saving your verification. Please try again shortly.",
          Markup.removeKeyboard()
        );
      }
    });

    bot.catch((err, ctx) => {
      console.warn(`Telegram error for ${ctx?.updateType}:`, err.message);
    });

    bot.launch()
      .then(() => {
        console.log(`🤖 Telegram Bot @${botUsername} successfully launched and listening.`);
      })
      .catch((err) => {
        console.error("Telegram bot launch error:", err.message);
      });

    // Graceful stop
    process.once('SIGINT', () => bot.stop('SIGINT'));
    process.once('SIGTERM', () => bot.stop('SIGTERM'));

    return bot;
  } catch (err) {
    console.error("Failed to initialize Telegram bot:", err);
    return null;
  }
}

export default {
  initTelegramBot,
  createTelegramVerificationToken,
  verificationSessions
};
