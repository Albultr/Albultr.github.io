// Okey Kullanıcı Arayüzü (UI Renderer, Istaka Yönetimi ve 101 Masası)

class OkeyUI {
    constructor() {
        // 28 yuvalı ıstaka (0-13 üst sıra, 14-27 alt sıra)
        this.istakaSlots = Array(28).fill(null);
        this.selectedSlotIndex = null;
        this.initIstakaSlots();
    }

    initIstakaSlots() {
        const topRow = document.getElementById('istakaRowTop');
        const bottomRow = document.getElementById('istakaRowBottom');

        topRow.innerHTML = '';
        bottomRow.innerHTML = '';

        for (let i = 0; i < 14; i++) {
            const slot = document.createElement('div');
            slot.className = 'istaka-slot';
            slot.setAttribute('data-slot-idx', i);
            topRow.appendChild(slot);
        }

        for (let i = 14; i < 28; i++) {
            const slot = document.createElement('div');
            slot.className = 'istaka-slot';
            slot.setAttribute('data-slot-idx', i);
            bottomRow.appendChild(slot);
        }
    }

    setSlots(slots) {
        this.istakaSlots = [...slots];
        this.renderIstaka();
    }

    // Oyuncunun taşlarını ıstakaya senkronize et
    syncHandToIstaka(tiles, engine = null) {
        if (engine) {
            const slots = engine.arrangeByRuns(tiles);
            this.setSlots(slots);
        } else {
            this.istakaSlots.fill(null);
            for (let i = 0; i < tiles.length && i < 28; i++) {
                this.istakaSlots[i] = tiles[i];
            }
            this.renderIstaka();
        }
    }

    createTileElement(tile, options = {}) {
        const el = document.createElement('div');
        el.className = `okey-tile tile-${tile.color}`;
        el.setAttribute('data-tile-id', tile.id);

        if (options.draggable) {
            el.setAttribute('draggable', 'false');
        }

        if (tile.isFake) {
            el.classList.add('tile-fake');
            el.title = `Sahte Okey (${COLOR_NAMES_TR[tile.color] || ''} ${tile.value})`;
            el.innerHTML = `
                <div class="tile-fake-crest">⭐</div>
                <div class="tile-number">${tile.value}</div>
                <div class="tile-dot"></div>
            `;
        } else {
            el.innerHTML = `
                <div class="tile-number">${tile.value}</div>
                <div class="tile-dot"></div>
            `;
        }

        if (tile.isOkey) {
            el.classList.add('tile-is-okey');
            const badge = document.createElement('div');
            badge.className = 'okey-badge';
            badge.innerHTML = '👑';
            badge.title = 'Gerçek OKEY (Joker)';
            el.appendChild(badge);
        }

        return el;
    }

    renderIstaka() {
        for (let i = 0; i < 28; i++) {
            const slotEl = document.querySelector(`.istaka-slot[data-slot-idx="${i}"]`);
            if (!slotEl) continue;

            slotEl.innerHTML = '';
            const tile = this.istakaSlots[i];

            if (tile) {
                const tileEl = this.createTileElement(tile, { draggable: true });
                tileEl.setAttribute('data-slot-idx', i);
                if (this.selectedSlotIndex === i) {
                    tileEl.classList.add('selected');
                }
                slotEl.appendChild(tileEl);
            }
        }
    }

