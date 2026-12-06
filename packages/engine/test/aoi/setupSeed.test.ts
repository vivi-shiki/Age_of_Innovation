import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createGame, createSetupSeed, decodeSetupSeed, setupSeedOptions, validateSetupSeedConfig, SETUP_SEED_PREFIX,
    type SetupOptions, type SetupSeedConfig } from '../../src/aoi/index.ts';

function configFor(n=4, order:'snake'|'reverseSnake'='reverseSnake'): SetupSeedConfig {
    const options=setupSeedOptions({playerCount:n,mapId:'aoi-base',setupMode:{kind:'draft',order},enhanced:true});
    const state=createGame(options,'setup-seed-test');
    const {picks:_,...draft}=state.board.draft!;
    return {version:1,options,firstSeat:state.turnOrder[0],draft,bookActions:state.board.bookActions,
        roundScores:state.board.roundScores,finalRoundScore:state.board.finalRoundScore,
        competencyOrder:['banking','law','engineering','medicine'].flatMap(d=>state.board.competencyGrid[d as 'banking']),
        innovationOrder:state.board.innovationDisplay.map(s=>s.tile)};
}

describe('配置种子',()=>{
    for(const n of [3,4,5])for(const order of ['snake','reverseSnake'] as const) {
        it(`${n} 人 ${order}：恢复全部开局布局、起始座位和首个决策`,()=>{
            const c=configFor(n,order),seed=createSetupSeed(c);
            const expected=createGame(c.options,'setup-seed-test');
            const actual=createGame(c.options,seed);
            expect(decodeSetupSeed(seed)).toEqual(c);
            expect(actual.board).toEqual(expected.board);
            expect(actual.hexes).toEqual(expected.hexes);
            expect(actual.pending).toEqual(expected.pending);
            expect(actual.turnOrder).toEqual(expected.turnOrder);
            expect(actual.players).toEqual([]);
            expect(actual.version).toBe(0);
            expect(createGame(c.options,seed)).toEqual(actual);
        });
    }
    it('普通字符串不按导入配置解析；未知版本和损坏编码明确报错',()=>{
        expect(decodeSetupSeed('regular-seed')).toBeNull();
        for(const seed of ['aoi-setup-v2:{}',SETUP_SEED_PREFIX+'%',SETUP_SEED_PREFIX+'null',SETUP_SEED_PREFIX+'x'.repeat(20001)]) {
            expect(()=>createGame(configFor().options,seed)).toThrow('导入种子无效');
        }
    });
    it('不允许注入玩家状态、资源或伪造布局',()=>{
        const c=configFor();
        const cases:unknown[]=[
            {...c,players:[{coins:999}]}, {...c,firstSeat:4}, {...c,bookActions:['bad','coins6','power5']},
            {...c,draft:{...c.draft,planning:Array(6).fill('forest')}},
            {...c,draft:{...c.draft,faction:c.draft.faction.slice(1)}},
            {...c,draft:{...c.draft,palaceTile:[17,1,2,3,4]}},
            {...c,innovationOrder:c.innovationOrder.slice(1)},
            {...c,competencyOrder:Array(12).fill('tower')},
        ];
        for(const bad of cases)expect(()=>decodeSetupSeed(SETUP_SEED_PREFIX+encodeURIComponent(JSON.stringify(bad)))).toThrow('导入种子无效');
    });
    it('拒绝不支持的规则和外部 options 不一致',()=>{
        const c=configFor(),seed=createSetupSeed(c);
        for(const change of [{playerCount:2},{expansion:true},{diyBalance:true},{setupMode:{kind:'sets'}},{setupMode:{kind:'draft',order:'snake',all:true}}]) {
            expect(()=>validateSetupSeedConfig({...c,options:{...c.options,...change}})).toThrow();
        }
        expect(()=>createGame({...c.options,enhanced:false},seed)).toThrow('不一致');
        // 默认 false 和显式 false 等价，字段顺序不影响比较。
        expect(()=>createGame({setupMode:c.options.setupMode,mapId:'aoi-base',playerCount:4,enhanced:true},seed)).not.toThrow();
    });
    it('计分排列必须遵循开局约束',()=>{
        const c=configFor();
        expect(()=>validateSetupSeedConfig({...c,roundScores:['schoolBanking','workshopLaw','cityEngineering','levelMedicine','spadeEngineering','bigMedicine']})).toThrow('铲子');
        expect(()=>validateSetupSeedConfig({...c,roundScores:['schoolBanking','bigBanking','workshopBanking','workshopLaw','cityEngineering','levelMedicine']})).toThrow('同学科');
        expect(()=>validateSetupSeedConfig({...c,roundScores:['schoolBanking','workshopLaw','cityEngineering','levelMedicine','bigMedicine','workshopBanking'],finalRoundScore:'borderWorkshop'})).toThrow('重复');
    });
    it('旧种子：24 组原实现快照保持一致（仅契约版本更新）',()=>{
        const baselines=JSON.parse(readFileSync(new URL('./fixtures/legacySetupHashes.json',import.meta.url),'utf8')) as {options:SetupOptions;sha256:string}[];
        for(const baseline of baselines){
            const {contractVersion:_,...state}=createGame(baseline.options,'legacy-regression-20261206');
            expect(createHash('sha256').update(JSON.stringify(state)).digest('hex')).toBe(baseline.sha256);
        }
    });
});
