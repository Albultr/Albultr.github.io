// Okey Oyun ve Kural Motoru (Düz Okey & 101 Yüzbir Okey Destekli)

const OKEY_COLORS = ['yellow', 'blue', 'black', 'red'];
const COLOR_NAMES_TR = {
    yellow: 'Sarı',
    blue: 'Mavi',
    black: 'Siyah',
    red: 'Kırmızı'
};

class OkeyTile {
    constructor(id, color, value, isFake = false) {
        this.id = id;
        this.color = color;       // 'yellow' | 'blue' | 'black' | 'red' | 'fake'
        this.value = value;       // 1..13
        this.isFake = isFake;
        this.isOkey = false;
    }

    clone() {
        const copy = new OkeyTile(this.id, this.color, this.value, this.isFake);
        copy.isOkey = this.isOkey;
        return copy;
    }

    getEffectiveValue(engine) {
        if (this.isFake && engine && engine.okeyValue) return engine.okeyValue;
        return this.value;
    }

    getEffectiveColor(engine) {
        if (this.isFake && engine && engine.okeyColor) return engine.okeyColor;
        return this.color;
    }
}

class OkeyEngine {
    constructor() {
        this.gameMode = 'classic'; // 'classic' (Düz Okey) | '101' (101 Yüzbir Okey)
        this.starterPlayerIndex = 0;
        this.reset();
    }

    setGameMode(mode) {
        this.gameMode = mode; // 'classic' | '101'
    }

    reset() {
        this.deck = [];
        this.indicator = null;
        this.okeyColor = null;
        this.okeyValue = null;
        this.starterPlayerIndex = 0;
        this.roundNumber = 1;
        this.players = [
            { id: 0, name: 'Siz', isHuman: true, tiles: [], hasOpened: false, openedMelds: [], openedType: null },
            { id: 1, name: 'Doğu', isHuman: false, tiles: [], hasOpened: false, openedMelds: [], openedType: null },
            { id: 2, name: 'Kuzey', isHuman: false, tiles: [], hasOpened: false, openedMelds: [], openedType: null },
            { id: 3, name: 'Batı', isHuman: false, tiles: [], hasOpened: false, openedMelds: [], openedType: null }
        ];
        this.tableOpenedMelds = [];
        this.turn = 0;
        this.turnPhase = 'discard';
        this.discards = [[], [], [], []];
        this.gameOver = false;
        this.winner = null;
        this.winType = null;
        // Klasik Okey'de 20'den düşmeli puan, 101 Okey'de az ceza iyi
        this.scores = this.gameMode === '101' ? [0, 0, 0, 0] : [20, 20, 20, 20];
    }

    // 106 taşlık deste oluştur (2 x 52 normal + 2 Sahte Okey)
    generateDeck() {
        const deck = [];
        let idCounter = 1;

        for (let set = 0; set < 2; set++) {
            for (const color of OKEY_COLORS) {
                for (let val = 1; val <= 13; val++) {
                    deck.push(new OkeyTile(idCounter++, color, val, false));
                }
            }
        }

        deck.push(new OkeyTile(idCounter++, 'fake', 0, true));
        deck.push(new OkeyTile(idCounter++, 'fake', 0, true));

        // Fisher-Yates Karıştırma
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }

