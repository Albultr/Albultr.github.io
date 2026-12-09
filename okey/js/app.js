// Okey Ana Oyun Yöneticisi (App Controller, Game Loop, 101 & Düz Okey)

class OkeyApp {
    constructor() {
        this.engine = new OkeyEngine();
        this.ui = new OkeyUI();
        this.sound = window.soundEngine;
        this.isAiRunning = false;
        this.roundToken = 0;
        this.dragSourceSlotIndex = null;
        this.pointerDrag = null;
        this.dragGhost = null;
        this.dragClickBlockUntil = 0;
        this.turnTimerSeconds = 30;
        this.turnTimerKey = "";
        this.turnTimerStartedAt = Date.now();

        this.initEvents();
        this.initPointerDrag();
        this.initFullscreen();
        this.initTurnTimer();
        this.startNewMatch();
    }

    initPointerDrag() {
        const board = document.querySelector('.istaka-board');
        if (!board) return;

        // Capture-phase listeners work reliably on Android touch screens too.
        document.addEventListener('pointerdown', (e) => {
            const tileEl = e.target.closest('.istaka-board .okey-tile[data-slot-idx]');
            if (!tileEl || this.engine.gameOver || this.isAiRunning) return;
            const idx = Number(tileEl.getAttribute('data-slot-idx'));
            if (!this.ui.istakaSlots[idx]) return;
            e.preventDefault();
            this.pointerDrag = { index: idx, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false };
        }, true);

        document.addEventListener('pointermove', (e) => {
            const d = this.pointerDrag;
            if (!d || e.pointerId !== d.pointerId) return;
            const distance = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
            if (!d.moved && distance < 5) return;
            if (!d.moved) {
                d.moved = true;
                const source = board.querySelector('.istaka-slot[data-slot-idx="' + d.index + '"] .okey-tile');
                if (source) {
                    this.dragGhost = source.cloneNode(true);
                    this.dragGhost.classList.add('tile-drag-ghost');
                    document.body.appendChild(this.dragGhost);
                }
                const sourceSlot = board.querySelector('.istaka-slot[data-slot-idx="' + d.index + '"]');
                if (sourceSlot) sourceSlot.classList.add('drag-source');
            }
            if (this.dragGhost) {
                this.dragGhost.style.left = e.clientX + 'px';
                this.dragGhost.style.top = e.clientY + 'px';
            }
            document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
            const target = document.elementFromPoint(e.clientX, e.clientY);
            const slot = target && target.closest('.istaka-slot');
            const discard = target && target.closest('#discard-0');
            const meld = target && target.closest('.table-meld-group');
            if (slot) slot.classList.add('drag-over');
            else if (discard && this.engine.turn === 0 && this.engine.turnPhase === 'discard') discard.classList.add('drag-over');
            else if (meld && this.engine.gameMode === '101') meld.classList.add('drag-over');
            e.preventDefault();
        }, { capture: true, passive: false });

        const finishDrag = (e) => {
            const d = this.pointerDrag;
            if (!d || e.pointerId !== d.pointerId) return;
            this.pointerDrag = null;
            if (this.dragGhost) { this.dragGhost.remove(); this.dragGhost = null; }
            document.querySelectorAll('.drag-source,.drag-over').forEach(el => el.classList.remove('drag-source', 'drag-over'));
            if (!d.moved) return;
            e.preventDefault();
            this.dragClickBlockUntil = Date.now() + 500;
            const target = document.elementFromPoint(e.clientX, e.clientY);
            const slot = target && target.closest('.istaka-slot');
            const discard = target && target.closest('#discard-0');
            const meld = target && target.closest('.table-meld-group');
            if (slot) {
                const to = Number(slot.getAttribute('data-slot-idx'));
                if (to !== d.index) this.swapIstakaSlots(d.index, to);
            } else if (discard && !this.engine.gameOver && !this.isAiRunning && this.engine.turn === 0 && this.engine.turnPhase === 'discard') {
                this.ui.selectedSlotIndex = d.index;
                this.discardSelectedTile();
            } else if (meld && this.engine.gameMode === '101' && this.engine.players[0].hasOpened && !this.engine.gameOver && !this.isAiRunning && this.engine.turn === 0 && this.engine.turnPhase === 'discard') {
                this.tryLayOffSlotToMeld(d.index, Number(meld.getAttribute('data-entry-idx')), Number(meld.getAttribute('data-meld-idx')));
            }
        };
        document.addEventListener('pointerup', finishDrag, true);
        document.addEventListener('pointercancel', () => {
            this.pointerDrag = null;
            if (this.dragGhost) { this.dragGhost.remove(); this.dragGhost = null; }
            document.querySelectorAll('.drag-source,.drag-over').forEach(el => el.classList.remove('drag-source', 'drag-over'));
        }, true);
    }

