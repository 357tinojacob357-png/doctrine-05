const playerId = localStorage.getItem('doctrine05_player_id') || (() => {
  const id = 'plr_' + crypto.randomUUID();
  localStorage.setItem('doctrine05_player_id', id);
  return id;
})();

let session = { mode: 'PAUSE', remainingSeconds: 18000, stripeEnabled: false };
let targetPoint = { x: 210, y: 150 };
let shakeTime = 0;
let frameTick = 0;

let gameState = {
  tour: 1,
  votes: 54,
  money: 135,
  ideology: 'Sociale',
  north: 35,
  east: -25,
  army: 45,
  tech: 45,
  med: 42,
  healthRisk: 24,
  climateMode: 'Tempéré',
  climatePressure: 28,
  crisis: null,
  buildings: [
    { x: 115, y: 125, progress: 100, label: 'Base Navale', kind: 'naval' },
    { x: 165, y: 85, progress: 65, label: 'Complexe Tech', kind: 'tech' }
  ],
  units: [
    { id: 'u1', type: 'ship', name: 'Frégate Nord', x: 75, y: 235, tx: 145, ty: 245, angle: 0, wakes: [] },
    { id: 'u2', type: 'tank', name: 'Division Blindée', x: 140, y: 115, tx: 195, ty: 135, angle: 0, tracks: [] },
    { id: 'u3', type: 'jet', name: 'Escadron Rafale', x: 190, y: 70, tx: 255, ty: 145, angle: 0.5, contrail: [] }
  ],
  missiles: [],
  explosions: [],
  smoke: [],
  clouds: [
    { x: 40, y: 50, r: 42, speed: 0.14 },
    { x: 180, y: 130, r: 55, speed: 0.1 },
    { x: 270, y: 210, r: 48, speed: 0.12 }
  ]
};

const CRISES_POOL = [
  { title: 'Sécheresse agricole sévère', text: 'Baisse des rendements et tension sur l’eau. Risque sanitaire en hausse.', health: +7, votes: -4, money: -8 },
  { title: 'Incident maritime à l’Est', text: 'Navires non identifiés près des eaux territoriales. Pression diplomatique.', east: -12, votes: -2, money: 0 },
  { title: 'Épidémie saisonnière virulente', text: 'Les hôpitaux demandent des renforts de recherche médicale.', health: +9, votes: -3, money: -6 },
  { title: 'Tempête côtière majeure', text: 'Vents violents sur les infrastructures portuaires et ralentissement naval.', health: +3, votes: -2, money: -10 }
];

function formatTime(sec) {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function updateUI() {
  const btn = document.getElementById('btnToggleMode');
  const badge = document.getElementById('modeBadge');
  document.getElementById('timerDisplay').textContent = formatTime(session.remainingSeconds);

  if (session.mode === 'LECTURE') {
    btn.textContent = '⏸ Pause';
    btn.className = 'btn-mode lecture';
    badge.textContent = 'LECTURE • Décompte actif';
  } else {
    btn.textContent = '▶ Lecture';
    btn.className = 'btn-mode pause';
    badge.textContent = 'PAUSE • Temps gelé';
  }

  document.getElementById('tourNum').textContent = gameState.tour;
  document.getElementById('climateLabel').textContent = `${gameState.climateMode} (${gameState.climatePressure}%)`;
  document.getElementById('valVotes').textContent = `${gameState.votes}%`;
  document.getElementById('valMoney').textContent = `${gameState.money} Md€`;
  document.getElementById('valArmy').textContent = gameState.army;
  document.getElementById('valTech').textContent = gameState.tech;
  document.getElementById('valMed').textContent = gameState.med;
  document.getElementById('valHealthRisk').textContent = `${gameState.healthRisk}%`;
  document.getElementById('valNorth').textContent = `${gameState.north >= 0 ? 'Accord' : 'Froid'} (${gameState.north > 0 ? '+' : ''}${gameState.north})`;
  document.getElementById('valEast').textContent = `${gameState.east >= 0 ? 'Détente' : 'Tension'} (${gameState.east > 0 ? '+' : ''}${gameState.east})`;
  document.getElementById('selectIdeology').value = gameState.ideology;

  document.getElementById('crisisText').textContent = gameState.crisis
    ? `${gameState.crisis.title} : ${gameState.crisis.text}`
    : 'Aucune crise majeure active. Climat et frontières sous surveillance.';

  document.getElementById('paywallModal').classList.toggle('hidden', session.remainingSeconds > 0);
}

async function initSession() {
  try {
    const res = await fetch(`/api/session/${playerId}`);
    const data = await res.json();
    session.mode = data.mode;
    session.remainingSeconds = data.remainingSeconds;
    session.stripeEnabled = data.stripeEnabled;
    if (data.saveData) gameState = { ...gameState, ...data.saveData };
  } catch (e) {
    document.getElementById('saveStatus').textContent = 'Mode hors-ligne local';
  }
  updateUI();
}

document.getElementById('btnToggleMode').addEventListener('click', async () => {
  const nextMode = session.mode === 'PAUSE' ? 'LECTURE' : 'PAUSE';
  try {
    const res = await fetch(`/api/session/${playerId}/mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: nextMode })
    });
    const data = await res.json();
    session.mode = data.mode;
    session.remainingSeconds = data.remainingSeconds;
  } catch {
    session.mode = nextMode;
  }
  updateUI();
});

// Pause automatique si le téléphone est verrouillé ou quitté
document.addEventListener('visibilitychange', () => {
  if (document.hidden && session.mode === 'LECTURE') {
    navigator.sendBeacon(
      `/api/session/${playerId}/mode`,
      new Blob([JSON.stringify({ mode: 'PAUSE' })], { type: 'application/json' })
    );
    session.mode = 'PAUSE';
    updateUI();
  }
});

// Sauvegarde gratuite
document.getElementById('btnSaveFree').addEventListener('click', async () => {
  localStorage.setItem('doctrine05_local_backup', JSON.stringify(gameState));
  try {
    await fetch(`/api/session/${playerId}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: gameState })
    });
    document.getElementById('saveStatus').textContent = 'Sauvegardé (' + new Date().toLocaleTimeString() + ')';
  } catch {
    document.getElementById('saveStatus').textContent = 'Sauvé sur téléphone';
  }
});

