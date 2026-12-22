import './style.css';
import { containsProfanity, sanitizePlayerName, censorProfanity } from './profanity';
import { SoundEngine } from './audio';
import { NeonHockeyGame } from './game';
import { NetClient, type OnlinePlayer, type PublicRoom, type PublicTournament, type RoomState, type TournamentState } from './net';
import type { AiDifficulty, ArenaTheme, GameConfig, GameMode } from './types';

const app = document.getElementById('app')!;
app.innerHTML = `
  <div class="game-shell">
    <div class="scoreboard-bar">
      <span class="score-p1" id="label-p1" style="border-bottom:2px solid #22d3ee;padding-bottom:2px;">PLAYER 1</span>
      <span class="score-digits" id="score-digits">[ 00 - 00 ]</span>
      <span class="score-p2" id="label-p2" style="border-bottom:2px solid #f472b6;padding-bottom:2px;">AI BOT</span>
      <span class="match-timer" id="match-timer">02:00</span>
    </div>

    <div class="top-controls" style="gap:6px;right:12px;">
      <button type="button" class="icon-btn" id="btn-mute" title="Ses">🔊</button>
      <button type="button" class="icon-btn" id="btn-music" title="Müzik">🎵</button>
      <button type="button" class="icon-btn" id="btn-fullscreen" title="Tam Ekran">⛶</button>
      <button type="button" class="icon-btn" id="btn-pause" title="Duraklat">⏸</button>
    </div>

    <canvas id="arena"></canvas>
    <div id="announcer-banner" class="hidden" style="display:none;position:fixed;top:64px;left:50%;transform:translateX(-50%);padding:6px 18px;border-radius:999px;background:rgba(15,23,42,0.88);border:1px solid #fbbf24;color:#fbbf24;font-weight:900;font-size:14px;letter-spacing:1px;z-index:40;pointer-events:none;box-shadow:0 0 18px rgba(251,191,36,0.4);"></div>

    <!-- Ana Menü / Çevrimiçi Lobi -->
    <div class="overlay" id="lobby-overlay">
      <div class="modal-card" style="width:min(1040px,96vw);max-height:92vh;overflow:hidden;display:flex;flex-direction:column;gap:12px;">
        <!-- 1. Tek Satır Üst Navigasyon -->
        <div id="lobby-global-topbar" style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(255,255,255,0.1);padding-bottom:10px;gap:10px;flex-wrap:wrap;">
          <div class="modal-title" style="font-size:20px;letter-spacing:1.5px;text-shadow:0 0 14px rgba(34,211,238,0.75);">⚡ <span style="color:#22d3ee;">VOLT</span><span style="color:#f472b6;">STRIKE</span> <span style="font-size:11px;color:#4ade80;text-shadow:none;">v1.1</span></div>
          <div class="btn-row" id="main-nav-group" style="gap:6px;">
            <button type="button" class="seg-btn active" data-nav="play" style="padding:6px 14px;font-size:12px;">Oyna</button>
            <button type="button" class="seg-btn" data-nav="rooms" style="padding:6px 14px;font-size:12px;">Odalar</button>
            <button type="button" class="seg-btn" data-nav="tournaments" style="padding:6px 14px;font-size:12px;">Turnuva</button>
            <button type="button" class="seg-btn" data-nav="league" style="padding:6px 14px;font-size:12px;">Lig</button>
            <button type="button" class="seg-btn" data-nav="profile" style="padding:6px 14px;font-size:12px;">Profil</button>
          </div>
          <div style="display:flex;gap:10px;align-items:center;">
            <span id="nav-avatar-badge" style="font-size:15px;" title="Oyuncu Simgesi">${localStorage.getItem('neon_avatar') || '⚡'}</span>
            <input id="pilot-name" maxlength="16" placeholder="İsim Giriniz..." value="${localStorage.getItem('neon_pilot') || ''}" style="width:120px;padding:5px 8px;border-radius:8px;background:#0f172a;border:1px solid rgba(255,255,255,0.18);color:#fff;font-size:12px;" />
            <span id="nav-player-summary" style="font-size:11px;color:#00f0ff;font-weight:800;white-space:nowrap;">Sv.${Math.max(1, Math.floor(Number(localStorage.getItem('neon_wins') || 0) / 3) + 1)} • ${Number(localStorage.getItem('neon_vc') || 0)} VC • ${Number(localStorage.getItem('neon_elo') || 1000)} MMR</span>
            <span id="online-count" style="font-size:11px;color:#4ade80;font-weight:700;">0 Çevrimiçi</span>
            <div id="net-ping" style="font-size:11px;color:#94a3b8;">Bağlanıyor...</div>
            <button type="button" class="icon-btn" id="btn-nav-mute" title="Ses Kapat/Aç" style="padding:4px 10px;font-size:13px;">🔊</button>
          </div>
        </div>

        <!-- 2. OYNA ANA EKRANI (3 Kolonlu Yapı + Saydam Arka Planlı Arena) -->
        <div id="lobby-main-grid" style="display:flex;flex-direction:column;justify-content:flex-start;align-items:center;padding:32px 16px 24px;background-color:#070b18;background-image:linear-gradient(rgba(0,240,255,0.035) 1px,transparent 1px),linear-gradient(90deg,rgba(0,240,255,0.035) 1px,transparent 1px),radial-gradient(circle at 20% 25%,rgba(0,240,255,0.08),transparent 45%),radial-gradient(circle at 80% 75%,rgba(255,0,168,0.06),transparent 45%);background-size:36px 36px,36px 36px,100% 100%,100% 100%;border-radius:16px;">
          <div style="width:100%;max-width:940px;display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:20px;align-items:stretch;">
            <!-- Sol Kolon: Profil & Durum -->
            <div style="height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;justify-content:space-between;padding:20px;border-radius:16px;background:rgba(12,18,34,0.88);border:1px solid rgba(0,240,255,0.2);box-shadow:0 0 24px rgba(0,240,255,0.06);">
              <div style="display:flex;flex-direction:column;gap:8px;">
                <span style="font-size:11px;font-weight:800;color:#00f0ff;text-transform:uppercase;letter-spacing:0.8px;">Oyuncu Kimliği</span>
                <div style="display:flex;justify-content:space-between;align-items:baseline;">
                  <span id="lobby-identity-name" style="font-size:18px;font-weight:900;color:#f8fafc;">${localStorage.getItem('neon_pilot') || 'İsim Giriniz...'}</span>
                  <span id="lobby-identity-meta" style="font-size:13px;font-weight:800;color:#00f0ff;">Sv. 1 • 1000 MMR</span>
                </div>
                <div style="height:6px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden;"><div id="lobby-identity-bar" style="height:100%;width:0%;background:linear-gradient(90deg,#00f0ff,#ff00a8);transition:width 0.3s ease;"></div></div>
              </div>

              <div id="lobby-daily-quest-box" style="display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:12px;background:rgba(7,11,24,0.7);border:1px solid rgba(255,255,255,0.06);"></div>

              <div style="display:flex;justify-content:space-between;align-items:center;padding:12px;border-radius:12px;background:rgba(7,11,24,0.7);border:1px solid rgba(255,255,255,0.06);">
                <span style="font-size:12px;font-weight:700;color:#cbd5e1;">🏆 En Yüksek Şut Hızı</span>
                <b id="strip-max-kmh" style="font-size:16px;font-weight:900;color:#f8fafc;">${Number(localStorage.getItem('neon_max_kmh') || 0)} KM/S</b>
              </div>

              <div id="lobby-league-tier-box" style="display:flex;justify-content:space-between;align-items:center;padding:12px;border-radius:12px;background:rgba(7,11,24,0.7);border:1px solid rgba(0,240,255,0.16);">
                <div style="display:flex;flex-direction:column;gap:2px;">
                  <span style="font-size:10px;font-weight:800;color:#94a3b8;text-transform:uppercase;letter-spacing:0.6px;">Lig Kademesi</span>
                  <span id="lobby-league-tier-name" style="font-size:14px;font-weight:900;color:#f8fafc;">🥉 Amatör Lig</span>
                </div>
                <span id="lobby-league-next" style="font-size:11px;font-weight:700;color:#00f0ff;">Sonraki Lige: 100 MMR</span>
              </div>
            </div>

            <!-- Sağ Kolon: Oyun Başlatma Merkezi -->
            <div style="display:flex;flex-direction:column;gap:14px;padding:20px;border-radius:16px;background:rgba(12,18,34,0.88);border:1px solid rgba(0,240,255,0.22);box-shadow:0 0 28px rgba(0,240,255,0.08);">
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;">
                <button type="button" class="primary-btn" id="btn-start" style="width:100%;padding:12px 14px;border-radius:12px;background:#00f0ff;color:#020617;border:none;box-shadow:0 0 20px rgba(0,240,255,0.4);display:flex;flex-direction:column;align-items:center;gap:2px;">
                  <span style="font-size:15px;font-weight:900;letter-spacing:0.6px;">🏆 DERECELİ MAÇ</span>
                  <span style="font-size:10px;font-weight:700;opacity:0.8;">Ligde Yüksel • MMR</span>
                </button>
                <button type="button" class="secondary-btn" id="btn-quick-casual" style="width:100%;padding:12px 14px;border-radius:12px;background:rgba(7,11,24,0.9);color:#00f0ff;border:1px solid rgba(0,240,255,0.55);display:flex;flex-direction:column;align-items:center;gap:2px;">
                  <span style="font-size:15px;font-weight:900;letter-spacing:0.6px;">⚡ HIZLI MAÇ</span>
                  <span style="font-size:10px;font-weight:700;color:#94a3b8;">MMR Etkilemez • Isınma</span>
                </button>
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <button type="button" class="secondary-btn" id="btn-create-online" style="padding:10px;border-color:rgba(0,240,255,0.45);color:#00f0ff;background:rgba(7,11,24,0.85);display:flex;flex-direction:column;align-items:center;gap:2px;">
                  <span style="font-size:12px;font-weight:800;white-space:nowrap;">👥 Arkadaşla Oyna</span>
                  <span style="font-size:10px;color:#94a3b8;">Oda Kur / Katıl</span>
                </button>
                <button type="button" class="secondary-btn" id="btn-arena-settings" style="padding:10px;font-size:12px;font-weight:800;white-space:nowrap;border-color:rgba(255,255,255,0.18);color:#e2e8f0;background:rgba(7,11,24,0.85);">⚙️ Arena Ayarları</button>
              </div>

              <div style="display:flex;gap:8px;align-items:center;">
                <input id="join-code-input" maxlength="6" placeholder="KOD" style="flex:1;padding:10px 12px;border-radius:10px;background:#070b18;border:1px solid rgba(255,255,255,0.14);color:#fff;text-transform:uppercase;font-size:13px;letter-spacing:1px;" />
                <button type="button" class="secondary-btn" id="btn-join-code" style="padding:10px 16px;font-size:12px;font-weight:800;color:#00f0ff;border-color:rgba(0,240,255,0.4);background:rgba(7,11,24,0.9);">Katıl</button>
              </div>

              <div style="display:flex;flex-direction:column;gap:8px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.08);">
                <span style="font-size:11px;font-weight:800;color:#94a3b8;text-transform:uppercase;">Saha Arenası</span>
                <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px;">
                  <button type="button" class="seg-btn" data-lobby-theme="cyber" style="height:50px;padding:4px;font-size:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;background:#070b18;"><svg width="32" height="18" viewBox="0 0 36 20"><rect width="36" height="20" rx="3" fill="#090d16" stroke="#00f0ff" stroke-width="1"/><line x1="18" y1="1" x2="18" y2="19" stroke="#00f0ff" stroke-opacity="0.5"/><rect x="1" y="5" width="2" height="10" fill="#00f0ff"/><rect x="33" y="5" width="2" height="10" fill="#ff00a8"/></svg>Koyu</button>
                  <button type="button" class="seg-btn" data-lobby-theme="ice" style="height:50px;padding:4px;font-size:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;background:#070b18;"><svg width="32" height="18" viewBox="0 0 36 20"><rect width="36" height="20" rx="3" fill="#b2dff9" stroke="#0f172a" stroke-opacity="0.4" stroke-width="1"/><line x1="18" y1="1" x2="18" y2="19" stroke="#0f172a" stroke-opacity="0.35"/><rect x="1" y="5" width="2" height="10" fill="#0284c7"/><rect x="33" y="5" width="2" height="10" fill="#db2777"/></svg>Buz</button>
                  <button type="button" class="seg-btn" data-lobby-theme="lava" style="height:50px;padding:4px;font-size:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;background:#070b18;"><svg width="32" height="18" viewBox="0 0 36 20"><rect width="36" height="20" rx="3" fill="#450a0a" stroke="#f97316" stroke-width="1"/><line x1="18" y1="1" x2="18" y2="19" stroke="#f97316" stroke-opacity="0.5"/><rect x="1" y="5" width="2" height="10" fill="#00f0ff"/><rect x="33" y="5" width="2" height="10" fill="#f97316"/></svg>Lav</button>
                  <button type="button" class="seg-btn" data-lobby-theme="emerald" style="height:50px;padding:4px;font-size:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;background:#070b18;"><svg width="32" height="18" viewBox="0 0 36 20"><rect width="36" height="20" rx="3" fill="#022c22" stroke="#10b981" stroke-width="1"/><line x1="18" y1="1" x2="18" y2="19" stroke="#10b981" stroke-opacity="0.5"/><rect x="1" y="5" width="2" height="10" fill="#10b981"/><rect x="33" y="5" width="2" height="10" fill="#ff00a8"/></svg>Zümrüt</button>
                  <button type="button" class="seg-btn" data-lobby-theme="carbon" style="height:50px;padding:4px;font-size:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;background:#070b18;"><svg width="32" height="18" viewBox="0 0 36 20"><rect width="36" height="20" rx="3" fill="#18181b" stroke="#a1a1aa" stroke-width="1"/><line x1="18" y1="1" x2="18" y2="19" stroke="#a1a1aa" stroke-opacity="0.45"/><rect x="1" y="5" width="2" height="10" fill="#00f0ff"/><rect x="33" y="5" width="2" height="10" fill="#ff00a8"/></svg>Karbon</button>
                </div>
              </div>
            </div>
          </div>
          <div id="lobby-live-matches" style="display:none;width:100%;max-width:940px;margin-top:12px;padding:12px 16px;border-radius:14px;background:rgba(12,18,34,0.88);border:1px solid rgba(244,114,182,0.28);flex-direction:column;gap:8px;box-sizing:border-box;"></div>
          <div id="lobby-weekly-top3" style="width:100%;max-width:940px;margin-top:12px;padding:14px 16px;border-radius:14px;background:rgba(12,18,34,0.88);border:1px solid rgba(0,240,255,0.18);display:flex;flex-direction:column;gap:10px;box-sizing:border-box;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="font-size:11px;font-weight:800;color:#00f0ff;text-transform:uppercase;letter-spacing:0.6px;">🏅 Canlı Sıralama (Haftalık)</span>
              <span style="font-size:11px;color:#64748b;">Katılmak için Dereceli Maç oyna!</span>
            </div>
            <div id="lobby-weekly-top3-list" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;"></div>
          </div>
        </div>

        <!-- Odalar & Çevrimiçi Oyuncular Tam Ekran Sekmesi -->
        <div id="nav-rooms-view" class="hidden" style="display:none;flex-direction:column;gap:16px;width:100%;max-width:1040px;margin:16px auto 0;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:12px 16px;border-radius:14px;background:rgba(12,18,34,0.88);border:1px solid rgba(0,240,255,0.18);">
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <button type="button" class="primary-btn" onclick="document.getElementById('btn-create-online')?.click()" style="padding:10px 18px;font-size:13px;font-weight:900;background:#00f0ff;color:#020617;border:none;border-radius:10px;">+ Oda Oluştur</button>
              <button type="button" class="secondary-btn" id="btn-quick-join-room" style="padding:10px 14px;font-size:12px;font-weight:800;color:#fbbf24;border-color:rgba(251,191,36,0.45);background:rgba(7,11,24,0.85);">⚡ Hızlı Katıl</button>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="rooms-join-code-input" maxlength="6" placeholder="ODA KODU" style="width:120px;padding:9px 12px;border-radius:10px;background:#070b18;border:1px solid rgba(255,255,255,0.14);color:#fff;text-transform:uppercase;font-size:12px;letter-spacing:1px;" />
              <button type="button" class="secondary-btn" onclick="const v=(document.getElementById('rooms-join-code-input') as HTMLInputElement)?.value?.trim().toUpperCase();if(v){const j=document.getElementById('join-code-input') as HTMLInputElement;if(j)j.value=v;document.getElementById('btn-join-code')?.click();}" style="padding:9px 14px;font-size:12px;font-weight:800;color:#00f0ff;border-color:rgba(0,240,255,0.4);">Katıl</button>
            </div>
          </div>

          <div class="rooms-2col-grid">
            <div style="display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:16px;background:rgba(12,18,34,0.88);border:1px solid rgba(0,240,255,0.2);">
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="font-size:13px;font-weight:900;color:#f8fafc;letter-spacing:0.6px;">AÇIK ODALAR</span>
                  <span id="rooms-count-badge" style="padding:2px 8px;border-radius:999px;background:rgba(0,240,255,0.15);color:#00f0ff;font-size:11px;font-weight:800;">0</span>
                </div>
                <div class="btn-row" id="room-filter-group">
                  <button type="button" class="seg-btn active" data-filter="all" style="padding:4px 10px;font-size:11px;">Tümü</button>
                  <button type="button" class="seg-btn" data-filter="waiting" style="padding:4px 10px;font-size:11px;">Bekliyor</button>
                  <button type="button" class="seg-btn" data-filter="playing" style="padding:4px 10px;font-size:11px;">Oynanıyor</button>
                </div>
              </div>
              <div id="online-rooms-list" style="flex:1;display:flex;flex-direction:column;gap:8px;max-height:320px;overflow-y:auto;"></div>
            </div>

            <div style="display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:16px;background:rgba(12,18,34,0.88);border:1px solid rgba(255,255,255,0.1);">
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="font-size:13px;font-weight:900;color:#f8fafc;letter-spacing:0.6px;">ÇEVRİMİÇİ OYUNCULAR</span>
                <span id="players-count-badge" style="padding:2px 8px;border-radius:999px;background:rgba(74,222,128,0.15);color:#4ade80;font-size:11px;font-weight:800;">0</span>
              </div>
              <div id="online-players-list" style="flex:1;display:flex;flex-direction:column;gap:6px;max-height:320px;overflow-y:auto;"></div>
            </div>
          </div>

          <div style="margin-top:24px;text-align:center;font-size:12px;color:#64748b;">İpucu: Bir oda kodunu paylaşarak arkadaşını anında maça davet edebilirsin.</div>
        </div>

        <!-- Turnuva Tam Ekran Sekmesi -->
        <div id="nav-tournaments-view" class="hidden" style="display:none;flex-direction:column;gap:14px;width:100%;max-width:980px;margin:12px auto 0;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px 14px;border-radius:12px;background:rgba(12,18,34,0.88);border:1px solid rgba(0,240,255,0.2);">
            <input id="tourn-create-name" maxlength="24" placeholder="Turnuva Adı" style="flex:1;min-width:150px;padding:8px 10px;border-radius:8px;background:#070b18;border:1px solid rgba(255,255,255,0.14);color:#fff;font-size:12px;" />
            <select id="tourn-create-size" style="padding:8px 10px;border-radius:8px;background:#070b18;border:1px solid rgba(255,255,255,0.14);color:#fff;font-size:12px;">
              <option value="4">4 Kişi</option>
              <option value="8">8 Kişi</option>
            </select>
            <button type="button" class="primary-btn" id="btn-create-tournament" style="padding:8px 16px;font-size:12px;font-weight:900;background:#00f0ff;color:#020617;border:none;border-radius:8px;">+ Turnuva Oluştur</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;">
            <div id="online-tournaments-list" style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow-y:auto;"></div>
            <div id="online-standings-list" style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow-y:auto;"></div>
          </div>
        </div>

        <!-- Lig Tam Ekran Sekmesi -->
        <div id="nav-league-view" class="hidden" style="display:none;flex-direction:column;gap:14px;width:100%;max-width:940px;margin:12px auto 0;"></div>

        <!-- Geliştir & Profil Sekmeleri -->
        <div id="ltab-upgrade" class="hidden" style="display:none;flex-direction:column;gap:8px;background:rgba(15,23,42,0.7);padding:14px;border-radius:12px;font-size:12px;"></div>
        <div id="ltab-profile" class="hidden" style="display:none;flex-direction:column;gap:8px;background:rgba(15,23,42,0.7);padding:14px;border-radius:12px;font-size:12px;">
          <div id="profile-stats"></div>
          <div id="trail-group" class="btn-row"></div>
          <div id="daily-quests"></div>
        </div>

        <!-- Arena & Görünüm Ayarları Modalı -->
        <div id="arena-settings-modal" class="hidden" style="display:none;position:fixed;inset:0;background:rgba(6,10,20,0.92);z-index:1200 !important;align-items:center;justify-content:center;">
          <div class="modal-card" style="max-width:780px;width:92%;max-height:82vh;overflow-y:auto;background:#0b1120 !important;border:1px solid rgba(56,189,248,0.28);padding:18px 22px;border-radius:16px;gap:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <div class="modal-title" style="font-size:15px;">⚙️ Arena & Görünüm Ayarları</div>
              <button type="button" class="secondary-btn" id="btn-close-settings" style="padding:4px 10px;">✕</button>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;align-items:start;">
              <div style="display:flex;flex-direction:column;gap:6px;">
                <div style="font-size:10px;font-weight:800;color:#00f0ff;text-transform:uppercase;letter-spacing:0.8px;">Oyun Ayarları</div>
                <div>
                  <div class="field-label">Maç Süresi</div>
                  <div class="btn-row" id="arena-duration-group">
                    <button type="button" class="seg-btn" data-dur="60">1 dk</button>
                    <button type="button" class="seg-btn active" data-dur="120">2 dk</button>
                    <button type="button" class="seg-btn" data-dur="180">3 dk</button>
                  </div>
                </div>
                <div>
                  <div class="field-label">Hedef Gol</div>
                  <div class="btn-row" id="arena-goal-group">
                    <button type="button" class="seg-btn" data-goal="5">5</button>
                    <button type="button" class="seg-btn active" data-goal="7">7</button>
                    <button type="button" class="seg-btn" data-goal="10">10</button>
                    <button type="button" class="seg-btn" data-goal="999">∞</button>
                  </div>
                </div>
                <div>
                  <div class="field-label">Kontrol Tarafı</div>
                  <div class="btn-row" id="arena-side-group">
                    <button type="button" class="seg-btn active" data-side="left">Sol Kale</button>
                    <button type="button" class="seg-btn" data-side="right">Sağ Kale</button>
                  </div>
                </div>
                <div>
                  <div class="field-label">Kontrol Tipi</div>
                  <div class="btn-row" id="arena-ctrl-group">
                    <button type="button" class="seg-btn active" data-ctrl="pointer">Fare / Dokunmatik</button>
                    <button type="button" class="seg-btn" data-ctrl="keyboard">Klavye (WASD)</button>
                  </div>
                </div>
                <div id="ai-diff-wrap">
                  <div class="field-label">AI Zorluk</div>
                  <div class="btn-row" id="diff-group">
                    <button type="button" class="seg-btn" data-diff="easy">Kolay</button>
                    <button type="button" class="seg-btn active" data-diff="medium">Orta</button>
                    <button type="button" class="seg-btn" data-diff="hard">Zor</button>
                  </div>
                </div>
                <div>
                  <div class="field-label">Raket Rengi</div>
                  <div class="btn-row" id="color-group">
                    <button type="button" class="seg-btn active" data-color="#22d3ee">Cyan</button>
                    <button type="button" class="seg-btn" data-color="#f472b6">Magenta</button>
                    <button type="button" class="seg-btn" data-color="#fbbf24">Altın</button>
                    <button type="button" class="seg-btn" data-color="#4ade80">Yeşil</button>
                  </div>
                </div>
                <div>
                  <div class="field-label">Saha Teması</div>
                  <div class="btn-row" id="theme-group" style="flex-wrap:wrap;">
                    <button type="button" class="seg-btn active" data-theme="cyber">Koyu</button>
                    <button type="button" class="seg-btn" data-theme="ice">Buz</button>
                    <button type="button" class="seg-btn" data-theme="lava">Lav</button>
                    <button type="button" class="seg-btn" data-theme="emerald">Zümrüt</button>
                    <button type="button" class="seg-btn" data-theme="carbon">Karbon</button>
                  </div>
                </div>
                <div>
                  <div class="field-label">Ses</div>
                  <div style="display:flex;gap:14px;font-size:12px;color:#cbd5e1;">
                    <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="set-sfx" checked /> 🔊 Ses Efektleri</label>
                    <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="set-bgm" /> 🎵 Müzik</label>
                  </div>
                </div>
              </div>
              <div style="display:flex;flex-direction:column;gap:6px;align-items:center;">
                <div class="field-label" style="align-self:flex-start;">Canlı Arena Önizlemesi</div>
                <canvas id="settings-arena-preview" width="420" height="236" style="width:100%;max-width:300px;height:190px;border-radius:12px;border:1px solid rgba(34,211,238,0.35);background:#020617;display:block;"></canvas>
              </div>
            </div>
            <button type="button" class="primary-btn" id="btn-save-settings" style="width:100%;padding:11px;font-size:13px;font-weight:900;background:#00f0ff;color:#020617;border:none;border-radius:10px;box-shadow:0 0 18px rgba(0,240,255,0.35);">💾 Ayarları Kaydet</button>
          </div>
        </div>

        <!-- Oda İçi Bekleme Ekranı (3 Sütunlu Sade E-Spor Düzeni) -->
        <div id="waiting-room-view" class="hidden" style="display:none;flex-direction:column;gap:14px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:8px 12px;border-radius:10px;background:rgba(15,23,42,0.85);border:1px solid rgba(255,255,255,0.08);">
            <div style="display:flex;align-items:center;gap:10px;">
              <button type="button" class="secondary-btn" id="btn-leave-online" style="padding:5px 10px;font-size:12px;">← Çık</button>
              <span id="online-room-name" style="font-size:13px;font-weight:800;color:#f8fafc;">Oda</span>
            </div>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              <span id="btn-copy-code" title="Kodu Kopyala" style="cursor:pointer;font-weight:900;font-size:14px;padding:4px 10px;background:#020617;border-radius:8px;border:1px solid rgba(34,211,238,0.45);color:#22d3ee;">#<span id="online-room-code">------</span></span>
              <button type="button" class="secondary-btn" id="btn-copy-invite" style="padding:5px 10px;font-size:12px;border-color:rgba(34,211,238,0.35);color:#22d3ee;">🔗 Davet Linkini Kopyala</button>
              <button type="button" class="secondary-btn" onclick="document.getElementById('btn-mute')?.click()" style="padding:5px 8px;font-size:12px;" title="Ses">🔊</button>
            </div>
          </div>

          <div class="waiting-room-3col">
            <!-- Sütun 1: Takım A -->
            <div style="padding:14px;border-radius:12px;background:rgba(15,23,42,0.85);border:1px solid rgba(34,211,238,0.22);display:flex;flex-direction:column;justify-content:space-between;gap:8px;min-height:190px;">
              <div style="font-size:11px;font-weight:800;color:#22d3ee;text-transform:uppercase;">Takım A</div>
              <div id="online-slot-p1" style="flex:1;display:flex;flex-direction:column;gap:6px;"></div>
              <button type="button" class="secondary-btn" style="font-size:11px;padding:5px 8px;opacity:0.8;">Bu Takımdasın</button>
            </div>

            <!-- Sütun 2: Takım B -->
            <div style="padding:14px;border-radius:12px;background:rgba(15,23,42,0.85);border:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;justify-content:space-between;gap:8px;min-height:190px;">
              <div style="font-size:11px;font-weight:800;color:#cbd5e1;text-transform:uppercase;">Takım B</div>
              <div id="online-slot-p2" style="flex:1;display:flex;flex-direction:column;gap:6px;"></div>
              <button type="button" class="secondary-btn" id="btn-switch-team" style="font-size:11px;padding:5px 8px;">Takım Değiştir</button>
            </div>

            <!-- Sütun 3: Sohbet -->
            <div style="padding:14px;border-radius:12px;background:rgba(15,23,42,0.85);border:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;gap:6px;min-height:190px;">
              <div style="font-size:11px;font-weight:800;color:#cbd5e1;text-transform:uppercase;">Sohbet</div>
              <div id="online-chat-log" style="flex:1;height:130px;overflow-y:auto;background:#020617;padding:8px;border-radius:8px;font-size:11px;"></div>
              <div style="display:flex;gap:4px;">
                <input id="online-chat-input" placeholder="Mesaj yaz..." style="flex:1;min-width:0;padding:6px 8px;border-radius:6px;background:#020617;border:1px solid rgba(255,255,255,0.14);color:#fff;font-size:11px;" />
                <button type="button" class="secondary-btn" id="btn-send-online-chat" style="padding:6px 10px;font-size:11px;">Gönder</button>
              </div>
            </div>
          </div>

          <div id="online-slots" style="display:none;"></div>

          <!-- Alt Tek Satır Maç Ayarları & Başlat Çubuğu -->
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;background:rgba(15,23,42,0.88);border:1px solid rgba(255,255,255,0.08);font-size:11px;">
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
              <div style="display:flex;align-items:center;gap:4px;"><span style="color:#94a3b8;">Süre:</span><button type="button" class="seg-btn" data-room-dur="60" style="padding:3px 7px;font-size:11px;">1 dk</button><button type="button" class="seg-btn active" data-room-dur="120" style="padding:3px 7px;font-size:11px;">2 dk</button><button type="button" class="seg-btn" data-room-dur="180" style="padding:3px 7px;font-size:11px;">3 dk</button></div>
              <div style="display:flex;align-items:center;gap:4px;"><span style="color:#94a3b8;">Gol:</span><button type="button" class="seg-btn" data-room-goal="5" style="padding:3px 7px;font-size:11px;">5</button><button type="button" class="seg-btn active" data-room-goal="7" style="padding:3px 7px;font-size:11px;">7</button><button type="button" class="seg-btn" data-room-goal="10" style="padding:3px 7px;font-size:11px;">10</button><button type="button" class="seg-btn" data-room-goal="99" style="padding:3px 7px;font-size:11px;">∞</button></div>
              <div style="display:flex;align-items:center;gap:4px;"><span style="color:#94a3b8;">Saha:</span><button type="button" class="seg-btn active" data-room-theme="cyber" style="padding:3px 7px;font-size:11px;">Koyu</button><button type="button" class="seg-btn" data-room-theme="ice" style="padding:3px 7px;font-size:11px;">Buz</button><button type="button" class="seg-btn" data-room-theme="emerald" style="padding:3px 7px;font-size:11px;">Zümrüt</button><button type="button" class="seg-btn" data-room-theme="carbon" style="padding:3px 7px;font-size:11px;">Karbon</button><button type="button" class="seg-btn" data-room-theme="lava" style="padding:3px 7px;font-size:11px;">Lav</button></div>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <button type="button" class="secondary-btn" id="btn-start-online" style="padding:7px 12px;font-size:12px;">AI ile Başlat</button>
              <button type="button" class="primary-btn" id="btn-start-match" onclick="document.getElementById('btn-start-online')?.click()" style="padding:7px 16px;font-size:12px;font-weight:800;">Maçı Başlat</button>
            </div>
          </div>
        </div>

        <div class="controls-hint" id="controls-hint">
          🖱️ Fare veya W/A/S/D: Hareket • ⚡ Space/Sol Tık: Smash • 😊 1-4: Tepki
        </div>
      </div>
    </div>

    <!-- Duraklat Menüsü -->
    <div class="overlay hidden" id="pause-overlay" style="z-index:900;background:rgba(6,10,20,0.92);">
      <div class="modal-card" style="width:min(380px,92vw);background:#0b1120 !important;border:1px solid rgba(56,189,248,0.28);padding:20px;border-radius:16px;gap:12px;">
        <div class="modal-title" style="font-size:18px;letter-spacing:1px;">DURAKLATILDI</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;">
          <button type="button" class="secondary-btn" id="btn-pause-mute" style="font-size:11px;padding:7px;">🔊 Ses: Açık</button>
          <button type="button" class="secondary-btn" id="btn-pause-bgm" style="font-size:11px;padding:7px;">🎵 Müzik: Açık</button>
        </div>
        <button type="button" class="primary-btn" id="btn-resume" style="width:100%;padding:11px;font-size:14px;font-weight:900;background:#00f0ff;color:#020617;border:none;border-radius:10px;">Devam Et</button>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;">
          <button type="button" class="secondary-btn" id="btn-restart-pause" style="padding:9px;font-size:12px;">Yeniden Başlat</button>
          <button type="button" class="secondary-btn" id="btn-lobby-pause" style="padding:9px;font-size:12px;">Ana Menü</button>
        </div>
        <button type="button" class="secondary-btn" onclick="const m=document.getElementById('arena-settings-modal');if(m){if(m.parentElement!==document.body)document.body.appendChild(m);m.classList.remove('hidden');m.style.display='flex';m.style.zIndex='1200';}" style="width:100%;padding:8px;font-size:11px;color:#cbd5e1;border-color:rgba(255,255,255,0.14);">⚙️ Görünüm Ayarları</button>
        <div style="font-size:11px;color:#94a3b8;text-align:center;margin-top:2px;">WASD/Fare: Hareket • Space/Sol Tık: Dash • 1-6: Tepki</div>
      </div>
    </div>

    <!-- Bitiş Ekranı -->
    <div class="overlay hidden" id="finish-overlay">
      <div class="modal-card">
        <div class="modal-title" id="finish-winner">MAÇ SONUCU</div>
        <div style="text-align:center;font-size:22px;font-weight:800;color:#fbbf24;" id="finish-score">07 - 04</div>
        <div id="finish-analysis" style="font-size:11px;color:#cbd5e1;background:rgba(15,23,42,0.75);padding:8px 10px;border-radius:8px;display:grid;grid-template-columns:1fr 1fr;gap:4px;"></div>
        <canvas id="shot-heatmap" width="240" height="100" style="width:100%;height:90px;border-radius:8px;background:#050814;border:1px solid rgba(34,211,238,0.25);"></canvas>
        <div id="ai-coach-tip" style="font-size:11px;color:#4ade80;text-align:center;font-weight:700;"></div>
        <div id="finish-h2h-strip" style="display:none;font-size:11px;color:#fbbf24;background:rgba(251,191,36,0.12);border:1px solid rgba(251,191,36,0.35);padding:5px 10px;border-radius:8px;text-align:center;font-weight:800;"></div>
        <button type="button" class="primary-btn" id="btn-rematch">⚡ Rövanş</button>
        <button type="button" class="secondary-btn" id="btn-lobby-finish">Lobiye Dön</button>
      </div>
    </div>

    <div id="online-comm-bar" class="hidden" style="position:fixed;right:12px;bottom:12px;z-index:45;display:none;align-items:center;gap:6px;background:rgba(15,23,42,0.9);border:1px solid rgba(56,189,248,0.35);padding:6px 10px;border-radius:12px;">
      <button type="button" id="btn-mic-toggle" class="secondary-btn" style="padding:4px 8px;font-size:11px;">🎙️ Kapalı</button>
      <input id="match-chat-input" placeholder="Mesaj..." style="width:110px;padding:4px 6px;border-radius:6px;background:#020617;color:#fff;border:1px solid rgba(255,255,255,0.15);font-size:11px;" />
      <button type="button" id="btn-match-chat-send" class="primary-btn" style="padding:4px 8px;font-size:11px;">Gönder</button>
    </div>

    <div id="rotate-overlay">
      <div style="font-size:36px;">📱↻</div>
      <div>En iyi deneyim için telefonu yatay çevirin</div>
    </div>

    <div class="overlay hidden" id="auth-overlay" style="z-index:200;">
      <div class="modal-card" style="max-width:360px;width:92vw;gap:10px;">
        <div class="modal-title">⚡ VOLTSTRIKE GİRİŞ / KAYIT</div>
        <input id="auth-username" placeholder="Kullanıcı Adı" style="padding:8px 10px;border-radius:8px;background:#020617;color:#fff;border:1px solid rgba(56,189,248,0.35);font-size:13px;" />
        <input id="auth-password" type="password" placeholder="Şifre / PIN" style="padding:8px 10px;border-radius:8px;background:#020617;color:#fff;border:1px solid rgba(56,189,248,0.35);font-size:13px;" />
        <div id="auth-error" style="font-size:11px;color:#f87171;min-height:14px;"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" class="primary-btn" id="btn-auth-login">Giriş Yap</button>
          <button type="button" class="secondary-btn" id="btn-auth-register">Kayıt Ol</button>
        </div>
      </div>
    </div>
  </div>
`;

