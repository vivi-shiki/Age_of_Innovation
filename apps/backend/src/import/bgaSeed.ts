// BGA 原始导出 → 项目的开局配置种子。只导入随机布局，行动仍须转换成 Move。
import { z } from 'zod';
import { CONTRACT_VERSION, MAPS, createGame, createSetupSeed, parseMap, validateSetupSeedConfig,
    type SetupSeedConfig } from '@aoi/engine/aoi';

const id = z.union([z.string(), z.number()]).transform(String);
const row = <T extends z.ZodRawShape>(shape: T) => z.record(z.string(), z.object(shape));
const sourceSchema = z.object({
    table_id: id, game: z.literal('ageofinnovation'),
    initial_state: z.object({
        game_version: z.literal('g_10.1.0'), material_version: z.literal('m_10.0.0'),
        faction_selection_option: id, current_round: id, players_number: id,
        gamestate: z.object({ id }),
        players: row({ id, name: z.string() }),
        board_terrain_spaces: row({ bts_id: id, bts_terrain: z.string() }),
        drafted_tiles: row({ id, kind: z.enum(['terrain','faction','bonus','stronghold']), type: id }),
        scoring_tiles: row({ scoring_id: id, scoring_type: id }),
        knowledge_actions: row({ action_id: id, action_type: id }),
        favor_tiles: row({ favor_id: id, favor_type: id, cult_id: id, cult_step: id }),
        invention_tiles: row({ invention_id: id, invention_type: id, invention_knowledge: z.string() }),
        invention_tile_types: row({ name: z.string() }),
    }),
    raw_logs: z.object({ data: z.object({ data: z.array(z.object({
        data: z.array(z.object({ type: z.string(), args: z.unknown() })),
    })) }) }),
});

const TERRAIN: Record<string,string> = { mountains:'mountain', lakes:'lake', forest:'forest', swamp:'swamp', desert:'desert', plains:'plains', wasteland:'wasteland', river:'river' };
const FACTION: Record<string,string> = { illusionists:'illusionists', navigators:'navigators', wizards:'philosophers', seers:'psychics', kath:'felines', gnomes:'moles', omar:'omar', shamans:'goblins', inventors:'inventors', echsar:'lizards', monks:'monks', blessed:'blessed' };
const BONUS: Record<string,string> = { 1:'riverWorkshop',2:'scholarSend',3:'guildBuild',4:'bigBuildingsPass',5:'spadeAction',6:'bridgeAction',7:'levelAction',8:'schoolsPass',9:'power4coins2',10:'coins6' };
const FAVOR: Record<string,string> = { 1:'tower',2:'annexes',3:'actionPower4',4:'passLowestScience',5:'passCityVp',6:'bonusSpades',7:'incomeBookPower',8:'scholarVp',9:'incomeVpCoins',10:'borderWorkshopVp',11:'bonusToolVpCoins',12:'incomeToolLevel' };
// 用 BGA 的效果定义核对，不能把图片 index 当 scoring_type：7 铲子、8 轨道、9 城市、10 大建筑、11 学科。
const ROUND: Record<string,string> = { 1:'schoolBanking',2:'bigBanking',3:'workshopBanking',4:'innovationLaw',5:'guildLaw',6:'workshopLaw',7:'spadeEngineering',8:'trackEngineering',9:'cityEngineering',10:'bigMedicine',11:'levelMedicine',12:'guildMedicine' };
const FINAL: Record<string,string> = { 1:'workshop',2:'guild',3:'school',4:'borderWorkshop' };
const BOOK: Record<string,string> = { 1:'levels2',2:'freeGuild',3:'guildVp',4:'coins6',5:'power5',6:'spade3' };
const INNOVATION: Record<string,string> = { Architecture:'architecture',Census:'census',Communications:'communications','League of Cities':'leagueOfCities',Sewerage:'sewerage','Steam Power':'steamPower',Professors:'professors','Trading Routes':'tradingRoutes',Colleges:'colleges',Workshop:'workshop',Guilds:'guild',Schools:'school',University:'university',Palace:'palace',Monument:'monument',Libraries:'libraries',Steelworks:'steel','Deus Ex Machina':'deusExMachina' };

function fail(message: string): never { throw new Error(`BGA 种子生成失败：${message}`); }
function mapped(map: Record<string,string>, key: string, field: string): string {
    if (!Object.hasOwn(map,key)) fail(`${field} 未知值 ${key}`);
    return map[key];
}
function sorted<T>(rows: T[], getId: (r: T) => string): T[] {
    if (rows.some(r=>!/^\d+$/.test(getId(r))) || new Set(rows.map(getId)).size!==rows.length) fail('实例编号缺失或重复');
    return rows.sort((a,b)=>Number(getId(a))-Number(getId(b)));
}

export interface BgaSeedResult {
    tableId: string;
    contractVersion: number;
    seed: string;
    config: SetupSeedConfig;
    /** seat 是本项目座位号，BGA 玩家 ID 只用于后续行动转换。 */
    players: { seat: number; bgaPlayerId: string; name: string }[];
    warnings: string[];
}

