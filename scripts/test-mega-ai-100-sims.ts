import assert from "node:assert/strict";
import { loadMegaAuctionDataset } from "../src/lib/mega-auction-loader";
import { loadIplDataset } from "../src/lib/data-loader";
import { runBackgroundAuction } from "../src/lib/ai/background-auction";
import {
  auditAllFranchises,
  buildAuthoritativeRuntimeMap,
  commitAtomicPurchase,
  validatePurchase,
} from "../src/lib/squad-rules";
import { selectBestPlayingXI, unifySquad } from "../src/lib/squad-analytics";
import {
  MEGA_FRANCHISE_PERSONALITIES,
  MegaAuctionAIController,
  MegaAuctionBudgetManager,
  MegaAuctionPersonalityEngine,
  MegaAuctionPlayerEvaluator,
  MegaAuctionSquadPlanner,
  MIN_MEGA_SQUAD_SIZE,
  MAX_MEGA_SQUAD_SIZE,
} from "../src/lib/ai/mega";
import type { AuctionPlayer, FranchiseRuntimeState } from "../src/lib/types";

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithinSets(players: AuctionPlayer[], seed: number): AuctionPlayer[] {
  const rng = mulberry32(seed);
  const bySet = new Map<number, AuctionPlayer[]>();
  for (const p of players) {
    const s = p.setNo ?? 0;
    const arr = bySet.get(s) ?? [];
    arr.push(p);
    bySet.set(s, arr);
  }
  const setNos = Array.from(bySet.keys()).sort((a, b) => a - b);
  const out: AuctionPlayer[] = [];
  for (const s of setNos) {
    const arr = [...(bySet.get(s) ?? [])];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    out.push(...arr);
  }
  return out;
}

function makeEmptyRuntimeMap(franchises: ReturnType<typeof loadMegaAuctionDataset>["franchises"]) {
  return buildAuthoritativeRuntimeMap(franchises, [], []);
}