const sound = new SoundEngine();
const canvas = document.getElementById('arena') as HTMLCanvasElement;
const scoreDigits = document.getElementById('score-digits')!;
const labelP1 = document.getElementById('label-p1')!;
const labelP2 = document.getElementById('label-p2')!;
const matchTimer = document.getElementById('match-timer')!;
const lobbyOverlay = document.getElementById('lobby-overlay')!;
const pauseOverlay = document.getElementById('pause-overlay')!;
const finishOverlay = document.getElementById('finish-overlay')!;
const finishWinner = document.getElementById('finish-winner')!;
const finishScore = document.getElementById('finish-score')!;

const config: GameConfig = {
  mode: 'ai',
  difficulty: 'medium',
  targetScore: 99,
  durationSec: 90,
  p1Color: '#22d3ee',
  theme: 'classic',
  loadout: ['freeze', 'aegis'],
  upgrades: { speed: 0, power: 0, spin: 0, recharge: 0 },
};

const game = new NeonHockeyGame(canvas, config, sound);
game.setDemoMode(true);

const fmtTime = (sec: number) => {
  const s = Math.ceil(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
};

game.onHudUpdate = (s1, s2, timeSec) => {
  scoreDigits.textContent = `[ ${String(s1).padStart(2, '0')} - ${String(s2).padStart(2, '0')} ]`;
  matchTimer.textContent = fmtTime(timeSec);
};

game.onMatchEnd = (winner, s1, s2) => {
  finishWinner.textContent = winner;
  finishScore.textContent = `${String(s1).padStart(2, '0')} - ${String(s2).padStart(2, '0')}`;
  finishOverlay.classList.remove('hidden');
  try {
    const hist = JSON.parse(localStorage.getItem('neon_history') || '[]');
    const res = s1 > s2 ? 'G' : s1 < s2 ? 'M' : 'B';
    hist.unshift({
      opp: labelP2.textContent || 'Rakip',
      score: `${s1}-${s2}`,
      res,
      kmh: currentMatchMaxKmh,
    });
    localStorage.setItem('neon_history', JSON.stringify(hist.slice(0, 10)));
    const h2h = JSON.parse(localStorage.getItem('neon_h2h') || '{}');
    const opp = labelP2.textContent || 'Rakip';
    if (!h2h[opp]) h2h[opp] = { w: 0, l: 0 };
    if (s1 > s2) h2h[opp].w++;
    else if (s2 > s1) h2h[opp].l++;
    localStorage.setItem('neon_h2h', JSON.stringify(h2h));

    const finishH2hEl = document.getElementById('finish-h2h-strip');
    if (String(config.mode).includes('online')) {
      const h2hRecords = JSON.parse(localStorage.getItem('h2hRecords') || '{}');
      const rec = h2hRecords[opp] || {
        totalMatches: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        myPoints: 0,
        oppPoints: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        lastMatches: [],
      };
      rec.totalMatches++;
      rec.goalsFor += s1;
      rec.goalsAgainst += s2;
      if (s1 > s2) {
        rec.wins++;
        rec.myPoints += 3;
      } else if (s1 < s2) {
        rec.losses++;
        rec.oppPoints += 3;
      } else {
        rec.draws++;
        rec.myPoints += 1;
        rec.oppPoints += 1;
      }
      rec.lastMatches.unshift({
        res,
        score: `${s1}-${s2}`,
        kmh: currentMatchMaxKmh,
        date: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
      });
      rec.lastMatches = rec.lastMatches.slice(0, 5);
      h2hRecords[opp] = rec;
      localStorage.setItem('h2hRecords', JSON.stringify(h2hRecords));
      if (finishH2hEl) {
        finishH2hEl.textContent = `⚔️ Rekabet Durumu: ${rec.wins}G - ${rec.losses}M (${rec.myPoints}P - ${rec.oppPoints}P)`;
        finishH2hEl.style.display = 'block';
      }
    } else if (finishH2hEl) {
      finishH2hEl.style.display = 'none';
    }
    if (s1 > s2) {
      const w = Number(localStorage.getItem('neon_wins') || 0) + 1;
      const st = Number(localStorage.getItem('neon_streak') || 0) + 1;
      localStorage.setItem('neon_wins', String(w));
      localStorage.setItem('neon_streak', String(st));
    } else if (s2 > s1) {
      const l = Number(localStorage.getItem('neon_losses') || 0) + 1;
      localStorage.setItem('neon_losses', String(l));
      localStorage.setItem('neon_streak', '0');
    }
    const prevElo = Number(localStorage.getItem('neon_elo') || 1000);
    const deltaElo = s1 > s2 ? 25 : s2 > s1 ? -15 : 0;
    const newElo = Math.max(0, prevElo + deltaElo);
    localStorage.setItem('neon_elo', String(newElo));
    const badge = newElo >= 1600 ? '👑 Volt Master' : newElo >= 1400 ? '💎 Elmas' : newElo >= 1200 ? '🥇 Altın' : newElo >= 1000 ? '🥈 Gümüş' : '🥉 Bronz';
    const eloEl = document.getElementById('ai-coach-tip');
    if (eloEl) eloEl.textContent += ` • ${badge} (${newElo} ELO, ${deltaElo >= 0 ? '+' : ''}${deltaElo})`;
    const xpGain = s1 > s2 ? 50 : 20;
    const xp = Number(localStorage.getItem('neon_xp') || 0) + xpGain;
    localStorage.setItem('neon_xp', String(xp));
    const curStreak = Number(localStorage.getItem('neon_streak') || 0);
    const vcGain = s1 > s2 ? (curStreak >= 3 ? 50 : 30) : 10;
    const vc = Number(localStorage.getItem('neon_vc') || 0) + vcGain;
    localStorage.setItem('neon_vc', String(vc));
    if (s1 > s2) {
      const iceProg = Math.min(3, Number(localStorage.getItem('neon_ice_prog') || 0) + 1);
      localStorage.setItem('neon_ice_prog', String(iceProg));
      if (iceProg >= 3) localStorage.setItem('neon_ice_trail', '1');
    }
    advanceDailyQuest('match', { won: s1 > s2, goals: s1 });
    const finishWinnerEl = document.getElementById('finish-winner');
    if (finishWinnerEl) {
      const myName = getPilot();
      const myAvatar = localStorage.getItem('neon_avatar') || '⚡';
      const oppName = net.currentRoom ? (labelP2.textContent || 'Rakip') : '🤖 AI BOT';
      finishWinnerEl.textContent = s1 > s2 ? `${myAvatar} ${myName} KAZANDI!` : s2 > s1 ? `${oppName} KAZANDI!` : '🤝 BERABERE!';
    }
    const faEl = document.getElementById('finish-analysis');
    if (faEl) {
      const iceProg = Number(localStorage.getItem('neon_ice_prog') || 0);
      faEl.innerHTML = `
        <div>⚡ +${xpGain} XP</div>
        <div><span style="display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;background:#fbbf24;color:#0f172a;font-size:9px;font-weight:900;vertical-align:middle;">V</span> +${vcGain} VC (Toplam: ${vc})</div>
        <div>🔥 Seri: ${curStreak}</div>
        <div>❄️ Buz İzi: ${iceProg}/3${iceProg >= 3 ? ' ✅' : ''}</div>
      `;
    }
    updateProfileUI();
    renderLeftPanels();
  } catch {
    // ignore storage errors
  }
};

document.querySelectorAll('#mode-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#mode-group button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    config.mode = (btn as HTMLElement).dataset.mode as GameMode;
    document.getElementById('ai-diff-wrap')!.style.display = config.mode === 'ai' ? 'block' : 'none';
    const ch = document.getElementById('controls-hint');
    if (ch) {
      ch.textContent =
        config.mode === 'local2p'
          ? 'P1: W/A/S/D + Space  |  P2: Yön Tuşları + Shift/Enter'
          : 'Fare veya W/A/S/D: Hareket • Space/Sol Tık: Smash • 1-6: Tepki';
    }
  });
});

