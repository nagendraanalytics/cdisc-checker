"""Writes the made-up study in sample/. Every person and value is invented. Errors are put in on purpose."""
import datetime as dt, random
from pathlib import Path
import pandas as pd, pyreadstat
import json
random.seed(7); out = Path(__file__).parents[1] / "sample"; S = "DEMO-101"
IG = json.load(open(Path(__file__).parents[1] / "src/standards.json"))["ig"]["3.4"]["ds"]
LAB = {d: {v[0]: v[1] for v in x[2]} for d, x in IG.items()}
iso = lambda d: d.isoformat(); day = lambda d, r: (d - r).days + (1 if d >= r else 0)
subs = []
for i in range(1, 25):
    a = random.random() < .5; r = dt.date(2025, 3, 1) + dt.timedelta(days=random.randint(0, 60))
    subs.append(dict(u=f"{S}-01-{i:03d}", s=f"{i:03d}", r=r, e=r + dt.timedelta(days=56), a=("DRUG10", "Drug 10 mg") if a else ("PBO", "Placebo"), sex=random.choice("MF"), age=random.randint(24, 71), race=random.choice(["ASIAN", "WHITE", "BLACK OR AFRICAN AMERICAN"])))
dm = [dict(STUDYID=S, DOMAIN="DM", USUBJID=x["u"], SUBJID=x["s"], RFSTDTC=iso(x["r"]), RFENDTC=iso(x["e"]), RFXSTDTC=iso(x["r"]), RFXENDTC=iso(x["e"]), RFICDTC=iso(x["r"] - dt.timedelta(days=7)), RFPENDTC=iso(x["e"]), DTHDTC="", DTHFL="", SITEID="01", AGE=float(x["age"]), AGEU="YEARS", SEX=x["sex"], RACE=x["race"], ETHNIC="NOT HISPANIC OR LATINO", ARMCD=x["a"][0], ARM=x["a"][1], ACTARMCD=x["a"][0], ACTARM=x["a"][1], ARMNRS="", ACTARMUD="", COUNTRY="IND") for x in subs]
ex = [dict(STUDYID=S, DOMAIN="EX", USUBJID=x["u"], EXSEQ=1.0, EXTRT="DRUG" if x["a"][0] == "DRUG10" else "PLACEBO", EXDOSE=10.0 if x["a"][0] == "DRUG10" else 0.0, EXDOSU="mg", EXDOSFRM="TABLET", EXDOSFRQ="QD", EXROUTE="ORAL", EPOCH="TREATMENT", EXSTDTC=iso(x["r"]), EXENDTC=iso(x["e"]), EXSTDY=1.0, EXENDY=57.0) for x in subs]
T = [("Headache", "Headache"), ("Nausea", "Nausea"), ("Dizzy", "Dizziness"), ("Tired", "Fatigue"), ("Cough", "Cough")]; ae = []
for x in subs:
    for k in range(random.randint(0, 3)):
        t = random.choice(T); b = x["r"] + dt.timedelta(days=random.randint(1, 40)); e = b + dt.timedelta(days=random.randint(1, 9))
        ae.append(dict(STUDYID=S, DOMAIN="AE", USUBJID=x["u"], AESEQ=float(k + 1), AETERM=t[0], AEDECOD=t[1], AEBODSYS="", AESEV=random.choice(["MILD", "MODERATE"]), AESER="N", AEACN="DOSE NOT CHANGED", AEREL="NOT RELATED", AEOUT="RECOVERED/RESOLVED", AESDTH="N", AESHOSP="N", AESLIFE="N", EPOCH="TREATMENT", AESTDTC=iso(b), AEENDTC=iso(e), AESTDY=float(day(b, x["r"])), AEENDY=float(day(e, x["r"]))))