    initFullscreen() {
        const btn = document.getElementById('btnFullscreen');
        if (!btn) return;
        const refresh = () => {
            const active = !!document.fullscreenElement;
            btn.textContent = active ? '⛶ TAM EKRANDAN ÇIK' : '⛶ TAM EKRAN';
            document.body.classList.toggle('is-fullscreen', active);
            requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
        };
        btn.addEventListener('click', async () => {
            try {
                if (!document.fullscreenElement) {
                    const root = document.documentElement;
                    if (root.requestFullscreen) await root.requestFullscreen();
                    if (screen.orientation && screen.orientation.lock) {
                        try { await screen.orientation.lock('landscape'); } catch (_) {}
                    }
                    btn.textContent = '⛶ TAM EKRAN AÇIK';
                    this.ui.setStatus('Yatay oyun ekranı hazır. Taşları parmağınızla sürükleyebilirsiniz.');
                } else {
                    if (document.exitFullscreen) await document.exitFullscreen();
                    if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
                }
            } catch (_) {
                this.ui.setStatus('Tam ekran açılamadı. Telefonun otomatik döndürmesini açıp cihazı yan çevirin.');
            }
            refresh();
        });
        document.addEventListener('fullscreenchange', refresh);
        window.addEventListener('orientationchange', () => setTimeout(() => window.dispatchEvent(new Event('resize')), 180));
        window.addEventListener('resize', () => {
            document.documentElement.style.setProperty('--screen-height', window.innerHeight + 'px');
        });
    }

    initTurnTimer() {
        const tick=()=>{
            const label=document.getElementById('turnTimerLabel');
            const value=document.getElementById('turnTimerValue');
            const fill=document.getElementById('turnTimerFill');
            const wrap=document.getElementById('turnTimer');
            if (!label || !value || !fill || !wrap) return;
            const active=!this.engine.gameOver;
            const key=active ? this.roundToken+':'+this.engine.turn+':'+this.engine.turnPhase : 'over';
            if (key!==this.turnTimerKey) {
                this.turnTimerKey=key;
                this.turnTimerStartedAt=Date.now();
            }
            if (!active) {
                wrap.classList.add('paused');label.textContent='EL TAMAMLANDI';value.textContent='—';fill.style.width='0%';return;
            }
            wrap.classList.remove('paused');
            const remaining=Math.max(0,this.turnTimerSeconds-Math.floor((Date.now()-this.turnTimerStartedAt)/1000));
            const player=this.engine.turn===0?'SIRA SİZDE':(this.engine.players[this.engine.turn]?.name||'RAKİP SIRASI');
            label.textContent=player.toLocaleUpperCase('tr-TR');
            value.textContent=String(remaining);
            fill.style.width=(remaining/this.turnTimerSeconds*100)+'%';
            wrap.classList.toggle('warning',remaining<=8);
        };
        tick();
        setInterval(tick,250);
    }

    // Sıfırdan yeni maç (skorları sıfırlar, siz başlarsınız)
    startNewMatch() {
        this.roundToken += 1;
        this.isAiRunning = false;
        this.engine.reset();
        this.startRoundInternal(0);
    }

    // Aynı maçta sıradaki eli başlat (skorları korur, sırayı döndürür)
    startNextRound() {
        this.roundToken += 1;
        this.isAiRunning = false;
        this.engine.startNextRound();
        this.startRoundInternal(this.engine.starterPlayerIndex);
    }

    startRoundInternal(starterIndex) {
        this.sound.playShuffle();
        this.engine.startRound(starterIndex);

        this.ui.clearSelection();
        this.ui.syncHandToIstaka(this.engine.players[0].tiles, this.engine);
        this.ui.renderTable(this.engine);

        const tileCount = this.engine.gameMode === '101' ? 22 : 15;
        if (starterIndex === 0) {
            this.ui.setStatus(`Yeni el: ${tileCount} taş ile siz başladınız. Fazla olan bir taşınızı atın.`);
        } else {
            const starterName = this.engine.players[starterIndex].name;
            this.ui.setStatus(`Yeni el: ${starterName} ${tileCount} taş ile başlıyor...`);
            this.executeAiOpeningTurn();
        }
    }