document.querySelectorAll('#diff-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#diff-group button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    config.difficulty = (btn as HTMLElement).dataset.diff as AiDifficulty;
  });
});

document.querySelectorAll('#persona-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#persona-group button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    config.aiPersona = (btn as HTMLElement).dataset.persona as any;
  });
});

document.querySelectorAll('#target-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#target-group button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    config.targetScore = Number((btn as HTMLElement).dataset.score || 7);
  });
});

document.querySelectorAll('#color-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#color-group button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    config.p1Color = (btn as HTMLElement).dataset.color || '#22d3ee';
    const sfx = (document.getElementById('set-sfx') as HTMLInputElement).checked;
  const bgm = (document.getElementById('set-bgm') as HTMLInputElement).checked;
  sound.setMuted(!sfx);
  sound.setMusicEnabled(bgm);
  game.setP1Color(config.p1Color);
  });
});

document.querySelectorAll('#theme-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#theme-group button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    config.theme = ((btn as HTMLElement).dataset.theme as ArenaTheme) || 'classic';
    game.setTheme(config.theme);
  });
});

const musicBtn = document.getElementById('btn-music')!;
musicBtn.addEventListener('click', () => {
  sound.unlock();
  sound.setMusicEnabled(!sound.isMusicEnabled());
  musicBtn.textContent = sound.isMusicEnabled() ? '🎵 Müzik' : '🔇 Müzik';
});

document.getElementById('btn-fullscreen')!.addEventListener('click', () => {
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS && !document.fullscreenElement) {
    window.scrollTo(0, 1);
    const toast = document.createElement('div');
    toast.textContent = 'Tam ekran için: Paylaş → Ana Ekrana Ekle';
    toast.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.95);color:#38bdf8;border:1px solid #38bdf8;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:700;z-index:99999;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,0.5);';
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
    return;
  }
  if (!document.fullscreenElement) {
    void document.documentElement.requestFullscreen?.();
  } else {
    void document.exitFullscreen?.();
  }
});

