import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { applyMove, createGame, getLegalMoves, validateMove, type Move, type RoundScoreId } from '@aoi/engine/aoi';
import { generateBgaSeed } from '../src/import/bgaSeed.js';
import { replay } from '../src/rooms/replay.js';

function source() { return JSON.parse(readFileSync(new URL('./fixtures/bga949786771.setup.json',import.meta.url),'utf8')); }
const prefix=JSON.parse(readFileSync(new URL('./fixtures/bga949786771.prefix.json',import.meta.url),'utf8')) as {
    moves:{seat:number;move:Move}[];expectedCounters:{seat:number;field:string;value:number}[];
};

describe('BGA 开局种子生成与原生回放',()=>{
    it('真实对局：正确映射计分、能力板位置、创新板跨列位置，并清除已轮抽的归属',()=>{
        const result=generateBgaSeed(source()),c=result.config;
        expect(c.roundScores).toEqual(['bigMedicine','workshopBanking','innovationLaw','workshopLaw','cityEngineering','levelMedicine']);
        expect(c.finalRoundScore).toBe('borderWorkshop');
        expect(c.competencyOrder.slice(0,3)).toEqual(['bonusToolVpCoins','incomeVpCoins','scholarVp']);
        expect(c.innovationOrder.slice(0,2)).toEqual(['sewerage','leagueOfCities']);
        const state=createGame(c.options,result.seed);
        expect(state.board.draft?.picks).toEqual(Array.from({length:4},()=>({planning:null,faction:null,bonusTile:null,palaceTile:null})));
        expect(state.turnOrder).toEqual([0,1,2,3]);
        expect(state.pending[0].seat).toBe(3);
        expect(result.players.map(p=>p.bgaPlayerId)).toEqual(['95699177','92094455','90832071','95667356']);
    });
    it('12 种回合板以 scoring_type 映射，不混用图片编号',()=>{
        const expected:Record<number,RoundScoreId>={1:'schoolBanking',2:'bigBanking',3:'workshopBanking',4:'innovationLaw',5:'guildLaw',6:'workshopLaw',7:'spadeEngineering',8:'trackEngineering',9:'cityEngineering',10:'bigMedicine',11:'levelMedicine',12:'guildMedicine'};
        // 两套符合摆放约束的排列覆盖全部 12 种板。
        for(const order of [[1,4,7,10,6,11],[2,5,8,12,3,9]]) {
            const raw=source();order.forEach((type,i)=>raw.initial_state.scoring_tiles[String(i+1)].scoring_type=String(type));
            expect(generateBgaSeed(raw).config.roundScores).toEqual(order.map(id=>expected[id]));
        }
    });
    it('原生 replay 从种子执行真实 29 步，16 项金币/能量数值与日志一致',()=>{
        const result=generateBgaSeed(source());
        const saved={code:'BGA949786771',contractVersion:result.contractVersion,options:result.config.options,seed:result.seed,seats:[],moves:prefix.moves};
        const {state,steps}=replay(saved);
        expect(steps).toHaveLength(29);
        expect(state.phase).toBe('actions');expect(state.round).toBe(1);
        expect(state.players.map(p=>p.faction)).toEqual(['omar','moles','inventors','psychics']);
        for(const check of prefix.expectedCounters){
            const p=state.players[check.seat];
            const actual=check.field==='coins'?p.coins:p.power[Number(check.field.at(-1))-1];
            expect(actual,`${check.seat}/${check.field}`).toBe(check.value);
        }
        expect(replay(JSON.parse(JSON.stringify(saved))).state).toEqual(state);
    });
    it('种子可接着完成六轮并确定性回放（测试续走，非 BGA 原局后续行动）',()=>{
        const result=generateBgaSeed(source());
        const saved={code:'SEED-SMOKE',contractVersion:result.contractVersion,options:result.config.options,seed:result.seed,seats:[],moves:[...prefix.moves]};
        let state=replay(saved).state;
        for(let i=0;i<500&&state.phase!=='ended';i++){
            const seat=state.pending[0]?.seat??state.turn!.seat;
            const legal=getLegalMoves(state,seat);
            const move=legal.find(m=>m.t==='pass')??legal.find(m=>m.t==='endTurn')??legal[0];
            expect(move).toBeDefined();expect(validateMove(state,seat,move)).toBeNull();
            state=applyMove(state,seat,move).state;saved.moves.push({seat,move});
        }
        expect(state.phase).toBe('ended');expect(state.finalScores).not.toBeNull();
        expect(replay(saved).state).toEqual(state);
    });
    it('缺失资料、未知版本/地图/板块/轮抽顺序拒绝生成，不偷偷用随机值填充',()=>{
        const mutations=[
            (r:ReturnType<typeof source>)=>{delete r.initial_state.favor_tiles['1'];},
            (r:ReturnType<typeof source>)=>{r.initial_state.material_version='unknown';},
            (r:ReturnType<typeof source>)=>{r.initial_state.gamestate.id='99';},
            (r:ReturnType<typeof source>)=>{r.initial_state.board_terrain_spaces.A1.bts_terrain='desert';},
            (r:ReturnType<typeof source>)=>{r.initial_state.drafted_tiles['1'].type='unknown';},
            (r:ReturnType<typeof source>)=>{r.raw_logs.data.data[0].data.shift();},
            (r:ReturnType<typeof source>)=>{r.raw_logs.data.data[0].data.pop();},
        ];
        for(const mutate of mutations){const raw=source();mutate(raw);expect(()=>generateBgaSeed(raw)).toThrow();}
    });
});
