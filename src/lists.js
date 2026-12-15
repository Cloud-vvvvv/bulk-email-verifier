// Embedded reference lists. No network access, no external dependencies.
// The disposable list covers the most common throwaway providers; it is a
// curated snapshot, not an exhaustive registry — new disposable domains
// appear constantly, so absence from this list is not proof of permanence.

export const DISPOSABLE_DOMAINS = [
    '10minutemail.com', '10minutemail.net', '1secmail.com', '1secmail.net',
    '1secmail.org', 'anonbox.net', 'bccto.me', 'burnermail.io',
    'chacuo.net', 'discard.email', 'disposablemail.com', 'dispostable.com',
    'dropmail.me', 'emailondeck.com', 'fakeinbox.com', 'fakemail.net',
    'fakemailgenerator.com', 'getairmail.com', 'getnada.com', 'grr.la',
    'guerrillamail.biz', 'guerrillamail.com', 'guerrillamail.de',
    'guerrillamail.info', 'guerrillamail.net', 'guerrillamail.org',
    'guerrillamailblock.com', 'harakirimail.com', 'inboxbear.com',
    'inboxkitten.com', 'jetable.org', 'kasmail.com', 'mail.tm',
    'mailcatch.com', 'maildrop.cc', 'mailinator.com', 'mailinator.net',
    'mailinator.org', 'mailnesia.com', 'mailpoof.com', 'mailsac.com',
    'mintemail.com', 'minuteinbox.com', 'mohmal.com', 'mytemp.email',
    'mytrashmail.com', 'nada.email', 'nada.ltd', 'pokemail.net',
    'quickinbox.com', 'sharklasers.com', 'spam4.me', 'spambox.us',
    'spamgourmet.com', 'spamhereplease.com', 'spaml.de', 'temp-mail.io',
    'temp-mail.org', 'tempail.com', 'tempemail.co', 'tempemail.net',
    'tempinbox.com', 'tempmail.com', 'tempmail.net', 'tempmail.org',
    'tempmailaddress.com', 'tempmailo.com', 'temporarymail.com',
    'throwawaymail.com', 'throwaway.email', 'tmpeml.com', 'tmpmail.net',
    'tmpmail.org', 'trash-mail.com', 'trashmail.com', 'trashmail.de',
    'trashmail.net', 'trashmail.org', 'tmail.ws', 'wegwerfmail.de',
    'wegwerfmail.net', 'wegwerfmail.org', 'yopmail.com', 'yopmail.fr',
    'yopmail.net', 'zehnminutenmail.de',
];

export const FREE_PROVIDER_DOMAINS = [
    '126.com', '163.com', 'aol.com', 'att.net', 'bol.com.br',
    'btinternet.com', 'comcast.net', 'daum.net', 'earthlink.net',
    'fastmail.com', 'gmail.com', 'gmx.com', 'gmx.de', 'gmx.net',
    'googlemail.com', 'hotmail.co.uk', 'hotmail.com', 'hotmail.de',
    'hotmail.fr', 'icloud.com', 'inbox.com', 'libero.it', 'live.com',
    'lycos.com', 'mac.com', 'mail.com', 'me.com', 'msn.com',
    'naver.com', 'orange.fr', 'outlook.com', 'pm.me', 'proton.me',
    'protonmail.com', 'qq.com', 'rediffmail.com', 'sina.com',
    'sohu.com', 't-online.de', 'terra.com.br', 'tuta.io',
    'tutanota.com', 'uol.com.br', 'verizon.net', 'wanadoo.fr',
    'web.de', 'yahoo.ca', 'yahoo.co.uk', 'yahoo.com', 'yahoo.com.au',
    'yahoo.de', 'yahoo.es', 'yahoo.fr', 'yahoo.it', 'yandex.com',
    'yandex.ru', 'zoho.com',
];

// Canonical role local-parts: matched after lowercasing, stripping any
// "+tag", and removing dots / hyphens / underscores (so "no-reply",
// "no.reply" and "noreply" all match "noreply").
export const ROLE_LOCAL_PARTS = [
    'abuse', 'admin', 'administrator', 'alerts', 'billing', 'careers',
    'contact', 'customerservice', 'donotreply', 'enquiries', 'feedback',
    'hello', 'help', 'hostmaster', 'hr', 'info', 'inquiries', 'jobs',
    'legal', 'mail', 'marketing', 'media', 'newsletter', 'noreply',
    'notifications', 'office', 'orders', 'post', 'postmaster', 'press',
    'privacy', 'root', 'sales', 'security', 'service', 'services',
    'support', 'team', 'webmaster',
];

// Well-known mailbox domains used for typo suggestions (edit distance).
// Exact matches never produce a suggestion.
export const KNOWN_DOMAINS = [
    '126.com', '163.com', 'aol.com', 'fastmail.com', 'gmail.com',
    'gmx.com', 'gmx.net', 'googlemail.com', 'hotmail.com', 'icloud.com',
    'live.com', 'mac.com', 'mail.com', 'me.com', 'msn.com',
    'outlook.com', 'proton.me', 'protonmail.com', 'qq.com', 'yahoo.com',
    'yandex.com', 'zoho.com',
];