type MetricKey = 'visits' | 'matchesStarted' | 'matchesCompleted' | 'rematches' | 'roomsCreated' | 'invitesCopied' | 'inviteJoins';
const trackMetric = (key: MetricKey) => {
  try {
    const raw = localStorage.getItem('neon_metrics');
    const data = raw ? JSON.parse(raw) : {};
    data[key] = (Number(data[key]) || 0) + 1;
    data.lastUpdated = new Date().toISOString();
    localStorage.setItem('neon_metrics', JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
};
trackMetric('visits');

const startMatch = () => {
  trackMetric('matchesStarted');
  if (('ontouchstart' in window || navigator.maxTouchPoints > 0) && !localStorage.getItem('neon_mobile_hint_seen')) {
    localStorage.setItem('neon_mobile_hint_seen', '1');
    const hint = document.createElement('div');
    hint.textContent = '👆 Parmağını sürükleyerek raketi kontrol et';
    hint.style.cssText = 'position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.92);color:#38bdf8;border:1px solid rgba(56,189,248,0.6);padding:8px 14px;border-radius:999px;font-size:13px;font-weight:700;z-index:9999;pointer-events:none;box-shadow:0 4px 16px rgba(0,0,0,0.45);';
    document.body.appendChild(hint);
    setTimeout(() => hint.remove(), 2500);
  }
  canvas.style.visibility = 'visible';
  sound.setGameActive(true);
  document.body.classList.add('in-match');
  sound.unlock();
  game.setDemoMode(false);
  if (!net.currentRoom) {
    const p1 = getPilot();
    const p2 = config.mode === 'ai' ? 'AI BOT' : 'Rakip';
    labelP1.textContent = p1;
    labelP2.textContent = p2;
    game.setPlayerNames(p1, p2);
  } else {
    game.setPlayerNames(labelP1.textContent || (localStorage.getItem('neon_pilot') || 'Pilot'), labelP2.textContent || 'AI BOT');
  }
  lobbyOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  finishOverlay.classList.add('hidden');
  game.resetMatch({ ...config });
};

document.getElementById('btn-start')!.addEventListener('click', () => {
  canvas.style.visibility = 'visible';
  config.mode = 'ai';
  sound.setGameActive(true);
  document.body.classList.add('in-match');
  try {
    document.documentElement.requestFullscreen?.().catch(() => {});
    (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.('landscape')?.catch(() => {});
  } catch {
    // ignore on unsupported browsers (e.g. iOS Safari)
  }
  startMatch();
});
document.getElementById('btn-rematch')!.addEventListener('click', () => {
  trackMetric('rematches');
  startMatch();
});
document.getElementById('btn-restart-pause')!.addEventListener('click', startMatch);

const togglePause = () => {
  if (!lobbyOverlay.classList.contains('hidden') || !finishOverlay.classList.contains('hidden')) return;
  const next = !game.isPaused();
  if (String(config.mode).includes('online')) {
    if (next) net.pauseMatch();
    else net.resumeMatch();
    return;
  }
  sound.setGameActive(!next);
  game.setPaused(next);
  pauseOverlay.classList.toggle('hidden', !next);
};

document.getElementById('btn-pause')!.addEventListener('click', togglePause);
document.getElementById('btn-resume')!.addEventListener('click', togglePause);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') togglePause();
});

const backToLobby = (isOpponentLeft = false) => {
  canvas.style.visibility = 'hidden';
  const wasInOnlineMatch =
    !isOpponentLeft &&
    String(config.mode).includes('online') &&
    lobbyOverlay.classList.contains('hidden') &&
    finishOverlay.classList.contains('hidden');
  if (wasInOnlineMatch) {
    const prevElo = Number(localStorage.getItem('neon_elo') || 1000);
    localStorage.setItem('neon_elo', String(Math.max(0, prevElo - 3)));
    renderLeftPanels();
    showToast('⚠️ Maçı terk ettiniz: -3 puan uygulandı');
  }
  document.body.classList.remove('in-match');
  sound.setGameActive(false);
  sound.stopAll();
  document.getElementById('announcer-banner')?.classList.add('hidden');
  net.leaveRoom();
  waitingRoomView.classList.add('hidden');
  waitingRoomView.style.display = 'none';
  document.body.classList.remove('in-room');
  lobbyMainGrid.classList.remove('hidden');
  lobbyMainGrid.style.display = 'grid';
  game.setDemoMode(true);
  pauseOverlay.classList.add('hidden');
  finishOverlay.classList.add('hidden');
  lobbyOverlay.classList.remove('hidden');
};

document.getElementById('btn-lobby-pause')!.addEventListener('click', () => {
  const m = document.getElementById('arena-settings-modal');
  if (m) {
    m.classList.add('hidden');
    m.style.display = 'none';
  }
  backToLobby(false);
});
document.getElementById('btn-lobby-finish')!.addEventListener('click', () => backToLobby(true));

const muteBtn = document.getElementById('btn-mute')!;
const navMuteBtn = document.getElementById('btn-nav-mute') as HTMLButtonElement | null;
const syncMuteButtons = () => {
  const muted = sound.isMuted();
  muteBtn.textContent = muted ? '🔇 Sessiz' : '🔊 Ses';
  if (navMuteBtn) navMuteBtn.textContent = muted ? '🔇' : '🔊';
  const pauseMuteEl = document.getElementById('btn-pause-mute');
  if (pauseMuteEl) pauseMuteEl.textContent = muted ? '🔇 Ses: Kapalı' : '🔊 Ses: Açık';
};
syncMuteButtons();
muteBtn.addEventListener('click', () => {
  sound.setMuted(!sound.isMuted());
  syncMuteButtons();
});
navMuteBtn?.addEventListener('click', () => {
  sound.setMuted(!sound.isMuted());
  syncMuteButtons();
});

const net = new NetClient();
net.onOpponentLeft = () => {
  showToast('⚠️ Rakip maçtan ayrıldı — lobiye dönülüyor...');
  backToLobby(true);
};
net.onMatchPaused = (byId) => {
  game.setPaused(true);
  pauseOverlay.classList.remove('hidden');
  const titleEl = pauseOverlay.querySelector('.modal-title');
  const resumeBtn = document.getElementById('btn-resume') as HTMLButtonElement | null;
  const restartBtn = document.getElementById('btn-restart-pause') as HTMLButtonElement | null;
  const isMe = byId === net.socket.id;
  if (titleEl) titleEl.textContent = isMe ? 'DURAKLATILDI' : 'Rakip maçı duraklattı...';
  if (resumeBtn) resumeBtn.style.display = isMe ? 'block' : 'none';
  if (restartBtn) restartBtn.style.display = 'none';
};
net.onMatchResumed = () => {
  game.setPaused(false);
  pauseOverlay.classList.add('hidden');
  const titleEl = pauseOverlay.querySelector('.modal-title');
  const resumeBtn = document.getElementById('btn-resume') as HTMLButtonElement | null;
  const restartBtn = document.getElementById('btn-restart-pause') as HTMLButtonElement | null;
  if (titleEl) titleEl.textContent = 'DURAKLATILDI';
  if (resumeBtn) resumeBtn.style.display = 'block';
  if (restartBtn) restartBtn.style.display = 'block';
};
const netPingEl = document.getElementById('net-ping')!;
const lobbyMainGrid = document.getElementById('lobby-main-grid')!;
const waitingRoomView = document.getElementById('waiting-room-view')!;
const onlineRoomsList = document.getElementById('online-rooms-list')!;
const onlineSlots = document.getElementById('online-slots')!;
const onlineChatLog = document.getElementById('online-chat-log')!;
const pilotNameInput = document.getElementById('pilot-name') as HTMLInputElement;
if (pilotNameInput && containsProfanity(pilotNameInput.value)) {
  const safe = sanitizePlayerName(pilotNameInput.value);
  pilotNameInput.value = safe;
  localStorage.setItem('neon_pilot', safe);
}

let roomFilter: 'all' | 'waiting' | 'playing' = 'all';
let cachedRooms: PublicRoom[] = [];

const getPilot = () => {
  const v = pilotNameInput.value.trim();
  if (containsProfanity(v)) {
    const safe = sanitizePlayerName(v);
    pilotNameInput.value = safe;
    localStorage.setItem('neon_pilot', safe);
    return safe;
  }
  const res = v.length >= 3 ? v.slice(0, 16) : '';
  if (res) localStorage.setItem('neon_pilot', res);
  else localStorage.removeItem('neon_pilot');
  return res;
};

pilotNameInput.addEventListener('change', () => {
  if (containsProfanity(pilotNameInput.value)) {
    alert('Bu kullanıcı adı uygunsuz ifadeler içerdiği için kullanılamaz.');
    const safe = sanitizePlayerName(pilotNameInput.value);
    pilotNameInput.value = safe;
    localStorage.setItem('neon_pilot', safe);
    net.setName(safe);
  }
});

pilotNameInput.addEventListener('input', () => {
  if (containsProfanity(pilotNameInput.value)) return;
  const name = getPilot();
  net.setName(name);
});

net.onStatus = (connected, pingMs) => {
  netPingEl.textContent = connected ? `🟢 Bağlı • ${pingMs} ms` : '🔴 Çevrimdışı';
};

const renderRooms = () => {
  try {
  if (!onlineRoomsList) return;
  const list = cachedRooms.filter((r) => (roomFilter === 'all' ? true : r.status === roomFilter));
  const rc = document.getElementById('rooms-count-badge');
  if (rc) rc.textContent = String(list.length);
  onlineRoomsList.innerHTML = '';
  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:24px;text-align:center;color:#94a3b8;';
    empty.innerHTML = `
      <div style="font-size:14px;font-weight:800;color:#e2e8f0;">Şu an açık oda yok</div>
      <div style="font-size:12px;color:#64748b;">Yukarıdan yeni bir oda oluşturabilir veya AI ile hemen oynayabilirsin.</div>
      <button type="button" class="secondary-btn" onclick="document.getElementById('btn-start')?.click()" style="margin-top:4px;padding:8px 14px;font-size:12px;font-weight:800;color:#00f0ff;border-color:rgba(0,240,255,0.4);">🤖 AI ile Hemen Oyna</button>
    `;
    onlineRoomsList.appendChild(empty);
  }
  for (const r of list) {
    const row = document.createElement('div');
    row.style.cssText =
      'display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(15,23,42,0.9);border:1px solid rgba(34,211,238,0.4);';
    const durMin = Math.max(1, Math.round(((r as any).durationSec || 120) / 60));
    const goalVal = (r as any).targetScore || 7;
    const goalTxt = goalVal >= 99 ? '∞' : `${goalVal} Gol`;
    const statusTxt = r.status === 'waiting' ? `${r.players}/${r.maxPlayers} Bekliyor` : `${r.players}/${r.maxPlayers} Oynanıyor`;
    row.innerHTML = `
      <div>
        <div style="font-weight:800;font-size:13px;color:#f8fafc;">${r.name} <span style="color:#22d3ee;">#${r.code}</span></div>
        <div style="font-size:11px;color:#94a3b8;">${durMin} dk • ${goalTxt} • ${statusTxt}</div>
      </div>
      <div style="display:flex;gap:6px;">
        ${r.status === 'waiting' ? `<button type="button" class="primary-btn" style="padding:6px 12px;font-size:12px;" data-act="join">Katıl</button>` : `<button type="button" class="secondary-btn" style="padding:6px 10px;font-size:12px;" data-act="watch">İzle</button>`}
      </div>
    `;
    row.querySelector('[data-act="join"]')?.addEventListener('click', async () => {
      const rm = await net.joinRoom(r.code, getPilot());
      if (rm) openWaiting(rm);
    });
    row.querySelector('[data-act="watch"]')?.addEventListener('click', async () => {
      const rm = await net.spectateRoom(r.code, getPilot());
      if (rm) {
        if (rm.status === 'playing') startMatch();
        else openWaiting(rm);
      }
    });
    onlineRoomsList.appendChild(row);
  }

  const wins = Number(localStorage.getItem('neon_wins') || 0);
  const maxKmh = Number(localStorage.getItem('neon_max_kmh') || 0);
  const nextReward = wins < 3 ? `Buz İzi (${wins}/3)` : wins < 5 ? `Şimşek İzi (${wins}/5)` : wins < 10 ? `Gökkuşağı (${wins}/10)` : 'Tüm Ödüller Açık';
  const arenaCard = document.createElement('div');
  arenaCard.style.cssText = 'display:none;';
  arenaCard.innerHTML = `
    <div style="padding:10px;border-radius:10px;background:rgba(15,23,42,0.8);border:1px solid rgba(34,211,238,0.28);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <div>
        <div style="font-weight:800;font-size:13px;color:#22d3ee;">⚡ Canlı Arena</div>
        <div style="font-size:11px;color:#94a3b8;">Anında oda kur veya turnuva başlat</div>
      </div>
      <div style="display:flex;gap:6px;">
        <button type="button" class="primary-btn" id="quick-1v1-btn" style="padding:6px 10px;font-size:11px;">Hızlı 1v1 Oda Aç</button>
        <button type="button" class="secondary-btn" id="quick-tourn-btn" style="padding:6px 10px;font-size:11px;border-color:#fbbf24;color:#fbbf24;">Hızlı Turnuva Başlat</button>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
      <div style="padding:8px;border-radius:8px;background:rgba(30,41,59,0.6);border:1px solid rgba(255,255,255,0.08);">
        <div style="font-size:10px;color:#94a3b8;">En Hızlı Şut</div>
        <div style="font-size:13px;font-weight:800;color:#fbbf24;">${maxKmh} KM/S</div>
      </div>
      <div style="padding:8px;border-radius:8px;background:rgba(30,41,59,0.6);border:1px solid rgba(255,255,255,0.08);">
        <div style="font-size:10px;color:#94a3b8;">Aktif Turnuva</div>
        <div style="font-size:13px;font-weight:800;color:#4ade80;">${cachedTournaments.length}</div>
      </div>
      <div style="padding:8px;border-radius:8px;background:rgba(30,41,59,0.6);border:1px solid rgba(255,255,255,0.08);">
        <div style="font-size:10px;color:#94a3b8;">Sonraki Ödül</div>
        <div style="font-size:12px;font-weight:800;color:#22d3ee;">${nextReward}</div>
      </div>
    </div>
    <div style="padding:7px 10px;border-radius:8px;background:rgba(15,23,42,0.55);font-size:11px;color:#94a3b8;display:flex;justify-content:space-between;">
      <span style="font-weight:700;color:#cbd5e1;">Nasıl Kazanılır / Puanlama</span>
      <span>Galibiyet +3 • Beraberlik +1 • Çıkış -3</span>
    </div>
  `;
  arenaCard.querySelector('#quick-1v1-btn')?.addEventListener('click', () => {
    document.getElementById('btn-create-online')?.click();
  });
  arenaCard.querySelector('#quick-tourn-btn')?.addEventListener('click', () => {
    document.getElementById('btn-create-tournament')?.click();
  });
  onlineRoomsList.appendChild(arenaCard);
  const liveBox = document.getElementById('lobby-live-matches');
  if (liveBox) {
    const liveRooms = cachedRooms.filter((r) => r.status === 'playing');
    if (liveRooms.length === 0) {
      liveBox.style.display = 'none';
      liveBox.innerHTML = '';
    } else {
      liveBox.style.display = 'flex';
      liveBox.innerHTML = `<div style="font-size:11px;font-weight:800;color:#f472b6;text-transform:uppercase;letter-spacing:0.6px;">🔴 CANLI MAÇLAR</div>` +
        liveRooms.map((r) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 12px;border-radius:10px;background:rgba(7,11,24,0.75);border:1px solid rgba(255,255,255,0.08);">
            <span style="font-size:13px;font-weight:700;color:#f8fafc;">${r.name} <span style="color:#94a3b8;font-size:11px;">(${r.players}/${r.maxPlayers})</span></span>
            <button type="button" class="secondary-btn" data-live-watch="${r.code}" style="padding:5px 12px;font-size:11px;font-weight:800;color:#22d3ee;border-color:rgba(34,211,238,0.45);">👁️ İzle</button>
          </div>
        `).join('');
      liveBox.querySelectorAll('[data-live-watch]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const code = (btn as HTMLElement).dataset.liveWatch || '';
          const rm = await net.spectateRoom(code, getPilot());
          if (rm) {
            if (rm.status === 'playing') startMatch();
            else openWaiting(rm);
          }
        });
      });
    }
  }
  } catch (err) {
    console.error('renderRooms error:', err);
  }
};

const openWaiting = (room: RoomState) => {
  const navGrp = document.getElementById('main-nav-group');
  if (navGrp) navGrp.style.display = 'none';
  lobbyMainGrid.classList.add('hidden');
  lobbyMainGrid.style.display = 'none';
  const rv = document.getElementById('nav-rooms-view');
  if (rv) {
    rv.classList.add('hidden');
    rv.style.display = 'none';
  }
  waitingRoomView.classList.remove('hidden');
  waitingRoomView.style.display = 'flex';
  document.body.classList.add('in-room');
  const rNameEl = document.getElementById('online-room-name');
  if (rNameEl) rNameEl.textContent = room.name || 'Oda';
  document.getElementById('online-room-code')!.textContent = room.code;
  const p1 = room.players[0];
  const p2 = room.players[1];
  const s1El = document.getElementById('online-slot-p1');
  if (s1El) {
    s1El.innerHTML = p1
      ? `<div style="padding:8px;border-radius:8px;background:#020617;font-size:12px;font-weight:700;color:#f8fafc;">${p1.isHost ? '👑 ' : ''}${p1.name} ${p1.isHost ? '<span style="font-size:10px;color:#22d3ee;">Host</span>' : ''}</div>`
      : `<div style="padding:8px;border-radius:8px;background:rgba(2,6,23,0.45);font-size:12px;color:#64748b;border:1px dashed rgba(255,255,255,0.12);">Oyuncu bekleniyor...</div>`;
  }
  const s2El = document.getElementById('online-slot-p2');
  if (s2El) {
    s2El.innerHTML = p2
      ? `<div style="padding:8px;border-radius:8px;background:#020617;font-size:12px;font-weight:700;color:#f8fafc;">${p2.name} ${p2.isAi ? '(AI)' : ''}</div>`
      : `<div style="padding:8px;border-radius:8px;background:rgba(2,6,23,0.45);font-size:12px;color:#64748b;border:1px dashed rgba(255,255,255,0.12);">Rakip bekleniyor...</div>`;
  }
  const specEl = document.getElementById('online-slot-spec');
  if (specEl) {
    specEl.innerHTML = room.spectators.length
      ? room.spectators.map((s) => `<div style="padding:5px 8px;border-radius:6px;background:#020617;font-size:11px;color:#94a3b8;">👁️ ${s.name}</div>`).join('')
      : '<div style="font-size:12px;color:#64748b;">İzleyici yok</div>';
  }
  const emptySlots = Math.max(0, room.maxPlayers - room.players.length);
  const emptyHtml = Array.from({ length: emptySlots })
    .map(() => `<div style="padding:8px;border-radius:6px;background:rgba(15,23,42,0.5);font-size:13px;color:#64748b;border:1px dashed rgba(255,255,255,0.12);">Rakip bekleniyor...</div>`)
    .join('');

  onlineSlots.innerHTML = [
    ...room.players.map(
      (p) =>
        `<div style="padding:8px;border-radius:6px;background:#0f172a;font-size:13px;">${p.name} ${p.isHost ? '👑 Host' : ''} ${p.isAi ? '(AI)' : ''}</div>`
    ),
    emptyHtml,
    ...room.spectators.map(
      (s) => `<div style="padding:6px;border-radius:6px;background:#0f172a;font-size:12px;color:#94a3b8;">👁️ ${s.name} (İzleyici)</div>`
    ),
  ].join('');

  const startBtn = document.getElementById('btn-start-online') as HTMLButtonElement;
  if (startBtn) {
    const isHost = room.hostId === net.socket.id;
    startBtn.style.display = isHost ? 'block' : 'none';
    startBtn.textContent = emptySlots === 0 ? 'Maçı Başlat' : 'AI ile Doldur & Başlat';
    startBtn.dataset.fillAi = emptySlots > 0 ? '1' : '0';
  }
};

net.onRoomsUpdate = (list) => {
  cachedRooms = list;
  renderRooms();
};
net.onRoomState = (room) => openWaiting(room);
net.onStateSync = (s) => game.applyRemoteState(s);
net.onPaddleSync = (pos) => game.setRemoteP2(pos.x, pos.y);
net.onChat = (msg) => {
  const line = document.createElement('div');
  line.textContent = `${msg.sender}: ${msg.text}`;
  onlineChatLog.appendChild(line);
  onlineChatLog.scrollTop = onlineChatLog.scrollHeight;
};
net.onMatchStart = (room) => {
  labelP1.textContent = room.players[0]?.name || (localStorage.getItem('neon_pilot') || 'Pilot');
  labelP2.textContent = room.players[1]?.name || 'AI BOT';
  if (net.isSpectator) {
    config.mode = 'spectator';
  } else if (room.players[1] && !room.players[1].isAi) {
    config.mode = room.hostId === net.socket.id ? 'onlineHost' : 'onlineGuest';
  } else {
    config.mode = 'ai';
  }
  startMatch();
};

document.querySelectorAll('#room-filter-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#room-filter-group button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    roomFilter = ((btn as HTMLElement).dataset.filter as 'all' | 'waiting' | 'playing') || 'all';
    renderRooms();
  });
});

document.getElementById('btn-create-online')!.addEventListener('click', async () => {
  const rm = await net.createRoom(`${getPilot()} Odası`, '1v1', getPilot());
  if (rm) trackMetric('roomsCreated');
  if (rm) openWaiting(rm);
});

document.getElementById('btn-join-code')!.addEventListener('click', async () => {
  const code = (document.getElementById('join-code-input') as HTMLInputElement).value.trim().toUpperCase();
  if (!code) return;
  const rm = await net.joinRoom(code, getPilot());
  if (rm) openWaiting(rm);
});

document.getElementById('btn-leave-online')!.addEventListener('click', () => {
  const navGrp = document.getElementById('main-nav-group');
  if (navGrp) navGrp.style.display = 'flex';
  net.leaveRoom();
  waitingRoomView.classList.add('hidden');
  waitingRoomView.style.display = 'none';
  document.body.classList.remove('in-room');
  const roomsBtn = document.querySelector('#main-nav-group [data-nav="rooms"]') as HTMLElement | null;
  if (roomsBtn) {
    roomsBtn.click();
  } else {
    lobbyMainGrid.classList.remove('hidden');
    lobbyMainGrid.style.display = 'flex';
  }
});

document.getElementById('btn-start-online')!.addEventListener('click', () => {
  const btn = document.getElementById('btn-start-online') as HTMLButtonElement;
  net.startMatch(btn?.dataset.fillAi === '1');
});

document.getElementById('btn-send-online-chat')!.addEventListener('click', () => {
  const inp = document.getElementById('online-chat-input') as HTMLInputElement;
  if (!inp.value.trim()) return;
  net.sendChat(censorProfanity(inp.value.trim()), getPilot());
  inp.value = '';
});

const onlineTournamentsList = document.getElementById('online-tournaments-list')!;
const onlineStandingsList = document.getElementById('online-standings-list')!;
let cachedTournaments: PublicTournament[] = [];
let activeTournament: TournamentState | null = null;

const renderTournaments = () => {
  onlineTournamentsList.innerHTML =
    cachedTournaments.length === 0
      ? '<div style="color:#64748b;font-size:13px;padding:12px;">Açık turnuva yok. "+ Turnuva Oluştur" ile lig başlatabilirsin.</div>'
      : '';
  for (const t of cachedTournaments) {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:10px;border-radius:8px;background:rgba(30,41,59,0.75);';
    const btnLabel =
      t.status === 'playing'
        ? 'İzle (Canlı)'
        : t.players >= t.maxPlayers
          ? 'Dolu (Bekliyor)'
          : 'Katıl';
    const isJoinable = t.status === 'waiting' && t.players < t.maxPlayers;
    row.innerHTML = `
      <div>
        <div style="font-weight:700;font-size:14px;">🏆 ${t.name} <span style="color:#fbbf24;">#${t.code}</span></div>
        <div style="font-size:12px;color:#94a3b8;">${t.players}/${t.maxPlayers} • ${t.status === 'waiting' ? 'Bekliyor' : t.status === 'playing' ? 'Oynanıyor' : 'Tamamlandı'}</div>
      </div>
      <button type="button" class="${isJoinable ? 'primary-btn' : 'secondary-btn'}" style="padding:6px 12px;font-size:12px;" ${t.status === 'waiting' && t.players >= t.maxPlayers ? 'disabled' : ''}>${btnLabel}</button>
    `;
    row.querySelector('button')?.addEventListener('click', async () => {
      const st = await net.joinTournament(t.code, getPilot());
      if (st) {
        activeTournament = st;
        renderStandings();
        document.querySelector('#main-nav-group [data-nav="tournaments"]')?.dispatchEvent(new Event('click'));
      }
    });
    onlineTournamentsList.appendChild(row);
  }
};

const renderStandings = () => {
  if (!activeTournament) {
    onlineStandingsList.innerHTML = '<div style="color:#64748b;font-size:13px;padding:12px;">Henüz bir turnuvaya katılmadın.</div>';
    return;
  }
  const sorted = [...activeTournament.players].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const avA = a.gf - a.ga;
    const avB = b.gf - b.ga;
    if (avB !== avA) return avB - avA;
    return b.gf - a.gf;
  });
  const rowsHtml = sorted
    .map(
      (p, i) => `
      <tr style="border-bottom:1px solid rgba(255,255,255,0.08);">
        <td style="padding:4px;">${i + 1}</td>
        <td style="padding:4px;font-weight:700;">${p.name}</td>
        <td style="padding:4px;">${p.played}</td>
        <td style="padding:4px;">${p.won}</td>
        <td style="padding:4px;">${p.drawn}</td>
        <td style="padding:4px;">${p.lost}</td>
        <td style="padding:4px;">${p.forfeited}</td>
        <td style="padding:4px;">${p.gf}/${p.ga}</td>
        <td style="padding:4px;">${p.gf - p.ga}</td>
        <td style="padding:4px;color:#fbbf24;font-weight:800;">${p.points}</td>
      </tr>`
    )
    .join('');

  onlineStandingsList.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
      <span style="font-weight:800;color:#fbbf24;">🏆 ${activeTournament.name}</span>
      ${activeTournament.status === 'waiting' && activeTournament.hostId === net.socket.id ? `<button type="button" id="btn-start-tourn" class="primary-btn" style="padding:4px 10px;font-size:11px;">Ligi Başlat</button>` : ''}
    </div>
    <table style="width:100%;font-size:11px;border-collapse:collapse;text-align:center;">
      <thead><tr style="color:#94a3b8;border-bottom:1px solid rgba(255,255,255,0.15);"><th>#</th><th>Oyuncu</th><th>O</th><th>G</th><th>B</th><th>M</th><th>Ç</th><th>A/Y</th><th>Av</th><th>P</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${activeTournament.status === 'finished' && sorted[0] ? `<div style="margin-top:8px;padding:8px;border-radius:8px;background:rgba(251,191,36,0.16);color:#fbbf24;font-weight:800;text-align:center;">🥇 ŞAMPİYON: ${sorted[0].name}</div>` : ''}
  `;
  document.getElementById('btn-start-tourn')?.addEventListener('click', () => {
    if (activeTournament) net.startTournament(activeTournament.code);
  });
};

net.onTournamentsUpdate = (list) => {
  cachedTournaments = list;
  renderTournaments();
};
net.onTournamentState = (t) => {
  activeTournament = t;
  renderStandings();
};

document.getElementById('btn-create-tournament')?.addEventListener('click', async () => {
  const t = await net.createTournament(`${getPilot()} Ligi`, 4, getPilot());
  if (t) {
    activeTournament = t;
    renderStandings();
    document.querySelector('#main-nav-group [data-nav="tournaments"]')?.dispatchEvent(new Event('click'));
  }
});

document.getElementById('btn-copy-code')?.addEventListener('click', () => {
  if (!net.currentRoom) return;
  void navigator.clipboard?.writeText(net.currentRoom.code);
  const btn = document.getElementById('btn-copy-code')!;
  btn.textContent = '✓ Kopyalandı!';
  setTimeout(() => (btn.textContent = '📋 Kodu Kopyala'), 1500);
});

const onlinePlayersList = document.getElementById('online-players-list')!;
const onlineCountEl = document.getElementById('online-count')!;
const profileStatsEl = document.getElementById('profile-stats')!;
let cachedPlayers: OnlinePlayer[] = [];

type DailyQuestState = {
  date: string;
  id: 'win_1' | 'goals_5' | 'play_3' | 'shot_150';
  title: string;
  target: number;
  progress: number;
  rewardVC: number;
  rewardXP: number;
  claimed: boolean;
};

const DAILY_QUEST_POOL: Omit<DailyQuestState, 'date' | 'progress' | 'claimed'>[] = [
  { id: 'win_1', title: '1 Maç Kazan', target: 1, rewardVC: 50, rewardXP: 40 },
  { id: 'goals_5', title: '5 Gol At', target: 5, rewardVC: 40, rewardXP: 30 },
  { id: 'play_3', title: '3 Maç Yap', target: 3, rewardVC: 35, rewardXP: 25 },
  { id: 'shot_150', title: '150+ KM/S Şut Çek', target: 1, rewardVC: 60, rewardXP: 50 },
];

const getDailyQuest = (): DailyQuestState => {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = localStorage.getItem('neon_daily_quest');
    if (raw) {
      const parsed = JSON.parse(raw) as DailyQuestState;
      if (parsed && parsed.date === today && parsed.id) return parsed;
    }
  } catch { /* ignore */ }
  const idx = Math.floor(Math.random() * DAILY_QUEST_POOL.length);
  const pick = DAILY_QUEST_POOL[idx];
  const fresh: DailyQuestState = { ...pick, date: today, progress: 0, claimed: false };
  localStorage.setItem('neon_daily_quest', JSON.stringify(fresh));
  return fresh;
};

const renderLobbyDailyQuest = () => {
  const box = document.getElementById('lobby-daily-quest-box');
  if (!box) return;
  const q = getDailyQuest();
  const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
  const canClaim = q.progress >= q.target && !q.claimed;
  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <span style="font-size:11px;font-weight:800;color:#cbd5e1;text-transform:uppercase;">🎯 Günlük Görev</span>
      <span style="font-size:11px;font-weight:700;color:#00f0ff;">${q.progress}/${q.target} • +${q.rewardVC} VC</span>
    </div>
    <span style="font-size:13px;color:#e2e8f0;font-weight:600;">${q.title}</span>
    <div style="height:6px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden;"><div style="height:100%;width:${pct}%;background:#00f0ff;transition:width 0.3s;"></div></div>
    ${canClaim ? `<button type="button" id="btn-claim-daily-quest" style="margin-top:4px;padding:7px 10px;border-radius:8px;border:none;background:linear-gradient(90deg,#00f0ff,#22d3ee);color:#020617;font-size:12px;font-weight:900;cursor:pointer;box-shadow:0 0 14px rgba(0,240,255,0.45);">Ödülü Al (+${q.rewardVC} VC)</button>` : ''}
    ${q.claimed ? `<span style="font-size:11px;font-weight:700;color:#4ade80;">✓ Alındı (Yarın yeni görev)</span>` : ''}
  `;
  document.getElementById('btn-claim-daily-quest')?.addEventListener('click', () => {
    const cur = getDailyQuest();
    if (cur.progress < cur.target || cur.claimed) return;
    cur.claimed = true;
    localStorage.setItem('neon_daily_quest', JSON.stringify(cur));
    localStorage.setItem('neon_vc', String(Number(localStorage.getItem('neon_vc') || 0) + cur.rewardVC));
    localStorage.setItem('neon_xp', String(Number(localStorage.getItem('neon_xp') || 0) + cur.rewardXP));
    updateProfileUI();
    renderLobbyDailyQuest();
  });
};

const advanceDailyQuest = (type: 'match' | 'shot', data: { won?: boolean; goals?: number; kmh?: number }) => {
  const q = getDailyQuest();
  if (q.claimed || q.progress >= q.target) return;
  let delta = 0;
  if (type === 'match') {
    if (q.id === 'win_1' && data.won) delta = 1;
    else if (q.id === 'goals_5' && data.goals) delta = data.goals;
    else if (q.id === 'play_3') delta = 1;
  } else if (type === 'shot' && q.id === 'shot_150' && (data.kmh || 0) >= 150) {
    delta = 1;
  }
  if (delta > 0) {
    q.progress = Math.min(q.target, q.progress + delta);
    localStorage.setItem('neon_daily_quest', JSON.stringify(q));
    renderLobbyDailyQuest();
  }
};

let currentMatchMaxKmh = 0;
const getLeagueTier = (mmr: number) => {
  if (mmr >= 1800) return { name: '🏆 Süper Lig', next: null as number | null, min: 1800 };
  if (mmr >= 1500) return { name: '🥇 1. Lig', next: 1800, min: 1500 };
  if (mmr >= 1300) return { name: '🥈 2. Lig', next: 1500, min: 1300 };
  if (mmr >= 1100) return { name: '🥉 3. Lig', next: 1300, min: 1100 };
  return { name: '⚡ Amatör Lig', next: 1100, min: 0 };
};

const calculatePromoRelegationCount = (n: number, tierName: string) => {
  let promote = 0;
  let relegate = 0;
  if (n < 4) { promote = n > 0 ? 1 : 0; relegate = 0; }
  else if (n < 8) { promote = 1; relegate = 1; }
  else if (n < 15) { promote = 2; relegate = 2; }
  else { promote = Math.floor(n * 0.20); relegate = Math.floor(n * 0.20); }
  if (tierName.includes('Amatör')) relegate = 0;
  if (tierName.includes('Süper')) promote = 0;
  return { promote, relegate };
};

const getTurkeyWeekInfo = () => {
  const nowUtc = Date.now();
  const trOffset = 3 * 3600 * 1000;
  const trNow = new Date(nowUtc + trOffset);
  const day = trNow.getUTCDay(); // 0=Sun, 1=Mon
  const diffToMon = (day === 0 ? -6 : 1 - day);
  const mon = new Date(trNow);
  mon.setUTCDate(trNow.getUTCDate() + diffToMon);
  mon.setUTCHours(0, 0, 0, 0);
  const nextMonMs = mon.getTime() + 7 * 86400 * 1000;
  const remMs = Math.max(0, nextMonMs - trNow.getTime());
  const days = Math.floor(remMs / 86400000);
  const hours = Math.floor((remMs % 86400000) / 3600000);
  const yearStart = new Date(Date.UTC(mon.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((mon.getTime() - yearStart.getTime()) / 86400000) + yearStart.getUTCDay() + 1) / 7);
  const weekId = `${mon.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  return { weekId, countdown: `${days}g ${hours}s` };
};

const LEAGUE_TIERS = [
  { id: 'amateur', name: '⚡ Amatör Lig', label: 'Amatör Lig (<1100)', reward: '+100 VC' },
  { id: 'lig3', name: '🥉 3. Lig', label: '3. Lig (1100+)', reward: '+150 VC' },
  { id: 'lig2', name: '🥈 2. Lig', label: '2. Lig (1300+)', reward: '+200 VC' },
  { id: 'lig1', name: '🥇 1. Lig', label: '1. Lig (1500+)', reward: '🥇 +300 VC & Altın Madalya' },
  { id: 'super', name: '🏆 Süper Lig', label: 'Süper Lig (1800+)', reward: '🥇 +500 VC & Şampiyon Madalyası' },
] as const;

let selectedLeagueTab: string | null = null;

const openPlayerProfileModal = (p: { name: string; avatar?: string; mmr?: number; rank?: number; leagueName: string; wins?: number; losses?: number; maxKmh?: number }) => {
  let modal = document.getElementById('player-profile-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'player-profile-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.75);backdrop-filter:blur(8px);z-index:90;display:flex;align-items:center;justify-content:center;';
    document.body.appendChild(modal);
  }
  const medals: Array<{ league: string; rank: number; weekId: string; label: string }> = (() => {
    try { return JSON.parse(localStorage.getItem('neon_medals') || '[]'); } catch { return []; }
  })();
  const mmr = p.mmr ?? Number(localStorage.getItem('neon_elo') || 1000);
  const wins = p.wins ?? Number(localStorage.getItem('neon_wins') || 0);
  const losses = p.losses ?? Number(localStorage.getItem('neon_losses') || 0);
  const maxKmh = p.maxKmh ?? Number(localStorage.getItem('neon_max_kmh') || 0);
  const lv = Math.max(1, Math.floor(wins / 3) + 1);
  modal.style.display = 'flex';
  modal.innerHTML = `
    <div style="width:min(420px,92vw);background:#0b1120;border:1px solid rgba(56,189,248,0.28);border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:14px;color:#f8fafc;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div style="display:flex;align-items:center;gap:10px;">
          <span style="font-size:24px;">${p.avatar || '⚡'}</span>
          <div>
            <div style="font-size:16px;font-weight:900;">${p.name}</div>
            <div style="font-size:12px;color:#00f0ff;font-weight:700;">${p.leagueName}${p.rank ? ` • #${p.rank}` : ''} • ${mmr} MMR • Sv.${lv}</div>
          </div>
        </div>
        <button type="button" id="btn-close-player-profile" class="secondary-btn" style="padding:4px 10px;">✕</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center;">
        <div style="padding:10px;border-radius:10px;background:#070b18;border:1px solid rgba(255,255,255,0.08);"><div style="font-size:10px;color:#94a3b8;">MAÇ</div><div style="font-size:15px;font-weight:900;">${wins + losses}</div></div>
        <div style="padding:10px;border-radius:10px;background:#070b18;border:1px solid rgba(255,255,255,0.08);"><div style="font-size:10px;color:#94a3b8;">G / M</div><div style="font-size:15px;font-weight:900;">${wins} / ${losses}</div></div>
        <div style="padding:10px;border-radius:10px;background:#070b18;border:1px solid rgba(255,255,255,0.08);"><div style="font-size:10px;color:#94a3b8;">MAX ŞUT</div><div style="font-size:15px;font-weight:900;">${maxKmh} KM/S</div></div>
      </div>
      <div style="padding:12px;border-radius:10px;background:#070b18;border:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;gap:6px;">
        <span style="font-size:11px;font-weight:800;color:#fbbf24;text-transform:uppercase;">Kazanılan Madalyalar & Lig Ödülleri</span>
        ${medals.length > 0 ? medals.map((m) => `<div style="font-size:12px;color:#e2e8f0;">🏅 ${m.label} (${m.league} • ${m.weekId})</div>`).join('') : '<div style="font-size:12px;color:#64748b;">Henüz lig madalyası kazanılmadı.</div>'}
      </div>
    </div>
  `;
  modal.querySelector('#btn-close-player-profile')?.addEventListener('click', () => {
    modal!.style.display = 'none';
  });
};

const renderLeagueView = () => {
  const lv = document.getElementById('nav-league-view');
  if (!lv) return;
  const mmr = Number(localStorage.getItem('neon_elo') || 1000);
  const myTier = getLeagueTier(mmr);
  if (!selectedLeagueTab) selectedLeagueTab = myTier.name;
  const activeTierMeta = LEAGUE_TIERS.find((t) => t.name === selectedLeagueTab) || LEAGUE_TIERS[0];

  const pct = myTier.next ? Math.min(100, Math.round(((mmr - myTier.min) / (myTier.next - myTier.min)) * 100)) : 100;
  const rem = myTier.next ? Math.max(0, myTier.next - mmr) : 0;
  const week = getTurkeyWeekInfo();
  const prevWeek = localStorage.getItem('neon_league_week_id');
  if (prevWeek !== week.weekId) localStorage.setItem('neon_league_week_id', week.weekId);

  const standingsEl = document.getElementById('online-standings-list');
  const rowsCount = standingsEl ? standingsEl.children.length : 0;
  const { promote, relegate } = calculatePromoRelegationCount(rowsCount, activeTierMeta.name);
  const promoText = rowsCount === 0
    ? 'Bu ligde henüz haftalık maç kaydı yok.'
    : activeTierMeta.name.includes('Süper')
      ? 'Bu hafta: 1. olan haftanın şampiyonu olur'
      : `Bu hafta: İlk ${promote} üst lige çıkar${relegate > 0 ? ` • Son ${relegate} alt lige düşer` : ' • Düşme yok'}`;

  lv.innerHTML = `
    <div style="padding:18px;border-radius:16px;background:rgba(12,18,34,0.88);border:1px solid rgba(0,240,255,0.22);display:flex;flex-direction:column;gap:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <span style="font-size:18px;font-weight:900;color:#f8fafc;">${myTier.name}</span>
        <span style="font-size:11px;font-weight:700;color:#94a3b8;">⏳ Hafta bitimine: <b style="color:#00f0ff;">${week.countdown}</b> (${week.weekId})</span>
        <span style="font-size:14px;font-weight:800;color:#00f0ff;">${mmr} MMR</span>
      </div>
      <div style="height:8px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden;"><div style="height:100%;width:${pct}%;background:linear-gradient(90deg,#00f0ff,#ff00a8);"></div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <span style="font-size:12px;color:#94a3b8;">${myTier.next ? `Sonraki lige kalan: <b style="color:#f8fafc;">${rem} MMR</b>` : 'En yüksek ligdesin!'}</span>
        <button type="button" class="primary-btn" onclick="document.getElementById('btn-start')?.click()" style="padding:7px 14px;font-size:12px;font-weight:900;background:#00f0ff;color:#020617;border:none;border-radius:8px;">⚡ Dereceli Maç Oyna</button>
      </div>
    </div>
    <div style="padding:18px;border-radius:16px;background:rgba(12,18,34,0.88);border:1px solid rgba(255,255,255,0.1);display:flex;flex-direction:column;gap:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <span style="font-size:13px;font-weight:900;color:#f8fafc;">${activeTierMeta.name} — Haftalık Puan Tablosu (${rowsCount} Oyuncu)</span>
        <span style="font-size:11px;font-weight:800;color:#fbbf24;padding:4px 10px;border-radius:999px;background:rgba(251,191,36,0.12);border:1px solid rgba(251,191,36,0.28);">Ödül: ${activeTierMeta.reward}</span>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;" id="league-tier-tabs">
        ${LEAGUE_TIERS.map((t) => `<button type="button" class="seg-btn${t.name === activeTierMeta.name ? ' active' : ''}" data-league-tab="${t.name}" style="padding:5px 10px;font-size:11px;">${t.label}</button>`).join('')}
      </div>
      <div id="league-standings-list" style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:#cbd5e1;">${standingsEl?.innerHTML || 'Henüz kayıtlı sıralama yok.'}</div>
      <div style="margin-top:6px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08);font-size:11px;color:#94a3b8;">${promoText}</div>
    </div>
  `;

  lv.querySelectorAll('[data-league-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedLeagueTab = (btn as HTMLElement).dataset.leagueTab || myTier.name;
      renderLeagueView();
    });
  });

  const listEl = lv.querySelector('#league-standings-list');
  if (listEl && rowsCount > 0) {
    const kids = Array.from(listEl.children) as HTMLElement[];
    kids.forEach((el, i) => {
      if (promote > 0 && i < promote) {
        el.style.borderLeft = '3px solid #22d3ee';
        el.style.paddingLeft = '8px';
        el.title = 'Yükselir';
      } else if (relegate > 0 && i >= kids.length - relegate) {
        el.style.borderLeft = '3px solid #ef4444';
        el.style.paddingLeft = '8px';
        el.title = 'Düşer';
      }
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => {
        openPlayerProfileModal({ name: el.textContent?.split('—')[0]?.trim() || 'Pilot', rank: i + 1, leagueName: activeTierMeta.name });
      });
    });
  }
};

const getPlayerLevel = () => Math.max(1, Math.floor(Number(localStorage.getItem('neon_xp') || 0) / 100) + 1);

const resetAllPlayerStats = () => {
  localStorage.setItem('neon_history', '[]');
  localStorage.setItem('neon_h2h', '{}');
  localStorage.setItem('neon_matches', '0');
  localStorage.setItem('neon_wins', '0');
  localStorage.setItem('neon_losses', '0');
  localStorage.setItem('neon_streak', '0');
  localStorage.setItem('neon_max_kmh', '0');
  localStorage.setItem('neon_elo', '1000');
  localStorage.setItem('neon_mmr', '1000');
  localStorage.setItem('neon_xp', '0');
  localStorage.setItem('neon_vc', '100');
  localStorage.setItem('neon_bio', '');
  localStorage.setItem('neon_medals', '[]');
};

if (!localStorage.getItem('neon_reset_v1')) {
  resetAllPlayerStats();
  localStorage.setItem('neon_reset_v1', '1');
}

const updateProfileUI = () => {
  const lv = getPlayerLevel();
  const vc = Number(localStorage.getItem('neon_vc') || 100);
  const mmr = Number(localStorage.getItem('neon_elo') || 1000);
  const pilot = localStorage.getItem('neon_pilot') || '';
  const navSum = document.getElementById('nav-player-summary');
  if (navSum) {
    navSum.textContent = `Sv.${lv} • ${vc} VC • ${mmr} MMR`;
  }
  const idName = document.getElementById('lobby-identity-name');
  if (idName) idName.textContent = pilot || 'İsim Giriniz...';
  const idMeta = document.getElementById('lobby-identity-meta');
  if (idMeta) idMeta.textContent = `Sv. ${lv} • ${mmr} MMR`;
  const idBar = document.getElementById('lobby-identity-bar') as HTMLElement | null;
  const tier = getLeagueTier(mmr);
  if (idBar) {
    const pct = tier.next ? Math.max(0, Math.min(100, Math.round(((mmr - tier.min) / (tier.next - tier.min)) * 100))) : 100;
    idBar.style.width = `${pct}%`;
  }
  const ltName = document.getElementById('lobby-league-tier-name');
  if (ltName) ltName.textContent = `🏆 ${tier.name}`;
  const ltNext = document.getElementById('lobby-league-next');
  if (ltNext) ltNext.textContent = tier.next ? `Sonraki Lige: ${Math.max(0, tier.next - mmr)} MMR` : 'En Üst Lig';

  const top3El = document.getElementById('lobby-weekly-top3-list');
  if (top3El) {
    let st: any = { players: {} };
    try { st = JSON.parse(localStorage.getItem('neon_weekly_league_v1') || '{"players":{}}'); } catch {}
    const sorted = Object.values(st.players || {}).sort((a: any, b: any) => (b.pts - a.pts) || ((b.gf - b.ga) - (a.gf - a.ga)) || (b.mmr - a.mmr));
    top3El.innerHTML = [0, 1, 2].map((idx) => {
      const p: any = sorted[idx];
      if (!p) {
        return `<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-radius:10px;background:rgba(7,11,24,0.65);border:1px dashed rgba(255,255,255,0.1);color:#64748b;font-size:12px;"><span><b>#${idx + 1}</b> Bekleniyor...</span><span>—</span></div>`;
      }
      const badge = idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉';
      return `<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-radius:10px;background:rgba(7,11,24,0.85);border:1px solid rgba(0,240,255,0.18);font-size:12px;"><span style="font-weight:800;color:#f8fafc;">${badge} #${idx + 1} ${p.name}</span><span style="font-weight:900;color:#00f0ff;">${p.pts} P</span></div>`;
    }).join('');
  }

  renderLobbyDailyQuest();
  const wins = Number(localStorage.getItem('neon_wins') || 0);
  const losses = Number(localStorage.getItem('neon_losses') || 0);
  const streak = Number(localStorage.getItem('neon_streak') || 0);
  const xp = Number(localStorage.getItem('neon_xp') || 0);
  const lvl = Math.floor(xp / 100) + 1;
  const maxKmh = Number(localStorage.getItem('neon_max_kmh') || 0);
  const rank = wins >= 15 ? 'Cyber Usta' : wins >= 5 ? 'Pro' : 'Çaylak';
  profileStatsEl.innerHTML = `🏅 <b>Lvl ${lvl} ${rank}</b> • ${wins}G/${losses}M • Seri: ${streak} • ⚡ Rekor: ${maxKmh} KM/S`;
};
updateProfileUI();