V = [(1.0, "SCREENING", -7), (2.0, "BASELINE", 0), (3.0, "WEEK 4", 28), (4.0, "WEEK 8", 56)]
L = [("ALT", "Alanine Aminotransferase", "U/L", 7, 56, 8, 60), ("CREAT", "Creatinine", "umol/L", 45, 105, 50, 110), ("GLUC", "Glucose", "mmol/L", 3.9, 5.6, 3.8, 6.9), ("K", "Potassium", "mmol/L", 3.5, 5.1, 3.4, 5.2)]
W = [("SYSBP", "Systolic Blood Pressure", "mmHg", 105, 150), ("DIABP", "Diastolic Blood Pressure", "mmHg", 62, 94), ("PULSE", "Pulse Rate", "beats/min", 55, 96)]
lb, vs = [], []
for x in subs:
    n = m = 0
    for vn, vname, off in V:
        d = x["r"] + dt.timedelta(days=off); base = dict(VISITNUM=vn, VISIT=vname)
        for c, t, un, lo, hi, a, b in L:
            n += 1; r = round(random.uniform(a, b), 1 if b < 20 else 0); q = f"{r:g}"
            lb.append(dict(STUDYID=S, DOMAIN="LB", USUBJID=x["u"], LBSEQ=float(n), LBTESTCD=c, LBTEST=t, LBCAT="CHEMISTRY", LBORRES=q, LBORRESU=un, LBORNRLO=str(lo), LBORNRHI=str(hi), LBSTRESC=q, LBSTRESN=float(r), LBSTRESU=un, LBSTNRLO=float(lo), LBSTNRHI=float(hi), LBNRIND="LOW" if r < lo else "HIGH" if r > hi else "NORMAL", LBSTAT="", LBSPEC="SERUM", LBLOBXFL="Y" if vn == 2 else "", **base, LBDTC=iso(d) + "T08:30", LBDY=float(day(d, x["r"]))))
        for c, t, un, a, b in W:
            m += 1; r = random.randint(a, b)
            vs.append(dict(STUDYID=S, DOMAIN="VS", USUBJID=x["u"], VSSEQ=float(m), VSTESTCD=c, VSTEST=t, VSPOS="SITTING", VSORRES=str(r), VSORRESU=un, VSSTRESC=str(r), VSSTRESN=float(r), VSSTRESU=un, VSLOBXFL="Y" if vn == 2 else "", **base, VSDTC=iso(d), VSDY=float(day(d, x["r"]))))
supp = [dict(STUDYID=S, RDOMAIN="AE", USUBJID=a["USUBJID"], IDVAR="AESEQ", IDVARVAL=f"{a['AESEQ']:g}", QNAM="AETRTEM", QLABEL="Treatment Emergent Flag", QVAL="Y", QORIG="Derived", QEVAL="") for a in ae]
D = dict(DM=dm, EX=ex, AE=ae, LB=lb, VS=vs, SUPPAE=supp)
import copy
CLEAN = copy.deepcopy(D)
# ---- errors on purpose ----
dm[3]["SEX"] = "Male"; dm[6]["RFICDTC"] = "2025-02-30"; dm[9]["RACE"] = "Asian"; dm[11]["COUNTRY"] = ""
ae[1]["AEENDTC"] = iso(dt.date.fromisoformat(ae[1]["AESTDTC"]) - dt.timedelta(days=5)); ae[1]["AEENDY"] = ae[1]["AESTDY"] - 5
ae[2]["AESEV"] = "VERY BAD"; ae[4]["AESTDTC"] = "15/04/2025"; ae[5]["AESER"] = "Y"; ae[6]["AESEQ"] = ae[7]["AESEQ"] = 1.0
if ae[6]["USUBJID"] != ae[7]["USUBJID"]: ae[7]["USUBJID"] = ae[6]["USUBJID"]
ae[8]["AETERM"] = "Couldn\u2019t sleep"; ae[9]["AESTDY"] = 0.0; ae[10]["AESTDY"] += 1
for r in lb[40:46]: r["LBORRESU"] = r["LBSTRESU"] = "u/l" if r["LBTESTCD"] == "ALT" else r["LBORRESU"]
lb[60]["LBSTAT"] = "NOT DONE"; lb[77]["LBSTRESC"] = ""; lb[90]["USUBJID"] = S + "-01-999"; lb[101]["LBTEST"] = "Creatinine Level"
for r in lb: r["LBCOMM"] = ""
vs.append({**vs[-1], "VSSEQ": 13.0}); vs[20]["VSORRES"] = vs[20]["VSSTRESC"] = ""; vs[20]["VSSTRESN"] = None; vs[33]["VISIT"] = "WEEK 04"
for r in ex: del r["EXDOSU"]
supp[3]["IDVARVAL"] = "9"
LABX = {("VS", "VSPOS"): "Position", ("LB", "LBCOMM"): "Comment"}
def write(D, folder, LABX):
    folder.mkdir(parents=True, exist_ok=True)
    for k, rows in D.items():
        f = pd.DataFrame(rows); q = "SUPPQUAL" if k.startswith("SUPP") else k
        labs = [LABX.get((k, c), LAB[q].get(c, "")) for c in f.columns]
        pyreadstat.write_xport(f, str(folder / f"{k.lower()}.xpt"), table_name=k, file_label="Supplemental Qualifiers for AE" if k == "SUPPAE" else IG[q][0], column_labels=labs, file_format_version=5)
