import { DRAFT_EXTRA, DRAFT_PLANNING } from './constants.js';
import { BONUS_TILE_IDS } from './content/bonusTiles.js';
import { FACTION_IDS } from './content/factions.js';
import { MAPS } from './content/maps.js';
import { PALACE_TILE_IDS, PALACE_TILE_ALWAYS } from './content/palaceTiles.js';
import { PLANNING_IDS } from './content/planning.js';
import { BOOK_ACTION_IDS } from './content/tiles.js';
import { ROUND_SCORE_IDS, FINAL_ROUND_SCORE_IDS, ROUND_SCORE_TILES, FINAL_ROUND_SCORES } from './content/roundScores.js';
import { COMPETENCY_IDS } from './content/competencies.js';
import { INNOVATION_IDS } from './content/innovations.js';
import type { BonusTileId, BookActionId, CompetencyId, FactionId, FinalRoundScoreId, InnovationId, RoundScoreId, SetupOptions, Terrain } from './types.js';

export const SETUP_SEED_PREFIX = 'aoi-setup-v1:';
const MAX_LENGTH = 20000;
export interface SetupSeedConfig {
    version: 1;
    options: SetupOptions;
    firstSeat: number;
    draft: { planning: Terrain[]; faction: FactionId[]; bonusTile: BonusTileId[]; palaceTile: number[] };
    bookActions: BookActionId[];
    roundScores: RoundScoreId[];
    finalRoundScore: FinalRoundScoreId;
    /** 银行、法律、工程、医学各列从上到下（奖励 3/2/1 级）。 */
    competencyOrder: CompetencyId[];
    /** 两个跨学科位置在先，然后银行、法律、工程、医学各列。 */
    innovationOrder: InnovationId[];
}
function fail(field: string): never { throw new Error(`导入种子无效：${field}`); }
function object(value: unknown, field: string): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return fail(field);
    return value as Record<string, unknown>;
}
function keys(value: Record<string, unknown>, allowed: string[], field: string) {
    if (Object.keys(value).some(k => !allowed.includes(k))) fail(`${field} 含未知字段`);
}
function list<T extends string | number>(value: unknown, allowed: readonly T[], length: number, field: string): T[] {
    if (!Array.isArray(value) || value.length !== length || new Set(value).size !== length || value.some(v => !allowed.includes(v))) return fail(field);
    return [...value] as T[];
}
/** 规范化选项；拒绝暂不支持的模式，避免默默改换规则。 */
export function setupSeedOptions(value: unknown): SetupOptions {
    const o = object(value, 'options'), mode = object(o.setupMode, 'setupMode');
    keys(o, ['playerCount','mapId','setupMode','enhanced','diyBalance','expansion'], 'options');
    keys(mode, ['kind','order','all'], 'setupMode');
    if (!Number.isInteger(o.playerCount) || Number(o.playerCount) < 3 || Number(o.playerCount) > 5) fail('仅支持 3—5 人');
    if (typeof o.mapId !== 'string' || !Object.hasOwn(MAPS, o.mapId)) fail('mapId');
    if (mode.kind !== 'draft' || !['snake','reverseSnake'].includes(String(mode.order)) || (mode.all !== undefined && mode.all !== false)) fail('仅支持普通轮抽');
    for (const k of ['enhanced','diyBalance','expansion']) if (o[k] !== undefined && typeof o[k] !== 'boolean') fail(k);
    if (o.diyBalance === true || o.expansion === true) fail('暂不支持 DIY / 扩展');
    return { playerCount: Number(o.playerCount), mapId: o.mapId as string, setupMode: {kind:'draft',order:mode.order as 'snake'|'reverseSnake'}, enhanced:o.enhanced === true, diyBalance:false, expansion:false };
}
export function validateSetupSeedConfig(value: unknown): SetupSeedConfig {
    const c = object(value, '配置');
    keys(c,['version','options','firstSeat','draft','bookActions','roundScores','finalRoundScore','competencyOrder','innovationOrder'],'配置');
    if (c.version !== 1) fail('version');
    const options = setupSeedOptions(c.options), n = options.playerCount;
    if (!Number.isInteger(c.firstSeat) || Number(c.firstSeat) < 0 || Number(c.firstSeat) >= n) fail('firstSeat');
    const d = object(c.draft,'draft'); keys(d,['planning','faction','bonusTile','palaceTile'],'draft');
    if (!FINAL_ROUND_SCORE_IDS.includes(c.finalRoundScore as FinalRoundScoreId)) fail('finalRoundScore');
    const roundScores = list(c.roundScores,ROUND_SCORE_IDS,6,'roundScores');
    if (roundScores.slice(4).some(id=>ROUND_SCORE_TILES[id].action==='spade')) fail('第 5、6 轮不能放铲子计分板');
    const disciplines = roundScores.slice(0,5).map(id=>ROUND_SCORE_TILES[id].science.discipline);
    if (disciplines.some(d=>disciplines.filter(other=>other===d).length>2)) fail('前 5 轮同学科奖励不能超过 2 块');
    const finalAction = FINAL_ROUND_SCORES[c.finalRoundScore as FinalRoundScoreId].action;
    if ((finalAction==='borderWorkshop'?'workshop':finalAction)===ROUND_SCORE_TILES[roundScores[5]].action) fail('末轮附加计分不能与第 6 轮建筑重复');
    return {
        version:1, options, firstSeat:Number(c.firstSeat),
        draft: {
            planning:list(d.planning,PLANNING_IDS,DRAFT_PLANNING,'draft.planning'),
            faction:list(d.faction,FACTION_IDS,n+DRAFT_EXTRA.faction,'draft.faction'),
            bonusTile:list(d.bonusTile,BONUS_TILE_IDS,n+DRAFT_EXTRA.bonusTile,'draft.bonusTile'),
            palaceTile:list(d.palaceTile,PALACE_TILE_IDS.filter(id=>id!==PALACE_TILE_ALWAYS),n+DRAFT_EXTRA.palaceTile,'draft.palaceTile'),
        },
        bookActions:list(c.bookActions,BOOK_ACTION_IDS,3,'bookActions'),
        roundScores,
        finalRoundScore:c.finalRoundScore as FinalRoundScoreId,
        competencyOrder:list(c.competencyOrder,COMPETENCY_IDS,12,'competencyOrder'),
        innovationOrder:list(c.innovationOrder,INNOVATION_IDS,n===3?8:n===4?10:12,'innovationOrder'),
    };
}
export function createSetupSeed(config: SetupSeedConfig): string {
    return SETUP_SEED_PREFIX + encodeURIComponent(JSON.stringify(validateSetupSeedConfig(config)));
}
export function decodeSetupSeed(seed: string): SetupSeedConfig | null {
    if (typeof seed !== 'string') return fail('seed 必须为字符串');
    if (!seed.startsWith('aoi-setup-')) return null;
    if (!seed.startsWith(SETUP_SEED_PREFIX)) return fail('不支持的种子版本');
    if (seed.length > MAX_LENGTH) return fail('长度超限');
    let config: unknown;
    try { config = JSON.parse(decodeURIComponent(seed.slice(SETUP_SEED_PREFIX.length))); }
    catch { return fail('编码或 JSON 损坏'); }
    return validateSetupSeedConfig(config);
}