const dailyQuestsEl = document.getElementById('daily-quests')!;
const trailGroupEl = document.getElementById('trail-group')!;

const renderTrailsAndQuests = () => {
  const wins = Number(localStorage.getItem('neon_wins') || 0);
  const qWin = Math.min(1, wins);
  const qShot = Number(localStorage.getItem('neon_max_kmh') || 0) >= 100 ? 1 : 0;
  const qTourn = Number(localStorage.getItem('neon_tourn_joined') || 0) >= 1 ? 1 : 0;

  dailyQuestsEl.innerHTML = `
    <div style="font-weight:800;color:#4ade80;margin-bottom:2px;">🎯 Günün Görevleri</div>
    <div>1 Maç Kazan (${qWin}/1) <span style="float:right;color:${qWin ? '#4ade80' : '#94a3b8'};">${qWin ? '✓' : '0%'}</span></div>
    <div>100+ KM/S Şut Çek (${qShot}/1) <span style="float:right;color:${qShot ? '#4ade80' : '#94a3b8'};">${qShot ? '✓' : '0%'}</span></div>
    <div>Turnuvaya Katıl (${qTourn}/1) <span style="float:right;color:${qTourn ? '#4ade80' : '#94a3b8'};">${qTourn ? '✓' : '0%'}</span></div>
  `;

  const trails: { id: 'fire' | 'ice' | 'lightning' | 'rainbow'; label: string; req: number }[] = [
    { id: 'fire', label: '🔥 Alev', req: 0 },
    { id: 'ice', label: '❄️ Buz', req: 3 },
    { id: 'lightning', label: '⚡ Şimşek', req: 5 },
    { id: 'rainbow', label: '🌈 Gökkuşağı', req: 10 },
  ];
  const activeTrail = (localStorage.getItem('neon_trail') || 'fire') as 'fire' | 'ice' | 'lightning' | 'rainbow';
  trailGroupEl.innerHTML = '';
  let hintEl = document.getElementById('trail-hint');
  if (!hintEl) {
    hintEl = document.createElement('div');
    hintEl.id = 'trail-hint';
    hintEl.style.cssText = 'font-size:11px;color:#94a3b8;margin-top:4px;min-height:16px;';
    trailGroupEl.parentElement?.insertBefore(hintEl, trailGroupEl.nextSibling);
  }
  const showHint = (tr: (typeof trails)[number]) => {
    const need = Math.max(0, tr.req - wins);
    const pct = tr.req === 0 ? 100 : Math.min(100, Math.round((wins / tr.req) * 100));
    hintEl!.innerHTML = need > 0
      ? `🔒 ${tr.label}: Açmak için <b>${need}</b> galibiyet daha gerekli (${wins}/${tr.req}) <div style="height:4px;background:#1e293b;border-radius:4px;margin-top:3px;overflow:hidden;"><div style="width:${pct}%;height:100%;background:#22d3ee;"></div></div>`
      : `✓ ${tr.label} izi aktif/açık.`;
  };
  for (const tr of trails) {
    const unlocked = wins >= tr.req;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `seg-btn${activeTrail === tr.id && unlocked ? ' active' : ''}`;
    btn.style.cssText = 'padding:5px 8px;font-size:11px;' + (unlocked ? '' : 'opacity:0.6;');
    btn.textContent = unlocked ? tr.label : `🔒 ${tr.label} (${tr.req}G)`;
    btn.addEventListener('mouseenter', () => showHint(tr));
    btn.addEventListener('click', () => {
      showHint(tr);
      game.setTrailStyle(tr.id);
      if (unlocked) {
        localStorage.setItem('neon_trail', tr.id);
        renderTrailsAndQuests();
      } else {
        setTimeout(() => game.setTrailStyle(activeTrail), 1500);
      }
    });
    trailGroupEl.appendChild(btn);
  }
};
renderTrailsAndQuests();

game.onShotSpeed = (kmh) => {
  if (kmh >= 150 && document.body.classList.contains('in-match')) {
    const toast = document.createElement('div');
    toast.textContent = `⚡ SÜPER ŞUT! ${kmh} KM/S`;
    toast.style.cssText = 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.9);color:#fbbf24;border:1px solid rgba(251,191,36,0.65);padding:6px 14px;border-radius:999px;font-size:13px;font-weight:800;z-index:9999;pointer-events:none;box-shadow:0 4px 16px rgba(0,0,0,0.45);';
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 1200);
  }
  if (kmh > currentMatchMaxKmh) currentMatchMaxKmh = kmh;
  if (kmh >= 150) {
    advanceDailyQuest('shot', { kmh });
  }
  const prev = Number(localStorage.getItem('neon_max_kmh') || 0);
  if (kmh > prev) {
    localStorage.setItem('neon_max_kmh', String(kmh));
    updateProfileUI();
    renderTrailsAndQuests();
  }
};

const renderPlayers = () => {
  try {
  if (!onlinePlayersList || !onlineCountEl) return;
  const otherPlayers = cachedPlayers.filter((p) => p.id !== net.socket.id);
  if (onlineCountEl) onlineCountEl.textContent = `${cachedPlayers.length} Çevrimiçi`;
  const pc = document.getElementById('players-count-badge');
  if (pc) pc.textContent = String(otherPlayers.length);
  onlinePlayersList.innerHTML = '';
  for (const p of otherPlayers) {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:8px;background:rgba(30,41,59,0.75);';
    const st = (p as any).status || (p.roomCode ? 'Odada' : 'Lobide');
    row.innerHTML = `
      <span style="font-size:13px;font-weight:700;">${p.name} <span style="color:#94a3b8;font-size:11px;">• ${st}</span></span>
      ${(st === 'Maçta' || st === 'Oyunda') && p.roomCode ? `<button type="button" class="secondary-btn" data-watch="${p.roomCode}" style="padding:4px 10px;font-size:11px;">İzle</button>` : st === 'Lobide' ? `<button type="button" class="primary-btn" data-inv="${p.id}" style="padding:4px 10px;font-size:11px;">Davet Et</button>` : ''}
    `;
    row.querySelector('[data-inv]')?.addEventListener('click', async () => {
      if (net.currentRoom) {
        net.sendInvite(p.id, net.currentRoom.code);
        game.onAnnounce?.(`${p.name} davet edildi!`);
        return;
      }
      const rm = await net.createRoom(getPilot(), '1v1', `${getPilot()} Odası`);
      if (rm) {
        openWaiting(rm);
        net.sendInvite(p.id, rm.code);
      }
    });
    row.querySelector('[data-watch]')?.addEventListener('click', async () => {
      if (p.roomCode) {
        const rm = await net.spectateRoom(p.roomCode, getPilot());
        if (rm) {
          if (rm.status === 'playing') startMatch();
          else openWaiting(rm);
        }
      }
    });
    onlinePlayersList.appendChild(row);
  }
  if (onlinePlayersList.children.length === 0) {
    onlinePlayersList.innerHTML = '<div style="color:#64748b;font-size:13px;padding:12px;">Şu an başka çevrimiçi oyuncu yok.</div>';
  }
  } catch (err) {
    console.error('renderPlayers error:', err);
  }
};

net.onPlayersUpdate = (list) => {
  cachedPlayers = list;
  renderPlayers();
};

net.onInviteReceived = (inv) => {
  sound.playPowerUp();
  const toast = document.createElement('div');
  toast.style.cssText = 'position:fixed;top:64px;right:20px;z-index:50;background:#0f172a;border:2px solid #22d3ee;border-radius:12px;padding:12px 16px;color:#fff;box-shadow:0 0 24px rgba(34,211,238,0.4);display:flex;flex-direction:column;gap:8px;';
  toast.innerHTML = `
    <div style="font-size:13px;font-weight:700;">${inv.fromName} seni <span style="color:#22d3ee;">#${inv.roomCode}</span> odasına davet etti</div>
    <div style="display:flex;gap:8px;">
      <button type="button" class="primary-btn" style="padding:5px 12px;font-size:12px;" data-act="acc">Kabul Et</button>
      <button type="button" class="secondary-btn" style="padding:5px 12px;font-size:12px;" data-act="dec">Reddet</button>
    </div>
  `;
  toast.querySelector('[data-act="acc"]')?.addEventListener('click', async () => {
    toast.remove();
    const rm = await net.joinRoom(inv.roomCode, getPilot());
    if (rm) openWaiting(rm);
  });
  toast.querySelector('[data-act="dec"]')?.addEventListener('click', () => toast.remove());
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 12000);
};

document.querySelectorAll('#right-tab-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#right-tab-group button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = (btn as HTMLElement).dataset.tab;
    onlineRoomsList.style.display = tab === 'rooms' ? 'flex' : 'none';
    onlineTournamentsList.style.display = tab === 'tournaments' ? 'flex' : 'none';
    onlinePlayersList.style.display = tab === 'players' ? 'flex' : 'none';
    onlineStandingsList.style.display = tab === 'standings' ? 'flex' : 'none';
    onlineTournamentsList.classList.toggle('hidden', tab !== 'tournaments');
    onlinePlayersList.classList.toggle('hidden', tab !== 'players');
    onlineStandingsList.classList.toggle('hidden', tab !== 'standings');
    const filterGroup = document.getElementById('room-filter-group');
    if (filterGroup) filterGroup.style.display = tab === 'rooms' || tab === 'tournaments' ? 'flex' : 'none';
    if (tab === 'standings' && !onlineStandingsList.innerHTML.trim()) {
      const wins = Number(localStorage.getItem('neon_wins') || 0);
      const mmr = 1000 + wins * 25;
      onlineStandingsList.innerHTML = `
        <div style="padding:10px;border-radius:8px;background:rgba(30,41,59,0.75);font-size:12px;">
          <div style="font-weight:800;color:#4ade80;">1. ${getPilot()} • ${mmr} MMR (${wins}G)</div>
          <div style="color:#94a3b8;margin-top:4px;">Maç oynadıkça sıralama burada güncellenir.</div>
        </div>
      `;
    }
  });
});

const showToast = (msg: string) => {
  announcerBanner.textContent = msg;
  announcerBanner.style.display = 'block';
  announcerBanner.classList.remove('hidden');
  setTimeout(() => {
    announcerBanner.classList.add('hidden');
    announcerBanner.style.display = 'none';
  }, 1800);
};

document.getElementById('btn-copy-invite')?.addEventListener('click', () => {
  if (!net.currentRoom) return;
  const url = `${window.location.origin}/?room=${net.currentRoom.code}`;
  void navigator.clipboard?.writeText(url);
  showToast('🔗 Davet linki kopyalandı!');
  trackMetric('invitesCopied');
  const btn = document.getElementById('btn-copy-invite')!;
  btn.textContent = '✓ Kopyalandı!';
  setTimeout(() => (btn.textContent = '🔗 Davet Linki Kopyala'), 1500);
});

document.getElementById('btn-quick-online')?.addEventListener('click', async () => {
  const rm = await net.quickMatch(getPilot());
  if (rm) openWaiting(rm);
});

document.querySelectorAll<HTMLButtonElement>('[data-lobby-theme]').forEach((btn) => {
  if (btn.dataset.lobbyTheme === (localStorage.getItem('neon_theme') || 'cyber')) btn.classList.add('active');
  btn.addEventListener('click', () => {
    const t = (btn.dataset.lobbyTheme || 'cyber') as typeof config.theme;
    config.theme = t;
    localStorage.setItem('neon_theme', t);
    document.querySelectorAll('[data-lobby-theme]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    game.resetMatch({ ...config });
  });
});

const previewCanvas = document.getElementById('settings-arena-preview') as HTMLCanvasElement | null;
if (previewCanvas) {
  const pCtx = previewCanvas.getContext('2d');
  let pt = 0;
  const themeBg: Record<string, [string, string]> = {
    cyber: ['#050814', '#0f172a'],
    classic: ['#050814', '#0f172a'],
    ice: ['#c8ebff', '#9cd4f5'],
    lava: ['#2a0808', '#450a0a'],
    emerald: ['#022c22', '#064e3b'],
    carbon: ['#18181b', '#27272a'],
  };
  const drawSettingsPreview = () => {
    if (pCtx && !document.getElementById('nav-settings-view')?.classList.contains('hidden')) {
      pt += 0.035;
      const w = previewCanvas.width;
      const h = previewCanvas.height;
      const [c0, c1] = themeBg[config.theme || 'cyber'] || themeBg.cyber;
      const g = pCtx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, c0);
      g.addColorStop(1, c1);
      pCtx.fillStyle = g;
      pCtx.fillRect(0, 0, w, h);
      pCtx.strokeStyle = config.theme === 'ice' ? 'rgba(15,23,42,0.28)' : 'rgba(34,211,238,0.35)';
      pCtx.lineWidth = 2;
      pCtx.strokeRect(4, 4, w - 8, h - 8);
      pCtx.beginPath();
      pCtx.moveTo(w / 2, 4);
      pCtx.lineTo(w / 2, h - 4);
      pCtx.stroke();
      pCtx.beginPath();
      pCtx.arc(w / 2, h / 2, 34, 0, Math.PI * 2);
      pCtx.stroke();
      pCtx.fillStyle = '#22d3ee';
      pCtx.fillRect(2, h * 0.3, 6, h * 0.4);
      pCtx.fillStyle = '#f472b6';
      pCtx.fillRect(w - 8, h * 0.3, 6, h * 0.4);
      const p1y = h / 2 + Math.sin(pt * 1.4) * 42;
      const p2y = h / 2 + Math.cos(pt * 1.1) * 42;
      pCtx.fillStyle = config.p1Color || '#22d3ee';
      pCtx.beginPath();
      pCtx.arc(46, p1y, 13, 0, Math.PI * 2);
      pCtx.fill();
      pCtx.fillStyle = '#f472b6';
      pCtx.beginPath();
      pCtx.arc(w - 46, p2y, 13, 0, Math.PI * 2);
      pCtx.fill();
      const px = w / 2 + Math.sin(pt * 2.1) * 110;
      const py = h / 2 + Math.cos(pt * 2.7) * 58;
      pCtx.fillStyle = '#fbbf24';
      pCtx.beginPath();
      pCtx.arc(px, py, 8, 0, Math.PI * 2);
      pCtx.fill();
    }
    requestAnimationFrame(drawSettingsPreview);
  };
  requestAnimationFrame(drawSettingsPreview);
}

document.getElementById('btn-revert-settings')?.addEventListener('click', () => {
  config.theme = (localStorage.getItem('neon_theme') || 'cyber') as typeof config.theme;
  config.p1Color = localStorage.getItem('neon_p1_color') || '#22d3ee';
  showToast('↩️ Değişiklikler geri alındı');
});

document.getElementById('btn-reset-settings')?.addEventListener('click', () => {
  config.theme = 'cyber';
  config.p1Color = '#22d3ee';
  localStorage.setItem('neon_theme', 'cyber');
  localStorage.setItem('neon_p1_color', '#22d3ee');
  game.resetMatch({ ...config });
  showToast('🔄 Varsayılan ayarlara dönüldü');
});

