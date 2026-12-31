import re,sys,os,glob
def strip(path,dry=True):
    s=open(path).read()
    m=re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"',s)
    if not m: return "no viewbox"
    w,h=float(m.group(1)),float(m.group(2))
    bar=re.findall(r'<rect x="0" y="0" width="[\d.]+" height="50"[^/]*/>',s)
    titles=re.findall(r'<text[^>]*y="24"[^>]*fill="#f3e6c8"[^>]*>[^<]*</text>',s)
    subs=re.findall(r'<text[^>]*y="40"[^>]*fill="#c9b98f"[^>]*>[^<]*</text>',s)
    if len(bar)!=1 or len(titles)!=1 or len(subs)!=1:
        return f"skip bar={len(bar)} title={len(titles)} sub={len(subs)}"
    if h-50<80: return "skip too short"
    if dry: return "ok"
    s=s.replace(bar[0],"",1).replace(titles[0],"",1).replace(subs[0],"",1)
    s=s.replace(m.group(0),f'viewBox="0 50 {m.group(1)} {h-50:g}"',1)
    open(path,"w").write(s)
    return "stripped"
if __name__=="__main__":
    dry = "--apply" not in sys.argv
    files=sorted(glob.glob("figs/*.svg"))
    ok=skip=0; reasons={}
    for f in files:
        r=strip(f,dry)
        if r in ("ok","stripped"): ok+=1
        else:
            skip+=1; reasons[r.split(" bar=")[0]]=reasons.get(r.split(" bar=")[0],0)+1
    print(("DRY " if dry else "APPLIED ")+f"ok={ok} skip={skip} {reasons}")
