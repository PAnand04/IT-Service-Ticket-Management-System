// Self-service fixes for common problems. Shown in the Help center and as
// suggestions while an employee fills in a new ticket.
// Add or edit entries freely: `keywords` drive the matching.

export const FAQS = [
  /* ---------- Network ---------- */
  {
    id: 'wifi-drops',
    category: 'Network',
    title: 'Wi-Fi keeps disconnecting or is very slow',
    keywords: ['wifi', 'internet', 'disconnect', 'dropping', 'slow', 'connection', 'network'],
    steps: [
      'Turn Wi-Fi off and on again, or switch Airplane mode on for 10 seconds.',
      'Forget the office network and reconnect with your credentials.',
      'Move closer to an access point and check whether other devices are also affected.',
      'Restart your laptop. If it still drops, raise a ticket and mention where you were sitting.',
    ],
  },
  {
    id: 'vpn',
    category: 'Network',
    title: 'VPN will not connect',
    keywords: ['vpn', 'remote', 'tunnel', 'connect', 'timeout', 'timed'],
    steps: [
      'Confirm your normal internet works first by opening any website.',
      'Quit the VPN app fully and open it again.',
      'Check the date and time on your laptop are set automatically.',
      'If you changed your password recently, sign out of the VPN and sign in again.',
    ],
  },
  {
    id: 'site-unreachable',
    category: 'Network',
    title: 'A website or shared drive will not open',
    keywords: ['website', 'site', 'drive', 'shared', 'folder', 'unreachable', 'open', 'page'],
    steps: [
      'Try the same address on your phone to see if it is down for everyone.',
      'Clear the browser cache or try a private window.',
      'For a shared drive, reconnect to the VPN or office network and try again.',
      'Note the exact error message and raise a ticket if it persists.',
    ],
  },

  /* ---------- Account Access ---------- */
  {
    id: 'forgot-password',
    category: 'Account Access',
    title: 'I forgot my password',
    keywords: ['password', 'forgot', 'reset', 'login', 'sign'],
    steps: [
      'Use the "Forgot password" link on the sign-in page of the service.',
      'Check your email and spam folder for the reset link.',
      'Choose a new password of at least 8 characters that you have not used before.',
      'If no email arrives within 10 minutes, raise a ticket.',
    ],
  },
  {
    id: 'locked-out',
    category: 'Account Access',
    title: 'My account is locked after too many attempts',
    keywords: ['locked', 'lock', 'attempts', 'blocked', 'account', 'denied'],
    steps: [
      'Wait 15 minutes. Many accounts unlock automatically.',
      'Try again carefully, with Caps Lock off.',
      'If it is still locked, raise a ticket so an administrator can unlock it.',
    ],
  },
  {
    id: 'mfa',
    category: 'Account Access',
    title: 'Verification code or authenticator is not working',
    keywords: ['mfa', 'otp', 'code', 'authenticator', 'verification', 'two', 'factor'],
    steps: [
      'Check your phone has network signal and the correct date and time.',
      'In your authenticator app, wait for a fresh code and enter it within 30 seconds.',
      'If you got a new phone, raise a ticket so your verification can be reset.',
    ],
  },
  {
    id: 'folder-access',
    category: 'Account Access',
    title: 'I need access to a folder, tool or system',
    keywords: ['access', 'permission', 'folder', 'tool', 'request', 'denied', 'share'],
    steps: [
      'Ask your manager to confirm you should have this access.',
      'Raise a ticket naming the exact folder or tool and your manager.',
      'Access is granted once the owner approves, which usually takes a day.',
    ],
  },

  /* ---------- Hardware ---------- */
  {
    id: 'laptop-slow',
    category: 'Hardware',
    title: 'My laptop is slow or freezes',
    keywords: ['laptop', 'slow', 'freeze', 'frozen', 'hang', 'computer', 'performance', 'lag'],
    steps: [
      'Save your work and restart. A restart fixes more than people expect.',
      'Close apps and browser tabs you are not using.',
      'Check free disk space and delete large files you no longer need.',
      'Install any pending updates, then restart again. If it still struggles, raise a ticket.',
    ],
  },
  {
    id: 'printer',
    category: 'Hardware',
    title: 'Printer is offline or will not print',
    keywords: ['printer', 'print', 'offline', 'paper', 'jam', 'scan'],
    steps: [
      'Check the printer is on, has paper, and shows no error light.',
      'Remove and re-add the printer in your computer settings.',
      'Cancel stuck jobs from the print queue and try again.',
      'If a paper jam or toner fault, tell us the printer name and location.',
    ],
  },
  {
    id: 'monitor',
    category: 'Hardware',
    title: 'Monitor shows no signal or flickers',
    keywords: ['monitor', 'screen', 'display', 'signal', 'flicker', 'hdmi', 'blank'],
    steps: [
      'Check both ends of the cable and the monitor input source.',
      'Try a different cable or port if you can.',
      'On your laptop, press Windows + P and pick Duplicate or Extend.',
      'Restart the laptop with the monitor connected.',
    ],
  },
  {
    id: 'keyboard-mouse',
    category: 'Hardware',
    title: 'Keyboard or mouse is not responding',
    keywords: ['keyboard', 'mouse', 'trackpad', 'bluetooth', 'wireless', 'typing', 'cursor'],
    steps: [
      'Replace the batteries or charge the device, and check the USB receiver.',
      'Unplug and replug, or switch Bluetooth off and on.',
      'Try a different USB port.',
      'If it still fails, raise a ticket and mention the make and model.',
    ],
  },
  {
    id: 'battery',
    category: 'Hardware',
    title: 'Laptop battery drains quickly or will not charge',
    keywords: ['battery', 'charge', 'charging', 'charger', 'power', 'drain'],
    steps: [
      'Try a different power socket and check the charger cable for damage.',
      'Turn on battery saver and lower the screen brightness.',
      'Close apps running in the background.',
      'If it is not charging at all, raise a ticket right away and avoid using a damaged charger.',
    ],
  },

  /* ---------- Software ---------- */
  {
    id: 'app-crash',
    category: 'Software',
    title: 'An app crashes or will not open',
    keywords: ['app', 'application', 'crash', 'crashes', 'open', 'close', 'closes', 'error', 'software'],
    steps: [
      'Close the app completely and open it again.',
      'Restart your computer.',
      'Check for an update to the app and install it.',
      'If it still fails, raise a ticket with the exact error message or a screenshot.',
    ],
  },
  {
    id: 'outlook-sync',
    category: 'Software',
    title: 'Email is not sending, receiving or syncing',
    keywords: ['email', 'outlook', 'mail', 'sync', 'inbox', 'sending', 'receiving'],
    steps: [
      'Check you are online and the app does not say "Working offline".',
      'Check your mailbox is not full.',
      'Close and reopen the email app, or sign out and back in.',
      'Try the web version of your mail to see whether the problem is only in the app.',
    ],
  },
  {
    id: 'install',
    category: 'Software',
    title: 'I need new software installed',
    keywords: ['install', 'installation', 'software', 'licence', 'license', 'download', 'new'],
    steps: [
      'Check the company software portal first, as many apps can be installed there.',
      'If it is not listed, raise a ticket with the software name and why you need it.',
      'Installation needs approval and a valid licence, so allow a day or two.',
    ],
  },
  {
    id: 'meeting',
    category: 'Software',
    title: 'Camera or microphone does not work in meetings',
    keywords: ['camera', 'microphone', 'mic', 'audio', 'video', 'meeting', 'teams', 'zoom', 'sound'],
    steps: [
      'Check the camera and microphone are selected in the meeting app settings.',
      'Make sure no other app is using the camera.',
      'Check your computer privacy settings allow the app to use them.',
      'Rejoin the meeting or restart the app.',
    ],
  },

  /* ---------- Other ---------- */
  {
    id: 'equipment',
    category: 'Other',
    title: 'I need new or replacement equipment',
    keywords: ['equipment', 'new', 'replacement', 'headset', 'laptop', 'request', 'order', 'device'],
    steps: [
      'Raise a ticket describing what you need and why.',
      'Include your manager\'s name so the request can be approved.',
      'Requests are reviewed in the order they arrive.',
    ],
  },
  {
    id: 'phishing',
    category: 'Other',
    title: 'I received a suspicious email',
    keywords: ['phishing', 'suspicious', 'spam', 'scam', 'link', 'fraud', 'security', 'virus'],
    steps: [
      'Do not click any link or open any attachment.',
      'Do not reply or forward it to colleagues.',
      'Raise a ticket right away, set the priority to High, and mention the sender.',
      'If you already clicked or entered a password, say so in the ticket and change that password now.',
    ],
  },
];