    // AI eli başlatıyorsa önce sadece fazla taşını atar
    async executeAiOpeningTurn() {
        const myToken = this.roundToken;
        this.isAiRunning = true;

        const starter = this.engine.turn;
        const starterName = this.engine.players[starter].name;
        this.ui.renderTable(this.engine);
        await this.sleep(650);
        if (myToken !== this.roundToken || this.engine.gameOver) return;

        // 101'de ilk elden açabiliyorsa açsın
        if (this.engine.gameMode === '101' && !this.engine.players[starter].hasOpened) {
            const evalRes = this.engine.evaluate101Hand(this.engine.players[starter].tiles);
            if (evalRes.canOpen) {
                const openType = evalRes.canOpenRuns ? 'runs' : 'pairs';
                const res = this.engine.open101Hand(starter, openType);
                if (res.success) {
                    this.sound.playTileMove();
                    this.ui.setStatus(`${starterName} ilk elden açtı!`);
                    this.ui.renderTable(this.engine);
                    await this.sleep(600);
                    if (myToken !== this.roundToken || this.engine.gameOver) return;
                }
            }
        }

        const discardId = this.engine.decideAiDiscard(starter);
        this.engine.discardTile(starter, discardId);
        this.sound.playTileDiscard();
        this.ui.renderTable(this.engine);
        await this.sleep(500);
        if (myToken !== this.roundToken || this.engine.gameOver) return;

        await this.executeAiTurns(myToken);
    }

    initEvents() {
        // 1. Oyun Modu Değiştirici (Klasik vs 101)
        const btnModeClassic = document.getElementById('btnModeClassic');
        const btnMode101 = document.getElementById('btnMode101');

        if (btnModeClassic && btnMode101) {
            btnModeClassic.addEventListener('click', () => {
                if (this.engine.gameMode !== 'classic') {
                    btnModeClassic.classList.add('active');
                    btnMode101.classList.remove('active');
                    this.engine.setGameMode('classic');
                    this.startNewMatch();
                }
            });

            btnMode101.addEventListener('click', () => {
                if (this.engine.gameMode !== '101') {
                    btnMode101.classList.add('active');
                    btnModeClassic.classList.remove('active');
                    this.engine.setGameMode('101');
                    this.startNewMatch();
                }
            });
        }

        // 2. Ortadan Taş Çekme
        const drawDeck = document.getElementById('drawDeck');
        drawDeck.addEventListener('click', () => {
            if (this.engine.gameOver || this.isAiRunning) return;
            if (this.engine.turn === 0 && this.engine.turnPhase === 'draw') {
                if (this.engine.deck.length === 0) {
                    this.handleDeckExhausted();
                    return;
                }
                const tile = this.engine.drawFromDeck(0);
                if (tile) {
                    this.sound.playTileDraw();
                    this.placeTileInFirstEmptySlot(tile);
                    this.ui.renderTable(this.engine);
                    this.promptHumanDiscardPhase();
                }
            }
        });

        // 3. Solundaki Oyuncunun (Batı) Attığı Taşı Çekme
        const discardWest = document.getElementById('discard-3');
        discardWest.addEventListener('click', () => {
            if (this.engine.gameOver || this.isAiRunning) return;
            if (this.engine.turn === 0 && this.engine.turnPhase === 'draw') {
                const check = this.engine.canDrawFromDiscard(0);
                if (!check.allowed) {
                    if (check.reason) this.ui.setStatus(check.reason);
                    return;
                }
                const tile = this.engine.drawFromDiscard(0);
                if (tile) {
                    this.sound.playTileDraw();
                    this.placeTileInFirstEmptySlot(tile);
                    this.ui.renderTable(this.engine);
                    this.ui.setStatus('Yerden taş aldınız. Istakanızdan atılacak bir taş seçin.');
                }
            }
        });

        // 4. Istaka Yuvaları: Tıklama, Çift Tıklama ve Sürükle-Bırak (Drag & Drop)
        for (let i = 0; i < 28; i++) {
            const slotEl = document.querySelector(`.istaka-slot[data-slot-idx="${i}"]`);
            if (!slotEl) continue;

            slotEl.addEventListener('click', () => { if (Date.now() < this.dragClickBlockUntil) return; this.handleSlotClick(i); });
            slotEl.addEventListener('dblclick', () => this.handleSlotDoubleClick(i));

            slotEl.addEventListener('dragstart', (e) => {
                if (this.ui.istakaSlots[i] === null) {
                    e.preventDefault();
                    return;
                }
                this.dragSourceSlotIndex = i;
                slotEl.classList.add('drag-source');
                if (e.dataTransfer) {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(i));
                }
            });

            slotEl.addEventListener('dragover', (e) => {
                if (this.dragSourceSlotIndex !== null) {
                    e.preventDefault();
                    slotEl.classList.add('drag-over');
                }
            });

            slotEl.addEventListener('dragleave', () => {
                slotEl.classList.remove('drag-over');
            });

            slotEl.addEventListener('drop', (e) => {
                e.preventDefault();
                slotEl.classList.remove('drag-over');
                if (this.dragSourceSlotIndex !== null && this.dragSourceSlotIndex !== i) {
                    this.swapIstakaSlots(this.dragSourceSlotIndex, i);
                }
                this.dragSourceSlotIndex = null;
                document.querySelectorAll('.drag-source').forEach(el => el.classList.remove('drag-source'));
            });

            slotEl.addEventListener('dragend', () => {
                this.dragSourceSlotIndex = null;
                document.querySelectorAll('.drag-source, .drag-over').forEach(el => el.classList.remove('drag-source', 'drag-over'));
            });
        }

