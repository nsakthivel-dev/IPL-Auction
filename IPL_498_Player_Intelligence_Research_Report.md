# IPL 498-Player Intelligence Audit & Rebuild Report

## 1. Executive Summary
- **Total player records audited:** 498 (all 498 stable IDs preserved, 0 duplicates, 0 dropped records)
- **OVR adjustments:** 44 players recalibrated
- **Trait & cookie-cutter corrections:** 103 players updated
- **Weakness reassessments:** 0 players updated
- **High / Medium / Low confidence split:** High=126, Medium=122, Low=250

## 2. Role-Specific Rating Methodology
- **Batters & Wicketkeeper-Batters:** Evaluated using run production per match, T20 scoring tempo (strike rate weighted by IPL 70% / T20I 30% where available), technique, boundary-hitting frequency, strike rotation, and sample-size shrinkage (`sqrt(matches / 35)`) so single-innings cameos do not inflate OVR.
- **Bowlers:** Evaluated independently of batting metrics using wicket-taking ability, economy control, accuracy, line/length control, phase effectiveness (Powerplay swing/seam, Middle-over spin/control, Death-over yorkers/slower balls), and experience confidence. Fixed role misclassifications such as `bhuvneshwar-kumar` (`All-Rounder` -> `Bowler`).
- **All-Rounders:** Batting and bowling evaluated independently first; dual-discipline utility bonus (`+3`) granted only when both `battingRating >= 72` and `bowlingRating >= 72`.

## 3. Multidimensional Attribute Profiles
Every player now carries a 19-attribute `battingProfile` and 19-attribute `bowlingProfile` (1–100 scale) decoupled from raw OVR so two equal-OVR players can have distinct tactical identities (e.g., Innings Builder vs Death-Over Finisher; Express Pace vs Death Yorker Specialist).

## 4. Records Flagged for Manual Review (|OVR Delta| >= 4)
| Player ID | Player Name | Old OVR | New OVR | Delta | Reason |
|---|---|---:|---:|---:|---|
| `abhinav-manohar` | Abhinav Manohar | 68 | 64 | -4 | Role-weighted calibration (27 IPL, 0 T20I matches) |
| `andries-gous` | Andries Gous | 64 | 68 | +4 | Role-weighted calibration (0 IPL, 27 T20I matches) |
| `connor-esterhuizen` | Connor Esterhuizen | 63 | 68 | +5 | Role-weighted calibration (0 IPL, 10 T20I matches) |
| `daniel-sams` | Daniel Sams | 75 | 71 | -4 | Role-weighted calibration (16 IPL, 10 T20I matches) |
| `daryl-mitchell` | Daryl Mitchell | 83 | 76 | -7 | Role-weighted calibration (15 IPL, 108 T20I matches) |
| `deepak-hooda` | Deepak Hooda | 85 | 81 | -4 | Role-weighted calibration (125 IPL, 21 T20I matches) |
| `karun-nair` | Karun Nair | 78 | 73 | -5 | Role-weighted calibration (86 IPL, 0 T20I matches) |
| `kusal-mendis` | Kusal Mendis | 81 | 76 | -5 | Role-weighted calibration (1 IPL, 112 T20I matches) |
| `mahipal-lomror` | Mahipal Lomror | 74 | 70 | -4 | Role-weighted calibration (40 IPL, 0 T20I matches) |
| `manan-vohra` | Manan Vohra | 75 | 71 | -4 | Role-weighted calibration (56 IPL, 0 T20I matches) |
| `nitish-rana` | Nitish Rana | 81 | 74 | -7 | Role-weighted calibration (127 IPL, 2 T20I matches) |
| `pathum-nissanka` | Pathum Nissanka | 85 | 81 | -4 | Role-weighted calibration (10 IPL, 97 T20I matches) |
| `rahul-tripathi` | Rahul Tripathi | 80 | 76 | -4 | Role-weighted calibration (100 IPL, 5 T20I matches) |
| `shahrukh-khan` | Shahrukh Khan | 76 | 72 | -4 | Role-weighted calibration (64 IPL, 0 T20I matches) |
| `shimron-hetmyer` | Shimron Hetmyer | 85 | 78 | -7 | Role-weighted calibration (94 IPL, 90 T20I matches) |
| `tom-curran` | Tom Curran | 77 | 73 | -4 | Role-weighted calibration (13 IPL, 30 T20I matches) |
| `wanindu-hasaranga` | Wanindu Hasaranga | 85 | 79 | -6 | Role-weighted calibration (37 IPL, 101 T20I matches) |

## 5. Low-Confidence / Insufficient-Evidence Records
Total: 250 players assigned `No Clearly Established Weakness` due to insufficient verified IPL/T20I match data.