const lobbyPreviewCanvas = document.getElementById('lobby-arena-preview') as HTMLCanvasElement | null;
if (lobbyPreviewCanvas) {
  const lpCtx = lobbyPreviewCanvas.getContext('2d');
  let lpt = 0;
  const lpThemeBg: Record<string, [string, string]> = {
    cyber: ['#050814', '#0f172a'],
    classic: ['#050814', '#0f172a'],
    ice: ['#c8ebff', '#9cd4f5'],
    lava: ['#2a0808', '#450a0a'],
    emerald: ['#022c22', '#064e3b'],
    carbon: ['#18181b', '#27272a'],
  };
  const drawLobbyPreview = () => {
    if (lpCtx && !lobbyOverlay.classList.contains('hidden')) {
      lpt += 0.032;
      const w = lobbyPreviewCanvas.width;
      const h = lobbyPreviewCanvas.height;
      const tKey = localStorage.getItem('neon_theme') || config.theme || 'cyber';
      const [c0, c1] = lpThemeBg[tKey] || lpThemeBg.cyber;
      const g = lpCtx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, c0);
      g.addColorStop(1, c1);
      lpCtx.fillStyle = g;
      lpCtx.fillRect(0, 0, w, h);
      // Perspective grid
      lpCtx.strokeStyle = tKey === 'ice' ? 'rgba(15,23,42,0.12)' : 'rgba(0,240,255,0.12)';
      lpCtx.lineWidth = 1;
      for (let gx = 0; gx <= w; gx += 46) {
        lpCtx.beginPath();
        lpCtx.moveTo(gx, 0);
        lpCtx.lineTo(w / 2 + (gx - w / 2) * 1.15, h);
        lpCtx.stroke();
      }
      for (let gy = 0; gy <= h; gy += 34) {
        lpCtx.beginPath();
        lpCtx.moveTo(0, gy);
        lpCtx.lineTo(w, gy);
        lpCtx.stroke();
      }
      // Arena border & center line
      lpCtx.strokeStyle = tKey === 'ice' ? 'rgba(15,23,42,0.35)' : 'rgba(0,240,255,0.5)';
      lpCtx.lineWidth = 2.5;
      lpCtx.strokeRect(8, 8, w - 16, h - 16);
      lpCtx.beginPath();
      lpCtx.moveTo(w / 2, 8);
      lpCtx.lineTo(w / 2, h - 8);
      lpCtx.stroke();
      lpCtx.beginPath();
      lpCtx.arc(w / 2, h / 2, 54, 0, Math.PI * 2);
      lpCtx.stroke();
      // Center energy core & stadium pulse ring
      const pulseR = 54 + Math.sin(lpt * 2.5) * 6;
      lpCtx.save();
      lpCtx.strokeStyle = 'rgba(0,240,255,0.45)';
      lpCtx.lineWidth = 2;
      lpCtx.setLineDash([10, 8]);
      lpCtx.lineDashOffset = -lpt * 24;
      lpCtx.beginPath();
      lpCtx.arc(w / 2, h / 2, pulseR, 0, Math.PI * 2);
      lpCtx.stroke();
      lpCtx.restore();
      lpCtx.fillStyle = 'rgba(0,240,255,0.35)';
      lpCtx.font = 'bold 28px sans-serif';
      lpCtx.textAlign = 'center';
      lpCtx.textBaseline = 'middle';
      lpCtx.fillText('⚡', w / 2, h / 2);
      // Glowing goals with net pattern
      lpCtx.save();
      lpCtx.shadowBlur = 18;
      lpCtx.shadowColor = '#00f0ff';
      lpCtx.fillStyle = 'rgba(0,240,255,0.22)';
      lpCtx.fillRect(6, h * 0.25, 14, h * 0.5);
      lpCtx.fillStyle = '#00f0ff';
      lpCtx.fillRect(4, h * 0.25, 5, h * 0.5);
      lpCtx.shadowColor = '#ff00a8';
      lpCtx.fillStyle = 'rgba(255,0,168,0.22)';
      lpCtx.fillRect(w - 20, h * 0.25, 14, h * 0.5);
      lpCtx.fillStyle = '#ff00a8';
      lpCtx.fillRect(w - 9, h * 0.25, 5, h * 0.5);
      lpCtx.restore();
      // 3D ringed glowing paddles
      const p1y = h / 2 + Math.sin(lpt * 1.5) * 68;
      const p2y = h / 2 + Math.cos(lpt * 1.2) * 68;
      const draw3DPaddle = (x: number, y: number, col: string) => {
        lpCtx.save();
        lpCtx.shadowBlur = 18;
        lpCtx.shadowColor = col;
        lpCtx.fillStyle = col;
        lpCtx.beginPath();
        lpCtx.arc(x, y, 22, 0, Math.PI * 2);
        lpCtx.fill();
        lpCtx.strokeStyle = '#ffffff';
        lpCtx.lineWidth = 2.5;
        lpCtx.beginPath();
        lpCtx.arc(x, y, 13, 0, Math.PI * 2);
        lpCtx.stroke();
        lpCtx.restore();
      };
      draw3DPaddle(88, p1y, config.p1Color || '#00f0ff');
      draw3DPaddle(w - 88, p2y, '#ff00a8');
      // Energy puck with trail
      const px = w / 2 + Math.sin(lpt * 2.3) * (w * 0.32);
      const py = h / 2 + Math.cos(lpt * 2.9) * (h * 0.3);
      for (let ti = 5; ti >= 1; ti--) {
        const tt = lpt - ti * 0.04;
        const tx = w / 2 + Math.sin(tt * 2.3) * (w * 0.32);
        const ty = h / 2 + Math.cos(tt * 2.9) * (h * 0.3);
        lpCtx.fillStyle = `rgba(251,191,36,${0.12 * (6 - ti)})`;
        lpCtx.beginPath();
        lpCtx.arc(tx, ty, 12 - ti * 1.4, 0, Math.PI * 2);
        lpCtx.fill();
      }
      lpCtx.save();
      lpCtx.shadowBlur = 16;
      lpCtx.shadowColor = '#fbbf24';
      lpCtx.fillStyle = '#fbbf24';
      lpCtx.beginPath();
      lpCtx.arc(px, py, 12, 0, Math.PI * 2);
      lpCtx.fill();
      lpCtx.restore();
    }
    requestAnimationFrame(drawLobbyPreview);
  };
  requestAnimationFrame(drawLobbyPreview);
}

const urlRoom = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase();
if (urlRoom) {
  const codeInp = document.getElementById('room-code-input') as HTMLInputElement | null;
  if (codeInp) codeInp.value = urlRoom;
  const autoJoinFromUrl = async () => {
    const rm = await net.joinRoom(urlRoom, getPilot());
    if (rm) {
      trackMetric('inviteJoins');
      openWaiting(rm);
    }
    else {
      const spec = await net.spectateRoom(urlRoom, getPilot());
      if (spec) {
        if (spec.status === 'playing') startMatch();
        else openWaiting(spec);
      }
    }
  };
  if (net.socket.connected) void autoJoinFromUrl();
  else net.socket.once('connect', () => void autoJoinFromUrl());
}

let last = performance.now();
const loop = (now: number) => {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  game.step(dt);
  if (config.mode === 'onlineHost' && !game.isPaused()) {
    net.sendStateSync(game.getSyncState());
  } else if (config.mode === 'onlineGuest' && !game.isPaused()) {
    const p2 = game.getP2Pos();
    net.sendPaddleSync(p2.x, p2.y);
  }
  game.render();
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);

const announcerBanner = document.getElementById('announcer-banner')!;
const finishAnalysis = document.getElementById('finish-analysis')!;

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !settingsModal.classList.contains('hidden')) {
    settingsModal.classList.add('hidden');
    settingsModal.style.display = 'none';
    return;
  }
  if (e.key === '1') game.triggerEmote('😂');
  if (e.key === '2') game.triggerEmote('😎');
  if (e.key === '3') game.triggerEmote('🔥');
  if (e.key === '4') game.triggerEmote('👏');
  if (e.key === '5') game.triggerEmote('🥶');
  if (e.key === '6') game.triggerEmote('GG');
});

document.querySelectorAll('#layout-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#layout-group button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    config.arenaLayout = (btn as HTMLElement).dataset.layout as any;
  });
});

game.onAnnounce = (text) => {
  announcerBanner.textContent = text;
  announcerBanner.style.display = 'block';
  announcerBanner.classList.remove('hidden');
  setTimeout(() => {
    announcerBanner.classList.add('hidden');
    announcerBanner.style.display = 'none';
  }, 1200);
};

game.onMatchAnalysis = (a) => {
  trackMetric('matchesCompleted');
  finishAnalysis.innerHTML = `
    <div>⚡ En Hızlı Şut: <b>${a.maxKmh} KM/S</b></div>
    <div>🎯 Şut / İsabet: <b>${a.shots} / ${a.shotsOnTarget}</b></div>
    <div>🧤 Kurtarış: <b>${a.saves}</b></div>
    <div>🛡️ Savunma: <b>${a.defenseSec} sn</b></div>
    <div>🔥 Son 15sn Gol: <b>${a.overdriveGoals}</b></div>
    <div>🏆 Lig Puanı: <b>+${a.shotsOnTarget * 5 + 15} XP</b></div>
  `;
  const hmCanvas = document.getElementById('shot-heatmap') as HTMLCanvasElement | null;
  const coachEl = document.getElementById('ai-coach-tip');
  const pts = a.shotHeatmap || [];
  if (hmCanvas) {
    const ctx = hmCanvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, hmCanvas.width, hmCanvas.height);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.strokeRect(2, 2, hmCanvas.width - 4, hmCanvas.height - 4);
      for (const pt of pts) {
        ctx.fillStyle = 'rgba(251,191,36,0.75)';
        ctx.beginPath();
        ctx.arc(pt.x * hmCanvas.width, pt.y * hmCanvas.height, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (coachEl) {
    const topC = pts.filter((p) => p.y < 0.35).length;
    const botC = pts.filter((p) => p.y > 0.65).length;
    coachEl.textContent = topC > botC + 2 ? '🧠 AI Koç: Şutlarının çoğu üst koridordan geldi, alt köşeyi dene!' : botC > topC + 2 ? '🧠 AI Koç: Şutlarının çoğu alt koridordan geldi, üst köşeyi dene!' : '🧠 AI Koç: Harika koridor çeşitliliği!';
  }
};

const ltabUpgrade = document.getElementById('ltab-upgrade')!;
const ltabProfile = document.getElementById('ltab-profile')!;

const renderLeftPanels = () => {
  const coins = Number(localStorage.getItem('neon_xp') || 0);
  const up = config.upgrades || { speed: 0, power: 0, spin: 0, recharge: 0 };
  const curTheme = localStorage.getItem('neon_theme') || 'neon';
  const curPuck = localStorage.getItem('neon_puck') || 'gold';
  const curPColor = localStorage.getItem('neon_p1_color') || '#22d3ee';
  const curPStyle = localStorage.getItem('neon_paddle_style') || 'classic';

  const themes = [
    { id: 'neon', label: 'Gece Neon', bg: '#070b14', line: '#22d3ee' },
    { id: 'ice', label: 'Buz Arenası', bg: '#0f2942', line: '#7dd3fc' },
    { id: 'emerald', label: 'Zümrüt Stadyum', bg: '#052e16', line: '#4ade80' },
    { id: 'lava', label: 'Volkan / Lav', bg: '#2a0a0a', line: '#fb923c' },
    { id: 'carbon', label: 'Gümüş Karbon', bg: '#18181b', line: '#e4e4e7' },
  ];
  const pucks = [
    { id: 'gold', label: 'Altın Enerji', color: '#fbbf24' },
    { id: 'ice', label: 'Buz Kristali', color: '#38bdf8' },
    { id: 'fire', label: 'Ateş Topu', color: '#f97316' },
    { id: 'emerald', label: 'Zümrüt Plazma', color: '#4ade80' },
    { id: 'purple', label: 'Mor Kozmos', color: '#c084fc' },
    { id: 'classic', label: 'Klasik Turnuva', color: '#ffffff' },
  ];
  const pColors = [
    { id: '#22d3ee', label: 'Siber Mavi' },
    { id: '#ef4444', label: 'Kızıl Plazma' },
    { id: '#fbbf24', label: 'Altın Taç' },
    { id: '#4ade80', label: 'Zümrüt Yeşil' },
    { id: '#c084fc', label: 'Mor Neon' },
    { id: '#f8fafc', label: 'Titanyum Beyaz' },
  ];
  const pStyles = [
    { id: 'classic', label: 'Klasik Disk' },
    { id: 'turbine', label: 'Türbin / Pervane' },
    { id: 'ring', label: 'Çift Halka' },
    { id: 'star', label: 'Yıldız / Şimşek' },
  ];

  ltabUpgrade.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div style="font-weight:900;color:#fbbf24;font-size:14px;">🎨 Arena, Top & Raket Özelleştirme</div>
        <span style="font-size:11px;color:#4ade80;">Tüm Öğeler Açık • XP: ${coins}</span>
      </div>
      <canvas id="upgrade-mini-preview" width="360" height="120" style="width:100%;max-width:420px;height:120px;border-radius:10px;border:1px solid rgba(255,255,255,0.15);align-self:center;"></canvas>
      <div>
        <div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">Saha Teması (5)</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${themes.map((t) => `<button type="button" class="${curTheme === t.id ? 'primary-btn' : 'secondary-btn'}" data-up-theme="${t.id}" style="padding:4px 10px;font-size:11px;">${t.label}</button>`).join('')}
        </div>
      </div>
      <div>
        <div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">Top Tasarımı (6)</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${pucks.map((p) => `<button type="button" class="${curPuck === p.id ? 'primary-btn' : 'secondary-btn'}" data-up-puck="${p.id}" style="padding:4px 10px;font-size:11px;"><span style="color:${p.color};">●</span> ${p.label}</button>`).join('')}
        </div>
      </div>
      <div>
        <div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">Raket Rengi (6)</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${pColors.map((c) => `<button type="button" class="${curPColor === c.id ? 'primary-btn' : 'secondary-btn'}" data-up-pcolor="${c.id}" style="padding:4px 10px;font-size:11px;"><span style="color:${c.id};">■</span> ${c.label}</button>`).join('')}
        </div>
      </div>
      <div>
        <div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">Raket Stili (4)</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${pStyles.map((s) => `<button type="button" class="${curPStyle === s.id ? 'primary-btn' : 'secondary-btn'}" data-up-pstyle="${s.id}" style="padding:4px 10px;font-size:11px;">${s.label}</button>`).join('')}
        </div>
      </div>
      <div style="border-top:1px solid rgba(255,255,255,0.1);padding-top:10px;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;">
        ${(['speed', 'power', 'spin', 'recharge'] as const).map((k) => {
          const names = { speed: 'Hız', power: 'Şut Gücü', spin: 'Falso', recharge: 'Enerji Dolumu' };
          return `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-radius:10px;background:rgba(7,11,24,0.65);border:1px solid rgba(255,255,255,0.08);"><span>${names[k]} (${up[k]}/5)</span><button type="button" class="secondary-btn" data-up="${k}" style="padding:4px 10px;font-size:11px;white-space:nowrap;">+1 (50 XP)</button></div>`;
        }).join('')}
      </div>
    </div>
  `;

  const mini = ltabUpgrade.querySelector('#upgrade-mini-preview') as HTMLCanvasElement | null;
  if (mini) {
    const mctx = mini.getContext('2d');
    if (mctx) {
      const th = themes.find((t) => t.id === curTheme) || themes[0];
      const pk = pucks.find((p) => p.id === curPuck) || pucks[0];
      mctx.fillStyle = th.bg;
      mctx.fillRect(0, 0, mini.width, mini.height);
      mctx.strokeStyle = th.line;
      mctx.lineWidth = 2;
      mctx.strokeRect(6, 6, mini.width - 12, mini.height - 12);
      mctx.beginPath();
      mctx.moveTo(mini.width / 2, 6);
      mctx.lineTo(mini.width / 2, mini.height - 6);
      mctx.stroke();
      mctx.beginPath();
      mctx.arc(mini.width / 2, mini.height / 2, 22, 0, Math.PI * 2);
      mctx.stroke();
      // Left paddle
      mctx.fillStyle = curPColor;
      mctx.beginPath();
      mctx.arc(70, mini.height / 2, 16, 0, Math.PI * 2);
      mctx.fill();
      if (curPStyle === 'ring') {
        mctx.strokeStyle = '#fff';
        mctx.beginPath();
        mctx.arc(70, mini.height / 2, 9, 0, Math.PI * 2);
        mctx.stroke();
      }
      // Puck
      mctx.fillStyle = pk.color;
      mctx.beginPath();
      mctx.arc(mini.width / 2, mini.height / 2, 9, 0, Math.PI * 2);
      mctx.fill();
    }
  }

  ltabUpgrade.querySelectorAll('[data-up-theme]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = (b as HTMLElement).dataset.upTheme!;
      localStorage.setItem('neon_theme', id);
      config.theme = id as any;
      game.setTheme(id as any);
      renderLeftPanels();
    });
  });
  ltabUpgrade.querySelectorAll('[data-up-puck]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = (b as HTMLElement).dataset.upPuck!;
      game.setPuckSkin(id);
      renderLeftPanels();
    });
  });
  ltabUpgrade.querySelectorAll('[data-up-pcolor]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = (b as HTMLElement).dataset.upPcolor!;
      localStorage.setItem('neon_p1_color', id);
      config.p1Color = id;
      game.setP1Color(id);
      (net as any).socket?.emit('set_cosmetics', { color: id, style: curPStyle });
      renderLeftPanels();
    });
  });
  ltabUpgrade.querySelectorAll('[data-up-pstyle]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = (b as HTMLElement).dataset.upPstyle!;
      game.setPaddleStyle(id);
      (net as any).socket?.emit('set_cosmetics', { color: curPColor, style: id });
      renderLeftPanels();
    });
  });
  ltabUpgrade.querySelectorAll('[data-up]').forEach((b) => {
    b.addEventListener('click', () => {
      const k = (b as HTMLElement).dataset.up as keyof typeof up;
      if (up[k] < 5 && coins >= 50) {
        localStorage.setItem('neon_xp', String(coins - 50));
        up[k]++;
        renderLeftPanels();
      }
    });
  });

  const mmr = Number(localStorage.getItem('neon_elo') || 1000);
  const league = getLeagueTier(mmr).name;
  const avatarList = ['⚡', '🔥', '❄️', '🎯', '👑', '🤖', '🦊', '🛡️'];
  const curAvatar = localStorage.getItem('neon_avatar') || '⚡';
  const curName = (document.getElementById('pilot-name') as HTMLInputElement)?.value.trim() || localStorage.getItem('neon_pilot') || localStorage.getItem('neon_name') || 'Pilot';
  const curCity = localStorage.getItem('neon_city') || '';
  const curBio = localStorage.getItem('neon_bio') || '';
  const vc = Number(localStorage.getItem('neon_vc') || 0);
  const streak = Number(localStorage.getItem('neon_streak') || 0);
  const nextLeagueMmr = mmr < 1000 ? 1000 : mmr < 1200 ? 1200 : mmr < 1400 ? 1400 : mmr < 1600 ? 1600 : 2000;
  const mmrLeft = Math.max(0, nextLeagueMmr - mmr);
  const mmrPct = Math.min(100, Math.round((mmr / nextLeagueMmr) * 100));
  const level = Math.floor(coins / 100) + 1;
  const xpPct = Math.min(100, coins % 100);

  let hist: { opp: string; score: string; res: string; kmh: number; mode?: string; time?: string }[] = [];
  try {
    hist = JSON.parse(localStorage.getItem('neon_history') || '[]');
  } catch {
    hist = [];
  }
  const wins = hist.filter((h) => h.res === 'G' || h.res === 'W').length;
  const losses = hist.filter((h) => h.res === 'M' || h.res === 'L').length;
  const totalMatches = hist.length;
  const winRate = totalMatches ? Math.round((wins / totalMatches) * 100) : 0;
  const maxKmh = hist.reduce((m, h) => Math.max(m, Number(h.kmh) || 0), 0);

  const histHtml = hist.length
    ? hist.slice(0, 10).map((h) => {
        const isWin = h.res === 'G' || h.res === 'W';
        const isDraw = h.res === 'B' || h.res === 'D';
        const badge = isWin ? 'GALİBİYET' : isDraw ? 'BERABERLİK' : 'MAĞLUBİYET';
        const accent = isWin ? '#22c55e' : isDraw ? '#94a3b8' : '#ef4444';
        const oppName = !h.opp || h.opp === 'Pilot' ? 'AI BOT' : h.opp;
        return `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;background:rgba(15,23,42,0.85);border-radius:8px;border-left:4px solid ${accent};border-top:1px solid rgba(255,255,255,0.06);border-right:1px solid rgba(255,255,255,0.06);border-bottom:1px solid rgba(255,255,255,0.06);">
          <span style="padding:2px 6px;border-radius:6px;background:${accent}22;color:${accent};border:1px solid ${accent}66;font-weight:800;font-size:10px;flex-shrink:0;">${badge}</span>
          <div style="font-size:12px;font-weight:900;color:#ffffff;letter-spacing:0.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${curName} ${h.score} ${oppName}</div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px;flex-shrink:0;">
            ${h.kmh ? `<span style="font-size:10px;font-weight:800;color:#38bdf8;background:rgba(56,189,248,0.12);padding:1px 6px;border-radius:999px;">⚡ ${h.kmh} KM/S</span>` : ''}
            <span style="font-size:9px;color:#94a3b8;">${h.mode || 'Hızlı Maç'}${h.time ? ` • ${h.time}` : ''}</span>
          </div>
        </div>`;
      }).join('')
    : '<div style="grid-column:1/-1;font-size:11px;color:#64748b;padding:12px;text-align:center;background:rgba(15,23,42,0.5);border-radius:8px;">Henüz maç geçmişi yok.</div>';

  ltabProfile.innerHTML = `
    <div style="width:100%;max-width:980px;margin:0 auto;display:flex;flex-direction:column;gap:14px;">
      <div style="display:flex;flex-direction:column;gap:14px;background:linear-gradient(135deg,rgba(15,23,42,0.94),rgba(30,41,59,0.8));border:1px solid rgba(56,189,248,0.22);border-radius:16px;padding:18px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:14px;">
            <button id="prof-avatar-btn" type="button" title="Avatarı değiştir" style="width:56px;height:56px;border-radius:14px;background:rgba(56,189,248,0.14);border:1px solid rgba(56,189,248,0.4);font-size:28px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${curAvatar}</button>
            <div style="min-width:0;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span style="font-size:18px;font-weight:900;color:#f8fafc;">${curName}</span>
                ${curCity ? `<span style="font-size:11px;color:#94a3b8;">📍 ${curCity}</span>` : ''}
              </div>
              <div style="font-size:12px;font-weight:800;color:#4ade80;margin-top:3px;">${league} • ${mmr} MMR • <span style="display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;background:#fbbf24;color:#0f172a;font-size:9px;font-weight:900;vertical-align:middle;">V</span> ${vc} VC</div>
              ${curBio ? `<div style="font-size:11px;color:#94a3b8;margin-top:3px;">${curBio}</div>` : ''}
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <button id="btn-toggle-prof-edit" type="button" class="secondary-btn" style="padding:6px 12px;font-size:11px;">✏️ Profili Düzenle</button>
            <button id="btn-logout" type="button" class="secondary-btn" style="padding:6px 12px;font-size:11px;color:#f87171;">🚪 Çıkış Yap</button>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;">
          <div style="display:flex;flex-direction:column;gap:4px;">
            <div style="display:flex;justify-content:space-between;font-size:11px;color:#cbd5e1;font-weight:700;">
              <span>🏆 ${league}</span><span>Sonraki Lige: ${mmrLeft} MMR</span>
            </div>
            <div style="height:6px;background:rgba(255,255,255,0.08);border-radius:999px;overflow:hidden;">
              <div style="height:100%;width:${mmrPct}%;background:linear-gradient(90deg,#38bdf8,#4ade80);border-radius:999px;"></div>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:4px;">
            <div style="display:flex;justify-content:space-between;font-size:11px;color:#cbd5e1;font-weight:700;">
              <span>⚡ Seviye ${level}</span><span>${xpPct}/100 XP</span>
            </div>
            <div style="height:6px;background:rgba(255,255,255,0.08);border-radius:999px;overflow:hidden;">
              <div style="height:100%;width:${xpPct}%;background:linear-gradient(90deg,#a78bfa,#f472b6);border-radius:999px;"></div>
            </div>
          </div>
        </div>

        <div class="prof-stats-6grid">
          <div style="background:rgba(15,23,42,0.75);border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:8px;text-align:center;">
            <div style="font-size:10px;color:#94a3b8;">Maç</div>
            <div style="font-size:15px;font-weight:900;color:#f8fafc;">${totalMatches}</div>
          </div>
          <div style="background:rgba(15,23,42,0.75);border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:8px;text-align:center;">
            <div style="font-size:10px;color:#94a3b8;">G / M</div>
            <div style="font-size:15px;font-weight:900;color:#4ade80;">${wins}/<span style="color:#f87171;">${losses}</span></div>
          </div>
          <div style="background:rgba(15,23,42,0.75);border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:8px;text-align:center;">
            <div style="font-size:10px;color:#94a3b8;">Kazanma</div>
            <div style="font-size:15px;font-weight:900;color:#fbbf24;">%${winRate}</div>
          </div>
          <div style="background:rgba(15,23,42,0.75);border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:8px;text-align:center;">
            <div style="font-size:10px;color:#94a3b8;">En Hızlı</div>
            <div style="font-size:14px;font-weight:900;color:#38bdf8;">${maxKmh} KM/S</div>
          </div>
          <div style="background:rgba(15,23,42,0.75);border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:8px;text-align:center;">
            <div style="font-size:10px;color:#94a3b8;">Seri</div>
            <div style="font-size:15px;font-weight:900;color:#fb923c;">🔥 ${streak}</div>
          </div>
          <div style="background:rgba(15,23,42,0.75);border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:8px;text-align:center;">
            <div style="font-size:10px;color:#94a3b8;">Başarım</div>
            <div style="font-size:14px;font-weight:900;color:#a78bfa;">${(wins >= 1 ? 1 : 0) + (maxKmh >= 150 ? 1 : 0) + (streak >= 3 ? 1 : 0) + (totalMatches >= 10 ? 1 : 0)}/4</div>
          </div>
        </div>
      </div>

      <div id="prof-edit-box" class="hidden" style="display:none;grid-template-columns:1fr 1.5fr auto;gap:8px;background:rgba(15,23,42,0.85);padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,0.1);align-items:center;">
        <input id="prof-city" value="${curCity}" placeholder="Şehir / Ülke" style="padding:5px 8px;border-radius:6px;background:#020617;color:#fff;border:1px solid rgba(255,255,255,0.15);font-size:11px;" />
        <input id="prof-bio" value="${curBio}" placeholder="Kısa Bio / Slogan..." style="padding:5px 8px;border-radius:6px;background:#020617;color:#fff;border:1px solid rgba(255,255,255,0.15);font-size:11px;" />
        <button id="btn-save-prof" type="button" class="primary-btn" style="padding:5px 12px;font-size:11px;">Kaydet</button>
      </div>

      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <button id="btn-tab-hist" type="button" class="primary-btn" style="padding:6px 12px;font-size:12px;">📜 Son 10 Maç</button>
        <button id="btn-tab-h2h" type="button" class="secondary-btn" style="padding:6px 12px;font-size:12px;">⚔️ Rekabetler (H2H)</button>
        <button id="btn-tab-medals" type="button" class="secondary-btn" style="padding:6px 12px;font-size:12px;">🏅 Madalyalar</button>
      </div>

      <div id="prof-hist-panel" style="display:flex;flex-direction:column;gap:8px;max-height:240px;overflow-y:auto;">${histHtml}</div>
      <div id="prof-h2h-panel" style="display:none;flex-direction:column;gap:8px;max-height:240px;overflow-y:auto;"></div>
      <div id="prof-medals-panel" style="display:none;flex-direction:column;gap:8px;max-height:240px;overflow-y:auto;"></div>
    </div>
  `;

  let h2hRecords: Record<string, {
    totalMatches: number;
    wins: number;
    draws: number;
    losses: number;
    myPoints: number;
    oppPoints: number;
    goalsFor: number;
    goalsAgainst: number;
    lastMatches: { res: string; score: string; kmh: number; date?: string }[];
  }> = {};
  try {
    h2hRecords = JSON.parse(localStorage.getItem('h2hRecords') || '{}');
  } catch {
    h2hRecords = {};
  }
  const h2hPanel = ltabProfile.querySelector('#prof-h2h-panel') as HTMLElement | null;
  const histPanel = ltabProfile.querySelector('#prof-hist-panel') as HTMLElement | null;
  const btnTabHist = ltabProfile.querySelector('#btn-tab-hist') as HTMLButtonElement | null;
  const btnTabH2h = ltabProfile.querySelector('#btn-tab-h2h') as HTMLButtonElement | null;

  if (h2hPanel) {
    const entries = Object.entries(h2hRecords);
    h2hPanel.innerHTML = entries.length
      ? entries.map(([oppName, r], idx) => {
          const diff = r.goalsFor - r.goalsAgainst;
          const formHtml = (r.lastMatches || []).slice(0, 5).map((m) => {
            const c = m.res === 'G' ? '#22c55e' : m.res === 'B' ? '#eab308' : '#ef4444';
            return `<span style="width:18px;height:18px;border-radius:4px;background:${c}22;color:${c};border:1px solid ${c}66;display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:10px;">${m.res}</span>`;
          }).join('');
          const detailHtml = (r.lastMatches || []).map((m) =>
            `<div style="display:flex;justify-content:space-between;font-size:10px;color:#cbd5e1;padding:3px 0;border-bottom:1px solid rgba(255,255,255,0.05);"><span><b>[${m.res}]</b> ${m.score}</span><span>⚡ ${m.kmh || 0} KM/S • ${m.date || ''}</span></div>`
          ).join('');
          return `<div class="h2h-card" data-h2h-idx="${idx}" style="background:rgba(15,23,42,0.85);border:1px solid rgba(56,189,248,0.2);border-radius:10px;padding:10px;cursor:pointer;">
            <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;">
              <div style="font-weight:800;color:#38bdf8;font-size:12px;">Sen (${r.myPoints}P)</div>
              <div style="text-align:center;">
                <div style="font-size:16px;font-weight:900;color:#fff;">${r.wins} - ${r.losses}</div>
                <div style="font-size:10px;color:#94a3b8;">Gol: ${r.goalsFor}-${r.goalsAgainst} (${diff >= 0 ? '+' : ''}${diff})</div>
              </div>
              <div style="font-weight:800;color:#f472b6;font-size:12px;text-align:right;">${oppName} (${r.oppPoints}P)</div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
              <div style="display:flex;gap:4px;">${formHtml}</div>
              <span style="font-size:10px;color:#64748b;">Detaylar ▾</span>
            </div>
            <div id="h2h-detail-${idx}" style="display:none;margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08);">${detailHtml}</div>
          </div>`;
        }).join('')
      : '<div style="font-size:11px;color:#64748b;padding:14px;text-align:center;background:rgba(15,23,42,0.5);border-radius:8px;">Henüz arkadaşlarınla online maç yok. Bir oda kurup rövanş başlatabilirsin.</div>';

    h2hPanel.querySelectorAll('.h2h-card').forEach((card) => {
      card.addEventListener('click', () => {
        const idx = (card as HTMLElement).dataset.h2hIdx;
        const det = h2hPanel.querySelector(`#h2h-detail-${idx}`) as HTMLElement | null;
        if (det) det.style.display = det.style.display === 'none' ? 'block' : 'none';
      });
    });
  }

  const medalsPanel = ltabProfile.querySelector('#prof-medals-panel') as HTMLElement | null;
  const btnTabMedals = ltabProfile.querySelector('#btn-tab-medals') as HTMLButtonElement | null;

  btnTabHist?.addEventListener('click', () => {
    if (histPanel) histPanel.style.display = 'flex';
    if (h2hPanel) h2hPanel.style.display = 'none';
    if (medalsPanel) medalsPanel.style.display = 'none';
    btnTabHist.className = 'primary-btn';
    if (btnTabH2h) btnTabH2h.className = 'secondary-btn';
    if (btnTabMedals) btnTabMedals.className = 'secondary-btn';
  });

  btnTabH2h?.addEventListener('click', () => {
    if (histPanel) histPanel.style.display = 'none';
    if (h2hPanel) h2hPanel.style.display = 'flex';
    if (medalsPanel) medalsPanel.style.display = 'none';
    btnTabH2h.className = 'primary-btn';
    if (btnTabHist) btnTabHist.className = 'secondary-btn';
    if (btnTabMedals) btnTabMedals.className = 'secondary-btn';
  });

  btnTabMedals?.addEventListener('click', () => {
    if (histPanel) histPanel.style.display = 'none';
    if (h2hPanel) h2hPanel.style.display = 'none';
    if (medalsPanel) {
      medalsPanel.style.display = 'flex';
      let medals: any[] = [];
      try { medals = JSON.parse(localStorage.getItem('neon_medals') || '[]'); } catch {}
      medalsPanel.innerHTML = medals.length > 0
        ? medals.map((m) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(15,23,42,0.85);border:1px solid rgba(251,191,36,0.3);"><span style="font-size:13px;font-weight:800;color:#fbbf24;">🏅 ${m.label || m.league}</span><span style="font-size:11px;color:#94a3b8;">${m.league} • #${m.rank} (${m.weekId || ''})</span></div>`).join('')
        : '<div style="font-size:12px;color:#64748b;padding:16px;text-align:center;background:rgba(15,23,42,0.5);border-radius:10px;">Henüz lig madalyası kazanılmadı.</div>';
    }
    btnTabMedals.className = 'primary-btn';
    if (btnTabHist) btnTabHist.className = 'secondary-btn';
    if (btnTabH2h) btnTabH2h.className = 'secondary-btn';
  });

  ltabProfile.querySelector('#prof-avatar-btn')?.addEventListener('click', () => {
    const idx = avatarList.indexOf(localStorage.getItem('neon_avatar') || '⚡');
    const next = avatarList[(idx + 1) % avatarList.length];
    localStorage.setItem('neon_avatar', next);
    const navBadge = document.getElementById('nav-avatar-badge');
    if (navBadge) navBadge.textContent = next;
    (net as any).socket?.emit('set_avatar', next);
    renderLeftPanels();
  });

  ltabProfile.querySelector('#btn-toggle-prof-edit')?.addEventListener('click', () => {
    const box = ltabProfile.querySelector('#prof-edit-box') as HTMLElement | null;
    if (!box) return;
    const isHidden = box.style.display === 'none';
    box.style.display = isHidden ? 'grid' : 'none';
    box.classList.toggle('hidden', !isHidden);
  });

  ltabProfile.querySelector('#btn-save-prof')?.addEventListener('click', () => {
    const city = (ltabProfile.querySelector('#prof-city') as HTMLInputElement)?.value || '';
    const bio = (ltabProfile.querySelector('#prof-bio') as HTMLInputElement)?.value || '';
    localStorage.setItem('neon_city', city);
    localStorage.setItem('neon_bio', bio);
    renderLeftPanels();
  });
};
renderLeftPanels();

