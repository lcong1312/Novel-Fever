import CryptoJS from 'crypto-js';

export function extractNovelFeverContentKey(
  content: string,
  keyStart = 17,
  keyLength = 16,
) {
  const text = String(content || '').trim();
  if (text.length < keyStart + keyLength) {
    throw new Error('NovelFever encrypted content is too short.');
  }

  return {
    key: text.slice(keyStart, keyStart + keyLength),
    cleanContent: text.slice(0, keyStart) + text.slice(keyStart + keyLength),
  };
}

export function parseNovelFeverEncryptedContent(content: string) {
  const {key, cleanContent} = extractNovelFeverContentKey(content);
  const json = CryptoJS.enc.Base64.parse(cleanContent).toString(
    CryptoJS.enc.Utf8,
  );
  const envelope = JSON.parse(json) as {
    iv: string;
    value: string;
    mac?: string;
  };
  if (!envelope.iv || !envelope.value) {
    throw new Error('NovelFever encrypted content must contain iv and value.');
  }
  return {key, cleanContent, envelope};
}

export function decryptNovelFeverContent(content: string) {
  const {key, envelope} = parseNovelFeverEncryptedContent(content);
  const decrypted = CryptoJS.AES.decrypt(
    envelope.value,
    CryptoJS.enc.Utf8.parse(key),
    {
      iv: CryptoJS.enc.Base64.parse(envelope.iv),
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.NoPadding,
    },
  );

  return CryptoJS.enc.Utf8.stringify(decrypted).replace(/\0+$/g, '').trim();
}