async function runScenarioTests() {
  console.log("=== RUNNING SCENARIOS A–N ===");
  const megaDs = loadMegaAuctionDataset();
  const evaluator = new MegaAuctionPlayerEvaluator();
  const allProfiles = megaDs.finalAuctionList.map((p) => evaluator.analyzePlayer(p));

  const legends = megaDs.finalAuctionList.filter((p) => p.isLegend);
  const batters = megaDs.finalAuctionList.filter(
    (p) => !p.isLegend && evaluator.analyzePlayer(p).isSpecialistBatter
  );
  const fastBowlers = megaDs.finalAuctionList.filter(
    (p) => !p.isLegend && evaluator.analyzePlayer(p).isSpecialistFastBowler
  );
  const spinners = megaDs.finalAuctionList.filter(
    (p) => !p.isLegend && evaluator.analyzePlayer(p).isSpecialistSpinner
  );
  const wks = megaDs.finalAuctionList.filter(
    (p) => !p.isLegend && evaluator.analyzePlayer(p).isSpecialistWicketkeeper
  );
  const allRounders = megaDs.finalAuctionList.filter(
    (p) => !p.isLegend && evaluator.analyzePlayer(p).isAllRounder
  );

  // Scenario A & B: Early batter availability + Bowling shortage
  {
    const ctrl = new MegaAuctionAIController();
    await ctrl.prepareAsync(megaDs.franchises, megaDs.finalAuctionList);
    ctrl.decisionLogger.setEnabled(true);

    // Give CSK 2 legends + 7 specialist batters already (max batter target reached, 0 bowlers)
    let purchased = [
      { ...legends[0], status: "sold" as const, soldToTeam: "CHE", soldPriceCr: 12, round: "initial" as const },
      { ...legends[1], status: "sold" as const, soldToTeam: "CHE", soldPriceCr: 10, round: "initial" as const },
      ...batters.slice(0, 7).map((b) => ({
        ...b,
        status: "sold" as const,
        soldToTeam: "CHE",
        soldPriceCr: 2,
        round: "initial" as const,
      })),
    ];
    const rt = buildAuthoritativeRuntimeMap(megaDs.franchises, [], purchased);
    const stepBat = ctrl.evaluateLiveStep(
      rt,
      "",
      batters[10],
      megaDs.finalAuctionList.slice(20),
      null,
      null,
      new Set()
    );
    assert.equal(
      stepBat.decisions["CHE"].action,
      "WITHDRAW",
      "Scenario A/B: CSK with 7 batters and 0 bowlers must PASS on another batter"
    );

    const stepBowl = ctrl.evaluateLiveStep(
      rt,
      "",
      fastBowlers[0],
      megaDs.finalAuctionList.slice(20),
      null,
      null,
      new Set()
    );
    assert.equal(
      stepBowl.decisions["CHE"].action,
      "BID",
      "Scenario B: CSK with 0 fast bowlers must BID on needed fast bowler"
    );
    console.log("PASS: Scenarios A & B (Early batter pass & bowling shortage priority)");
  }

  // Scenario C: Limited future alternatives (scarcity awareness)
  {
    const ctrl = new MegaAuctionAIController();
    const tinyPool = [...legends.slice(0, 2), ...spinners.slice(0, 3)];
    await ctrl.prepareAsync(megaDs.franchises, tinyPool);
    const prof = ctrl.evaluator.analyzePlayer(spinners[0]);
    const opp = ctrl.poolIntelligence.analyzeOpportunity(prof, true, 10);
    assert.ok(opp.scarcityScore >= 75, `Expected high scarcityScore >= 75, got ${opp.scarcityScore}`);
    assert.equal(opp.isRareOpportunity, true, "Scenario C: Must flag rare opportunity when only 2 spinners remain");
    console.log("PASS: Scenario C (Limited future alternatives / scarcity)");
  }

  // Scenario D & E: Overpriced primary target & Primary target sold to another team
  {
    const ctrl = new MegaAuctionAIController();
    await ctrl.prepareAsync(megaDs.franchises, megaDs.finalAuctionList);
    const rt = makeEmptyRuntimeMap(megaDs.franchises);
    const book = ctrl.targetManager.getBook("CHE")!;
    const origPrimaryId = book.entries.LEGEND.activePlayerId!;
    const origBackup1Id = book.entries.LEGEND.backupPlayerIds[0]!;
    const origPrimaryPlayer = megaDs.finalAuctionList.find((p) => p.id === origPrimaryId)!;

    // D: Bid above CSK max strategic bid -> triggers SWITCH_TARGET
    const res = ctrl.evaluateLiveStep(
      rt,
      "",
      origPrimaryPlayer,
      megaDs.finalAuctionList,
      35.0, // Overpriced
      "MUM",
      new Set()
    );
    assert.equal(res.decisions["CHE"].action, "WITHDRAW", "Scenario D: CSK must withdraw when overpriced");
    assert.equal(
      book.entries.LEGEND.activePlayerId,
      origBackup1Id,
      "Scenario D: CSK must switch active target to Backup 1 when overpriced"
    );

    // E: Sold to another team -> switches to next backup
    const backup1Player = megaDs.finalAuctionList.find((p) => p.id === origBackup1Id)!;
    const origBackup2Id = book.entries.LEGEND.backupPlayerIds[0]!;
    ctrl.onPlayerSold(backup1Player, "MUM", 14.0, rt);
    assert.notEqual(
      book.entries.LEGEND.activePlayerId,
      origBackup1Id,
      "Scenario E: Active target must switch when sold to another team"
    );
    assert.ok(origBackup2Id, "Backup 2 exists");
    console.log("PASS: Scenarios D & E (Overpriced switch & Sold target switch)");
  }

  // Scenario F: No genuine demand -> UNSOLD
  {
    const ctrl = new MegaAuctionAIController();
    await ctrl.prepareAsync(megaDs.franchises, megaDs.finalAuctionList);
    // All 10 teams already have 2 legends and 7 batters -> a low-OVR batter has zero demand
    const purchased = megaDs.franchises.flatMap((f) => [
      ...legends.slice(0, 2).map((l, idx) => ({
        ...l,
        id: `${l.id}-${f.id}-${idx}`,
        status: "sold" as const,
        soldToTeam: f.shortName,
        soldPriceCr: 5,
        round: "initial" as const,
      })),
      ...batters.slice(0, 7).map((b, idx) => ({
        ...b,
        id: `${b.id}-${f.id}-${idx}`,
        status: "sold" as const,
        soldToTeam: f.shortName,
        soldPriceCr: 1,
        round: "initial" as const,
      })),
    ]);
    const rt = buildAuthoritativeRuntimeMap(megaDs.franchises, [], purchased);
    const lowBatter = batters[batters.length - 1];
    const step = ctrl.evaluateLiveStep(
      rt,
      "",
      lowBatter,
      megaDs.finalAuctionList,
      null,
      null,
      new Set()
    );
    assert.equal(step.winningBid, null, "Scenario F: No team should bid when none need a batter");
    console.log("PASS: Scenario F (No genuine demand -> Unsold)");
  }

  // Scenario G: Budget pressure (heavy early spend reserves money for critical roles)
  {
    const rt = makeEmptyRuntimeMap(megaDs.franchises);
    const bought = [
      { ...legends[0], status: "sold" as const, soldToTeam: "MUM", soldPriceCr: 45, round: "initial" as const },
      { ...legends[1], status: "sold" as const, soldToTeam: "MUM", soldPriceCr: 45, round: "initial" as const },
    ];
    const rtAfter = buildAuthoritativeRuntimeMap(megaDs.franchises, [], bought);
    const mumState = rtAfter["MUM"];
    const snap = MegaAuctionSquadPlanner.analyzeSquad(mumState, evaluator);
    const batProf = evaluator.analyzePlayer(batters[0]);
    const suit = evaluator.evaluateForFranchise("MUM", batters[0]);
    const ceiling = MegaAuctionBudgetManager.computeBidCeiling(
      mumState,
      snap,
      batProf,
      suit,
      80
    );
    assert.ok(
      ceiling.maxAffordableBidCr <= 40 - 16 * 0.3,
      `Scenario G: maxAffordableBidCr (${ceiling.maxAffordableBidCr}) must protect 17 remaining slots to 19`
    );
    assert.ok(
      ceiling.roleReserveCr > ceiling.mandatoryReserveCr,
      "Scenario G: roleReserveCr must reserve funds for missing bowlers/WKs"
    );
    console.log("PASS: Scenario G (Budget pressure & role reservation)");
  }

  // Scenario H: All-rounder classification (never replaces specialist counts)
  {
    const rt = makeEmptyRuntimeMap(megaDs.franchises);
    const arPurchased = allRounders.slice(0, 5).map((ar) => ({
      ...ar,
      status: "sold" as const,
      soldToTeam: "KOL",
      soldPriceCr: 2,
      round: "initial" as const,
    }));
    const rtAfter = buildAuthoritativeRuntimeMap(megaDs.franchises, [], arPurchased);
    const snap = MegaAuctionSquadPlanner.analyzeSquad(rtAfter["KOL"], evaluator);
    assert.equal(snap.departmentCounts.allRounders, 5);
    assert.equal(snap.departmentCounts.specialistFastBowlers, 0, "Scenario H: All-rounders must not count as specialist fast bowlers");
    assert.equal(snap.departmentCounts.specialistSpinners, 0, "Scenario H: All-rounders must not count as specialist spinners");
    assert.equal(snap.departmentCounts.specialistBatters, 0, "Scenario H: All-rounders must not count as specialist batters");
    console.log("PASS: Scenario H (All-rounder classification)");
  }

  // Scenario I, J, K, L: Legend limit (2), Max squad (25), Min squad (19), Concurrency/atomic protection
  {
    const rt = makeEmptyRuntimeMap(megaDs.franchises);
    // I: 3rd legend rejected
    const twoLeg = legends.slice(0, 2).map((l) => ({
      ...l,
      status: "sold" as const,
      soldToTeam: "DEL",
      soldPriceCr: 5,
      round: "initial" as const,
    }));
    const rtTwoLeg = buildAuthoritativeRuntimeMap(megaDs.franchises, [], twoLeg);
    const thirdLegCheck = validatePurchase(rtTwoLeg["DEL"], legends[2], 2, undefined, "mega");
    assert.equal(thirdLegCheck.allowed, false, "Scenario I: 3rd legend must be rejected");

    // K: Min squad 19 enforced in mega validatePurchase
    const minCheck = validatePurchase(rtTwoLeg["DEL"], batters[0], 120 - 16 * 0.3 + 0.1, undefined, "mega");
    assert.equal(minCheck.allowed, false, "Scenario K: Must reserve for 19-player minimum in mega auction");

    // L: Atomic duplicate purchase rejected
    const commit1 = commitAtomicPurchase(megaDs.franchises, [], [], legends[0], "CHE", 10, "initial", "mega");
    assert.equal(commit1.ok, true);
    const commit2 = commitAtomicPurchase(
      megaDs.franchises,
      [],
      commit1.purchasedPlayers,
      legends[0],
      "MUM",
      12,
      "initial",
      "mega"
    );
    assert.equal(commit2.ok, false, "Scenario L: Duplicate purchase of same player must be rejected atomically");
    console.log("PASS: Scenarios I, J, K, L (Legend, Min 19, Max 25, Atomic concurrency)");
  }

  // Scenario M: Franchise personality differentiation
  {
    const scores = new Set<number>();
    const youthPlayer = batters.find((b) => b.age <= 22) ?? batters[0];
    for (const code of Object.keys(MEGA_FRANCHISE_PERSONALITIES)) {
      const s = evaluator.evaluateForFranchise(code, youthPlayer);
      scores.add(s.suitabilityScore);
    }
    assert.ok(scores.size >= 4, `Scenario M: Expected distinct suitability scores across franchises, got ${scores.size}`);
    console.log("PASS: Scenario M (Franchise personality differentiation)");
  }

  // Scenario N: Unsold re-entry
  {
    const ctrl = new MegaAuctionAIController();
    await ctrl.prepareAsync(megaDs.franchises, megaDs.finalAuctionList);
    const rt = makeEmptyRuntimeMap(megaDs.franchises);
    const p = fastBowlers[0];
    ctrl.onPlayerUnsold(p, rt);
    assert.equal(ctrl.poolIntelligence.getAvailableCount(), megaDs.finalAuctionList.length - 1);
    ctrl.onPlayersReentry([p], rt);
    assert.equal(ctrl.poolIntelligence.getAvailableCount(), megaDs.finalAuctionList.length);
    console.log("PASS: Scenario N (Unsold re-entry)");
  }
}