document.querySelectorAll('#main-nav-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    waitingRoomView.classList.add('hidden');
    waitingRoomView.style.display = 'none';
    document.querySelectorAll('#main-nav-group button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const nav = (btn as HTMLElement).dataset.nav;
    const roomsView = document.getElementById('nav-rooms-view')!;
    const tournView = document.getElementById('nav-tournaments-view')!;
    lobbyMainGrid.style.display = nav === 'play' ? 'flex' : 'none';
    lobbyMainGrid.classList.toggle('hidden', nav !== 'play');
    roomsView.style.display = nav === 'rooms' ? 'flex' : 'none';
    roomsView.classList.toggle('hidden', nav !== 'rooms');
    if (nav === 'rooms') {
      renderRooms();
      renderPlayers();
    }
    const leagueView = document.getElementById('nav-league-view')!;
    tournView.style.display = nav === 'tournaments' ? 'flex' : 'none';
    tournView.classList.toggle('hidden', nav !== 'tournaments');
    leagueView.style.display = nav === 'league' ? 'flex' : 'none';
    leagueView.classList.toggle('hidden', nav !== 'league');
    if (nav === 'league') renderLeagueView();
    ltabUpgrade.style.display = 'none';
    ltabUpgrade.classList.add('hidden');
    ltabProfile.style.display = nav === 'profile' ? 'flex' : 'none';
    ltabProfile.classList.toggle('hidden', nav !== 'profile');
  });
});

document.getElementById('btn-open-tournaments')?.addEventListener('click', () => {
  document.querySelector('#main-nav-group [data-nav="tournaments"]')?.dispatchEvent(new Event('click'));
});

const settingsModal = document.getElementById('arena-settings-modal')!;
document.getElementById('btn-arena-settings')?.addEventListener('click', () => {
  settingsModal.classList.remove('hidden');
  settingsModal.style.display = 'flex';
});
const closeSettingsModal = () => {
  settingsModal.classList.add('hidden');
  settingsModal.style.display = 'none';
};
document.getElementById('btn-close-settings')?.addEventListener('click', closeSettingsModal);
settingsModal.addEventListener('click', (e) => {
  if (e.target === settingsModal) closeSettingsModal();
});
const bindSegGroup = (id: string) => {
  document.getElementById(id)?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button.seg-btn') as HTMLButtonElement | null;
    if (!btn) return;
    document.querySelectorAll(`#${id} .seg-btn`).forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
};
bindSegGroup('arena-duration-group');
bindSegGroup('arena-goal-group');
bindSegGroup('arena-side-group');
bindSegGroup('arena-ctrl-group');

document.getElementById('btn-save-settings')?.addEventListener('click', () => {
  const durBtn = document.querySelector('#arena-duration-group .seg-btn.active') as HTMLElement | null;
  const goalBtn = document.querySelector('#arena-goal-group .seg-btn.active') as HTMLElement | null;
  const sideBtn = document.querySelector('#arena-side-group .seg-btn.active') as HTMLElement | null;
  const ctrlBtn = document.querySelector('#arena-ctrl-group .seg-btn.active') as HTMLElement | null;

  const durationSec = Number(durBtn?.dataset.dur || 120);
  const targetScore = Number(goalBtn?.dataset.goal || 7);
  const preferredSide = (sideBtn?.dataset.side as 'left' | 'right') || 'left';
  const controlMode = (ctrlBtn?.dataset.ctrl as 'pointer' | 'keyboard') || 'pointer';

  config.durationSec = durationSec;
  config.targetScore = targetScore;
  (config as any).preferredSide = preferredSide;
  (config as any).controlMode = controlMode;
  (game as any).setControlMode?.(controlMode);

  const sfx = (document.getElementById('set-sfx') as HTMLInputElement).checked;
  const bgm = (document.getElementById('set-bgm') as HTMLInputElement).checked;
  sound.setMuted(!sfx);
  sound.setMusicEnabled(bgm);
  game.setP1Color(config.p1Color);
  game.setTheme(config.theme);
  localStorage.setItem('neon_game_prefs', JSON.stringify({ durationSec, targetScore, preferredSide, controlMode }));
  settingsModal.classList.add('hidden');
  settingsModal.style.display = 'none';
  game.onAnnounce?.('Ayarlar kaydedildi!');
});

const authOverlay = document.getElementById('auth-overlay');
const authErrEl = document.getElementById('auth-error');
const authUserEl = document.getElementById('auth-username') as HTMLInputElement | null;
const authPassEl = document.getElementById('auth-password') as HTMLInputElement | null;

const applyAuthUser = (u: { username: string; elo: number; avatar: string; token: string }) => {
  localStorage.setItem('voltstrike_token', u.token);
  localStorage.setItem('neon_name', u.username);
  localStorage.setItem('neon_elo', String(u.elo));
  localStorage.setItem('neon_avatar', u.avatar || '⚡');
  if (pilotNameInput) pilotNameInput.value = u.username;
  net.setName(u.username);
  authOverlay?.classList.add('hidden');
  renderLeftPanels();
};