// Paiement 3 € pour +5h
document.getElementById('btnPay3Eur').addEventListener('click', async () => {
  const res = await fetch('/api/checkout/3eur', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerId })
  });
  const data = await res.json();
  if (data.url) {
    window.location.href = data.url;
  } else {
    document.getElementById('stripeNotice').textContent = data.message || 'Paiement bientôt activé.';
  }
});

// Navigation onglets
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn, .tab-panel').forEach(el => el.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
  });
});

// Ciblage tactile sur la carte
const canvas = document.getElementById('mapCanvas');
const ctx = canvas.getContext('2d');

canvas.addEventListener('pointerdown', (e) => {
  const rect = canvas.getBoundingClientRect();
  targetPoint = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  document.getElementById('dispatchOverlay').textContent =
    `Cible verrouillée (${Math.round(targetPoint.x)}, ${Math.round(targetPoint.y)}). Choisis une action ou lance Lecture.`;
});

function launchMissile(fromUnit, tx, ty, color) {
  gameState.missiles.push({
    x: fromUnit.x,
    y: fromUnit.y,
    tx,
    ty,
    progress: 0,
    color
  });
}

function triggerExplosion(x, y) {
  shakeTime = 14;
  gameState.explosions.push({ x, y, r: 4, maxR: 38, alpha: 1 });
  for (let i = 0; i < 14; i++) {
    const a = (Math.PI * 2 * i) / 14 + Math.random() * 0.3;
    const spd = 0.8 + Math.random() * 2.2;
    gameState.smoke.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 0.3,
      r: 3 + Math.random() * 5,
      alpha: 0.9,
      hot: i % 2 === 0
    });
  }
}