        return deck;
    }

    // Yeni el dağıt (starterPlayerIndex verilirse belirlenen oyuncu başlar)
    startRound(starterPlayerIndex = null) {
        if (starterPlayerIndex !== null && starterPlayerIndex !== undefined) {
            this.starterPlayerIndex = starterPlayerIndex;
        }
        const starter = ((this.starterPlayerIndex % 4) + 4) % 4;
        this.starterPlayerIndex = starter;

        this.deck = this.generateDeck();
        this.discards = [[], [], [], []];
        this.tableOpenedMelds = [];
        this.gameOver = false;
        this.winner = null;
        this.winType = null;
        this.turn = starter;
        this.turnPhase = 'discard';

        for (let p = 0; p < 4; p++) {
            this.players[p].hasOpened = false;
            this.players[p].openedMelds = [];
            this.players[p].openedType = null;
            this.players[p].tiles = [];
        }

        // Gösterge taşını belirle (Sahte okey gösterge olmaz)
        let indicatorIdx = 0;
        while (this.deck[indicatorIdx].isFake) {
            indicatorIdx++;
        }
        this.indicator = this.deck.splice(indicatorIdx, 1)[0];

        // Okey: Göstergenin aynı rengi ve 1 fazlası (13 -> 1)
        this.okeyColor = this.indicator.color;
        this.okeyValue = this.indicator.value === 13 ? 1 : (this.indicator.value + 1);

        for (const tile of this.deck) {
            if (!tile.isFake && tile.color === this.okeyColor && tile.value === this.okeyValue) {
                tile.isOkey = true;
            }
            if (tile.isFake) {
                tile.color = this.okeyColor;
                tile.value = this.okeyValue;
            }
        }

        // Dağıtım: Klasik Okey 15/14, 101 Okey 22/21
        const baseCount = (this.gameMode === '101') ? 21 : 14;

        for (let p = 0; p < 4; p++) {
            const count = (p === starter) ? (baseCount + 1) : baseCount;
            this.players[p].tiles = this.deck.splice(0, count);
        }
    }

    startNextRound() {
        this.roundNumber += 1;
        this.starterPlayerIndex = (this.starterPlayerIndex + 1) % 4;
        this.startRound(this.starterPlayerIndex);
    }

    // Ortadan taş çek
    drawFromDeck(playerIndex) {
        if (this.gameOver || this.deck.length === 0) return null;
        if (this.turn !== playerIndex || this.turnPhase !== 'draw') return null;

        const tile = this.deck.pop();
        this.players[playerIndex].tiles.push(tile);
        this.turnPhase = 'discard';
        return tile;
    }

    // 101 ve Klasik kurallarına göre yerden taş çekilebilir mi?
    canDrawFromDiscard(playerIndex) {
        if (this.gameOver || this.turn !== playerIndex || this.turnPhase !== 'draw') {
            return { allowed: false, reason: 'Sıra çekme aşamasında değil.' };
        }
        const prevPlayer = (playerIndex + 3) % 4;
        const pile = this.discards[prevPlayer];
        if (pile.length === 0) {
            return { allowed: false, reason: 'Solunuzda çekilecek taş yok.' };
        }

        if (this.gameMode === '101' && !this.players[playerIndex].hasOpened) {
            const topTile = pile[pile.length - 1];
            const testHand = [...this.players[playerIndex].tiles, topTile];
            const evalRes = this.evaluate101Hand(testHand);
            if (!evalRes.canOpen) {
                return {
                    allowed: false,
                    reason: '101 Okey kuralı: El açmadan yerden taş almak için o taşla en az 101 puan veya 5 çift açabilmelisiniz.'
                };
            }
        }

        return { allowed: true };
    }

    // Solundaki oyuncunun attığı taşı çek
    drawFromDiscard(playerIndex) {
        const check = this.canDrawFromDiscard(playerIndex);
        if (!check.allowed) return null;

        const prevPlayer = (playerIndex + 3) % 4;
        const pile = this.discards[prevPlayer];
        const tile = pile.pop();
        this.players[playerIndex].tiles.push(tile);
        this.turnPhase = 'discard';
        return tile;
    }

    // Taş at
    discardTile(playerIndex, tileId) {
        if (this.gameOver || this.turn !== playerIndex || this.turnPhase !== 'discard') return null;

        const p = this.players[playerIndex];
        const idx = p.tiles.findIndex(t => t.id === tileId);
        if (idx === -1) return null;

        const discardedTile = p.tiles.splice(idx, 1)[0];
        this.discards[playerIndex].push(discardedTile);

        // Sırayı geçir
        this.turn = (this.turn + 1) % 4;
        this.turnPhase = 'draw';

        return discardedTile;
    }

    // Bir eli bitirip puanları işle
    finishRoundWithWinner(winnerIndex, discardTileId, winType = 'normal') {
        const p = this.players[winnerIndex];
        const discarded = this.discardTile(winnerIndex, discardTileId);
        if (!discarded) return null;

        const discardedOkey = discarded.isOkey;
        this.gameOver = true;
        this.winner = winnerIndex;
        this.winType = discardedOkey ? 'okey_discard' : winType;

        if (this.gameMode === '101') {
            const finishBonus = discardedOkey ? -202 : -101;
            this.scores[winnerIndex] += finishBonus;
            for (let i = 0; i < 4; i++) {
                if (i === winnerIndex) continue;
                const opp = this.players[i];
                const mult = discardedOkey ? 2 : 1;
                if (!opp.hasOpened) {
                    this.scores[i] += 202 * mult;
                } else {
                    const handSum = opp.tiles.reduce((sum, t) => sum + (t.isOkey ? 101 : t.value), 0);
                    this.scores[i] += handSum * mult;
                }
            }
        } else {
            const penalty = (winType === 'cift' || discardedOkey) ? 4 : 2;
            for (let i = 0; i < 4; i++) {
                if (i !== winnerIndex) {
                    this.scores[i] -= penalty;
                }
            }
        }

        return {
            winner: winnerIndex,
            discardedTile: discarded,
            winType: this.winType,
            discardedOkey
        };
    }

    // Deste tükendiğinde eli sonlandır (sonsuz döngüyü önler)
    finishRoundByDeckExhaustion() {
        this.gameOver = true;
        this.winner = null;
        this.winType = 'deck_empty';

        if (this.gameMode === '101') {
            for (let i = 0; i < 4; i++) {
                const p = this.players[i];
                if (!p.hasOpened) {
                    this.scores[i] += 202;
                } else {
                    const handSum = p.tiles.reduce((sum, t) => sum + (t.isOkey ? 25 : t.value), 0);
                    this.scores[i] += handSum;
                }
            }
        }

        return { winner: null, winType: 'deck_empty' };
    }

    // ========================================================
    // PER DOĞRULAMA MOTORU (OKEY / JOKER TAM DESTEKLİ)
    // ========================================================

    calculateMeldScore(meld) {
        if (typeof meld.score === 'number') return meld.score;
        return meld.tiles.reduce((sum, t) => sum + t.value, 0);
    }

    // Verilen taş grubunun geçerli bir Seri veya Düz Per olup olmadığını kontrol eder
    isValidMeld(group) {
        if (!group || group.length < 3 || group.length > 13) {
            return { valid: false };
        }

        const okeys = group.filter(t => t.isOkey);
        const regulars = group.filter(t => !t.isOkey);

        if (regulars.length === 0) {
            return { valid: false };
        }

        // 1. DÜZ PER KONTROLÜ (3 veya 4 taş, aynı sayı, farklı renkler)
        if (group.length <= 4) {
            const targetVal = regulars[0].value;
            const sameVal = regulars.every(t => t.value === targetVal);
            const colors = new Set(regulars.map(t => t.color));
            if (sameVal && colors.size === regulars.length) {
                const ordered = [...regulars, ...okeys];
                return {
                    valid: true,
                    type: 'set',
                    value: targetVal,
                    tiles: ordered,
                    score: targetVal * group.length
                };
            }
        }

        // 2. SERİ PER KONTROLÜ (Aynı renk, ardışık sayılar; 12-13-1 dahil, 13-1-2 hariç)
        const targetColor = regulars[0].color;
        if (!regulars.every(t => t.color === targetColor)) {
            return { valid: false };
        }

        const regVals = regulars.map(t => t.value);
        if (new Set(regVals).size !== regVals.length) {
            return { valid: false };
        }

        const L = group.length;
        const hasAce = regVals.includes(1);
        const aceOptions = hasAce ? [false, true] : [false];
        let bestRun = null;

        for (const aceHigh of aceOptions) {
            const mapped = regulars.map(t => ({
                tile: t,
                pos: (t.value === 1 && aceHigh) ? 14 : t.value
            }));

            const minPos = Math.min(...mapped.map(m => m.pos));
            const maxPos = Math.max(...mapped.map(m => m.pos));

            if (maxPos - minPos + 1 > L) continue;

            // Bu taşları içine alan geçerli [start .. start + L - 1] pencerelerini dene
            const minStart = Math.max(1, maxPos - L + 1);
            const maxStart = Math.min(14 - L + 1, minPos);

            for (let start = minStart; start <= maxStart; start++) {
                const end = start + L - 1;
                // Her normal taş bu aralıkta ve hiç çakışma yok
                const posToTile = new Map();
                for (const m of mapped) {
                    posToTile.set(m.pos, m.tile);
                }

                const missingCount = L - posToTile.size;
                if (missingCount !== okeys.length) continue;

                const ordered = [];
                let okeyIdx = 0;
                let score = 0;

                for (let pos = start; pos <= end; pos++) {
                    const faceVal = pos === 14 ? 1 : pos;
                    score += faceVal;
                    if (posToTile.has(pos)) {
                        ordered.push(posToTile.get(pos));
                    } else {
                        ordered.push(okeys[okeyIdx++]);
                    }
                }

                if (!bestRun || score > bestRun.score) {
                    bestRun = {
                        valid: true,
                        type: 'run',
                        color: targetColor,
                        startPos: start,
                        endPos: end,
                        tiles: ordered,
                        score
                    };
                }
            }
        }

        return bestRun || { valid: false };
    }

    // Bir perdeki yinelenen değerler için kopya kombinasyonları üret (örn. iki Kırmızı 5 varsa ikisini de dener)
    _expandCopySelections(posToTilesMap, positions, idx, current, out) {
        if (idx === positions.length) {
            out.push([...current]);
            return;
        }
        const candidates = posToTilesMap.get(positions[idx]);
        for (const tile of candidates) {
            current.push(tile);
            this._expandCopySelections(posToTilesMap, positions, idx + 1, current, out);
            current.pop();
        }
    }

    // Tüm geçerli seri ve düz perleri bul (Okey / Joker dahil)
    findPotentialMelds(tiles, preferType = 'run') {
        const okeys = tiles.filter(t => t.isOkey);
        const regulars = tiles.filter(t => !t.isOkey);
        const byIdKey = new Map();

        const registerMeld = (meld) => {
            if (!meld || !meld.valid) return;
            const idKey = meld.tiles.map(t => t.id).sort((a, b) => a - b).join(',');
            const existing = byIdKey.get(idKey);
            if (!existing || meld.score > existing.score ||
                (meld.score === existing.score && meld.type === preferType && existing.type !== preferType)) {
                byIdKey.set(idKey, meld);
            }
        };

        // 1. SERİ PERLER (Renk bazlı)
        const byColor = {};
        for (const t of regulars) {
            if (!byColor[t.color]) byColor[t.color] = [];
            byColor[t.color].push(t);
        }

        for (const col of Object.keys(byColor)) {
            const list = byColor[col];
            const posMap = new Map();
            for (const t of list) {
                if (!posMap.has(t.value)) posMap.set(t.value, []);
                posMap.get(t.value).push(t);
                if (t.value === 1) {
                    if (!posMap.has(14)) posMap.set(14, []);
                    posMap.get(14).push(t);
                }
            }

            // Okey sayısına göre pencere uzunluğu ve başlangıcı tarama
            for (let start = 1; start <= 12; start++) {
                const maxLen = Math.min(13, 14 - start + 1);
                for (let len = 3; len <= maxLen; len++) {
                    const end = start + len - 1;
                    // [1..13] ile [14] aynı taşın iki pozisyonudur; pencere 1..14 içinde zaten 1 ve 14'ü aynı anda barındıramaz (maxLen <= 13)
                    const presentPositions = [];
                    let missing = 0;
                    for (let pos = start; pos <= end; pos++) {
                        if (posMap.has(pos)) {
                            presentPositions.push(pos);
                        } else {
                            missing++;
                        }
                    }

                    if (presentPositions.length === 0 || missing > okeys.length) continue;

                    const okeySubsets = missing === 0 ? [[]]
                        : (missing === 1 ? okeys.map(o => [o]) : [okeys.slice(0, 2)]);
                    const combos = [];
                    this._expandCopySelections(posMap, presentPositions, 0, [], combos);

                    for (const regCombo of combos) {
                        for (const okeySubset of okeySubsets) {
                            const res = this.isValidMeld([...regCombo, ...okeySubset]);
                            if (res.valid) registerMeld(res);
                        }
                    }
                }
            }
        }

        // 2. DÜZ PERLER (Sayı bazlı, farklı renkler)
        const byValue = {};
        for (const t of regulars) {
            if (!byValue[t.value]) byValue[t.value] = [];
            byValue[t.value].push(t);
        }

        for (const valStr of Object.keys(byValue)) {
            const list = byValue[valStr];
            const colorMap = {};
            for (const t of list) {
                if (!colorMap[t.color]) colorMap[t.color] = [];
                colorMap[t.color].push(t);
            }
            const colors = Object.keys(colorMap);

            // Alt küme olarak 1..4 farklı renk seç ve ihtiyaç halinde Okey ile 3 veya 4'e tamamla
            const colorSubsets = [];
            const pickColors = (idx, chosen) => {
                if (chosen.length >= 1) colorSubsets.push([...chosen]);
                if (chosen.length === 4) return;
                for (let i = idx; i < colors.length; i++) {
                    chosen.push(colors[i]);
                    pickColors(i + 1, chosen);
                    chosen.pop();
                }
            };
            pickColors(0, []);

            for (const colSubset of colorSubsets) {
                const posTileLists = new Map(colSubset.map(c => [c, colorMap[c]]));
                const regCombos = [];
                this._expandCopySelections(posTileLists, colSubset, 0, [], regCombos);

                for (const targetSize of [3, 4]) {
                    const neededOkeys = targetSize - colSubset.length;
                    if (neededOkeys < 0 || neededOkeys > okeys.length) continue;

                    const okeySubsets = neededOkeys === 0 ? [[]]
                        : (neededOkeys === 1 ? okeys.map(o => [o]) : [okeys.slice(0, 2)]);
                    for (const regCombo of regCombos) {
                        for (const okeySlice of okeySubsets) {
                            const res = this.isValidMeld([...regCombo, ...okeySlice]);
                            if (res.valid) registerMeld(res);
                        }
                    }
                }
            }
        }

        return Array.from(byIdKey.values());
    }

    // Çakışmayan en iyi per kümesini tam arama (backtracking) ile seç
    findBestNonOverlappingMelds(tiles, preferType = 'run') {
        const potentialMelds = this.findPotentialMelds(tiles, preferType);
        if (potentialMelds.length === 0) {
            return { melds: [], usedTileIds: new Set(), totalScore: 0 };
        }

        // En az Okey harcayan, tercih edilen tip ve en yüksek taş/puanlı perleri öne al
        potentialMelds.sort((a, b) => {
            const aOkeys = a.tiles.filter(t => t.isOkey).length;
            const bOkeys = b.tiles.filter(t => t.isOkey).length;
            if (b.tiles.length !== a.tiles.length) return b.tiles.length - a.tiles.length;
            if (b.score !== a.score) return b.score - a.score;
            if (a.type !== b.type) {
                if (a.type === preferType) return -1;
                if (b.type === preferType) return 1;
            }
            return aOkeys - bOkeys;
        });

        const tileIdToBit = new Map();
        tiles.forEach((t, idx) => tileIdToBit.set(t.id, BigInt(1) << BigInt(idx)));

        const candidates = potentialMelds.map(m => {
            let mask = 0n;
            for (const t of m.tiles) mask |= tileIdToBit.get(t.id);
            return { meld: m, mask, count: m.tiles.length, score: m.score };
        });

        const popcountBigInt = (mask) => {
            let c = 0;
            let m = mask;
            while (m > 0n) {
                m &= (m - 1n);
                c++;
            }
            return c;
        };

        const n = candidates.length;
        const suffixUnion = new Array(n + 1).fill(0n);
        for (let i = n - 1; i >= 0; i--) {
            suffixUnion[i] = suffixUnion[i + 1] | candidates[i].mask;
        }

        // Maksimum kapsanan taş sayısı (öncelik 1) ve toplam puan (öncelik 2)
        let bestCombo = [];
        let bestCount = 0;
        let bestScore = 0;
        let statesVisited = 0;
        const MAX_STATES = 35000;
        const stopOnFullCover = (preferType !== 'score');

        const search = (idx, usedMask, currentCount, currentScore, currentList) => {
            if (statesVisited >= MAX_STATES) return;
            if (stopOnFullCover && bestCount === tiles.length) return;
            statesVisited++;

            if (currentCount > bestCount || (currentCount === bestCount && currentScore > bestScore)) {
                bestCount = currentCount;
                bestScore = currentScore;
                bestCombo = [...currentList];
                if (stopOnFullCover && bestCount === tiles.length) return;
            }

            if (idx >= n) return;

            const maxCoverable = popcountBigInt(usedMask | suffixUnion[idx]);
            if (maxCoverable < bestCount) return;

            for (let i = idx; i < n; i++) {
                const c = candidates[i];
                if ((usedMask & c.mask) === 0n) {
                    currentList.push(c.meld);
                    search(i + 1, usedMask | c.mask, currentCount + c.count, currentScore + c.score, currentList);
                    currentList.pop();
                    if (stopOnFullCover && bestCount === tiles.length) return;
                }
            }
        };

        search(0, 0n, 0, 0, []);

        const finalUsedIds = new Set();
        bestCombo.forEach(m => m.tiles.forEach(t => finalUsedIds.add(t.id)));

        return { melds: bestCombo, usedTileIds: finalUsedIds, totalScore: bestScore };
    }

    // Çiftleri doğru biçimde eşleştir (önce özdeş normal çiftler, sonra kalan teklere Okey)
    findPairs(tiles) {
        const regular = tiles.filter(t => !t.isOkey);
        const okeys = tiles.filter(t => t.isOkey);
        const usedIds = new Set();
        const pairs = [];

        // 1. Tam eşleşen normal çiftleri bul
        for (let i = 0; i < regular.length; i++) {
            if (usedIds.has(regular[i].id)) continue;
            for (let j = i + 1; j < regular.length; j++) {
                if (usedIds.has(regular[j].id)) continue;
                if (regular[i].color === regular[j].color && regular[i].value === regular[j].value) {
                    pairs.push([regular[i], regular[j]]);
                    usedIds.add(regular[i].id);
                    usedIds.add(regular[j].id);
                    break;
                }
            }
        }

        // 2. Kalan tek taşları yüksek değerden başlayarak Okey ile eşleştir
        const unpairedRegulars = regular
            .filter(t => !usedIds.has(t.id))
            .sort((a, b) => b.value - a.value);

        let okeyIdx = 0;
        for (const single of unpairedRegulars) {
            if (okeyIdx >= okeys.length) break;
            pairs.push([single, okeys[okeyIdx]]);
            usedIds.add(single.id);
            usedIds.add(okeys[okeyIdx].id);
            okeyIdx++;
        }

        // 3. Eğer 2 okey de hala eşleşmediyse kendi aralarında çift olur
        if (okeyIdx + 1 < okeys.length) {
            pairs.push([okeys[okeyIdx], okeys[okeyIdx + 1]]);
            usedIds.add(okeys[okeyIdx].id);
            usedIds.add(okeys[okeyIdx + 1].id);
        }

        const leftovers = tiles.filter(t => !usedIds.has(t.id));
        return { pairs, leftovers, usedIds };
    }

    // ========================================================
    // ISTAKAYA AKILLI DİZİLİM (BOŞLUKLU GERÇEKÇİ DİZİLİŞ)
    // ========================================================

    arrangeByRuns(tiles) {
        const { melds, usedTileIds } = this.findBestNonOverlappingMelds(tiles, 'run');
        const leftoverTiles = tiles.filter(t => !usedTileIds.has(t.id)).sort((a, b) => {
            if (a.isOkey !== b.isOkey) return a.isOkey ? 1 : -1;
            if (a.color !== b.color) return a.color.localeCompare(b.color);
            return a.value - b.value;
        });

        return this.formatSlotsWithGaps(melds, leftoverTiles);
    }

    arrangeBySets(tiles) {
        const { melds, usedTileIds } = this.findBestNonOverlappingMelds(tiles, 'set');
        const leftoverTiles = tiles.filter(t => !usedTileIds.has(t.id)).sort((a, b) => {
            if (a.isOkey !== b.isOkey) return a.isOkey ? 1 : -1;
            if (a.value !== b.value) return a.value - b.value;
            return a.color.localeCompare(b.color);
        });

        return this.formatSlotsWithGaps(melds, leftoverTiles);
    }

    arrangeByPairs(tiles) {
        const slots = Array(28).fill(null);
        const { pairs, leftovers } = this.findPairs(tiles);

        let slotIdx = 0;
        for (const pair of pairs) {
            if (slotIdx <= 12 && slotIdx + 2 > 14) {
                slotIdx = 14;
            }
            if (slotIdx + 1 < 28) {
                slots[slotIdx] = pair[0];
                slots[slotIdx + 1] = pair[1];
                slotIdx += 3;
            }
        }

        for (const t of leftovers) {
            while (slotIdx < 28 && slots[slotIdx] !== null) slotIdx++;
            if (slotIdx < 28) {
                slots[slotIdx] = t;
                slotIdx++;
            } else {
                for (let s = 0; s < 28; s++) {
                    if (slots[s] === null) {
                        slots[s] = t;
                        break;
                    }
                }
            }
        }

        return slots;
    }

    formatSlotsWithGaps(melds, leftovers) {
        const slots = Array(28).fill(null);
        let currentSlot = 0;

        for (const meld of melds) {
            const meldLen = meld.tiles.length;
            if (currentSlot < 14 && currentSlot + meldLen > 14) {
                currentSlot = 14;
            }

            if (currentSlot + meldLen <= 28) {
                for (let k = 0; k < meldLen; k++) {
                    slots[currentSlot + k] = meld.tiles[k];
                }
                currentSlot += meldLen + 1;
            }
        }

        for (const tile of leftovers) {
            while (currentSlot < 28 && slots[currentSlot] !== null) {
                currentSlot++;
            }
            if (currentSlot < 28) {
                slots[currentSlot] = tile;
                currentSlot++;
            } else {
                for (let s = 0; s < 28; s++) {
                    if (slots[s] === null) {
                        slots[s] = tile;
                        break;
                    }
                }
            }
        }

        return slots;
    }

    // ========================================================
    // 101 OKEY KONTROLLERİ (EL AÇMA, ÇİFT AÇMA, TAŞ İŞLEME)
    // ========================================================

    evaluate101Hand(tiles) {
        const { melds, totalScore } = this.findBestNonOverlappingMelds(tiles, 'score');
        const { pairs } = this.findPairs(tiles);

        const canOpenRuns = totalScore >= 101;
        const canOpenPairs = pairs.length >= 5;

        return {
            totalScore,
            melds,
            pairs,
            pairCount: pairs.length,
            canOpenRuns,
            canOpenPairs,
            canOpen: canOpenRuns || canOpenPairs
        };
    }

    // En az 1 atılacak taş kalacak şekilde açılacak perleri ayarla
    _ensureDiscardTileLeft(allTiles, meldsToOpen) {
        const usedIds = new Set();
        meldsToOpen.forEach(m => m.tiles.forEach(t => usedIds.add(t.id)));
        const remaining = allTiles.filter(t => !usedIds.has(t.id));
        if (remaining.length >= 1) return meldsToOpen;

        // Tüm 22 taş per olduysa, 4+ uzunluğundaki bir perden 1 taş ayır
        const adjusted = meldsToOpen.map(m => ({ ...m, tiles: [...m.tiles] }));
        for (let i = 0; i < adjusted.length; i++) {
            const m = adjusted[i];
            if (m.tiles.length >= 4) {
                if (m.type === 'set') {
                    m.tiles.pop();
                    m.score = m.value * m.tiles.length;
                    return adjusted;
                }
                if (m.type === 'run') {
                    // Baştan küçük değerli taşı veya sondan ayır
                    const trimmedHead = this.isValidMeld(m.tiles.slice(1));
                    if (trimmedHead.valid) {
                        adjusted[i] = trimmedHead;
                        return adjusted;
                    }
                    const trimmedTail = this.isValidMeld(m.tiles.slice(0, -1));
                    if (trimmedTail.valid) {
                        adjusted[i] = trimmedTail;
                        return adjusted;
                    }
                }
            }
        }

        // Ayrılabilecek 4+ yoksa son peri açma (atılacak taş kalsın)
        if (adjusted.length > 1) {
            adjusted.pop();
        }
        return adjusted;
    }

    open101Hand(playerIndex, openType = 'runs') {
        const p = this.players[playerIndex];
        const evalRes = this.evaluate101Hand(p.tiles);

        if (openType === 'runs' && evalRes.canOpenRuns) {
            const finalMelds = this._ensureDiscardTileLeft(p.tiles, evalRes.melds);
            const finalScore = finalMelds.reduce((s, m) => s + m.score, 0);
            if (finalScore < 101 && p.tiles.length - finalMelds.reduce((s, m) => s + m.tiles.length, 0) < 1) {
                return { success: false };
            }

            p.hasOpened = true;
            p.openedType = 'runs';
            p.openedMelds.push(...finalMelds);

            this.tableOpenedMelds.push({
                playerIndex,
                playerName: p.name,
                type: 'runs',
                melds: finalMelds
            });

            const openedIds = new Set();
            finalMelds.forEach(m => m.tiles.forEach(t => openedIds.add(t.id)));
            p.tiles = p.tiles.filter(t => !openedIds.has(t.id));

            return { success: true, score: finalScore, type: 'runs' };
        } else if (openType === 'pairs' && evalRes.canOpenPairs) {
            let pairsToOpen = evalRes.pairs.map(pair => ({
                type: 'pair',
                tiles: [...pair],
                score: pair.reduce((s, t) => s + t.value, 0)
            }));

            // En az 1 atılacak taş kalmalı
            const usedCount = pairsToOpen.length * 2;
            if (p.tiles.length - usedCount < 1 && pairsToOpen.length > 5) {
                pairsToOpen = pairsToOpen.slice(0, pairsToOpen.length - 1);
            }

            if (p.tiles.length - pairsToOpen.length * 2 < 1) {
                return { success: false };
            }

            p.hasOpened = true;
            p.openedType = 'pairs';
            p.openedMelds.push(...pairsToOpen);

            this.tableOpenedMelds.push({
                playerIndex,
                playerName: p.name,
                type: 'pairs',
                melds: pairsToOpen
            });

            const openedIds = new Set();
            pairsToOpen.forEach(m => m.tiles.forEach(t => openedIds.add(t.id)));
            p.tiles = p.tiles.filter(t => !openedIds.has(t.id));

            return { success: true, pairs: pairsToOpen.length, type: 'pairs' };
        }

        return { success: false };
    }

    // Zaten elini açmış oyuncunun elinde oluşan yeni perleri (veya çiftleri) masaya indirmesi
    openAdditional101Melds(playerIndex) {
        const p = this.players[playerIndex];
        if (!p.hasOpened || p.tiles.length <= 1) return { success: false, count: 0 };

        let addedMelds = [];
        if (p.openedType === 'pairs') {
            const { pairs } = this.findPairs(p.tiles);
            for (const pair of pairs) {
                if (p.tiles.length - (addedMelds.length + 1) * 2 >= 1) {
                    addedMelds.push({
                        type: 'pair',
                        tiles: [...pair],
                        score: pair.reduce((s, t) => s + t.value, 0)
                    });
                }
            }
            // Eğer elde çift değil seri per oluştuysa onu da açabilir
            if (addedMelds.length === 0) {
                const { melds } = this.findBestNonOverlappingMelds(p.tiles, 'run');
                if (melds.length > 0) {
                    addedMelds = this._ensureDiscardTileLeft(p.tiles, melds);
                }
            }
        } else {
            const { melds } = this.findBestNonOverlappingMelds(p.tiles, 'run');
            if (melds.length > 0) {
                addedMelds = this._ensureDiscardTileLeft(p.tiles, melds);
            }
        }

        if (addedMelds.length === 0) return { success: false, count: 0 };

        const openedIds = new Set();
        addedMelds.forEach(m => m.tiles.forEach(t => openedIds.add(t.id)));
        if (p.tiles.length - openedIds.size < 1) {
            return { success: false, count: 0 };
        }

        p.openedMelds.push(...addedMelds);
        this.tableOpenedMelds.push({
            playerIndex,
            playerName: p.name,
            type: addedMelds[0].type,
            melds: addedMelds
        });
        p.tiles = p.tiles.filter(t => !openedIds.has(t.id));

        return { success: true, count: addedMelds.length };
    }

    // Masadaki açık bir pere tek taş işlenebilir mi kontrol et
    canAddTileToMeld(tile, meld) {
        if (!tile || !meld || meld.type === 'pair') return { valid: false };
        return this.isValidMeld([...meld.tiles, tile]);
    }

    // Açık bir pere taş işle
    layOffTileToTableMeld(playerIndex, tileId, entryIndex, meldIndex) {
        const p = this.players[playerIndex];
        if (!p.hasOpened || p.tiles.length <= 1) return { success: false };

        const tileIdx = p.tiles.findIndex(t => t.id === tileId);
        if (tileIdx === -1) return { success: false };

        const entry = this.tableOpenedMelds[entryIndex];
        if (!entry || !entry.melds[meldIndex]) return { success: false };

        const tile = p.tiles[tileIdx];
        const targetMeld = entry.melds[meldIndex];
        const extended = this.canAddTileToMeld(tile, targetMeld);
        if (!extended.valid) return { success: false };

        entry.melds[meldIndex] = extended;
        p.tiles.splice(tileIdx, 1);

        return { success: true, tile, meld: extended };
    }

    // Elindeki işlenebilecek tüm taşları masaya işle (son 1 taşı atmak üzere bırakır)
    autoLayOffAllPossible(playerIndex) {
        const p = this.players[playerIndex];
        if (!p.hasOpened || p.tiles.length <= 1) return 0;

        let laidOffCount = 0;
        let changed = true;

        while (changed && p.tiles.length > 1) {
            changed = false;
            // Okey taşlarını en sona bırak, önce normal taşları işle
            const orderedTiles = [...p.tiles].sort((a, b) => (a.isOkey === b.isOkey ? 0 : a.isOkey ? 1 : -1));

            for (const tile of orderedTiles) {
                if (p.tiles.length <= 1) break;
                for (let eIdx = 0; eIdx < this.tableOpenedMelds.length; eIdx++) {
                    const entry = this.tableOpenedMelds[eIdx];
                    for (let mIdx = 0; mIdx < entry.melds.length; mIdx++) {
                        if (this.canAddTileToMeld(tile, entry.melds[mIdx]).valid) {
                            const res = this.layOffTileToTableMeld(playerIndex, tile.id, eIdx, mIdx);
                            if (res.success) {
                                laidOffCount++;
                                changed = true;
                                break;
                            }
                        }
                    }
                    if (changed) break;
                }
                if (changed) break;
            }
        }

        return laidOffCount;
    }

    // ========================================================
    // KLASİK DÜZ OKEY BİTİŞ KONTROLÜ
    // ========================================================

    checkClassicWin(tiles) {
        if (!tiles || tiles.length !== 14) return { canWin: false };

        const { usedTileIds } = this.findBestNonOverlappingMelds(tiles, 'run');
        if (usedTileIds.size === 14) {
            return { canWin: true, type: 'normal' };
        }

        // 7 çift kontrolü
        const { pairs } = this.findPairs(tiles);
        if (pairs.length === 7) {
            return { canWin: true, type: 'cift' };
        }

        return { canWin: false };
    }

    // Oyuncunun ıstakaya boşluk bırakarak kendi elle dizdiği perleri de doğrudan kontrol et
    checkClassicWinFromSlots(istakaSlots, excludeSlotIndex) {
        if (!Array.isArray(istakaSlots) || istakaSlots.length !== 28) return { canWin: false };

        const rows = [
            istakaSlots.slice(0, 14),
            istakaSlots.slice(14, 28)
        ];

        const groups = [];
        for (let r = 0; r < 2; r++) {
            let current = [];
            for (let c = 0; c < 14; c++) {
                const slotIdx = r * 14 + c;
                const tile = slotIdx === excludeSlotIndex ? null : rows[r][c];
                if (tile) {
                    current.push(tile);
                } else if (current.length > 0) {
                    groups.push(current);
                    current = [];
                }
            }
            if (current.length > 0) groups.push(current);
        }

        const totalTiles = groups.reduce((s, g) => s + g.length, 0);
        if (totalTiles !== 14) return { canWin: false };

        // Her grup geçerli bir per mi?
        if (groups.every(g => g.length >= 3 && this.isValidMeld(g).valid)) {
            return { canWin: true, type: 'normal' };
        }

        // Her grup 2'lik geçerli bir çift mi? (7 çift elle dizilim)
        if (groups.length === 7 && groups.every(g => {
            if (g.length !== 2) return false;
            return g[0].isOkey || g[1].isOkey || (g[0].color === g[1].color && g[0].value === g[1].value);
        })) {
            return { canWin: true, type: 'cift' };
        }

        return { canWin: false };
    }

    // 15 taşla Klasik Okey bitirecek fazlalık taş adayını bul
    findWinningDiscardCandidate(tiles, istakaSlots = null) {
        if (!tiles || tiles.length !== 15) return null;

        // Öncelik: normal taşı atıp bitmek (Okey'i mecbur kalmadıkça bitirme taşı yapma)
        const ordered = [...tiles].sort((a, b) => (a.isOkey === b.isOkey ? 0 : a.isOkey ? 1 : -1));

        for (const candidate of ordered) {
            const rem14 = tiles.filter(t => t.id !== candidate.id);
            const autoCheck = this.checkClassicWin(rem14);
            if (autoCheck.canWin) {
                return { tile: candidate, type: autoCheck.type };
            }
            if (istakaSlots) {
                const slotIdx = istakaSlots.findIndex(t => t && t.id === candidate.id);
                if (slotIdx !== -1) {
                    const slotCheck = this.checkClassicWinFromSlots(istakaSlots, slotIdx);
                    if (slotCheck.canWin) {
                        return { tile: candidate, type: slotCheck.type };
                    }
                }
            }
        }
        return null;
    }

    // ========================================================
    // AI BOT KARARLARI
    // ========================================================

    decideAiDraw(playerIndex) {
        const canDiscardCheck = this.canDrawFromDiscard(playerIndex);
        if (!canDiscardCheck.allowed) return 'deck';

        const prevPlayer = (playerIndex + 3) % 4;
        const candidateTile = this.discards[prevPlayer][this.discards[prevPlayer].length - 1];
        if (!candidateTile) return 'deck';

        if (candidateTile.isOkey) return 'discard';

        const p = this.players[playerIndex];

        if (this.gameMode === '101') {
            if (!p.hasOpened) {
                // canDrawFromDiscard zaten 101 açmayı garantiledi
                return 'discard';
            }
            // Açmışsa, doğrudan masaya işleyebiliyor veya hemen bitirebiliyorsa ya da per büyütüyorsa alır
            const canLayOff = this.tableOpenedMelds.some(e => e.melds.some(m => this.canAddTileToMeld(candidateTile, m).valid));
            if (canLayOff) return 'discard';
        }

        const currentMelds = this.findBestNonOverlappingMelds(p.tiles);
        const testHand = [...p.tiles, candidateTile];
        const newMelds = this.findBestNonOverlappingMelds(testHand);
        if (newMelds.usedTileIds.size > currentMelds.usedTileIds.size) {
            return 'discard';
        }

        // Çifte gidiyorsa ve elinde eşi varsa al
        if (this.gameMode === 'classic') {
            const { pairs: curPairs } = this.findPairs(p.tiles);
            const { pairs: nextPairs } = this.findPairs(testHand);
            if (curPairs.length >= 4 && nextPairs.length > curPairs.length) {
                return 'discard';
            }
        }

        return 'deck';
    }

    decideAiDiscard(playerIndex) {
        const tiles = this.players[playerIndex].tiles;
        const nonOkeys = tiles.filter(t => !t.isOkey);
        if (nonOkeys.length === 0) return tiles[0].id;

        const { usedTileIds } = this.findBestNonOverlappingMelds(tiles);
        let pool = nonOkeys.filter(t => !usedTileIds.has(t.id));
        if (pool.length === 0) {
            pool = nonOkeys;
        }

        // Her aday taş için bağlantı puanı hesapla (düşük bağlantılı = atılması daha iyi)
        const scored = pool.map(candidate => {
            let linkScore = 0;
            for (const other of tiles) {
                if (other.id === candidate.id || other.isOkey) continue;
                if (other.color === candidate.color) {
                    const diff = Math.abs(other.value - candidate.value);
                    if (diff === 1) linkScore += 4;
                    else if (diff === 2) linkScore += 2;
                    else if ((candidate.value === 13 && other.value === 1) || (candidate.value === 1 && other.value === 13)) linkScore += 4;
                    else if (diff === 0) linkScore += 1; // çift potansiyeli
                } else if (other.value === candidate.value) {
                    linkScore += 3;
                }
            }
            return { tile: candidate, linkScore };
        });

        scored.sort((a, b) => a.linkScore - b.linkScore || (this.gameMode === '101' ? b.tile.value - a.tile.value : 0));
        return scored[0].tile.id;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { OkeyEngine, OkeyTile, OKEY_COLORS, COLOR_NAMES_TR };
} else {
    window.OkeyEngine = OkeyEngine;
    window.OkeyTile = OkeyTile;
    window.OKEY_COLORS = OKEY_COLORS;
    window.COLOR_NAMES_TR = COLOR_NAMES_TR;
}
