// DOM UI: diegetic-leaning HUD, market/tavern/shipwright/governor panels,
// dialogue, map table, logbook, dance/duel/battle/stealth/land overlays,
// settings, save slots and the retirement hall of fame.
import { COIN, turnCoin } from './coin.js';
import { version } from '../../package.json';
import { lessonsHTML } from '../game/lessons.js';
import { companyHTML, hireHTML, fleetRows } from '../game/companyDesk.js';
import { bears } from '../sim/hunt.js';
import { SHIP, ECONOMY } from '../sim/config.js';
import { taleOf, hasHeard, heardTales, TALE_COUNT } from '../sim/tales.js';
import { storied, factorAt, unsettled, unwelcome } from '../sim/settlements.js';
import { warningFor } from '../sim/history.js';
import { LAYUPS, layUpCost } from '../sim/layup.js';
import { captives, captiveOffers, ransomFor, brokered, brokerPrice, rivalOf, raidTarget, petitionTerms } from '../sim/fates.js';
import { keysHTML, padHTML, glassHTML } from './keys.js';
import { drawChart, chartAt, coastline } from './chart.js';
import { landMask, tinted, MASK } from './landmask.js';
import { POLICIES } from '../sim/governors.js';
import { Vector3, Matrix } from '@babylonjs/core';
import { LOCALES, say } from '../core/i18n.js';
import { fmt } from '../core/rng.js';
import { WORLD, FAME, dateParts, fameTitle } from '../sim/config.js';
import { PORTS, GOODS, ITEMS, ITEM_BY_ID, SHIP_BY_ID, SKILL_TREES, DAUGHTER_BY_ID, NEMESES, CODEX, CITIES, TREASURES } from '../sim/content.js';
import { musterHands } from '../sim/hands.js';
import { bestKnown, runOffers } from '../sim/smuggle.js';
import { contrabandAt, quoteFor, victualOffer, loanOffer, cargoFree, bestSellPorts, sundriesStock, availabilityForShipyard } from '../sim/economy.js';
import { SPECIALISTS, crewReport, storesDays, SPECIALIST_BY_ID, shareDue } from '../sim/crew.js';
import { repairCost, damageReport, SHOT_TYPES } from '../sim/combat.js';
import { questSummary, whither, tavernBoard } from '../sim/quests.js';
import { hallOfFame } from '../sim/player.js';
import { reception } from './reception.js';
import { knownMaps, cityChainStatus } from '../sim/treasure.js';
import { KIN, KIN_IDS, reunionOf, kinRows, kinNotes, kinDesc, kinKnown, isHome } from '../sim/kin.js';
import { clueNow, fragmentsAt, termsFor, chartForSale, knownLeads, doorNotes, hoardDirections, cityDirections } from '../sim/clues.js';
import { portPosition, cityPosition } from '../sim/geography.js';
import { pageOpened, promptRead } from './reader.js';
import { modsHTML } from './mods.js';
import { legendsHTML } from './legends.js';
import { crownsHTML, envoyRows, honourHTML } from './crowns.js';
import { cueFor } from '../sim/fencing.js';
import { handPrice } from '../sim/crew.js';
import { weaponStockFor, weaponSummaryText, weaponLoadout, RARITY_LABEL, slotForItem, allWeapons } from '../sim/weapons.js';
import { isWife, homeDue } from '../sim/dance.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Keys are written [R] in the books, or [stealth:F] where they belong to another place, and drawn as whatever the player has in hand. */
export const keyed = (text) => esc(text).replace(/\[(?:(\w+):)?([A-Z]|Space|WASD)\]/g, (_, place, key) => `<kbd${place ? ` data-place="${place}"` : ''}>${key}</kbd>`);
const CODEX_HANDS = { Combat: 'duel', Courtship: 'dance', Stealth: 'stealth', 'Land Battle': 'land', Lore: 'treasure' };

export class UI {
  constructor(game) {
    this.game = game;
    this.hud = $('#hud');
    this.overlay = $('#overlay');
    this.dialogueEl = $('#dialogue');
    this.toasts = $('#toasts');
    this.promptEl = $('#hud-prompt');
    this.bannerEl = $('#hud-banner');
    this.modeHud = $('#mode-hud');
    this.screenStack = [];
    this.currentPanel = null;
    this._escapeAction = null;
    this._promptTimer = 0;
    this._bannerTimer = 0;
    this._minimap = $('#minimap');
    this._mmCtx = this._minimap?.getContext('2d');
    this._bindGlobal();
  }

