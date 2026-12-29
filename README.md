# CDISC checker

Check SDTM datasets and define.xml in the browser, before full validation. Files are never uploaded.

**Proof of concept.** Not validated software, and not a replacement for Pinnacle 21, CDISC CORE or a regulator's rules.

## What it does

- Opens SAS transport files (`.xpt`, version 5), `.csv` and `define.xml`
- Runs 46 checks: required variables, names, labels, types, dates, study days, sequence numbers, repeated records, controlled terms, supplemental records, and define.xml against the data
- Shows every variable on one map, with each issue, the records affected and how to fix it
- Downloads the issues as CSV
- Covers SDTMIG 3.2, 3.3 and 3.4, with seven terminology versions from 2023-12-15 to 2026-09-25

Not checked: MedDRA and WHODrug coding, value-level metadata, RELREC, trial design logic, ADaM and SEND.

## Privacy

The page's security policy (`connect-src 'none'`) stops it from making network requests. It has no server, database or tracking.

## Put it live

**Settings**, then **Pages**, then **Deploy from a branch**, `main`, `/ (root)`.

## Change it

- `src/core.js`: file readers, rules and checks
- `src/app.js` and `src/template.html`: the page
- `src/standards.json`: variables and terms. Rebuild with `tools/build_standards.py`
- `sample/`: a made-up study with errors planted on purpose. Rebuild with `tools/make_sample.py`
- Run `python3 build.py` after any change, and commit `index.html` too
- Test with `npm install`, then `npm test`

## Credit

Standards data comes from the [CDISC Open Rules Engine](https://github.com/cdisc-org/cdisc-rules-engine), © CDISC, MIT licence (see `NOTICE`). Controlled terminology is published by NCI EVS. Not made or endorsed by CDISC.