const handleAuth = async (mode: 'login' | 'register') => {
  const username = authUserEl?.value.trim() || '';
  const password = authPassEl?.value || '';
  if (!username || !password) {
    if (authErrEl) authErrEl.textContent = 'Kullanıcı adı ve şifre girin.';
    return;
  }
  try {
    const base = import.meta.env.DEV ? 'http://localhost:3001' : window.location.origin;
    const res = await fetch(`${base}/api/auth/${mode}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!data.ok) {
      if (authErrEl) authErrEl.textContent = data.error || 'İşlem başarısız.';
      return;
    }
    applyAuthUser(data.user);
  } catch {
    if (authErrEl) authErrEl.textContent = 'Sunucuya bağlanılamadı.';
  }
};

document.getElementById('btn-auth-login')?.addEventListener('click', () => void handleAuth('login'));
document.getElementById('btn-auth-register')?.addEventListener('click', () => void handleAuth('register'));

document.addEventListener('click', (e) => {
  if ((e.target as HTMLElement)?.id === 'btn-logout') {
    localStorage.removeItem('voltstrike_token');
    localStorage.removeItem('neon_name');
    authOverlay?.classList.remove('hidden');
  }
});

(async () => {
  // Auth overlay disabled per user request; allow direct lobby entry
  authOverlay?.classList.add('hidden');
})();

let localMicStream: MediaStream | null = null;
const btnMicToggle = document.getElementById('btn-mic-toggle') as HTMLButtonElement | null;
const matchChatInput = document.getElementById('match-chat-input') as HTMLInputElement | null;
const btnMatchChatSend = document.getElementById('btn-match-chat-send') as HTMLButtonElement | null;

btnMicToggle?.addEventListener('click', async () => {
  if (localMicStream) {
    localMicStream.getTracks().forEach((t) => t.stop());
    localMicStream = null;
    btnMicToggle.textContent = '🎙️ Kapalı';
    return;
  }
  try {
    localMicStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    btnMicToggle.textContent = '🎙️ Açık';
  } catch {
    showToast('Mikrofon izni alınamadı.');
  }
});

btnMatchChatSend?.addEventListener('click', () => {
  const txt = matchChatInput?.value.trim() || '';
  if (!txt) return;
  net.sendChat(txt, localStorage.getItem('neon_name') || 'Oyuncu');
  if (matchChatInput) matchChatInput.value = '';
});

canvas.style.visibility = 'hidden';
const btnPauseMute = document.getElementById('btn-pause-mute') as HTMLButtonElement | null;
const btnPauseBgm = document.getElementById('btn-pause-bgm') as HTMLButtonElement | null;
const syncPauseAudioLabels = () => {
  if (btnPauseMute) btnPauseMute.textContent = sound.isMuted() ? '🔇 Ses: Kapalı' : '🔊 Ses: Açık';
  if (btnPauseBgm) btnPauseBgm.textContent = localStorage.getItem('neon_bgm') === '0' ? '🎵 Müzik: Kapalı' : '🎵 Müzik: Açık';
};
syncPauseAudioLabels();
btnPauseMute?.addEventListener('click', () => {
  sound.setMuted(!sound.isMuted());
  syncPauseAudioLabels();
});
btnPauseBgm?.addEventListener('click', () => {
  const nextOff = localStorage.getItem('neon_bgm') !== '0';
  localStorage.setItem('neon_bgm', nextOff ? '0' : '1');
  sound.setMusicEnabled(!nextOff);
  syncPauseAudioLabels();
});
document.querySelectorAll('[data-pause-color]').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('[data-pause-color]').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    const col = (b as HTMLElement).dataset.pauseColor!;
    localStorage.setItem('neon_p1_color', col);
    config.p1Color = col;
    game.setP1Color(col);
  });
});
document.querySelectorAll('[data-pause-theme]').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('[data-pause-theme]').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    const th = (b as HTMLElement).dataset.pauseTheme!;
    localStorage.setItem('neon_theme', th);
    config.theme = th as any;
    game.setTheme(th as any);
  });
});
document.querySelectorAll('[data-pause-border]').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('[data-pause-border]').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    const br = (b as HTMLElement).dataset.pauseBorder!;
    localStorage.setItem('neon_border_color', br);
    game.render();
  });
});
document.querySelectorAll('[data-pause-hand]').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('[data-pause-hand]').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    const hand = (b as HTMLElement).dataset.pauseHand || 'left';
    localStorage.setItem('neon_hand_mode', hand);
    game.render();
  });
});
document.querySelectorAll('[data-pause-puck]').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('[data-pause-puck]').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    const pk = (b as HTMLElement).dataset.pausePuck!;
    game.setPuckSkin(pk);
  });
});

document.getElementById('btn-quick-join-room')?.addEventListener('click', async () => {
  const waitingRoom = cachedRooms.find((r) => r.status === 'waiting');
  if (!waitingRoom) {
    game.onAnnounce?.('Bekleyen oda bulunamadı.');
    return;
  }
  const rm = await net.joinRoom(waitingRoom.code, getPilot());
  if (rm) openWaiting(rm);
});

// Zorunlu Kullanıcı Adı Kapısı (#username-gate-modal)
const ensureUsernameGateModal = () => {
  if (document.getElementById('username-gate-modal')) return;
  const wrap = document.createElement('div');
  wrap.id = 'username-gate-modal';
  wrap.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(2,6,23,0.88);z-index:1100;align-items:center;justify-content:center;';
  wrap.innerHTML = `
    <div style="width:min(360px,92vw);background:#0b1120;border:1px solid rgba(0,240,255,0.35);border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px;">
      <div style="font-size:16px;font-weight:900;color:#f8fafc;">Oyuncu Adını Belirle</div>
      <div style="font-size:12px;color:#94a3b8;">Maç, oda veya turnuvaya katılmak için 3-16 karakterlik bir kullanıcı adı girin.</div>
      <input id="username-gate-input" maxlength="16" placeholder="İsim Giriniz..." style="padding:10px 12px;border-radius:10px;background:#070b18;border:1px solid rgba(255,255,255,0.18);color:#fff;font-size:13px;" />
      <div id="username-gate-err" style="display:none;font-size:11px;color:#f87171;font-weight:700;"></div>
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" id="username-gate-cancel" class="secondary-btn" style="padding:8px 14px;font-size:12px;">İptal</button>
        <button type="button" id="username-gate-save" class="primary-btn" style="padding:8px 16px;font-size:12px;font-weight:900;background:#00f0ff;color:#020617;border:none;border-radius:8px;">Kaydet ve Devam Et</button>
      </div>
    </div>
  `;
  document.body.appendChild(wrap);
};

let pendingGateAction: (() => void) | null = null;
const requireUsername = (onSuccess: () => void): boolean => {
  const cur = getPilot();
  if (cur && cur.trim().length >= 3 && !containsProfanity(cur)) {
    return true;
  }
  ensureUsernameGateModal();
  pendingGateAction = onSuccess;
  const modal = document.getElementById('username-gate-modal')!;
  const inp = document.getElementById('username-gate-input') as HTMLInputElement;
  const err = document.getElementById('username-gate-err')!;
  inp.value = '';
  err.style.display = 'none';
  modal.style.display = 'flex';
  setTimeout(() => inp.focus(), 50);
  return false;
};

ensureUsernameGateModal();
document.getElementById('username-gate-cancel')?.addEventListener('click', () => {
  const modal = document.getElementById('username-gate-modal');
  if (modal) modal.style.display = 'none';
  pendingGateAction = null;
});
document.getElementById('username-gate-save')?.addEventListener('click', () => {
  const modal = document.getElementById('username-gate-modal')!;
  const inp = document.getElementById('username-gate-input') as HTMLInputElement;
  const err = document.getElementById('username-gate-err')!;
  const val = inp.value.trim();
  if (val.length < 3 || val.length > 16) {
    err.textContent = 'Kullanıcı adı 3 ile 16 karakter arasında olmalıdır.';
    err.style.display = 'block';
    return;
  }
  if (containsProfanity(val)) {
    err.textContent = 'Bu kullanıcı adı uygunsuz ifade içeriyor, lütfen başka bir ad seçin.';
    err.style.display = 'block';
    return;
  }
  localStorage.setItem('neon_pilot', val);
  if (pilotNameInput) pilotNameInput.value = val;
  net.setName(val);
  updateProfileUI();
  modal.style.display = 'none';
  const cb = pendingGateAction;
  pendingGateAction = null;
  if (cb) cb();
});

['btn-start', 'btn-create-online', 'btn-join-code', 'btn-quick-join-room'].forEach((id) => {
  document.getElementById(id)?.addEventListener('click', (e) => {
    const cur = getPilot();
    if (!cur || cur.trim().length < 3 || containsProfanity(cur)) {
      e.stopImmediatePropagation();
      e.preventDefault();
      requireUsername(() => document.getElementById(id)?.click());
    }
  }, true);
});

// İzleyici Taraf Tutma & Destek Çubuğu
const ensureSpectatorCheerBar = () => {
  if (document.getElementById('spectator-cheer-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'spectator-cheer-bar';
  bar.style.cssText = 'display:none;position:fixed;bottom:10px;left:50%;transform:translateX(-50%);width:min(720px,95vw);background:rgba(11,17,32,0.92);border:1px solid rgba(56,189,248,0.3);border-radius:12px;padding:8px 12px;z-index:850;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;';
  bar.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:240px;">
      <button type="button" id="btn-cheer-p1" class="secondary-btn" style="padding:5px 10px;font-size:11px;font-weight:800;color:#22d3ee;border-color:rgba(34,211,238,0.5);">Oyuncu A'yı Tut</button>
      <div style="flex:1;display:flex;flex-direction:column;gap:3px;min-width:90px;">
        <div style="display:flex;justify-content:space-between;font-size:10px;font-weight:800;color:#cbd5e1;">
          <span id="cheer-pct-p1" style="color:#22d3ee;">%50</span>
          <span id="cheer-pct-p2" style="color:#f472b6;">%50</span>
        </div>
        <div style="height:6px;border-radius:999px;background:#f472b6;overflow:hidden;">
          <div id="cheer-bar-fill" style="height:100%;width:50%;background:#22d3ee;transition:width 0.25s ease;"></div>
        </div>
      </div>
      <button type="button" id="btn-cheer-p2" class="secondary-btn" style="padding:5px 10px;font-size:11px;font-weight:800;color:#f472b6;border-color:rgba(244,114,182,0.5);">Oyuncu B'yi Tut</button>
    </div>
    <div style="display:flex;gap:6px;align-items:center;">
      <button type="button" class="secondary-btn spec-react-btn" data-emoji="🔥" style="padding:4px 8px;font-size:13px;">🔥</button>
      <button type="button" class="secondary-btn spec-react-btn" data-emoji="👏" style="padding:4px 8px;font-size:13px;">👏</button>
      <button type="button" class="secondary-btn spec-react-btn" data-emoji="⚡" style="padding:4px 8px;font-size:13px;">⚡</button>
    </div>
  `;
  document.body.appendChild(bar);
};

ensureSpectatorCheerBar();
let myCheerSide: 'p1' | 'p2' = 'p1';

const syncSpectatorBarVisibility = () => {
  const bar = document.getElementById('spectator-cheer-bar');
  if (!bar) return;
  const isSpec = document.body.classList.contains('in-match') && (net as any).role === 'spectator';
  bar.style.display = isSpec ? 'flex' : 'none';
  if (isSpec) {
    const p1Btn = document.getElementById('btn-cheer-p1');
    const p2Btn = document.getElementById('btn-cheer-p2');
    if (p1Btn) p1Btn.textContent = `${(labelP1.textContent || 'Oyuncu A').slice(0, 12)}'yı Tut`;
    if (p2Btn) p2Btn.textContent = `${(labelP2.textContent || 'Oyuncu B').slice(0, 12)}'yı Tut`;
  }
};
setInterval(syncSpectatorBarVisibility, 500);

document.getElementById('btn-cheer-p1')?.addEventListener('click', () => {
  myCheerSide = 'p1';
  if (net.currentRoom) net.socket.emit('spectator_cheer', { code: net.currentRoom.code, side: 'p1' });
});
document.getElementById('btn-cheer-p2')?.addEventListener('click', () => {
  myCheerSide = 'p2';
  if (net.currentRoom) net.socket.emit('spectator_cheer', { code: net.currentRoom.code, side: 'p2' });
});
document.querySelectorAll('.spec-react-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const emoji = (btn as HTMLElement).dataset.emoji || '🔥';
    if (net.currentRoom) net.socket.emit('spectator_react', { code: net.currentRoom.code, side: myCheerSide, emoji });
  });
});

net.socket.on('spectator_cheers_update', (data: { p1: number; p2: number }) => {
  const total = (data?.p1 || 0) + (data?.p2 || 0);
  const p1Pct = total > 0 ? Math.round((data.p1 / total) * 100) : 50;
  const p2Pct = 100 - p1Pct;
  const el1 = document.getElementById('cheer-pct-p1');
  const el2 = document.getElementById('cheer-pct-p2');
  const fill = document.getElementById('cheer-bar-fill') as HTMLElement | null;
  if (el1) el1.textContent = `%${p1Pct}`;
  if (el2) el2.textContent = `%${p2Pct}`;
  if (fill) fill.style.width = `${p1Pct}%`;
});

net.socket.on('spectator_react_fx', (data: { side: 'p1' | 'p2'; emoji: string }) => {
  if (!document.body.classList.contains('in-match')) return;
  const fx = document.createElement('div');
  fx.className = 'spec-float-emoji';
  fx.textContent = data?.emoji || '🔥';
  fx.style.left = data?.side === 'p2' ? `${72 + Math.random() * 14}%` : `${14 + Math.random() * 14}%`;
  document.body.appendChild(fx);
  setTimeout(() => fx.remove(), 1150);
});

let isRankedMatch = true;
(window as any).__voltstrikeRanked = true;
document.getElementById('btn-start')?.addEventListener('click', () => {
  isRankedMatch = true;
  (window as any).__voltstrikeRanked = true;
}, true);
document.getElementById('btn-quick-casual')?.addEventListener('click', (e) => {
  const cur = getPilot();
  if (!cur || cur.trim().length < 3 || containsProfanity(cur)) {
    e.stopImmediatePropagation();
    e.preventDefault();
    requireUsername(() => document.getElementById('btn-quick-casual')?.click());
    return;
  }
  isRankedMatch = false;
  (window as any).__voltstrikeRanked = isRankedMatch;
  startMatch();
});

// Kapalı Beta Karşılama Modalı & Ekran Alıntılı Hata/Öneri Sistemi
(() => {
  if (!localStorage.getItem('betaNoticeSeen')) {
    const bm = document.createElement('div');
    bm.id = 'beta-welcome-modal';
    bm.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.88);z-index:1300;display:flex;align-items:center;justify-content:center;';
    bm.innerHTML = `
      <div style="max-width:560px;width:92%;background:#0b1120;border:1px solid rgba(251,191,36,0.45);border-radius:16px;padding:32px 28px;display:flex;flex-direction:column;gap:14px;box-sizing:border-box;">
        <div style="font-size:19px;font-weight:900;color:#fbbf24;">🚧 ŞANTİYE ALANI: BETA TESTİ</div>
        <div style="font-size:13px;line-height:1.6;color:#cbd5e1;">Hoş geldin! Evet, oyun henüz yapım aşamasında ve muhtemelen bir yerleri patlayacak.<br/>'Şurası yamuk, burası kasıyor, ben daha iyisini yaparım' diye boş yapacaksan kanıtıyla gel.<br/>Hata mı buldun? Sağ alttaki <b>🐞 Hata / Öneri</b> butonundan ekran görüntüsüyle fırlat.<br/>Kanıtsız laf yapana da boş yapana da yer yok — en sağlam bug'ı bulana helal olsun!</div>
        <button type="button" id="btn-beta-start" class="primary-btn" style="padding:12px 18px;font-size:14px;font-weight:900;background:#00f0ff;color:#020617;border:none;border-radius:10px;">Eyvallah, Dalıyorum</button>
      </div>
    `;
    document.body.appendChild(bm);
    document.getElementById('btn-beta-start')?.addEventListener('click', () => {
      localStorage.setItem('betaNoticeSeen', 'true');
      bm.remove();
    });
  }

  const fbBtn = document.createElement('button');
  fbBtn.id = 'btn-beta-feedback';
  fbBtn.type = 'button';
  fbBtn.textContent = '🐞 Hata / Öneri';
  fbBtn.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:800;padding:8px 12px;border-radius:999px;background:#0b1120;color:#fbbf24;border:1px solid rgba(251,191,36,0.45);font-size:12px;font-weight:800;cursor:pointer;';
  document.body.appendChild(fbBtn);

  const fm = document.createElement('div');
  fm.id = 'beta-feedback-modal';
  fm.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(2,6,23,0.88);z-index:1350;align-items:center;justify-content:center;';
  fm.innerHTML = `
    <div style="width:min(460px,94vw);max-height:88vh;overflow-y:auto;background:#0b1120;border:1px solid rgba(56,189,248,0.3);border-radius:16px;padding:18px;display:flex;flex-direction:column;gap:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:15px;font-weight:900;color:#f8fafc;">🐞 Hata / Öneri Bildir</span>
        <button type="button" id="fb-close" class="secondary-btn" style="padding:4px 10px;">✕</button>
      </div>
      <div style="display:flex;gap:8px;">
        <button type="button" class="seg-btn active" data-fb-type="Hata" style="flex:1;padding:6px;font-size:12px;">Hata</button>
        <button type="button" class="seg-btn" data-fb-type="Öneri" style="flex:1;padding:6px;font-size:12px;">Öneri</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <button type="button" id="fb-capture" class="secondary-btn" style="padding:6px 10px;font-size:11px;color:#00f0ff;border-color:rgba(0,240,255,0.4);">📸 Anlık Ekranı Yakala</button>
        <label class="secondary-btn" style="padding:6px 10px;font-size:11px;cursor:pointer;">📁 Dosya Yükle<input type="file" id="fb-file" accept="image/*" style="display:none;" /></label>
        <span style="font-size:10px;color:#64748b;">veya Ctrl+V yapıştır</span>
      </div>
      <img id="fb-preview" style="display:none;max-height:110px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);object-fit:contain;background:#020617;" />
      <textarea id="fb-text" rows="3" placeholder="Sorunu veya önerini kısaca yaz..." style="padding:10px;border-radius:10px;background:#070b18;border:1px solid rgba(255,255,255,0.15);color:#fff;font-size:12px;resize:vertical;"></textarea>
      <div id="fb-tech" style="font-size:10px;color:#64748b;"></div>
      <div id="fb-err" style="display:none;font-size:11px;color:#f87171;font-weight:700;"></div>
      <button type="button" id="fb-send" class="primary-btn" style="padding:10px;font-size:13px;font-weight:900;background:#00f0ff;color:#020617;border:none;border-radius:10px;">Gönder</button>
    </div>
  `;
  document.body.appendChild(fm);

  let fbType = 'Hata';
  let fbShot = '';

  fm.querySelectorAll('[data-fb-type]').forEach((b) => {
    b.addEventListener('click', () => {
      fm.querySelectorAll('[data-fb-type]').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      fbType = (b as HTMLElement).dataset.fbType || 'Hata';
    });
  });

  const setShot = (dataUrl: string) => {
    fbShot = dataUrl;
    const img = document.getElementById('fb-preview') as HTMLImageElement;
    if (img) {
      img.src = dataUrl;
      img.style.display = dataUrl ? 'block' : 'none';
    }
  };

  fbBtn.addEventListener('click', () => {
    const activeTab = document.querySelector('#main-nav-group .active')?.textContent?.trim() || 'Oyna';
    const tech = document.getElementById('fb-tech');
    if (tech) {
      tech.textContent = `Sekme: ${activeTab} • Oyuncu: ${getPilot() || 'Misafir'} • ${window.innerWidth}x${window.innerHeight} • v1.1`;
    }
    const err = document.getElementById('fb-err');
    if (err) err.style.display = 'none';
    fm.style.display = 'flex';
  });

  document.getElementById('fb-close')?.addEventListener('click', () => { fm.style.display = 'none'; });
  document.getElementById('fb-capture')?.addEventListener('click', () => {
    const cv = document.querySelector('canvas#game, #game-canvas') as HTMLCanvasElement | null;
    if (cv) {
      try { setShot(cv.toDataURL('image/jpeg', 0.6)); return; } catch {}
    }
    const tmp = document.createElement('canvas');
    tmp.width = 320; tmp.height = 180;
    const ctx = tmp.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0b1120'; ctx.fillRect(0, 0, 320, 180);
      ctx.fillStyle = '#00f0ff'; ctx.font = 'bold 14px sans-serif';
      ctx.fillText(`VOLTSTRIKE ${window.innerWidth}x${window.innerHeight}`, 16, 40);
      setShot(tmp.toDataURL('image/jpeg', 0.7));
    }
  });

  document.getElementById('fb-file')?.addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => setShot(String(r.result || ''));
    r.readAsDataURL(f);
  });

  fm.addEventListener('paste', (e: ClipboardEvent) => {
    const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
    const f = item?.getAsFile();
    if (!f) return;
    const r = new FileReader();
    r.onload = () => setShot(String(r.result || ''));
    r.readAsDataURL(f);
  });

  document.getElementById('fb-send')?.addEventListener('click', async () => {
    const txt = (document.getElementById('fb-text') as HTMLTextAreaElement).value.trim();
    const err = document.getElementById('fb-err')!;
    const low = txt.toLocaleLowerCase('tr-TR');
    const junk = ['çöp', 'kötü', 'boş', 'berbat', 'leş'];
    if (containsProfanity(txt)) {
      err.textContent = 'yavsak düzgün yaz yazacaksan';
      err.style.display = 'block';
      return;
    }
    if (!fbShot && (txt.length < 8 || junk.includes(low))) {
      err.textContent = 'Kanıtsız boş yapma! Ekran görüntüsü ekle ya da adam akıllı ne olduğunu yaz.';
      err.style.display = 'block';
      return;
    }
    err.style.display = 'none';
    try {
      const mmrVal = Number(localStorage.getItem('neon_elo') || 1000);
      const tierVal = getLeagueTier(mmrVal).name;
      const activeTab = document.querySelector('#main-nav-group .active')?.textContent?.trim() || 'Oyna';
      const resp = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: fbType,
          username: getPilot() || 'Misafir',
          playerId: net.socket?.id || '',
          rankInfo: `${tierVal} • ${mmrVal} MMR`,
          tab: activeTab,
          device: `${/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'Mobil' : 'Masaüstü'} (${window.innerWidth}x${window.innerHeight})`,
          ping: (document.getElementById('ping-badge')?.textContent || '-').trim(),
          message: txt,
          screenshot: fbShot,
        }),
      });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      fm.style.display = 'none';
      (document.getElementById('fb-text') as HTMLTextAreaElement).value = '';
      setShot('');
      const toast = document.createElement('div');
      toast.textContent = 'Geri bildirimin iletildi, eyvallah!';
      toast.style.cssText = 'position:fixed;bottom:64px;right:16px;z-index:1400;background:#0b1120;color:#4ade80;border:1px solid rgba(74,222,128,0.55);padding:10px 16px;border-radius:10px;font-size:13px;font-weight:800;';
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 3500);
    } catch {
      err.textContent = 'Gönderim başarısız, lütfen tekrar dene.';
      err.style.display = 'block';
    }
  });
})();

// 101 Okey Tarzı Canlı Maç Tepki & Hızlı Mesaj Barı + Bildirim Yığını
(() => {
  const bar = document.getElementById('spectator-cheer-bar');
  if (bar && !document.getElementById('spec-101-row')) {
    const row = document.createElement('div');
    row.id = 'spec-101-row';
    row.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;width:100%;justify-content:center;padding-top:4px;border-top:1px solid rgba(255,255,255,0.08);';
    const presets = ['👏 Helal', '🔥 Efsane', '😂 Haha', '😱 Oha', '🤝 GG'];
    presets.forEach((lbl) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'secondary-btn';
      b.textContent = lbl;
      b.style.cssText = 'padding:4px 8px;font-size:11px;font-weight:700;';
      b.addEventListener('click', () => {
        if (!net.currentRoom) return;
        net.socket.emit('sendReaction', {
          roomId: net.currentRoom.code,
          username: getPilot() || 'İzleyici',
          type: 'reaction',
          text: lbl,
        });
      });
      row.appendChild(b);
    });
    const chatBtn = document.createElement('button');
    chatBtn.type = 'button';
    chatBtn.className = 'secondary-btn';
    chatBtn.textContent = '💬 Yaz';
    chatBtn.style.cssText = 'padding:4px 8px;font-size:11px;font-weight:700;color:#00f0ff;border-color:rgba(0,240,255,0.4);';
    const chatInput = document.createElement('input');
    chatInput.maxLength = 50;
    chatInput.placeholder = 'Kısa mesaj...';
    chatInput.style.cssText = 'display:none;width:140px;padding:4px 8px;border-radius:6px;background:#070b18;border:1px solid rgba(0,240,255,0.4);color:#fff;font-size:11px;';
    chatBtn.addEventListener('click', () => {
      chatInput.style.display = chatInput.style.display === 'none' ? 'inline-block' : 'none';
      if (chatInput.style.display !== 'none') chatInput.focus();
    });
    chatInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const val = chatInput.value.trim();
      if (!val || !net.currentRoom) return;
      if (containsProfanity(val)) {
        const toast = document.createElement('div');
        toast.textContent = 'yavsak düzgün yaz yazacaksan';
        toast.style.cssText = 'position:fixed;bottom:76px;left:50%;transform:translateX(-50%);z-index:1400;background:#0b1120;color:#f87171;border:1px solid rgba(248,113,113,0.55);padding:6px 12px;border-radius:8px;font-size:12px;font-weight:800;';
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 2200);
        return;
      }
      net.socket.emit('sendReaction', {
        roomId: net.currentRoom.code,
        username: getPilot() || 'İzleyici',
        type: 'text',
        text: val,
      });
      chatInput.value = '';
      chatInput.style.display = 'none';
    });
    row.appendChild(chatBtn);
    row.appendChild(chatInput);
    bar.appendChild(row);
  }

  let stackEl = document.getElementById('match-reaction-stack');
  if (!stackEl) {
    stackEl = document.createElement('div');
    stackEl.id = 'match-reaction-stack';
    stackEl.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:840;display:flex;flex-direction:column;gap:4px;pointer-events:none;align-items:center;';
    document.body.appendChild(stackEl);
  }

  net.socket.on('match_reaction', (data: { username: string; type: string; text: string }) => {
    if (!document.body.classList.contains('in-match') || !stackEl) return;
    while (stackEl.children.length >= 3) stackEl.firstElementChild?.remove();
    const pill = document.createElement('div');
    pill.textContent = `${data.username}: ${data.text}`;
    pill.style.cssText = 'background:rgba(11,17,32,0.86);color:#f8fafc;border:1px solid rgba(0,240,255,0.35);padding:4px 12px;border-radius:999px;font-size:12px;font-weight:800;white-space:nowrap;';
    stackEl.appendChild(pill);
    setTimeout(() => pill.remove(), 2300);
  });

  net.socket.on('reaction_error', (msg: string) => {
    const toast = document.createElement('div');
    toast.textContent = msg || 'yavsak düzgün yaz yazacaksan';
    toast.style.cssText = 'position:fixed;bottom:76px;left:50%;transform:translateX(-50%);z-index:1400;background:#0b1120;color:#f87171;border:1px solid rgba(248,113,113,0.55);padding:6px 12px;border-radius:8px;font-size:12px;font-weight:800;';
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2200);
  });
})();