document.querySelectorAll('[data-action]').forEach(btn => {
  btn.addEventListener('click', () => {
    const act = btn.dataset.action;
    if (act === 'build_base' && gameState.money >= 20) {
      gameState.money -= 20;
      gameState.buildings.push({ x: targetPoint.x, y: targetPoint.y, progress: 0, label: 'Base Tactique', kind: 'mil' });
      document.getElementById('dispatchOverlay').textContent = 'Chantier militaire lancé sur la zone ciblée.';
    } else if (act === 'build_med' && gameState.money >= 18) {
      gameState.money -= 18;
      gameState.buildings.push({ x: targetPoint.x, y: targetPoint.y, progress: 0, label: 'Centre Médical', kind: 'med' });
      document.getElementById('dispatchOverlay').textContent = 'Chantier de recherche médicale lancé.';
    } else if (act === 'move_all') {
      gameState.units.forEach((u, idx) => {
        u.tx = Math.max(25, Math.min(canvas.width - 25, targetPoint.x + (idx - 1) * 28));
        u.ty = Math.max(25, Math.min(canvas.height - 25, targetPoint.y + (idx - 1) * 18));
      });
      document.getElementById('dispatchOverlay').textContent = 'Ordres de mouvement transmis aux forces.';
    } else if (act === 'strike_air') {
      const jet = gameState.units.find(u => u.type === 'jet');
      if (jet) launchMissile(jet, targetPoint.x, targetPoint.y, '#fb7185');
      document.getElementById('dispatchOverlay').textContent = 'Missile air-sol tiré vers la cible.';
    } else if (act === 'strike_naval') {
      const ship = gameState.units.find(u => u.type === 'ship');
      if (ship) launchMissile(ship, targetPoint.x, targetPoint.y, '#38bdf8');
      document.getElementById('dispatchOverlay').textContent = 'Salve navale tirée vers la cible.';
    } else if (act === 'weather_test') {
      const modes = ['Tempéré', 'Canicule', 'Tempête'];
      const next = modes[(modes.indexOf(gameState.climateMode) + 1) % modes.length];
      gameState.climateMode = next;
      gameState.climatePressure = next === 'Tempéré' ? 28 : next === 'Canicule' ? 64 : 82;
    }
    updateUI();
  });
});

// Politique & Investissements
document.getElementById('selectIdeology').addEventListener('change', (e) => {
  gameState.ideology = e.target.value;
  updateUI();
});

document.querySelectorAll('[data-invest]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (gameState.money < 12) return;
    gameState.money -= 12;
    const k = btn.dataset.invest;
    if (k === 'army') gameState.army = Math.min(100, gameState.army + 5);
    if (k === 'tech') gameState.tech = Math.min(100, gameState.tech + 5);
    if (k === 'med') {
      gameState.med = Math.min(100, gameState.med + 5);
      gameState.healthRisk = Math.max(5, gameState.healthRisk - 4);
    }
    updateUI();
  });
});

document.querySelectorAll('[data-diplo]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.diplo === 'north') gameState.north = Math.min(100, gameState.north + 8);
    if (btn.dataset.diplo === 'east') gameState.east = Math.min(100, gameState.east + 8);
    updateUI();
  });
});

document.querySelectorAll('[data-crisis]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.crisis === 'relief' && gameState.money >= 10) {
      gameState.money -= 10;
      gameState.healthRisk = Math.max(5, gameState.healthRisk - 6);
      gameState.votes = Math.min(100, gameState.votes + 3);
      gameState.crisis = null;
    } else if (btn.dataset.crisis === 'security') {
      gameState.army = Math.min(100, gameState.army + 4);
      gameState.votes = Math.max(0, gameState.votes - 2);
      gameState.crisis = null;
    }
    updateUI();
  });
});

// Boucle 1s : active uniquement en LECTURE
let tickCounter = 0;
setInterval(async () => {
  if (session.mode !== 'LECTURE') return;

  session.remainingSeconds = Math.max(0, session.remainingSeconds - 1);
  tickCounter++;

  // Toutes les 5 secondes de lecture = 1 cycle de simulation
  if (tickCounter % 5 === 0) {
    gameState.tour++;
    const income = Math.round(8 + gameState.tech * 0.15 + (gameState.ideology === 'Libérale' ? 4 : 0));
    gameState.money += income;

    gameState.buildings.forEach(b => {
      if (b.progress < 100) {
        b.progress = Math.min(100, b.progress + 25);
        if (b.progress === 100 && b.kind === 'med') gameState.med = Math.min(100, gameState.med + 4);
      }
    });

    if (Math.random() < 0.35 && !gameState.crisis) {
      const c = CRISES_POOL[Math.floor(Math.random() * CRISES_POOL.length)];
      gameState.crisis = c;
      gameState.healthRisk = Math.min(100, Math.max(0, gameState.healthRisk + (c.health || 0)));
      gameState.votes = Math.min(100, Math.max(0, gameState.votes + (c.votes || 0)));
      gameState.money = Math.max(0, gameState.money + (c.money || 0));
      document.getElementById('dispatchOverlay').textContent = `ALERTE : ${c.title}`;
    }
  }

  if (session.remainingSeconds % 10 === 0 || session.remainingSeconds === 0) {
    try {
      const res = await fetch(`/api/session/${playerId}/ping`, { method: 'POST' });
      const data = await res.json();
      session.remainingSeconds = data.remainingSeconds;
      session.mode = data.mode;
    } catch {}
  }

  updateUI();
}, 1000);