    renderTable(engine) {
        // 1. Deste Sayısı
        const deckCountEl = document.getElementById('deckCount');
        if (deckCountEl) {
            deckCountEl.textContent = `${engine.deck.length} Taş`;
        }
        const drawDeck = document.getElementById('drawDeck');
        if (drawDeck) {
            if (!engine.gameOver && engine.turn === 0 && engine.turnPhase === 'draw' && engine.deck.length > 0) {
                drawDeck.classList.remove('disabled');
            } else {
                drawDeck.classList.add('disabled');
            }
        }

        // 2. Gösterge Taşı
        const indicatorSlot = document.getElementById('indicatorSlot');
        if (indicatorSlot) {
            indicatorSlot.innerHTML = '';
            if (engine.indicator) {
                const indEl = this.createTileElement(engine.indicator);
                indicatorSlot.appendChild(indEl);
            }
        }

        // 3. Atık Taşlar
        const canDrawWest = engine.canDrawFromDiscard(0).allowed;
        for (let p = 0; p < 4; p++) {
            const box = document.getElementById(`discard-${p}`);
            if (!box) continue;

            box.innerHTML = '';
            box.classList.remove('can-draw');

            const pile = engine.discards[p];
            if (pile.length > 0) {
                const topTile = pile[pile.length - 1];
                const tileEl = this.createTileElement(topTile);
                box.appendChild(tileEl);
            }

            if (p === 3 && canDrawWest) {
                box.classList.add('can-draw');
            }
        }

        // 4. Oyuncu Rozetleri ve Skorları
        for (let p = 1; p <= 3; p++) {
            const badge = document.getElementById(`badge-${p}`);
            if (!badge) continue;

            if (!engine.gameOver && engine.turn === p) {
                badge.classList.add('active-turn');
            } else {
                badge.classList.remove('active-turn');
            }

            const scoreEl = document.getElementById(`score-${p}`);
            if (scoreEl) {
                const tileCount = engine.players[p].tiles.length;
                if (engine.gameMode === '101') {
                    const statusText = engine.players[p].hasOpened ? ' ✅' : '';
                    scoreEl.textContent = `Ceza: ${engine.scores[p]} · ${tileCount} Taş${statusText}`;
                } else {
                    scoreEl.textContent = `Puan: ${engine.scores[p]} · ${tileCount} Taş`;
                }
            }
        }

        // Kendi puan rozeti
        const selfScoreEl = document.getElementById('playerSelfScore');
        if (selfScoreEl) {
            if (engine.gameMode === '101') {
                selfScoreEl.textContent = `Cezanız: ${engine.scores[0]}`;
            } else {
                selfScoreEl.textContent = `Puanınız: ${engine.scores[0]}`;
            }
        }

        // 5. 101 Masaya Açılan Perler Bölgesi
        const openedArea = document.getElementById('openedMeldsContainer');
        const selectedTile = this.selectedSlotIndex !== null ? this.istakaSlots[this.selectedSlotIndex] : null;
        const canInteractiveLayoff = engine.gameMode === '101' &&
            engine.players[0].hasOpened &&
            !engine.gameOver &&
            engine.turn === 0 &&
            engine.turnPhase === 'discard' &&
            engine.players[0].tiles.length > 1 &&
            selectedTile !== null;

        if (openedArea) {
            if (engine.gameMode === '101') {
                openedArea.style.display = 'flex';
                openedArea.innerHTML = '';

                if (engine.tableOpenedMelds.length === 0) {
                    openedArea.innerHTML = '<span class="empty-melds-label">Masaya henüz el açılmadı. (En az 101 puan veya 5 çift gerekir)</span>';
                } else {
                    engine.tableOpenedMelds.forEach((entry, entryIdx) => {
                        entry.melds.forEach((meld, meldIdx) => {
                            const meldGroupEl = document.createElement('div');
                            meldGroupEl.className = 'table-meld-group';
                            meldGroupEl.setAttribute('data-owner', entry.playerName);
                            meldGroupEl.setAttribute('data-entry-idx', entryIdx);
                            meldGroupEl.setAttribute('data-meld-idx', meldIdx);

                            if (canInteractiveLayoff && engine.canAddTileToMeld(selectedTile, meld).valid) {
                                meldGroupEl.classList.add('can-layoff');
                                meldGroupEl.title = `${entry.playerName} perine seçili taşı işlemek için tıklayın`;
                            } else {
                                meldGroupEl.title = `${entry.playerName}`;
                            }

                            for (const t of meld.tiles) {
                                const miniTile = this.createTileElement(t);
                                miniTile.classList.add('table-opened-tile');
                                meldGroupEl.appendChild(miniTile);
                            }
                            openedArea.appendChild(meldGroupEl);
                        });
                    });
                }
            } else {
                openedArea.style.display = 'none';
            }
        }

        // 6. BİTİR düğmesi ve 101 Takipçisi
        this.updateFinishHint(engine);
        this.update101Tracker(engine);
    }

