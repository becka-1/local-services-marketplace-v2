import { Telegraf, Markup } from 'telegraf';
import crypto from 'crypto';
import db from '../db/db.js';

let bot = null;
let socketIo = null;

// Helper to create and persist verification token in PostgreSQL
export async function createTelegramVerificationToken(userId, profilePhone) {
  const token = crypto.randomBytes(6).toString('hex');

  // Clean up any existing or expired sessions for this user
  await db.query(
    'DELETE FROM telegram_verifications WHERE user_id = $1 OR expires_at < NOW()',
    [Number(userId)]
  );

  // Store new token with 30-minute validity
  await db.query(
    `INSERT INTO telegram_verifications (token, user_id, phone, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '30 minutes')`,
    [token, Number(userId), profilePhone?.trim() || '']
  );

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
      const startPayload = ctx.startPayload?.trim();

      // Case 1: /start with a specific token payload
      if (startPayload) {
        const result = await db.query(
          `SELECT user_id, phone, expires_at 
           FROM telegram_verifications 
           WHERE token = $1 AND expires_at > NOW()`,
          [startPayload]
        );

        if (result.rows.length > 0) {
          const session = result.rows[0];

          // Save chatId to this session in database
          await db.query(
            `UPDATE telegram_verifications SET chat_id = $1 WHERE token = $2`,
            [chatId, startPayload]
          );

          return ctx.reply(
            `👋 Welcome to *LocalServices*!\n\nTo verify ownership of your phone number (${session.phone || 'on your profile'}), please tap the button below to share your phone number:`,
            {
              parse_mode: 'Markdown',
              ...Markup.keyboard([
                [Markup.button.contactRequest("📱 Share Phone Number")]
              ]).oneTime().resize()
            }
          );
        }
      }

      // Case 2: No payload or token not found — check if this chatId already has a pending session
      const existing = await db.query(
        `SELECT user_id, phone, expires_at 
         FROM telegram_verifications 
         WHERE chat_id = $1 AND expires_at > NOW()
         ORDER BY created_at DESC LIMIT 1`,
        [chatId]
      );

      if (existing.rows.length > 0) {
        const session = existing.rows[0];
        return ctx.reply(
          `👋 Welcome back to *LocalServices*!\n\nYou have an active verification for **${session.phone}**.\n\nPlease tap the button below to share your phone number:`,
          {
            parse_mode: 'Markdown',
            ...Markup.keyboard([
              [Markup.button.contactRequest("📱 Share Phone Number")]
            ]).oneTime().resize()
          }
        );
      }

      // Otherwise, the link was expired or not found
      return ctx.reply(
        "👋 Welcome to the *LocalServices Verification Bot*!\n\n" +
        "To verify your phone number:\n" +
        "1. Open your profile on LocalServices\n" +
        "2. Click **'Verify Now'** beside your phone number\n" +
        "3. Click **'Open Telegram Bot'** to start",
        { parse_mode: 'Markdown', ...Markup.removeKeyboard() }
      );
    });

    // Handle contact message
    bot.on('contact', async (ctx) => {
      const chatId = ctx.chat.id;
      const contact = ctx.message.contact;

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

      // Find pending verification: first by chatId, then fallback to matching phone digits
      let session = null;

      const chatSessionResult = await db.query(
        `SELECT token, user_id, phone 
         FROM telegram_verifications 
         WHERE chat_id = $1 AND expires_at > NOW()
         ORDER BY created_at DESC LIMIT 1`,
        [chatId]
      );

      if (chatSessionResult.rows.length > 0) {
        session = chatSessionResult.rows[0];
      } else {
        // Fallback: check all active sessions if phone matches
        const allActive = await db.query(
          `SELECT token, user_id, phone 
           FROM telegram_verifications 
           WHERE expires_at > NOW()`
        );

        for (const row of allActive.rows) {
          const profileDigits = cleanPhone(row.phone);
          if (
            sharedDigits === profileDigits ||
            sharedDigits.endsWith(profileDigits.replace(/^0+/, '')) ||
            profileDigits.endsWith(sharedDigits.replace(/^0+/, ''))
          ) {
            session = row;
            break;
          }
        }
      }

      if (!session) {
        return ctx.reply(
          "⚠️ No pending verification session found for this phone number.\n\nPlease open your profile page on LocalServices, click 'Verify Now', and click 'Open Telegram Bot'.",
          Markup.removeKeyboard()
        );
      }

      const profileDigits = cleanPhone(session.phone);
      const matches = sharedDigits === profileDigits ||
        sharedDigits.endsWith(profileDigits.replace(/^0+/, '')) ||
        profileDigits.endsWith(sharedDigits.replace(/^0+/, ''));

      if (!matches) {
        return ctx.reply(
          `⚠️ *Phone number mismatch!*\n\nYour Telegram phone (+${sharedDigits}) does not match the phone number on your profile (${session.phone}).\n\nPlease update your profile with your Telegram phone number and try again.`,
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
          [formattedPhone, session.user_id]
        );

        // Remove verification record
        await db.query(
          'DELETE FROM telegram_verifications WHERE user_id = $1',
          [session.user_id]
        );

        await ctx.reply(
          `🎉 *Verification Successful!*\n\nYour phone number (${formattedPhone}) has been confirmed for your LocalServices account.\n\nYou can now return to your browser.`,
          { parse_mode: 'Markdown', ...Markup.removeKeyboard() }
        );

        // Real-time socket notification
        if (socketIo) {
          socketIo.to(`user:${session.user_id}`).emit("phone_verified", {
            phone: formattedPhone,
            phone_verified: true
          });
          console.log(`✅ Socket event 'phone_verified' emitted to user:${session.user_id}`);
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
  createTelegramVerificationToken
};
