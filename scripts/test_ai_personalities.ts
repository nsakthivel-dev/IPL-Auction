import assert from "node:assert/strict";
import { loadIplDataset } from "../src/lib/data-loader";
import { buildFranchiseRuntimeMap, normalizeRole } from "../src/lib/auction-engine";
import { buildSetOrderedQueue } from "../src/lib/set-manager";
import { commitAtomicPurchase, auditAllFranchises } from "../src/lib/squad-rules";
import { FRANCHISE_TACTICAL_PROFILES } from "../src/lib/ai/franchise-profiles";
import { analyzeFranchiseSquad } from "../src/lib/ai/squad-analyzer";
import { evaluatePlayerForFranchise } from "../src/lib/ai/player-evaluator";
import {
  evaluateAllAiFranchises,
  simulateIntelligentPlayerAuction,
} from "../src/lib/ai/bidding-engine";

function runAiPersonalityTests() {
  console.log("Running IPL 2027 AI Franchise Personalities & Simulation Tests...");

  const dataset = loadIplDataset();
  const baseRuntime = buildFranchiseRuntimeMap(
    dataset.franchises,
    dataset.retainedPlayers,
    []
  );
  const teams = Object.keys(baseRuntime);
  assert.equal(teams.length, 10, "All 10 franchises loaded");

  // 1. Verify all 10 profiles have distinct archetypes & parameters
  const archetypes = new Set(
    teams.map((t) => FRANCHISE_TACTICAL_PROFILES[t].archetype)
  );
  assert.equal(archetypes.size, 10, "1. All 10 franchises have unique archetypes");

  // Find representative players from the official 282-player dataset
  const indianPacer = dataset.finalAuctionList.find(
    (p) =>
      !p.isOverseas &&
      normalizeRole(p.role) === "Bowler" &&
      (p.bowlingStyle || "").toLowerCase().includes("fast") &&
      p.reservePriceCr >= 1.5
  )!;
  const overseasPacer = dataset.finalAuctionList.find(
    (p) =>
      p.isOverseas &&
      normalizeRole(p.role) === "Bowler" &&
      (p.bowlingStyle || "").toLowerCase().includes("fast") &&
      p.reservePriceCr >= 1.5
  )!;
  const spinner = dataset.finalAuctionList.find(
    (p) =>
      normalizeRole(p.role) === "Bowler" &&
      (p.bowlingStyle || "").toLowerCase().includes("spin")
  )!;
  const wk = dataset.finalAuctionList.find(
    (p) => normalizeRole(p.role) === "Wicketkeeper"
  )!;
  const overseasOpener = dataset.finalAuctionList.find(
    (p) =>
      p.isOverseas &&
      normalizeRole(p.role) === "Batter" &&
      p.reservePriceCr >= 1.5
  )!;

  assert.ok(indianPacer && overseasPacer && spinner && wk && overseasOpener, "Representative players found");

  const analyses: Record<string, ReturnType<typeof analyzeFranchiseSquad>> = {};
  for (const t of teams) {
    analyses[t] = analyzeFranchiseSquad(baseRuntime[t]);
  }

  // 2. Distinct valuations across franchises for Indian Pacer
  const indianPacerVals = teams.map((t) =>
    evaluatePlayerForFranchise(
      baseRuntime[t],
      analyses[t],
      indianPacer,
      dataset.finalAuctionList,
      undefined,
      analyses,
      baseRuntime,
      "CSK"
    )
  );
  const uniqueMaxBids = new Set(indianPacerVals.map((v) => v.maxStrategicBidCr));
  assert.ok(uniqueMaxBids.size >= 6, `2. Distinct max valuations across teams (got ${uniqueMaxBids.size})`);

  // CSK, DC, LSG, MI, PBKS should value Indian pacer higher than SRH (low frontline pacer hunger)
  const valByTeam = Object.fromEntries(indianPacerVals.map((v) => [v.teamId, v]));
  assert.ok(
    valByTeam.LSG.hungerScore > valByTeam.SRH.hungerScore,
    `2b. LSG hunger (${valByTeam.LSG.hungerScore}) > SRH hunger (${valByTeam.SRH.hungerScore}) for Indian pacer`
  );
  assert.ok(
    valByTeam.DC.isDisruptiveCandidate,
    "2c. DC recognized as disruptive rival bidder when CSK leads on Indian pacer"
  );

  // 3. Wicketkeeper avoidance for CSK, MI, DC, RR, RCB, SRH
  for (const t of ["CSK", "MI", "DC", "RR", "RCB", "SRH"]) {
    const wkEval = evaluatePlayerForFranchise(
      baseRuntime[t],
      analyses[t],
      wk,
      dataset.finalAuctionList
    );
    assert.equal(wkEval.maxStrategicBidCr, 0, `3. ${t} avoids extra wicketkeeper`);
  }

  // 4. Overseas attacking opener -> SRH high hunger; GT/RCB low
  const srhOpener = evaluatePlayerForFranchise(
    baseRuntime.SRH,
    analyses.SRH,
    overseasOpener,
    dataset.finalAuctionList
  );
  const gtOpener = evaluatePlayerForFranchise(
    baseRuntime.GT,
    analyses.GT,
    overseasOpener,
    dataset.finalAuctionList
  );
  assert.ok(
    srhOpener.hungerScore > gtOpener.hungerScore,
    `4. SRH opener hunger (${srhOpener.hungerScore}) > GT (${gtOpener.hungerScore})`
  );

  // 5. Dynamic reassessment after purchase
  const beforeCsk = evaluatePlayerForFranchise(
    baseRuntime.CSK,
    analyses.CSK,
    indianPacer,
    dataset.finalAuctionList
  );
  const boughtCsk = commitAtomicPurchase(
    dataset.franchises,
    dataset.retainedPlayers,
    [],
    indianPacer,
    "CSK",
    indianPacer.reservePriceCr,
    "initial"
  );
  assert.equal(boughtCsk.ok, true);
  if (boughtCsk.ok) {
    const afterAnalysis = analyzeFranchiseSquad(boughtCsk.runtimeMap.CSK);
    const secondPacer = dataset.finalAuctionList.find(
      (p) =>
        p.id !== indianPacer.id &&
        !p.isOverseas &&
        normalizeRole(p.role) === "Bowler" &&
        (p.bowlingStyle || "").toLowerCase().includes("fast")
    )!;
    const afterCsk = evaluatePlayerForFranchise(
      boughtCsk.runtimeMap.CSK,
      afterAnalysis,
      secondPacer,
      dataset.finalAuctionList
    );
    assert.ok(
      afterCsk.maxStrategicBidCr <= boughtCsk.runtimeMap.CSK.purseRemainingCr,
      "5. Post-purchase valuation respects updated purse"
    );
    assert.ok(
      beforeCsk.maxStrategicBidCr > 0,
      "5b. Initial CSK valuation positive"
    );
  }

  // 6. Privacy check: no internal strategy words in public reasons
  const stepRes = evaluateAllAiFranchises(
    baseRuntime,
    "",
    indianPacer,
    dataset.finalAuctionList,
    indianPacer.reservePriceCr,
    "CSK",
    new Set()
  );
  for (const dec of Object.values(stepRes.decisions)) {
    const r = dec.reason.toLowerCase();
    assert.equal(r.includes("manipulat"), false, "6. No internal manipulation phrasing exposed");
    assert.equal(r.includes("hunger"), false, "6b. No hidden hunger score exposed");
    assert.equal(r.includes("make csk spend"), false, "6c. No rival tactic phrasing exposed");
  }

  // 6b. Dynamic Requirement Engine Tests (Tests A-J)
  // Test A: SRH buys overseas attacking opener -> overseasOpener becomes FILLED, specialistSpinner stays CRITICAL
  assert.equal(analyses.SRH.requirements.overseasOpener.status, "CRITICAL", "Test A1: SRH overseasOpener starts CRITICAL");
  assert.equal(analyses.SRH.requirements.specialistSpinner.status, "CRITICAL", "Test A2: SRH specialistSpinner starts CRITICAL");
  const srhBuyOpener = commitAtomicPurchase(
    dataset.franchises,
    dataset.retainedPlayers,
    [],
    overseasOpener,
    "SRH",
    overseasOpener.reservePriceCr,
    "initial"
  );
  assert.equal(srhBuyOpener.ok, true);
  if (srhBuyOpener.ok) {
    const srhAfter = analyzeFranchiseSquad(srhBuyOpener.runtimeMap.SRH);
    assert.equal(srhAfter.requirements.overseasOpener.status, "FILLED", "Test A3: SRH overseasOpener becomes FILLED after purchase");
    assert.equal(srhAfter.requirements.specialistSpinner.status, "CRITICAL", "Test A4: SRH specialistSpinner remains CRITICAL");
    const secondOsOpener = dataset.finalAuctionList.find(
      (p) => p.id !== overseasOpener.id && p.isOverseas && normalizeRole(p.role) === "Batter" && p.reservePriceCr >= 1.5
    );
    if (secondOsOpener) {
      const dupEval = evaluatePlayerForFranchise(srhBuyOpener.runtimeMap.SRH, srhAfter, secondOsOpener, dataset.finalAuctionList);
      assert.equal(dupEval.maxStrategicBidCr, 0, "Test A5: SRH avoids duplicating overseas opener while spin is CRITICAL");
    }
  }

  // Test J: KKR spin duplication closed
  assert.equal(analyses.KKR.requirements.specialistSpinner.status, "CLOSED", "Test J: KKR specialistSpinner CLOSED");
  const kkrSpinEval = evaluatePlayerForFranchise(baseRuntime.KKR, analyses.KKR, spinner, dataset.finalAuctionList);
  assert.equal(kkrSpinEval.maxStrategicBidCr, 0, "Test J2: KKR avoids extra specialist spinner");

  // Test H: RR opening batter closed vs overseas finisher CRITICAL
  assert.equal(analyses.RR.requirements.opener.status, "CLOSED", "Test H1: RR opener CLOSED");
  assert.equal(analyses.RR.requirements.overseasFinisher.status, "CRITICAL", "Test H2: RR overseasFinisher CRITICAL");

  // Test G: PBKS extra all-rounder closed
  assert.equal(analyses.PBKS.requirements.paceAllRounder.status, "CLOSED", "Test G: PBKS paceAllRounder CLOSED");

  // 7. Run 2 complete 282-player simulations to verify all 10 teams participate & obey constraints
  const runSoldCounts: number[] = [];
  for (let run = 0; run < 2; run++) {
    let rt = buildFranchiseRuntimeMap(
      dataset.franchises,
      dataset.retainedPlayers,
      []
    );
    let purchased: ReturnType<typeof commitAtomicPurchase>["purchasedPlayers"] = [];
    const queue = buildSetOrderedQueue(dataset.finalAuctionList);

    for (let i = 0; i < queue.length; i++) {
      const p = queue[i];
      const rem = queue.slice(i + 1);
      const outcome = simulateIntelligentPlayerAuction(rt, null, p, rem);
      if (outcome.soldToTeam && outcome.soldPriceCr !== null) {
        const res = commitAtomicPurchase(
          dataset.franchises,
          dataset.retainedPlayers,
          purchased,
          p,
          outcome.soldToTeam,
          outcome.soldPriceCr,
          "initial"
        );
        assert.equal(res.ok, true, `Run ${run + 1}: purchase valid for ${p.name}`);
        if (res.ok) {
          rt = res.runtimeMap;
          purchased = res.purchasedPlayers;
        }
      }
    }

    const audit = auditAllFranchises(rt);
    assert.equal(audit.valid, true, `Run ${run + 1} audit failed: ${audit.errors.join("; ")}`);

    const teamsWithBuys = Object.values(rt).filter((st) => st.purchased.length > 0).length;
    assert.ok(teamsWithBuys >= 8, `Run ${run + 1}: at least 8 teams made buys (${teamsWithBuys})`);
    runSoldCounts.push(purchased.length);
    console.log(
      `Simulation Run ${run + 1}: Sold ${purchased.length}/282, Teams active: ${teamsWithBuys}/10`
    );
  }

  console.log("ALL AI FRANCHISE PERSONALITY & SIMULATION TESTS PASSED!");
}

runAiPersonalityTests();