def define(D, folder, broken):
    from xml.sax.saxutils import escape, quoteattr as q
    items, groups, lists = [], [], {}
    for k, rows in D.items():
        qn = "SUPPQUAL" if k.startswith("SUPP") else k; std = {v[0]: v for v in IG[qn][2]}; refs = []
        for i, c in enumerate(rows[0]):
            vals = [r.get(c) for r in rows]; num = any(isinstance(x, float) for x in vals); s = [str(x) for x in vals if x not in (None, "")]
            t = ("integer" if all(float(x).is_integer() for x in vals if x is not None) else "float") if num else "datetime" if c.endswith("DTC") else "text"
            ln = f' Length="{max([len(x) for x in s] or [1])}"' if t == "text" else ""; cl = ""
            if c in ("SEX", "AESEV", "AESER", "LBNRIND", "ARMCD", "VSTESTCD", "LBTESTCD"): lists[f"CL.{c}"] = (c, sorted(set(s))); cl = f'<CodeListRef CodeListOID="CL.{c}"/>'
            if broken and c == "LBSPEC": cl = '<CodeListRef CodeListOID="CL.SPEC"/>'
            if broken and (k, c) == ("AE", "AETERM"): ln = ' Length="6"'
            lab = LAB[qn].get(c, "")
            if broken and c == "ARM": lab = "Planned Arm"
            keys = {"DM": ["STUDYID", "USUBJID"], "SUPPAE": ["USUBJID", "IDVAR", "IDVARVAL", "QNAM"]}.get(k, ["STUDYID", "USUBJID", k + "SEQ"])
            ks = f' KeySequence="{keys.index(c)+1}"' if c in keys else ""
            must = "Yes" if std.get(c, [0, 0, "P"])[2] == "R" else "No"
            if broken and c == "LBCOMM": continue
            refs.append(f'<ItemRef ItemOID="IT.{k}.{c}" OrderNumber="{i+1}" Mandatory="{must}"{ks}/>')
            items.append(f'<ItemDef OID="IT.{k}.{c}" Name="{c}" DataType="{t}"{ln} SASFieldName="{c}"><Description><TranslatedText xml:lang="en">{escape(lab)}</TranslatedText></Description>{cl}</ItemDef>')
        if broken and k == "EX": refs.append('<ItemRef ItemOID="IT.EX.EXDOSU" OrderNumber="99" Mandatory="No"/>'); items.append('<ItemDef OID="IT.EX.EXDOSU" Name="EXDOSU" DataType="text" Length="2"><Description><TranslatedText xml:lang="en">Dose Units</TranslatedText></Description></ItemDef>')
        lab = "Supplemental Qualifiers for AE" if k == "SUPPAE" else IG[qn][0]
        groups.append(f'<ItemGroupDef OID="IG.{k}" Name="{k}" Domain="{k[:2] if k != "SUPPAE" else "AE"}" Repeating="{"No" if k == "DM" else "Yes"}" IsReferenceData="No" SASDatasetName="{k}" Purpose="Tabulation" def:Structure="" def:StandardOID="STD.1" def:ArchiveLocationID="LF.{k}"><Description><TranslatedText xml:lang="en">{escape(lab)}</TranslatedText></Description>{"".join(refs)}<def:leaf ID="LF.{k}" xlink:href="{k.lower()}.xpt"><def:title>{k.lower()}.xpt</def:title></def:leaf></ItemGroupDef>')
    if broken: groups.append('<ItemGroupDef OID="IG.DS" Name="DS" Domain="DS" Repeating="Yes" IsReferenceData="No" Purpose="Tabulation" def:Structure="" def:ArchiveLocationID="LF.DS"><Description><TranslatedText xml:lang="en">Disposition</TranslatedText></Description></ItemGroupDef>')
    cls = "".join(f'<CodeList OID="{o}" Name={q(n)} DataType="text">' + "".join(f'<EnumeratedItem CodedValue={q(x)}/>' for x in (v if not broken else [x for x in v if x not in ("Male", "VERY BAD")])) + "</CodeList>" for o, (n, v) in lists.items())
    (folder / "define.xml").write_text(f'''<?xml version="1.0" encoding="UTF-8"?>
<ODM xmlns="http://www.cdisc.org/ns/odm/v1.3" xmlns:def="http://www.cdisc.org/ns/def/v2.1" xmlns:xlink="http://www.w3.org/1999/xlink" ODMVersion="1.3.2" FileType="Snapshot" FileOID="DEMO-101" CreationDateTime="2025-12-01T00:00:00" def:Context="Other"><Study OID="S.DEMO"><GlobalVariables><StudyName>DEMO-101</StudyName><StudyDescription>Made-up study for testing</StudyDescription><ProtocolName>DEMO-101</ProtocolName></GlobalVariables><MetaDataVersion OID="MDV.1" Name="DEMO-101" def:DefineVersion="2.1.0"><def:Standards><def:Standard OID="STD.1" Name="SDTMIG" Type="IG" Version="3.4" Status="Final"/><def:Standard OID="STD.2" Name="CDISC/NCI" Type="CT" PublishingSet="SDTM" Version="2025-09-26" Status="Final"/></def:Standards>{"".join(groups)}{"".join(items)}{cls}</MetaDataVersion></Study></ODM>
''', encoding="utf-8")
write(D, out, LABX); define(D, out, True)
write(CLEAN, out.parent / "tests/clean", {}); define(CLEAN, out.parent / "tests/clean", False)
print({k: len(v) for k, v in D.items()})