// Rendu visuel réaliste 60 fps
function drawTerrain(w, h) {
  // Océan profond avec dégradé
  const seaGrad = ctx.createLinearGradient(0, 0, 0, h);
  seaGrad.addColorStop(0, '#091e36');
  seaGrad.addColorStop(1, '#051120');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, w, h);

  // Vagues marines subtiles
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let y = 180; y < h; y += 18) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 24) {
      const waveY = y + Math.sin((x * 0.04) + (frameTick * 0.03) + y) * 2.2;
      if (x === 0) ctx.moveTo(x, waveY);
      else ctx.lineTo(x, waveY);
    }
    ctx.stroke();
  }

  // Masse continentale supérieure avec relief et côte
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h * 0.56);
  ctx.bezierCurveTo(w * 0.72, h * 0.64, w * 0.45, h * 0.48, w * 0.22, h * 0.62);
  ctx.lineTo(0, h * 0.52);
  ctx.closePath();

  const landGrad = ctx.createLinearGradient(0, 0, w * 0.6, h * 0.6);
  landGrad.addColorStop(0, gameState.climateMode === 'Canicule' ? '#3f3622' : '#1b352b');
  landGrad.addColorStop(1, gameState.climateMode === 'Canicule' ? '#292215' : '#12241d');
  ctx.fillStyle = landGrad;
  ctx.fill();

  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.stroke();
  ctx.restore();
}

