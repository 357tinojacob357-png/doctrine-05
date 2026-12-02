import Database from 'better-sqlite3';

const db = new Database('doctrine05.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS players (
    player_id TEXT PRIMARY KEY,
    remaining_seconds INTEGER NOT NULL DEFAULT 18000,
    mode TEXT NOT NULL DEFAULT 'PAUSE',
    play_started_at INTEGER,
    last_ping_at INTEGER,
    save_data TEXT,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS processed_payments (
    stripe_session_id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    credited_seconds INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
`);

export function getOrCreatePlayer(playerId) {
  let row = db.prepare('SELECT * FROM players WHERE player_id = ?').get(playerId);
  if (!row) {
    const now = Date.now();
    db.prepare(`
      INSERT INTO players (player_id, remaining_seconds, mode, updated_at)
      VALUES (?, 18000, 'PAUSE', ?)
    `).run(playerId, now);
    row = db.prepare('SELECT * FROM players WHERE player_id = ?').get(playerId);
  }
  return settleElapsedTime(row);
}

export function settleElapsedTime(player) {
  if (!player || player.mode !== 'LECTURE' || !player.play_started_at) {
    return player;
  }

  const now = Date.now();
  const effectiveEnd = player.last_ping_at && (now - player.last_ping_at > 45000)
    ? player.last_ping_at
    : now;

  const elapsedSec = Math.max(0, Math.floor((effectiveEnd - player.play_started_at) / 1000));
  const nextRemaining = Math.max(0, player.remaining_seconds - elapsedSec);
  const autoPaused = nextRemaining === 0 || (now - (player.last_ping_at || now) > 45000);

  db.prepare(`
    UPDATE players
    SET remaining_seconds = ?,
        mode = ?,
        play_started_at = ?,
        updated_at = ?
    WHERE player_id = ?
  `).run(
    nextRemaining,
    autoPaused ? 'PAUSE' : 'LECTURE',
    autoPaused ? null : effectiveEnd,
    now,
    player.player_id
  );

  return db.prepare('SELECT * FROM players WHERE player_id = ?').get(player.player_id);
}

export function setPlayerMode(playerId, targetMode) {
  const player = getOrCreatePlayer(playerId);
  const now = Date.now();

  if (targetMode === 'LECTURE') {
    if (player.remaining_seconds <= 0) {
      return { ...player, blocked: true };
    }
    db.prepare(`
      UPDATE players
      SET mode = 'LECTURE', play_started_at = ?, last_ping_at = ?, updated_at = ?
      WHERE player_id = ?
    `).run(now, now, now, playerId);
  } else {
    db.prepare(`
      UPDATE players
      SET mode = 'PAUSE', play_started_at = NULL, updated_at = ?
      WHERE player_id = ?
    `).run(now, playerId);
  }

  return getOrCreatePlayer(playerId);
}

export function pingPlayer(playerId) {
  const player = getOrCreatePlayer(playerId);
  if (player.mode === 'LECTURE' && player.remaining_seconds > 0) {
    db.prepare('UPDATE players SET last_ping_at = ? WHERE player_id = ?').run(Date.now(), playerId);
  }
  return getOrCreatePlayer(playerId);
}

export function saveGameFree(playerId, stateObj) {
  getOrCreatePlayer(playerId);
  db.prepare(`
    UPDATE players SET save_data = ?, updated_at = ? WHERE player_id = ?
  `).run(JSON.stringify(stateObj), Date.now(), playerId);
  return true;
}

export function creditFiveHoursOnce(stripeSessionId, playerId) {
  const exists = db.prepare('SELECT 1 FROM processed_payments WHERE stripe_session_id = ?').get(stripeSessionId);
  if (exists) return false;

  getOrCreatePlayer(playerId);
  const addSeconds = 18000;
  const now = Date.now();

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO processed_payments (stripe_session_id, player_id, credited_seconds, created_at)
      VALUES (?, ?, ?, ?)
    `).run(stripeSessionId, playerId, addSeconds, now);

    db.prepare(`
      UPDATE players SET remaining_seconds = remaining_seconds + ?, updated_at = ?
      WHERE player_id = ?
    `).run(addSeconds, now, playerId);
  });

  tx();
  return true;
}