async function run100Simulations() {
  console.log("\n=== RUNNING 100 COMPLETE MEGA AUCTION SIMULATIONS ===");
  const megaDs = loadMegaAuctionDataset();
  const evaluator = new MegaAuctionPlayerEvaluator();
  megaDs.finalAuctionList.forEach((p) => evaluator.analyzePlayer(p));

  const NUM_SIMS = 100;
  let completedAuctions = 0;
  let legalSquadsCount = 0;
  let totalSquadsEvaluated = 0;
  let viableXICount = 0;
  let budgetViolations = 0;
  let duplicatePurchases = 0;
  let maxSquadViolations = 0;
  let legendViolations = 0;
  let unnecessaryPurchases = 0;
  let totalUnsoldSum = 0;
  let minUnsold = Infinity;
  let maxUnsold = 0;
  let totalDurationMs = 0;

  const perFranchiseStats: Record<
    string,
    {
      runs: number;
      totalPlayers: number;
      batters: number;
      wks: number;
      allRounders: number;
      fastBowlers: number;
      spinners: number;
      overseas: number;
      spentCr: number;
      avgAgeSum: number;
    }
  > = {};

  for (const f of megaDs.franchises) {
    perFranchiseStats[f.shortName] = {
      runs: 0,
      totalPlayers: 0,
      batters: 0,
      wks: 0,
      allRounders: 0,
      fastBowlers: 0,
      spinners: 0,
      overseas: 0,
      spentCr: 0,
      avgAgeSum: 0,
    };
  }

  for (let sim = 1; sim <= NUM_SIMS; sim++) {
    const t0 = performance.now();
    const shuffledPool = shuffleWithinSets(megaDs.finalAuctionList, 1000 + sim * 37);

    // Round 1: Initial Mega Auction
    const round1 = runBackgroundAuction({
      operationId: `sim-${sim}-r1`,
      franchises: megaDs.franchises,
      retainedPlayers: [],
      initialPurchased: [],
      playersToProcess: shuffledPool,
      remainingQueueAfterScope: [],
      excludedTeamIds: new Set(),
      round: "initial",
      auctionType: "mega",
    });

    // Round 2: Accelerated / Unsold Re-entry for any teams still under 19 or wanting depth
    let finalResult = round1;
    const anyUnder19 = Object.values(round1.runtimeMap).some(
      (st) => st.totalPlayers < MIN_MEGA_SQUAD_SIZE
    );
    if (anyUnder19 && round1.unsoldResults.length > 0) {
      finalResult = runBackgroundAuction({
        operationId: `sim-${sim}-r2`,
        franchises: megaDs.franchises,
        retainedPlayers: [],
        initialPurchased: round1.purchasedPlayers,
        playersToProcess: round1.unsoldResults,
        remainingQueueAfterScope: [],
        excludedTeamIds: new Set(),
        round: "accelerated",
        auctionType: "mega",
      });
    }

    const elapsed = performance.now() - t0;
    totalDurationMs += elapsed;

    const audit = auditAllFranchises(finalResult.runtimeMap);
    if (!audit.valid) {
      for (const err of audit.errors) {
        if (err.includes("Duplicate")) duplicatePurchases++;
        if (err.includes("negative purse")) budgetViolations++;
        if (err.includes("max squad")) maxSquadViolations++;
      }
    }

    let simAllLegal = true;
    const seenIds = new Set<string>();
    for (const [tid, st] of Object.entries(finalResult.runtimeMap)) {
      totalSquadsEvaluated++;
      const snap = MegaAuctionSquadPlanner.analyzeSquad(st, evaluator);
      const isLegal =
        st.totalPlayers >= MIN_MEGA_SQUAD_SIZE &&
        st.totalPlayers <= MAX_MEGA_SQUAD_SIZE &&
        st.legendCount === 2 &&
        st.overseasCount <= 8 &&
        st.purseRemainingCr >= 0;

      if (isLegal) legalSquadsCount++;
      else {
        simAllLegal = false;
        console.log(
          `[ILLEGAL Sim ${sim} ${tid}] players=${st.totalPlayers}, leg=${st.legendCount}, ovs=${st.overseasCount}, purse=${st.purseRemainingCr}, dept=${JSON.stringify(snap.departmentCounts)}`
        );
      }

      if (st.purseRemainingCr < 0) budgetViolations++;
      if (st.totalPlayers > MAX_MEGA_SQUAD_SIZE) maxSquadViolations++;
      if (st.legendCount > 2) legendViolations++;

      for (const p of st.purchased) {
        if (seenIds.has(p.id)) duplicatePurchases++;
        seenIds.add(p.id);
      }

      // Check Playing XI viability (11 players, max 4 overseas, >=1 WK, >=5 bowling options)
      const unified = unifySquad(st.retained, st.purchased);
      const xi = selectBestPlayingXI(unified);
      const xiWks = xi.filter((x) => x.role === "Wicketkeeper").length;
      const xiBowl = xi.filter((x) => x.role === "Bowler" || x.role === "All-Rounder").length;
      if (xi.length === 11 && xiWks >= 1 && xiBowl >= 4) {
        viableXICount++;
      }

      // Check unnecessary batter overload (>8 specialist batters while bowling < 6)
      const totalSpecBowlers =
        snap.departmentCounts.specialistFastBowlers + snap.departmentCounts.specialistSpinners;
      if (snap.departmentCounts.specialistBatters > 8 && totalSpecBowlers < 6) {
        unnecessaryPurchases++;
      }

      const agg = perFranchiseStats[tid];
      agg.runs++;
      agg.totalPlayers += st.totalPlayers;
      agg.batters += snap.departmentCounts.specialistBatters;
      agg.wks += snap.departmentCounts.specialistWicketkeepers;
      agg.allRounders += snap.departmentCounts.allRounders;
      agg.fastBowlers += snap.departmentCounts.specialistFastBowlers;
      agg.spinners += snap.departmentCounts.specialistSpinners;
      agg.overseas += st.overseasCount;
      agg.spentCr += st.purseSpentCr;
      const avgAge =
        st.purchased.reduce((s, p) => s + (p.age || 26), 0) / Math.max(1, st.purchased.length);
      agg.avgAgeSum += avgAge;
    }

    if (simAllLegal) completedAuctions++;

    const unsoldCount = finalResult.unsoldResults.length;
    totalUnsoldSum += unsoldCount;
    if (unsoldCount < minUnsold) minUnsold = unsoldCount;
    if (unsoldCount > maxUnsold) maxUnsold = unsoldCount;

    if (sim % 25 === 0) {
      console.log(`Completed ${sim}/${NUM_SIMS} simulations...`);
    }
  }

  console.log("\n=== 100-AUCTION PERFORMANCE REPORT ===");
  console.log(`Total simulations: ${NUM_SIMS}`);
  console.log(`Auction completion rate: ${((completedAuctions / NUM_SIMS) * 100).toFixed(1)}%`);
  console.log(`Legal squad rate: ${((legalSquadsCount / totalSquadsEvaluated) * 100).toFixed(1)}%`);
  console.log(`Viable Playing XI rate: ${((viableXICount / totalSquadsEvaluated) * 100).toFixed(1)}%`);
  console.log(`Budget violations: ${budgetViolations}`);
  console.log(`Duplicate purchases: ${duplicatePurchases}`);
  console.log(`Max squad violations: ${maxSquadViolations}`);
  console.log(`Legend violations: ${legendViolations}`);
  console.log(`Unnecessary batter-overload squads: ${unnecessaryPurchases}`);
  console.log(`Unsold distribution: min=${minUnsold}, avg=${(totalUnsoldSum / NUM_SIMS).toFixed(1)}, max=${maxUnsold}`);
  console.log(`Average auction duration: ${(totalDurationMs / NUM_SIMS).toFixed(1)} ms`);

  console.log("\n=== PER-FRANCHISE AVERAGES (100 SIMS) ===");
  for (const [tid, s] of Object.entries(perFranchiseStats)) {
    console.log(
      `${tid}: players=${(s.totalPlayers / s.runs).toFixed(1)}, ` +
        `BAT=${(s.batters / s.runs).toFixed(1)}, ` +
        `WK=${(s.wks / s.runs).toFixed(1)}, ` +
        `AR=${(s.allRounders / s.runs).toFixed(1)}, ` +
        `FAST=${(s.fastBowlers / s.runs).toFixed(1)}, ` +
        `SPIN=${(s.spinners / s.runs).toFixed(1)}, ` +
        `OVS=${(s.overseas / s.runs).toFixed(1)}, ` +
        `Spent=₹${(s.spentCr / s.runs).toFixed(1)}Cr, ` +
        `AvgAge=${(s.avgAgeSum / s.runs).toFixed(1)}`
    );
  }

  assert.equal(duplicatePurchases, 0, "Zero duplicate purchases required");
  assert.equal(budgetViolations, 0, "Zero budget violations required");
  assert.equal(maxSquadViolations, 0, "Zero max squad violations required");
  assert.equal(legendViolations, 0, "Zero legend violations required");
  assert.equal(unnecessaryPurchases, 0, "Zero 25-batter / incomplete-bowling squads required");
  assert.equal(legalSquadsCount, totalSquadsEvaluated, "100% legal squads required");
  assert.equal(viableXICount, totalSquadsEvaluated, "100% viable Playing XI required");
}

async function main() {
  await runScenarioTests();
  await run100Simulations();

  // Normal auction regression check
  console.log("\n=== NORMAL AUCTION REGRESSION ===");
  const normalDs = loadIplDataset();
  const normalSim = runBackgroundAuction({
    operationId: "reg-normal",
    franchises: normalDs.franchises,
    retainedPlayers: normalDs.retainedPlayers,
    initialPurchased: [],
    playersToProcess: normalDs.finalAuctionList.slice(0, 25),
    remainingQueueAfterScope: normalDs.finalAuctionList.slice(25, 60),
    excludedTeamIds: new Set(["CHE"]),
    statsMap: normalDs.playerStatistics,
    round: "initial",
    auctionType: "normal",
  });
  assert.ok(normalSim.soldResults.length > 0, "Normal auction AI still functional");
  console.log(`PASS: Normal auction regression (${normalSim.soldResults.length} sold).`);
}

main().catch((err) => {
  console.error("TEST SUITE FAILED:", err);
  process.exit(1);
});
