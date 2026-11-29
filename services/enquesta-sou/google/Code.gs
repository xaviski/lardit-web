const POLL_VOTE_PREFIX = 'salaryVote:';
const POLL_VOTER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const POLL_ORIGINS = ['https://lardit.cat', 'https://www.lardit.cat'];

function doGet(event) {
  const origin = event?.parameter?.origin;
  const channel = event?.parameter?.channel;
  if (!POLL_ORIGINS.includes(origin) || typeof channel !== 'string' || !POLL_VOTER_ID.test(channel)) {
    return HtmlService.createHtmlOutput('Enquesta de L’Ardit.');
  }

  const template = HtmlService.createTemplateFromFile('Enquesta');
  template.parentOrigin = origin;
  template.channel = channel;
  return template.evaluate()
    .setTitle('Enquesta sobre el sou docent')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function validAmount_(amount) {
  return Number.isInteger(amount) && amount >= 1 && amount <= 100000;
}

function submitOrReadVote(payload) {
  if (typeof payload?.voterId !== 'string' || !POLL_VOTER_ID.test(payload.voterId)) {
    return { error: 'invalid_vote' };
  }
  const voteKey = POLL_VOTE_PREFIX + payload.voterId.toLowerCase();
  const hasAmount = Object.prototype.hasOwnProperty.call(payload, 'amount');
  if (hasAmount && !validAmount_(payload.amount)) return { error: 'invalid_vote' };

  let lock;
  try {
    lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return { error: 'unavailable' };

    const store = PropertiesService.getScriptProperties();
    const records = store.getProperties();
    if (!Object.prototype.hasOwnProperty.call(records, voteKey)) {
      if (!hasAmount) return { error: 'unknown_voter' };
      const amount = String(payload.amount);
      store.setProperty(voteKey, amount);
      records[voteKey] = amount;
    }

    let count = 0;
    let total = 0;
    for (const [key, value] of Object.entries(records)) {
      if (!key.startsWith(POLL_VOTE_PREFIX) || !POLL_VOTER_ID.test(key.slice(POLL_VOTE_PREFIX.length))) continue;
      const amount = Number(value);
      if (!validAmount_(amount)) continue;
      count += 1;
      total += amount;
    }
    return count ? { count, average: total / count } : { error: 'unavailable' };
  } catch {
    return { error: 'unavailable' };
  } finally {
    if (lock?.hasLock()) lock.releaseLock();
  }
}
