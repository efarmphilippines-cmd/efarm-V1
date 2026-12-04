# Reads a PSA OpenSTAT PXWeb Excel export (wide: years/months across columns) into long rows.
import openpyxl, sys, re
MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December']
def parse(path):
    ws=openpyxl.load_workbook(path,read_only=True).worksheets[0]
    rows=list(ws.iter_rows(values_only=True))
    title=rows[0][0]; yr=rows[2]; per=rows[3]
    cols=[]; cur=None
    for j in range(2,len(per)):
        if yr[j] not in (None,''): cur=str(yr[j]).strip()
        cols.append((j,cur,per[j]))
    out=[]; geo=None; foot=[]
    for r in rows[4:]:
        if r[0] not in (None,'') and r[1] in (None,''):
            foot.append(str(r[0])); continue
        if r[0] not in (None,''): geo=str(r[0])
        com=r[1]
        if com is None: continue
        for j,y,p in cols:
            out.append(dict(geo_raw=geo, level=len(geo)-len(geo.lstrip('.')), geo=geo.lstrip('.').strip(), commodity=str(com).strip(), year=int(y), period=p, value=r[j]))
    return title, out, foot
if __name__=='__main__':
    t,o,f=parse(sys.argv[1]); print(t, len(o)); print(f[:10])