export function generateBgaSeed(input: unknown): BgaSeedResult {
    const parsed = sourceSchema.safeParse(input);
    if (!parsed.success) fail(parsed.error.issues.map(e=>`${e.path.join('.')}: ${e.message}`).join('; '));
    const raw=parsed.data, s=raw.initial_state, n=Number(s.players_number);
    // BGA 在轮抽时 current_round 已经是 1，不能用它判断是否已开始行动。
    if (s.gamestate.id!=='151' || s.current_round!=='1') fail('需要轮抽阶段的开局快照（gamestate.id = 151），不能使用中途或终局快照');
    if (s.faction_selection_option!=='5') fail('仅支持已核对的普通轮抽模式 5');
    if (![3,4,5].includes(n)) fail('仅支持 3—5 人');
    const events=raw.raw_logs.data.data.flatMap(p=>p.data);
    const first=events.find(e=>e.type==='firstPlayerChosen');
    if (!first) fail('缺少 firstPlayerChosen：无法确认开局行动顺序');
    const order=z.object({ player_id:id, turn_order:z.array(z.object({id,player_turn_order:z.number().int()})) }).parse(first.args);
    const ordered=[...order.turn_order].sort((a,b)=>a.player_turn_order-b.player_turn_order);
    if (ordered.length!==n || new Set(ordered.map(p=>p.id)).size!==n || ordered.some((p,i)=>p.player_turn_order!==i+1) || ordered[0].id!==order.player_id) fail('起始玩家或座位顺序不一致');
    if (Object.keys(s.players).length!==n || ordered.some(p=>s.players[p.id]?.id!==p.id)) fail('玩家名单与座位不一致');
    const players=ordered.map((p,seat)=>({seat,bgaPlayerId:p.id,name:s.players[p.id].name}));
    const picks=events.filter(e=>e.type==='draftedTilePicked').slice(0,n*4).map(e=>z.object({player_id:id}).parse(e.args).player_id);
    const asc=players.map(p=>p.bgaPlayerId), desc=[...asc].reverse();
    const snake=[...asc,...desc,...asc,...desc], reverseSnake=[...desc,...asc,...desc,...asc];
    const orderKind=JSON.stringify(picks)===JSON.stringify(snake)?'snake':JSON.stringify(picks)===JSON.stringify(reverseSnake)?'reverseSnake':null;
    if (!orderKind) fail(`缺少完整轮抽顺序，或顺序不是蛇形 / 逆蛇形（收到 ${picks.length}/${n*4} 次选择）`);

    const spaces=Object.values(s.board_terrain_spaces);
    if (new Set(spaces.map(h=>h.bts_id)).size!==spaces.length) fail('地图格编号重复');
    const maps=Object.entries(MAPS).filter(([,def])=>{
        const geo=parseMap(def);
        return geo.hexes.length===spaces.length && spaces.every(h=>{
            const actual=geo.byId[h.bts_id];
            return actual && (actual.river?'river':actual.terrain)===mapped(TERRAIN,h.bts_terrain,'地形');
        });
    });
    if (maps.length!==1) fail('地图不能唯一匹配项目地图；不自动替换地形');
    const tiles=sorted(Object.values(s.drafted_tiles),t=>t.id);
    const ofKind=(kind:string)=>tiles.filter(t=>t.kind===kind).map(t=>t.type);
    const favors=Object.values(s.favor_tiles);
    if (favors.length!==48 || new Set(favors.map(f=>f.favor_id)).size!==48) fail('需要全部 48 个能力板实例');
    const competencyOrder=[1,2,3,4].flatMap(c=>[3,2,1].map(step=>{
        const copies=favors.filter(f=>f.cult_id===String(c)&&f.cult_step===String(step));
        if (copies.length!==4 || new Set(copies.map(f=>f.favor_type)).size!==1) fail(`能力板位置 ${c}/${step} 缺失或副本不一致`);
        return mapped(FAVOR,copies[0].favor_type,'能力板');
    }));
    const innovations=sorted(Object.values(s.invention_tiles),i=>i.invention_id);
    const columns=n===4?['fire_water','earth_air','fire','water','earth','air']:['fire','water','earth','air'];
    const innovationOrder=columns.flatMap(column=>{
        const items=innovations.filter(i=>i.invention_knowledge===column);
        const count=column.includes('_')?1:n===5?3:2;
        if (items.length!==count) fail(`创新板 ${column} 列数量不正确`);
        return items.map(i=>mapped(INNOVATION,s.invention_tile_types[i.invention_type]?.name??'', '创新板'));
    });
    if (innovationOrder.length!==innovations.length) fail('存在未知创新板位置');
    const scores=sorted(Object.values(s.scoring_tiles),t=>t.scoring_id);
    if (scores.length!==7 || scores.some((s,i)=>s.scoring_id!==String(i+1))) fail('缺少回合计分板');
    const config=validateSetupSeedConfig({
        version:1,
        // g_10.1.0 / m_10.0.0 的派系定义采用强化包；未来版本须单独核对。
        options:{playerCount:n,mapId:maps[0][0],setupMode:{kind:'draft',order:orderKind},enhanced:true,diyBalance:false,expansion:false},
        firstSeat:0,
        draft:{planning:ofKind('terrain').map(t=>mapped(TERRAIN,t,'规划板')),faction:ofKind('faction').map(t=>mapped(FACTION,t,'派系')),bonusTile:ofKind('bonus').map(t=>mapped(BONUS,t,'奖励板')),palaceTile:ofKind('stronghold').map(Number)},
        bookActions:sorted(Object.values(s.knowledge_actions),a=>a.action_id).map(a=>mapped(BOOK,a.action_type,'书本行动')),
        roundScores:scores.slice(0,6).map(t=>mapped(ROUND,t.scoring_type,'回合计分板')),
        finalRoundScore:mapped(FINAL,scores[6].scoring_type,'末轮附加计分板'),
        competencyOrder,innovationOrder,
    });
    const seed=createSetupSeed(config);
    createGame(config.options,seed); // 通过实际引擎入口检验，不只生成字符串。
    return {tableId:raw.table_id,contractVersion:CONTRACT_VERSION,seed,config,players,warnings:[
        '这是开局布局种子，不是 BGA 原始随机数种子；不含行动指令，也不代表整局已经转换。',
        '只验证开局配置可由项目表示；后续 BGA 行动与本地规则、计分是否一致仍须逐步验证。',
    ]};
}