  _bindGlobal() {
    this.overlay.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const action = btn.dataset.action;
      const value = btn.dataset.value;
      this.game.onUIAction(action, value, btn);
    });
    this.overlay.addEventListener('input', (e) => {
      const t = e.target; if (t.dataset.input) this.game.onUIInput(t.dataset.input, t.type === 'checkbox' ? (t.checked ? 'on' : 'off') : t.value); // a box says "on" whether it is ticked or not
    });
    this.dialogueEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      this.game.onUIAction(btn.dataset.action, btn.dataset.value, btn);
    });
    document.addEventListener('keydown', (e) => {
      if (this.overlay.classList.contains('hidden')) return;
      // The key that opened a book shuts it. The rest of the keys sleep while a page is open.
      if (!e.repeat && ['map', 'log'].includes(this.currentPanel) && this.game.input?.bindings?.[this.currentPanel]?.includes(e.code)) { e.stopImmediatePropagation(); this.game.onUIAction('close-panel'); return; }
      if (e.code !== 'Escape') return;
      if (!this.game.allowEscapeClose || !this._escapeAction) return;
      e.stopPropagation(); // or the same press would shut this panel and open the pause menu
      this.game.onUIAction(this._escapeAction);
    });
  }

  showLoading(v, text) {
    const l = $('#loading');
    if (text) $('#loading-text').textContent = text;
    l.classList.toggle('show', v);
    const fill = $('#loading-fill');
    if (fill) fill.style.width = v ? '100%' : '0%';
    if (v) turnCoin(document.querySelector('#loading .crest.coin')); // the seal turns on every loading card, boot, career and city load alike
  }

  fadeOut(ms = 400) {
    const f = $('#fade');
    f.style.transition = `opacity ${ms}ms ease`;
    f.style.opacity = '1';
    return new Promise((res) => setTimeout(res, ms));
  }
  fadeIn(ms = 500) {
    const f = $('#fade');
    f.style.transition = `opacity ${ms}ms ease`;
    f.style.opacity = '0';
    return new Promise((res) => setTimeout(res, ms));
  }

  /** The words on the dark while a scene is built. */
  travelCard(title, sub = '') {
    const f = $('#fade'); if (title) f.innerHTML = `<div class="travel"><h2>${esc(title)}</h2><p>${esc(sub || '')}</p></div>`;
    f.classList.toggle('travelling', !!title);
  }

  /** Notices raised behind the card wait until there is something to see. */
  holdNotices(on) {
    if (on) { this._held = this._held || []; return; }
    const held = this._held || []; this._held = null;
    for (const [fn, args] of held) this[fn](...args);
  }

  toast(text, kind = 'info', ms = 4200) {
    if (this.hushed) return; // months are passing: the report tells it
    if (this._held) { this._held.push(['toast', [text, kind, ms]]); return; }
    for (const old of this.toasts.children) if (old.textContent === text || old._said === text) { old.remove(); break; } // said again, it is said once
    const n = el('div', `toast ${kind}`, esc(text).replace(/&lt;(\/?kbd)&gt;/g, '<$1>')); n._said = text; // a key in a message is drawn as a key
    this.toasts.appendChild(n);
    requestAnimationFrame(() => n.classList.add('show'));
    setTimeout(() => {
      n.classList.remove('show');
      setTimeout(() => n.remove(), 500);
    }, ms);
    while (this.toasts.children.length > 5) this.toasts.firstChild.remove();
  }

  banner(text, ms = 2600) {
    if (this.hushed) return;
    if (this._held) { this._held.push(['banner', [text, ms]]); return; }
    this.bannerEl.textContent = text;
    this.bannerEl.classList.add('show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => this.bannerEl.classList.remove('show'), ms);
  }

  /** Words over people's heads, pinned to the speaker in the world. */
  /** The treasure chart: how each landmark bears from the cross, north at the top. */
  huntChart(treasure, marks) {
    const at = (deg, d) => [100 + Math.sin(deg * Math.PI / 180) * d, 100 - Math.cos(deg * Math.PI / 180) * d].map((v) => v.toFixed(1));
    const rose = Array.from({ length: 16 }, (_, i) => { const [x, y] = at(i * 22.5, 88), [u, v] = at(i * 22.5, i % 4 ? 83 : 78); return `<path d="M${x} ${y}L${u} ${v}"/>`; }).join('');
    const rays = marks.map((m) => { const [x, y] = at(m.bearing, 72), [u, v] = at(m.bearing, 11); return `<path class="ray" d="M${u} ${v}L${x} ${y}"/><circle class="ray" cx="${x}" cy="${y}" r="4"/>`; }).join('');
    const name = (s) => s[0].toUpperCase() + s.slice(1), deg = (b) => `${String(Math.round(b) % 360).padStart(3, '0')}\u00b0`;
    this.modeHud.innerHTML = `<div class="hunt-chart"><h3>${esc(treasure.name)}</h3><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="88"/>${rose}<text x="100" y="9">N</text>${rays}<path class="cross" d="M94 94L106 106M106 94L94 106"/></svg><p>From the cross:</p>${marks.map((m) => `<p><b>${esc(name(m.name))}</b> ${bears(m.kind)} <b>${deg(m.bearing)}</b>${m.paces ? `, ${m.paces} paces` : ''}</p>`).join('')}</div><div class="hunt-compass"><strong id="hunt-facing"></strong><span id="hunt-sight"></span></div>`;
  }
  huntCompass(facing, sight) {
    const f = document.getElementById('hunt-facing'), s = document.getElementById('hunt-sight'); if (!f) return; const text = sight ? `${sight.name[0].toUpperCase()}${sight.name.slice(1)} ${bears(sight.kind)} ${String(Math.round(sight.bearing) % 360).padStart(3, '0')}\u00b0` : 'Look at a landmark to take its bearing';
    if (f.textContent !== facing) f.textContent = facing; if (s.textContent !== text) { s.textContent = text; s.classList.toggle('on', !!sight); }
  }

  get subtitles() { return this.game?.settings?.data?.subtitles !== false; }
  /** Talk on deck, set like a subtitle: who, and what they said. */
  overhear(name, text, ms) {
    if (!this.subtitles) return;
    const n = this._overheard ||= (document.getElementById('hud') || document.body).appendChild(el('p')); n.id = 'overheard'; n.setAttribute('aria-live', 'polite');
    n.innerHTML = `<b>${esc(name)}</b> ${esc(text)}`; n.classList.add('show'); clearTimeout(this._overheardT); this._overheardT = setTimeout(() => n.classList.remove('show'), ms);
  }

  /** What the person facing you is saying, set along the foot of the picture. A dialogue box carries its own words. */
  caption(s) {
    if (s && (!this.subtitles || !this.dialogueEl.classList.contains('hidden'))) s = null; if (s === this._captioned) return; this._captioned = s;
    if (!this._caption) { this._caption = document.createElement('div'); this._caption.id = 'caption'; this._caption.setAttribute('aria-live', 'polite'); (document.getElementById('hud') || document.body).appendChild(this._caption); }
    this._caption.classList.toggle('show', !!s); if (s) this._caption.innerHTML = `<b>${esc(s.agent.name || '')}</b><span>${esc(s.text)}</span>`;
  }

  speech(list, origin, scene, camera) {
    if (!this.subtitles) list = [];
    if (!this._speech) { this._speech = document.createElement('div'); this._speech.id = 'speech'; this._speech.setAttribute('aria-live', 'polite'); (document.getElementById('hud') || document.body).appendChild(this._speech); this._speechNodes = new Map(); }
    const live = new Set(), eng = scene.getEngine(), W = eng.getRenderWidth(), H = eng.getRenderHeight(), vp = camera.viewport.toGlobal(W, H);
    // Nearest first: whoever would talk across somebody already heard waits their turn.
    const far = (s) => { const p = s.agent.character.root.position; return Math.hypot(p.x + origin.x - camera.globalPosition.x, p.z + origin.z - camera.globalPosition.z); }, taken = [], px = window.innerWidth, py = window.innerHeight;
    for (const s of [...list].sort((a, b) => far(a) - far(b))) {
      const p = s.agent.character.root.position, d = Math.hypot(p.x + origin.x - camera.globalPosition.x, p.z + origin.z - camera.globalPosition.z);
      const q = Vector3.Project(new Vector3(p.x + origin.x, p.y + origin.y + 2.12, p.z + origin.z), Matrix.IdentityReadOnly, scene.getTransformMatrix(), vp);
      if (d > 16 || q.z < 0 || q.z > 1 || q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue;
      const size = Math.max(0.72, Math.min(1, 5 / d)), long = s.text.length * 8 + 26, w = Math.min(300, long) * size, h = (34 + 23 * Math.ceil(long / 300)) * size, x0 = q.x / W * px - w / 2, y0 = Math.max(120, q.y / H * py) - h;
      if (taken.some((t) => x0 < t[0] + t[2] && t[0] < x0 + w && y0 < t[1] + t[3] && t[1] < y0 + h)) continue; taken.push([x0, y0, w, h]);
      let n = this._speechNodes.get(s); live.add(s);
      if (!n) { n = document.createElement('p'); n.innerHTML = `<b>${esc(s.agent.name || '')}</b>${esc(s.text)}`; this._speech.appendChild(n); this._speechNodes.set(s, n); }
      n.style.transform = `translate(-50%,-100%) translate(clamp(160px, ${(q.x / W * 100).toFixed(2)}vw, calc(100vw - 160px)),max(120px, ${(q.y / H * 100).toFixed(2)}vh)) scale(${Math.max(0.72, Math.min(1, 5 / d)).toFixed(3)})`;
      n.style.opacity = Math.min(1, s.left * 2, (16 - d) / 4).toFixed(2);
    }
    for (const [s, n] of this._speechNodes) if (!live.has(s)) { n.remove(); this._speechNodes.delete(s); }
  }

  prompt(text) {
    if (!text) { this.promptEl.classList.remove('show'); this._promptText = null; return; }
    if (this._promptText !== text) {
      this.promptEl.innerHTML = text; promptRead(this, text);
      this._promptText = text;
      this.promptEl.classList.add('show');
    }
  }

  setControls(text) {
    const v = text || '';
    if (v === this._lastControls) return;
    this._lastControls = v;
    $('#hud-controls').innerHTML = v;
  }

  setObjective(html) {
    const v = html || '';
    if (v === this._lastObjective) return;
    this._lastObjective = v;
    const o = $('#hud-objective');
    if (!v) { o.style.display = 'none'; return; }
    o.style.display = 'block';
    o.innerHTML = v;
  }

  setHudVisible(v) { this.hud.style.opacity = v ? '1' : '0'; this.hud.style.pointerEvents = 'none'; }

  updateHUD(world, { mode = 'sail', extras = {} } = {}) {
    if (!world?.ship) return;
    const ship = world.ship;
    const cls = SHIP_BY_ID.get(ship.classId);
    const hullPct = Math.round(100 * ship.hull / Math.max(1, ship.hullMax || cls.hull));
    const sailPct = Math.round(100 * (ship.sails ?? 1));
    const crewPct = Math.round(100 * ship.crew / Math.max(1, ship.crewMax || cls.maxCrew));
    const foodDays = storesDays(ship, world.modifiers);
    const d = dateParts(world);
    const hour = world.time.hour;
    const phase = hour < 5 ? 'Night' : hour < 8 ? 'Dawn' : hour < 18 ? 'Day' : hour < 21 ? 'Dusk' : 'Night';
    const deg = (world.weather.windDir * 180 / Math.PI + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const dirName = dirs[Math.round(deg / 45) % 8];
    const q = world.quests?.active?.[0], way = q && ['sail', 'battle'].includes(mode) && extras.playerPos ? whither(extras.playerPos, (extras.questMarkers || []).find((m) => m.quest === q)?.pos) : null;
    let objective;
    if (mode === 'port' && extras.onFoot) {
      const f = extras.onFoot;
      const weapon = f.drawn === 'sword' ? `${f.swordName} drawn` : f.drawn === 'firearm' ? `${f.firearmName} (${f.ammo} shot${f.ammo === 1 ? '' : 's'}${f.reload > 0 ? ', reloading' : ''})` : 'Blade sheathed · <kbd>Q</kbd> sword · <kbd>F</kbd> firearm';
      objective = `<div class="obj-title">${f.view === 'first' ? 'First person' : 'Third person'} · ${esc(f.portLabel)}</div><div>${f.drawn === 'none' || !f.drawn ? weapon : esc(weapon)}</div><div class="obj-sub">${esc(f.townLine || '')}</div>`;
    } else {
      objective = q ? `<div class="obj-title">Current Commission</div><div>${esc(q.title)}</div><div class="obj-sub">${esc(q.objective)}</div>${way ? `<div class="obj-sub">Lies to the ${way.to}, ${fmt(way.yards)} yards off</div>` : ''}` : '';
    }
    const controls = extras.controls || '';
    const pos = extras.pointOfSail ? extras.pointOfSail : null;
    const sig = `${ship.name}|${world.player.nation}|${hullPct}|${sailPct}|${crewPct}|${Math.round(ship.morale)}|${ship.food}|${d.day}|${d.month}|${d.year}|${phase}|${deg.toFixed(0)}|${dirName}|${Math.round(world.weather.windSpeed)}|${world.weather.storm}|${world.weather.rain}|${world.weather.cloud}|${world.player.gold}|${Math.round(world.player.fame)}|${world.player.age}|${objective}|${controls}|${mode}|${pos ? pos.name + pos.deg : ''}|${extras.tutorial || ''}`;
    if (sig !== this._hudSig) {
      this._hudSig = sig;
      $('#hud-ship').textContent = ship.name;
      $('#hud-flag').textContent = { England: '⚑', France: '⚜', Spain: '✠', Netherlands: '✳', Pirate: '☠', Native: '❧' }[world.player.nation] || '⚑';
      $('#bar-hull').style.width = `${hullPct}%`;
      $('#hud-hull').textContent = `${hullPct}%`;
      $('#bar-sail').style.width = `${sailPct}%`;
      $('#hud-sail').textContent = `${sailPct}%`;
      $('#bar-crew').style.width = `${crewPct}%`;
      $('#hud-crew').textContent = `${ship.crew}/${ship.crewMax || cls.maxCrew}`;
      $('#bar-morale').style.width = `${Math.round(ship.morale)}%`;
      $('#hud-morale').textContent = Math.round(ship.morale);
      $('#bar-food').style.width = `${Math.min(100, foodDays / 2)}%`;
      $('#hud-food').textContent = `${(ship.food || 0).toFixed(0)}t`;
      $('#hud-date').textContent = `${d.day} ${d.month} ${d.year} · ${phase}`;
      $('#wind-arrow').style.transform = `rotate(${deg}deg)`;
      $('#hud-wind-text').textContent = `${dirName} ${Math.round(world.weather.windSpeed)}kn`;
      $('#hud-weather').textContent = world.weather.force > 0.5 ? 'Hurricane' : world.weather.storm > 0.4 ? 'Storm' : world.weather.rain > 0.2 ? 'Rain' : world.weather.calm > 0 ? 'Becalmed' : world.weather.cloud > 0.6 ? 'Overcast' : 'Fair skies';
      $('#hud-gold').textContent = `${fmt(world.player.gold)} 🪙`;
      $('#hud-fame').textContent = `Fame ${Math.round(world.player.fame)} · Age ${world.player.age}`;
      if (pos) {
        $('#sail-point').textContent = pos.name;
        $('#sail-needle').style.transform = `rotate(${pos.deg - 180}deg)`;
      }
      this.setObjective(objective);
      if (mode === 'battle') $('#shot-selector').classList.remove('hidden');
      else $('#shot-selector').classList.add('hidden');
      const gauge = document.getElementById('sail-gauge');
      if (gauge) gauge.style.display = (mode === 'sail' || mode === 'battle') ? 'block' : 'none';
      this.setControls(controls);
      if (extras.tutorial) this._showTutorial(extras.tutorial); else this.hideTutorial();
    }
    // Minimap only needs ~10 Hz; redraw when the player moved/heading changed.
    const now = performance.now();
    const mmKey = `${Math.round((extras.playerPos?.x || 0))}|${Math.round((extras.playerPos?.z || 0))}|${Math.round((extras.heading || 0) * 20)}|${mode}|${extras.minimapZoom || 1}`;
    if (now - (this._lastMinimapDraw || 0) > 90 && (mmKey !== this._lastMinimapKey || now - (this._lastMinimapDraw || 0) > 1000)) {
      this._lastMinimapDraw = now;
      this._lastMinimapKey = mmKey;
      this.drawMinimap(world, extras);
    }
  }

  drawMinimap(world, extras = {}) {
    const ctx = this._mmCtx;
    if (!ctx) return;
    const W = this._minimap.width, H = this._minimap.height;
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2;
    const scale = 0.045 * (extras.minimapZoom || 1);
    ctx.save();
    ctx.translate(cx, cy);
    // Sea.
    ctx.fillStyle = 'rgba(6,28,42,.85)';
    ctx.beginPath(); ctx.arc(0, 0, W / 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(232,194,106,.3)';
    ctx.beginPath(); ctx.arc(0, 0, W / 2 - 1, 0, Math.PI * 2); ctx.stroke();
    const p = extras.playerPos || { x: 0, z: 0 };
    const heading = extras.heading || 0;
    ctx.rotate(-heading);
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, W / 2 - 1, 0, Math.PI * 2); ctx.clip(); { const l = tinted(landMask(coastline), '#6f7f4c'), q = scale / MASK; ctx.globalAlpha = 0.85; ctx.drawImage(l, -p.x * scale, (p.z - WORLD.zMax) * scale, l.width * q, l.height * q); } ctx.restore();
    const drawPort = (port, x, z, color, big = true) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, z, big ? 3.4 : 2.2, 0, Math.PI * 2); ctx.fill();
      if (big) { ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.stroke(); }
    };
    for (const port of Object.values(world.ports)) {
      const at = portPosition(port);
      const dx = at.x - p.x, dz = at.z - p.z;
      const x = dx * scale, z = -dz * scale;
      if (Math.hypot(x, z) > W / 2 - 6) continue;
      const color = { England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#888', Native: '#5f8a4c' }[port.owner] || '#888';
      drawPort(port, x, z, color, port.type === 'port');
      if (Math.hypot(x, z) < 44) {
        ctx.save();
        ctx.rotate(heading);
        ctx.fillStyle = 'rgba(234,217,183,.75)';
        ctx.font = '8px Inter, sans-serif';
        ctx.fillText(port.name, x + 4, z + 3);
        ctx.restore();
      }
    }
    for (const qm of extras.questMarkers || []) {
      const dx = qm.pos.x - p.x, dz = qm.pos.z - p.z;
      ctx.fillStyle = '#e8c26a';
      ctx.beginPath(); ctx.arc(dx * scale, -dz * scale, 3, 0, Math.PI * 2); ctx.fill();
    }
    for (const e of world.entities || []) {
      const dx = e.x - p.x, dz = e.z - p.z;
      const x = dx * scale, z = -dz * scale;
      if (Math.hypot(x, z) > W / 2 - 6) continue;
      ctx.fillStyle = e.kind === 'pirate' || e.kind === 'nemesis' ? '#e05a5a' : e.kind === 'merchant' ? '#8fbcd8' : '#c8c8a8';
      ctx.fillRect(x - 1.5, z - 1.5, 3, 3);
    }
    ctx.restore();
    // Player arrow.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#f5e6c0';
    ctx.beginPath();
    ctx.moveTo(0, -6); ctx.lineTo(4, 5); ctx.lineTo(0, 2); ctx.lineTo(-4, 5); ctx.closePath();
    ctx.fill();
    ctx.restore();
    const headingDeg = ((heading * 180 / Math.PI) % 360 + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    $('#hud-heading').textContent = dirs[Math.round(headingDeg / 45) % 8];
  }

  _showTutorial(html) {
    let box = document.getElementById('tutorial-box');
    if (!box) {
      box = el('div', 'panel');
      box.id = 'tutorial-box';
      document.body.appendChild(box);
    }
    box.classList.toggle('over', !this.overlay.classList.contains('hidden')); box.classList.toggle('chart', this.currentPanel === 'map'); box.classList.toggle('fence', html.includes('qm-pips')); box.classList.toggle('beside', !!this.modeHud?.querySelector('.hunt-chart')); const tut = html;
    if (box._lastHtml === tut) return;
    box._lastHtml = tut;
    box.innerHTML = tut;
  }
  hideTutorial() { document.getElementById('tutorial-box')?.remove(); }
  /** Light up the button being talked about. Panels redraw themselves, so this is asked again and again. */
  lightUp(sel) { for (const n of this.overlay.querySelectorAll('.teach')) if (!sel || !n.matches(sel)) n.classList.remove('teach'); if (sel) { const n = this.overlay.querySelector(sel); if (n && !n.classList.contains('teach')) { n.classList.add('teach'); n.scrollIntoView?.({ block: 'nearest' }); } } }

  // ---- Screens ----
  showScreen(html, { id = 'screen', className = '', closeable = false, escapeAction = null, closeAction = 'close-panel' } = {}) {
    this.overlay.classList.remove('hidden'); this.overlay.classList[className.includes('dance-talk') ? 'add' : 'remove']('aside');
    // Pressing a button on a page redraws it: the page stays where it was, and does not fade in again.
    const was = this.currentPanel === id && this.overlay.firstElementChild, page = (el) => el?.querySelector?.('.tab.active')?.dataset.value, before = was && { tab: page(was), y: was.scrollTop, o: this.overlay.scrollTop };
    this.overlay.innerHTML = `<div class="screen ${className}${was ? ' again' : ''}" data-screen="${id}">${closeable ? `<button class="close-x" data-action="${closeAction}" aria-label="Close">✕</button>` : ''}${html}</div>`;
    const same = before && before.tab === page(this.overlay.firstElementChild); this.overlay.scrollTop = same ? before.o : 0; if (same) this.overlay.firstElementChild.scrollTop = before.y;
    this.currentPanel = id;
    this._escapeAction = escapeAction || (closeable ? closeAction : null);
    this.game.setUIPaused(true); pageOpened(this, this.overlay.firstElementChild, !!was);
    return this.overlay.firstElementChild;
  }
  hideScreen() {
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    this.currentPanel = null;
    this._escapeAction = null;
    this.game.setUIPaused(false);
  }
  // A room stands behind the panel: dock it to one side and let the host speak.
  enterRoom(line) {
    this.overlay.classList.add('inroom'); document.body.classList.add('inroom');
    this.roomLine ||= Object.assign(document.createElement('div'), { className: 'room-line' }); this.roomLine.textContent = `“${line}”`; this.roomPanel();
  }
  roomPanel() { if (this.roomLine && !this.roomLine.isConnected) this.overlay.appendChild(this.roomLine); }
  leaveRoom() { this.overlay.classList.remove('inroom'); document.body.classList.remove('inroom'); this.roomLine?.remove(); }

  panelHeader(title, subtitle = '', own = false) { // own: the title is a proper name
    return `<div class="panel-head"><h2${own ? ' translate="no"' : ''}>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>`;
  }
  actions(list) {
    return `<div class="actions">${list.map((a) => `<button class="btn ${a.kind || ''}" data-action="${a.action}" data-value="${esc(a.value ?? '')}" ${a.disabled ? 'disabled' : ''}>${esc(a.label)}</button>`).join('')}</div>`;
  }
  goldStat(world) {
    return `<div class="stat"><span>Gold</span><strong>${fmt(world.player.gold)}</strong></div>`;
  }

  titleScreen({ hasSave = false } = {}) {
    const page = this.showScreen(`
      <div class="title-hero">
        <div class="title-crest coin"><img src="${COIN}" alt="" /><canvas></canvas></div>
        <h1 class="game-title">AGE OF GOLD</h1>
        <p class="game-sub">A Pirate's Tale</p>
        <p class="title-tag">An open Caribbean. A stolen fortune. A family to save.<br/>The Spanish Main is yours to take — or to lose.</p>
        <div class="title-menu">
          <button class="btn primary" data-action="new-game">New Career</button>
          <button class="btn" data-action="continue" ${hasSave ? '' : 'disabled'}>Continue</button>
          <button class="btn" data-action="open-load">Load Game</button>
          <button class="btn" data-action="open-controls">Controls</button>
          <button class="btn" data-action="open-settings">Settings</button>
          <button class="btn" data-action="open-codex">Codex</button>
          <button class="btn ghost" data-action="credits">Credits</button>
          <button class="btn ghost only-touch can-fill" data-action="fullscreen">Full screen</button>
        </div>
        <p class="turn-note">Turn your phone sideways to play.</p>
        <p class="title-controls"><kbd>R</kbd>/<kbd>F</kbd> raise/lower sails · <kbd>A</kbd>/<kbd>D</kbd> helm · <kbd>E</kbd> dock / interact · in battle: <kbd>Space</kbd> — fire broadside · <kbd>Esc</kbd> pause</p>
        <p class="title-foot">Babylon.js · WebGPU/WebGL2 · A Pirate’s Tale · <span translate="no">${version}</span></p>
      </div>`, { id: 'title', className: 'title-screen' });
    turnCoin(document.querySelector('.title-crest.coin')); return page;
  }

  createScreen(eras, nations, draft = {}, heir = null) {
    const specialties = [
      ['Swordfighting', 'Duel advantage, faster stamina recovery.'],
      ['Navigation', 'Faster ship, tighter turns, better windward sailing.'],
      ['Wit & Charm', 'More charm, better dancing and prices.'],
      ['Gunnery', 'Faster reloads and truer shot.'],
      ['Medicine', 'Healthier, happier crew.'],
    ];
    const nation = draft.nation || 'England', era = eras.find((e) => e.id === draft.era) || eras.find((e) => e.id === '1680') || eras[0];
    const foes = era.wars.filter((w) => w.includes(nation)).map((w) => w.find((n) => n !== nation));
    return this.showScreen(`
      <div class="create-wrap">
        ${heir ? this.panelHeader('The Next in Line', heir) : this.panelHeader('A Career Begins', 'Your family is gone. Your name is not. Take it back.')}
        <div class="create-grid">
          <label class="field"><span>Captain's name</span><input data-input="name" maxlength="24" value="${esc(draft.name ?? 'Rafael Valdez')}" aria-label="Captain name" /></label><button class="btn small another-name" data-action="another-name">Another name</button>
          <div class="field"><span>Specialty</span><div class="choice-row" data-choice="specialty">
            ${specialties.map(([id, d], i) => `<button class="choice ${id === (specialties.find(([s]) => s === draft.specialty) || specialties[0])[0] ? 'active' : ''}" data-action="choose-create" data-value="specialty:${id}" title="${esc(d)}">${id}</button>`).join('')}
          </div><p class="hint" id="specialty-hint">${(specialties.find(([s]) => s === draft.specialty) || specialties[0])[1]}</p></div>
          ${heir ? '' : `<div class="field"><span>Allegiance</span><div class="choice-row" data-choice="nation">
            ${['England', 'France', 'Spain', 'Netherlands'].map((n, i) => `<button class="choice ${n === (draft.nation || 'England') ? 'active' : ''}" data-action="choose-create" data-value="nation:${n}" style="--c:${nations[n].color}">${nations[n].flag} ${n}</button>`).join('')}
          </div></div>
          <div class="field era-field"><span>Era</span><div class="era-list" data-choice="era">
            ${eras.map((e) => `<button class="era ${e === era ? 'active' : ''}" aria-pressed="${e === era}" data-action="choose-create" data-value="era:${e.id}"><strong>${esc(e.label)}</strong></button>`).join('')}
            </div>
            <div class="era-tale"><p>${esc(era.desc)}</p><p class="muted">${esc(era.politics)}</p>
              <ul class="era-start"><li><i>Your ship</i><b>${esc(SHIP_BY_ID.get(era.ship)?.name || era.ship)}</b></li><li><i>Your crew</i><b>${era.crew}</b></li><li><i>Your purse</i><b>${fmt(era.gold)}</b></li><li><i>Your enemies</i>${foes.length ? foes.map((n) => `<b>${n}</b>`).join(' ') : '<b>No crown</b>'}</li></ul>
              ${era.id === '1680' ? '<p class="hint">A good year for a first career: a stout ship and rich towns close together.</p>' : ''}
          </div></div>`}
        </div>
        <div class="actions"><button class="btn primary" data-action="${heir ? 'heir-sails' : 'start-career'}">Set Sail</button>${heir ? '' : '<button class="btn ghost" data-action="to-title">Back</button>'}</div>
      </div>`, { id: 'create', className: 'create-screen', escapeAction: 'to-title' });
  }

  pauseMenu(world, away = false) {
    return this.showScreen(`
      ${this.panelHeader('Paused', `${world.player.name} · ${world.time.year} · Fame ${Math.round(world.player.fame)}`)}
      <div class="pause-grid">
        <button class="btn primary" data-action="resume">Resume</button>
        ${away ? '<button class="btn" data-action="back-aboard">Go back to the ship</button>' : ''}
        <button class="btn" data-action="save-menu">Save Game</button>
        <button class="btn" data-action="open-controls">Controls</button>
        <button class="btn" data-action="open-settings">Settings</button>
        <button class="btn" data-action="open-load">Load Game</button>
        <button class="btn" data-action="open-codex">Codex</button>
        <button class="btn" data-action="open-log">Captain's Log</button>
        <button class="btn" data-action="open-map">Chart Table</button>
        <button class="btn" data-action="open-theatre">Battle Theatre</button>
        <button class="btn" data-action="photo">Photo mode</button>
        <button class="btn only-touch can-fill" data-action="fullscreen">Full screen</button>
        ${world.flags.voyage && !world.flags.voyage.done ? '<button class="btn" data-action="dismiss-quartermaster">Dismiss the quartermaster</button>' : ''}
        <button class="btn" data-action="retire-confirm">Retire</button>
        <button class="btn ghost" data-action="to-title">Abandon to Title</button>
      </div>`, { id: 'pause', className: 'pause-screen', escapeAction: 'close-panel' });
  }

  controlsScreen(waiting = null) {
    const input = this.game.input, touch = !!input?.usingTouch, pad = !!input?.usingPad;
    if (touch || pad) return this.showScreen(`${this.panelHeader('Controls', touch ? 'Everything can be done with two thumbs.' : 'Every order has a button, and every button can be changed.')}${touch ? glassHTML() : padHTML(input.padMake, input.pads, waiting)}
      <div class="actions"><button class="btn primary" data-action="close-panel">Back</button></div>`, { id: 'controls', className: 'controls-screen', closeable: true });
    return this.showScreen(`
      ${this.panelHeader('Controls', 'Keyboard and mouse — everything needed for a first voyage.')}
      <div class="controls-grid" data-board>
        <section data-keys="sail">
          <h3>Sailing &amp; steering</h3>
          <ul class="controls-list">
            <li><span><kbd>R</kbd> / <kbd>F</kbd></span><span>Raise / lower sails (W/S do not trim sails)</span></li>
            <li><span><kbd>A</kbd> / <kbd>D</kbd> or <kbd>←</kbd> / <kbd>→</kbd></span><span>Steer port / starboard</span></li>
            <li><span>Camera</span><span>Follows your ship at sea; drag the mouse in port to look around</span></li>
            <li><span><kbd>E</kbd></span><span>Dock / go ashore when prompted; interact in port</span></li>
            <li><span><kbd>X</kbd></span><span>Attack a hostile town when prompted at sea</span></li>
            <li><span><kbd>M</kbd> / <kbd>L</kbd> / <kbd>G</kbd></span><span>Chart / Captain's Log / Captain's Wheel (M and L also ashore)</span></li>
            <li><span><kbd>Esc</kbd> · <kbd>T</kbd> · <kbd>F2</kbd></span><span>Pause · wait an hour at sea · photo mode (at sea or ashore)</span></li>
          </ul>
        </section>
        <section data-keys="battle">
          <h3>Combat &amp; boarding</h3>
          <ul class="controls-list">
            <li><span><kbd>Space</kbd></span><span>Hold to lay the guns, let go to fire. Wait for gold rings: the deck is level and the shot will strike</span></li>
            <li><span><kbd>W</kbd> / <kbd>S</kbd></span><span>While laying: aim high for masts and sails, low to hole her at the waterline</span></li>
            <li><span><kbd>Ctrl</kbd> / <kbd>C</kbd></span><span>Take cover when her guns are run out (your own stop loading meanwhile)</span></li>
            <li><span><kbd>1</kbd> / <kbd>2</kbd> / <kbd>3</kbd></span><span>Round / chain / grape shot</span></li>
            <li><span><kbd>R</kbd> / <kbd>F</kbd></span><span>Raise / lower sails in battle</span></li>
            <li><span><kbd>E</kbd></span><span>Board a battered enemy when alongside</span></li>
            <li><span><kbd>G</kbd></span><span>Fleet hold / engage</span></li>
            <li data-keys="duel"><span>Deck duel</span><span>Hold down <kbd>WASD</kbd> or flick the mouse to set your guard; let go for the middle · <kbd>Space</kbd> or click strikes on that line · <kbd>H</kbd> or right click parries it, and only it · <kbd>V</kbd> dodge · <kbd>N</kbd> feint · <kbd>B</kbd> kick · <kbd>P</kbd> pistol · <kbd>G</kbd> crate · <kbd>Y</kbd> swing · <kbd>T</kbd> taunt (<kbd>I</kbd> <kbd>J</kbd> <kbd>K</kbd> <kbd>U</kbd> <kbd>O</kbd> still strike directly)</span></li>
            <li><span>The colours</span><span>Gold is your guard, white is the enemy's, red is a blow coming. Orange blows break a guard: parry or dodge. Purple is another sailor coming at you</span></li>
            <li data-keys="duel"><span>Boarding orders</span><span><kbd>1</kbd> press · <kbd>2</kbd> close up, or steady · <kbd>3</kbd> throw a grenado</span></li>
          </ul>
        </section>
        <section data-keys="port">
          <h3>On foot &amp; ashore</h3>
          <ul class="controls-list">
            <li><span><kbd>WASD</kbd> / arrows · <kbd>Shift</kbd></span><span>Walk · run (camera-relative on foot)</span></li>
            <li><span><kbd>V</kbd></span><span>Toggle third-person orbit / first-person captain view</span></li>
            <li><span>Mouse drag</span><span>Look around in port (orbit camera collides with buildings)</span></li>
            <li><span><kbd>Q</kbd> · <kbd>Space</kbd> · <kbd>F</kbd> · <kbd>R</kbd></span><span>Draw sword / firearm · strike or shoot · shoot firearm · reload firearm</span></li>
            <li><span><kbd>E</kbd></span><span>Talk / trade / enter / dig / takedown / free prisoner</span></li>
            <li data-keys="stealth"><span>Stealth</span><span><kbd>Ctrl</kbd> / <kbd>C</kbd> crouch · <kbd>E</kbd> takedown / free prisoner · reach your boat, then <kbd>E</kbd> to leave</span></li>
            <li data-keys="land"><span>Land battle</span><span><kbd>1</kbd>–<kbd>4</kbd> select squad · click sends it · <kbd>F</kbd> follow me · <kbd>Q</kbd> charge · <kbd>Ctrl</kbd> / <kbd>C</kbd> hold · <kbd>E</kbd> bombard · <kbd>Space</kbd> strike</span></li>
            <li data-keys="dance"><span>Dance</span><span><kbd>WASD</kbd> or arrows: the steps · hold for a turn · <kbd>Space</kbd> meet her eye</span></li>
          </ul>
        </section>
        <section>
          <h3>Mouse</h3>
          <ul class="controls-list">
            <li><span>Menus</span><span>Click any menu or panel button</span></li>
            <li><span>Port</span><span>Hold and drag on the game view to orbit the camera; click to capture the mouse for first-person look</span></li>
            <li><span>Land battles</span><span>Click the ground to move the selected squad</span></li>
          </ul>
        </section>
      </div>
      ${padHTML(input?.padMake, input?.pads, waiting)}
      ${keysHTML(this.game.input, waiting)}
      <div class="actions"><button class="btn primary" data-action="close-panel">Back</button></div>`, { id: 'controls', className: 'controls-screen', closeable: true });
  }

  /** An officer in the cabin, and what to say to him. */
  customsPanel(port, { note, says, choices }) {
    return this.showScreen(`${this.panelHeader('The Customs Officer', port.name)}<p class="flavor">${esc(note)}</p>${says ? `<p class="kin-says">\u201C${esc(says).replace(/\u201C/g, '\u2018').replace(/\u201D/g, '\u2019')}\u201D</p>` : ''}<div class="choices">${choices.map(([v, t]) => `<button class="choice-btn" data-action="customs" data-value="${v}">${esc(t)}</button>`).join('')}</div>`, { id: 'customs', className: 'mercy-screen', closeable: false });
  }

  /** What goes ashore tonight, for how much, and on how many shoulders. */
  runPanel(world, port, buyer, offers, s) {
    const o = offers.find((x) => x.id === s.good), most = Math.max(1, Math.min(6, Math.floor(world.ship.crew / 4))), trips = Math.ceil(o.tons / (o.each * s.men)), warm = port.suspicion || 0;
    return this.showScreen(`${this.panelHeader('A Quiet Landing', `${port.name} \u00b7 what the crown of ${port.owner} forbids`)}
      <p class="flavor">${esc(cap(buyer.who))} will take delivery at the cellar door, under a blue lantern. ${warm > 0.6 ? 'The town is on edge: they have doubled the lamps.' : warm > 0.25 ? 'The watch has been asking questions lately.' : 'The watch is sleepy this month.'}</p>
      ${offers.map((x) => `<div class="list-row ${x.id === s.good ? 'chosen' : ''}"><div><strong>${esc(x.name)}: ${x.tons}t of your ${x.held}t</strong><span>${fmt(x.unit)} gold a unit by night, against ${fmt(Math.round(x.open * ECONOMY.underCounter))} from a frightened chandler by day.${x.contract ? ` Promised: ${x.contract.qty - (x.contract.progress || 0)}t, for ${fmt(x.contract.reward.gold)} gold more.` : ''}</span></div><button class="btn small ${x.id === s.good ? 'primary' : ''}" data-action="run-good" data-value="${x.id}">${x.id === s.good ? 'Tonight' : 'This instead'}</button></div>`).join('')}
      <h3>Hands to carry it</h3><div class="row-btns">${Array.from({ length: most }, (_, i) => `<button class="btn small ${i + 1 === s.men ? 'primary' : ''}" data-action="run-men" data-value="${i + 1}">${i + 1}</button>`).join('')}</div>
      <p class="muted">${s.men * o.each}t at a time, so ${trips === 1 ? 'one walk through the town' : `${trips} walks through the town`}. A long string is quick, and hard to hide. Worth ${fmt(o.tons * o.unit)} gold if it all gets there.</p>
      ${this.actions([{ action: 'run-go', label: 'Lower the boats', kind: 'primary' }, { action: 'close-panel', label: 'Not tonight' }])}`, { id: 'run', className: 'run-screen', closeable: true });
  }

  marketPanel(game, world, port) {
    const ship = world.ship;
    const tab = game.uiState.marketTab || 'buy', banned = contrabandAt(port), fence = banned.size ? runOffers(world, port.id).filter((o) => o.tons > 0) : [];
    const paid = (id) => (ship.costBasis?.[id] || 0) / (ship.cargo[id] || 1), word = (b, cost) => (b ? `${esc(b.port.name)} <b>${fmt(b.price)}</b>${cost ? ` <i class="${b.price > cost ? 'up' : 'down'}">${b.price > cost ? '+' : '\u2212'}${fmt(Math.abs(b.price - cost))}</i>` : ''}<span class="sub">${b.age < 1 ? (b.heard ? 'heard today' : 'today') : `${b.age} day${b.age > 1 ? 's' : ''} ago`}</span>` : '<span class="sub">no word</span>');
    const rows = GOODS.map((g) => {
      const m = port.market[g.id], shut = banned.has(g.id); if (!m) return ''; // nobody has heard of it yet
      const price = quoteFor(world, port, g.id, tab === 'sell' ? 'sell' : 'buy');
      const held = ship.cargo[g.id] || 0;
      const wh = port.warehouse?.[g.id] || 0;
      return `<tr>
        <td><strong>${esc(g.name)}</strong><span class="sub">${g.weight}t/unit</span></td>
        <td><i class="th">Price</i>${price ? price : '<span class="forbid">forbidden</span>'}${shut && price ? '<span class="sub">under the counter</span>' : ''}</td><td class="word"><i class="th">${tab === 'buy' ? 'Sells best at' : 'You paid'}</i>${tab === 'buy' ? word(bestKnown(world, g.id, port.id), price) : held && paid(g.id) ? `${fmt(paid(g.id))}<span class="sub ${price >= paid(g.id) ? 'up' : 'down'}">${price >= paid(g.id) ? '+' : '\u2212'}${fmt(Math.abs(price - paid(g.id)))} each</span>` : held ? '<span class="sub">cost you nothing</span>' : '\u2014'}</td><td><i class="th">Stock</i>${Math.round(m.stock)}</td><td><i class="th">Hold</i>${held}</td><td><i class="th">Store</i>${port.warehouseInvested ? wh : '—'}</td>
        <td class="row-actions">
          <button class="mini" data-action="trade" data-value="${tab}:${g.id}:1">1</button>
          <button class="mini" data-action="trade" data-value="${tab}:${g.id}:10">10</button>
          <button class="mini" data-action="trade" data-value="${tab}:${g.id}:max">Max</button>
          ${port.warehouseInvested ? `<button class="mini ghost" data-action="warehouse" data-value="${tab === 'buy' ? 'withdraw' : 'deposit'}:${g.id}:max">${tab === 'buy' ? 'Take' : 'Store'}</button>` : ''}
        </td></tr>`;
    }).join('');
    return this.showScreen(`
      <div class="market-wrap">
        ${this.panelHeader(`${port.name} Market`, `${port.owner} · Wealth ${Math.round(port.wealth)}`)}
        <div class="market-top">
          ${this.goldStat(world)}
          <div class="stat"><span>Hold</span><strong>${Math.max(0, cargoFree(ship)).toFixed(0)}t free</strong></div>
          <div class="stat"><span>Stores</span><strong>${crewReport(ship, world.modifiers).foodDays} days</strong></div>
          <div class="stat"><span>Warehouse</span><strong>${port.warehouseInvested ? `${Object.values(port.warehouse || {}).reduce((a, b) => a + b, 0)}t` : 'none'}</strong></div>
          <div class="tabs">
            <button class="tab ${tab === 'buy' ? 'active' : ''}" data-action="market-tab" data-value="buy">Buy</button>
            <button class="tab ${tab === 'sell' ? 'active' : ''}" data-action="market-tab" data-value="sell">Sell</button>
            <button class="tab ${tab === 'sundries' ? 'active' : ''}" data-action="market-tab" data-value="sundries">Chandler</button>
          </div>
        </div>
        ${tab === 'sundries' ? `<div class="sundries">${sundriesStock(port).map((i) => { const own = world.player.items[i.id] || 0, once = own > 0 && !['gift', 'weapon'].includes(i.type); return `<div class="list-row"><div><strong>${esc(i.name)}</strong><span>${esc(i.desc)}${own ? ` <em>Aboard: ${own}.</em>` : ''}</span></div><button class="btn small" data-action="buy-item" data-value="${i.id}" ${once ? 'disabled' : ''}>${once ? 'Owned' : `${fmt(i.price)}g`}</button></div>`; }).join('')}</div>` : `<table class="market-table"><thead><tr><th>Good</th><th>Price</th><th>${tab === 'buy' ? 'Sells best at' : 'You paid'}</th><th>Stock</th><th>Hold</th><th>Store</th><th></th></tr></thead><tbody>${rows}</tbody></table>`}
        ${banned.size ? `<p class="muted law">By order of the governor nobody may trade in ${[...banned].map((id) => GOODS.find((g) => g.id === id).name.toLowerCase()).join(', ')} here.${fence.length ? ' Somebody would, after dark.' : ''}</p>` : port.isHaven ? '<p class="muted law">No customs, no questions. What the crowns forbid is cheapest here.</p>' : ''}
        <div class="market-foot">
          ${fence.length ? this.actions([{ action: 'open-run', label: 'Run it in by night', kind: 'primary' }]) : ''}
          ${this.actions(this.victualActions(world, port))}
          ${port.warehouseInvested ? '' : this.actions([{ action: 'invest-warehouse', label: `Invest in a warehouse (${1200 + port.wealth * 400}g)`, kind: 'ghost' }])}
          ${this.actions([{ action: 'close-panel', label: 'Done' }, { action: 'open-tavern', label: 'Tavern', kind: 'ghost' }, { action: 'open-shipwright', label: 'Shipwright', kind: 'ghost' }])}
        </div>
      </div>`, { id: 'market', className: 'market-screen', closeable: true });
  }

  loanHTML(world, port) {
    if (port.type !== 'port') return '';
    const p = world.player, spare = Math.max(0, Math.floor(p.gold - 2000));
    const bank = spare || p.banked ? `<div class="list-row"><div><strong>Gold on deposit: ${fmt(p.banked || 0)}</strong><span>Money ashore cannot be sunk, shared or stolen. Any port honours the paper.</span></div><div class="row-btns">${spare ? `<button class="btn small" data-action="deposit" data-value="${spare}">Leave ${fmt(spare)}g</button>` : ''}${p.banked ? `<button class="btn small" data-action="withdraw" data-value="${Math.min(5000, p.banked)}">Draw ${fmt(Math.min(5000, p.banked))}g</button><button class="btn small" data-action="withdraw" data-value="${p.banked}">Draw all</button>` : ''}</div></div>` : '';
    return bank + this.creditHTML(world, port);
  }
  creditHTML(world, port) {
    const o = loanOffer(world, port.id); if (!o || o.refused) return '';
    return o.sum ? `<div class="list-row"><div><strong>A house on the quay lends money</strong><span>${fmt(o.sum)} gold now, ${fmt(o.owed)} within eight months. They are patient until they are not.</span></div><button class="btn small" data-action="borrow">Borrow</button></div>`
      : `<div class="list-row"><div><strong>You owe the house in ${esc(o.house)}</strong><span>${fmt(o.owed)} gold, due in ${o.due} week${o.due === 1 ? '' : 's'}. Any port will take it for them.</span></div><button class="btn small" data-action="repay" ${world.player.gold < o.owed ? 'disabled' : ''}>Pay</button></div>`;
  }

  victualActions(world, port) {
    return [90, 270].map((days) => ({ o: victualOffer(world, port.id, days), days })).filter((x) => x.o?.tons).map(({ o, days }) => ({ action: 'victual', value: String(days), label: `Victual for ${days === 90 ? 'three months' : 'nine months'} (${o.tons}t, ${fmt(o.cost)}g)`, kind: 'ghost' }));
  }

  /** Whatever is held in this room for a captain on the trail of a lost city. */
  kinHTML(world, port, room) {
    return kinRows(world, port, room).map((r) => `<div class="list-row kin-row"><div><strong>${esc(r.ask)}</strong><span>${esc(r.note)}</span></div><button class="btn small" data-action="kin" data-value="${r.id}" ${world.player.gold < r.cost ? 'disabled' : ''}>${r.cost ? `${fmt(r.cost)}g` : 'Ask'}</button></div>`).join('');
  }

  askHTML(world, port, room) {
    return this.kinHTML(world, port, room) + fragmentsAt(world, port.id, room).map((f) => { const t = termsFor(world, f); return `<div class="list-row"><div><strong>${esc(t.ask)}</strong><span>${t.shut ? 'Mend matters with this flag first.' : 'A third part of an old map.'}</span></div>${t.shut ? '' : `<button class="btn small" data-action="ask-fragment" data-value="${f.id}" ${world.player.gold < t.cost ? 'disabled' : ''}>${t.cost ? `${t.cost}g` : 'Ask'}</button>`}</div>`; }).join('');
  }

  tavernPanel(game, world, port, errand = null) {
    const crew = crewReport(world.ship, world.modifiers);

    const gossip = game.getGossip(port);
    return this.showScreen(`
      ${this.panelHeader(port.tavern || 'The Tavern', `${port.name} · Morale ${crew.morale} · ${crew.mutinyRisk === 'high' ? 'Mutiny is close!' : crew.mutinyRisk === 'brewing' ? 'The crew is grumbling.' : 'The crew is content.'}`, !!port.tavern)}
      <div class="market-top">${this.goldStat(world)}</div>
      <div class="tavern-grid">
        <div class="tavern-col">
          <h3>The Crew</h3>
          <p class="muted">${crew.crew}/${crew.max} hands${world.ship.wounded >= 1 ? ` · ${Math.round(world.ship.wounded)} in the sick berth` : ''} · wage ${crew.wages}g/month · food ${crew.food}t (${crew.foodDays} days)</p>
          <p class="muted">${port.recruits == null || port.recruits >= 1 ? `${Math.floor(port.recruits ?? 20)} seamen in the room want a berth.` : 'Every seaman in the room has a berth already. Come back in a week or two.'}</p>
          ${this.actions([
            { action: 'hire-crew', value: '5', label: `Hire 5 hands (${5 * handPrice(world, port)}g)` },
            { action: 'hire-crew', value: '20', label: 'Hire 20 hands' },
            { action: 'buy-round', label: 'Buy a round (120g) · +10 morale' },
            ...(shareDue(world.ship) > 0 ? [{ action: 'share-plunder', label: `Share out the plunder (${fmt(shareDue(world.ship))}g)` }] : []),
            ...this.victualActions(world, port),
            { action: 'practise', label: world.flags.fencing?.over ? 'Practise with the sword again' : 'Learn to use a sword' },
            { action: 'rest-tavern', label: 'Rest until dawn' },
            { action: 'lay-up-ask', label: 'Lay up ashore for a season' },
          ])}
          <h3>Specialists</h3>
          ${hireHTML(world, port)}
        </div>
        <div class="tavern-col">
          <h3>Commissions</h3>
          ${tavernBoard(world, port.id, errand).map((q) => `<div class="list-row"><div><strong>${esc(q.title)}</strong><span>${esc(q.objective)} · ${q.reward.gold}g</span></div><button class="btn small" data-action="accept-quest" data-value="${q.id}">Take</button></div>`).join('')}
          <h3>Gossip</h3>
          ${gossip.map((g) => `<p class="gossip">“${esc(g)}”</p>`).join('')}
          ${taleOf(port.id) && storied(world, port) ? this.actions([{ action: 'hear-tale', label: hasHeard(world, port.id) ? `Hear “${esc(taleOf(port.id).title)}” again` : `Ask for a story of ${esc(port.name)}` }]) : ''}
          ${this.askHTML(world, port, 'tavern')}
          ${((c) => (c ? `<div class="list-row"><div><strong>A chart to ${esc(c.treasure.name)}</strong><span>The man selling it has a cough, one eye and no doubts. “${esc(c.treasure.clue)}”</span></div><button class="btn small" data-action="buy-chart" ${world.player.gold < c.price ? 'disabled' : ''}>${fmt(c.price)}g</button></div>` : ''))(chartForSale(world, port.id))}
          ${legendsHTML(world, port)}
          ${this.loanHTML(world, port)}
        </div>
      </div>
      ${this.actions([{ action: 'close-panel', label: 'Leave' }])}`, { id: 'tavern', className: 'tavern-screen', closeable: true });
  }

  shipyardPanel(game, world, port) {
    const cls = SHIP_BY_ID.get(world.ship.classId);
    const dmg = damageReport(world.ship);
    const upgrades = ITEMS.filter((i) => i.type === 'upgrade' && !(world.ship.upgrades || []).includes(i.id));
    const ships = availabilityForShipyard(world, port).slice(0, 12);
    const stock = weaponStockFor(port, world);
    const loadout = weaponLoadout(world.player);
    const weaponCard = (w) => {
      const slot = w.slot === 'firearm' ? 'Firearm' : 'Sword';
      const can = !w.owned && world.player.gold >= w.price;
      return `<div class="weapon-card rarity-${w.rarity} ${w.equipped ? 'equipped' : ''}" data-weapon="${w.id}" data-family="${esc(w.family || '')}" data-slot="${w.slot}">
        <div class="weapon-head"><strong>${esc(w.name)}</strong><span class="weapon-rarity">${RARITY_LABEL[w.rarity] || w.rarity} · ${slot}</span></div>
        <p class="weapon-desc">${esc(w.desc || '')}</p>
        <div class="weapon-stats">${esc(weaponSummaryText(w))}</div>
        <div class="weapon-foot">${w.owned ? (w.equipped ? '<span class="slot-badge equipped-badge">Equipped</span>' : `<button class="btn small" data-action="equip-item" data-value="${w.id}">Equip</button>`) : `<button class="btn small ${can ? 'primary' : ''}" data-action="buy-weapon" data-value="${w.id}" ${can ? '' : 'disabled'}>Buy · ${fmt(w.price)}g</button>`}</div>
      </div>`;
    };
    return this.showScreen(`
      ${this.panelHeader(`${port.name} Shipwright & Armoury`, `${cls.name} · hull ${dmg.hullPct}% · sails ${dmg.sailsPct}% · ${loadout.sword.name} / ${loadout.firearm.name}`)}
      <div class="market-top">${this.goldStat(world)}</div>
      <div class="yard-grid">
        <div class="yard-col">
          <h3>Repairs</h3>
          ${this.actions([{ action: 'repair-ship', label: `Repair & refit (${repairCost(world.ship)}g)` }])}
          <h3>Ship Upgrades</h3>
          ${upgrades.map((u) => `<div class="list-row"><div><strong>${esc(u.name)}</strong><span>${esc(u.desc)}</span></div><button class="btn small" data-action="fit-upgrade" data-value="${u.id}">${u.price}g</button></div>`).join('')}
          <h3>Your Fleet</h3>
          ${fleetRows(world, true)}
        </div>
        <div class="yard-col">
          <h3>Ships for Sale</h3>
          <div class="ship-list">
            ${ships.map((s) => `<div class="ship-card"><div><strong>${esc(s.name)}</strong><span>${s.maxGuns} guns · ${s.maxCrew} crew · ${s.cargo}t hold · speed ${s.speed}</span></div><button class="btn small" data-action="buy-ship" data-value="${s.id}">${fmt(Math.round(s.price * (1 + port.wealth * 0.04)))}g</button></div>`).join('')}
          </div>
        </div>
      </div>
      <h3 class="armoury-title">Armoury — Period Swords &amp; Firearms <span class="muted">(${stock.length} pieces offered · port wealth ${port.wealth} · ${esc(port.owner)})</span></h3>
      <div class="armoury-grid" id="armoury-grid">${stock.length ? stock.map(weaponCard).join('') : '<p class="muted">The armoury is shuttered here. Try a proper port.</p>'}</div>
      ${this.actions([{ action: 'close-panel', label: 'Done' }])}`, { id: 'shipyard', className: 'yard-screen armoury-screen', closeable: true });
  }

  governorPanel(game, world, port) {
    const missions = game.currentGovernorMissions;
    const daughter = DAUGHTER_BY_ID.get(port.daughterId);
    const rel = daughter ? world.relations[daughter.id] : null, cold = world.isHostile(port.owner, world.player.nation) && unwelcome(world, port), folk = port.type === 'village' && port.folk !== 'natives' ? port.folk : null, factor = factorAt(world, port), warning = warningFor(world, port);
    const [house, who, setting] = folk ? ['The Fire', 'the camp', { hunters: 'A man in a leather shirt stiff with old blood offers you beef on the point of a knife. It is very good beef.', cimarrons: 'They sit you with your back to the sea, where they can see your face. The old man asks which Spaniards you dislike, and listens to the answer.', castaways: 'The best chair is a rum cask, and it is given to you. Three people talk at once. One of them has not talked for some time.', smugglers: 'He does his accounts on a cocoa sack, and closes the book when you come in. Then he opens it again. Business is business.', soldiers: 'The sergeant has a table, a flag and a fever. He would like to know when he is to be relieved.' }[folk] || ''] : port.type === 'village' ? ['The Great House', 'the cacique', `The cacique sits on a carved duho with the ancestors in stone behind. ${cold ? 'Nobody offers you a place by the fire.' : 'You are given a place by the fire, and cassava bread.'}`]
      : port.type === 'mission' ? ['The Mission', 'the friar', `The friar receives you before the altar, sleeves still wet from the garden. ${cold ? 'He does not ask you to sit.' : 'He asks after your crew before your business.'}`]
        : port.owner === 'Pirate' ? ['The Captains\' Table', 'the council', `Somebody stole this desk from a viceroy, and somebody else has been carving it since. The black flag hangs above the mantel. ${cold ? 'Every pistol in the room is on the table.' : 'A bottle comes your way without being asked for.'}`]
          : ["The Governor's House", 'the governor', reception(port, cold, world.time.year).map((l) => `<span>${l}</span>`).join(' ')];
    return this.showScreen(`
      ${this.panelHeader(house, folk || / of /.test(port.governor) ? port.governor : `${port.governor} of ${port.name}`)}
      <div class="gov-wrap">
        <p class="flavor">${setting}</p>
        ${POLICIES[port.policy] && !folk ? `<p class="flavor">This week ${who} ${POLICIES[port.policy].say}. Harbour dues stand at ${Math.round((port.taxRate ?? 0.05) * 100)}%.</p>` : ''}
        <div class="gov-grid">
          <div>
            ${captiveOffers(world, port).map((o) => `<div class="list-row"><div><strong>${esc(o.name)}, in your hold</strong><span>${o.fate === 'ransomed' ? `His friends will pay ${fmt(o.gold)} gold for him.` : o.fate === 'brokered' ? `His friends would hang you at the quay, but they will pay ${fmt(o.gold)} gold through this house.` : `This court would dearly like to try him, and pays ${fmt(o.gold)} gold in head money. He would not trouble you again.`}</span></div><button class="btn small" data-action="fate" data-value="${o.id}:${o.fate}">${o.fate === 'tried' ? 'Hand over' : 'Ransom'}</button></div>`).join('')}
            ${warning ? `<div class="list-row"><div><strong>Tell what you have heard</strong><span>Somebody is coming for ${esc(port.name)}, and nobody here knows it.</span></div><button class="btn small primary" data-action="warn-port">Speak</button></div>` : ''}
            ${['Native', 'Pirate'].includes(port.owner) || folk ? '' : honourHTML(world, port, game._honour)}
            ${this.askHTML(world, port, 'governor')}
            ${factor && port.owner !== factor ? this.factorHTML(world, port, factor) : ''}
            <h3>Missions</h3>
            ${missions.map((q) => `<div class="list-row"><div><strong>${esc(q.title)}</strong><span>${esc(q.objective)} · ${q.reward.gold}g · ${q.deadlineDays} weeks</span></div><button class="btn small" data-action="accept-quest" data-value="${q.id}">Accept</button></div>`).join('')}
            ${this.actions([...(['Native', 'Pirate'].includes(port.owner) || port.type === 'mission' || folk ? [] : [{ action: 'request-letter', label: world.flags.letterOfMarque === port.owner ? 'You hold her letter of marque' : 'Request a letter of marque' }]), ...(folk ? [] : [{ action: 'buy-pardon', label: `${port.owner === 'Native' ? 'Make amends with gifts' : port.owner === 'Pirate' ? 'Pay your fine to the Brethren' : 'Buy a pardon'} (${Math.max(300, Math.round(-world.reputation(port.owner) * 40))}g)` }])])}
          </div>
          <div>
            ${folk ? `<p class="muted">${{ hunters: 'They have no flag, no priest and no debts that they remember.', castaways: 'Nobody is in charge here. It is discussed every evening.', cimarrons: 'They answer to no king, and have buried several of his captains.', smugglers: 'By next month there will be nobody here, and there never was.', soldiers: 'The flag is Spanish. So is the fever.' }[folk]}</p>` : `<h3>The Household</h3>
            ${daughter ? `<div class="daughter-card"><strong>${esc(daughter.name)}</strong><p>${esc(daughter.personality)} · likes ${esc(daughter.likes)}</p><p class="muted">${isWife(world, daughter.id) ? (homeDue(world, daughter.id) ? 'Your wife. She has kept something to tell you.' : 'Your wife. She has told you all the news there is.') : rel?.married ? 'She married the last captain of your name, and has done with dancing.' : rel?.affection ? `Affection ${Math.round(rel.affection)}/100` : 'You have not been introduced.'}</p>
              ${isWife(world, daughter.id) ? this.actions([...(homeDue(world, daughter.id) ? [{ action: 'come-home', value: daughter.id, label: 'Spend the evening at home', kind: 'primary' }] : []), { action: 'call-daughter', value: daughter.id, label: 'Dance with her' }]) : rel?.married ? '' : this.actions([{ action: 'call-daughter', value: daughter.id, label: rel?.met ? 'Call on her again' : 'Ask to be introduced' }])}
            </div>` : '<p class="muted">There is no daughter in this house.</p>'}
            <h3>Disposition</h3>
            <p class="muted">${port.owner === 'Native' ? 'The islanders' : port.owner === 'Pirate' ? 'The Brethren' : port.owner}: ${Math.round(world.reputation(port.owner))} reputation · town unrest ${Math.round((port.unrest || 0) * 100)}%</p>`}
            ${['village', 'mission'].includes(port.type) ? '' : this.councilHTML(world, port)}
          </div>
        </div>
      </div>
      ${this.actions([{ action: 'close-panel', label: 'Take your leave' }])}`, { id: 'governor', className: 'gov-screen', closeable: true });
  }

  layUpPanel(world, port) {
    const age = world.player.age, due = shareDue(world.ship);
    return this.showScreen(`
      ${this.panelHeader('Lay up the ship', `${port.name} \u00b7 ${world.time.year} \u00b7 you are ${age}`)}
      <p class="flavor">The ship goes over on her side to be scraped and tarred, the hands are paid off, and you take rooms with a balcony. The Main will get on without you.</p>
      <p class="muted">Hull and rigging made good, the sick mended, the crew content. Wars, prices, rivals and commissions do not wait.${world.quests.active.length ? ` You have ${world.quests.active.length} commission${world.quests.active.length > 1 ? 's' : ''} in hand that may lapse.` : ''}${due ? ` The crew will want their ${fmt(due)} gold in shares first.` : ''}</p>
      ${Object.entries(LAYUPS).map(([k, L]) => { const c = layUpCost(world, k) + due; return `<div class="list-row"><div><strong>Stay ${L.label}</strong><span>${fmt(c)} gold</span></div><button class="btn small" data-action="lay-up" data-value="${k}" ${world.player.gold < c ? 'disabled' : ''}>Stay</button></div>`; }).join('')}
      ${this.actions([{ action: 'open-tavern-back', label: 'Not yet' }])}`, { id: 'tavern', className: 'mercy-screen', closeable: true });
  }

  newsPanel(world, port, r) {
    return this.showScreen(`
      ${this.panelHeader(`${r.label[0].toUpperCase()}${r.label.slice(1)} later`, `${port.name} \u00b7 ${world.time.year} \u00b7 you are ${world.player.age}`)}
      <p class="flavor">${r.aged ? 'There is a little more grey in the glass than you remember.' : 'The ship is afloat again and smells of new tar.'} While you were ashore:</p>
      ${r.news.length ? r.news.map((n) => `<p class="gossip">${esc(n)}</p>`).join('') : '<p class="gossip">Nothing of note. Everyone agrees this cannot last.</p>'}
      ${r.routes?.runs ? `<p class="muted">${r.routes.gold < 0 ? `Your trade routes lost you ${fmt(-r.routes.gold)} gold.` : `Your trade routes paid ${fmt(r.routes.gold)} gold.`}</p>` : ''}
      ${this.actions([{ action: 'close-panel', label: 'Back to work' }])}`, { id: 'tavern', className: 'mercy-screen', closeable: true });
  }

  /** The years have caught up with him: an offer at first, and later not an offer. */
  agePanel(world, forced) {
    return this.showScreen(`
      ${this.panelHeader(forced ? 'The last watch' : 'The years', `${world.player.name} \u00b7 ${world.player.age}`)}
      <p class="flavor">${forced ? 'The surgeon listens to your chest for a long time and then talks about the weather. The hands have already bought you a chair. It is time to go ashore.' : 'Your sword hand is slower and your knees forecast rain. You could stop now, with your name still good. Or you could have one more year. There is always one more year.'}</p>
      ${this.actions([{ action: 'retire', label: 'Retire', kind: 'primary' }, ...(forced ? [] : [{ action: 'close-panel', label: 'One more year' }])])}`, { id: 'age', className: 'mercy-screen', closeable: !forced });
  }

  mercyPanel(world, n) {
    const st = world.nemesisState[n.id], nation = n.nation !== 'Pirate', b = (fate, label, note, kind = '') => `<div class="list-row"><div><strong>${label}</strong><span>${note}</span></div><button class="btn small ${kind}" data-action="fate" data-value="${n.id}:${fate}">${label.split(' ')[0]}</button></div>`;
    return this.showScreen(`
      ${this.panelHeader(n.name, `${n.title} \u00b7 your prisoner`)}
      <p class="flavor">${st.first === false ? 'You have stood like this before. Neither of you enjoys the repetition.' : 'Two of your hands bring him aft in irons. The cabin is very quiet. Everyone aboard is listening through the deck.'}</p>
      ${b('captive', 'Hold him in the hold', brokered(world, n) ? `No port of his would let you in, but any other governor will pass on a ransom (${fmt(brokerPrice(n, st))} gold), or try him. Prisoners have been known to escape.` : `He may be ransomed (${fmt(ransomFor(n, st))} gold) at a ${{ Spain: 'Spanish', France: 'French', England: 'English', Netherlands: 'Dutch' }[n.nation] || 'pirate'} port, or tried by a rival crown. Prisoners have been known to escape.`)}
      ${b('killed', 'End it here', `The debt is paid, and the hands will cheer.${nation ? ` ${n.nation} will not.` : ''}`)}
      ${b('paroled', 'Free him on his word', `${nation ? `${n.nation} will think better of you.` : 'The Brethren admire a gesture.'} He may keep his word. He may not.`)}`, { id: 'mercy', className: 'mercy-screen', closeable: true });
  }

  /** The tune, written out: notes run along the staff to the ring, and each says which way to step. */
  danceUI(dance) {
    this.modeHud.classList.remove('hidden');
    this.modeHud.innerHTML = `
      <div class="dance-wrap">
        <div class="dance-head">
          <div><span class="label">${dance.teaching ? 'A turn before the music' : `${esc(dance.dance.name)}, ${dance.movement} of 3`}</span><strong>${esc(dance.daughter.name)}</strong></div>
          <div class="grace"><span class="label">Grace</span><div class="bar"><div id="dance-grace"></div></div></div>
          <div class="grace fond"><span class="label">Her regard</span><div class="bar"><div id="dance-fond"></div></div></div>
        </div>
        <div class="staff" id="dance-staff"><i></i><i></i><i></i><i></i><i></i><div class="ring" id="dance-ring"></div><div class="judge" id="dance-judge"></div></div>
        <p class="dance-hint">${dance.teaching ? '&nbsp;' : dance.movement === 1 ? 'Step as each note meets the ring. <b>Hold down</b> a long note to turn her. <kbd>Space</kbd> when she looks at you.' : '&nbsp;'}</p>
      </div>`;
    this._danceNotes = new Map(); this._staff = this.modeHud.querySelector('#dance-staff'); this._ring = this.modeHud.querySelector('#dance-ring');
  }

  updateDanceUI(dance) {
    if (!this._staff?.isConnected) return; const PX = 185, X0 = 92, W = this._staff.clientWidth;
    for (const n of dance.notes) {
      const dt = n.time - dance.time, held = dance.holding === n, x = X0 + dt * PX, tail = n.hold * PX; let el = this._danceNotes.get(n);
      const gone = n.judged && !held && n.result !== 'miss' || x + tail < -30; if (gone || x > W + 30) { if (el) { el.remove(); this._danceNotes.delete(n); } continue; }
      if (!el) { el = document.createElement('div'); el.className = `step ${n.dir}${n.hold ? ' long' : ''}`; el.innerHTML = `${n.hold ? `<u style="width:${tail}px"></u>` : ''}<b>${{ up: '\u25B2', down: '\u25BC', left: '\u25C0', right: '\u25B6', look: '\u2665' }[n.dir]}</b>`; this._staff.appendChild(el); this._danceNotes.set(n, el); }
      el.style.transform = `translate(${held ? X0 : x}px,-50%)`; if (held) el.firstChild.style.width = `${Math.max(0, (n.time + n.hold - dance.time) * PX)}px`;
      el.classList.toggle('held', held); el.classList.toggle('miss', n.result === 'miss');
    }
    if (dance.teaching) {
      const n = dance.lesson, k = n ? `${n.dir}${n.hold ? dance.holding ? 'on' : 'long' : ''}` : 'end', p = this.modeHud.querySelector('.dance-hint'); if (p && p.dataset.k !== k) { p.dataset.k = k; p.classList.add('teach-step');
        const key = { left: '<kbd>A</kbd>', right: '<kbd>D</kbd>', up: '<kbd>W</kbd>', down: '<kbd>S</kbd>' }[n?.dir];
        p.innerHTML = !n ? '\u201CYou will do, Captain. Listen for the tune, and step on it.\u201D' : n.dir === 'look' ? '\u201CAnd look at me.\u201D <kbd>Space</kbd> when the heart meets the ring.' : n.hold ? dance.holding ? '\u201CRound I go. Keep hold.\u201D' : `\u201CTurn me.\u201D Hold down ${key} until the long note has gone by.` : { left: `\u201CTo the left. I will wait.\u201D ${key} when the arrow meets the ring.`, right: `\u201CNow the right.\u201D ${key}`, up: `\u201CThen forward to me.\u201D ${key}`, down: `\u201CAnd back. My foot, Captain.\u201D ${key}` }[n.dir]; }
    }
    const set = (id, v) => { const e = this.modeHud.querySelector(id); if (e) e.style.width = `${v}%`; }; set('#dance-grace', dance.grace); set('#dance-fond', dance.affection);
    this._ring.style.setProperty('--beat', Math.max(0, 1 - ((dance.time - 2.2) / dance.spb % 1 + 1) % 1 * 2.5));
  }

  danceEvent(e) {
    const el = this.modeHud.querySelector('#dance-judge'), say = { hit: { perfect: 'Exactly', good: 'Good', late: 'Just' }[e.result], miss: 'Missed', wrong: 'Wrong foot', look: 'She smiles', turned: 'A fine turn', dropped: 'Her hand slips' }[e.type]; if (!el || !say) return;
    el.textContent = e.combo >= 6 && e.type === 'hit' ? `${say} \u00B7 ${e.combo}` : say; el.className = `judge ${['miss', 'wrong', 'dropped'].includes(e.type) ? 'bad' : e.type === 'look' ? 'look' : ''}`; void el.offsetWidth; el.classList.add('show');
  }

  danceDialogue(dance) {
    const opts = dance.pendingDialogue || [], best = Math.max(...opts.map((o) => o.delta || 0));
    this.showScreen(`
      <div class="dialogue-card dance-card">
        <div class="speaker">${esc(dance.daughter.name)}</div>
        <p class="line">${esc(dance.line || 'Shall we continue?')}</p>
        <div class="choices">
          ${opts.map((o, i) => `<button class="choice-btn" data-action="dance-choice" data-value="${i}">${esc(o.text)}${dance.insight ? `<span class="sub">${o.delta === best ? 'She will like this best.' : o.delta > 0 ? 'This will pass.' : 'This will not please her.'}</span>` : ''}</button>`).join('')}
        </div>
      </div>`, { id: 'dance-dialogue', className: 'dialogue-screen dance-talk' });
  }
  danceInterlude(dance, said, presents) {
    const gift = !dance.giftOffered && presents;
    this.showScreen(`<div class="dialogue-card dance-card"><div class="speaker">${esc(dance.daughter.name)}</div><p class="line">${esc(said || 'The players turn their pages.')}</p>
      ${dance.hint && !dance.giftOffered ? `<p class="muted">${esc(dance.hint)}</p>` : ''}
      <div class="actions"><button class="btn primary" data-action="dance-continue">Give her your hand</button>${gift ? '<button class="btn ghost" data-action="dance-gift">Offer a gift</button>' : ''}</div></div>`, { id: 'dance-interlude', className: 'dialogue-screen dance-talk' });
  }
  danceGifts(dance, items) {
    this.showScreen(`<div class="dialogue-card dance-card"><div class="speaker">What have you brought her?</div>${dance.hint ? `<p class="muted">${esc(dance.hint)}</p>` : '<p class="muted">She has not said what she likes. One gift an evening.</p>'}
      <div class="choices">${items.map((i) => `<button class="choice-btn" data-action="dance-give" data-value="${i.id}">${esc(i.name)}${i.n > 1 ? ` <span class="sub">${i.n} in the chest</span>` : ''}</button>`).join('')}</div>
      <div class="actions"><button class="btn ghost" data-action="dance-back">Not tonight</button></div></div>`, { id: 'dance-gifts', className: 'dialogue-screen dance-talk' });
  }
  danceRival(dance) {
    const r = dance.rival; this.showScreen(`<div class="dialogue-card dance-card"><div class="speaker">${esc(r.name[0].toUpperCase() + r.name.slice(1))}</div><p class="line">\u201CForgive me, captain. The last dance is promised to me.\u201D He is already holding out his hand. ${esc(dance.daughter.name)} looks at you, not at him.</p>
      <div class="choices"><button class="choice-btn" data-action="dance-rival" data-value="yield">Bow, and give way.<span class="sub">Good manners. The governor will notice, and so will she.</span></button>
      <button class="choice-btn" data-action="dance-rival" data-value="wit">Turn him away with a joke.<span class="sub">Charm, and how well you have danced, decide whether it lands.</span></button>
      <button class="choice-btn" data-action="dance-rival" data-value="duel">\u201CPromised? Then break it with steel.\u201D<span class="sub">Finish the dance, then fight to first blood. The court will not like it. She may.</span></button></div></div>`, { id: 'dance-rival', className: 'dialogue-screen dance-talk' });
  }

  duelUI(duel, enemyName) {
    this.modeHud.classList.remove('hidden');
    this.modeHud.innerHTML = `
      <div class="duel-hud">
        <div class="duel-side player">
          <strong>You</strong>
          <div class="bar big"><div id="duel-php" class="fill hull" style="width:${100 * duel.player.hp / duel.player.maxHp}%"></div></div>
          <div class="bar small"><div id="duel-pst" class="fill breath" style="width:100%"></div></div>
          <div class="duel-sub" id="duel-pistols">Pistols: ${duel.player.pistolShots}</div>
        </div>
<div></div>
        <div class="duel-side enemy">
          <strong>${esc(enemyName)}</strong>
          <div class="bar big"><div id="duel-ehp" class="fill" style="background:#a8323a;width:100%"></div></div>
          <div class="duel-sub" id="duel-stance">Guard: ${duel.enemy.guard}</div>
        </div>
      </div>
      ${this.guardRose()}
      <div id="deck-fight" class="deck-fight hidden"></div>
      <div id="duel-cue" class="hidden"></div>
      <div class="duel-keys">
        ${duel.coach ? '' : `<span><kbd>WASD</kbd> or mouse: guard</span><span><kbd>Space</kbd> or click: strike there</span><span><kbd>H</kbd> or right click: parry on that line</span><span><kbd>V</kbd> dodge</span>${duel.novice ? '<span><kbd>P</kbd> pistol</span>' : `<span><kbd>N</kbd> feint</span><span><kbd>B</kbd> kick</span><span><kbd>P</kbd> pistol</span>${duel.player.crate ? '<span><kbd>G</kbd> crate</span>' : ''}${duel.player.rope ? '<span><kbd>Y</kbd> swing</span>' : ''}<span><kbd>T</kbd> taunt</span>`}`}
      </div>`;
  }
  /** Five lines of attack drawn round the enemy: your guard in gold, his in white, his blow in red. */
  guardRose() {
    const arc = (a0, a1, r0 = 62, r1 = 78) => { const p = (a, r) => `${(100 + Math.sin(a) * r).toFixed(1)} ${(100 - Math.cos(a) * r).toFixed(1)}`; return `M${p(a0, r0)}A${r0} ${r0} 0 0 1 ${p(a1, r0)}L${p(a1, r1)}A${r1} ${r1} 0 0 0 ${p(a0, r1)}Z`; }, q = Math.PI / 4 - 0.07;
    const at = { high: 0, right: Math.PI / 2, low: Math.PI, left: -Math.PI / 2 }, seg = Object.entries(at).map(([s, a]) => `<g data-s="${s}"><path class="his" d="${arc(a - q, a + q, 58, 64)}"/><path class="mine" d="${arc(a - q, a + q, 80, 86)}"/><path class="blow" d="${arc(a - q, a + q, 66, 78)}"/></g>`).join('');
    return `<svg id="guard-rose" viewBox="0 0 200 200">${seg}<g data-s="mid"><path class="his" d="M100 80L120 100L100 120L80 100Z"/><path class="mine" d="M100 74L126 100L100 126L74 100Z"/><path class="blow" d="M100 86L114 100L100 114L86 100Z"/></g></svg>`;
  }
  updateDuelUI(duel, board = null, anchor = null) {
    const rose = document.getElementById('guard-rose');
    if (rose) {
      const e = duel.enemy, r = duel.raider, open = e.guardBroken > 0 || e.stagger > 0; rose.style.display = anchor && duel.active ? '' : 'none';
      if (anchor) { rose.style.left = `${anchor.x}%`; rose.style.top = `${anchor.y}%`; }
      for (const g of rose.children) { const s = g.dataset.s, his = e.attackQueued && e.telegraphStance === s, raid = r?.stance === s, u = his ? 1 - e.windup / Math.max(0.01, e.windupMax) : raid ? 1 - r.windup / r.max : 0;
        g.setAttribute('class', `${duel.player.guard === s ? 'g-mine' : ''} ${!open && !e.attackQueued && e.guard === s ? 'g-his' : ''} ${his || raid ? 'g-blow' : ''} ${his && e.heavy ? 'g-heavy' : ''} ${raid ? 'g-raid' : ''} ${(his || raid) && (1 - u) * (his ? e.windupMax : r.max) < 0.34 ? 'g-now' : ''}`); g.style.setProperty('--u', (0.3 + 0.7 * u).toFixed(2)); }
      rose.classList.toggle('open', open); rose.classList.toggle('parrying', duel.player.parryTimer > 0);
    }
    const cue = document.getElementById('duel-cue');
    if (cue) { const c = duel.novice && (!duel.coach || duel.coach.step.id === 'bout') && anchor ? cueFor(duel) : null, k = c ? `${c.key}|${c.word}` : ''; cue.classList.toggle('hidden', !c); if (anchor) { cue.style.left = `${anchor.x}%`; cue.style.top = `calc(${anchor.y}% + min(172px, 17vh))`; } if (cue.dataset.k !== k) { cue.dataset.k = k; cue.innerHTML = c ? `${c.key ? `<kbd>${c.key}</kbd> ` : ''}${c.word}` : ''; } }
    const df = document.getElementById('deck-fight');
    if (df) { df.classList.toggle('hidden', !board); if (board) {
      const [a, b] = board.fight.report(), key = `${a.men}|${a.word}|${b.men}|${b.word}|${board.fight.order}`; const share = Math.round(100 * (a.nerve + 6) / (a.nerve + b.nerve + 12));
      if (df.dataset.k !== key) { df.dataset.k = key; df.innerHTML = `<div class="df-row"><span><b>${a.men}</b> yours, ${a.word}</span><span>theirs, ${b.word} <b>${b.men}</b></span></div><div class="df-bar"><i></i></div><div class="df-orders"><span class="${board.fight.order === 'press' ? 'on' : ''}"><kbd>1</kbd> press</span><span class="${board.fight.order === 'hold' ? 'on' : ''}"><kbd>2</kbd> close up</span><span><kbd>3</kbd> grenado</span></div>`; }
      df.querySelector('.df-bar i').style.width = `${share}%`;
    } }
    const set = (id, w) => { const n = document.getElementById(id); if (n) n.style.width = `${Math.max(0, Math.min(100, w))}%`; };
    set('duel-php', 100 * duel.player.hp / duel.player.maxHp);
    set('duel-pst', 100 * duel.player.stamina / duel.player.maxStamina);
    set('duel-ehp', 100 * duel.enemy.hp / duel.enemy.maxHp);
    const p = document.getElementById('duel-pistols'); if (p) p.textContent = `Pistols: ${duel.player.pistolShots}`;
const s = document.getElementById('duel-stance'); if (s) s.textContent = duel.enemy.stagger > 0 ? 'Reeling. Strike!' : duel.enemy.guardBroken > 0 ? 'Guard open' : duel.enemy.attackQueued ? (duel.enemy.heavy ? 'A heavy blow' : 'Striking') : 'On guard';
  }

  battleUI(game, world, enemy) {
    const dmg = damageReport(enemy);
    this.modeHud.classList.remove('hidden');
    this.modeHud.innerHTML = `
      <div class="battle-hud">
        <div class="enemy-card">
          <strong>${esc(enemy.name)}</strong>
          <span>${SHIP_BY_ID.get(enemy.shipClass)?.name} · ${enemy.nation}</span>
          <div class="bar"><div id="enemy-hull" class="fill hull" style="width:${dmg.hullPct}%"></div></div>
          <div class="bar"><div id="enemy-sails" class="fill sail" style="width:${dmg.sailsPct}%"></div></div>
          <span id="enemy-crew">${dmg.crew} crew</span>
        </div>
        <div class="battle-info">
          <div id="battle-range">Range —</div>
          <div class="battery"><span>Port guns</span><i><b id="guns-port" style="width:100%"></b></i></div>
          <div class="battery"><span>Starboard guns</span><i><b id="guns-star" style="width:100%"></b></i></div>
          <div id="battle-reload"></div>
        </div>
      </div>`;
  }
  updateBattleUI(world, enemy, range, guns, angle = 'square') {
    const dmg = damageReport(enemy);
    const set = (id, w) => { const n = document.getElementById(id); if (n) n.style.width = `${w}%`; };
    set('enemy-hull', dmg.hullPct);
    set('enemy-sails', dmg.sailsPct);
    const c = document.getElementById('enemy-crew'); if (c) c.textContent = `${dmg.crew} crew to your ${world.ship.crew}${dmg.gunsMax ? ` · ${dmg.guns} of ${dmg.gunsMax} guns` : ''}`;
    const r = document.getElementById('battle-range'); if (r) { r.textContent = `Range ${Math.round(range)} m${range > SHIP.cannonRange ? ' · too far for the guns' : { stern: ' · across her stern: rake her!', bow: ' · across her bows: rake her!', glancing: ' · at a slant' }[angle] || ''}`; r.classList.toggle('rake', range <= SHIP.cannonRange && (angle === 'stern' || angle === 'bow')); }
    for (const [id, k] of [['port', -1], ['star', 1]]) { const n = document.getElementById(`guns-${id}`), t = guns?.load[k] || 0; if (n) { n.style.width = `${Math.round(100 * (1 - Math.min(1, t / (guns?.full || 6))))}%`; n.parentElement.parentElement.classList.toggle('ready', t <= 0); } }
    const l = document.getElementById('battle-reload'); if (l) {
      const word = guns?.braced ? 'Hands down behind the bulwarks' : enemy.runOut > 0 ? 'Her guns are run out! Turn, or take cover' : guns?.aim ? (guns.sure > 0.5 ? 'On her. Fire!' : 'Wait for the deck to come level') : enemy.yielded ? 'She has struck. Lay us alongside' : enemy.fleeing ? 'She is running. Chain shot slows her' : range < 190 && enemy.crew > world.ship.crew * 1.05 && enemy.hull < enemy.hullMax * 0.4 ? 'More hands than ours. Grape shot before we board' : '';
      if (l.textContent !== word) l.textContent = word; l.classList.toggle('danger', enemy.runOut > 0 && !guns?.braced);
    }
  }

  stealthUI() {
    this.modeHud.classList.remove('hidden');
    this.modeHud.innerHTML = `
      <div class="stealth-hud">
        <div class="suspicion"><span>SUSPICION</span><div class="bar"><div id="stealth-meter" style="width:0%"></div></div></div>
        <div id="stealth-goal"></div><div id="stealth-light"></div>
      </div>`;
  }
  /** How suspicious they are, how well you are hidden, and which way to go. */
  updateStealthUI(state, player, goal, yaw = 0) {
    const m = document.getElementById('stealth-meter'); if (!m) return;
    m.style.width = `${Math.round(Math.min(1, state.suspicion) * 100)}%`; m.style.background = state.suspicion > 0.7 ? '#cf5b5b' : state.suspicion > 0.35 ? '#e0a44a' : '#7fc78c';
    if (!player || !goal) return;
    const d = Math.hypot(goal.at.x - player.x, goal.at.z - player.z), turn = (Math.atan2(goal.at.x - player.x, goal.at.z - player.z) - yaw) * 180 / Math.PI;
    const g = document.getElementById('stealth-goal'), text = `${esc(goal.text)} <i class="wayto" style="transform:rotate(${Math.round(turn / 5) * 5}deg)">\u2191</i> ${Math.round(d)} m`; if (g._t !== text) { g._t = text; g.innerHTML = text; }
    const lit = state.exposure(player.x, player.z), seen = state.guards.some((x) => x.sees && !x.knockedOut), pass = state.passing(player) > 0.2;
    const how = [seen ? (pass ? 'They take you for a local, for now' : 'You are seen') : lit > 0.7 ? 'In the lamplight' : player.crouch ? 'Low, in the dark' : 'In the dark', player.sprint ? 'running: they will hear you' : player.crouch ? 'silent' : player.moving ? 'soft steps' : ''].filter(Boolean).join(' \u00b7 ');
    const l = document.getElementById('stealth-light'); if (l.textContent !== how) { l.textContent = how; l.className = seen && !pass ? 'bad' : lit > 0.7 || player.sprint ? 'warn' : ''; }
  }

  landUI() {
    this.modeHud.classList.remove('hidden');
    this.modeHud.innerHTML = `
      <div class="land-hud">
        <div class="land-left" id="land-squads"></div>
        <div class="land-right">
          <div><span id="land-foe"></span></div>
          <div>Fort <div class="bar"><div id="fort-hp" class="fill hull" style="width:100%"></div></div></div>
          <div>You <div class="bar"><div id="land-hp" class="fill" style="width:100%;background:#7fc78c"></div></div></div>
          <div class="land-keys"><kbd>1-4</kbd> squad · <kbd>click</kbd> send · <kbd>Q</kbd> charge · <kbd>C</kbd> hold · <kbd>F</kbd> follow · <kbd>E</kbd> bombard where you point · <kbd>Space</kbd> strike · right-drag to look</div>
        </div>
      </div>`;
  }
  updateLandUI(battle, hp = 100) {
    const me = document.getElementById('land-hp'); if (me) me.style.width = `${hp}%`;
    const list = document.getElementById('land-squads');
    const html = battle.playerSquads.map((s, i) => `<div class="squad ${i === battle.selected ? 'chosen' : ''} ${s.status === 'active' ? '' : 'routed'}"><strong><kbd>${i + 1}</kbd> ${s.name}</strong><span>${s.soldiers} of ${s.maxSoldiers} men</span><div class="bar"><div style="width:${Math.round(s.morale)}%;background:${s.morale < 34 ? '#cf5b5b' : '#c9a45a'}"></div></div></div>`).join('');
    if (list && list._t !== html) { list._t = html; list.innerHTML = html; }
    const f = document.getElementById('fort-hp'); if (f) f.style.width = `${100 * battle.fort.hp / battle.fort.maxHp}%`;
    const foe = document.getElementById('land-foe'), n = battle.alive('enemy').length, text = `${n} ${n === 1 ? 'company' : 'companies'} against you · ${battle.salvos} salvo${battle.salvos === 1 ? '' : 's'} left${battle.bombardCooldown > 0 && battle.salvos ? ', loading' : ''}${battle.storm > 0 ? ` · forcing the gate ${Math.round(battle.storm / 8 * 100)}%` : ''}`; if (foe && foe.textContent !== text) foe.textContent = text;
  }
  /** A small plate over every company: what it is, how it stands. */
  fieldLabels(list, scene, camera) {
    if (!this._field) { this._field = el('div'); this._field.id = 'field-labels'; (document.getElementById('hud') || document.body).appendChild(this._field); this._fieldNodes = new Map(); }
    const live = new Set(), eng = scene.getEngine(), W = eng.getRenderWidth(), H = eng.getRenderHeight(), vp = list.length ? camera.viewport.toGlobal(W, H) : null;
    for (const s of list) {
      const q = Vector3.Project(s.pos, Matrix.IdentityReadOnly, scene.getTransformMatrix(), vp); if (q.z < 0 || q.z > 1 || q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue; live.add(s.key);
      let n = this._fieldNodes.get(s.key); if (!n) { n = el('p'); this._field.appendChild(n); this._fieldNodes.set(s.key, n); }
      const html = `<b>${esc(s.name)}</b> ${s.men}<i style="width:${Math.round(s.morale)}%"></i><span>${esc(s.text)}</span>`; if (n._t !== html) { n._t = html; n.innerHTML = html; n.className = `${s.foe ? 'foe' : 'ours'} ${s.chosen ? 'chosen' : ''} ${s.morale < 34 ? 'waver' : ''}`; }
      n.style.transform = `translate(-50%,-100%) translate(${(q.x / W * 100).toFixed(2)}vw,${(q.y / H * 100).toFixed(2)}vh)`;
    }
    for (const [k, n] of this._fieldNodes) if (!live.has(k)) { n.remove(); this._fieldNodes.delete(k); }
  }

  logbook(world, tab = 'journal') {
    const p = world.player;
    const tabs = ['journal', 'family', 'quests', 'crowns', 'trails', 'crew', 'skills', 'hold', 'relations', 'tales', 'legacy', 'lessons'];
    const content = {
      journal: `<div class="journal">${[...p.log].reverse().slice(0, 40).map((l) => `<p><span class="date">${l.day}/${l.year}</span> ${esc(l.text)}</p>`).join('') || '<p class="muted">Nothing yet worth writing down.</p>'}</div>`,
      quests: `<div class="quest-list">${world.quests.active.map((q) => `<div class="quest"><strong>${esc(q.title)}</strong><p>${esc(q.objective)}</p><span>${q.reward.gold}g · ${Math.max(0, Math.ceil(q.deadlineDay - world.time.totalDays))} weeks left</span></div>`).join('') || '<p class="muted">No active commissions.</p>'}
        <h3>Available</h3><p class="muted">Go into any tavern to take one of these. Governors have work of their own.</p>${tavernBoard(world, world.flags.atPort).map((q) => `<div class="quest"><strong>${esc(q.title)}</strong><p>${esc(q.objective)}</p><span>${q.reward.gold}g</span></div>`).join('')}</div>`,
      family: this.familyHTML(world),
      trails: this.trailsHTML(world),
      crew: this.crewHTML(world),
      skills: this.skillTreeHTML(world),
      hold: this.holdHTML(world),
      relations: this.relationsHTML(world),
      lessons: lessonsHTML(world),
      crowns: tab === 'crowns' ? crownsHTML(world) : '',
      tales: `<div class="journal"><p class="muted">${heardTales(world).length} of ${TALE_COUNT} tales of the Main gathered. Every settlement has one. Ask in the street or the tavern.</p>${heardTales(world).reverse().map((t) => `<p><strong>${esc(t.title)}</strong> <span class="date">${esc(world.ports[t.id]?.name || '')}</span><br>${esc(t.text)}</p>`).join('')}</div>`,
      legacy: `<div class="legacy">${hallOfFame(p, world.time.year).rows.map((h) => `<div class="hall-row ${h.you ? 'you' : ''}"><span>${esc(h.name)}</span><span>${h.fame}</span><em>${h.you ? `${fameTitle(p.fame)} · age ${p.age}` : esc(h.note)}</em></div>`).join('')}</div>`,
    }[tab] || '';
    return this.showScreen(`
      ${this.panelHeader(`Captain's Log`, `${esc(p.name)} · ${fameTitle(p.fame)} · ${world.time.year}`)}
      <div class="tabs">${tabs.map((x) => `<button class="tab ${x === tab ? 'active' : ''}" data-action="log-tab" data-value="${x}">${x === 'lessons' ? 'Lessons' : x[0].toUpperCase() + x.slice(1)}</button>`).join('')}</div>
      <div class="log-body">${content}</div>
      <div class="actions"><button class="btn" data-action="open-map">Chart Table</button>
        <button class="btn" data-action="open-theatre">Battle Theatre</button>
        <button class="btn" data-action="photo">Photo mode</button><button class="btn" data-action="close-panel">Close</button></div>`, { id: 'log', className: 'log-screen', closeable: true });
  }

  familyHTML(world) {
    return `<div class="family">${KIN_IDS.map((id) => `<div class="kin-card ${isHome(world, id) ? 'home' : ''}"><h3>${esc(KIN[id].name)} <span>your ${id}</span></h3><p class="muted">${esc(kinDesc(id))}</p><p>${esc(kinNotes(world, id))}</p><em>${isHome(world, id) ? 'Aboard' : kinKnown(world, id) ? 'Found' : 'Missing'}</em></div>`).join('')}</div>`;
  }
  /** Somebody you had given up, standing in your own cabin. */
  reunionPanel(world, id, road = null, said = null) {
    const R = reunionOf(world, id), pick = said != null ? R.choices[said] : null;
    return this.showScreen(`${this.panelHeader(KIN[id].name, `Your ${id}`)}
      ${pick ? `<p class="flavor">\u201C${esc(pick[0])}\u201D</p><p class="kin-says">\u201C${esc(pick[1])}\u201D</p><p class="muted">${esc(KIN[id].gives)}</p>${road ? `<p class="flavor">${esc(road)}</p>` : ''}${this.actions([{ action: 'close-panel', label: KIN_IDS.every((k) => isHome(world, k)) ? 'Everyone is here' : 'Make sail', kind: 'primary' }])}`
    : `<p class="flavor">${esc(R.first)}</p><p class="kin-says">\u201C${esc(R.line)}\u201D</p><div class="choices">${R.choices.map((c, i) => `<button class="choice-btn" data-action="kin-say" data-value="${i}">${esc(c[0])}</button>`).join('')}</div>`}`, { id: 'kin', className: 'mercy-screen', closeable: !!pick });
  }

  /** Charts bought, marks heard of, and what the priests cut on each door. */
  trailsHTML(world) {
    const maps = knownMaps(world).filter((m) => m.treasure && !world.treasureState[m.treasureId]?.found), leads = knownLeads(world), cities = CITIES.map((c) => ({ c, s: cityChainStatus(world, c.id), st: world.cityState[c.id] || {} })).filter((x) => x.s.found);
    return `<div class="quest-list"><h3>Buried money</h3>${maps.map((m) => `<div class="quest"><strong>${esc(m.treasure.name)}</strong><p>${esc(m.treasure.clue)}</p><span>By the chart, ${esc(hoardDirections(m.treasure).text)}.</span></div>`).join('') || '<p class="muted">No charts in the locker. Most taverns know a man who sells them.</p>'}
      <h3>The painted skins</h3>${leads.map((f) => `<div class="quest"><strong>${esc(f.name)}</strong><p>${esc(clueNow(world, f))}</p></div>`).join('') || '<p class="muted">Nobody has told you where to begin. Listen to the talk in taverns.</p>'}
      ${cities.map(({ c, s, st }) => `<div class="quest"><strong>${st.discovered ? esc(c.name) : 'A city without a name'}</strong><p>${s.found} of ${s.total} parts read${st.cleared ? ', and its treasury emptied.' : st.discovered ? `. It lies ${esc(cityDirections(c).text)}.` : '. Any three of a set will chart it.'}</p><span>On the door: ${doorNotes(world, c.id).map((g) => g || '?').join(' \u00b7 ')}</span></div>`).join('')}</div>`;
  }

  skillTreeHTML(world) {
    const p = world.player;
    return `<p class="muted">Skill points: <strong>${p.skillPoints}</strong> · Specialise in ${p.specialty} or branch out.</p>
      ${Object.entries(SKILL_TREES).map(([tree, data]) => `<h3>${esc(tree)}</h3><p class="muted">${esc(data.blurb)}</p><div class="skill-grid">${data.nodes.map((n) => {
        const learned = p.skills.includes(n.id);
        const can = !learned && p.skillPoints >= n.cost && (n.requires || []).every((r) => p.skills.includes(r));
        return `<button class="skill ${learned ? 'learned' : ''}" data-action="learn-skill" data-value="${n.id}" ${can ? '' : 'disabled'} title="${esc(n.desc)}">
          <strong>${esc(n.name)}</strong><span>${esc(n.desc)}</span><em>${n.cost} pt${learned ? ' · learned' : ''}</em></button>`;
      }).join('')}</div>`).join('')}`;
  }

  /** A merchant's clerk with a crown's seal in his sea chest, where the crown has no town of its own. */
  factorHTML(world, port, crown) {
    const c = petitionTerms(world, port, 'colony'), goal = unsettled(world, port)[0], rep = world.reputation(crown), no = rep < c.rep ? `needs ${c.rep} reputation` : world.player.gold < c.gold ? 'you cannot pay' : '';
    return `<h3>The factor</h3><p class="muted">${{ England: 'An English', France: 'A French', Netherlands: 'A Dutch', Spain: 'A Spanish' }[crown]} merchant keeps a room here, and in it a chest, and in the chest a seal.</p>${this.actions([{ action: 'request-letter', label: world.flags.letterOfMarque === crown ? 'You hold her letter of marque' : 'Request a letter of marque' }])}
      ${goal ? `<div class="list-row"><div><strong>Raise a colony at ${esc(goal.name)}</strong><span>${fmt(c.gold)} gold${no ? ` \u00b7 ${no}` : ''}</span></div><button class="btn small" data-action="council-raid" data-value="colony" ${no ? 'disabled' : ''}>Subscribe</button></div>` : ''}`;
  }

  councilHTML(world, port) {
    if (port.owner === 'Pirate') return '';
    const foe = rivalOf(world, port), goal = raidTarget(world, port), rep = world.reputation(port.owner);
    const rows = [goal && ['raid', `Send privateers against ${goal.name}`], ['troops', 'Bring troops to this garrison'], ['settlers', 'Bring settlers to this town'], foe && ['war', `Press for war with ${foe === 'Netherlands' ? 'the Netherlands' : foe}`], unsettled(world, port)[0] && ['colony', `Raise a colony at ${unsettled(world, port)[0].name}`]].filter(Boolean);
    return `<h3>Before the council</h3>${envoyRows(world, port)}${rows.map(([id, label]) => { const c = petitionTerms(world, port, id), no = rep < c.rep ? `needs ${c.rep} reputation` : world.player.gold < c.gold ? 'you cannot pay' : ''; return `<div class="list-row"><div><strong>${esc(label)}</strong><span>${fmt(c.gold)} gold${no ? ` \u00b7 ${no}` : ''}</span></div><button class="btn small" data-action="council-raid" data-value="${id}" ${no ? 'disabled' : ''}>Propose</button></div>`; }).join('')}`;
  }

  crewHTML(world) {
    const s = world.ship, hands = musterHands(s, world.rng), mood = (l) => (l < 25 ? 'sullen' : l < 45 ? 'grumbling' : l < 70 ? 'steady' : l < 88 ? 'loyal' : 'would follow you anywhere');
    const line = (k, v) => `<div class="stat"><span>${k}</span><strong>${v}</strong></div>`;
    return `<div class="market-top">${line('Hands', `${s.crew}/${s.crewMax}`)}${line('Sick berth', Math.round(s.wounded || 0))}${line('Morale', Math.round(s.morale))}${line('Weariness', `${Math.round(s.fatigue || 0)}%`)}${line('Plunder unshared', `${fmt(s.plunder || 0)}g`)}</div>
      ${captives(world).map((n) => `<div class="list-row"><div><strong>${esc(n.name)}, in irons</strong><span>Ransom him, have him tried, or settle it yourself.</span></div><button class="btn small" data-action="visit-captive" data-value="${n.id}">Send for him</button></div>`).join('')}
      <p class="muted">Old hands add to the ship in their own trade, and learn when you win. The sullen do no more than they must. Pay shares in a tavern to keep them sweet.</p>
      <div class="crew-roll">${hands.map((h) => `<div class="list-row"><div><strong>${esc(h.name)}</strong><span>${esc(h.trade)} ${'\u2605'.repeat(h.skill)} \u00b7 of ${esc(h.from)} \u00b7 ${esc(h.trait)}</span></div><em>${mood(h.loyalty)}</em></div>`).join('') || '<p class="muted">Nobody aboard but you.</p>'}</div>${companyHTML(world)}`;
  }

  holdHTML(world) {
    const p = world.player;
    const items = Object.entries(p.items || {});
    const weapons = items.filter(([id]) => ITEM_BY_ID.get(id)?.type === 'weapon' && slotForItem(id));
    const otherItems = items.filter(([id]) => !weapons.some(([w]) => w === id));
    const loadout = weaponLoadout(p);
    const weaponRows = (slot) => weapons.filter(([id]) => slotForItem(id) === slot).map(([id]) => {
      const it = ITEM_BY_ID.get(id);
      const on = p.equipped?.[slot] === id;
      return `<div class="loadout-row ${on ? 'equipped' : ''}"><div><strong>${esc(it.name)}</strong><span>${esc(weaponSummaryText(it))}</span></div><button class="btn small ${on ? 'primary' : ''}" data-action="equip-item" data-value="${id}" ${on ? 'disabled' : ''}>${on ? 'Equipped' : 'Equip'}</button></div>`;
    }).join('') || '<p class="muted">No piece of this kind.</p>';
    return `<div class="hold-grid">
      <div><h3>Gold</h3><p>${fmt(p.gold)}</p><h3>Cargo</h3>${Object.entries(world.ship?.cargo || {}).map(([id, q]) => `<p>${esc(GOODS.find((g) => g.id === id)?.name || id)} × ${q}</p>`).join('') || '<p class="muted">Empty hold.</p>'}</div>
      <div><h3>Arms</h3><div class="loadout-summary"><span class="slot-badge">Sword</span> ${esc(loadout.sword.name)}<br/><span class="slot-badge">Firearm</span> ${esc(loadout.firearm.name)}</div>
      <h4>Swords</h4>${weaponRows('sword')}<h4>Firearms</h4>${weaponRows('firearm')}
      <h3>Other Items</h3>${otherItems.map(([id, q]) => `<p>${esc(ITEM_BY_ID.get(id)?.name || id)} ${q > 1 ? `× ${q}` : ''}</p>`).join('') || '<p class="muted">Nothing else but a bad reputation.</p>'}</div>
      <div><h3>Ship</h3><p>${esc(world.ship?.name || '')}</p><p>${SHIP_BY_ID.get(world.ship?.classId)?.name}</p>
      <h3>Upgrades</h3>${(world.ship?.upgrades || []).map((u) => `<p>${esc(ITEM_BY_ID.get(u)?.name || u)}</p>`).join('') || '<p class="muted">None fitted.</p>'}
      <h3>Specialists</h3>${Object.keys(world.ship?.specialists || {}).map((s) => `<p>${esc(SPECIALIST_BY_ID.get(s)?.name || s)}</p>`).join('') || '<p class="muted">None aboard.</p>'}</div>
    </div>`;
  }

  relationsHTML(world) {
    const rows = Object.entries(world.relations || {}).filter(([, r]) => r.met).map(([id, r]) => {
      const d = DAUGHTER_BY_ID.get(id);
      return `<div class="rel-row"><strong>${esc(d?.name || id)}</strong><span>${esc(d?.personality || '')} · ${esc(d?.likes || '')}</span><div class="bar"><div class="fill" style="width:${Math.round(r.affection)}%;background:#b06a7a"></div></div><span>${Math.round(r.affection)}/100</span></div>`;
    });
    return `<div class="relations">${rows.join('') || '<p class="muted">You have not met anyone worth remembering.</p>'}
      </div>`;
  }

  mapScreen(world) {
    return this.showScreen(`
      ${this.panelHeader('The Chart Table', 'Ports, politics, rumours and the places that are not on any map.')}
      <div class="map-wrap"><canvas id="worldmap" width="1650" height="1188" aria-label="Caribbean chart"></canvas>
      <div class="map-legend">${['England', 'France', 'Spain', 'Netherlands', 'Pirate', 'Native'].map((n) => `<span><i style="background:${NATION_FLAG_LOCAL[n]}"></i>${n}</span>`).join('')}</div></div>
      <div class="actions"><button class="btn" data-action="open-crowns">Affairs of the crowns</button><button class="btn" data-action="close-panel">Close</button></div>`, { id: 'map', className: 'map-screen', closeable: true });
  }

  drawWorldMap(canvas, world) {
    drawChart(canvas, world); const box = canvas.parentElement, me = world.playerPos; // where the chart is larger than the screen, it opens at the ship
    if (me && box.scrollWidth > box.clientWidth) { const at = chartAt(me, canvas.offsetWidth, canvas.offsetHeight); box.scrollTo(at.x - box.clientWidth / 2, at.y - box.clientHeight / 2); }
  }

  settingsScreen(settings) {
    const s = settings.data;
    const slider = (id, label, value) => `<label class="field"><span>${label} <em id="${id}-val">${Math.round(value * 100)}%</em></span><input type="range" min="0" max="1" step="0.05" value="${value}" data-input="${id}" /></label>`;
    return this.showScreen(`
      ${this.panelHeader('Settings', 'Accessibility, difficulty, controls and audio.')}
      <div class="settings-grid">
        <div>
          <h3>Simulation</h3>
          <label class="field"><span>Difficulty</span><select data-input="difficulty">${['easy', 'normal', 'hard'].map((d) => `<option value="${d}" ${s.difficulty === d ? 'selected' : ''}>${d === 'easy' ? 'Merchant' : d === 'normal' ? 'Captain' : 'Dread Pirate'}</option>`).join('')}</select></label>
          <label class="field"><span>Language</span><select data-input="locale">${Object.entries(LOCALES).map(([l, v]) => `<option value="${l}" translate="no" ${s.locale === l ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>
          <h3>Accessibility</h3>
          <label class="field"><span>Colourblind palette</span><select data-input="colorblind">${[['off', 'Off'], ['protan', 'Red-weak (protan)'], ['deutan', 'Green-weak (deutan)'], ['tritan', 'Blue-weak (tritan)']].map(([c, n]) => `<option value="${c}" ${s.colorblind === c ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" data-input="subtitles" ${s.subtitles ? 'checked' : ''}/> Subtitles</label>
          <label class="check"><input type="checkbox" data-input="reduceMotion" ${s.reduceMotion ? 'checked' : ''}/> Reduce motion</label>
          <label class="check"><input type="checkbox" data-input="screenReader" ${s.screenReader ? 'checked' : ''}/> Screen-reader friendly menus</label>
          <label class="check"><input type="checkbox" data-input="showFps" ${s.showFps ? 'checked' : ''}/> Show FPS</label>
          <label class="check"><input type="checkbox" data-input="showTutorial" ${s.showTutorial !== false ? 'checked' : ''}/> Lessons for a new captain</label>
        </div>
        <div>
          <h3>Audio</h3>
          ${slider('musicVolume', 'Music', s.musicVolume)}
          ${slider('sfxVolume', 'Effects', s.sfxVolume)}
          ${slider('ambientVolume', 'Ambience', s.ambientVolume)}
          <h3>Quality</h3>
          <label class="field"><span>Graphics</span><select data-input="quality">${['Auto', 'Low', 'Medium', 'High'].map((n) => { const q = n.toLowerCase(); return `<option value="${q}" ${s.quality === q ? 'selected' : ''}>${n}</option>`; }).join('')}</select></label>
          <label class="check"><input type="checkbox" data-input="invertY" ${s.invertY ? 'checked' : ''}/> Invert look Y</label>
          <h3>Controls</h3>
          <p class="muted">Every key and every button of a gamepad can be changed under View all controls. On a phone or a tablet, the orders are on the glass.</p>
          <button class="btn small" data-action="open-controls">View all controls</button>
          <button class="btn small" data-action="reset-bindings">Reset bindings</button>
          ${modsHTML(s.mods)}
        </div>
      </div>
      <div class="actions"><button class="btn primary" data-action="close-settings">Done</button></div>`, { id: 'settings', className: 'settings-screen', closeable: true });
  }

  saveSlots(saves, mode = 'load') {
    this.saveMode = mode; const when = (t) => (t ? new Date(t).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '');
    const rows = saves.length ? saves.map((s) => `<div class="save-row"><div><strong>${s.captain && !String(s.name).startsWith(s.captain) ? `<b translate="no">${esc(s.captain)}</b> · ` : ''}${esc(s.name)}</strong><span>${s.year} · ${esc(PORTS.find((p) => p.id === s.port)?.name || s.port || 'At sea')} · Fame ${Math.round(s.fame ?? 0)} · ${esc(s.ship || '')} · ${when(s.savedAt)}</span></div><div class="save-acts"><button class="btn small" data-action="${mode === 'save' ? 'save-slot' : 'load-slot'}" data-value="${s.id}">${mode === 'save' ? 'Overwrite' : 'Load'}</button><button class="btn small ghost" data-action="delete-slot" data-value="${s.id}">Delete</button></div></div>`).join('') : '<p class="muted">No saved careers yet.</p>';
    return this.showScreen(`
      ${this.panelHeader(mode === 'save' ? 'Save Career' : 'Load Career')}
      <div class="save-list">${rows}</div>
      ${mode === 'save' ? `<div class="actions"><button class="btn primary" data-action="save-new">New save</button></div>` : ''}
      <div class="actions"><button class="btn ghost" data-action="close-panel">Back</button></div>`, { id: 'saves', className: 'save-screen', closeable: true });
  }

  codexScreen(tab = 'Sailing') {
    const cats = [...new Set(CODEX.map((c) => c.category))];
    const entries = CODEX.filter((c) => c.category === tab);
    return this.showScreen(`
      ${this.panelHeader('The Codex', 'Everything a captain needs, and a few things he does not.')}
      <div class="tabs">${cats.map((c) => `<button class="tab ${c === tab ? 'active' : ''}" data-action="codex-tab" data-value="${c}">${esc(c)}</button>`).join('')}</div>
      <div class="codex-body">${entries.map((e) => `<article data-keys="${CODEX_HANDS[e.category] || 'sail'}"><h3>${esc(e.title)}</h3><p translate="no">${keyed(say(e.text))}</p></article>`).join('')}</div>
      <div class="actions"><button class="btn" data-action="close-panel">Close</button></div>`, { id: 'codex', className: 'codex-screen', closeable: true });
  }

  retirementScreen(summary, world) {
    return this.showScreen(`
      <div class="retire-wrap">
        <div class="retire-head"><div class="crest">⚓</div><h1>${esc(summary.heading || 'The Sun Sets')}</h1><p>${esc(summary.title)}</p></div>
        ${summary.epilogue ? `<p class="retire-narrative epilogue">${esc(summary.epilogue)}</p>` : ''}
        <p class="retire-narrative">${esc(summary.narrative)}</p>
        <div class="retire-stats">
          <div><span>Final fame</span><strong>${Math.round(summary.fame)} / ${FAME.max}</strong></div>
          <div><span>Age</span><strong>${summary.age}</strong></div>
          <div><span>Wealth</span><strong>${fmt(summary.wealth)}g</strong></div>
          <div><span>Rank</span><strong>#${summary.hall.rank}</strong></div>
        </div>
        <h2>Hall of Fame</h2>
        <div class="hall">${summary.hall.rows.map((r) => `<div class="hall-row ${r.you ? 'you' : ''}"><span>${esc(r.name)}</span><b>${r.fame}</b><em>${esc(r.note)}</em></div>`).join('')}</div>
        <div class="actions">
          <button class="btn primary" data-action="start-heir">Continue the Dynasty</button>
          <button class="btn" data-action="to-title">End the Tale</button>
        </div>
      </div>`, { id: 'retire', className: 'retire-screen' });
  }

  creditsScreen() {
    return this.showScreen(`
      ${this.panelHeader('Credits', 'A browser-native love letter to Sid Meier\u2019s Pirates! (2004)')}
      <div class="credits"><p>Design, code and procedural content: the Age of Gold team.</p>
      <p>Engine: <a href="./licenses/babylonjs.md" target="_blank" rel="noopener">Babylon.js</a>, under the Apache License 2.0. The game’s own code and art are under the <a href="./licenses/age-of-gold.txt" target="_blank" rel="noopener">MIT License</a>.</p>
      <p>Models, animation and scans: Quaternius, Poly Haven and MakeHuman. Recorded sound: the contributors of OpenGameArt. All of it is given to the public domain under CC0 1.0. <a href="./licenses/credits.md" target="_blank" rel="noopener">Every source, by name</a> · <a href="./audio/CREDITS.md" target="_blank" rel="noopener">Every sound, by name</a></p>
      <p>How people walk and stand: <a href="https://zenodo.org/records/8127870" target="_blank" rel="noopener" translate="no">The 100STYLE Dataset, Ian Mason</a>, under the Creative Commons Attribution 4.0 licence, changed to fit the game.</p>
      <p>Music: traditional airs, and new tunes written for this game.</p>
      <p>Historical inspiration: the buccaneers, privateers and merchants of the seventeenth-century Caribbean. Any resemblance between the Marquis de Montalban and a real person is a libel he richly deserves.</p>
      <p class="muted" id="game-version">Age of Gold <span translate="no">${version}</span></p></div>
      <div class="actions"><button class="btn" data-action="close-panel">Back</button></div>`, { id: 'credits', className: 'credits-screen', closeable: true });
  }

  dialogue({ speaker, text, choices = [], portrait = null }) {
    this.dialogueEl.classList.remove('hidden');
    this.dialogueEl.innerHTML = `<div class="dlg-box">
      ${portrait ? `<div class="dlg-portrait">${portrait}</div>` : ''}
      <div class="dlg-speaker">${esc(speaker)}</div>
      <p class="dlg-text">${esc(text)}</p>
      <div class="dlg-choices">${choices.map((c, i) => `<button data-action="dialogue-choice" data-value="${i}">${esc(c.text || c)}</button>`).join('')}</div>
    </div>`;
  }
  hideDialogue() { this.dialogueEl.classList.add('hidden'); this.dialogueEl.innerHTML = ''; }

  clearModeHud() { if (this._fieldNodes?.size) { for (const n of this._fieldNodes.values()) n.remove(); this._fieldNodes.clear(); } this.modeHud.classList.add('hidden'); this.modeHud.innerHTML = ''; this._danceLanes = null; this._danceNoteNodes = null; }
  setScreenVisible(v) { this.hud.style.opacity = v ? '1' : '0'; }
}

const NATION_FLAG_LOCAL = { England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#777', Native: '#5f8a4c' };

export { NATION_FLAG_LOCAL, esc };
