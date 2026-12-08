export interface ShareAttachment {
  dataUrl: string;
  filename: string;
}

export interface SharePayload {
  title: string;
  text: string;
  attachments?: ShareAttachment[];
}

export function dataUrlToFile(dataUrl: string, filename: string): File | null {
  try {
    if (!dataUrl || !dataUrl.includes(',')) return null;
    const parts = dataUrl.split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const binary = atob(parts[1]);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], filename || 'proof.jpg', {type: mime});
  } catch {
    return null;
  }
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename || 'image.jpg';
  document.body.append(link);
  link.click();
  link.remove();
}

export async function triggerUniversalShare(
  payload: SharePayload
): Promise<'shared' | 'aborted' | 'fallback'> {
  try {
    await navigator.clipboard.writeText(payload.text);
  } catch {
    // Clipboard optional
  }

  const files = (payload.attachments || [])
    .map((att) => dataUrlToFile(att.dataUrl, att.filename))
    .filter((f): f is File => Boolean(f));

  if (navigator.share) {
    // 1. Try native share with files + text (lets user pick WhatsApp, Telegram, Messenger, Mail, etc.)
    if (files.length > 0 && (!navigator.canShare || navigator.canShare({files}))) {
      try {
        await navigator.share({
          title: payload.title,
          text: payload.text,
          files,
        });
        return 'shared';
      } catch (err: any) {
        if (err?.name === 'AbortError') return 'aborted';
      }
    }

    // 2. Fallback to native share with text only if file sharing isn't supported
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
      });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') return 'aborted';
    }
  }

  return 'fallback';
}
