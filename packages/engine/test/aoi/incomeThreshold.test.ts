import { describe, expect, it } from "vitest";
import { applyMove, gainResources, SCIENCE_INCOME, startRound, type Discipline, type GameState } from "../../src/aoi/index.ts";
import { readyGame, seatOf, withPlayer } from "./fixtures.ts";

const base = readyGame();
const seat = seatOf(base, "plains");

function pendingAt(discipline: Discipline, level = 8): GameState {
    const state = withPlayer(base, seat, {
        keys: 4, science: { banking: 0, law: 0, engineering: 0, medicine: 0, [discipline]: level },
        power: [6, 6, 0], competencies: ["incomeToolLevel"],
    });
    return { ...state, phase: "income", turn: { seat, mainActionDone: false, builtHexes: [] },
        pending: [{ id: "income-level", seat, kind: "scienceLevels", levels: 1 }] };
}
function choose(state: GameState, discipline: Discipline) {
    return applyMove(state, seat, { t: "decide", id: state.pending[0].id, choice: { kind: "scienceLevels", discipline } });
}

describe("收入阶段跨过学科收入门槛", () => {
    for (const discipline of ["banking", "law", "engineering", "medicine"] as const) {
        it(`${discipline} 从8到9立即补发本轮收入`, () => {
            const before = pendingAt(discipline);
            const result = choose(before, discipline);
            const expected = gainResources(before.players[seat], SCIENCE_INCOME[discipline]).player;
            for (const field of ["coins", "tools", "power", "vp"] as const) expect(result.state.players[seat][field]).toEqual(expected[field]);
            expect(result.state.players[seat].science[discipline]).toBe(9);
            expect(result.events).toContainEqual({ type: "resources", seat, delta: SCIENCE_INCOME[discipline], reason: "income" });
        });
    }
    it("下轮正常收入仍只发一次，不重复补发9到10", () => {
        const before = pendingAt("banking", 9);
        const started = startRound({ ...before, turn: null, pending: [] }).state;
        const decision = started.pending.find(d => d.seat === seat && d.kind === "scienceLevels")!;
        const focused = { ...started, pending: [decision] };
        const result = choose(focused, "banking");
        expect(result.state.players[seat].coins).toBe(started.players[seat].coins);
        expect(result.events.some(e => e.type === "resources" && e.reason === "income")).toBe(false);
    });
    it("行动阶段跨过9级不提前发下一轮收入", () => {
        const before = { ...pendingAt("banking"), phase: "actions" as const };
        expect(choose(before, "banking").state.players[seat].coins).toBe(before.players[seat].coins);
    });
    it("开局奖励尚未发收入时跨过9级不重复领收入", () => {
        const before = { ...pendingAt("banking"), turn: null };
        const result = choose(before, "banking");
        const incomes = result.events.filter(e => e.type === "resources" && e.reason === "income" && e.seat === seat);
        expect(incomes).toHaveLength(1);
    });
});
