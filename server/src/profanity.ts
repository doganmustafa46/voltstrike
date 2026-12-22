const PROFANITY_LIST = [
  'yavsak', 'yvsak', 'yvsk', 'pic', 'pc', 'orospu', 'orsp', 'amk', 'aq', 'mk', 'sik', 'sikim', 'siktir', 'sktr', 'oc',
  'got', 'pust', 'pezevenk', 'pzv', 'kahpe', 'serefsiz', 'haysiyetsiz', 'ibne', 'gerizekali', 'aptal', 'salak', 'dangalak',
  'okuz', 'kaltak', 'surtuk', 'fahise', 'bok', 'tasak', 'tassak', 'tasag', 'dasak', 'dassak', 'dasag', 'yarak', 'yarrak',
  'amcik', 'gavat', 'munafik', 'koyim', 'koyayim', 'anasini', 'bacini', 'keserim', 'oldururum',
  'fuck', 'shit', 'bitch', 'asshole', 'dick', 'cunt', 'whore', 'slut', 'bastard',
  'nigger', 'faggot', 'retard', 'idiot', 'moron',
];

export const normalizeForProfanity = (input: string): string => {
  return input
    .toLocaleLowerCase('tr-TR')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ç/g, 'c')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/[\s._\-]+/g, '')
    .replace(/(.)\1+/g, '$1');
};

export const containsProfanity = (input: string): boolean => {
  if (!input) return false;
  const normalized = normalizeForProfanity(input);
  return PROFANITY_LIST.some((w) => normalized.includes(w));
};

export const safeFallbackName = (): string => {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `Oyuncu-${num}`;
};

export const sanitizePlayerName = (name: string): string => {
  const trimmed = (name || '').trim();
  if (!trimmed || containsProfanity(trimmed)) return safeFallbackName();
  return trimmed;
};

export const censorProfanity = (text: string): string => {
  if (!text) return text;
  if (!containsProfanity(text)) return text;
  return text
    .split(/\s+/)
    .map((word) => (containsProfanity(word) ? '***' : word))
    .join(' ');
};