function renderLoop() {
  frameTick++;
  canvas.width = canvas.clientWidth;
  canvas.height = canvas.clientHeight;
  const w = canvas.width;
  const h = canvas.height;

  ctx.save();
  if (shakeTime > 0) {
    const mag = shakeTime * 0.35;
    ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    if (session.mode === 'LECTURE') shakeTime--;
  }

  drawTerrain(w, h);

  // Réticule de cible tactile
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(targetPoint.x, targetPoint.y, 12, 0, Math.PI * 2);
  ctx.moveTo(targetPoint.x - 16, targetPoint.y);
  ctx.lineTo(targetPoint.x + 16, targetPoint.y);
  ctx.moveTo(targetPoint.x, targetPoint.y - 16);
  ctx.lineTo(targetPoint.x, targetPoint.y + 16);
  ctx.stroke();

  // Bâtiments et chantiers réalistes
  gameState.buildings.forEach(b => {
    // Ombre portée
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(b.x - 9, b.y - 5, 22, 16);

    // Corps du bâtiment
    ctx.fillStyle = b.progress >= 100 ? '#1e293b' : '#451a03';
    ctx.strokeStyle = b.progress >= 100 ? '#10b981' : '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.fillRect(b.x - 11, b.y - 9, 22, 16);
    ctx.strokeRect(b.x - 11, b.y - 9, 22, 16);

    // Grue de chantier si en construction
    if (b.progress < 100) {
      ctx.strokeStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(b.x + 8, b.y - 9);
      ctx.lineTo(b.x + 8, b.y - 22);
      ctx.lineTo(b.x - 6, b.y - 19);
      ctx.stroke();
    }

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '10px system-ui';
    ctx.fillText(`${b.label} ${b.progress}%`, b.x - 24, b.y - 14);
  });

  // Unités militaires (Navire avec sillage, Tank avec blindage, Avion avec ombre portée)
  gameState.units.forEach(u => {
    const dx = u.tx - u.x;
    const dy = u.ty - u.y;
    const dist = Math.hypot(dx, dy);

    if (session.mode === 'LECTURE' && dist > 1.5) {
      const speed = u.type === 'jet' ? 0.95 : u.type === 'ship' ? 0.35 : 0.25;
      u.angle = Math.atan2(dy, dx);
      u.x += Math.cos(u.angle) * speed;
      u.y += Math.sin(u.angle) * speed;

      if (u.type === 'ship' && frameTick % 6 === 0) u.wakes.push({ x: u.x, y: u.y, alpha: 0.6, r: 3 });
      if (u.type === 'jet' && frameTick % 3 === 0) u.contrail.push({ x: u.x, y: u.y, alpha: 0.55 });
    }

    // Trajectoire prévue
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
    ctx.beginPath();
    ctx.moveTo(u.x, u.y);
    ctx.lineTo(u.tx, u.ty);
    ctx.stroke();
    ctx.setLineDash([]);

    if (u.type === 'ship') {
      u.wakes.forEach((wk, i) => {
        ctx.strokeStyle = `rgba(186, 230, 253, ${wk.alpha})`;
        ctx.beginPath();
        ctx.arc(wk.x, wk.y, wk.r, 0, Math.PI * 2);
        ctx.stroke();
        if (session.mode === 'LECTURE') { wk.r += 0.2; wk.alpha -= 0.015; }
        if (wk.alpha <= 0) u.wakes.splice(i, 1);
      });
      ctx.save();
      ctx.translate(u.x, u.y);
      ctx.rotate(u.angle);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(12, 0); ctx.lineTo(-9, -5); ctx.lineTo(-9, 5);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    } else if (u.type === 'tank') {
      ctx.save();
      ctx.translate(u.x, u.y);
      ctx.rotate(u.angle);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(-8, -5, 18, 12);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-9, -6, 18, 12);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(2, -1.5, 11, 3);
      ctx.restore();
    } else if (u.type === 'jet') {
      u.contrail.forEach((ct, i) => {
        ctx.fillStyle = `rgba(241, 245, 249, ${ct.alpha})`;
        ctx.fillRect(ct.x, ct.y, 2, 2);
        if (session.mode === 'LECTURE') ct.alpha -= 0.015;
        if (ct.alpha <= 0) u.contrail.splice(i, 1);
      });
      // Ombre portée au sol
      ctx.save();
      ctx.translate(u.x + 12, u.y + 16);
      ctx.rotate(u.angle);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.moveTo(10, 0); ctx.lineTo(-8, -7); ctx.lineTo(-4, 0); ctx.lineTo(-8, 7);
      ctx.closePath(); ctx.fill();
      ctx.restore();

      // Chasseur en altitude
      ctx.save();
      ctx.translate(u.x, u.y);
      ctx.rotate(u.angle);
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.moveTo(12, 0); ctx.lineTo(-9, -8); ctx.lineTo(-5, 0); ctx.lineTo(-9, 8);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  });

  // Missiles balistiques
  gameState.missiles.forEach((m, i) => {
    if (session.mode === 'LECTURE') m.progress += 0.03;
    const cx = m.x + (m.tx - m.x) * m.progress;
    const cy = m.y + (m.ty - m.y) * m.progress - Math.sin(m.progress * Math.PI) * 24;

    ctx.strokeStyle = m.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(m.x, m.y);
    ctx.lineTo(cx, cy);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();

    if (m.progress >= 1) {
      triggerExplosion(m.tx, m.ty);
      gameState.missiles.splice(i, 1);
    }
  });

  // Explosions multicouches + fumée
  gameState.explosions.forEach((ex, i) => {
    ctx.strokeStyle = `rgba(251, 146, 60, ${ex.alpha})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = `rgba(254, 240, 138, ${ex.alpha * 0.7})`;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.r * 0.45, 0, Math.PI * 2);
    ctx.fill();

    if (session.mode === 'LECTURE') {
      ex.r += 1.4;
      ex.alpha -= 0.03;
    }
    if (ex.alpha <= 0) gameState.explosions.splice(i, 1);
  });

  gameState.smoke.forEach((sm, i) => {
    ctx.fillStyle = sm.hot
      ? `rgba(249, 115, 22, ${sm.alpha})`
      : `rgba(100, 116, 139, ${sm.alpha * 0.7})`;
    ctx.beginPath();
    ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
    ctx.fill();
    if (session.mode === 'LECTURE') {
      sm.x += sm.vx;
      sm.y += sm.vy;
      sm.r += 0.15;
      sm.alpha -= 0.02;
    }
    if (sm.alpha <= 0) gameState.smoke.splice(i, 1);
  });

  // Couverture nuageuse et pluie selon météo
  gameState.clouds.forEach(cl => {
    if (session.mode === 'LECTURE') {
      cl.x += cl.speed;
      if (cl.x - cl.r > w) cl.x = -cl.r;
    }
    ctx.fillStyle = gameState.climateMode === 'Tempête'
      ? 'rgba(30, 41, 59, 0.35)'
      : 'rgba(248, 250, 252, 0.07)';
    ctx.beginPath();
    ctx.arc(cl.x, cl.y, cl.r, 0, Math.PI * 2);
    ctx.fill();
  });

  if (gameState.climateMode === 'Tempête') {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.25)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 18; i++) {
      const rx = ((i * 53 + frameTick * 4) % w);
      const ry = ((i * 97 + frameTick * 9) % h);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + 10);
      ctx.stroke();
    }
  }

  ctx.restore();
  requestAnimationFrame(renderLoop);
}

initSession();
renderLoop();