    updateFinishHint(engine) {
        const btnFinish = document.getElementById('btnFinish');
        if (!btnFinish) return;

        let readyToWin = false;
        if (!engine.gameOver && engine.turn === 0 && engine.turnPhase === 'discard') {
            if (engine.gameMode === '101') {
                readyToWin = engine.players[0].hasOpened && engine.players[0].tiles.length === 1;
            } else {
                const hand = this.getCurrentHandFromSlots();
                readyToWin = engine.findWinningDiscardCandidate(hand, this.istakaSlots) !== null;
            }
        }

        btnFinish.classList.toggle('finish-ready', readyToWin);
    }

    // 101 Canlı Puan Göstergesi ve El Açma / Taş İşleme Düğmesi
    update101Tracker(engine) {
        const tracker = document.getElementById('tracker101');
        const btnOpen = document.getElementById('btnOpen101');

        if (!tracker || !btnOpen) return;

        if (engine.gameMode === '101') {
            tracker.style.display = 'inline-flex';
            btnOpen.style.display = 'inline-flex';

            const hand = this.getCurrentHandFromSlots();
            const human = engine.players[0];

            if (human.hasOpened) {
                const hasMoreMelds = human.tiles.length > 2 && (
                    engine.findBestNonOverlappingMelds(human.tiles, 'run').melds.length > 0 ||
                    (human.openedType === 'pairs' && engine.findPairs(human.tiles).pairs.length > 0)
                );
                const hasLayOff = human.tiles.length > 1 && human.tiles.some(t =>
                    engine.tableOpenedMelds.some(e => e.melds.some(m => engine.canAddTileToMeld(t, m).valid))
                );

                tracker.innerHTML = `✅ El Açıldı (${human.openedType === 'runs' ? 'Seri' : 'Çift'}) · Kalan: <strong>${human.tiles.length}</strong>`;
                tracker.className = 'tracker-101 opened';

                if (!engine.gameOver && engine.turn === 0 && engine.turnPhase === 'discard' && (hasMoreMelds || hasLayOff)) {
                    btnOpen.disabled = false;
                    btnOpen.innerHTML = '<span>➕</span> Per / Taş İşle';
                } else {
                    btnOpen.disabled = true;
                    btnOpen.innerHTML = '<span>✅</span> El Açıldı';
                }
            } else {
                btnOpen.innerHTML = '<span>📖</span> El Aç (101)';
                const evalRes = engine.evaluate101Hand(hand);

                if (evalRes.canOpenRuns) {
                    tracker.innerHTML = `Per Toplamı: <strong>${evalRes.totalScore}</strong> / 101 ✅ (Açabilirsiniz!)`;
                    tracker.className = 'tracker-101 ready';
                    btnOpen.disabled = false;
                } else if (evalRes.canOpenPairs) {
                    tracker.innerHTML = `Çift Sayısı: <strong>${evalRes.pairCount}</strong> / 5 Çift ✅ (Çiftten Açabilirsiniz!)`;
                    tracker.className = 'tracker-101 ready';
                    btnOpen.disabled = false;
                } else {
                    tracker.innerHTML = `Per Toplamı: <strong>${evalRes.totalScore}</strong> / 101 (Çift: ${evalRes.pairCount}/5)`;
                    tracker.className = 'tracker-101';
                    btnOpen.disabled = true;
                }
            }
        } else {
            tracker.style.display = 'none';
            btnOpen.style.display = 'none';
        }
    }

    setStatus(text) {
        const el = document.getElementById('statusMessage');
        if (el) el.textContent = text;
    }

    clearSelection() {
        this.selectedSlotIndex = null;
        document.querySelectorAll('.okey-tile.selected').forEach(el => el.classList.remove('selected'));
    }

    getCurrentHandFromSlots() {
        return this.istakaSlots.filter(t => t !== null);
    }
}

window.OkeyUI = OkeyUI;
