import fs from 'fs';
import path from 'path';

export interface TelegramSendResult {
  ok: boolean;
  message: string;
}

function getTelegramEnv() {
  return {
    token: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    chatId: (process.env.TELEGRAM_CHAT_ID || '').trim(),
  };
}

export async function testTelegramConnection(): Promise<TelegramSendResult> {
  const { token, chatId } = getTelegramEnv();
  if (!token || !chatId) {
    return {
      ok: false,
      message: 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in server environment (.env / Secrets) to push clips directly to your phone.',
    };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
      signal: AbortSignal.timeout(10000),
    });
    const data = (await res.json()) as { ok?: boolean; result?: { username?: string }; description?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, message: data.description || `Telegram API returned HTTP ${res.status}` };
    }
    return {
      ok: true,
      message: `Connected to @${data.result?.username || 'bot'} — ready to push rendered MP4 clips to your phone.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to reach Telegram API.',
    };
  }
}

export async function sendVideoToTelegramPhone(params: {
  videoPath: string;
  caption: string;
}): Promise<TelegramSendResult> {
  const { token, chatId } = getTelegramEnv();
  if (!token || !chatId) {
    return {
      ok: false,
      message: 'TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID not configured on server. Use QR code or Share link instead.',
    };
  }
  if (!fs.existsSync(params.videoPath)) {
    return { ok: false, message: 'Rendered MP4 file not found on disk.' };
  }

  try {
    const fileBuf = fs.readFileSync(params.videoPath);
    const filename = path.basename(params.videoPath);
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('caption', params.caption.slice(0, 1000));
    form.append('supports_streaming', 'true');
    form.append('video', new Blob([fileBuf], { type: 'video/mp4' }), filename);

    const res = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(120000),
    });
    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        message: data.description || `Telegram sendVideo failed (HTTP ${res.status}).`,
      };
    }
    return { ok: true, message: 'MP4 sent to your phone via Telegram.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to send video via Telegram.',
    };
  }
}