        // 5. Kendi Atık Alanı: Tıklayarak veya Sürükle-Bırakla Taş Atma
        const discardSouth = document.getElementById('discard-0');
        discardSouth.addEventListener('click', () => {
            if (!this.engine.gameOver && !this.isAiRunning && this.engine.turn === 0 && this.engine.turnPhase === 'discard' && this.ui.selectedSlotIndex !== null) {
                this.discardSelectedTile();
            }
        });

        discardSouth.addEventListener('dragover', (e) => {
            if (!this.engine.gameOver && !this.isAiRunning && this.engine.turn === 0 && this.engine.turnPhase === 'discard' && this.dragSourceSlotIndex !== null) {
                e.preventDefault();
                discardSouth.classList.add('drag-over');
            }
        });

        discardSouth.addEventListener('dragleave', () => {
            discardSouth.classList.remove('drag-over');
        });

        discardSouth.addEventListener('drop', (e) => {
            e.preventDefault();
            discardSouth.classList.remove('drag-over');
            if (!this.engine.gameOver && !this.isAiRunning && this.engine.turn === 0 && this.engine.turnPhase === 'discard' && this.dragSourceSlotIndex !== null) {
                this.ui.selectedSlotIndex = this.dragSourceSlotIndex;
                this.dragSourceSlotIndex = null;
                this.discardSelectedTile();
            }
        });

        // 5b. 101 Açılan Perler Alanına Tıklayarak veya Sürükleyerek Taş İşleme
        const openedArea = document.getElementById('openedMeldsContainer');
        if (openedArea) {
            openedArea.addEventListener('click', (e) => {
                const meldEl = e.target.closest('.table-meld-group');
                if (!meldEl) return;
                if (this.engine.gameMode !== '101' || !this.engine.players[0].hasOpened) return;
                if (this.engine.gameOver || this.isAiRunning || this.engine.turn !== 0 || this.engine.turnPhase !== 'discard') return;
                if (this.ui.selectedSlotIndex === null) return;

                const entryIdx = parseInt(meldEl.getAttribute('data-entry-idx'), 10);
                const meldIdx = parseInt(meldEl.getAttribute('data-meld-idx'), 10);
                this.tryLayOffSlotToMeld(this.ui.selectedSlotIndex, entryIdx, meldIdx);
            });

            openedArea.addEventListener('dragover', (e) => {
                const meldEl = e.target.closest('.table-meld-group');
                if (!meldEl || this.dragSourceSlotIndex === null) return;
                if (this.engine.gameMode !== '101' || !this.engine.players[0].hasOpened) return;
                if (this.engine.gameOver || this.isAiRunning || this.engine.turn !== 0 || this.engine.turnPhase !== 'discard') return;
                e.preventDefault();
            });

            openedArea.addEventListener('drop', (e) => {
                const meldEl = e.target.closest('.table-meld-group');
                if (!meldEl || this.dragSourceSlotIndex === null) return;
                e.preventDefault();
                const entryIdx = parseInt(meldEl.getAttribute('data-entry-idx'), 10);
                const meldIdx = parseInt(meldEl.getAttribute('data-meld-idx'), 10);
                const srcIdx = this.dragSourceSlotIndex;
                this.dragSourceSlotIndex = null;
                this.tryLayOffSlotToMeld(srcIdx, entryIdx, meldIdx);
            });
        }

        // 6. AKILLI SIRALAYICILAR
        document.getElementById('btnSortRuns').addEventListener('click', () => {
            const currentTiles = this.ui.getCurrentHandFromSlots();
            const slots = this.engine.arrangeByRuns(currentTiles);
            this.sound.playTileMove();
            this.ui.clearSelection();
            this.ui.setSlots(slots);
            this.ui.renderTable(this.engine);
            this.ui.setStatus('Taşlar seri perler halinde aralarında boşlukla dizildi.');
        });

