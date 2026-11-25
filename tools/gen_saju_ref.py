import sys, json, random, datetime as dt
sys.path.insert(0, sys.argv[1])
import saju_calc as sc, analysis as an
random.seed(7)
cases=[]
for _ in range(400):
    y=random.randint(1901,2099); m=random.randint(1,12); d=random.randint(1,28)
    h=random.randint(0,23); mi=random.randint(0,59); lon=random.choice([126.98,129.08,126.53,127.38])
    mode=random.choice(["tong","ya"]); g=random.choice(["남","여"])
    t=dt.datetime(y,m,d,h,mi)
    p=sc.calc_from_clock(t,lon,jasi_mode=mode)
    dw=sc.daewoon(t,g,p,p["utc_offset_hours"])
    ys=an.yongsin(p["indexes"])
    cases.append(dict(input=dict(year=y,month=m,day=d,hour=h,minute=mi,longitude=lon,jasiMode=mode,gender=g),
      pillars=[p["year"],p["month"],p["day"],p["hour"]], boundary=bool(p.get("boundary_warning")),
      dw=dw["pillars"][:3], dw_dir=dw["direction"], dw_age=dw["start_age_rounded"],
      level=ys["strength"]["level"], gk=ys["gyeokguk"]["normal"], yong=ys["yongsin_element"]))
json.dump(cases,open("ref.json","w"),ensure_ascii=False)
print(len(cases))
