# Phase 0 — Data Validation, Licensing & Technical Spike Checklist

Reference: *Indian Railway Train Simulator — Technical Implementation Specification (v1.0, 11 December 2026)*, Sections 2.1, 3, 6, 13.3, 17, 18, and 20.

## 1. Scope & Simulation Honesty Boundary
- **First Corridor:** New Delhi (`NDLS`) → Amritsar Junction (`ASR`) (`DELHI_AMRITSAR_CORRIDOR`)
- **Candidate First Train:** `12497` — Shane Punjab Express (`INTERCITY`, Daily)
- **Honesty Rule:** Verified facts (authoritatively checked schedules, station codes, geometry) and simulated game behaviour (AI traffic, signal states, platform assignments when unverified, delays, passenger flows) **must remain explicitly labelled and separated**.

## 2. Candidate Dataset Open Discrepancies to Resolve Before Production
| Item | Candidate Value | Status | Action Required |
| --- | --- | --- | --- |
| Total distance (`NDLS` → `ASR`) | `447 km` vs `448 km` | `PENDING_VERIFICATION` | Cross-check against official/authorised railway working timetable or survey chainage. |
| Stop timings & halt minutes | 13 stations (`06:40` dep `NDLS`, `14:15` arr `ASR`) | `PENDING_VERIFICATION` | Re-verify current effective schedule, running days, and `effectiveFrom` date. |
| Platform assignments | `null` / `UNVERIFIED` | `UNVERIFIED` | Never use third-party listing platform numbers as canonical infrastructure; verify per station. |
| Locomotive & coach consist | Candidate `WAP-7` + General / Chair Car / AC Chair Car / Guard | `PENDING_VERIFICATION` | Confirm actual rake composition and effective date before freezing `trainFormations`. |
| Track geometry & gradients | Candidate simplified corridor spline | `PENDING_VERIFICATION` | Source licensed geospatial track centreline (e.g., OSM ODbL-compliant or licensed survey) and add survey checkpoints at junctions/bridges/approaches. |

## 3. Legal, Licensing & IP Gate (Section 17)
- [ ] Confirm documented right to use any railway timetable/route dataset in a commercial or public game (do not scrape public enquiry portals).
- [ ] Audit OpenStreetMap (ODbL) attribution and share-alike obligations if OSM-derived geometry is used.
- [ ] Obtain legal review for Indian Railways marks, logos, station signage, train liveries (`WAP-7`, ICF/LHB coaches), and horn/ambience audio.
- [ ] Include an explicit independent-game disclaimer in the game shell and store listings.

## 4. Browser & Target Hardware Baseline (Section 16 & 18)
- **Target Desktop Browsers:** Current Chrome, Edge, Firefox, Safari (desktop WebGL / WebGPU as supported by Unity 6).
- **Performance Targets:** 60 FPS on agreed reference PC; minimum playable 30 FPS; measure peak Web build memory, compressed download size, pointer lock/Esc pause behaviour, and tab suspend/resume.
- **Native Mobile:** Deferred to Phase 9 (`Android/iOS` native Unity builds); desktop Web build must not be shipped as the mobile app.