        document.getElementById('btnSortSets').addEventListener('click', () => {
            const currentTiles = this.ui.getCurrentHandFromSlots();
            const slots = this.engine.arrangeBySets(currentTiles);
            this.sound.playTileMove();
            this.ui.clearSelection();
            this.ui.setSlots(slots);
            this.ui.renderTable(this.engine);
            this.ui.setStatus('Taşlar aynı sayılar (düz perler) halinde dizildi.');
        });

        document.getElementById('btnSortPairs').addEventListener('click', () => {
            const currentTiles = this.ui.getCurrentHandFromSlots();
            const slots = this.engine.arrangeByPairs(currentTiles);
            this.sound.playTileMove();
            this.ui.clearSelection();
            this.ui.setSlots(slots);
            this.ui.renderTable(this.engine);
            this.ui.setStatus('Çiftler yan yana ve aralarında boşlukla dizildi.');
        });

        // 7. 101 El Açma / Taş İşleme Düğmesi
        const btnOpen101 = document.getElementById('btnOpen101');
        if (btnOpen101) {
            btnOpen101.addEventListener('click', () => {
                this.handleOpen101();
            });
        }

        // 8. Eli Bitirme Düğmesi
        document.getElementById('btnFinish').addEventListener('click', () => {
            this.handlePlayerFinish();
        });

        // 9. Yeni Oyun Düğmesi (Yeni Maç)
        document.getElementById('btnNewGame').addEventListener('click', () => {
            this.startNewMatch();
        });

        // 10. Ses Düğmesi
        const btnSound = document.getElementById('btnSound');
        const soundIcon = document.getElementById('soundIcon');
        btnSound.addEventListener('click', () => {
            const enabled = this.sound.toggle();
            soundIcon.textContent = enabled ? '🔊' : '🔇';
        });

        // 11. Kurallar ve Zafer Modalları
        const btnRules = document.getElementById('btnRules');
        const modalRules = document.getElementById('modalRules');
        btnRules.addEventListener('click', () => {
            modalRules.classList.add('active');
        });

        document.querySelectorAll('[data-close-modal]').forEach(b => {
            b.addEventListener('click', (e) => {
                const modal = e.target.closest('.modal-overlay');
                if (modal) modal.classList.remove('active');
            });
        });