// Everyday words that say nothing about the problem and would cause false matches.
const STOP = new Set([
  'not', 'working', 'work', 'works', 'worked', 'issue', 'issues', 'problem', 'problems',
  'keeps', 'keep', 'cant', 'cannot', 'wont', 'won', 'the', 'and', 'for', 'with', 'this',
  'that', 'have', 'has', 'are', 'was', 'but', 'you', 'can', 'help', 'please', 'need',
  'get', 'getting', 'again', 'still', 'after', 'when', 'what', 'why', 'how', 'from',
  'into', 'out', 'all', 'shows', 'show', 'showing', 'does', 'doesn', 'its', 'my', 'any',
]);

const normalise = (text) =>
  text
    .toLowerCase()
    .replace(/wi[\s-]?fi/g, 'wifi')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));

// Best matching fixes for what the employee has typed so far.
export function matchFaqs(text, category, limit = 3) {
  const words = [...new Set(normalise(text || ''))];
  if (!words.length) return FAQS.filter((f) => f.category === category).slice(0, limit);

  return FAQS.map((faq) => {
    const haystack = normalise(`${faq.title} ${faq.keywords.join(' ')}`);
    const hits = words.filter((w) => haystack.includes(w)).length;
    return { faq, score: hits * 2 + (hits && faq.category === category ? 1 : 0) };
  })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.faq);
}