        document.getElementById('btnNextRound').addEventListener('click', () => {
            document.getElementById('modalWin').classList.remove('active');
            this.startNextRound();
        });
    }

    placeTileInFirstEmptySlot(tile) {
        for (let i = 0; i < 28; i++) {
            if (this.ui.istakaSlots[i] === null) {
                this.ui.istakaSlots[i] = tile;
                break;
            }
        }
        this.ui.renderIstaka();
        this.ui.update101Tracker(this.engine);
    }

    swapIstakaSlots(originIndex, targetIndex) {
        const originTile = this.ui.istakaSlots[originIndex];
        const targetTile = this.ui.istakaSlots[targetIndex];
        this.ui.istakaSlots[originIndex] = targetTile;
        this.ui.istakaSlots[targetIndex] = originTile;

        this.sound.playTileMove();
        this.ui.clearSelection();
        this.ui.renderIstaka();
        this.ui.renderTable(this.engine);
    }

    handleSlotClick(slotIndex) {
        const clickedTile = this.ui.istakaSlots[slotIndex];

        if (this.ui.selectedSlotIndex !== null) {
            if (this.ui.selectedSlotIndex === slotIndex) {
                this.ui.clearSelection();
                this.sound.playClick();
                this.ui.renderTable(this.engine);
                return;
            }

            this.swapIstakaSlots(this.ui.selectedSlotIndex, slotIndex);
            return;
        }

        if (clickedTile !== null) {
            this.ui.selectedSlotIndex = slotIndex;
            this.sound.playClick();
            this.ui.renderIstaka();
            this.ui.renderTable(this.engine);

            if (!this.engine.gameOver && this.engine.turn === 0 && this.engine.turnPhase === 'discard') {
                if (this.engine.gameMode === '101' && this.engine.players[0].hasOpened) {
                    this.ui.setStatus('Taş seçildi. Atmak için çift tıklayın/atık kutunuza tıklayın veya uygun açık pere dokunun.');
                } else {
                    this.ui.setStatus('Taş seçildi. Atmak için çift tıklayın veya atık kutunuza dokunun.');
                }
            }
        }
    }

    handleSlotDoubleClick(slotIndex) {
        if (!this.engine.gameOver && this.engine.turn === 0 && this.engine.turnPhase === 'discard' && !this.isAiRunning) {
            if (this.ui.istakaSlots[slotIndex]) {
                this.ui.selectedSlotIndex = slotIndex;
                this.discardSelectedTile();
            }
        }
    }

    tryLayOffSlotToMeld(slotIdx, entryIdx, meldIdx) {
        const tile = this.ui.istakaSlots[slotIdx];
        if (!tile) return;

        if (this.engine.players[0].tiles.length <= 1) {
            this.ui.setStatus('Son kalan 1 taşınızı masaya işleyemezsiniz; atarak bitirmelisiniz!');
            return;
        }

        const res = this.engine.layOffTileToTableMeld(0, tile.id, entryIdx, meldIdx);
        if (res.success) {
            this.sound.playTileMove();
            this.ui.istakaSlots[slotIdx] = null;
            this.ui.clearSelection();
            this.ui.renderIstaka();
            this.ui.renderTable(this.engine);
            this.ui.setStatus('Taş açık pere işlendi! Kalan taşlarınızı işleyebilir veya fazla taşınızı atabilirsiniz.');
        } else {
            this.sound.playClick();
            this.ui.setStatus('Seçili taş bu açık pere uymuyor.');
        }
    }

    promptHumanDiscardPhase() {
        if (this.engine.gameMode === 'classic') {
            const hand = this.ui.getCurrentHandFromSlots();
            if (this.engine.findWinningDiscardCandidate(hand, this.ui.istakaSlots)) {
                this.ui.setStatus('Tebrikler! Eliniz biter durumda — 🏆 BİTİR düğmesine basarak eli kazanabilirsiniz.');
                return;
            }
        } else if (this.engine.players[0].hasOpened && this.engine.players[0].tiles.length === 1) {
            this.ui.setStatus('Son 1 taşınız kaldı! 🏆 BİTİR düğmesine basın veya son taşınızı atın.');
            return;
        }
        this.ui.setStatus('Taş çektiniz. Istakanızdan atılacak bir taş seçin.');
    }

    discardSelectedTile() {
        if (this.ui.selectedSlotIndex === null || this.engine.gameOver || this.isAiRunning) return;

        const tileToDiscard = this.ui.istakaSlots[this.ui.selectedSlotIndex];
        if (!tileToDiscard) return;

        // 101 Modunda elinde son 1 taş varken atıyorsa doğrudan bitirir
        if (this.engine.gameMode === '101' && this.engine.players[0].hasOpened && this.engine.players[0].tiles.length === 1) {
            this.completeHumanWin(tileToDiscard.id, this.ui.selectedSlotIndex, 'normal');
            return;
        }

        const res = this.engine.discardTile(0, tileToDiscard.id);
        if (res) {
            this.sound.playTileDiscard();
            this.ui.istakaSlots[this.ui.selectedSlotIndex] = null;
            this.ui.clearSelection();
            this.ui.renderIstaka();
            this.ui.renderTable(this.engine);

            this.executeAiTurns(this.roundToken);
        }
    }

    handleOpen101() {
        if (this.engine.gameOver || this.isAiRunning) return;
        if (this.engine.turn !== 0 || this.engine.turnPhase !== 'discard') {
            this.ui.setStatus('Sıra sizde değilken veya taş çekmeden el açamazsınız!');
            return;
        }

        const human = this.engine.players[0];

        if (!human.hasOpened) {
            const evalRes = this.engine.evaluate101Hand(human.tiles);
            if (!evalRes.canOpen) {
                this.ui.setStatus('Eliniz henüz açmak için yetersiz! (En az 101 puan veya 5 çift gereklidir)');
                return;
            }

            const type = evalRes.canOpenRuns ? 'runs' : 'pairs';
            const res = this.engine.open101Hand(0, type);

            if (res.success) {
                this.sound.playTileMove();
                this.ui.clearSelection();
                this.ui.syncHandToIstaka(human.tiles, this.engine);
                this.ui.renderTable(this.engine);
                const msg = type === 'runs'
                    ? `${res.score} puan ile elinizi açtınız!`
                    : `${res.pairs} çift ile elinizi açtınız!`;
                this.ui.setStatus(`Tebrikler! ${msg} Taş işleyebilir veya fazla taşınızı atabilirsiniz.`);
            } else {
                this.ui.setStatus('El açıldıktan sonra atılacak en az 1 taş kalmalıdır.');
            }
            return;
        }

        // Zaten açtıysa: yeni oluşan perleri aç + uygun tek taşları işle
        const addedRes = this.engine.openAdditional101Melds(0);
        const laidOffCount = this.engine.autoLayOffAllPossible(0);

        if (addedRes.success || laidOffCount > 0) {
            this.sound.playTileMove();
            this.ui.clearSelection();
            this.ui.syncHandToIstaka(human.tiles, this.engine);
            this.ui.renderTable(this.engine);
            this.ui.setStatus(`Masaya ${addedRes.count || 0} yeni per açıldı, ${laidOffCount} taş işlendi.`);
        } else {
            this.sound.playClick();
            this.ui.setStatus('Masaya eklenecek yeni per veya işlenecek taş bulunamadı.');
        }
    }

    completeHumanWin(discardTileId, slotIdx, winType) {
        const res = this.engine.finishRoundWithWinner(0, discardTileId, winType);
        if (!res) return;

        this.sound.playWin();
        if (slotIdx !== -1 && slotIdx !== null) {
            this.ui.istakaSlots[slotIdx] = null;
        }
        this.ui.clearSelection();
        this.ui.renderIstaka();
        this.ui.renderTable(this.engine);

        let desc = '14 taşınızla kusursuz per oluşturdunuz ve eli bitirdiniz.';
        if (this.engine.gameMode === '101') {
            desc = 'Tüm perlerinizi açarak son taşınızı başarıyla attınız!';
        } else if (res.discardedOkey) {
            desc = 'Okey atarak eli bitirdiniz! Rakiplerden 4 puan düştü.';
        } else if (winType === 'cift') {
            desc = '7 Çift ile eli bitirdiniz! Rakiplerden 4 puan düştü.';
        }

        document.getElementById('winPlayerName').textContent = 'Tebrikler, Kazandınız! 🎉';
        document.getElementById('winDescription').textContent = desc;
        document.getElementById('modalWin').classList.add('active');
    }

    handlePlayerFinish() {
        if (this.engine.gameOver || this.isAiRunning) return;
        if (this.engine.turn !== 0 || this.engine.turnPhase !== 'discard') {
            this.ui.setStatus('Eli bitirmek için önce sıranızda taş çekmelisiniz!');
            return;
        }

        const hand = this.ui.getCurrentHandFromSlots();

        if (this.engine.gameMode === '101') {
            if (this.engine.players[0].hasOpened && hand.length === 1) {
                const slotIdx = this.ui.istakaSlots.findIndex(t => t && t.id === hand[0].id);
                this.completeHumanWin(hand[0].id, slotIdx, 'normal');
            } else {
                this.ui.setStatus('101 elini bitirmek için tüm perlerinizi açıp elinizde sadece 1 atılacak taş kalmalıdır!');
            }
            return;
        }

        if (hand.length !== 15) {
            this.ui.setStatus('Eli bitirmek için 15 taşınız olmalı (14 per + 1 atılacak taş)!');
            return;
        }

        const winCand = this.engine.findWinningDiscardCandidate(hand, this.ui.istakaSlots);
        if (winCand) {
            const slotIdx = this.ui.istakaSlots.findIndex(t => t && t.id === winCand.tile.id);
            this.completeHumanWin(winCand.tile.id, slotIdx, winCand.type);
        } else {
            this.sound.playClick();
            this.ui.setStatus('Istakanızdaki taşlar henüz geçerli bir 14\'lü per veya 7 çift oluşturmuyor!');
        }
    }

    handleDeckExhausted() {
        if (this.engine.gameOver) return;
        this.isAiRunning = false;
        this.engine.finishRoundByDeckExhaustion();
        this.ui.renderTable(this.engine);

        document.getElementById('winPlayerName').textContent = 'Deste Bitti!';
        document.getElementById('winDescription').textContent = this.engine.gameMode === '101'
            ? 'Ortadaki taşlar tükendi. Kalan taşlar ceza puanlarına eklendi.'
            : 'Ortadaki taşlar tükendi, el berabere tamamlandı.';
        document.getElementById('modalWin').classList.add('active');
    }

    // AI Bot Turlarını Çalıştır
    async executeAiTurns(myToken = this.roundToken) {
        this.isAiRunning = true;

        while (this.engine.turn !== 0 && !this.engine.gameOver) {
            if (myToken !== this.roundToken) return;

            const currentAi = this.engine.turn;
            const aiPlayer = this.engine.players[currentAi];
            const aiName = aiPlayer.name;

            this.ui.setStatus(`${aiName} düşünüyor...`);
            this.ui.renderTable(this.engine);
            await this.sleep(650);
            if (myToken !== this.roundToken || this.engine.gameOver) return;

            // 1. Taş Çekme
            const drawChoice = this.engine.decideAiDraw(currentAi);
            if (drawChoice === 'discard') {
                this.engine.drawFromDiscard(currentAi);
            } else {
                if (this.engine.deck.length === 0) {
                    this.handleDeckExhausted();
                    return;
                }
                this.engine.drawFromDeck(currentAi);
            }
            this.sound.playTileDraw();
            this.ui.renderTable(this.engine);

            await this.sleep(550);
            if (myToken !== this.roundToken || this.engine.gameOver) return;

            // 2. 101 Modunda AI El Açma, Ek Per İndirme ve Taş İşleme
            if (this.engine.gameMode === '101') {
                if (!aiPlayer.hasOpened) {
                    const evalRes = this.engine.evaluate101Hand(aiPlayer.tiles);
                    if (evalRes.canOpen) {
                        const type = evalRes.canOpenRuns ? 'runs' : 'pairs';
                        const res = this.engine.open101Hand(currentAi, type);
                        if (res.success) {
                            this.sound.playTileMove();
                            const label = type === 'runs' ? `${res.score} Puan` : `${res.pairs} Çift`;
                            this.ui.setStatus(`${aiName} elini masaya açtı! (${label})`);
                            this.ui.renderTable(this.engine);
                            await this.sleep(700);
                            if (myToken !== this.roundToken || this.engine.gameOver) return;
                        }
                    }
                }

                if (aiPlayer.hasOpened) {
                    const extra = this.engine.openAdditional101Melds(currentAi);
                    const laid = this.engine.autoLayOffAllPossible(currentAi);
                    if (extra.success || laid > 0) {
                        this.sound.playTileMove();
                        this.ui.setStatus(`${aiName} masaya taş işledi.`);
                        this.ui.renderTable(this.engine);
                        await this.sleep(500);
                        if (myToken !== this.roundToken || this.engine.gameOver) return;
                    }
                }
            }

            // 3. Bitirme Kontrolü
            if (this.engine.gameMode === '101') {
                if (aiPlayer.hasOpened && aiPlayer.tiles.length === 1) {
                    const lastTile = aiPlayer.tiles[0];
                    this.engine.finishRoundWithWinner(currentAi, lastTile.id, 'normal');
                    this.sound.playWin();
                    this.ui.renderTable(this.engine);

                    document.getElementById('winPlayerName').textContent = `${aiName} Kazandı! 🤖`;
                    document.getElementById('winDescription').textContent = `${aiName} 101 elini bitirdi.`;
                    document.getElementById('modalWin').classList.add('active');
                    this.isAiRunning = false;
                    return;
                }
            } else {
                const winCand = this.engine.findWinningDiscardCandidate(aiPlayer.tiles);
                if (winCand) {
                    this.engine.finishRoundWithWinner(currentAi, winCand.tile.id, winCand.type);
                    this.sound.playWin();
                    this.ui.renderTable(this.engine);

                    document.getElementById('winPlayerName').textContent = `${aiName} Kazandı! 🤖`;
                    document.getElementById('winDescription').textContent = `${aiName} eli bitirdi.`;
                    document.getElementById('modalWin').classList.add('active');
                    this.isAiRunning = false;
                    return;
                }
            }

            // 4. Taş Atma
            const discardTileId = this.engine.decideAiDiscard(currentAi);
            this.engine.discardTile(currentAi, discardTileId);
            this.sound.playTileDiscard();
            this.ui.renderTable(this.engine);

            await this.sleep(500);
        }

        if (myToken !== this.roundToken || this.engine.gameOver) return;
        this.isAiRunning = false;
        this.ui.renderTable(this.engine);

        // Eğer deste bittiyse ve yerden de alamıyorsa eli bitir
        if (this.engine.deck.length === 0 && !this.engine.canDrawFromDiscard(0).allowed) {
            this.ui.setStatus('Destede taş kalmadı! El tamamlanıyor...');
            await this.sleep(900);
            if (myToken !== this.roundToken || this.engine.gameOver) return;
            this.handleDeckExhausted();
            return;
        }

        if (this.engine.canDrawFromDiscard(0).allowed) {
            this.ui.setStatus('Sıra sizde! Ortadan veya solunuzdaki Batı\'nın attığı taştan çekin.');
        } else {
            this.ui.setStatus('Sıra sizde! Ortadaki desteden taş çekin.');
        }
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

window.addEventListener('DOMContentLoaded', () => {
    window.okeyApp = new OkeyApp();
});
